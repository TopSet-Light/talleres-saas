import { formatNumber } from '../../../shared/lib/amount';
import { scaledDecimal } from '../../estimates/lib/format';

export { formatNumber, parseNumber } from '../../../shared/lib/amount';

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

/** Unidades de stock en millonésimas: cantidad por unidades de cada envase. */
export const stockMicros = (quantity: string, unitsPerPackage: string) =>
  scaledDecimal(quantity, 3) * scaledDecimal(unitsPerPackage, 3);

export function formatMicros(value: bigint) {
  return formatNumber(
    `${value / 1_000_000n}.${String(value % 1_000_000n).padStart(6, '0')}`,
  );
}
