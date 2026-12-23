import { localDate } from '../../estimates/lib/format';
import type {
  DocumentType,
  Purchase,
  PurchaseInput,
  PurchaseLine,
  PurchaseLineInput,
  ProductRef,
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
  OTHER: 'Otro',
};

export function documentLabel(purchase: {
  documentType: DocumentType;
  documentNumber: string | null;
}) {
  const type =
    purchase.documentType === 'OTHER'
      ? 'Comprobante'
      : documentTypes[purchase.documentType];
  return purchase.documentNumber
    ? `${type} ${purchase.documentNumber}`
    : `${type} sin número`;
}

/** Lo que la persona ve y escribe: los números quedan como texto hasta guardar. */
export type DraftLine = {
  key: string;
  code: string;
  description: string;
  quantity: string;
  unitCost: string;
  discountPercent: string;
  unitsPerPackage: string;
  resolution: Resolution;
  product: ProductRef | null;
  newProduct: {
    code: string;
    name: string;
    category: string;
    brand: string;
    salePrice: string;
    minimumStock: string;
  };
  suggestion: PurchaseLine['suggestion'];
  /** La persona ya respondió cuántas unidades trae el envase. */
  packageChecked: boolean;
};

export type Draft = {
  supplierName: string;
  supplierTaxId: string;
  documentType: DocumentType;
  documentNumber: string;
  issuedOn: string;
  net: string;
  vat: string;
  perceptions: string;
  total: string;
  updateCosts: boolean;
  lines: DraftLine[];
};

const emptyProduct: DraftLine['newProduct'] = {
  code: '',
  name: '',
  category: '',
  brand: '',
  salePrice: '',
  minimumStock: '',
};

export const newLine = (): DraftLine => ({
  key: crypto.randomUUID(),
  code: '',
  description: '',
  quantity: '1',
  unitCost: '',
  discountPercent: '0',
  unitsPerPackage: '1',
  resolution: 'PENDING',
  product: null,
  newProduct: emptyProduct,
  suggestion: null,
  packageChecked: false,
});

export const isBlank = (line: DraftLine) =>
  line.resolution === 'PENDING' &&
  !line.code.trim() &&
  !line.description.trim() &&
  !line.unitCost.trim();

export const emptyDraft = (): Draft => ({
  supplierName: '',
  supplierTaxId: '',
  documentType: 'INVOICE_A',
  documentNumber: '',
  issuedOn: localDate(),
  net: '',
  vat: '',
  perceptions: '',
  total: '',
  updateCosts: true,
  lines: [newLine()],
});

const amount = (value: string | null) =>
  value === null ? '' : formatNumber(value, 2);
const plain = (value: string | null) =>
  value === null ? '' : formatNumber(value);

export function toDraft(purchase: Purchase): Draft {
  return {
    supplierName: purchase.supplierName ?? '',
    supplierTaxId: purchase.supplierTaxId ?? '',
    documentType: purchase.documentType,
    documentNumber: purchase.documentNumber ?? '',
    issuedOn: purchase.issuedOn ?? '',
    net: amount(purchase.net),
    vat: amount(purchase.vat),
    perceptions: amount(purchase.perceptions),
    total: amount(purchase.total),
    updateCosts: purchase.updateCosts,
    lines: purchase.lines.map((line) => ({
      key: line.id,
      code: line.code ?? '',
      description: line.description,
      quantity: plain(line.quantity),
      unitCost: amount(line.unitCost),
      discountPercent: plain(line.discountPercent),
      unitsPerPackage: plain(line.unitsPerPackage),
      resolution: line.resolution,
      product: line.product,
      newProduct: {
        code: line.newProduct?.code ?? '',
        name: line.newProduct?.name ?? '',
        category: line.newProduct?.category ?? '',
        brand: line.newProduct?.brand ?? '',
        salePrice: amount(line.newProduct?.salePrice ?? null),
        minimumStock: plain(line.newProduct?.minimumStock ?? null),
      },
      suggestion: line.suggestion,
      packageChecked: false,
    })),
  };
}

const text = (value: string) => value.trim() || null;
const positive = (value: string | undefined) =>
  value !== undefined && Number(value) > 0;

export type FieldErrors = Record<string, string>;

/** Datos numéricos de un renglón, o `undefined` si todavía falta algo. */
export function lineNumbers(line: DraftLine) {
  const quantity = parseNumber(line.quantity, 3);
  const unitCost = parseNumber(line.unitCost, 4);
  const discountPercent = parseNumber(line.discountPercent || '0', 2);
  const unitsPerPackage = parseNumber(line.unitsPerPackage || '1', 3);
  if (
    quantity === undefined ||
    unitCost === undefined ||
    discountPercent === undefined ||
    unitsPerPackage === undefined ||
    !positive(quantity) ||
    !positive(unitsPerPackage) ||
    Number(discountPercent) >= 100
  )
    return undefined;
  return { quantity, unitCost, discountPercent, unitsPerPackage };
}

/** Errores de un renglón que impiden guardarlo, con el nombre de campo de la API. */
export function lineErrors(line: DraftLine): FieldErrors {
  const errors: FieldErrors = {};
  if (!line.description.trim()) errors.description = 'Ingresá la descripción.';
  if (!positive(parseNumber(line.quantity, 3)))
    errors.quantity = 'Ingresá una cantidad mayor que cero.';
  if (parseNumber(line.unitCost, 4) === undefined)
    errors.unitCost = 'Ingresá el costo unitario.';
  if (!positive(parseNumber(line.unitsPerPackage || '1', 3)))
    errors.unitsPerPackage = 'Ingresá cuántas unidades trae.';
  const discount = parseNumber(line.discountPercent || '0', 2);
  if (discount === undefined || Number(discount) >= 100)
    errors.discountPercent = 'Ingresá un descuento menor que 100.';
  if (line.resolution === 'EXISTING' && !line.product)
    errors.productId = 'Elegí el producto.';
  if (line.resolution === 'NEW') {
    const { salePrice, minimumStock } = line.newProduct;
    if (salePrice.trim() && parseNumber(salePrice, 2) === undefined)
      errors['newProduct.salePrice'] = 'Ingresá un precio válido.';
    if (minimumStock.trim() && parseNumber(minimumStock, 3) === undefined)
      errors['newProduct.minimumStock'] = 'Ingresá una cantidad válida.';
  }
  return errors;
}

