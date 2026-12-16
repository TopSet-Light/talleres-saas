import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type DiscountType, type EstimateStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type { Access } from '../auth/access';
import { hasPermission } from '../auth/permissions';
import type { CreateWorkOrderDto } from '../work-orders/dto';
import { lockWorkOrder } from '../work-orders/work-order-lock';
import {
  forbidden,
  workOrderClosed,
  estimateIdentityLock,
} from '../work-orders/work-order-view';
import { WorkOrdersService } from '../work-orders/work-orders.service';
import { NumberingService } from '../workshop-settings/numbering.service';
import { ESTIMATE_ITEM_LIMIT } from './dto';
import type {
  AcceptEstimateDto,
  CreateEstimateDto,
  CreateEstimateFromWorkOrderDto,
  EstimateItemDto,
  ListEstimatesQuery,
  RejectEstimateDto,
  ReviseEstimateDto,
  UpdateEstimateDto,
} from './dto';
import { computeTotals, lineAmount, MAX_AMOUNT } from './estimate-money';
import {
  estimateDetails,
  estimateVehicleFields,
  freeVehicleName,
  estimateNotFound,
  estimateVersionNotFound,
  type EstimateContent,
  notEditable,
  person,
  toDateOnly,
  toDetail,
  toPerson,
} from './estimate-view';

type Tx = Prisma.TransactionClient;
type LockedEstimate = {
  id: string;
  status: EstimateStatus;
  discountType: DiscountType | null;
  discountValue: Prisma.Decimal | null;
  customerId: string | null;
  vehicleId: string | null;
  validUntil: string;
  sentAt: Date | null;
  sourceWorkOrderId: string | null;
  acceptedVersion: number | null;
  workOrderId: string | null;
};
type Header = ReturnType<EstimatesService['header']> & {
  sourceWorkOrderId?: string;
};

const STATUS_LABELS: Record<EstimateStatus, string> = {
  DRAFT: 'Borrador',
  SENT: 'Enviado',
  ACCEPTED: 'Aceptado',
  REJECTED: 'Rechazado',
};

/** Solo un presupuesto Enviado admite una decisión (Aceptado o Rechazado son finales). */
const notSent = (status: EstimateStatus) =>
  new ConflictException({
    statusCode: 409,
    code: 'INVALID_ESTIMATE_TRANSITION',
    message:
      status === 'DRAFT'
        ? 'Enviá el presupuesto antes de registrar la decisión del cliente.'
        : `El presupuesto ya está ${STATUS_LABELS[status]}.`,
    status,
  });

const LIST_LIMIT = 100;
const DEFAULT_VALIDITY_DAYS = 15;

function validation(fields: Record<string, string>) {
  return new BadRequestException({
    statusCode: 400,
    code: 'VALIDATION_ERROR',
    message: 'Revisá los datos ingresados.',
    fields,
  });
}

function conflict(code: string, message: string) {
  return new ConflictException({ statusCode: 409, code, message });
}

/** Fecha de hoy en Argentina como «AAAA-MM-DD» (supuesto del MVP: talleres argentinos). */
export function todayInArgentina(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(now);
}

function addDays(date: string, days: number) {
  const [year, month, day] = date.split('-').map(Number);
  return toDateOnly(new Date(Date.UTC(year, month - 1, day + days)));
}

const asDate = (date: string) => new Date(`${date}T00:00:00.000Z`);

function checkValidity(validUntil: string | undefined) {
  if (validUntil !== undefined && validUntil < todayInArgentina()) {
    throw validation({
      validUntil: 'La vigencia no puede ser anterior a hoy.',
    });
  }
}

/**
 * TS-41 · Presupuestos (PRE-01 a PRE-04). El taller sale siempre de la sesión y solo Dueño y
 * Recepción acceden (`estimates.manage`): el Mecánico no ve precios. Cada cambio bloquea el
 * presupuesto (FOR UPDATE) y recalcula los importes en la misma transacción.
 */
