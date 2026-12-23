import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type PurchaseStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type { Access } from '../auth/access';
import { InventoryService } from '../inventory/inventory.service';
import {
  ProductsService,
  rethrowWriteError,
} from '../products/products.service';
import type {
  ConfirmPurchaseDto,
  CreatePurchaseDto,
  ListPurchasesDto,
  PurchaseLineDto,
  UpdatePurchaseDto,
  VoidPurchaseDto,
} from './dto';
import {
  checkTotals,
  lineSubtotal,
  stockQuantity,
  stockUnitCost,
} from './purchase-amounts';

type Tx = Prisma.TransactionClient;

const MAX_STOCK_DECIMALS = 3;
const MAX_AMOUNT = new Prisma.Decimal('999999999999.99');
const MAX_QUANTITY = new Prisma.Decimal('999999999.999');
// Una factura larga hace varias escrituras por renglón: supera los 5 s por defecto de Prisma.
const TRANSACTION = { maxWait: 5_000, timeout: 20_000 };

const author = {
  select: { userId: true, user: { select: { name: true } } },
} as const;
const detailInclude = {
  createdBy: author,
  confirmedBy: author,
  voidedBy: author,
  lines: {
    orderBy: { position: 'asc' },
    include: { product: { select: { id: true, code: true, name: true } } },
  },
} satisfies Prisma.PurchaseInclude;
type Detail = Prisma.PurchaseGetPayload<{ include: typeof detailInclude }>;
type Line = Detail['lines'][number];
type Suggestion = {
  source: 'SUPPLIER_CODE' | 'PRODUCT_CODE';
  unitsPerPackage: string;
  product: { id: string; code: string; name: string };
};

function conflict(code: string, message: string, extra = {}) {
  return new ConflictException({ statusCode: 409, code, message, ...extra });
}

function invalid(fields: Record<string, string>) {
  return new BadRequestException({
    statusCode: 400,
    code: 'VALIDATION_ERROR',
    message: 'Revisá los datos ingresados.',
    fields,
  });
}

function purchaseNotFound() {
  return new NotFoundException({
    statusCode: 404,
    code: 'PURCHASE_NOT_FOUND',
    message: 'No se encontró la compra.',
  });
}

function rejectNotDraft(status: PurchaseStatus): never {
  throw conflict(
    'PURCHASE_NOT_DRAFT',
    status === 'VOIDED'
      ? 'La compra está anulada y no se puede cambiar.'
      : 'La compra ya está confirmada. Para corregirla, anulala y cargala de nuevo.',
  );
}

function purchaseChanged() {
  return conflict(
    'PURCHASE_CHANGED',
    'La compra cambió desde que la abriste. Actualizá y revisá los datos.',
  );
}

const person = (member: { userId: string; user: { name: string } } | null) =>
  member && { id: member.userId, name: member.user.name };

function lineView(line: Line, suggestion: Suggestion | null) {
  return {
    id: line.id,
    code: line.code,
    description: line.description,
    quantity: line.quantity.toFixed(),
    unitCost: line.unitCost.toFixed(),
    discountPercent: line.discountPercent.toFixed(),
    subtotal: line.subtotal.toFixed(2),
    resolution: line.resolution,
    unitsPerPackage: line.unitsPerPackage.toFixed(),
    stockQuantity: stockQuantity(line).toFixed(),
    stockUnitCost: stockUnitCost(line).toFixed(2),
    product: line.product,
    newProduct:
      line.resolution === 'NEW'
        ? {
            code: line.newCode,
            name: line.newName,
            category: line.newCategory,
            brand: line.newBrand,
            salePrice: line.newSalePrice?.toFixed(2) ?? null,
            minimumStock: line.newMinimumStock?.toFixed() ?? null,
          }
        : null,
    suggestion,
  };
}

