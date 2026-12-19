import { isDeepStrictEqual } from 'node:util';
import type { EstimateItemDto } from '../estimates/dto';
import { billingPage } from './billing-page';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type WorkOrderStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { Access } from '../auth/access';
import {
  computeTotals,
  lineAmount,
  MAX_AMOUNT,
} from '../estimates/estimate-money';
import { lockWorkOrder } from '../work-orders/work-order-lock';
import { conflict, workOrderNotFound } from '../work-orders/work-order-view';
import { NumberingService } from '../workshop-settings/numbering.service';
import { WorkshopSettingsService } from '../workshop-settings/workshop-settings.service';
import type {
  AdjustPaymentDto,
  CreateSettlementDto,
  ManualSettlementDto,
  QuickSettlementDto,
  PaymentBreakdownDto,
  SupplementDto,
  ListBillingDto,
  RegisterPaymentDto,
} from './dto';
import { createPaymentReceipt, hasChecklist } from './payment-receipt';

type Tx = Prisma.TransactionClient;
type OrderKey = { workshopId: string; workOrderId: string };
const zero = new Prisma.Decimal(0);

function snapshotConcepts(items?: EstimateItemDto[] | null) {
  return (items ?? []).map(
    ({ description, type, code, quantity, unitPrice }) => ({
      type,
      description,
      code: code ?? null,
      quantity: new Prisma.Decimal(quantity).toFixed(),
      unitPrice: new Prisma.Decimal(unitPrice).toFixed(2),
      amount: lineAmount(quantity, unitPrice).toFixed(2),
    }),
  );
}
function conceptsTotal(items: ReturnType<typeof snapshotConcepts>) {
  return items.reduce(
    (sum, item) => sum.plus(item.amount),
    new Prisma.Decimal(0),
  );
}

function settlementTotals(
  subtotal: Prisma.Decimal,
  discount: CreateSettlementDto['discount'],
) {
  if (subtotal.gt(MAX_AMOUNT))
    throw invalidItems('El subtotal supera el máximo permitido.');
  if (
    discount &&
    new Prisma.Decimal(discount.value).gt(
      discount.type === 'PERCENT' ? 100 : subtotal,
    )
  )
    throw invalidItems(
      'El descuento no puede superar el subtotal ni el 100 %.',
    );
  const { total, discountAmount } = computeTotals([subtotal], discount ?? null);
  return {
    total,
    discount: discount
      ? {
          type: discount.type,
          value: new Prisma.Decimal(discount.value).toFixed(2),
          amount: discountAmount.toFixed(2),
        }
      : undefined,
  };
}

function sameDiscount(
  saved: Prisma.JsonValue,
  discount: CreateSettlementDto['discount'],
) {
  if (!discount) return saved == null;
  const previous = saved as { type: string; value: string } | null;
  return (
    previous?.type === discount.type &&
    previous.value === new Prisma.Decimal(discount.value).toFixed(2)
  );
}

function snapshotBreakdown(input: PaymentBreakdownDto) {
  const concepts = snapshotConcepts(input.concepts);
  const { total, discount } = settlementTotals(
    conceptsTotal(concepts),
    input.discount,
  );
  return { concepts, discount: discount ?? null, total: total.toFixed(2) };
}

// Para reimpresiones, payments solo contiene movimientos hasta el folio solicitado.
function breakdownAt(payments: readonly { breakdown: Prisma.JsonValue }[]) {
  const saved = payments.find((payment) => payment.breakdown !== null)
    ?.breakdown as ReturnType<typeof snapshotBreakdown> | undefined;
  return saved
    ? {
        concepts: saved.concepts,
        discount: saved.discount,
        manualDescription: null,
      }
    : undefined;
}

