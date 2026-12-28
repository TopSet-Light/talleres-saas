import { localDate, scaledDecimal } from '../../estimates/lib/format';
import type { Product } from '../../products/api/products';
import { canBe, similarProducts } from '../../products/lib/search';
import type {
  DocumentType,
  ProductRef,
  Purchase,
  PurchaseInput,
  PurchaseLineInput,
  Resolution,
  Suggestion,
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
  // Vienen con la factura leída.
  code: string;
  description: string;
  discountPercent: string;
  unitsPerPackage: string;
  printedSubtotal: string;
  suggestion: Suggestion | null;
  /** La persona ya respondió cuántas unidades trae el envase. */
  packageChecked: boolean;
  /** La persona confirmó un precio de venta que parecía equivocado. */
  priceChecked: boolean;
  /** El precio salió del recargo para todos y se puede volver a calcular. */
  hasMarkup: boolean;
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
  printedSubtotal: '',
  suggestion: null,
  packageChecked: true,
  priceChecked: false,
  hasMarkup: false,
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
      printedSubtotal: amount(saved.printedSubtotal),
      suggestion: saved.suggestion,
      packageChecked: saved.resolution === 'EXISTING',
      priceChecked: false,
      hasMarkup: false,
    })),
  };
}

export const lineName = (item: DraftLine) =>
  (item.resolution === 'NEW' ? item.newProduct.name : item.product?.name) ||
  item.description;

const invalid = (value: string, decimals: number) =>
  Boolean(value.trim()) && parseNumber(value, decimals) === undefined;

/** Para seguir después alcanza con que lo escrito sea válido: lo que falta puede esperar. */
function pendingErrors(item: DraftLine): FieldErrors {
  const errors: FieldErrors = {};
  if (invalid(item.quantity, 3)) errors.quantity = 'Ingresá la cantidad.';
  if (invalid(item.unitCost, 4)) errors.unitCost = 'Ingresá el costo.';
  if (invalid(item.newProduct.salePrice, 2))
    errors['newProduct.salePrice'] = 'Ingresá el precio de venta.';
  return errors;
}

/** Datos de un producto que impiden cargarlo, con el nombre de campo de la API. */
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

/** «LAMPARA H7 CAJA X 10» trae 10 por caja, y suman de a una al stock. */
export function packageHint(description: string) {
  const match =
    /\b(?:caja|cja|pack|blister|bolsa)\s*(?:de|x|por)?\s*(\d{1,3})\b/i.exec(
      description,
    ) ?? /\bx\s*(\d{1,3})\s*(?:u|un|uni|unid|unidades)\b/i.exec(description);
  const units = Number(match?.[1]);
  return units > 1 ? units : undefined;
}

/** Subtotal en centavos, o `undefined` si falta un dato. */
export function lineCents(item: DraftLine) {
  const quantity = parseNumber(item.quantity, 3);
  const unitCost = parseNumber(item.unitCost, 4);
  if (quantity === undefined || unitCost === undefined) return undefined;
  const discountPercent = parseNumber(item.discountPercent, 2) ?? '0';
  return subtotalCents({ quantity, unitCost, discountPercent });
}

/** El subtotal impreso, si no coincide con la cantidad por el costo. */
export function printedGap(item: DraftLine) {
  const printed = cents(item.printedSubtotal);
  const calculated = lineCents(item);
  if (printed === undefined || calculated === undefined) return undefined;
  const gap = printed - calculated;
  return gap > 100n || gap < -100n ? printed : undefined;
}

/**
 * Producto que puede ser el del renglón: por su código o por un nombre parecido. `isSure` permite
 * confirmarlo junto con otros: el código ya se vinculó o la descripción dice lo mismo.
 */
export function proposal(item: DraftLine, catalog: Product[]) {
  const { suggestion } = item;
  const similar = similarProducts(catalog, item.description);
  if (suggestion) {
    const { source, product, unitsPerPackage } = suggestion;
    // Dos proveedores pueden usar el mismo código para cosas distintas.
    const isSure =
      canBe(product, item.description) &&
      (source === 'SUPPLIER_CODE' ||
        similar.some((item) => item.likely && item.product.id === product.id));
    return { product, unitsPerPackage, isSure };
  }
  const [first, second] = similar;
  if (!first?.likely) return undefined;
  const { id, code, name } = first.product;
  return {
    unitsPerPackage: '1',
    product: { id, code, name },
    isSure: first.exact && !second?.exact,
  };
}

/** Falta saber cuántas unidades trae el envase que nombra la descripción. */
export const asksPackage = (item: DraftLine) =>
  !item.packageChecked &&
  item.unitsPerPackage === '1' &&
  packageHint(item.description) !== undefined;

/** Costo en centavos de cada unidad que entra al stock, como lo guarda la API. */
export function unitCostCents(item: DraftLine) {
  const unitCost = parseNumber(item.unitCost, 4);
  const units = stockMicros('1', parseNumber(item.unitsPerPackage, 3) ?? '1');
  if (unitCost === undefined || units === 0n) return undefined;
  const discountPercent = parseNumber(item.discountPercent, 2) ?? '0';
  const thousand = subtotalCents({
    quantity: '1000',
    unitCost,
    discountPercent,
  });
  return (thousand * 1000n + units / 2n) / units;
}

/** Precio de venta de un producto nuevo que parece un error, o `undefined`. */
export function priceProblem(item: DraftLine): 'subtotal' | 'loss' | undefined {
  if (item.resolution !== 'NEW') return undefined;
  const price = cents(item.newProduct.salePrice);
  const cost = unitCostCents(item);
  if (price === undefined || cost === undefined) return undefined;
  if (price === lineCents(item) && price !== cost) return 'subtotal';
  return price <= cost ? 'loss' : undefined;
}

