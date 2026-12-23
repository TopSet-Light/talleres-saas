import { Prisma, type PurchaseDocumentType } from '@prisma/client';

type Decimal = Prisma.Decimal;
type LineAmounts = {
  quantity: Decimal;
  unitCost: Decimal | null;
  discountPercent: Decimal;
};

/** Diferencia en pesos que se atribuye al redondeo de los renglones. */
const ROUNDING_TOLERANCE = 1;

const discounted = ({ unitCost, discountPercent }: LineAmounts) =>
  (unitCost ?? new Prisma.Decimal(0))
    .times(new Prisma.Decimal(100).minus(discountPercent))
    .dividedBy(100);

export function lineSubtotal(line: LineAmounts) {
  return discounted(line).times(line.quantity).toDecimalPlaces(2);
}

/** Unidades que entran al stock: «2 cajas de 12» suma 24. */
export function stockQuantity(line: {
  quantity: Decimal;
  unitsPerPackage: Decimal;
}) {
  return line.quantity.times(line.unitsPerPackage);
}

/** Costo por unidad de stock con el descuento aplicado, o `null` si no se informó. */
export function stockUnitCost(
  line: LineAmounts & { unitsPerPackage: Decimal },
) {
  if (line.unitCost === null) return null;
  return discounted(line).dividedBy(line.unitsPerPackage).toDecimalPlaces(2);
}

/**
 * Compara los renglones con los importes impresos. En A y M los precios van sin IVA y se suma
 * aparte; en el resto el IVA ya está adentro y es solo informativo. Un subtotal `null` es un
 * renglón sin costo: con la suma incompleta no hay nada que comparar.
 */
export function checkTotals(
  purchase: {
    documentType: PurchaseDocumentType | null;
    net: Decimal | null;
    vat: Decimal | null;
    perceptions: Decimal | null;
    total: Decimal | null;
  },
  subtotals: (Decimal | null)[],
) {
  const sum = subtotals.reduce<Decimal>(
    (total, value) => total.plus(value ?? 0),
    new Prisma.Decimal(0),
  );
  const addsVat =
    purchase.documentType === 'INVOICE_A' ||
    purchase.documentType === 'INVOICE_M';
  const expected = sum
    .plus((addsVat && purchase.vat) || 0)
    .plus(purchase.perceptions ?? 0);
  const differs = (printed: Decimal | null, calculated: Decimal) =>
    printed !== null &&
    printed.minus(calculated).abs().greaterThan(ROUNDING_TOLERANCE);
  return {
    linesTotal: sum.toFixed(2),
    expectedTotal: expected.toFixed(2),
    matches:
      subtotals.includes(null) ||
      (!differs(purchase.total, expected) &&
        !(addsVat && differs(purchase.net, sum))),
  };
}

/** «1-1234» y «00001-00001234» son el mismo comprobante. */
export function normalizeDocumentNumber(value: string) {
  const match = /^(\d{1,5})\s*-\s*(\d{1,8})$/.exec(value);
  return match
    ? `${match[1].padStart(5, '0')}-${match[2].padStart(8, '0')}`
    : value.toUpperCase();
}