function lineInput(line: DraftLine): PurchaseLineInput {
  const numbers = lineNumbers(line)!;
  const { newProduct } = line;
  return {
    ...numbers,
    code: text(line.code),
    description: line.description.trim(),
    resolution: line.resolution,
    productId: line.resolution === 'EXISTING' ? line.product!.id : null,
    newProduct:
      line.resolution === 'NEW'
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

const moneyFields = ['net', 'vat', 'perceptions', 'total'] as const;

/** Convierte el formulario en el pedido de la API; los renglones vacíos no se envían. */
export function toInput(
  draft: Draft,
): { input: PurchaseInput } | { errors: FieldErrors } {
  const errors: FieldErrors = {};
  for (const name of moneyFields) {
    if (draft[name].trim() && parseNumber(draft[name], 2) === undefined)
      errors[name] = 'Ingresá un importe válido.';
  }
  const lines = draft.lines.filter((line) => !isBlank(line));
  for (const line of lines) {
    for (const [field, message] of Object.entries(lineErrors(line)))
      errors[`${line.key}.${field}`] = message;
  }
  if (Object.keys(errors).length) return { errors };
  const money = (name: (typeof moneyFields)[number]) =>
    parseNumber(draft[name], 2) ?? null;
  return {
    input: {
      supplierName: text(draft.supplierName),
      supplierTaxId: text(draft.supplierTaxId),
      documentType: draft.documentType,
      documentNumber: text(draft.documentNumber),
      issuedOn: draft.issuedOn || null,
      net: addsVat(draft.documentType) ? money('net') : null,
      vat: addsVat(draft.documentType) ? money('vat') : null,
      perceptions: money('perceptions'),
      total: money('total'),
      updateCosts: draft.updateCosts,
      lines: lines.map(lineInput),
    },
  };
}

/** La API nombra los renglones por posición; la pantalla, por clave. */
export function readApiErrors(fields: FieldErrors, draft: Draft): FieldErrors {
  const lines = draft.lines.filter((line) => !isBlank(line));
  return Object.fromEntries(
    Object.entries(fields).map(([name, message]) => {
      const match = /^lines\.(\d+)\.(.+)$/.exec(name);
      const line = match && lines[Number(match[1])];
      return [line ? `${line.key}.${match[2]}` : name, message];
    }),
  );
}

/** Las facturas A y M traen los precios sin IVA. */
export const addsVat = (type: DocumentType) =>
  type === 'INVOICE_A' || type === 'INVOICE_M';

const packagePattern =
  /\b(?:cajas?|pack|bultos?|paquetes?|bl[ií]ster)\b\D{0,6}(\d{1,3})\b/i;

/** Cuántas unidades parece traer el envase según la descripción: «CAJA X 10». */
export function packageHint(line: DraftLine) {
  if (line.packageChecked || parseNumber(line.unitsPerPackage, 3) !== '1')
    return undefined;
  const units = Number(packagePattern.exec(line.description)?.[1]);
  return units > 1 ? units : undefined;
}

export function needsReview(line: DraftLine) {
  if (line.resolution === 'IGNORED') return false;
  if (line.resolution === 'PENDING') return true;
  if (packageHint(line) !== undefined) return true;
  if (line.resolution === 'EXISTING') return !line.product;
  const { code, name, salePrice } = line.newProduct;
  return !(
    code.trim() &&
    name.trim() &&
    parseNumber(salePrice, 2) !== undefined
  );
}

export function summarize(draft: Draft) {
  const lines = draft.lines.filter((line) => !isBlank(line));
  const stocked = lines.filter(
    ({ resolution }) => resolution === 'EXISTING' || resolution === 'NEW',
  );
  let subtotal = 0n;
  let units = 0n;
  for (const line of lines) {
    const numbers = lineNumbers(line);
    if (!numbers) continue;
    subtotal += subtotalCents(numbers);
    if (stocked.includes(line))
      units += stockMicros(numbers.quantity, numbers.unitsPerPackage);
  }
  const cents = (value: string) => {
    const parsed = parseNumber(value, 2);
    if (parsed === undefined) return undefined;
    const [whole, fraction = ''] = parsed.split('.');
    return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  };
  const expected =
    subtotal +
    ((addsVat(draft.documentType) && cents(draft.vat)) || 0n) +
    (cents(draft.perceptions) ?? 0n);
  const total = cents(draft.total);
  const gap = total === undefined ? undefined : total - expected;
  return {
    lines,
    review: lines.filter(needsReview),
    stocked,
    created: stocked.filter(({ resolution }) => resolution === 'NEW').length,
    existing: new Set(
      stocked.flatMap(({ product, resolution }) =>
        resolution === 'EXISTING' && product ? [product.id] : [],
      ),
    ).size,
    subtotal,
    units,
    expected,
    total,
    // La API tolera un peso de redondeo.
    difference:
      gap !== undefined && (gap > 100n || gap < -100n)
        ? gap < 0n
          ? -gap
          : gap
        : undefined,
  };
}
