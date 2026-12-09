import { Prisma, type DiscountType } from '@prisma/client';

const Decimal = Prisma.Decimal;
type Decimal = Prisma.Decimal;
type Input = Decimal | string | number;

/** Máximo de las columnas Decimal(14, 2): importes de hasta 12 dígitos enteros. */
export const MAX_AMOUNT = new Decimal('999999999999.99');

/** Redondeo comercial a centavos: la mitad se redondea hacia arriba (como `round` de PostgreSQL). */
export const toCents = (value: Input) =>
  new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

/** Importe de una línea: cantidad × precio unitario, en centavos. */
export const lineAmount = (quantity: Input, unitPrice: Input) =>
  toCents(new Decimal(quantity).times(unitPrice));

export interface Discount {
  type: DiscountType;
  value: Input;
}

/**
 * PRE-03 · Subtotal, descuento y total con precisión decimal. El descuento se aplica una vez
 * sobre el subtotal y nunca lo supera: el total no queda negativo.
 */
export function computeTotals(amounts: Input[], discount: Discount | null) {
  const subtotal = amounts.reduce<Decimal>(
    (sum, amount) => sum.plus(amount),
    new Decimal(0),
  );
  let discountAmount = new Decimal(0);
  if (discount) {
    discountAmount =
      discount.type === 'PERCENT'
        ? toCents(subtotal.times(discount.value).dividedBy(100))
        : toCents(discount.value);
    if (discountAmount.greaterThan(subtotal)) discountAmount = subtotal;
  }
  return { subtotal, discountAmount, total: subtotal.minus(discountAmount) };
}

/** Formato de pesos argentinos sin pasar por float: «$ 1.234.567,89». */
export function formatArs(value: Input) {
  const fixed = toCents(value).toFixed(2);
  const negative = fixed.startsWith('-');
  const [integer, cents] = (negative ? fixed.slice(1) : fixed).split('.');
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negative ? '-' : ''}$ ${grouped},${cents}`;
}

/** Cantidad sin ceros sobrantes y con coma decimal: «2,5». */
export function formatQuantity(value: Input) {
  const [integer, decimals] = new Decimal(value).toFixed().split('.');
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decimals ? `${grouped},${decimals}` : grouped;
}