function detailView(
  purchase: Detail,
  suggestions: Map<string, Suggestion> = new Map(),
) {
  return {
    id: purchase.id,
    status: purchase.status,
    version: purchase.version,
    supplierId: purchase.supplierId,
    supplierName: purchase.supplierName,
    supplierTaxId: purchase.supplierTaxId,
    documentType: purchase.documentType,
    documentNumber: purchase.documentNumber,
    issuedOn: purchase.issuedOn?.toISOString().slice(0, 10) ?? null,
    net: purchase.net?.toFixed(2) ?? null,
    vat: purchase.vat?.toFixed(2) ?? null,
    perceptions: purchase.perceptions?.toFixed(2) ?? null,
    total: purchase.total?.toFixed(2) ?? null,
    updateCosts: purchase.updateCosts,
    totals: checkTotals(
      purchase,
      purchase.lines.map(({ subtotal }) => subtotal),
    ),
    createdAt: purchase.createdAt,
    createdBy: person(purchase.createdBy),
    confirmedAt: purchase.confirmedAt,
    confirmedBy: person(purchase.confirmedBy),
    voidedAt: purchase.voidedAt,
    voidedBy: person(purchase.voidedBy),
    voidReason: purchase.voidReason,
    lines: purchase.lines.map((line) =>
      lineView(line, suggestions.get(line.id) ?? null),
    ),
  };
}

function headerData(dto: CreatePurchaseDto) {
  return {
    supplierName: dto.supplierName ?? null,
    supplierTaxId: dto.supplierTaxId ?? null,
    documentType: dto.documentType,
    documentNumber: dto.documentNumber ?? null,
    issuedOn: dto.issuedOn ? new Date(`${dto.issuedOn}T00:00:00Z`) : null,
    net: dto.net ?? null,
    vat: dto.vat ?? null,
    perceptions: dto.perceptions ?? null,
    total: dto.total ?? null,
    updateCosts: dto.updateCosts ?? true,
  };
}

function lineData(line: PurchaseLineDto, position: number) {
  const amounts = {
    quantity: new Prisma.Decimal(line.quantity),
    unitCost: new Prisma.Decimal(line.unitCost),
    discountPercent: new Prisma.Decimal(line.discountPercent ?? 0),
    unitsPerPackage: new Prisma.Decimal(line.unitsPerPackage ?? 1),
  };
  const product = line.resolution === 'NEW' ? line.newProduct : null;
  return {
    ...amounts,
    position,
    code: line.code ?? null,
    description: line.description,
    subtotal: lineSubtotal(amounts),
    resolution: line.resolution,
    productId: line.resolution === 'EXISTING' ? line.productId! : null,
    newCode: product?.code ?? null,
    newName: product?.name ?? null,
    newCategory: product?.category ?? null,
    newBrand: product?.brand ?? null,
    newSalePrice: product?.salePrice ?? null,
    newMinimumStock: product?.minimumStock ?? null,
  };
}