/** Productos del stock que quedan con el precio de venta igual o menor que lo que costaron. */
export function sellsAtLoss(item: DraftLine, catalog: Product[]) {
  if (item.resolution === 'NEW') return priceProblem(item) === 'loss';
  if (item.resolution !== 'EXISTING') return false;
  const product = catalog.find(({ id }) => id === item.product?.id);
  const cost = unitCostCents(item);
  // Quien no ve los precios tampoco recibe el aviso.
  if (!product?.salePrice || cost === undefined) return false;
  const price = cents(product.salePrice);
  return price !== undefined && price <= cost;
}

/** Renglones que van al mismo producto, o que crearían dos veces el mismo. */
export function repeatsOf(lines: DraftLine[]) {
  const groups = new Map<string, DraftLine[]>();
  for (const item of lines) {
    const id =
      item.resolution === 'EXISTING'
        ? item.product?.id
        : item.resolution === 'NEW'
          ? `nuevo ${item.newProduct.name.trim().toLowerCase()}`
          : undefined;
    if (id) groups.set(id, [...(groups.get(id) ?? []), item]);
  }
  return [...groups.values()].filter((group) => group.length > 1);
}

/** Precio con el recargo sobre el costo, en pesos enteros hacia arriba. */
export function priceWithMarkup(cost: bigint, percent: string) {
  const price = cost * (10_000n + scaledDecimal(percent, 2));
  return formatNumber(String((price + 999_999n) / 1_000_000n), 2);
}

/** Renglones que el recargo puede completar: productos nuevos con costo y sin precio propio. */
export const awaitsPrice = (item: DraftLine, catalog: Product[]) =>
  (unitCostCents(item) ?? 0n) > 0n &&
  !asksPackage(item) &&
  (item.resolution === 'NEW'
    ? item.hasMarkup || !item.newProduct.salePrice.trim()
    : reviewOf(item) === 'product' && !proposal(item, catalog));

export type Review = 'amounts' | 'product' | 'package' | 'complete' | 'price';

/** Lo próximo que la persona tiene que mirar de un renglón leído, o `undefined` si está listo. */
export function reviewOf(item: DraftLine): Review | undefined {
  if (item.resolution === 'IGNORED') return undefined;
  const quantity = parseNumber(item.quantity, 3);
  if (
    quantity === undefined ||
    (Number(quantity) === 0 && item.resolution !== 'NEW') ||
    printedGap(item) !== undefined
  )
    return 'amounts';
  if (item.resolution === 'PENDING') return 'product';
  if (asksPackage(item)) return 'package';
  if (Object.keys(lineErrors(item)).length) return 'complete';
  return !item.priceChecked && priceProblem(item) ? 'price' : undefined;
}

/**
 * Código para un producto cuya factura no trae uno: «Bujia iridio» → «BUJ-IRI», con un número si
 * ya está en uso.
 */
function freeCode(name: string, isTaken: (code: string) => boolean) {
  const base =
    name
      .normalize('NFD')
      .replace(/[^a-zA-Z0-9 ]/g, '')
      .toUpperCase()
      .split(' ')
      .filter((word) => word.length > 2)
      .slice(0, 2)
      .map((word) => word.slice(0, 3))
      .join('-') || 'PROD';
  let code = base;
  for (let n = 2; isTaken(code); n += 1) code = `${base}-${n}`;
  return code;
}

/** «BUJIA IRIDIO IKH20» → «Bujia iridio IKH20», con el código del proveedor o uno libre. */
export function productFrom(
  item: DraftLine,
  isTaken: (code: string) => boolean,
): NewProductDraft {
  const words = item.description
    .split(' ')
    .map((word) => (/\d/.test(word) ? word : word.toLowerCase()))
    .join(' ');
  const name =
    item.newProduct.name ||
    (words.charAt(0).toUpperCase() + words.slice(1)).slice(0, 160);
  return {
    ...emptyProduct,
    ...item.newProduct,
    code: item.newProduct.code || item.code || freeCode(name, isTaken),
    name,
  };
}

export function documentErrors(
  document: DocumentDraft,
  isFinal = true,
): FieldErrors {
  const errors: FieldErrors = {};
  if (isFinal && !document.supplierName.trim())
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
  // Sin responder cuántas trae la caja, el renglón sigue pendiente.
  const resolution =
    item.resolution === 'EXISTING' && reviewOf(item)
      ? 'PENDING'
      : item.resolution;
  return {
    code: text(item.code),
    description: item.description.trim() || lineName(item).trim(),
    quantity: parseNumber(item.quantity, 3) ?? '0',
    unitCost: parseNumber(item.unitCost, 4) ?? null,
    discountPercent: parseNumber(item.discountPercent, 2) ?? '0',
    unitsPerPackage: parseNumber(item.unitsPerPackage, 3) ?? '1',
    printedSubtotal: parseNumber(item.printedSubtotal, 2) ?? null,
    resolution,
    productId: resolution === 'EXISTING' ? item.product!.id : null,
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

/**
 * Convierte la pantalla en el pedido de la API, o devuelve lo que falta corregir. Con `isFinal` en
 * falso se guarda para después, con datos todavía sin completar.
 */
export function toInput(
  draft: Draft,
  isFinal = true,
): { input: PurchaseInput } | { errors: FieldErrors } {
  const { document, lines } = draft;
  const errors: FieldErrors = document ? documentErrors(document, isFinal) : {};
  for (const item of lines)
    for (const [field, message] of Object.entries(
      isFinal ? lineErrors(item) : pendingErrors(item),
    ))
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
