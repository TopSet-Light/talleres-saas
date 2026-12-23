import { scaledDecimal } from '../../estimates/lib/format';

/**
 * Lee un número escrito como en Argentina y devuelve el decimal que espera la API.
 * «61.200» son sesenta y un mil doscientos; «12.5» y «12,5» son doce y medio.
 */
export function parseNumber(value: string, decimals: number) {
  const text = value.replace(/[$\s]/g, '');
  const grouped = /^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d+)?$/.test(text);
  const plain = (grouped ? text.replaceAll('.', '') : text).replace(',', '.');
  if (!/^\d{1,12}(?:\.\d+)?$/.test(plain)) return undefined;
  const [whole, fraction = ''] = plain.split('.');
  const trimmed = fraction.replace(/0+$/, '');
  if (trimmed.length > decimals) return undefined;
  const integer = whole.replace(/^0+(?=\d)/, '');
  return trimmed ? `${integer}.${trimmed}` : integer;
}

/** Decimal de la API con separadores argentinos, sin perder dígitos: «61.200,00». */
export function formatNumber(value: string, minimumDecimals = 0) {
  const [whole, fraction = ''] = value.split('.');
  const decimals = fraction.replace(/0+$/, '').padEnd(minimumDecimals, '0');
  const integer = whole.replace(/\B(?=(\d{3})+$)/g, '.');
  return decimals ? `${integer},${decimals}` : integer;
}

const round = (value: bigint, divisor: bigint) =>
  (value + divisor / 2n) / divisor;

/** Subtotal en centavos, con la misma cuenta que la API. */
export function subtotalCents(line: {
  quantity: string;
  unitCost: string;
  discountPercent: string;
}) {
  const paid = 10_000n - scaledDecimal(line.discountPercent, 2);
  return round(
    scaledDecimal(line.quantity, 3) * scaledDecimal(line.unitCost, 4) * paid,
    10n ** 9n,
  );
}

/** Costo en centavos por cada unidad que entra al stock. */
export function unitCostCents(line: {
  unitCost: string;
  discountPercent: string;
  unitsPerPackage: string;
}) {
  const paid = 10_000n - scaledDecimal(line.discountPercent, 2);
  return round(
    scaledDecimal(line.unitCost, 4) * paid * 1_000n,
    scaledDecimal(line.unitsPerPackage, 3) * 10n ** 6n,
  );
}

/** Unidades de stock en millonésimas: cantidad por unidades de cada envase. */
export const stockMicros = (quantity: string, unitsPerPackage: string) =>
  scaledDecimal(quantity, 3) * scaledDecimal(unitsPerPackage, 3);

export function formatMicros(value: bigint) {
  return formatNumber(
    `${value / 1_000_000n}.${String(value % 1_000_000n).padStart(6, '0')}`,
  );
}