@Injectable()
export class EstimatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numbering: NumberingService,
    private readonly workOrders: WorkOrdersService,
  ) {}

  async create(access: Access, dto: CreateEstimateDto) {
    const header = this.header(dto);
    checkValidity(dto.validUntil);
    return this.prisma.$transaction(async (tx) => {
      await this.checkReferences(tx, access.workshopId, header);
      return this.insert(tx, access, header, dto);
    });
  }

  /**
   * TS-42 · PRE-08. Borrador desde una OT del taller, con su cliente y vehículo. El vínculo con
   * la orden de origen queda en el presupuesto y no se modifica.
   */
  async createFromWorkOrder(
    access: Access,
    dto: CreateEstimateFromWorkOrderDto,
  ) {
    checkValidity(dto.validUntil);
    return this.prisma.$transaction(async (tx) => {
      // Mismo bloqueo que los cambios de estado de la OT: una cancelación simultánea espera o
      // hace esperar al alta, y el alta ve el estado confirmado.
      const locked = await lockWorkOrder(tx, access, dto.workOrderId);
      if (locked.status === 'DELIVERED' || locked.status === 'CANCELLED') {
        throw workOrderClosed();
      }
      const order = await tx.workOrder.findUniqueOrThrow({
        where: { id: locked.id },
        select: {
          id: true,
          customerId: true,
          vehicleId: true,
          diagnosis: true,
          reportedIssue: true,
        },
      });
      const notes =
        dto.notes !== undefined
          ? dto.notes
          : (order.diagnosis?.trim() || order.reportedIssue).slice(0, 2000);
      return this.insert(
        tx,
        access,
        {
          customerId: order.customerId,
          contactName: null,
          contactPhone: null,
          contactEmail: null,
          vehicleId: order.vehicleId,
          vehicleDescription: null,
          vehiclePlate: null,
          vehicleBrand: null,
          vehicleModel: null,
          vehicleYear: null,
          notes,
          sourceWorkOrderId: order.id,
        },
        dto,
      );
    });
  }

  private async insert(
    tx: Tx,
    access: Access,
    header: Header,
    dto: { validUntil?: string; terms?: string | null },
  ) {
    const { workshopId, userId } = access;
    // Alta común: vigencia y condiciones por defecto del taller, número correlativo.
    const today = todayInArgentina();
    const settings = await tx.workshopSettings.findUnique({
      where: { workshopId },
      select: { quoteValidityDays: true, defaultTerms: true },
    });
    // Bloquea la fila de numeración: dos altas simultáneas reciben números distintos.
    const { value, number } = await this.numbering.allocate(
      tx,
      workshopId,
      'ESTIMATE',
    );
    const validUntil =
      dto.validUntil ??
      addDays(today, settings?.quoteValidityDays ?? DEFAULT_VALIDITY_DAYS);
    const created = await tx.estimate.create({
      data: {
        workshopId,
        sequence: value,
        number,
        ...header,
        validUntil: asDate(validUntil),
        terms:
          dto.terms === undefined
            ? (settings?.defaultTerms ?? null)
            : dto.terms,
        createdById: userId,
      },
      select: estimateDetails,
    });
    return toDetail(created);
  }

  async list(access: Access, query: ListEstimatesQuery) {
    const limit = query.limit ?? LIST_LIMIT;
    const filter = estimateListFilter(access.workshopId, query);
    // El total y las filas deben corresponder a la misma instantánea, incluso al eliminar.
    return this.prisma.$transaction(
      async (tx) => {
        const [{ total }] = await tx.$queryRaw<{ total: number }[]>`
        SELECT count(*)::int AS total ${filter}`;
        const page = Math.min(
          query.page ?? 1,
          Math.max(1, Math.ceil(total / limit)),
        );
        const offset = (page - 1) * limit;
        const ids = await tx.$queryRaw<{ id: string }[]>`
        SELECT p.id ${filter}
        ORDER BY p.updated_at DESC, p.correlativo DESC LIMIT ${limit} OFFSET ${offset}`;
        const rows = await tx.estimate.findMany({
          where: {
            workshopId: access.workshopId,
            deletedAt: null,
            id: { in: ids.map((row) => row.id) },
          },
          orderBy: [{ updatedAt: 'desc' }, { sequence: 'desc' }],
          select: {
            id: true,
            number: true,
            status: true,
            customer: { select: { id: true, name: true, phone: true } },
            contactName: true,
            vehicle: {
              select: {
                id: true,
                plate: true,
                brand: true,
                model: true,
                year: true,
              },
            },
            ...estimateVehicleFields,
            total: true,
            validUntil: true,
            createdAt: true,
            updatedAt: true,
            sentAt: true,
            sourceWorkOrderId: true,
            workOrderId: true,
          },
        });
        return {
          page,
          total,
          items: rows.map(({ total, validUntil, ...row }) => ({
            ...row,
            total: total.toFixed(2),
            validUntil: toDateOnly(validUntil),
          })),
          truncated: offset + rows.length < total,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async get(access: Access, id: string) {
    const estimate = await this.prisma.estimate.findUnique({
      where: { id, workshopId: access.workshopId, deletedAt: null },
      select: estimateDetails,
    });
    if (!estimate) throw estimateNotFound();
    return toDetail(estimate);
  }

  async remove(access: Access, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const estimate = await this.lock(tx, access, id);
      if (estimate.status !== 'DRAFT') throw notEditable();
      await tx.estimate.update({
        where: { id },
        data: { deletedAt: new Date(), deletedById: access.userId },
        select: { id: true },
      });
    });
  }

  /** Cabecera de un Borrador: destinatario, vehículo, vigencia, textos y descuento. */
  async update(access: Access, id: string, dto: UpdateEstimateDto) {
    return this.mutate(access, id, (tx, estimate) =>
      this.saveHeader(tx, access, estimate, dto),
    );
  }

  private async saveHeader(
    tx: Tx,
    access: Access,
    estimate: LockedEstimate,
    dto: UpdateEstimateDto,
  ) {
    const header = this.header(dto);
    checkValidity(dto.validUntil);
    // PRE-08: el presupuesto de una OT cotiza ese cliente y ese vehículo.
    if (
      estimate.sourceWorkOrderId &&
      (header.customerId !== estimate.customerId ||
        header.vehicleId !== estimate.vehicleId)
    ) {
      throw validation({
        customerId:
          'Un presupuesto creado desde una OT conserva su cliente y su vehículo.',
      });
    }
    await this.checkReferences(tx, access.workshopId, header);
    const discount = dto.discount
      ? {
          type: dto.discount.type,
          value: new Prisma.Decimal(dto.discount.value),
        }
      : null;
    if (discount?.type === 'PERCENT' && discount.value.greaterThan(100)) {
      throw validation({
        'discount.value': 'El porcentaje admite hasta 100.',
      });
    }
    const totals = await this.totalsFor(tx, access, estimate.id, discount);
    if (
      discount?.type === 'AMOUNT' &&
      discount.value.greaterThan(totals.subtotal)
    ) {
      throw validation({
        'discount.value': 'El descuento no puede superar el subtotal.',
      });
    }
    await tx.estimate.update({
      where: { id: estimate.id },
      data: {
        ...header,
        validUntil: asDate(dto.validUntil),
        terms: dto.terms ?? null,
        discountType: discount?.type ?? null,
        discountValue: discount?.value ?? null,
        ...totals,
      },
    });
  }

  /** PRE-02 · Agrega una línea y recalcula los importes. */
  async addItem(access: Access, id: string, dto: EstimateItemDto) {
    return this.mutate(access, id, async (tx, estimate) => {
      const count = await tx.estimateItem.count({
        where: { workshopId: access.workshopId, estimateId: id },
      });
      if (count >= ESTIMATE_ITEM_LIMIT) {
        throw conflict(
          'ITEM_LIMIT_REACHED',
          `El presupuesto admite hasta ${ESTIMATE_ITEM_LIMIT} líneas.`,
        );
      }
      await tx.estimateItem.create({
        data: {
          workshopId: access.workshopId,
          estimateId: id,
          ...this.itemData(dto),
        },
      });
      await this.saveTotals(tx, access, estimate);
    });
  }

  async updateItem(
    access: Access,
    id: string,
    itemId: string,
    dto: EstimateItemDto,
  ) {
    return this.mutate(access, id, async (tx, estimate) => {
      const updated = await tx.estimateItem.updateMany({
        where: { workshopId: access.workshopId, estimateId: id, id: itemId },
        data: this.itemData(dto),
      });
      if (!updated.count) throw itemNotFound();
      await this.saveTotals(tx, access, estimate);
    });
  }

  async removeItem(access: Access, id: string, itemId: string) {
    return this.mutate(access, id, async (tx, estimate) => {
      const removed = await tx.estimateItem.deleteMany({
        where: { workshopId: access.workshopId, estimateId: id, id: itemId },
      });
      if (!removed.count) throw itemNotFound();
      await this.saveTotals(tx, access, estimate);
    });
  }

  /** Emite la primera versión y guarda la copia que se compartirá con el cliente. */
  async send(access: Access, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const estimate = await this.lock(tx, access, id);
      if (estimate.status !== 'DRAFT') {
        throw conflict(
          'ESTIMATE_ALREADY_SENT',
          'El presupuesto ya fue enviado.',
        );
      }
      return this.issue(tx, access, id, 1);
    });
  }

  /** PRE-09 · Reemplaza la cotización vigente y emite su nueva versión en una transacción. */
  async revise(access: Access, id: string, dto: ReviseEstimateDto) {
    return this.prisma.$transaction(async (tx) => {
      const estimate = await this.lock(tx, access, id);
      if (estimate.status !== 'SENT') {
        throw conflict(
          'ESTIMATE_NOT_REVISABLE',
          'Solo se puede emitir una nueva versión de un presupuesto Enviado.',
        );
      }
      await this.checkLatestVersion(tx, access, id, dto.version);

      // El cambio de estado es interno. PostgreSQL exige cerrar la revisión como Enviado
      // antes del commit y así el resto de las consultas nunca ve un borrador intermedio.
      await tx.estimate.update({
        where: { id },
        data: { status: 'DRAFT', sentAt: null, sentById: null },
      });
      const itemScope = { workshopId: access.workshopId, estimateId: id };
      await tx.estimateItem.deleteMany({ where: itemScope });
      const firstItemAt = Date.now() - dto.items.length;
      await tx.estimateItem.createMany({
        data: dto.items.map((item, index) => ({
          ...itemScope,
          ...this.itemData(item),
          createdAt: new Date(firstItemAt + index),
        })),
      });
      await this.saveHeader(tx, access, estimate, dto);
      return this.issue(tx, access, id, dto.version + 1, estimate.sentAt);
    });
  }

  private async issue(
    tx: Tx,
    access: Access,
    id: string,
    version: number,
    previousIssue: Date | null = null,
  ) {
    const issuedAt = new Date(
      Math.max(Date.now(), (previousIssue?.getTime() ?? 0) + 1),
    );
    const content = await this.buildContent(tx, access, id);
    if (!content.items.length) {
      throw conflict(
        'ESTIMATE_EMPTY',
        'Agregá al menos un ítem antes de enviar el presupuesto.',
      );
    }
    if (content.validUntil < todayInArgentina()) {
      throw validation({
        validUntil: 'La vigencia venció: actualizala antes de enviar.',
      });
    }
    await tx.estimateVersion.create({
      data: {
        workshopId: access.workshopId,
        estimateId: id,
        version,
        content: {
          ...content,
          status: 'SENT',
          version,
          issuedAt: issuedAt.toISOString(),
        } satisfies EstimateContent as unknown as Prisma.InputJsonValue,
        createdById: access.userId,
        createdAt: issuedAt,
      },
    });
    const sent = await tx.estimate.update({
      where: { id },
      data: { status: 'SENT', sentAt: issuedAt, sentById: access.userId },
      select: estimateDetails,
    });
    return toDetail(sent);
  }

  private async checkLatestVersion(
    tx: Tx,
    access: Access,
    id: string,
    version: number,
  ) {
    const latest = await tx.estimateVersion.findFirst({
      where: { workshopId: access.workshopId, estimateId: id },
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    if (latest?.version !== version) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ESTIMATE_VERSION_MISMATCH',
        message: 'La versión indicada no es la copia emitida vigente.',
        version: latest?.version ?? null,
      });
    }
  }

  /**
   * TS-42 · PRE-06. El cliente acepta la copia emitida: `version` debe ser la vigente, para que
   * la aceptación quede ligada a lo que vio. Un presupuesto vencido no se acepta.
   */
  async accept(access: Access, id: string, dto: AcceptEstimateDto) {
    return this.decide(access, id, async (tx, estimate) => {
      await this.checkLatestVersion(tx, access, id, dto.version);
      const now = new Date();
      if (estimate.validUntil < todayInArgentina(now)) {
        throw conflict(
          'ESTIMATE_EXPIRED',
          'El presupuesto venció: emití una nueva versión con una vigencia actualizada.',
        );
      }
      return {
        status: 'ACCEPTED',
        acceptedVersion: dto.version,
        acceptedAt: now,
        acceptedById: access.userId,
      };
    });
  }

  async reject(access: Access, id: string, dto: RejectEstimateDto) {
    return this.decide(access, id, () =>
      Promise.resolve({
        status: 'REJECTED',
        rejectedAt: new Date(),
        rejectedById: access.userId,
        rejectionReason: dto.reason ?? null,
      }),
    );
  }

  /**
   * TS-42 · PRE-07. Convierte un presupuesto Aceptado en una OT, en la misma transacción que el
   * vínculo. El presupuesto queda bloqueado: un reintento o una solicitud simultánea recibe la
   * orden ya generada (`created: false`). La OT no copia ítems: el stock se descuenta recién al
   * cargar el consumo real.
   */
  async convert(access: Access, id: string, dto: CreateWorkOrderDto) {
    if (!hasPermission(access.role, 'workOrders.open')) throw forbidden();
    const result = await this.prisma.$transaction(async (tx) => {
      const estimate = await this.lock(tx, access, id);
      if (estimate.workOrderId) {
        return { created: false as const, workOrderId: estimate.workOrderId };
      }
      if (estimate.sourceWorkOrderId) {
        throw conflict(
          'ESTIMATE_HAS_WORK_ORDER',
          'El presupuesto se creó desde una orden de trabajo y ya está vinculado a ella.',
        );
      }
      if (estimate.status !== 'ACCEPTED' || estimate.acceptedVersion === null) {
        throw conflict(
          'ESTIMATE_NOT_ACCEPTED',
          'Solo un presupuesto aceptado se convierte en orden de trabajo.',
        );
      }
      const { content } = await this.findVersion(
        tx,
        access,
        id,
        estimate.acceptedVersion,
      );
      const customerId =
        content.customerId === undefined
          ? estimate.customerId
          : content.customerId;
      const vehicleId =
        content.vehicleId === undefined
          ? estimate.vehicleId
          : content.vehicleId;
      // El cliente y el vehículo registrados del presupuesto no se reemplazan al convertir.
      const fields: Record<string, string> = {};
      if (
        customerId &&
        (dto.customer !== undefined ||
          (dto.customerId !== undefined &&
            dto.customerId.toLowerCase() !== customerId))
      ) {
        fields.customerId = 'El presupuesto ya tiene un cliente registrado.';
      }
      if (
        vehicleId &&
        (dto.vehicle !== undefined ||
          (dto.vehicleId !== undefined &&
            dto.vehicleId.toLowerCase() !== vehicleId))
      ) {
        fields.vehicleId = 'El presupuesto ya tiene un vehículo registrado.';
      }
      if (Object.keys(fields).length) throw validation(fields);

      const order = await this.workOrders.create(
        access,
        {
          ...dto,
          customerId: customerId ?? dto.customerId,
          vehicleId: vehicleId ?? dto.vehicleId,
        },
        tx,
      );
      const link = await tx.estimate.update({
        where: { id },
        data: {
          workOrderId: order.id,
          convertedAt: new Date(),
          convertedById: access.userId,
        },
        select: { id: true, number: true },
      });
      // La ficha se leyó antes de guardar el vínculo: se completa con el presupuesto de origen.
      return {
        created: true as const,
        order: { ...order, estimate: link, identityLock: estimateIdentityLock },
      };
    });
    return result.created
      ? { created: true, workOrder: result.order }
      : {
          created: false,
          workOrder: await this.workOrders.get(access, result.workOrderId),
        };
  }

  async listVersions(access: Access, id: string) {
    const [estimate] = await this.prisma.$transaction(
      [
        this.prisma.estimate.findUnique({
          where: { id, workshopId: access.workshopId, deletedAt: null },
          select: {
            acceptedAt: true,
            acceptedVersion: true,
            versions: {
              orderBy: { version: 'desc' },
              select: { version: true, createdAt: true, createdBy: person },
            },
          },
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    if (!estimate) throw estimateNotFound();
    return {
      items: estimate.versions.map(({ version, createdAt, createdBy }) => ({
        version,
        issuedAt: createdAt,
        issuedBy: toPerson(createdBy),
        acceptedAt:
          version === estimate.acceptedVersion ? estimate.acceptedAt : null,
      })),
      acceptedVersion: estimate.acceptedVersion,
    };
  }

  async getVersion(access: Access, id: string, version: number) {
    return this.findVersion(this.prisma, access, id, version);
  }

  private async findVersion(
    db: Tx,
    access: Access,
    estimateId: string,
    version: number,
  ) {
    const record = await db.estimateVersion.findUnique({
      where: {
        estimate: { deletedAt: null },
        workshopId_estimateId_version: {
          workshopId: access.workshopId,
          estimateId,
          version,
        },
      },
      select: {
        content: true,
        createdBy: person,
        acceptedIn: { select: { acceptedAt: true } },
      },
    });
    if (!record) throw estimateVersionNotFound();
    return {
      content: record.content as unknown as EstimateContent,
      issuedBy: toPerson(record.createdBy),
      acceptedAt: record.acceptedIn?.acceptedAt ?? null,
    };
  }

  /** PRE-04 · Contenido del PDF: datos actuales en Borrador, copia emitida si ya se envió. */
  async pdfContent(access: Access, id: string): Promise<EstimateContent> {
    // Estado, copia emitida y datos actuales salen de una misma instantánea: si el presupuesto
    // se envía mientras se arma el PDF, no puede mezclar el estado nuevo con datos actuales.
    return this.prisma.$transaction(
      async (tx) => {
        const estimate = await tx.estimate.findUnique({
          where: { id, workshopId: access.workshopId, deletedAt: null },
          select: {
            status: true,
            versions: {
              orderBy: { version: 'desc' },
              take: 1,
              select: { content: true },
            },
          },
        });
        if (!estimate) throw estimateNotFound();
        const [version] = estimate.versions;
        if (estimate.status !== 'DRAFT' && version) {
          return version.content as unknown as EstimateContent;
        }
        return this.buildContent(tx, access, id);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private async buildContent(
    db: Tx,
    access: Access,
    id: string,
  ): Promise<EstimateContent> {
    const estimate = await db.estimate.findUniqueOrThrow({
      where: { id, workshopId: access.workshopId, deletedAt: null },
      select: {
        ...estimateDetails,
        customerId: true,
        vehicleId: true,
        customer: {
          select: { name: true, phone: true, email: true, taxId: true },
        },
        workshop: {
          select: {
            name: true,
            settings: {
              select: {
                taxId: true,
                address: true,
                locality: true,
                contactPhone: true,
                contactEmail: true,
                documentFooter: true,
              },
            },
          },
        },
      },
    });
    const { customer, vehicle, workshop } = estimate;
    const settings = workshop.settings;
    const detail = toDetail({ ...estimate, customer: null });
    const vehicleLabel = vehicle
      ? [vehicle.brand, vehicle.model, vehicle.year].filter(Boolean).join(' ')
      : freeVehicleName(estimate);
    return {
      number: estimate.number,
      status: estimate.status,
      version: detail.version,
      issuedAt: estimate.sentAt?.toISOString() ?? null,
      validUntil: detail.validUntil,
      workshop: {
        name: workshop.name,
        taxId: settings?.taxId ?? null,
        address: settings?.address ?? null,
        locality: settings?.locality ?? null,
        phone: settings?.contactPhone ?? null,
        email: settings?.contactEmail ?? null,
        footer: settings?.documentFooter ?? null,
      },
      recipient: customer
        ? {
            name: customer.name ?? customer.phone,
            phone: customer.phone,
            email: customer.email,
            taxId: customer.taxId,
          }
        : {
            name: estimate.contactName ?? '',
            phone: estimate.contactPhone,
            email: estimate.contactEmail,
            taxId: null,
          },
      customerId: estimate.customerId,
      vehicleId: estimate.vehicleId,
      vehicle: vehicleLabel || null,
      vehiclePlate: vehicle?.plate ?? estimate.vehiclePlate,
      items: detail.items.map(
        ({ type, description, code, quantity, unitPrice, amount }) => ({
          type,
          description,
          code,
          quantity,
          unitPrice,
          amount,
        }),
      ),
      subtotal: detail.subtotal,
      discount: detail.discount
        ? { ...detail.discount, amount: detail.discountAmount }
        : null,
      total: detail.total,
      terms: estimate.terms,
      notes: estimate.notes,
    };
  }

  /** Destinatario y vehículo: exactamente un destinatario y, como mucho, un vehículo. */
  private header(dto: CreateEstimateDto | UpdateEstimateDto) {
    // PostgreSQL devuelve los UUID en minúsculas: se normalizan para comparar.
    const customerId = dto.customerId?.toLowerCase() ?? null;
    const contact = dto.contact ?? null;
    if ((customerId === null) === (contact === null)) {
      throw validation({
        customerId: 'Elegí un cliente registrado o ingresá un contacto.',
      });
    }
    const vehicleId = dto.vehicleId?.toLowerCase() ?? null;
    const vehicleDescription = dto.vehicleDescription ?? null;
    const vehiclePlate = dto.vehiclePlate ?? null;
    const vehicleBrand = dto.vehicleBrand ?? null;
    const vehicleModel = dto.vehicleModel ?? null;
    const vehicleYear = dto.vehicleYear ?? null;
    if (
      vehicleId &&
      (vehicleDescription ||
        vehiclePlate ||
        vehicleBrand ||
        vehicleModel ||
        vehicleYear)
    ) {
      throw validation({
        vehicleId: 'Elegí un vehículo registrado o describilo, no ambos.',
      });
    }
    return {
      customerId,
      contactName: contact?.name ?? null,
      contactPhone: contact?.phone ?? null,
      contactEmail: contact?.email ?? null,
      vehicleId,
      vehicleDescription,
      vehicleBrand,
      vehicleModel,
      vehicleYear,
      vehiclePlate,
      notes: dto.notes ?? null,
    };
  }

  /** Un cliente o vehículo de otro taller se trata como inexistente (404). */
  private async checkReferences(
    tx: Tx,
    workshopId: string,
    header: { customerId: string | null; vehicleId: string | null },
  ) {
    if (header.customerId) {
      const customer = await tx.customer.findUnique({
        where: { workshopId_id: { workshopId, id: header.customerId } },
        select: { id: true },
      });
      if (!customer) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'CUSTOMER_NOT_FOUND',
          message: 'No se encontró el cliente.',
        });
      }
    }
    if (header.vehicleId) {
      const vehicle = await tx.vehicle.findUnique({
        where: { workshopId_id: { workshopId, id: header.vehicleId } },
        select: { id: true },
      });
      if (!vehicle) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'VEHICLE_NOT_FOUND',
          message: 'No se encontró el vehículo.',
        });
      }
    }
  }

  private itemData(dto: EstimateItemDto) {
    const amount = lineAmount(dto.quantity, dto.unitPrice);
    if (amount.greaterThan(MAX_AMOUNT)) {
      throw validation({
        unitPrice: 'El importe de la línea supera el máximo permitido.',
      });
    }
    return {
      type: dto.type,
      description: dto.description,
      code: dto.code ?? null,
      quantity: new Prisma.Decimal(dto.quantity),
      unitPrice: new Prisma.Decimal(dto.unitPrice),
      amount,
    };
  }

  private async totalsFor(
    tx: Tx,
    access: Access,
    id: string,
    discount: { type: DiscountType; value: Prisma.Decimal } | null,
  ) {
    const items = await tx.estimateItem.findMany({
      where: { workshopId: access.workshopId, estimateId: id },
      select: { amount: true },
    });
    const totals = computeTotals(
      items.map((item) => item.amount),
      discount,
    );
    if (totals.subtotal.greaterThan(MAX_AMOUNT)) {
      throw validation({
        unitPrice: 'El total del presupuesto supera el máximo permitido.',
      });
    }
    return totals;
  }

  private async saveTotals(tx: Tx, access: Access, estimate: LockedEstimate) {
    const discount =
      estimate.discountType && estimate.discountValue
        ? { type: estimate.discountType, value: estimate.discountValue }
        : null;
    await tx.estimate.update({
      where: { id: estimate.id },
      data: await this.totalsFor(tx, access, estimate.id, discount),
    });
  }

  private async lock(tx: Tx, access: Access, id: string) {
    const [estimate] = await tx.$queryRaw<LockedEstimate[]>`
      SELECT id, estado::text AS status, descuento_tipo::text AS "discountType",
             descuento_valor AS "discountValue", cliente_id AS "customerId",
             vehiculo_id AS "vehicleId", valido_hasta::text AS "validUntil",
             orden_origen_id AS "sourceWorkOrderId", orden_id AS "workOrderId",
             version_aceptada AS "acceptedVersion", enviado_at AS "sentAt"
      FROM presupuesto
      WHERE taller_id = ${access.workshopId}::uuid AND id = ${id}::uuid
        AND eliminado_at IS NULL FOR UPDATE`;
    if (!estimate) throw estimateNotFound();
    return estimate;
  }

  /** Decisión sobre un presupuesto Enviado, con el presupuesto bloqueado. */
  private async decide(
    access: Access,
    id: string,
    decision: (
      tx: Tx,
      estimate: LockedEstimate,
    ) => Promise<Prisma.EstimateUncheckedUpdateInput>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const estimate = await this.lock(tx, access, id);
      if (estimate.status !== 'SENT') throw notSent(estimate.status);
      const updated = await tx.estimate.update({
        where: { id },
        data: await decision(tx, estimate),
        select: estimateDetails,
      });
      return toDetail(updated);
    });
  }

  /** Cambios de un Borrador: si algo se rechaza, la transacción no deja rastros. */
  private async mutate(
    access: Access,
    id: string,
    change: (tx: Tx, estimate: LockedEstimate) => Promise<void>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const estimate = await this.lock(tx, access, id);
      if (estimate.status !== 'DRAFT') throw notEditable();
      await change(tx, estimate);
      const updated = await tx.estimate.findUniqueOrThrow({
        where: { id },
        select: estimateDetails,
      });
      return toDetail(updated);
    });
  }
}

