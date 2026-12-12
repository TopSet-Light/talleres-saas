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
