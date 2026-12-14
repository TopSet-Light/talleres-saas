import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type WorkOrderStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { Access } from '../auth/access';
import { lineAmount, MAX_AMOUNT } from '../estimates/estimate-money';
import { lockWorkOrder } from '../work-orders/work-order-lock';
import { conflict, workOrderNotFound } from '../work-orders/work-order-view';
import { NumberingService } from '../workshop-settings/numbering.service';
import { WorkshopSettingsService } from '../workshop-settings/workshop-settings.service';
import type {
  AdjustPaymentDto,
  CreateSettlementDto,
  ListBillingDto,
  RegisterPaymentDto,
} from './dto';
import { createPaymentReceipt } from './payment-receipt';

type Tx = Prisma.TransactionClient;
type OrderKey = { workshopId: string; workOrderId: string };
const zero = new Prisma.Decimal(0);

const settlementSelect = {
  id: true,
  number: true,
  total: true,
  createdAt: true,
  createdById: true,
  items: {
    orderBy: { position: 'asc' },
    select: {
      workOrderItemId: true,
      type: true,
      description: true,
      code: true,
      quantity: true,
      unitPrice: true,
      amount: true,
    },
  },
} as const satisfies Prisma.SettlementSelect;

const paymentSelect = {
  id: true,
  operationId: true,
  amount: true,
  method: true,
  type: true,
  createdAt: true,
  createdById: true,
} as const satisfies Prisma.WorkOrderPaymentSelect;

const adjustmentSelect = {
  id: true,
  paymentId: true,
  operationId: true,
  type: true,
  amount: true,
  reason: true,
  createdAt: true,
  createdById: true,
} as const satisfies Prisma.WorkOrderPaymentAdjustmentSelect;

function paymentNotFound() {
  return new NotFoundException({
    statusCode: 404,
    code: 'PAYMENT_NOT_FOUND',
    message: 'No encontramos ese cobro en la orden.',
  });
}

function canSettle(status: WorkOrderStatus) {
  return status === 'READY_FOR_DELIVERY' || status === 'DELIVERED';
}

function invalidItems(message: string) {
  return new BadRequestException({
    statusCode: 400,
    code: 'VALIDATION_ERROR',
    message: 'Revisá los datos ingresados.',
    fields: { items: message },
  });
}

function sumAmounts(items: ReadonlyArray<{ amount: Prisma.Decimal }>) {
  return items.reduce((sum, item) => sum.plus(item.amount), zero);
}

