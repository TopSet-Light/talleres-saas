import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type { Access } from '../auth/access';
import { isUniqueViolation } from '../auth/auth.service';
import { hasPermission } from '../auth/permissions';
import type { ReturnStockDto } from '../inventory/dto';
import { InventoryService } from '../inventory/inventory.service';
import type {
  AssignMechanicDto,
  EditWorkOrderDto,
  ChangeStatusDto,
  CreateWorkOrderItemDto,
  ListWorkOrdersQuery,
  UpdateDiagnosisDto,
  InspectionDto,
  OrderSettingsDto,
  UpdateReceptionDto,
  VoidWorkOrderItemDto,
} from './dto';
import {
  ACTIVE_STATUSES,
  allowedTransitions,
  canPerform,
  isClosed,
  transitionKind,
} from './status';
import {
  forbidden,
  toDetail,
  toItem,
  toPerson,
  visibleTo,
  workOrderDetails,
  conflict,
  workOrderClosed,
  workOrderNotFound,
} from './work-order-view';
import { createHash } from 'node:crypto';
import {
  inspectionSummary,
  defaultPoints,
  settingsFrom,
  pointsFor,
  type OrderSettings,
} from './inspection';
import { lockWorkOrder, type LockedOrder } from './work-order-lock';

import {
  checkEditVersion,
  applyEdit,
  validateMechanic,
  validation,
} from './work-order-edit';

import { orderPage } from './order-page';
type Tx = Prisma.TransactionClient;

const person = {
  select: { userId: true, user: { select: { name: true } } },
} as const;
const itemSelect = workOrderDetails.items.select;

/**
 * TS-36 · Gestión operativa de la OT: tablero, diagnóstico, mecánico, estados con historial y
 * servicios/repuestos. El taller sale siempre de la sesión. Cada operación que modifica una OT
 * la bloquea (FOR UPDATE) dentro de su transacción, así los cambios simultáneos se serializan.
 */
