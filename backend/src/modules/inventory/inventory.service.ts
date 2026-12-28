import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type { Access } from '../auth/access';
import { isUniqueViolation } from '../auth/auth.service';
import { hasPermission } from '../auth/permissions';
import type {
  AdjustStockDto,
  ListStockMovementsDto,
  ReceiveStockDto,
  ReturnStockDto,
} from './dto';

type Tx = Prisma.TransactionClient;
type LockedProduct = {
  id: string;
  name: string;
  code: string;
  currentStock: Prisma.Decimal;
};
type ItemReference = { workOrderId: string; workOrderItemId: string };
type MovementInput = {
  operationId: string;
  type: 'ENTRY' | 'ADJUSTMENT' | 'CONSUMPTION' | 'RETURN';
  quantity: Prisma.Decimal;
  reason?: string | null;
  negativeStockReason?: string | null;
  workOrderId?: string;
  workOrderItemId?: string;
  originalMovementId?: string;
  purchaseId?: string;
  purchaseLineId?: string;
};

const MAX_STOCK = new Prisma.Decimal('999999999.999');
const movementSelect = {
  id: true,
  productId: true,
  operationId: true,
  type: true,
  quantity: true,
  balanceAfter: true,
  reason: true,
  negativeStockReason: true,
  workOrderItemId: true,
  originalMovementId: true,
  createdAt: true,
  user: { select: { userId: true, user: { select: { name: true } } } },
  workOrderItem: {
    select: { workOrder: { select: { id: true, number: true } } },
  },
  purchaseLine: {
    select: {
      purchase: {
        select: { id: true, supplierName: true, documentNumber: true },
      },
    },
  },
} satisfies Prisma.StockMovementSelect;
type Movement = Prisma.StockMovementGetPayload<{
  select: typeof movementSelect;
}>;

function view({
  quantity,
  balanceAfter,
  user,
  workOrderItem,
  purchaseLine,
  ...movement
}: Movement) {
  return {
    ...movement,
    quantity: quantity.toFixed(),
    balanceAfter: balanceAfter.toFixed(),
    negativeOverride: quantity.isNegative() && balanceAfter.isNegative(),
    user: { id: user.userId, name: user.user.name },
    workOrder: workOrderItem?.workOrder ?? null,
    purchase: purchaseLine?.purchase ?? null,
  };
}

function conflict(code: string, message: string) {
  return new ConflictException({ statusCode: 409, code, message });
}

function operationReused() {
  return conflict(
    'OPERATION_ID_REUSED',
    'Ese identificador de operación ya se usó con otros datos.',
  );
}

