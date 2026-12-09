import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type DiscountType, type EstimateStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type { Access } from '../auth/access';
import { NumberingService } from '../workshop-settings/numbering.service';
import type {
  CreateEstimateDto,
  EstimateItemDto,
  ListEstimatesQuery,
  UpdateEstimateDto,
} from './dto';
import { computeTotals, lineAmount, MAX_AMOUNT } from './estimate-money';
import {
  estimateDetails,
  estimateNotFound,
  type EstimateContent,
  notEditable,
  toDateOnly,
  toDetail,
} from './estimate-view';

type Tx = Prisma.TransactionClient;
type LockedEstimate = {
  id: string;
  status: EstimateStatus;
  discountType: DiscountType | null;
  discountValue: Prisma.Decimal | null;
};

const LIST_LIMIT = 100;
/** Tope de líneas por presupuesto: el PDF las imprime todas, en varias páginas si hace falta. */
export const ESTIMATE_ITEM_LIMIT = 200;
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
  ) {}

  async create(access: Access, dto: CreateEstimateDto) {
    const { workshopId, userId } = access;
    const header = this.header(dto);
    const today = todayInArgentina();
    if (dto.validUntil && dto.validUntil < today) {
      throw validation({
        validUntil: 'La vigencia no puede ser anterior a hoy.',
      });
    }
    return this.prisma.$transaction(async (tx) => {
      await this.checkReferences(tx, workshopId, header);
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
    });
  }

  async list(access: Access, query: ListEstimatesQuery) {
    const limit = query.limit ?? LIST_LIMIT;
    const contains = (value: string) => ({
      contains: value,
      mode: 'insensitive' as const,
    });
    const rows = await this.prisma.estimate.findMany({
      where: {
        workshopId: access.workshopId,
        ...(query.status?.length ? { status: { in: query.status } } : {}),
        ...(query.customerId ? { customerId: query.customerId } : {}),
        ...(query.q
          ? {
              OR: [
                { number: contains(query.q) },
                { contactName: contains(query.q) },
                { customer: { name: contains(query.q) } },
              ],
            }
          : {}),
      },
      orderBy: [{ updatedAt: 'desc' }, { sequence: 'desc' }],
      take: limit + 1,
      select: {
        id: true,
        number: true,
        status: true,
        customer: { select: { id: true, name: true, phone: true } },
        contactName: true,
        vehicle: {
          select: { id: true, plate: true, brand: true, model: true },
        },
        vehicleDescription: true,
        total: true,
        validUntil: true,
        createdAt: true,
        updatedAt: true,
        sentAt: true,
      },
    });
    return {
      items: rows.slice(0, limit).map(({ total, validUntil, ...row }) => ({
        ...row,
        total: total.toFixed(2),
        validUntil: toDateOnly(validUntil),
      })),
      truncated: rows.length > limit,
    };
  }

  async get(access: Access, id: string) {
    const estimate = await this.prisma.estimate.findUnique({
      where: { workshopId_id: { workshopId: access.workshopId, id } },
      select: estimateDetails,
    });
    if (!estimate) throw estimateNotFound();
    return toDetail(estimate);
  }

  /** Cabecera de un Borrador: destinatario, vehículo, vigencia, textos y descuento. */
  async update(access: Access, id: string, dto: UpdateEstimateDto) {
    const header = this.header(dto);
    if (dto.validUntil < todayInArgentina()) {
      throw validation({
        validUntil: 'La vigencia no puede ser anterior a hoy.',
      });
    }
    return this.mutate(access, id, async (tx) => {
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
      const { subtotal } = await this.totalsFor(tx, access, id, null);
      if (discount?.type === 'AMOUNT' && discount.value.greaterThan(subtotal)) {
        throw validation({
          'discount.value': 'El descuento no puede superar el subtotal.',
        });
      }
      await tx.estimate.update({
        where: { id },
        data: {
          ...header,
          validUntil: asDate(dto.validUntil),
          terms: dto.terms ?? null,
          discountType: discount?.type ?? null,
          discountValue: discount?.value ?? null,
          ...(await this.totalsFor(tx, access, id, discount)),
        },
      });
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

  /**
   * Marca el presupuesto como Enviado y guarda la copia emitida (versión 1). Desde ahí el PDF
   * se arma con esa copia y el Borrador ya no se edita. Aceptar, rechazar y vencer quedan para
   * la tarjeta de estados.
   */
  async send(access: Access, id: string) {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const estimate = await this.lock(tx, access, id);
      if (estimate.status !== 'DRAFT') {
        throw conflict(
          'ESTIMATE_ALREADY_SENT',
          'El presupuesto ya fue enviado.',
        );
      }
      const content = await this.buildContent(tx, access, id);
      if (!content.items.length) {
        throw conflict(
          'ESTIMATE_EMPTY',
          'Agregá al menos un ítem antes de enviar el presupuesto.',
        );
      }
      if (content.validUntil < todayInArgentina(now)) {
        throw validation({
          validUntil: 'La vigencia venció: actualizala antes de enviar.',
        });
      }
      await tx.estimateVersion.create({
        data: {
          workshopId: access.workshopId,
          estimateId: id,
          version: 1,
          content: {
            ...content,
            status: 'SENT',
            version: 1,
            issuedAt: now.toISOString(),
          } satisfies EstimateContent as unknown as Prisma.InputJsonValue,
          createdById: access.userId,
          createdAt: now,
        },
      });
      const sent = await tx.estimate.update({
        where: { id },
        data: { status: 'SENT', sentAt: now, sentById: access.userId },
        select: estimateDetails,
      });
      return toDetail(sent);
    });
  }

  /** PRE-04 · Contenido del PDF: datos actuales en Borrador, copia emitida si ya se envió. */
  async pdfContent(access: Access, id: string): Promise<EstimateContent> {
    // Estado, copia emitida y datos actuales salen de una misma instantánea: si el presupuesto
    // se envía mientras se arma el PDF, no puede mezclar el estado nuevo con datos actuales.
    return this.prisma.$transaction(
      async (tx) => {
        const estimate = await tx.estimate.findUnique({
          where: { workshopId_id: { workshopId: access.workshopId, id } },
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
      where: { workshopId_id: { workshopId: access.workshopId, id } },
      select: {
        ...estimateDetails,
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
      ? [
          [vehicle.brand, vehicle.model, vehicle.year]
            .filter(Boolean)
            .join(' '),
          vehicle.plate,
        ]
          .filter(Boolean)
          .join(' · ')
      : estimate.vehicleDescription;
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
      vehicle: vehicleLabel || null,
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
    const customerId = dto.customerId ?? null;
    const contact = dto.contact ?? null;
    if ((customerId === null) === (contact === null)) {
      throw validation({
        customerId: 'Elegí un cliente registrado o ingresá un contacto.',
      });
    }
    const vehicleId = dto.vehicleId ?? null;
    const vehicleDescription = dto.vehicleDescription ?? null;
    if (vehicleId && vehicleDescription) {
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
             descuento_valor AS "discountValue"
      FROM presupuesto
      WHERE taller_id = ${access.workshopId}::uuid AND id = ${id}::uuid FOR UPDATE`;
    if (!estimate) throw estimateNotFound();
    return estimate;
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
