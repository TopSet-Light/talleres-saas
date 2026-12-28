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
import { closes, type ReadInvoice } from './invoice-reading';
import {
  checkTotals,
  lineSubtotal,
  stockQuantity,
  stockUnitCost,
} from './purchase-amounts';

type Tx = Prisma.TransactionClient;

const MAX_STOCK_DECIMALS = 3;
/** Nombres que el listado muestra antes de «y 3 más». */
const LISTED_PRODUCTS = 2;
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
  reading: { select: { id: true, objectKey: true } },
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
    message: 'No se encontró el ingreso.',
  });
}

function rejectNotDraft(status: PurchaseStatus): never {
  throw conflict(
    'PURCHASE_NOT_DRAFT',
    status === 'VOIDED'
      ? 'El ingreso está anulado y no se puede cambiar.'
      : 'El ingreso ya está cargado. Para corregirlo, anulalo y cargalo de nuevo.',
  );
}

function purchaseChanged() {
  return conflict(
    'PURCHASE_CHANGED',
    'El ingreso cambió desde que lo abriste. Actualizá y revisá los datos.',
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
    unitCost: line.unitCost?.toFixed() ?? null,
    discountPercent: line.discountPercent.toFixed(),
    subtotal: line.subtotal.toFixed(2),
    printedSubtotal: line.printedSubtotal?.toFixed(2) ?? null,
    resolution: line.resolution,
    unitsPerPackage: line.unitsPerPackage.toFixed(),
    stockQuantity: stockQuantity(line).toFixed(),
    stockUnitCost: stockUnitCost(line)?.toFixed(2) ?? null,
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
  duplicateOf: string | null = null,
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
    totals: checkTotals(purchase, knownSubtotals(purchase.lines)),
    createdAt: purchase.createdAt,
    createdBy: person(purchase.createdBy),
    confirmedAt: purchase.confirmedAt,
    confirmedBy: person(purchase.confirmedBy),
    voidedAt: purchase.voidedAt,
    voidedBy: person(purchase.voidedBy),
    voidReason: purchase.voidReason,
    /** Se cargó con foto. `hasPhoto` pasa a falso cuando vence. */
    reading: purchase.reading && {
      id: purchase.reading.id,
      hasPhoto: purchase.reading.objectKey !== null,
    },
    /** Otro ingreso ya confirmado con el mismo comprobante. */
    duplicateOf,
    lines: purchase.lines.map((line) =>
      lineView(line, suggestions.get(line.id) ?? null),
    ),
  };
}

/** El flete y demás renglones ignorados también cuentan para el total. */
const knownSubtotals = (lines: Line[]) =>
  lines.map(({ unitCost, subtotal }) => (unitCost ? subtotal : null));

