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
      where.OR = [{ code: text }, { name: text }, { category: text }];
    }
    const products = await this.prisma.product.findMany({
      where,
      orderBy: [{ name: 'asc' }, { code: 'asc' }],
    });
    return products.map((product) => productView(product, access));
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
