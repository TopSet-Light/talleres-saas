import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type Product } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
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
      const product = await this.prisma.$transaction(async (tx) => {
        const created = await tx.product.create({
          data: { ...dto, workshopId: access.workshopId },
        });
        await this.audit.record(tx, access, {
          action: 'product.priceChanged',
          entityType: 'product',
          entityId: created.id,
          reference: created.code,
          changes: {
            cost: { from: null, to: created.cost.toFixed(2) },
            salePrice: { from: null, to: created.salePrice.toFixed(2) },
          },
        });
        return created;
      });
      return productView(product, access);
    } catch (error) {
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