@Injectable()
export class PurchasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    private readonly products: ProductsService,
  ) {}

  async create(access: Access, dto: CreatePurchaseDto) {
    const { workshopId } = access;
    return this.prisma.$transaction(async (tx) => {
      const lines = await this.prepareLines(tx, access, dto.lines);
      const { id } = await tx.purchase.create({
        data: { ...headerData(dto), workshopId, createdById: access.userId },
        select: { id: true },
      });
      await tx.purchaseLine.createMany({
        data: lines.map((line) => ({ ...line, workshopId, purchaseId: id })),
      });
      return this.read(tx, access, id);
    }, TRANSACTION);
  }

  /** Reemplaza el borrador completo, con sus renglones. */
  async update(access: Access, id: string, dto: UpdatePurchaseDto) {
    const { workshopId } = access;
    return this.prisma.$transaction(async (tx) => {
      const purchase = await this.lock(tx, access, id);
      if (purchase.status !== 'DRAFT') rejectNotDraft(purchase.status);
      if (purchase.version !== dto.version) throw purchaseChanged();
      const lines = await this.prepareLines(tx, access, dto.lines);
      await tx.purchase.update({
        where: { workshopId_id: { workshopId, id } },
        data: { ...headerData(dto), version: { increment: 1 } },
      });
      await tx.purchaseLine.deleteMany({
        where: { workshopId, purchaseId: id },
      });
      await tx.purchaseLine.createMany({
        data: lines.map((line) => ({ ...line, workshopId, purchaseId: id })),
      });
      return this.read(tx, access, id);
    }, TRANSACTION);
  }

  async remove(access: Access, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const purchase = await this.lock(tx, access, id);
      if (purchase.status !== 'DRAFT') rejectNotDraft(purchase.status);
      await tx.purchase.delete({
        where: { workshopId_id: { workshopId: access.workshopId, id } },
      });
    });
  }

  get(access: Access, id: string) {
    return this.read(this.prisma, access, id);
  }

  async list({ workshopId }: Access, query: ListPurchasesDto) {
    const where: Prisma.PurchaseWhereInput = {
      workshopId,
      status: query.status,
    };
    if (query.before) {
      const cursor = await this.prisma.purchase.findFirst({
        where: { workshopId, id: query.before },
        select: { id: true, createdAt: true },
      });
      if (!cursor) {
        throw invalid({
          before: 'El cursor no corresponde a una compra del taller.',
        });
      }
      where.OR = [
        { createdAt: { lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, id: { lt: cursor.id } },
      ];
    }
    const limit = query.limit ?? 50;
    const rows = await this.prisma.purchase.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: {
        id: true,
        status: true,
        supplierName: true,
        documentType: true,
        documentNumber: true,
        issuedOn: true,
        total: true,
        createdAt: true,
        confirmedAt: true,
        _count: { select: { lines: true } },
      },
    });
    return {
      items: rows.slice(0, limit).map(({ _count, ...purchase }) => ({
        ...purchase,
        issuedOn: purchase.issuedOn?.toISOString().slice(0, 10) ?? null,
        total: purchase.total?.toFixed(2) ?? null,
        lineCount: _count.lines,
      })),
      nextCursor: rows.length > limit ? rows[limit - 1].id : null,
    };
  }

  listSuppliers({ workshopId }: Access, query?: string | null) {
    const text = query?.replace(/[\\%_]/g, '\\$&');
    return this.prisma.supplier.findMany({
      where: {
        workshopId,
        ...(text
          ? {
              OR: [
                { name: { contains: text, mode: 'insensitive' as const } },
                { taxId: { startsWith: text.replace(/[.\s-]/g, '') } },
              ],
            }
          : {}),
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: 20,
      select: { id: true, name: true, taxId: true },
    });
  }

  /**
   * Crea los productos nuevos, suma el stock y aprende los códigos del proveedor. Es todo o nada:
   * si falla un renglón no cambia ninguno. Repetir la confirmación devuelve la misma compra.
   */
  async confirm(access: Access, id: string, dto: ConfirmPurchaseDto) {
    const { workshopId } = access;
    try {
      return await this.prisma.$transaction(async (tx) => {
        // El taller primero: dos compras nunca crean a la vez el mismo proveedor, producto o número.
        await tx.$queryRaw`SELECT id FROM taller WHERE id = ${workshopId}::uuid FOR NO KEY UPDATE`;
        const locked = await this.lock(tx, access, id);
        if (locked.status === 'CONFIRMED') return this.read(tx, access, id);
        if (locked.status !== 'DRAFT') rejectNotDraft(locked.status);
        if (locked.version !== dto.version) throw purchaseChanged();

        const purchase = await tx.purchase.findUniqueOrThrow({
          where: { workshopId_id: { workshopId, id } },
          include: detailInclude,
        });
        await this.assertComplete(tx, access, purchase);
        const totals = checkTotals(
          purchase,
          purchase.lines.map(({ subtotal }) => subtotal),
        );
        if (!totals.matches && !dto.acceptDifference) {
          throw conflict(
            'PURCHASE_TOTALS_MISMATCH',
            'Los renglones no coinciden con los importes del comprobante. Revisalos o aceptá la diferencia.',
            { totals },
          );
        }

        const supplierId = await this.resolveSupplier(tx, access, purchase);
        await this.assertNotDuplicated(tx, access, purchase, supplierId);
        await this.receiveLines(tx, access, purchase, supplierId);
        await tx.purchase.update({
          where: { workshopId_id: { workshopId, id } },
          data: {
            status: 'CONFIRMED',
            supplierId,
            confirmedById: access.userId,
            confirmedAt: new Date(),
          },
        });
        return this.read(tx, access, id);
      }, TRANSACTION);
    } catch (error) {
      // Un alta manual simultánea puede usar el código de un producto nuevo.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.meta?.modelName === 'Product'
      )
        rethrowWriteError(error);
      throw error;
    }
  }

  /** Descuenta lo que sumó la compra con movimientos compensatorios. No revierte los costos. */
  async void(access: Access, id: string, dto: VoidPurchaseDto) {
    const { workshopId } = access;
    return this.prisma.$transaction(async (tx) => {
      const locked = await this.lock(tx, access, id);
      if (locked.status === 'VOIDED') return this.read(tx, access, id);
      if (locked.status === 'DRAFT') {
        throw conflict(
          'PURCHASE_NOT_CONFIRMED',
          'La compra todavía es un borrador. Podés borrarla.',
        );
      }
      const entries = await tx.stockMovement.findMany({
        where: { workshopId, purchaseId: id, type: 'ENTRY' },
        orderBy: [{ productId: 'asc' }, { id: 'asc' }],
        select: { productId: true, purchaseLineId: true, quantity: true },
      });
      const received = new Map<string, Prisma.Decimal>();
      for (const { productId, quantity } of entries) {
        received.set(productId, quantity.plus(received.get(productId) ?? 0));
      }
      const short: string[] = [];
      for (const [productId, quantity] of received) {
        const product = await this.inventory.lockProduct(tx, access, productId);
        if (product.currentStock.lessThan(quantity)) short.push(product.name);
      }
      if (short.length && !dto.negativeStockReason) {
        throw conflict(
          'INSUFFICIENT_STOCK',
          `Ya se usó parte de esta compra: ${short.slice(0, 5).join(', ')}${short.length > 5 ? ` y ${short.length - 5} más` : ''}.`,
        );
      }
      for (const entry of entries) {
        await this.inventory.recordPurchase(tx, access, entry.productId, {
          operationId: randomUUID(),
          type: 'ADJUSTMENT',
          quantity: entry.quantity.negated(),
          reason: `Anulación de compra: ${dto.reason}`,
          negativeStockReason: dto.negativeStockReason,
          purchaseId: id,
          purchaseLineId: entry.purchaseLineId!,
        });
      }
      await tx.purchase.update({
        where: { workshopId_id: { workshopId, id } },
        data: {
          status: 'VOIDED',
          voidedById: access.userId,
          voidedAt: new Date(),
          voidReason: dto.reason,
        },
      });
      return this.read(tx, access, id);
    }, TRANSACTION);
  }

  private async lock(tx: Tx, access: Access, id: string) {
    const [purchase] = await tx.$queryRaw<
      { status: PurchaseStatus; version: number }[]
    >`
      SELECT estado::text AS status, version FROM compra
      WHERE taller_id = ${access.workshopId}::uuid AND id = ${id}::uuid
      FOR UPDATE`;
    if (!purchase) throw purchaseNotFound();
    return purchase;
  }

  private async read(tx: Tx, access: Access, id: string) {
    const purchase = await tx.purchase.findUnique({
      where: { workshopId_id: { workshopId: access.workshopId, id } },
      include: detailInclude,
    });
    if (!purchase) throw purchaseNotFound();
    return detailView(
      purchase,
      purchase.status === 'DRAFT'
        ? await this.suggest(tx, access, purchase)
        : undefined,
    );
  }

  private async prepareLines(tx: Tx, access: Access, lines: PurchaseLineDto[]) {
    const fields: Record<string, string> = {};
    const productIds = new Set<string>();
    const data = lines.map((line, index) => {
      if (line.resolution === 'EXISTING') {
        if (line.productId) productIds.add(line.productId.toLowerCase());
        else fields[`lines.${index}.productId`] = 'Elegí el producto.';
      }
      const row = lineData(line, index);
      if (row.subtotal.greaterThan(MAX_AMOUNT))
        fields[`lines.${index}.unitCost`] = 'El importe supera el máximo.';
      return row;
    });
    const found = await tx.product.findMany({
      where: { workshopId: access.workshopId, id: { in: [...productIds] } },
      select: { id: true },
    });
    const known = new Set(found.map(({ id }) => id));
    data.forEach(({ productId }, index) => {
      if (productId && !known.has(productId.toLowerCase()))
        fields[`lines.${index}.productId`] = 'No se encontró el producto.';
    });
    if (Object.keys(fields).length) throw invalid(fields);
    return data;
  }

  /** Propone productos para los renglones sin resolver. La persona decide si los acepta. */
  private async suggest(tx: Tx, access: Access, purchase: Detail) {
    const { workshopId } = access;
    const suggestions = new Map<string, Suggestion>();
    const pending = purchase.lines.filter(
      (line) => line.resolution === 'PENDING' && line.code,
    );
    if (!pending.length) return suggestions;
    const codes = [...new Set(pending.map(({ code }) => code!))];
    const product = { select: { id: true, code: true, name: true } } as const;
    const supplier = await this.findSupplier(tx, access, purchase);
    const learned = supplier
      ? await tx.supplierProductCode.findMany({
          where: { workshopId, supplierId: supplier.id, code: { in: codes } },
          select: { code: true, unitsPerPackage: true, product },
        })
      : [];
    const own = await tx.product.findMany({
      where: { workshopId, code: { in: codes } },
      select: product.select,
    });
    for (const line of pending) {
      const match = learned.find(({ code }) => code === line.code);
      const same = own.find(({ code }) => code === line.code);
      if (match) {
        suggestions.set(line.id, {
          source: 'SUPPLIER_CODE',
          unitsPerPackage: match.unitsPerPackage.toFixed(),
          product: match.product,
        });
      } else if (same) {
        suggestions.set(line.id, {
          source: 'PRODUCT_CODE',
          unitsPerPackage: '1',
          product: same,
        });
      }
    }
    return suggestions;
  }

  private async assertComplete(tx: Tx, access: Access, purchase: Detail) {
    const fields: Record<string, string> = {};
    if (!purchase.supplierName) fields.supplierName = 'Ingresá el proveedor.';
    if (!purchase.lines.some(({ resolution }) => resolution !== 'IGNORED'))
      fields.lines = 'Agregá al menos un producto que sume stock.';

    const newCodes = new Set<string>();
    const add = (line: Line, field: string, message: string) => {
      fields[`lines.${line.position}.${field}`] = message;
    };
    for (const line of purchase.lines) {
      if (line.resolution === 'IGNORED') continue;
      if (line.resolution === 'PENDING') {
        add(
          line,
          'resolution',
          'Elegí un producto, crealo o ignorá el renglón.',
        );
        continue;
      }
      const quantity = stockQuantity(line);
      if (
        quantity.decimalPlaces() > MAX_STOCK_DECIMALS ||
        quantity.greaterThan(MAX_QUANTITY)
      )
        add(line, 'unitsPerPackage', 'La cantidad resultante no es válida.');
      if (stockUnitCost(line).greaterThan(MAX_AMOUNT))
        add(line, 'unitCost', 'El costo por unidad supera el máximo.');
      if (line.resolution !== 'NEW') continue;
      if (!line.newName) add(line, 'newProduct.name', 'Ingresá el nombre.');
      if (!line.newSalePrice)
        add(line, 'newProduct.salePrice', 'Ingresá el precio de venta.');
      if (!line.newCode)
        add(line, 'newProduct.code', 'Ingresá el código o SKU.');
      else if (newCodes.has(line.newCode))
        add(line, 'newProduct.code', 'El código se repite en otro renglón.');
      else newCodes.add(line.newCode);
    }
    const taken = await tx.product.findMany({
      where: { workshopId: access.workshopId, code: { in: [...newCodes] } },
      select: { code: true },
    });
    for (const line of purchase.lines) {
      if (
        line.resolution === 'NEW' &&
        taken.some(({ code }) => code === line.newCode)
      )
        add(line, 'newProduct.code', 'Ya hay un producto con ese código.');
    }
    if (Object.keys(fields).length) throw invalid(fields);
  }

  /** Por CUIT; si no coincide, por nombre siempre que no haya otro CUIT de por medio. */
  private async findSupplier(
    tx: Tx,
    { workshopId }: Access,
    { supplierName, supplierTaxId }: Detail,
  ) {
    if (supplierTaxId) {
      const supplier = await tx.supplier.findUnique({
        where: { workshopId_taxId: { workshopId, taxId: supplierTaxId } },
      });
      if (supplier) return supplier;
    }
    if (!supplierName) return null;
    const sameName = await tx.supplier.findMany({
      where: {
        workshopId,
        name: {
          equals: supplierName.replace(/[\\%_]/g, '\\$&'),
          mode: 'insensitive',
        },
        ...(supplierTaxId ? { taxId: null } : {}),
      },
      take: 2,
    });
    return (
      sameName.find(({ taxId }) => taxId === null) ??
      (sameName.length === 1 ? sameName[0] : null)
    );
  }

  private async resolveSupplier(tx: Tx, access: Access, purchase: Detail) {
    const { workshopId } = access;
    const { supplierTaxId: taxId } = purchase;
    const supplier = await this.findSupplier(tx, access, purchase);
    if (!supplier) {
      const created = await tx.supplier.create({
        data: { workshopId, name: purchase.supplierName!, taxId },
      });
      return created.id;
    }
    if (taxId && !supplier.taxId) {
      await tx.supplier.update({
        where: { workshopId_id: { workshopId, id: supplier.id } },
        data: { taxId },
      });
    }
    return supplier.id;
  }

  private async assertNotDuplicated(
    tx: Tx,
    { workshopId }: Access,
    { documentNumber, documentType }: Detail,
    supplierId: string,
  ) {
    if (!documentNumber) return;
    const existing = await tx.purchase.findFirst({
      where: {
        workshopId,
        supplierId,
        documentType,
        documentNumber,
        status: 'CONFIRMED',
      },
      select: { id: true },
    });
    if (existing) {
      throw conflict(
        'PURCHASE_DUPLICATED',
        'Ese comprobante ya se cargó para este proveedor.',
        { purchaseId: existing.id },
      );
    }
  }

  private async receiveLines(
    tx: Tx,
    access: Access,
    purchase: Detail,
    supplierId: string,
  ) {
    const { workshopId } = access;
    const reason = ['Compra', purchase.supplierName, purchase.documentNumber]
      .filter(Boolean)
      .join(' · ');
    // Mismo orden de bloqueo en todas las compras y anulaciones.
    const lines = purchase.lines
      .filter(({ resolution }) => resolution !== 'IGNORED')
      .sort(
        (a, b) =>
          (a.productId ?? '').localeCompare(b.productId ?? '') ||
          a.position - b.position,
      );
    for (const line of lines) {
      const cost = stockUnitCost(line);
      let { productId } = line;
      if (!productId) {
        const created = await this.products.createWithin(tx, access, {
          code: line.newCode!,
          name: line.newName!,
          category: line.newCategory,
          brand: line.newBrand,
          supplier: purchase.supplierName,
          cost: cost.toFixed(2),
          salePrice: line.newSalePrice!.toFixed(2),
          minimumStock: line.newMinimumStock?.toFixed() ?? '0',
        });
        productId = created.id;
        await tx.purchaseLine.update({
          where: { id: line.id },
          data: { productId },
        });
      } else if (purchase.updateCosts) {
        await this.products.updateCostWithin(tx, access, productId, cost);
      }
      await this.inventory.recordPurchase(tx, access, productId, {
        operationId: randomUUID(),
        type: 'ENTRY',
        quantity: stockQuantity(line),
        reason,
        purchaseId: purchase.id,
        purchaseLineId: line.id,
      });
      if (line.code) {
        const { unitsPerPackage } = line;
        await tx.supplierProductCode.upsert({
          where: {
            workshopId_supplierId_code: {
              workshopId,
              supplierId,
              code: line.code,
            },
          },
          create: {
            workshopId,
            supplierId,
            code: line.code,
            productId,
            unitsPerPackage,
          },
          update: { productId, unitsPerPackage },
        });
      }
    }
  }
}