@Injectable()
export class WorkOrderManagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
  ) {}

  private async config(tx: Tx, access: Access) {
    const workshop = await tx.workshop.findUniqueOrThrow({
      where: { id: access.workshopId },
      select: { orderSettings: true },
    });
    return settingsFrom(workshop.orderSettings);
  }

  private async lockedConfig(tx: Tx, access: Access) {
    await tx.$queryRaw`SELECT id FROM taller WHERE id=${access.workshopId}::uuid FOR SHARE`;
    return this.config(tx, access);
  }

  async settings(access: Access) {
    if (!hasPermission(access.role, 'settings.manage')) throw forbidden();
    const config = await this.config(this.prisma, access);
    const counts = await this.prisma.workOrder.groupBy({
      by: ['status'],
      where: {
        workshopId: access.workshopId,
        status: { in: [...ACTIVE_STATUSES] },
      },
      _count: true,
    });
    return {
      ...config,
      counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
    };
  }

  async saveSettings(access: Access, dto: OrderSettingsDto) {
    if (!hasPermission(access.role, 'settings.manage')) throw forbidden();
    const labels = dto.labels.map((label) => label.trim().replace(/\s+/g, ' '));
    const canonical = labels.map((label) =>
      label.toLocaleLowerCase('es-AR').normalize('NFC'),
    );
    if (labels.includes('') || new Set(canonical).size !== labels.length)
      throw validation({ labels: 'Cada control necesita un nombre distinto.' });
    const points = labels.map((label) => ({
      label,
      key:
        defaultPoints.find((point) => point.label === label)?.key ??
        createHash('sha256').update(label).digest('hex'),
    }));
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM taller WHERE id=${access.workshopId}::uuid FOR UPDATE`;
      const previous = await this.config(tx, access);
      if (previous.version !== dto.version)
        throw conflict(
          'SETTINGS_CHANGED',
          'La configuración cambió. Recargá antes de editar.',
        );
      const occupied = await tx.workOrder.count({
        where: { workshopId: access.workshopId, status: { in: dto.disabled } },
      });
      if (occupied)
        throw conflict(
          'STATUS_IN_USE',
          'Hay órdenes en las etapas que querés quitar. Movelas antes de guardar.',
        );
      const orderSettings: OrderSettings = {
        version: dto.version + 1,
        disabled: dto.disabled,
        points,
      };
      await tx.workshop.update({
        where: { id: access.workshopId },
        data: { orderSettings },
      });
    });
    return this.settings(access);
  }

  /** OT-07. Órdenes que el usuario puede ver, con su estado actual. */
  async list(access: Access, query: ListWorkOrdersQuery) {
    return this.prisma.$transaction(
      async (tx) => {
        const config = await this.config(tx, access);
        const now = new Date();
        const { ids, truncated, ...pagination } = await orderPage(
          tx,
          access,
          query,
          config.disabled,
          now,
        );
        const active: Prisma.WorkOrderWhereInput = {
          workshopId: access.workshopId,
          ...visibleTo(access),
          status: { in: [...ACTIVE_STATUSES] },
        };
        const rows = await tx.workOrder.findMany({
          where: {
            workshopId: access.workshopId,
            ...visibleTo(access),
            id: { in: ids },
          },
          select: {
            id: true,
            number: true,
            status: true,
            statusVersion: true,
            editVersion: true,
            statusChangedAt: true,
            deliveredAt: true,
            cancelledAt: true,
            receivedAt: true,
            reportedIssue: true,
            estimatedDeliveryAt: true,
            inspections: {
              orderBy: { version: 'desc' },
              take: 1,
              select: { checks: true },
            },
            mechanic: person,
            vehicle: {
              select: { id: true, plate: true, brand: true, model: true },
            },
            customer: { select: { id: true, name: true, phone: true } },
          },
        });
        const positions = new Map(ids.map((id, i) => [id, i]));
        rows.sort((a, b) => positions.get(a.id)! - positions.get(b.id)!);
        return {
          ...(query.page
            ? {
                ...pagination,
                indicators: await this.indicators(tx, active, now),
              }
            : {}),
          disabledStatuses: config.disabled,
          items: rows.map(
            ({ mechanic, inspections, deliveredAt, cancelledAt, ...row }) => ({
              ...(isClosed(row.status)
                ? {
                    closedAt:
                      row.status === 'DELIVERED' ? deliveredAt : cancelledAt,
                  }
                : {}),
              inspectionSummary: inspectionSummary(
                inspections?.[0],
                config.points.length,
              ),
              ...row,
              mechanic: toPerson(mechanic),
              allowedTransitions: allowedTransitions(
                access.role,
                row.status,
                config.disabled,
              ),
            }),
          ),
          truncated,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private async indicators(
    tx: Tx,
    active: Prisma.WorkOrderWhereInput,
    now: Date,
  ) {
    const orders = tx.workOrder;
    const all = await orders.groupBy({
      by: ['status'],
      where: active,
      _count: true,
    });
    const unassigned = await orders.count({
      where: { AND: [active, { mechanicId: null }] },
    });
    const overdue = await orders.count({
      where: { ...active, estimatedDeliveryAt: { lt: now } },
    });
    return {
      unassigned,
      overdue,
      active: all.reduce((n, r) => n + r._count, 0),
      approval: all.find((r) => r.status === 'AWAITING_APPROVAL')?._count ?? 0,
      ready: all.find((r) => r.status === 'READY_FOR_DELIVERY')?._count ?? 0,
    };
  }

  /**
   * HIS-01 · OT por número. Acepta el número visible completo o parcial («OT-0042», «0042»),
   * el correlativo solo («42») o el prefijo con el correlativo sin ceros («OT-42»). Una patente
   * como «ABC123» no coincide con la OT 123 salvo que el prefijo del taller sea «ABC».
   */
  /**
   * HIS-01 · OT por número, o de los clientes y vehículos que ya coincidieron con la búsqueda
   * (`related`), para que buscar «Sofía» o una patente también muestre sus órdenes.
   */
  async searchByNumber(
    access: Access,
    text: string,
    limit: number,
    related: { customerIds?: string[]; vehicleIds?: string[] } = {},
  ) {
    const query = text.trim();
    const prefixed = /^([A-Za-z]+)[-\s]*(\d{1,9})$/.exec(query);
    const byNumber: Prisma.WorkOrderWhereInput[] = [
      { number: { contains: query, mode: 'insensitive' } },
    ];
    if (/^\d{1,9}$/.test(query)) byNumber.push({ sequence: Number(query) });
    if (prefixed) {
      byNumber.push({
        sequence: Number(prefixed[2]),
        number: { startsWith: prefixed[1], mode: 'insensitive' },
      });
    }
    if (related.customerIds?.length)
      byNumber.push({ customerId: { in: related.customerIds } });
    if (related.vehicleIds?.length)
      byNumber.push({ vehicleId: { in: related.vehicleIds } });
    const rows = await this.prisma.workOrder.findMany({
      where: {
        workshopId: access.workshopId,
        AND: [visibleTo(access), { OR: byNumber }],
      },
      orderBy: [{ sequence: 'desc' }],
      take: limit,
      select: {
        id: true,
        number: true,
        status: true,
        receivedAt: true,
        vehicle: {
          select: { id: true, plate: true, brand: true, model: true },
        },
        customer: { select: { id: true, name: true, phone: true } },
      },
    });
    return rows;
  }

  async listMechanics(access: Access) {
    const members = await this.prisma.membership.findMany({
      where: {
        workshopId: access.workshopId,
        role: { in: ['MECHANIC', 'OWNER'] },
        status: 'ACTIVE',
      },
      select: { ...person.select, role: true },
      orderBy: [{ user: { name: 'asc' } }, { userId: 'asc' }],
    });
    return members.map(({ userId, user, role }) => ({
      id: userId,
      name: user.name,
      role,
    }));
  }

  /** OT-04 y OT-05. El problema informado al ingreso se conserva aparte. */
  async updateDiagnosis(access: Access, id: string, dto: UpdateDiagnosisDto) {
    return this.mutate(access, id, async (tx, order, now) => {
      if (isClosed(order.status)) throw workOrderClosed();
      await tx.workOrder.update({
        where: { id: order.id },
        data: {
          diagnosis: dto.diagnosis,
          technicalNotes: dto.technicalNotes ?? null,
          diagnosisById: access.userId,
          diagnosisAt: now,
          ...this.takeIfUnassigned(access, order),
        },
      });
    });
  }

  async inspect(access: Access, id: string, dto: InspectionDto) {
    if (access.role !== 'OWNER' && access.role !== 'MECHANIC')
      throw forbidden();
    return this.mutate(access, id, async (tx, order, now) => {
      if (isClosed(order.status)) throw workOrderClosed();
      if (access.role === 'MECHANIC' && order.mechanicId !== access.userId)
        throw forbidden();
      const config = await this.lockedConfig(tx, access);
      const latest = await tx.workOrderInspection.findFirst({
        where: { workshopId: access.workshopId, workOrderId: id },
        orderBy: { version: 'desc' },
        select: { version: true, checks: true },
      });
      if ((latest?.version ?? 0) !== dto.version)
        throw conflict(
          'INSPECTION_CHANGED',
          'Otra persona actualizó el control. Recargá la orden antes de continuar.',
        );
      const template = pointsFor(latest ?? undefined, config.points);
      if (
        template.length !== dto.checks.length ||
        template.some(({ key }, index) => dto.checks[index].key !== key)
      ) {
        throw conflict(
          'INSPECTION_CHANGED',
          'Los controles del taller cambiaron. Recargá la orden antes de continuar.',
        );
      }
      await tx.workOrderInspection.create({
        data: {
          workshopId: access.workshopId,
          workOrderId: id,
          authorId: access.userId,
          createdAt: now,
          version: dto.version + 1,
          notes: dto.notes.trim(),
          checks: dto.checks.map(({ result, note }, index) => ({
            ...template[index],
            result,
            note: note.trim(),
          })),
        },
      });
    });
  }

  /** OT-09 y OT-11 · Entrega estimada y checklist de recepción (Dueño y Recepción). */
  async updateReception(access: Access, id: string, dto: UpdateReceptionDto) {
    return this.mutate(access, id, async (tx, order, now) => {
      if (isClosed(order.status)) throw workOrderClosed();
      checkEditVersion(order.editVersion, dto.editVersion);
      const estimated = dto.estimatedDeliveryAt
        ? new Date(dto.estimatedDeliveryAt)
        : null;
      if (estimated && estimated < order.receivedAt) {
        throw validation({
          estimatedDeliveryAt:
            'La entrega estimada no puede ser anterior al ingreso.',
        });
      }
      await tx.workOrder.update({
        where: { id: order.id },
        data: {
          estimatedDeliveryAt: estimated,
          fuelLevel: dto.fuelLevel,
          damages: dto.damages,
          belongings: dto.belongings,
          receptionUpdatedById: access.userId,
          receptionUpdatedAt: now,
        },
      });
    });
  }

  edit(access: Access, id: string, dto: EditWorkOrderDto) {
    return this.mutate(access, id, (tx, order, now) =>
      applyEdit(tx, access, order.id, dto, now),
    );
  }

  /** Asigna un mecánico o dueño activo del mismo taller, o lo quita con null. */
  async assignMechanic(access: Access, id: string, dto: AssignMechanicDto) {
    return this.mutate(access, id, async (tx, order) => {
      if (isClosed(order.status)) throw workOrderClosed();
      checkEditVersion(order.editVersion, dto.editVersion);
      await validateMechanic(tx, access, dto.mechanicId);
      await tx.workOrder.update({
        where: { id: order.id },
        data: { mechanicId: dto.mechanicId },
      });
    });
  }

  /**
   * OT-06, OT-12 y OT-13. Valida la transición y el rol; guarda estado anterior, nuevo, usuario,
   * fecha y observación en la misma transacción. Si algo se rechaza, no cambia nada.
   */
  async changeStatus(access: Access, id: string, dto: ChangeStatusDto) {
    return this.mutate(access, id, async (tx, order, now) => {
      if (
        order.status !== dto.expectedStatus ||
        order.statusVersion !== dto.expectedStatusVersion
      ) {
        throw conflict(
          'STATUS_CHANGED',
          'Otra persona cambió el estado de la orden. Revisá el estado actual.',
          {
            currentStatus: order.status,
            currentStatusVersion: order.statusVersion,
          },
        );
      }
      const config = await this.lockedConfig(tx, access);
      const kind = transitionKind(order.status, dto.status, config.disabled);
      if (!kind) {
        throw conflict(
          'INVALID_TRANSITION',
          'La orden no puede pasar a ese estado desde el estado actual.',
          {
            currentStatus: order.status,
          },
        );
      }
      if (!canPerform(access.role, kind)) throw forbidden();
      if (dto.status === 'CANCELLED' && !dto.note) {
        throw validation({ note: 'Ingresá el motivo de la cancelación.' });
      }
      await tx.workOrder.update({
        where: { id: order.id },
        data: {
          status: dto.status,
          statusVersion: { increment: 1 },
          statusChangedAt: now,
          // Finalizada (OT-13) = Lista para entregar. Reabrir quita la marca de finalización.
          ...(dto.status === 'READY_FOR_DELIVERY' ||
          (dto.status === 'DELIVERED' && order.status !== 'READY_FOR_DELIVERY')
            ? { finishedAt: now }
            : {}),
          ...(order.status === 'READY_FOR_DELIVERY' && !isClosed(dto.status)
            ? { finishedAt: null }
            : {}),
          ...(dto.status === 'DELIVERED' ? { deliveredAt: now } : {}),
          ...(dto.status === 'CANCELLED' ? { cancelledAt: now } : {}),
          ...this.takeIfUnassigned(access, order),
        },
      });
      await tx.workOrderStatusChange.create({
        data: {
          workshopId: access.workshopId,
          workOrderId: order.id,
          fromStatus: order.status,
          toStatus: dto.status,
          userId: access.userId,
          note: dto.note ?? null,
          createdAt: now,
        },
      });
    });
  }

  /** HIS-03. Historial de estados, del más antiguo al más reciente. */
  async history(access: Access, id: string) {
    await this.findVisible(access, id);
    const changes = await this.prisma.workOrderStatusChange.findMany({
      where: { workshopId: access.workshopId, workOrderId: id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        fromStatus: true,
        toStatus: true,
        note: true,
        createdAt: true,
        user: person,
      },
    });
    const statuses = changes.map(({ user, ...change }) => ({
      ...change,
      user: toPerson(user),
    }));
    if (!hasPermission(access.role, 'workOrders.open')) return statuses;
    const edits = await this.prisma.workOrderEdit.findMany({
      where: { workshopId: access.workshopId, workOrderId: id },
      orderBy: { version: 'asc' },
      select: {
        version: true,
        changes: true,
        reason: true,
        createdAt: true,
        author: person,
      },
    });
    return [
      ...statuses,
      ...edits.map(({ author, version, ...edit }) => ({
        ...edit,
        id: 'edit-' + version,
        user: toPerson(author),
      })),
    ].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  /**
   * OT-08. Idempotente por `operationId`: un reintento con los mismos datos devuelve la línea
   * existente (`created: false`); con otros datos responde 409. El consumo de catálogo se
   * registra en la misma transacción y con el mismo identificador.
   */
  async addItem(access: Access, id: string, dto: CreateWorkOrderItemDto) {
    if (dto.productId && dto.type !== 'PART') {
      throw validation({
        productId: 'Solo los repuestos pueden vincularse al catálogo.',
      });
    }
    if (dto.negativeStockReason) {
      if (!dto.productId) {
        throw validation({
          negativeStockReason: 'Elegí un repuesto del catálogo.',
        });
      }
      if (!hasPermission(access.role, 'inventory.allowNegative'))
        throw forbidden();
    }
    const replay = await this.findReplay(access, id, dto);
    if (replay) return { created: false, item: replay };
    try {
      return await this.prisma.$transaction(async (tx) => {
        const order = await lockWorkOrder(tx, access, id);
        // Otro pedido con el mismo ID pudo completarse mientras esperábamos el bloqueo.
        const concurrent = await this.findReplay(access, id, dto, tx);
        if (concurrent) return { created: false, item: concurrent };
        if (isClosed(order.status)) throw workOrderClosed();
        const product = dto.productId
          ? await this.inventory.lockProduct(tx, access, dto.productId)
          : null;
        const description = product?.name ?? dto.description;
        if (!description)
          throw validation({ description: 'Ingresá la descripción.' });
        const taken = this.takeIfUnassigned(access, order);
        if (taken.mechanicId)
          await tx.workOrder.update({ where: { id: order.id }, data: taken });
        const item = await tx.workOrderItem.create({
          data: {
            workshopId: access.workshopId,
            workOrderId: order.id,
            operationId: dto.operationId,
            type: dto.type,
            description,
            code: product?.code ?? dto.code ?? null,
            productId: product?.id,
            quantity: new Prisma.Decimal(dto.quantity),
            loadedById: access.userId,
          },
          select: itemSelect,
        });
        if (product) {
          await this.inventory.consume(tx, access, product, {
            operationId: item.operationId,
            quantity: item.quantity,
            workOrderId: order.id,
            workOrderItemId: item.id,
            negativeStockReason: dto.negativeStockReason,
          });
        }
        return { created: true, item: toItem(item) };
      });
    } catch (error) {
      // Dos envíos simultáneos con el mismo identificador: uno crea y el otro recibe la misma línea.
      if (!isUniqueViolation(error)) throw error;
      const concurrent = await this.findReplay(access, id, dto);
      if (concurrent) return { created: false, item: concurrent };
      if (dto.productId)
        await this.inventory.assertOperationAvailable(access, dto.operationId);
      throw error;
    }
  }

  /** Las líneas no se borran: se anulan una vez, con motivo, y quedan en la ficha. */
  async voidItem(
    access: Access,
    id: string,
    itemId: string,
    dto: VoidWorkOrderItemDto,
  ) {
    const item = await this.prisma.$transaction(async (tx) => {
      const order = await lockWorkOrder(tx, access, id);
      if (isClosed(order.status)) throw workOrderClosed();
      const existing = await tx.workOrderItem.findFirst({
        where: {
          workshopId: access.workshopId,
          workOrderId: order.id,
          id: itemId,
        },
        select: { id: true, voidedAt: true },
      });
      if (!existing) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'ITEM_NOT_FOUND',
          message: 'No se encontró la línea en esta orden.',
        });
      }
      if (existing.voidedAt)
        throw conflict('ITEM_ALREADY_VOIDED', 'La línea ya estaba anulada.');
      return tx.workOrderItem.update({
        where: { id: existing.id },
        data: {
          voidedAt: new Date(),
          voidedById: access.userId,
          voidReason: dto.reason,
        },
        select: itemSelect,
      });
    });
    return toItem(item);
  }

  async returnItem(
    access: Access,
    id: string,
    itemId: string,
    dto: ReturnStockDto,
  ) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const order = await lockWorkOrder(tx, access, id);
        return this.inventory.returnFromItem(
          tx,
          access,
          {
            workOrderId: order.id,
            workOrderItemId: itemId.toLowerCase(),
          },
          dto,
        );
      });
    } catch (error) {
      if (isUniqueViolation(error))
        await this.inventory.assertOperationAvailable(access, dto.operationId);
      throw error;
    }
  }

  private async findVisible(access: Access, id: string, tx: Tx = this.prisma) {
    const order = await tx.workOrder.findFirst({
      where: { workshopId: access.workshopId, id, ...visibleTo(access) },
      select: { id: true },
    });
    if (!order) throw workOrderNotFound();
    return order;
  }

  /** Un mecánico que trabaja una orden sin asignar la toma (decisión 0003). */
  private takeIfUnassigned(access: Access, order: LockedOrder) {
    return access.role === 'MECHANIC' && order.mechanicId === null
      ? { mechanicId: access.userId }
      : {};
  }

  private async mutate(
    access: Access,
    id: string,
    change: (tx: Tx, order: LockedOrder, now: Date) => Promise<void>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const order = await lockWorkOrder(tx, access, id);
      await change(tx, order, new Date());
      const updated = await tx.workOrder.findUniqueOrThrow({
        where: { id: order.id },
        select: workOrderDetails,
      });
      return toDetail(access, updated);
    });
  }

  private async findReplay(
    access: Access,
    id: string,
    dto: CreateWorkOrderItemDto,
    tx: Tx = this.prisma,
  ) {
    const existing = await tx.workOrderItem.findUnique({
      where: {
        workshopId_operationId: {
          workshopId: access.workshopId,
          operationId: dto.operationId,
        },
      },
      select: { ...itemSelect, workOrderId: true },
    });
    if (!existing) return null;
    const { workOrderId, ...item } = existing;
    const consumption = item.stockMovements.find(
      ({ type }) => type === 'CONSUMPTION',
    );
    const same =
      workOrderId === id.toLowerCase() &&
      existing.type === dto.type &&
      existing.productId === (dto.productId ?? null) &&
      (existing.productId
        ? (consumption?.negativeStockReason ?? null) ===
          (dto.negativeStockReason ?? null)
        : existing.description === dto.description &&
          existing.code === (dto.code ?? null)) &&
      existing.quantity.equals(new Prisma.Decimal(dto.quantity));
    if (!same) {
      throw conflict(
        'OPERATION_ID_REUSED',
        'Ese identificador de operación ya se usó con otros datos.',
      );
    }
    // El reintento también respeta el alcance del mecánico.
    await this.findVisible(access, id, tx);
    return toItem(item);
  }
}