const itemNotFound = () =>
  new NotFoundException({
    statusCode: 404,
    code: 'ITEM_NOT_FOUND',
    message: 'No se encontró la línea en este presupuesto.',
  });

function estimateListFilter(workshopId: string, query: ListEstimatesQuery) {
  const conditions = [
    Prisma.sql`p.taller_id = ${workshopId}::uuid AND p.eliminado_at IS NULL`,
  ];
  if (query.status?.length)
    conditions.push(
      Prisma.sql`p.estado::text IN (${Prisma.join(query.status)})`,
    );
  if (query.customerId)
    conditions.push(Prisma.sql`p.cliente_id = ${query.customerId}::uuid`);
  if (query.workOrderId)
    conditions.push(
      Prisma.sql`(p.orden_origen_id = ${query.workOrderId}::uuid OR p.orden_id = ${query.workOrderId}::uuid)`,
    );
  if (query.validity) {
    const today = todayInArgentina();
    conditions.push(
      query.validity === 'expired'
        ? Prisma.sql`p.valido_hasta < ${today}::date`
        : Prisma.sql`p.valido_hasta >= ${today}::date`,
    );
  }
  let joins = Prisma.empty;
  if (query.q) {
    joins = Prisma.sql`
      LEFT JOIN cliente c ON c.taller_id=p.taller_id AND c.id=p.cliente_id
      LEFT JOIN vehiculo v ON v.taller_id=p.taller_id AND v.id=p.vehiculo_id`;
    const term = query.q.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
    const plate = term.replace(/[\s-]/g, '');
    conditions.push(Prisma.sql`(
      strpos(translate(lower(concat_ws(' ', p.numero, c.name, p.contacto_nombre,
        c.phone, p.contacto_telefono, v.brand, v.model, v.year, v.patente,
        p.vehiculo_marca, p.vehiculo_modelo, p.vehiculo_anio, p.vehiculo_descripcion,
        p.vehiculo_patente)), 'áéíóúüñ','aeiouun'), ${term}) > 0
      ${plate ? Prisma.sql`OR strpos(lower(coalesce(v.patente,p.vehiculo_patente)), ${plate}) > 0` : Prisma.empty}
    )`);
  }
  return Prisma.sql`FROM presupuesto p ${joins} WHERE ${Prisma.join(conditions, ' AND ')}`;
}