const settlementSelect = {
  quick: true,
  concepts: true,
  discount: true,
  supplements: {
    orderBy: { sequence: 'asc' },
    select: {
      id: true,
      number: true,
      description: true,
      concepts: true,
      discount: true,
      amount: true,
      createdAt: true,
      createdById: true,
    },
  },
  manualDescription: true,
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
  receiptSequence: true,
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
  return status !== 'CANCELLED';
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
    return billingPage(this.prisma, workshopId, query);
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

  resetBilling(access: Access, workOrderId: string, operationId: string) {
    const key = { workshopId: access.workshopId, workOrderId };
    return this.prisma.$transaction(async (tx) => {
      await lockWorkOrder(tx, access, workOrderId);
      const event = {
        action: 'billing.reset',
        entityType: 'workOrder',
        entityId: workOrderId,
        reference: operationId,
      } as const;
      const previous = await tx.auditEvent.findFirst({
        where: { workshopId: key.workshopId, ...event },
        select: { id: true },
      });
      if (previous) return;

      const adjustments = await tx.workOrderPaymentAdjustment.deleteMany({
        where: key,
      });
      const payments = await tx.workOrderPayment.deleteMany({ where: key });
      const items = await tx.settlementItem.deleteMany({ where: key });
      const supplements = await tx.settlementSupplement.deleteMany({
        where: key,
      });
      const settlement = await tx.settlement.deleteMany({ where: key });
      await this.audit.record(tx, access, {
        ...event,
        changes: {
          adjustments: { from: adjustments.count, to: 0 },
          payments: { from: payments.count, to: 0 },
          settlementItems: { from: items.count, to: 0 },
          supplements: { from: supplements.count, to: 0 },
          settlement: { from: settlement.count, to: 0 },
        },
      });
    });
  }

  create(
    access: Access,
    workOrderId: string,
    dto: CreateSettlementDto | ManualSettlementDto | QuickSettlementDto,
  ) {
    const key = { workshopId: access.workshopId, workOrderId };
    return this.prisma.$transaction(async (tx) => {
      const order = await lockWorkOrder(tx, access, workOrderId);
      if ('items' in dto || 'description' in dto) {
        await this.ensureSettlement(tx, key, access, order.status, dto);
      } else {
        await this.ensureSettlement(
          tx,
          key,
          access,
          order.status,
          {
            description: 'Trabajo de la orden · importe global',
            total: dto.total,
          },
          true,
        );
      }
      return this.billing(tx, key, order.status);
    });
  }

  // Invocar siempre con la OT bloqueada, tanto al liquidar como en el primer pago parcial.
  private async ensureSettlement(
    tx: Tx,
    key: OrderKey,
    access: Access,
    status: WorkOrderStatus,
    dto: CreateSettlementDto | ManualSettlementDto,
    flatRate = false,
  ) {
    const manual = 'description' in dto ? dto : null;
    const concepts = snapshotConcepts(
      'items' in dto ? dto.concepts : undefined,
    );
    const requested = 'items' in dto ? dto.items : [];
    const prices = new Map(
      requested.map(({ workOrderItemId, unitPrice }) => [
        workOrderItemId,
        new Prisma.Decimal(unitPrice),
      ]),
    );
    if (prices.size !== requested.length) {
      throw invalidItems('Ingresá un solo precio por cada ítem.');
    }
    const manualTotals =
      manual &&
      settlementTotals(new Prisma.Decimal(manual.total), dto.discount);
    const settlement = await this.findSettlement(tx, key);
    if (settlement) {
      if (
        settlement.quick !== flatRate ||
        !isDeepStrictEqual(settlement.concepts, concepts) ||
        !sameDiscount(settlement.discount, dto.discount) ||
        settlement.manualDescription !== (manual?.description ?? null) ||
        (manualTotals &&
          (!settlement.total.equals(manualTotals.total) ||
            !isDeepStrictEqual(
              settlement.discount ?? undefined,
              manualTotals.discount,
            ))) ||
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
      return;
    }
    if (!canSettle(status)) {
      throw conflict('WORK_ORDER_CANCELLED', 'La orden está cancelada.', {
        currentStatus: status,
      });
    }

    // El importe global no asigna precios ficticios a las líneas de la OT.
    const items = flatRate
      ? []
      : await tx.workOrderItem.findMany({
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
    if (manual && items.length)
      throw invalidItems(
        'La orden tiene ítems activos. Actualizá la ficha y cargá sus precios.',
      );
    if (
      !manual &&
      ((!items.length && !concepts.length) || prices.size !== items.length)
    ) {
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
    const subtotal = manual
      ? new Prisma.Decimal(manual.total)
      : sumAmounts(snapshots).plus(conceptsTotal(concepts));
    const { total, discount } =
      manualTotals ?? settlementTotals(subtotal, dto.discount);
    if ((!items.length && subtotal.isZero()) || (manual && total.isZero()))
      throw invalidItems('El total debe ser mayor que cero.');

    // El bloqueo de la orden serializa la liquidación con cambios de estado, ítems y cobros.
    const { number, value: sequence } = await this.numbering.allocate(
      tx,
      key.workshopId,
      'SETTLEMENT',
    );
    await tx.settlement.create({
      data: {
        ...key,
        number,
        sequence,
        total,
        discount,
        concepts,
        manualDescription: manual?.description,
        quick: flatRate,
        createdById: access.userId,
      },
    });
    if (snapshots.length)
      await tx.settlementItem.createMany({ data: snapshots });
  }

  supplement(access: Access, workOrderId: string, dto: SupplementDto) {
    const key = { workshopId: access.workshopId, workOrderId };
    return this.prisma.$transaction(async (tx) => {
      const order = await lockWorkOrder(tx, access, workOrderId);
      const subtotal = new Prisma.Decimal(dto.total);
      const { total: amount, discount } = settlementTotals(
        subtotal,
        dto.discount,
      );
      if (amount.isZero())
        throw invalidItems('El adicional debe ser mayor que cero.');
      const concepts = snapshotConcepts(dto.concepts);
      if (concepts.length && !conceptsTotal(concepts).equals(subtotal))
        throw invalidItems('Revisá la suma de los conceptos adicionales.');
      const previous = await tx.settlementSupplement.findUnique({
        where: {
          workshopId_workOrderId_operationId: {
            ...key,
            operationId: dto.operationId,
          },
        },
      });
      if (previous) {
        if (
          !amount.equals(previous.amount) ||
          !isDeepStrictEqual(previous.discount ?? undefined, discount) ||
          !isDeepStrictEqual(previous.concepts, concepts) ||
          previous.description !== dto.description
        )
          throw conflict(
            'SUPPLEMENT_OPERATION_REUSED',
            'La operación ya se usó con otros datos.',
          );
        return this.billing(tx, key, order.status);
      }
      if (!canSettle(order.status))
        throw conflict('WORK_ORDER_CANCELLED', 'La orden está cancelada.');
      const base = await this.findSettlement(tx, key);
      if (!base)
        throw conflict(
          'SETTLEMENT_REQUIRED',
          'Primero generá la liquidación original.',
        );
      if (base.supplements.length !== dto.expectedCount)
        throw conflict(
          'SETTLEMENT_CHANGED',
          'Se agregó otra complementaria. Actualizá la ficha y revisá el saldo.',
        );
      if (
        base.total
          .plus(sumAmounts(base.supplements))
          .plus(amount)
          .greaterThan(MAX_AMOUNT)
      )
        throw invalidItems('El total supera el máximo permitido.');
      const { number, value: sequence } = await this.numbering.allocate(
        tx,
        key.workshopId,
        'SETTLEMENT',
      );
      await tx.settlementSupplement.create({
        data: {
          ...key,
          createdById: access.userId,
          operationId: dto.operationId,
          concepts,
          discount,
          description: dto.description,
          amount,
          number,
          sequence,
        },
      });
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
      if (dto.manualSettlement && dto.settlement)
        throw invalidItems('Elegí un solo tipo de liquidación.');
      const initial = dto.manualSettlement ?? dto.settlement;
      if (dto.breakdown && (initial || dto.mode === 'advance'))
        throw invalidItems(
          'El desglose requiere una liquidación rápida existente.',
        );
      const breakdown = dto.breakdown
        ? snapshotBreakdown(dto.breakdown)
        : undefined;
      const operation = { ...key, operationId: dto.operationId };
      const previous = await tx.workOrderPayment.findUnique({
        where: { workshopId_workOrderId_operationId: operation },
        select: {
          amount: true,
          method: true,
          type: true,
          workDescription: true,
          breakdown: true,
        },
      });
      if (previous) {
        if (
          !previous.amount.equals(amount) ||
          previous.method !== dto.method ||
          !isDeepStrictEqual(previous.breakdown, breakdown ?? null) ||
          previous.workDescription !== (dto.workDescription || null) ||
          (initial && previous.type !== 'PAYMENT')
        ) {
          throw conflict(
            'PAYMENT_OPERATION_REUSED',
            'El identificador ya se usó con otros datos de cobro.',
          );
        }
        if (initial)
          await this.ensureSettlement(tx, key, access, order.status, initial);
        return this.billing(tx, key, order.status);
      }
      if (order.status === 'CANCELLED') {
        throw conflict('WORK_ORDER_CANCELLED', 'La orden está cancelada.');
      }

      if (initial) {
        if (
          await tx.settlement.findUnique({
            where: { workshopId_workOrderId: key },
            select: { id: true },
          })
        )
          throw conflict(
            'SETTLEMENT_ALREADY_EXISTS',
            'La orden ya fue liquidada. Actualizá la ficha y revisá el saldo.',
          );
        await this.ensureSettlement(tx, key, access, order.status, initial);
      }
      const settlement = await this.checkPaymentIncrease(
        tx,
        key,
        amount,
        dto.mode === 'partial' || (!dto.mode && Boolean(initial)),
        dto.mode,
      );
      if (breakdown) {
        if (!settlement?.quick)
          throw invalidItems('Solo se pueden desglosar liquidaciones rápidas.');
        if (!settlement.total.equals(breakdown.total))
          throw invalidItems(
            'Los conceptos menos el descuento deben coincidir con la liquidación original.',
          );
        const existing = await tx.workOrderPayment.findFirst({
          where: { ...key, breakdown: { not: Prisma.DbNull } },
          select: { id: true },
        });
        if (existing)
          throw conflict(
            'BREAKDOWN_ALREADY_EXISTS',
            'La liquidación ya tiene un desglose. Actualizá la ficha.',
          );
      }
      const { lastSequence } = await tx.paymentReceiptCounter.upsert({
        where: { workshopId: key.workshopId },
        create: { workshopId: key.workshopId, lastSequence: 1 },
        update: { lastSequence: { increment: 1 } },
        select: { lastSequence: true },
      });
      const inspection = await tx.workOrderInspection.findFirst({
        where: key,
        orderBy: { version: 'desc' },
        select: { version: true },
      });
      const payment = await tx.workOrderPayment.create({
        data: {
          ...operation,
          breakdown,
          workDescription: dto.workDescription || null,
          receiptSequence: lastSequence,
          inspectionVersion: inspection?.version,
          createdAt: new Date(),
          amount,
          method: dto.method,
          type: settlement ? 'PAYMENT' : 'ADVANCE',
          supplementCount: settlement?.supplements.length ?? 0,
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
    includeChecklist = false,
  ) {
    const key = { workshopId: access.workshopId, workOrderId };
    const { payment, payments, adjustments } = await this.prisma.$transaction(
      (tx) => this.paymentReceiptSnapshot(tx, key, paymentId),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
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
    const base = payment.workOrder.settlement;
    if (base) {
      base.supplements = base.supplements.slice(0, payment.supplementCount);
      Object.assign(base, breakdownAt(payments));
    }
    return createPaymentReceipt(
      workshop,
      payment,
      payments,
      adjustments,
      includeChecklist,
    );
  }

  private async paymentReceiptSnapshot(
    tx: Tx,
    key: OrderKey,
    paymentId: string,
  ) {
    const payment = await tx.workOrderPayment.findUnique({
      where: {
        workshopId_workOrderId_id: { ...key, id: paymentId },
      },
      select: {
        ...paymentSelect,
        inspection: { select: { checks: true, notes: true } },
        workDescription: true,
        supplementCount: true,
        workOrder: {
          select: {
            number: true,
            mileage: true,
            reportedIssue: true,
            diagnosis: true,
            fuelLevel: true,
            damages: true,
            belongings: true,
            customer: {
              select: {
                name: true,
                phone: true,
                email: true,
                address: true,
                taxId: true,
              },
            },
            vehicle: {
              select: {
                brand: true,
                model: true,
                plate: true,
                year: true,
                vin: true,
              },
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
            settlement: { select: settlementSelect },
          },
        },
      },
    });
    if (!payment) throw paymentNotFound();
    const payments = await tx.workOrderPayment.findMany({
      where: {
        ...key,
        receiptSequence: { lte: payment.receiptSequence },
      },
      orderBy: { receiptSequence: 'asc' },
      select: { ...paymentSelect, breakdown: true },
    });
    const adjustments = await tx.workOrderPaymentAdjustment.findMany({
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
    return { payment, payments, adjustments };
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
    partial = false,
    mode?: RegisterPaymentDto['mode'],
  ) {
    const settlement = await tx.settlement.findUnique({
      where: { workshopId_workOrderId: key },
      select: {
        total: true,
        quick: true,
        supplements: { select: { amount: true } },
      },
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
    const total = settlement?.total.plus(sumAmounts(settlement.supplements));
    if (
      (mode === 'full' && !total?.equals(updatedPaid)) ||
      (mode === 'advance' && settlement) ||
      (mode === 'partial' && !settlement)
    )
      throw conflict(
        'PAYMENT_BALANCE_CHANGED',
        'El saldo cambió. Actualizá la orden y revisá el importe.',
      );
    if (partial && total && updatedPaid.greaterThanOrEqualTo(total))
      throw conflict(
        'PARTIAL_PAYMENT_EXCEEDS_BALANCE',
        'El cobro parcial debe ser menor al saldo pendiente.',
      );
    if (
      updatedPaid.greaterThan(
        settlement
          ? settlement.total.plus(sumAmounts(settlement.supplements))
          : MAX_AMOUNT,
      )
    ) {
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
    const contact = await tx.workOrder.findUniqueOrThrow({
      where: {
        workshopId_id: { workshopId: key.workshopId, id: key.workOrderId },
      },
      select: {
        number: true,
        receivedAt: true,
        customer: { select: { name: true, phone: true } },
        vehicle: { select: { brand: true, model: true, plate: true } },
      },
    });
    const payments = await tx.workOrderPayment.findMany({
      where: key,
      orderBy: { receiptSequence: 'desc' },
      select: {
        breakdown: true,
        ...paymentSelect,
        inspection: { select: { checks: true, notes: true } },
      },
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
    const total = settlement?.total.plus(sumAmounts(settlement.supplements));
    const remainder = total?.minus(totalPaid);
    const balance = remainder && Prisma.Decimal.max(remainder, zero);
    return {
      workOrderId: key.workOrderId,
      contact,
      currency: 'ARS',
      canSettle: !settlement && canSettle(status),
      total: total?.toFixed(2) ?? null,
      canRegisterPayment:
        status !== 'CANCELLED' &&
        (balance === undefined || balance.greaterThan(0)),
      settlement: settlement && {
        ...settlement,
        ...breakdownAt(payments),
        supplements: settlement.supplements.map((s) => ({
          ...s,
          amount: s.amount.toFixed(2),
        })),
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
      payments: payments.map(
        ({ inspection, receiptSequence, breakdown, ...payment }) => ({
          ...(breakdown ? { includesBreakdown: true } : {}),
          ...payment,
          receiptNumber: 'COB-' + String(receiptSequence).padStart(6, '0'),
          hasChecklist: hasChecklist(inspection),
          amount: payment.amount.toFixed(2),
          netAmount: payment.amount
            .plus(adjustmentTotals.get(payment.id) ?? zero)
            .toFixed(2),
        }),
      ),
      adjustments: adjustments.map((adjustment) => ({
        ...adjustment,
        amount: adjustment.amount.toFixed(2),
      })),
    };
  }
}
