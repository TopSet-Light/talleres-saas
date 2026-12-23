import { localDate } from '../../estimates/lib/format';
import type { Product } from '../../products/api/products';
import type {
  DocumentType,
  ProductRef,
  Purchase,
  PurchaseInput,
  PurchaseLineInput,
  Resolution,
} from '../api/purchases';
import {
  formatNumber,
  parseNumber,
  stockMicros,
  subtotalCents,
} from './numbers';

export const documentTypes: Record<DocumentType, string> = {
  INVOICE_A: 'Factura A',
  INVOICE_B: 'Factura B',
  INVOICE_C: 'Factura C',
  INVOICE_M: 'Factura M',
  DELIVERY_NOTE: 'Remito',
  OTHER: 'Comprobante',
};

export function documentLabel({
  documentType,
  documentNumber,
}: Readonly<{
  documentType: DocumentType | null;
  documentNumber: string | null;
}>) {
  if (!documentType) return 'Sin factura';
  return `${documentTypes[documentType]} ${documentNumber || 'sin número'}`;
}

export const countOf = (count: number, one: string, many: string) =>
  `${formatNumber(String(count))} ${count === 1 ? one : many}`;
export const productCount = (count: number) =>
  countOf(count, 'producto', 'productos');

export type NewProductDraft = {
  code: string;
  name: string;
  category: string;
  brand: string;
  salePrice: string;
  minimumStock: string;
};

/** Lo que la persona ve y escribe: los números quedan como texto hasta guardar. */
export type DraftLine = {
  key: string;
  resolution: Resolution;
  product: ProductRef | null;
  newProduct: NewProductDraft;
  quantity: string;
  unitCost: string;
  // Vienen con la factura leída: acá solo se conservan.
  code: string;
  description: string;
  discountPercent: string;
  unitsPerPackage: string;
};

export type DocumentDraft = {
  supplierName: string;
  supplierTaxId: string;
  documentType: DocumentType;
  documentNumber: string;
  issuedOn: string;
  vat: string;
  perceptions: string;
  total: string;
};

export type Draft = {
  /** `null`: se carga sin factura. */
  document: DocumentDraft | null;
  updateCosts: boolean;
  lines: DraftLine[];
};

export type FieldErrors = Record<string, string>;

const emptyProduct: NewProductDraft = {
  code: '',
  name: '',
  category: '',
  brand: '',
  salePrice: '',
  minimumStock: '',
};

const line = (values: Partial<DraftLine>): DraftLine => ({
  key: crypto.randomUUID(),
  resolution: 'EXISTING',
  product: null,
  newProduct: emptyProduct,
  quantity: '1',
  unitCost: '',
  code: '',
  description: '',
  discountPercent: '0',
  unitsPerPackage: '1',
  ...values,
});

export const existingLine = ({ id, code, name }: Product) =>
  line({ product: { id, code, name } });

export const newProductLine = (name: string) =>
  line({ resolution: 'NEW', newProduct: { ...emptyProduct, name } });

export const emptyDraft = (): Draft => ({
  document: null,
  updateCosts: true,
  lines: [],
});

export const emptyDocument = (): DocumentDraft => ({
  supplierName: '',
  supplierTaxId: '',
  documentType: 'INVOICE_A',
  documentNumber: '',
  issuedOn: localDate(),
  vat: '',
  perceptions: '',
  total: '',
});

const amount = (value: string | null | undefined) =>
  value ? formatNumber(value, 2) : '';
const plain = (value: string | null | undefined) =>
  value ? formatNumber(value) : '';

