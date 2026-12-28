import type { ChangeEvent } from 'react';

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

const group = (integer: string) => integer.replace(/\B(?=(\d{3})+$)/g, '.');

/** Decimal de la API con separadores argentinos, sin perder dígitos: «61.200,00». */
export function formatNumber(value: string, minimumDecimals = 0) {
  const [whole, fraction = ''] = value.split('.');
  const decimals = fraction.replace(/0+$/, '').padEnd(minimumDecimals, '0');
  return decimals ? `${group(whole)},${decimals}` : group(whole);
}

/** Al salir del campo: «6000,5» queda «6.000,50». Lo que no es un número no se toca. */
export function completeAmount(
  value: string,
  decimals: number,
  minimumDecimals = 0,
) {
  const parsed = parseNumber(value, decimals);
  return parsed === undefined
    ? value.trim()
    : formatNumber(parsed, minimumDecimals);
}

/**
 * Texto de un campo numérico mientras se escribe: pone los puntos de miles y deja el cursor junto
 * al dígito editado. El punto del teclado vale como coma. Una tecla que no corresponde se ignora.
 */
export function typeAmount(
  event: ChangeEvent<HTMLInputElement>,
  previous: string,
  decimals: number,
) {
  const input = event.currentTarget;
  const { inputType = '' } = event.nativeEvent as InputEvent;
  let text = input.value;
  // Pegado o completado por el navegador: se interpreta entero.
  if (!inputType || /Paste|Drop|Replacement/.test(inputType))
    return completeAmount(text, decimals);

  let cursor = input.selectionStart ?? text.length;
  if (inputType.startsWith('insert') && text[cursor - 1] === '.')
    text = `${text.slice(0, cursor - 1)},${text.slice(cursor)}`;
  // Se borró solo un punto de miles: se borra el dígito de al lado.
  if (
    inputType.startsWith('delete') &&
    text.replaceAll('.', '') === previous.replaceAll('.', '') &&
    text !== previous
  ) {
    const at = inputType.endsWith('Forward') ? cursor : cursor - 1;
    if (at >= 0) {
      text = text.slice(0, at) + text.slice(at + 1);
      cursor = at;
    }
  }
  const after = text.slice(cursor).replaceAll('.', '').length;
  const [whole, ...fractions] = text.replaceAll('.', '').split(',');
  const isValid =
    /^\d{0,12}$/.test(whole) &&
    fractions.length <= 1 &&
    /^\d*$/.test(fractions[0] ?? '') &&
    (fractions[0] ?? '').length <= decimals &&
    (decimals > 0 || !fractions.length);
  if (!isValid) {
    const position = Math.max(0, cursor - 1);
    input.value = previous;
    input.setSelectionRange(position, position);
    return previous;
  }
  const integer = whole.replace(/^0+(?=\d)/, '');
  const next = fractions.length
    ? `${group(integer || '0')},${fractions[0]}`
    : group(integer);
  let position = next.length;
  for (let count = 0; count < after && position > 0;) {
    position -= 1;
    if (next[position] !== '.') count += 1;
  }
  input.value = next;
  input.setSelectionRange(position, position);
  return next;
}