function headerData(dto: CreatePurchaseDto) {
  return {
    supplierName: dto.supplierName ?? null,
    supplierTaxId: dto.supplierTaxId ?? null,
    documentType: dto.documentType ?? null,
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
    unitCost: line.unitCost ? new Prisma.Decimal(line.unitCost) : null,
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
    printedSubtotal: line.printedSubtotal ?? null,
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

/** Si el IVA no se leyó pero el total cierra con el 21 %, era ese. */
function impliedVat(
  header: Pick<ReadInvoice, 'documentType' | 'perceptions' | 'total'>,
  lines: ReadInvoice['lines'],
) {
  const { documentType } = header;
  if (documentType !== 'INVOICE_A' && documentType !== 'INVOICE_M') return null;
  if (!header.total || lines.some(({ unitCost }) => !unitCost)) return null;
  const subtotals = lines.map(lineSubtotal);
  const net = Prisma.Decimal.sum(0, ...subtotals);
  const vat = net.times('0.21').toDecimalPlaces(2);
  const amounts = {
    documentType: header.documentType,
    net: null,
    vat,
    perceptions: header.perceptions
      ? new Prisma.Decimal(header.perceptions)
      : null,
    total: new Prisma.Decimal(header.total),
  };
  return checkTotals(amounts, subtotals).matches ? vat : null;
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

  /**
   * Borrador con lo que se leyó de una factura. Solo se resuelven los códigos que la persona ya
   * vinculó con este proveedor y cuyos importes cierran; el resto queda para revisar.
   * `claim` asocia la lectura y devuelve `false` si ya se descartó: entonces no se crea nada.
   */
  async createFromInvoice(
    access: Access,
    { lines, issuedOn, ...header }: ReadInvoice,
    claim: (tx: Tx, purchaseId: string) => Promise<boolean>,
  ) {
    const { workshopId } = access;
    const id = randomUUID();
    const discarded = new Error('Lectura descartada');
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.purchase.create({
          data: {
            id,
            workshopId,
            createdById: access.userId,
            ...header,
            vat: header.vat ?? impliedVat(header, lines),
            issuedOn: issuedOn ? new Date(`${issuedOn}T00:00:00Z`) : null,
          },
        });
        await tx.purchaseLine.createMany({
          data: lines.map(({ ignored, ...line }, position) => ({
            ...line,
            workshopId,
            purchaseId: id,
            position,
            subtotal: Prisma.Decimal.min(lineSubtotal(line), MAX_AMOUNT),
            resolution: ignored ? 'IGNORED' : 'PENDING',
          })),
        });
        const purchase = await tx.purchase.findUniqueOrThrow({
          where: { workshopId_id: { workshopId, id } },
          include: detailInclude,
        });
        const suggestions = await this.suggest(tx, access, purchase);
        for (const line of purchase.lines) {
          const match = suggestions.get(line.id);
          if (
            match?.source !== 'SUPPLIER_CODE' ||
            line.quantity.isZero() ||
            !closes(line)
          )
            continue;
          await tx.purchaseLine.update({
            where: { id: line.id },
            data: {
              resolution: 'EXISTING',
              productId: match.product.id,
              unitsPerPackage: match.unitsPerPackage,
            },
          });
        }
        if (!(await claim(tx, id))) throw discarded;
      }, TRANSACTION);
    } catch (error) {
      if (error !== discarded) throw error;
    }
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
      // La lectura queda para contar el cupo del día; su foto se borra en la próxima limpieza.
      await tx.purchaseReading.updateMany({
        where: { workshopId: access.workshopId, purchaseId: id },
        data: {
          status: 'DISCARDED',
          purchaseId: null,
          photoExpiresAt: new Date(),
        },
      });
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
          before: 'El cursor no corresponde a un ingreso del taller.',
        });
      }
      where.OR = [
        { createdAt: { lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, id: { lt: cursor.id } },
      ];
    }
    const limit = query.limit ?? 50;
    const { total, page, rows } = await this.prisma.$transaction(
      async (tx) => {
        const total = await tx.purchase.count({
          where: { workshopId, status: query.status },
        });
        const page = Math.min(
          query.page ?? 1,
          Math.max(1, Math.ceil(total / limit)),
        );
        const rows = await tx.purchase.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: query.before ? 0 : (page - 1) * limit,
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
            lines: {
              where: { resolution: { not: 'IGNORED' } },
              orderBy: { position: 'asc' },
              select: {
                description: true,
                newName: true,
                quantity: true,
                unitsPerPackage: true,
                product: { select: { name: true } },
              },
            },
          },
        });
        return { total, page, rows };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return {
      total,
      page,
      items: rows.slice(0, limit).map(({ lines, ...purchase }) => ({
        ...purchase,
        issuedOn: purchase.issuedOn?.toISOString().slice(0, 10) ?? null,
        total: purchase.total?.toFixed(2) ?? null,
        productCount: lines.length,
        productNames: lines
          .slice(0, LISTED_PRODUCTS)
          .map(
            ({ product, newName, description }) =>
              product?.name ?? newName ?? description,
          ),
        units: lines
          .reduce(
            (total, line) => total.plus(stockQuantity(line)),
            new Prisma.Decimal(0),
          )
          .toFixed(),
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
        const totals = checkTotals(purchase, knownSubtotals(purchase.lines));
        if (!totals.matches && !dto.acceptDifference) {
          throw conflict(
            'PURCHASE_TOTALS_MISMATCH',
            'Los productos no coinciden con los importes de la factura. Revisalos o aceptá la diferencia.',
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
          'El ingreso todavía es un borrador. Podés borrarlo.',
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
          `Ya se usó parte de lo que entró: ${short.slice(0, 5).join(', ')}${short.length > 5 ? ` y ${short.length - 5} más` : ''}.`,
        );
      }
      for (const entry of entries) {
        await this.inventory.recordPurchase(tx, access, entry.productId, {
          operationId: randomUUID(),
          type: 'ADJUSTMENT',
          quantity: entry.quantity.negated(),
          reason: `Anulación de ingreso: ${dto.reason}`,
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
    if (purchase.status !== 'DRAFT') return detailView(purchase);
    const supplier = purchase.documentNumber
      ? await this.findSupplier(tx, access, purchase)
      : null;
    const duplicate =
      supplier && (await this.findDuplicate(tx, access, purchase, supplier.id));
    return detailView(
      purchase,
      await this.suggest(tx, access, purchase),
      duplicate?.id ?? null,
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
      if (
        row.quantity.isZero() &&
        (line.resolution === 'EXISTING' || line.resolution === 'IGNORED')
      )
        fields[`lines.${index}.quantity`] =
          'Ingresá una cantidad mayor que cero.';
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
    // El comprobante es opcional; si se identifica, hace falta saber de quién es.
    if (
      !purchase.supplierName &&
      (purchase.documentNumber || purchase.supplierTaxId)
    )
      fields.supplierName = 'Ingresá el proveedor.';
    if (purchase.documentNumber && !purchase.documentType)
      fields.documentType = 'Elegí el tipo de comprobante.';
    if (!purchase.lines.some(({ resolution }) => resolution !== 'IGNORED'))
      fields.lines = 'Agregá al menos un producto que sume stock.';

    const newCodes = new Set<string>();
    const add = (line: Line, field: string, message: string) => {
      fields[`lines.${line.position}.${field}`] = message;
    };
    for (const line of purchase.lines) {
      if (line.resolution === 'IGNORED') continue;
      if (line.resolution === 'PENDING') {
        add(line, 'resolution', 'Elegí el producto o quitalo.');
        continue;
      }
      const quantity = stockQuantity(line);
      if (
        quantity.decimalPlaces() > MAX_STOCK_DECIMALS ||
        quantity.greaterThan(MAX_QUANTITY)
      )
        add(line, 'unitsPerPackage', 'La cantidad resultante no es válida.');
      if (stockUnitCost(line)?.greaterThan(MAX_AMOUNT))
        add(line, 'unitCost', 'El costo por unidad supera el máximo.');
      if (line.resolution !== 'NEW') continue;
      if (!line.unitCost) add(line, 'unitCost', 'Ingresá el costo.');
      if (!line.newName) add(line, 'newProduct.name', 'Ingresá el nombre.');
      if (!line.newSalePrice)
        add(line, 'newProduct.salePrice', 'Ingresá el precio de venta.');
      if (!line.newCode)
        add(line, 'newProduct.code', 'Ingresá el código o SKU.');
      else if (newCodes.has(line.newCode))
        add(line, 'newProduct.code', 'El código se repite en otro producto.');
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
    const { supplierName, supplierTaxId: taxId } = purchase;
    if (!supplierName) return null;
    const supplier = await this.findSupplier(tx, access, purchase);
    if (!supplier) {
      const created = await tx.supplier.create({
        data: { workshopId, name: supplierName, taxId },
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

  private findDuplicate(
    tx: Tx,
    { workshopId }: Access,
    { documentNumber, documentType }: Detail,
    supplierId: string,
  ) {
    return tx.purchase.findFirst({
      where: {
        workshopId,
        supplierId,
        documentType,
        documentNumber,
        status: 'CONFIRMED',
      },
      select: { id: true },
    });
  }

  private async assertNotDuplicated(
    tx: Tx,
    access: Access,
    purchase: Detail,
    supplierId: string | null,
  ) {
    if (!purchase.documentNumber || !supplierId) return;
    const existing = await this.findDuplicate(tx, access, purchase, supplierId);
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
    supplierId: string | null,
  ) {
    const { workshopId } = access;
    const reason = ['Ingreso', purchase.supplierName, purchase.documentNumber]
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
          cost: cost!.toFixed(2),
          salePrice: line.newSalePrice!.toFixed(2),
          minimumStock: line.newMinimumStock?.toFixed() ?? '0',
        });
        productId = created.id;
        await tx.purchaseLine.update({
          where: { id: line.id },
          data: { productId },
        });
      } else if (purchase.updateCosts && cost) {
        await this.products.updateCostWithin(tx, access, productId, cost);
      }
      const quantity = stockQuantity(line);
      if (!quantity.isZero()) {
        await this.inventory.recordPurchase(tx, access, productId, {
          operationId: randomUUID(),
          type: 'ENTRY',
          quantity,
          reason,
          purchaseId: purchase.id,
          purchaseLineId: line.id,
        });
      }
      if (line.code && supplierId) {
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
