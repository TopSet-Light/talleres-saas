import { Prisma, type PurchaseDocumentType } from '@prisma/client';
import { isValidCuit } from '../../common/tax-id';
import { MAX_LINES } from './dto';
import { lineSubtotal, normalizeDocumentNumber } from './purchase-amounts';

const { Decimal } = Prisma;
type Decimal = Prisma.Decimal;

/** Conceptos que se cobran en la factura pero no son mercadería. */
const NOT_STOCK =
  /^(?:flete|env[ií]o|acarreo|embalaje|redondeo|gastos? de env[ií]o|mano de obra|colocaci[oó]n)\b/i;
/** Lo que algunas facturas imprimen en la columna del código cuando no hay uno. */
const NO_CODE =
  /^(?:no aplica|n\/?a|s\/?c|s\/?n|sin c[oó]d(?:\.|igo)?|-+|\.+|0+)$/i;
const DOCUMENT_TYPES: Record<string, PurchaseDocumentType> = {
  A: 'INVOICE_A',
  B: 'INVOICE_B',
  C: 'INVOICE_C',
  M: 'INVOICE_M',
  REMITO: 'DELIVERY_NOTE',
};

export type ReadLine = {
  code: string | null;
  description: string;
  quantity: Decimal;
  unitCost: Decimal | null;
  discountPercent: Decimal;
  printedSubtotal: Decimal | null;
  ignored: boolean;
};
export type ReadInvoice = {
  supplierName: string | null;
  supplierTaxId: string | null;
  documentType: PurchaseDocumentType;
  documentNumber: string | null;
  issuedOn: string | null;
  vat: string | null;
  perceptions: string | null;
  total: string | null;
  lines: ReadLine[];
};
export type ReadingFailure = 'UNREADABLE' | 'CREDIT_NOTE';

/** La respuesta no sirve para armar una carga. */
export class InvalidReadingError extends Error {
  constructor(readonly failure: ReadingFailure) {
    super(failure);
  }
}

function text(value: unknown, max: number) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const clean = String(value)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim();
  return clean && clean.toLowerCase() !== 'null' ? clean : null;
}

/** Acepta «1234.56», «1.234,56» y «$ 1234,56». Lo que no es un número claro queda vacío. */
function decimal(value: unknown, integers: number, decimals: number) {
  const raw = text(value, 40)?.replace(/[$%\s]/g, '');
  if (!raw) return null;
  const plain = raw.includes(',')
    ? raw.replaceAll('.', '').replace(',', '.')
    : raw;
  if (!/^\d+(?:\.\d+)?$/.test(plain)) return null;
  const number = new Decimal(plain).toDecimalPlaces(decimals);
  return number.lessThan(new Decimal(10).pow(integers)) ? number : null;
}

/**
 * Importe en pesos. A veces el modelo copia el separador de miles: «400.000» son cuatrocientos mil,
 * porque un importe no se imprime con tres decimales.
 */
function money(value: unknown, decimals: number) {
  const raw = text(value, 40)?.replace(/[$\s]/g, '');
  return decimal(
    raw && /^[1-9]\d{0,2}(?:\.\d{3})+$/.test(raw)
      ? raw.replaceAll('.', '')
      : value,
    12,
    decimals,
  );
}

const amount = (value: unknown) => money(value, 2)?.toFixed(2) ?? null;

function date(value: unknown, today: Date) {
  const raw = text(value, 10);
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const parsed = new Date(`${raw}T00:00:00Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== raw ||
    raw < '2000-01-01' ||
    // Un día de margen por el huso horario.
    parsed.getTime() > today.getTime() + 86_400_000
  )
    return null;
  return raw;
}

function readLine(value: unknown): ReadLine | null {
  if (typeof value !== 'object' || value === null) return null;
  const line = value as Record<string, unknown>;
  const printedCode = text(line.code, 60)?.toUpperCase();
  const code = printedCode && !NO_CODE.test(printedCode) ? printedCode : null;
  const description = text(line.description, 300) ?? code;
  if (!description) return null;
  const quantity = decimal(line.quantity, 9, 3);
  const discount = decimal(line.discountPercent, 2, 2) ?? new Decimal(0);
  const printedSubtotal = money(line.subtotal, 2);
  const ignored = NOT_STOCK.test(description);
  let unitCost = money(line.unitCost, 4);
  // Sin precio unitario legible, el subtotal impreso alcanza para saberlo.
  if (!unitCost && printedSubtotal && quantity?.greaterThan(0))
    unitCost = printedSubtotal
      .dividedBy(quantity)
      .dividedBy(new Decimal(100).minus(discount).dividedBy(100))
      .toDecimalPlaces(4);
  return {
    code,
    description,
    quantity: ignored
      ? quantity?.greaterThan(0)
        ? quantity
        : new Decimal(1)
      : (quantity ?? new Decimal(0)),
    unitCost,
    discountPercent: discount,
    printedSubtotal,
    ignored,
  };
}

/** Cantidad por costo da el subtotal impreso, con un peso de redondeo. */
export function closes(line: {
  quantity: Decimal;
  unitCost: Decimal | null;
  discountPercent: Decimal;
  printedSubtotal: Decimal | null;
}) {
  return (
    line.printedSubtotal === null ||
    lineSubtotal(line).minus(line.printedSubtotal).abs().lessThanOrEqualTo(1)
  );
}

/**
 * Convierte la respuesta del modelo en datos que la base acepta. Todo lo dudoso queda vacío para
 * que lo complete la persona: nunca se inventa un valor.
 */
export function parseInvoice(
  content: string,
  { ownTaxId, today = new Date() }: { ownTaxId: string | null; today?: Date },
): ReadInvoice {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(
      content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1),
    ) as Record<string, unknown>;
  } catch {
    throw new InvalidReadingError('UNREADABLE');
  }
  const type = text(data.type, 30)
    ?.toUpperCase()
    .replace(/^FACTURA\s+/, '');
  if (type && /^(?:NC|N\/C|NOTA DE CR[EÉ]DITO)\b/.test(type))
    throw new InvalidReadingError('CREDIT_NOTE');
  const lines = (Array.isArray(data.lines) ? data.lines : [])
    .map(readLine)
    .filter((line) => line !== null)
    .slice(0, MAX_LINES);
  if (!lines.length) throw new InvalidReadingError('UNREADABLE');

  const taxId = text(data.cuit, 20)?.replace(/\D/g, '') ?? '';
  // Si leyó el CUIT del taller, tomó los datos del cliente en lugar de los del proveedor.
  const isOwn = taxId !== '' && taxId === ownTaxId;
  const number = text(data.number, 30);
  return {
    supplierName: isOwn ? null : text(data.supplier, 160),
    supplierTaxId: !isOwn && isValidCuit(taxId) ? taxId : null,
    documentType: DOCUMENT_TYPES[type ?? ''] ?? 'OTHER',
    documentNumber: number && normalizeDocumentNumber(number),
    issuedOn: date(data.date, today),
    vat: amount(data.vat),
    perceptions: amount(data.perceptions),
    total: amount(data.total),
    lines,
  };
}