export function toDraft(purchase: Purchase): Draft {
  const { documentType, supplierName } = purchase;
  return {
    document:
      documentType || supplierName
        ? {
            supplierName: supplierName ?? '',
            supplierTaxId: purchase.supplierTaxId ?? '',
            documentType: documentType ?? 'OTHER',
            documentNumber: purchase.documentNumber ?? '',
            issuedOn: purchase.issuedOn ?? '',
            vat: amount(purchase.vat),
            perceptions: amount(purchase.perceptions),
            total: amount(purchase.total),
          }
        : null,
    updateCosts: purchase.updateCosts,
    lines: purchase.lines.map(({ newProduct, ...saved }) => ({
      key: saved.id,
      resolution: saved.resolution,
      product: saved.product,
      newProduct: {
        code: newProduct?.code ?? '',
        name: newProduct?.name ?? '',
        category: newProduct?.category ?? '',
        brand: newProduct?.brand ?? '',
        salePrice: amount(newProduct?.salePrice),
        minimumStock: plain(newProduct?.minimumStock),
      },
      quantity: plain(saved.quantity),
      unitCost: amount(saved.unitCost),
      code: saved.code ?? '',
      description: saved.description,
      discountPercent: plain(saved.discountPercent),
      unitsPerPackage: plain(saved.unitsPerPackage),
    })),
  };
}

export const lineName = (item: DraftLine) =>
  (item.resolution === 'NEW' ? item.newProduct.name : item.product?.name) ||
  item.description;

/** Datos de un producto que impiden guardarlo, con el nombre de campo de la API. */
export function lineErrors(item: DraftLine): FieldErrors {
  const errors: FieldErrors = {};
  const isNew = item.resolution === 'NEW';
  const quantity = parseNumber(item.quantity, 3);
  if (quantity === undefined) errors.quantity = 'Ingresá la cantidad.';
  else if (!isNew && Number(quantity) === 0)
    errors.quantity = 'Ingresá una cantidad mayor que cero.';
  if (item.unitCost.trim() || isNew) {
    if (parseNumber(item.unitCost, 4) === undefined)
      errors.unitCost = 'Ingresá el costo.';
  }
  if (!isNew) return errors;
  const { name, code, salePrice, minimumStock } = item.newProduct;
  if (!name.trim()) errors['newProduct.name'] = 'Ingresá el nombre.';
  if (!code.trim()) errors['newProduct.code'] = 'Ingresá el código.';
  if (parseNumber(salePrice, 2) === undefined)
    errors['newProduct.salePrice'] = 'Ingresá el precio de venta.';
  if (minimumStock.trim() && parseNumber(minimumStock, 3) === undefined)
    errors['newProduct.minimumStock'] = 'Ingresá una cantidad válida.';
  return errors;
}

export function documentErrors(document: DocumentDraft): FieldErrors {
  const errors: FieldErrors = {};
  if (!document.supplierName.trim())
    errors.supplierName = 'Ingresá el proveedor.';
  for (const name of ['vat', 'perceptions', 'total'] as const)
    if (document[name].trim() && parseNumber(document[name], 2) === undefined)
      errors[name] = 'Ingresá un importe válido.';
  return errors;
}

/** Las facturas A y M traen los precios sin IVA. */
export const addsVat = (type: DocumentType | null) =>
  type === 'INVOICE_A' || type === 'INVOICE_M';

/** Milésimas que entran al stock. */
export function entering(item: DraftLine) {
  const quantity = parseNumber(item.quantity, 3);
  const units = parseNumber(item.unitsPerPackage, 3);
  return quantity === undefined || units === undefined
    ? undefined
    : stockMicros(quantity, units) / 1000n;
}

function cents(value: string) {
  const parsed = parseNumber(value, 2);
  if (parsed === undefined) return undefined;
  const [whole, fraction = ''] = parsed.split('.');
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
}
const fromCents = (value: bigint) =>
  `${value / 100n}.${String(value % 100n).padStart(2, '0')}`;

