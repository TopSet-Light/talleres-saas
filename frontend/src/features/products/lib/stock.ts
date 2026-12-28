import { pesos } from '../../estimates/lib/format';
import { scaledDecimal } from '../../estimates/lib/format';

const stock = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 });
const quantityPattern = /^\d{1,9}(?:\.\d{1,3})?$/;

export function units(value: string) {
  const quantity = Number(value);
  return `${stock.format(quantity)} ${Math.abs(quantity) === 1 ? 'unidad' : 'unidades'}`;
}

export function stockQuantity(value: string, signed = false) {
  const quantity = value.trim().replace(',', '.');
  const magnitude =
    signed && quantity.startsWith('-') ? quantity.slice(1) : quantity;
  if (!quantityPattern.test(magnitude) || Number(magnitude) === 0)
    return undefined;
  return quantity;
}

export function remainingQuantity(consumed: string, returned = '0') {
  const remaining = scaledDecimal(consumed, 3) - scaledDecimal(returned, 3);
  const value = remaining > 0n ? remaining : 0n;
  return `${value / 1000n}.${String(value % 1000n).padStart(3, '0')}`;
}

// El mismo pedido conserva el UUID hasta que el servidor confirma el resultado.
export async function stockOperation<T, P extends object>(
  operations: Map<string, string>,
  scope: string,
  input: P,
  send: (body: P & { operationId: string }) => Promise<T>,
) {
  const key = JSON.stringify([scope, input]);
  const operationId = operations.get(key) ?? crypto.randomUUID();
  operations.set(key, operationId);
  const result = await send({ ...input, operationId });
  operations.delete(key);
  return result;
}

/* TS-76 · Estados del catálogo: «Sin stock» no permite consumir sin autorización y
   «Bajo mínimo» avisa que conviene comprar. El mínimo cero nunca marca faltante. */
export type StockState = 'out' | 'low' | 'available';

export const stockStateLabels: Record<StockState, string> = {
  out: 'Sin stock',
  low: 'Bajo mínimo',
  available: 'Disponible',
};

type Stocked = { currentStock: string; minimumStock: string };

// Milésimas exactas con signo: la existencia puede quedar negativa por una excepción.
function milli(value: string) {
  const negative = value.trim().startsWith('-');
  const magnitude = scaledDecimal(value.trim().replace(/^[-+]/, ''), 3);
  return negative ? -magnitude : magnitude;
}

function fromMilli(value: bigint) {
  const sign = value < 0n ? '-' : '';
  const magnitude = value < 0n ? -value : value;
  return `${sign}${magnitude / 1000n}.${String(magnitude % 1000n).padStart(3, '0')}`;
}

export function stockState(product: Stocked): StockState {
  // La API acota ambas cantidades a nueve enteros y tres decimales.
  const current = Number(product.currentStock);
  if (current <= 0) return 'out';
  return current <= Number(product.minimumStock) ? 'low' : 'available';
}

/** Cantidad sin unidad, con coma decimal: «1,5». */
export function quantity(value: string) {
  return stock.format(Number(value));
}

/** Lo que falta para volver al mínimo, o `undefined` si no falta nada. */
export function missingStock(product: Stocked) {
  const missing = milli(product.minimumStock) - milli(product.currentStock);
  if (missing <= 0n || stockState(product) === 'available') return undefined;
  return fromMilli(missing);
}

/** Existencia que quedaría después de descontar `requested`. */
export function stockAfter(product: Stocked, requested: string) {
  return fromMilli(milli(product.currentStock) - milli(requested));
}

/** Existencia que quedaría después de sumar milésimas exactas. */
export const stockWith = (product: Stocked, added: bigint) =>
  fromMilli(milli(product.currentStock) + added);

/** Importe sin centavos cuando son cero: «$ 41.000». */
export const shortPesos = (value: Parameters<typeof pesos>[0]) =>
  pesos(value).replace(/,00$/, '');

/** Los títulos llevan la segunda mitad en azul. */
export function splitTitle(title: string): [string, string] {
  const words = title.trim().split(/\s+/);
  const half = Math.ceil(words.length / 2);
  return [words.slice(0, half).join(' '), words.slice(half).join(' ')];
}
