import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type Product } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService, type AuditChanges } from '../audit/audit.service';
import type { Access } from '../auth/access';
import { hasPermission } from '../auth/permissions';
import type { CreateProductDto } from './dto';

const USAGE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const WORK_ORDER_USAGE_LIMIT = 20;

function productNotFound() {
  return new NotFoundException({
    statusCode: 404,
    code: 'PRODUCT_NOT_FOUND',
    message: 'No se encontró el producto.',
  });
}

export function rethrowWriteError(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  ) {
    throw new ConflictException({
      statusCode: 409,
      code: 'PRODUCT_CODE_EXISTS',
      message: 'Ya hay un producto con ese código en el taller.',
    });
  }
  throw error;
}

function productView(product: Product, access: Access) {
  return {
    id: product.id,
    code: product.code,
    name: product.name,
    description: product.description,
    category: product.category,
    brand: product.brand,
    location: product.location,
    supplier: product.supplier,
    createdAt: product.createdAt,
    minimumStock: product.minimumStock.toFixed(),
    currentStock: product.currentStock.toFixed(),
    ...(hasPermission(access.role, 'pricing.manage')
      ? {
          cost: product.cost.toFixed(2),
          salePrice: product.salePrice.toFixed(2),
        }
      : {}),
  };
}

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async create(access: Access, dto: CreateProductDto) {
    try {
      const product = await this.prisma.$transaction((tx) =>
        this.createWithin(tx, access, dto),
      );
      return productView(product, access);
    } catch (error) {
      rethrowWriteError(error);
    }
  }

  /** Alta dentro de otra operación, por ejemplo al confirmar una compra. */
  async createWithin(
    tx: Prisma.TransactionClient,
    access: Access,
    dto: CreateProductDto,
  ) {
    const created = await tx.product.create({
      data: { ...dto, workshopId: access.workshopId },
    });
    await this.recordPrices(tx, access, created);
    return created;
  }

  /** Cambia solo el costo, con el producto bloqueado y el cambio auditado. */
  async updateCostWithin(
    tx: Prisma.TransactionClient,
    access: Access,
    id: string,
    cost: Prisma.Decimal,
  ) {
    const [previous] = await tx.$queryRaw<
      Pick<Product, 'cost' | 'salePrice'>[]
    >`
      SELECT costo AS cost, precio_venta AS "salePrice"
      FROM producto
      WHERE taller_id = ${access.workshopId}::uuid AND id = ${id}::uuid
      FOR NO KEY UPDATE`;
    if (!previous) throw productNotFound();
    if (previous.cost.equals(cost)) return;
    const updated = await tx.product.update({
      where: { workshopId_id: { workshopId: access.workshopId, id } },
      data: { cost },
    });
    await this.recordPrices(tx, access, updated, previous);
  }

  async update(access: Access, id: string, dto: CreateProductDto) {
    try {
      const product = await this.prisma.$transaction(async (tx) => {
        // El bloqueo conserva el precio anterior correcto ante ediciones concurrentes.
        const [previous] = await tx.$queryRaw<
          Pick<Product, 'cost' | 'salePrice'>[]
        >`
          SELECT costo AS cost, precio_venta AS "salePrice"
          FROM producto
          WHERE taller_id = ${access.workshopId}::uuid AND id = ${id}::uuid
          FOR UPDATE`;
        if (!previous) throw productNotFound();
        const updated = await tx.product.update({
          where: { workshopId_id: { workshopId: access.workshopId, id } },
          data: {
            ...dto,
            description: dto.description ?? null,
            category: dto.category ?? null,
            brand: dto.brand ?? null,
            location: dto.location ?? null,
            supplier: dto.supplier ?? null,
          },
        });
        await this.recordPrices(tx, access, updated, previous);
        return updated;
      });
      return productView(product, access);
    } catch (error) {
      rethrowWriteError(error);
    }
  }

  private async recordPrices(
    tx: Prisma.TransactionClient,
    access: Access,
    product: Product,
    previous?: Pick<Product, 'cost' | 'salePrice'>,
  ) {
    const changes: AuditChanges = {};
    for (const field of ['cost', 'salePrice'] as const) {
      const before = previous?.[field].toFixed(2) ?? null;
      const after = product[field].toFixed(2);
      if (before !== after) changes[field] = { from: before, to: after };
    }
    if (Object.keys(changes).length) {
      await this.audit.record(tx, access, {
        action: 'product.priceChanged',
        entityType: 'product',
        entityId: product.id,
        reference: product.code,
        changes,
      });
    }
  }

  /**
   * TS-76 · Uso neto en órdenes de los últimos 30 días: consumos menos devoluciones,
   * y cantidad de órdenes con consumo. Solo para quien consulta movimientos.
   */
  private async recentUsage(access: Access) {
    if (!hasPermission(access.role, 'inventory.read')) return undefined;
    const since = new Date(Date.now() - USAGE_WINDOW_MS);
    const rows = await this.prisma.$queryRaw<
      { productId: string; quantity: Prisma.Decimal; workOrders: bigint }[]
    >`
      SELECT producto_id AS "productId",
        GREATEST(-SUM(cantidad), 0) AS quantity,
        COUNT(DISTINCT orden_id) FILTER (WHERE tipo = 'CONSUMPTION') AS "workOrders"
      FROM movimiento_stock
      WHERE taller_id = ${access.workshopId}::uuid
        AND tipo IN ('CONSUMPTION', 'RETURN')
        AND created_at >= ${since}
      GROUP BY producto_id`;
    return new Map(
      rows.map((row) => [
        row.productId,
        {
          quantity: new Prisma.Decimal(row.quantity).toFixed(),
          workOrders: Number(row.workOrders),
        },
      ]),
    );
  }

  /** TS-76 · Órdenes del taller donde se consumió el producto, la más reciente primero. */
  async workOrders(access: Access, id: string) {
    await this.get(access, id);
    const where = {
      workshopId: access.workshopId,
      productId: id,
      type: { in: ['CONSUMPTION', 'RETURN'] },
      workOrderId: { not: null },
    } satisfies Prisma.StockMovementWhereInput;
    const usage = await this.prisma.stockMovement.groupBy({
      by: ['workOrderId'],
      where,
      _sum: { quantity: true },
      _max: { createdAt: true },
      orderBy: { _max: { createdAt: 'desc' } },
      take: WORK_ORDER_USAGE_LIMIT + 1,
    });
    const shown = usage.slice(0, WORK_ORDER_USAGE_LIMIT);
    const orders = await this.prisma.workOrder.findMany({
      where: {
        workshopId: access.workshopId,
        id: { in: shown.map((row) => row.workOrderId as string) },
      },
      select: {
        id: true,
        number: true,
        status: true,
        vehicle: {
          select: { plate: true, brand: true, model: true, year: true },
        },
      },
    });
    const byId = new Map(orders.map((order) => [order.id, order]));
    return {
      items: shown.flatMap((row) => {
        const order = byId.get(row.workOrderId as string);
        if (!order) return [];
        const quantity = (row._sum.quantity ?? new Prisma.Decimal(0)).negated();
        return [
          {
            ...order,
            quantity: (quantity.isNegative()
              ? new Prisma.Decimal(0)
              : quantity
            ).toFixed(),
            lastUsedAt: row._max.createdAt,
          },
        ];
      }),
      truncated: usage.length > WORK_ORDER_USAGE_LIMIT,
    };
  }

  async list(access: Access, query?: string | null, lowStock = false) {
    const where: Prisma.ProductWhereInput = { workshopId: access.workshopId };
    if (lowStock) {
      where.currentStock = { lte: this.prisma.product.fields.minimumStock };
    }
    if (query) {
      const text = {
        contains: query.replace(/[\\%_]/g, '\\$&'),
        mode: 'insensitive',
      } as const;
      where.OR = [
        { code: text },
        { name: text },
        { category: text },
        { brand: text },
        { supplier: text },
      ];
    }
    const [products, usage] = await Promise.all([
      this.prisma.product.findMany({
        where,
        orderBy: [{ name: 'asc' }, { code: 'asc' }],
      }),
      this.recentUsage(access),
    ]);
    return products.map((product) => ({
      ...productView(product, access),
      ...(usage
        ? {
            usage30Days: usage.get(product.id) ?? {
              quantity: '0',
              workOrders: 0,
            },
          }
        : {}),
    }));
  }

  async get(access: Access, id: string) {
    const product = await this.prisma.product.findUnique({
      where: { workshopId_id: { workshopId: access.workshopId, id } },
    });
    if (!product) throw productNotFound();
    return productView(product, access);
  }

  async updateMinimumStock(access: Access, id: string, minimumStock: string) {
    const [product] = await this.prisma.product.updateManyAndReturn({
      where: { workshopId: access.workshopId, id },
      data: { minimumStock },
    });
    if (!product) throw productNotFound();
    return productView(product, access);
  }
}