export function summarize({ document, lines }: Draft) {
  const stocked = lines.filter(({ resolution }) => resolution !== 'IGNORED');
  let subtotal = 0n;
  let units = 0n;
  let missingCosts = 0;
  for (const item of lines) {
    const quantity = parseNumber(item.quantity, 3);
    const unitCost = parseNumber(item.unitCost, 4);
    if (unitCost === undefined) missingCosts += 1;
    else if (quantity !== undefined)
      subtotal += subtotalCents({
        quantity,
        unitCost,
        discountPercent: parseNumber(item.discountPercent, 2) ?? '0',
      });
    if (item.resolution !== 'IGNORED') units += entering(item) ?? 0n;
  }
  // Sin IVA informado se supone el general: si el total coincide, era ese.
  const vat =
    document && addsVat(document.documentType)
      ? (cents(document.vat) ?? (subtotal * 21n + 50n) / 100n)
      : 0n;
  const expected =
    subtotal + vat + ((document && cents(document.perceptions)) ?? 0n);
  const total = document ? cents(document.total) : undefined;
  // Con un costo sin informar la suma está incompleta y no se compara.
  const compared = total !== undefined && missingCosts === 0;
  const gap = compared ? total - expected : 0n;
  const distance = gap < 0n ? -gap : gap;
  return {
    stocked,
    units,
    subtotal,
    missingCosts,
    vat,
    expected,
    total,
    compared,
    // La API tolera un peso de redondeo.
    difference: distance > 100n ? distance : undefined,
  };
}

const text = (value: string) => value.trim() || null;

function lineInput(item: DraftLine): PurchaseLineInput {
  const { newProduct } = item;
  return {
    code: text(item.code),
    description: item.description.trim() || lineName(item).trim(),
    quantity: parseNumber(item.quantity, 3)!,
    unitCost: parseNumber(item.unitCost, 4) ?? null,
    discountPercent: parseNumber(item.discountPercent, 2) ?? '0',
    unitsPerPackage: parseNumber(item.unitsPerPackage, 3) ?? '1',
    resolution: item.resolution,
    productId: item.resolution === 'EXISTING' ? item.product!.id : null,
    newProduct:
      item.resolution === 'NEW'
        ? {
            code: text(newProduct.code),
            name: text(newProduct.name),
            category: text(newProduct.category),
            brand: text(newProduct.brand),
            salePrice: parseNumber(newProduct.salePrice, 2) ?? null,
            minimumStock: parseNumber(newProduct.minimumStock, 3) ?? null,
          }
        : null,
  };
}

/** Convierte la pantalla en el pedido de la API, o devuelve lo que falta corregir. */
export function toInput(
  draft: Draft,
): { input: PurchaseInput } | { errors: FieldErrors } {
  const { document, lines } = draft;
  const errors: FieldErrors = document ? documentErrors(document) : {};
  for (const item of lines)
    for (const [field, message] of Object.entries(lineErrors(item)))
      errors[`${item.key}.${field}`] = message;
  if (Object.keys(errors).length) return { errors };
  const summary = summarize(draft);
  const withVat = document && addsVat(document.documentType);
  const knowsVat =
    withVat &&
    (document.vat.trim() || (summary.compared && !summary.difference));
  return {
    input: {
      supplierName: document && text(document.supplierName),
      supplierTaxId: document && text(document.supplierTaxId),
      documentType: document && document.documentType,
      documentNumber: document && text(document.documentNumber),
      issuedOn: document && (document.issuedOn || null),
      net: null,
      vat: knowsVat ? fromCents(summary.vat) : null,
      perceptions: (document && parseNumber(document.perceptions, 2)) ?? null,
      total: (document && parseNumber(document.total, 2)) ?? null,
      updateCosts: draft.updateCosts,
      lines: lines.map(lineInput),
    },
  };
}

/** La API nombra los productos por posición; la pantalla, por clave. */
export function readApiErrors(fields: FieldErrors, { lines }: Draft) {
  return Object.fromEntries(
    Object.entries(fields).map(([name, message]) => {
      const match = /^lines\.(\d+)\.(.+)$/.exec(name);
      const item = match && lines[Number(match[1])];
      return [item ? `${item.key}.${match[2]}` : name, message];
    }),
  );
}

/** Errores de un producto, sin el prefijo de su clave. */
export const errorsOf = (errors: FieldErrors, key: string): FieldErrors =>
  Object.fromEntries(
    Object.entries(errors).flatMap(([name, message]) =>
      name.startsWith(`${key}.`) ? [[name.slice(key.length + 1), message]] : [],
    ),
  );