@Injectable()
export class SettlementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numbering: NumberingService,
    private readonly audit: AuditService,
    private readonly settings: WorkshopSettingsService,
  ) {}

  async listBilling({ workshopId }: Access, query: ListBillingDto) {
    const page = query.page ?? 1;
    const size = 30;
    const pattern = `%${(query.q ?? '').replace(/[\\%_]/g, '\\$&')}%`;
    const search = query.q
      ? Prisma.sql`AND (ot.numero ILIKE ${pattern} OR liq.numero ILIKE ${pattern} OR cliente.name ILIKE ${pattern})`
      : Prisma.empty;
    const method = query.method
      ? Prisma.sql`AND EXISTS (
          SELECT 1 FROM cobro_ot c
          WHERE c.taller_id = ot.taller_id AND c.orden_id = ot.id AND c.medio::text = ${query.method}
        )`
      : Prisma.empty;
    const net = Prisma.sql`COALESCE(cobros.total, 0) + COALESCE(ajustes.total, 0)`;
    const balanceConditions = {
      pending: Prisma.sql`AND liq.total > (${net})`,
      paid: Prisma.sql`AND liq.total <= (${net})`,
      unsettled: Prisma.sql`AND liq.id IS NULL`,
    };
    const sort = query.sort === 'oldest' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        number: string;
        customerName: string | null;
        settlementNumber: string | null;
        total: Prisma.Decimal | null;
        totalPaid: Prisma.Decimal;
        cancelled: boolean;
      }[]
    >`
      SELECT ot.id, ot.numero AS number, cliente.name AS "customerName",
             liq.numero AS "settlementNumber", liq.total, (${net}) AS "totalPaid",
             ot.estado = 'CANCELLED' AS cancelled
      FROM orden_trabajo ot
      JOIN cliente ON cliente.taller_id = ot.taller_id AND cliente.id = ot.cliente_id
      LEFT JOIN liquidacion liq ON liq.taller_id = ot.taller_id AND liq.orden_id = ot.id
      LEFT JOIN LATERAL (
        SELECT SUM(c.importe) AS total, MAX(c.created_at) AS latest
        FROM cobro_ot c WHERE c.taller_id = ot.taller_id AND c.orden_id = ot.id
      ) cobros ON TRUE
      LEFT JOIN LATERAL (
        SELECT SUM(a.importe) AS total, MAX(a.created_at) AS latest
        FROM ajuste_cobro_ot a WHERE a.taller_id = ot.taller_id AND a.orden_id = ot.id
      ) ajustes ON TRUE
      WHERE ot.taller_id = ${workshopId}::uuid
        AND (ot.estado <> 'CANCELLED' OR liq.id IS NOT NULL OR cobros.latest IS NOT NULL)
        ${search} ${method} ${query.balance ? balanceConditions[query.balance] : Prisma.empty}
      ORDER BY GREATEST(ot.ingreso_at, liq.created_at, cobros.latest, ajustes.latest) ${sort}, ot.id ${sort}
      LIMIT ${size + 1} OFFSET ${(page - 1) * size}
    `;
    return {
      items: rows
        .slice(0, size)
        .map(({ total, totalPaid, cancelled, ...order }) => {
          const remainder = total?.minus(totalPaid);
          return {
            ...order,
            total: total?.toFixed(2) ?? null,
            totalPaid: totalPaid.toFixed(2),
            balance:
              remainder === undefined
                ? null
                : Prisma.Decimal.max(remainder, zero).toFixed(2),
            canRegisterPayment:
              !cancelled &&
              (remainder === undefined || remainder.greaterThan(0)),
          };
        }),
      hasMore: rows.length > size,
    };
  }

  getBilling(access: Access, workOrderId: string) {
    const key = { workshopId: access.workshopId, workOrderId };
    return this.prisma.$transaction(
      async (tx) => {
        const order = await tx.workOrder.findUnique({
          where: {
            workshopId_id: { workshopId: key.workshopId, id: workOrderId },
          },
          select: { status: true },
        });
        if (!order) throw workOrderNotFound();
        return this.billing(tx, key, order.status);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  create(access: Access, workOrderId: string, dto: CreateSettlementDto) {
    const key = { workshopId: access.workshopId, workOrderId };
    return this.prisma.$transaction(async (tx) => {
      const order = await lockWorkOrder(tx, access, workOrderId);
      const prices = new Map(
        dto.items.map(({ workOrderItemId, unitPrice }) => [
          workOrderItemId,
          new Prisma.Decimal(unitPrice),
        ]),
      );
      if (prices.size !== dto.items.length) {
        throw invalidItems('Ingresá un solo precio por cada ítem.');
      }
      const settlement = await this.findSettlement(tx, key);
      if (settlement) {
        if (
          prices.size !== settlement.items.length ||
          settlement.items.some(
            (item) => !prices.get(item.workOrderItemId)?.equals(item.unitPrice),
          )
        ) {
          throw conflict(
            'SETTLEMENT_ALREADY_EXISTS',
            'La orden ya tiene una liquidación definitiva.',
          );
        }
        return this.billing(tx, key, order.status);
      }
      if (!canSettle(order.status)) {
        throw conflict(
          'WORK_ORDER_NOT_READY_TO_SETTLE',
          'La orden debe estar lista para entregar o entregada.',
          { currentStatus: order.status },
        );
      }

      const items = await tx.workOrderItem.findMany({
        where: { ...key, voidedAt: null },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          type: true,
          description: true,
          code: true,
          quantity: true,
        },
      });
      if (!items.length || prices.size !== items.length) {
        throw invalidItems(
          'Ingresá un precio por cada ítem activo de esta orden.',
        );
      }
      const snapshots = items.map(({ id, ...item }, position) => {
        const unitPrice = prices.get(id);
        if (!unitPrice)
          throw invalidItems(
            'Ingresá un precio por cada ítem activo de esta orden.',
          );
        return {
          ...key,
          ...item,
          workOrderItemId: id,
          position,
          unitPrice,
          amount: lineAmount(item.quantity, unitPrice),
        };
      });
      const total = sumAmounts(snapshots);
      if (total.greaterThan(MAX_AMOUNT))
        throw invalidItems('El total supera el máximo permitido.');

      // El bloqueo de la orden serializa la liquidación con cambios de estado, ítems y cobros.
      const { number, value: sequence } = await this.numbering.allocate(
        tx,
        key.workshopId,
        'SETTLEMENT',
      );
      await tx.settlement.create({
        data: { ...key, number, sequence, total, createdById: access.userId },
      });
      await tx.settlementItem.createMany({ data: snapshots });
      return this.billing(tx, key, order.status);
    });
  }

  registerPayment(
    access: Access,
    workOrderId: string,
    dto: RegisterPaymentDto,
  ) {
    const key = { workshopId: access.workshopId, workOrderId };
    return this.prisma.$transaction(async (tx) => {
      const order = await lockWorkOrder(tx, access, workOrderId);
      const amount = new Prisma.Decimal(dto.amount);
      const operation = { ...key, operationId: dto.operationId };
      const previous = await tx.workOrderPayment.findUnique({
        where: { workshopId_workOrderId_operationId: operation },
        select: { amount: true, method: true },
      });
      if (previous) {
        if (!previous.amount.equals(amount) || previous.method !== dto.method) {
          throw conflict(
            'PAYMENT_OPERATION_REUSED',
            'El identificador ya se usó con otros datos de cobro.',
          );
        }
        return this.billing(tx, key, order.status);
      }
      if (order.status === 'CANCELLED') {
        throw conflict('WORK_ORDER_CANCELLED', 'La orden está cancelada.');
      }

      const settlement = await this.checkPaymentIncrease(tx, key, amount);
      const payment = await tx.workOrderPayment.create({
        data: {
          ...operation,
          amount,
          method: dto.method,
          type: settlement ? 'PAYMENT' : 'ADVANCE',
          createdById: access.userId,
        },
      });
      await this.audit.record(tx, access, {
        action: 'payment.registered',
        entityType: 'payment',
        entityId: payment.id,
        changes: { amount: { from: null, to: amount.toFixed(2) } },
        details: { workOrderId, method: payment.method, type: payment.type },
      });
      return this.billing(tx, key, order.status);
    });
  }

  async getPaymentReceipt(
    access: Access,
    workOrderId: string,
    paymentId: string,
  ) {
    const payment = await this.prisma.workOrderPayment.findUnique({
      where: {
        workshopId_workOrderId_id: {
          workshopId: access.workshopId,
          workOrderId,
          id: paymentId,
        },
      },
      select: {
        ...paymentSelect,
        workOrder: {
          select: {
            number: true,
            mileage: true,
            reportedIssue: true,
            diagnosis: true,
            inspections: {
              orderBy: { version: 'desc' },
              take: 1,
              select: { checks: true, notes: true },
            },
            fuelLevel: true,
            damages: true,
            belongings: true,
            customer: { select: { name: true } },
            vehicle: { select: { brand: true, model: true, plate: true } },
            workshop: {
              select: {
                name: true,
                orderSettings: true,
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
            settlement: { select: settlementSelect },
          },
        },
      },
    });
    if (!payment) throw paymentNotFound();
    const key = { workshopId: access.workshopId, workOrderId };
    const payments = await this.prisma.workOrderPayment.findMany({
      where: {
        ...key,
        OR: [
          { createdAt: { lt: payment.createdAt } },
          { createdAt: payment.createdAt, id: { lte: payment.id } },
        ],
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: paymentSelect,
    });
    const adjustments = await this.prisma.workOrderPaymentAdjustment.findMany({
      where: {
        ...key,
        // Los ajustes posteriores al comprobante pertenecen al historial de cobros.
        paymentId: {
          in: payments
            .filter(({ id }) => id !== payment.id)
            .map(({ id }) => id),
        },
        createdAt: { lte: payment.createdAt },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: adjustmentSelect,
    });
    // CFG-03: el comprobante se arma con los datos comerciales vigentes del taller de la sesión.
    const { name, settings } = payment.workOrder.workshop;
    const workshop = {
      name,
      taxId: settings?.taxId ?? null,
      address: settings?.address ?? null,
      locality: settings?.locality ?? null,
      phone: settings?.contactPhone ?? null,
      email: settings?.contactEmail ?? null,
      footer: settings?.documentFooter ?? null,
      logo: await this.settings.readLogoForPdf(access),
    };
    return createPaymentReceipt(workshop, payment, payments, adjustments);
  }

  adjustPayment(
    access: Access,
    workOrderId: string,
    paymentId: string,
    dto: AdjustPaymentDto,
  ) {
    const key = { workshopId: access.workshopId, workOrderId };
    const amount = new Prisma.Decimal(dto.amount);
    const isRefund = dto.type === 'REFUND';
    if (isRefund && amount.lessThan(0)) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Revisá los datos ingresados.',
        fields: { amount: 'Ingresá un importe positivo para la devolución.' },
      });
    }
    const delta = isRefund ? amount.negated() : amount;
    return this.prisma.$transaction(async (tx) => {
      const order = await lockWorkOrder(tx, access, workOrderId);
      const payment = await tx.workOrderPayment.findUnique({
        where: { workshopId_workOrderId_id: { ...key, id: paymentId } },
        select: { id: true, amount: true },
      });
      if (!payment) throw paymentNotFound();
      const operation = { ...key, operationId: dto.operationId };
      const previous = await tx.workOrderPaymentAdjustment.findUnique({
        where: { workshopId_workOrderId_operationId: operation },
        select: adjustmentSelect,
      });
      if (previous) {
        if (
          previous.paymentId !== payment.id ||
          previous.type !== dto.type ||
          previous.reason !== dto.reason ||
          !previous.amount.equals(delta)
        ) {
          throw conflict(
            'PAYMENT_ADJUSTMENT_OPERATION_REUSED',
            'El identificador ya se usó con otros datos de ajuste.',
          );
        }
        return this.billing(tx, key, order.status);
      }

      const offsets = await tx.workOrderPaymentAdjustment.aggregate({
        where: { ...key, paymentId: payment.id },
        _sum: { amount: true },
      });
      const before = payment.amount.plus(offsets._sum.amount ?? zero);
      const after = before.plus(delta);
      if (after.lessThan(0)) {
        throw conflict(
          'PAYMENT_ADJUSTMENT_EXCEEDS_PAYMENT',
          'El importe supera el neto disponible de este cobro.',
        );
      }
      if (delta.greaterThan(0)) {
        if (order.status === 'CANCELLED') {
          throw conflict('WORK_ORDER_CANCELLED', 'La orden está cancelada.');
        }
        await this.checkPaymentIncrease(tx, key, delta);
      }

      const adjustment = await tx.workOrderPaymentAdjustment.create({
        data: {
          ...operation,
          paymentId: payment.id,
          type: dto.type,
          amount: delta,
          reason: dto.reason,
          createdById: access.userId,
        },
      });
      await this.audit.record(tx, access, {
        action: isRefund ? 'payment.refunded' : 'payment.corrected',
        entityType: 'payment',
        entityId: payment.id,
        reference: adjustment.id,
        changes: { amount: { from: before.toFixed(2), to: after.toFixed(2) } },
        details: { workOrderId, reason: dto.reason, amount: delta.toFixed(2) },
      });
      return this.billing(tx, key, order.status);
    });
  }

  private async checkPaymentIncrease(
    tx: Tx,
    key: OrderKey,
    amount: Prisma.Decimal,
  ) {
    const settlement = await tx.settlement.findUnique({
      where: { workshopId_workOrderId: key },
      select: { total: true },
    });
    const payments = await tx.workOrderPayment.aggregate({
      where: key,
      _sum: { amount: true },
    });
    const adjustments = await tx.workOrderPaymentAdjustment.aggregate({
      where: key,
      _sum: { amount: true },
    });
    const updatedPaid = (payments._sum.amount ?? zero)
      .plus(adjustments._sum.amount ?? zero)
      .plus(amount);
    if (updatedPaid.greaterThan(settlement?.total ?? MAX_AMOUNT)) {
      throw conflict(
        'PAYMENT_EXCEEDS_BALANCE',
        settlement
          ? 'El importe supera el saldo pendiente.'
          : 'El total de anticipos supera el máximo permitido.',
      );
    }
    return settlement;
  }

  private findSettlement(tx: Tx, key: OrderKey) {
    return tx.settlement.findUnique({
      where: { workshopId_workOrderId: key },
      select: settlementSelect,
    });
  }

  private async billing(tx: Tx, key: OrderKey, status: WorkOrderStatus) {
    const settlement = await this.findSettlement(tx, key);
    const payments = await tx.workOrderPayment.findMany({
      where: key,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: paymentSelect,
    });
    const adjustments = await tx.workOrderPaymentAdjustment.findMany({
      where: key,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: adjustmentSelect,
    });
    const adjustmentTotals = new Map<string, Prisma.Decimal>();
    for (const adjustment of adjustments) {
      const current = adjustmentTotals.get(adjustment.paymentId) ?? zero;
      adjustmentTotals.set(
        adjustment.paymentId,
        current.plus(adjustment.amount),
      );
    }
    const totalPaid = sumAmounts(payments).plus(sumAmounts(adjustments));
    const remainder = settlement?.total.minus(totalPaid);
    const balance = remainder && Prisma.Decimal.max(remainder, zero);
    return {
      workOrderId: key.workOrderId,
      currency: 'ARS',
      canSettle: !settlement && canSettle(status),
      canRegisterPayment:
        status !== 'CANCELLED' &&
        (balance === undefined || balance.greaterThan(0)),
      settlement: settlement && {
        ...settlement,
        total: settlement.total.toFixed(2),
        items: settlement.items.map((item) => ({
          ...item,
          quantity: item.quantity.toFixed(),
          unitPrice: item.unitPrice.toFixed(2),
          amount: item.amount.toFixed(2),
        })),
      },
      totalPaid: totalPaid.toFixed(2),
      balance: balance?.toFixed(2) ?? null,
      credit: remainder?.isNegative() ? remainder.abs().toFixed(2) : '0.00',
      payments: payments.map((payment) => ({
        ...payment,
        amount: payment.amount.toFixed(2),
        netAmount: payment.amount
          .plus(adjustmentTotals.get(payment.id) ?? zero)
          .toFixed(2),
      })),
      adjustments: adjustments.map((adjustment) => ({
        ...adjustment,
        amount: adjustment.amount.toFixed(2),
      })),
    };
  }
}
