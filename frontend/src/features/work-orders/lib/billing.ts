import { decimalInput, pesos } from '../../estimates/lib/format';

export function moneyInput(value: FormDataEntryValue | null) {
  const normalized = typeof value === 'string' ? decimalInput(value) : '';
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, cents = ''] = normalized.split('.');
  return `${BigInt(whole)}.${cents.padEnd(2, '0')}`;
}

export function signedPesos(value: string) {
  return value.startsWith('-')
    ? `-${pesos(value.slice(1))}`
    : `+${pesos(value)}`;
}