function productNotFound() {
  return new NotFoundException({
    statusCode: 404,
    code: 'PRODUCT_NOT_FOUND',
    message: 'No se encontró el producto.',
  });
}

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    { workshopId }: Access,
    productId: string,
    query: ListStockMovementsDto,
  ) {
    const product = await this.prisma.product.findUnique({
      where: { workshopId_id: { workshopId, id: productId } },
      select: { id: true },
    });
    if (!product) throw productNotFound();

    const where: Prisma.StockMovementWhereInput = { workshopId, productId };
    if (query.before) {
      const cursor = await this.prisma.stockMovement.findFirst({
        where: { ...where, id: query.before },
        select: { id: true, createdAt: true },
      });
      if (!cursor) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'Revisá los datos ingresados.',
          fields: {
            before: 'El cursor no corresponde al historial del producto.',
          },
        });
      }
      where.OR = [
        { createdAt: { lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, id: { lt: cursor.id } },
      ];
    }
    const limit = query.limit ?? 50;
    const rows = await this.prisma.stockMovement.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: movementSelect,
    });
    return {
      items: rows.slice(0, limit).map(view),
      nextCursor: rows.length > limit ? rows[limit - 1].id : null,
    };
  }

  receive(access: Access, productId: string, dto: ReceiveStockDto) {
    return this.recordManual(access, productId, {
      ...dto,
      type: 'ENTRY',
      quantity: new Prisma.Decimal(dto.quantity),
    });
  }

  adjust(access: Access, productId: string, dto: AdjustStockDto) {
    return this.recordManual(access, productId, {
      ...dto,
      type: 'ADJUSTMENT',
      quantity: new Prisma.Decimal(dto.quantity),
    });
  }

  /** Todas las mutaciones bloquean la fila de producto. Las de OT toman primero el bloqueo de la orden. */
  async lockProduct(tx: Tx, access: Access, productId: string) {
    const [product] = await tx.$queryRaw<LockedProduct[]>`
      SELECT id, nombre AS name, codigo AS code, existencia AS "currentStock"
      FROM producto
      WHERE taller_id = ${access.workshopId}::uuid AND id = ${productId}::uuid
      FOR NO KEY UPDATE`;
    if (!product) throw productNotFound();
    return product;
  }

  async consume(
    tx: Tx,
    access: Access,
    product: LockedProduct,
    item: ItemReference & {
      operationId: string;
      quantity: Prisma.Decimal;
      negativeStockReason?: string | null;
    },
  ) {
    await this.assertOperationAvailable(access, item.operationId, tx);
    await this.record(tx, access, product, {
      ...item,
      type: 'CONSUMPTION',
      quantity: item.quantity.negated(),
    });
  }

  /** Entrada de un renglón de compra o su compensación. La compra ya está bloqueada. */
  async recordPurchase(
    tx: Tx,
    access: Access,
    productId: string,
    input: MovementInput & { purchaseId: string; purchaseLineId: string },
  ) {
    const product = await this.lockProduct(tx, access, productId);
    await this.record(tx, access, product, input);
  }

  /** La OT ya está bloqueada. Así dos devoluciones de la misma línea nunca validan el mismo saldo. */
  async returnFromItem(
    tx: Tx,
    access: Access,
    item: ItemReference,
    dto: ReturnStockDto,
  ) {
    const where = { workshopId: access.workshopId, ...item };
    const original = await tx.stockMovement.findFirst({
      where: { ...where, type: 'CONSUMPTION' },
      select: { id: true, productId: true, quantity: true },
    });
    if (!original) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'STOCK_CONSUMPTION_NOT_FOUND',
        message: 'No se encontró un consumo de catálogo para esta línea.',
      });
    }

    const input: MovementInput = {
      ...item,
      ...dto,
      type: 'RETURN',
      originalMovementId: original.id,
      quantity: new Prisma.Decimal(dto.quantity),
    };
    const replay = await this.findReplay(tx, access, original.productId, input);
    if (replay) return { created: false, movement: view(replay) };

    const product = await this.lockProduct(tx, access, original.productId);
    const { _sum } = await tx.stockMovement.aggregate({
      where: { ...where, originalMovementId: original.id, type: 'RETURN' },
      _sum: { quantity: true },
    });
    const remaining = original.quantity.abs().minus(_sum.quantity ?? 0);
    if (input.quantity.greaterThan(remaining)) {
      throw conflict(
        'RETURN_EXCEEDS_CONSUMPTION',
        'La cantidad supera el consumo pendiente de devolución.',
      );
    }
    const movement = await this.record(tx, access, product, input);
    return { created: true, movement: view(movement) };
  }

  async assertOperationAvailable(
    access: Access,
    operationId: string,
    tx: Tx = this.prisma,
  ) {
    const existing = await tx.stockMovement.findUnique({
      where: {
        workshopId_operationId: { workshopId: access.workshopId, operationId },
      },
      select: { id: true },
    });
    if (existing) throw operationReused();
  }

  private async recordManual(
    access: Access,
    productId: string,
    input: MovementInput,
  ) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const product = await this.lockProduct(tx, access, productId);
        const replay = await this.findReplay(tx, access, product.id, input);
        if (replay) return { created: false, movement: view(replay) };
        const movement = await this.record(tx, access, product, input);
        return { created: true, movement: view(movement) };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        const replay = await this.findReplay(
          this.prisma,
          access,
          productId,
          input,
        );
        if (replay) return { created: false, movement: view(replay) };
      }
      throw error;
    }
  }

  private async findReplay(
    tx: Tx,
    access: Access,
    productId: string,
    input: MovementInput,
  ) {
    const existing = await tx.stockMovement.findUnique({
      where: {
        workshopId_operationId: {
          workshopId: access.workshopId,
          operationId: input.operationId,
        },
      },
      select: movementSelect,
    });
    if (!existing) return null;
    if (
      existing.productId !== productId.toLowerCase() ||
      existing.type !== input.type ||
      !existing.quantity.equals(input.quantity) ||
      existing.reason !== (input.reason ?? null) ||
      existing.negativeStockReason !== (input.negativeStockReason ?? null) ||
      existing.workOrderItem?.workOrder.id !== input.workOrderId ||
      existing.workOrderItemId !== (input.workOrderItemId ?? null) ||
      existing.originalMovementId !== (input.originalMovementId ?? null)
    ) {
      throw operationReused();
    }
    return existing;
  }

  private async record(
    tx: Tx,
    access: Access,
    product: LockedProduct,
    input: MovementInput,
  ) {
    if (
      input.negativeStockReason &&
      !hasPermission(access.role, 'inventory.allowNegative')
    ) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'FORBIDDEN',
        message: 'No tenés permiso para autorizar stock negativo.',
      });
    }
    if (input.negativeStockReason && input.quantity.isPositive()) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Revisá los datos ingresados.',
        fields: {
          negativeStockReason:
            'Solo se usa en movimientos que descuentan stock.',
        },
      });
    }
    const balanceAfter = product.currentStock.plus(input.quantity);
    if (
      input.quantity.isNegative() &&
      balanceAfter.isNegative() &&
      !input.negativeStockReason
    ) {
      throw conflict(
        'INSUFFICIENT_STOCK',
        'La existencia no alcanza para descontar esa cantidad.',
      );
    }
    if (balanceAfter.abs().greaterThan(MAX_STOCK)) {
      throw conflict(
        'STOCK_OUT_OF_RANGE',
        'La existencia resultante supera el rango admitido.',
      );
    }

    await tx.product.update({
      where: {
        workshopId_id: { workshopId: access.workshopId, id: product.id },
      },
      data: { currentStock: balanceAfter },
    });
    return tx.stockMovement.create({
      data: {
        ...input,
        workshopId: access.workshopId,
        productId: product.id,
        userId: access.userId,
        balanceAfter,
        createdAt: new Date(),
      },
      select: movementSelect,
    });
  }
}
