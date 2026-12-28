import type { ChangeEvent } from 'react';
import { expect, it } from 'vitest';
import { completeAmount, typeAmount } from '../amount';

/** Aplica una tecla sobre el campo como lo hace el navegador: cambia el texto y avisa. */
function press(value: string, cursor: number, key: string, decimals = 2) {
  const input = document.createElement('input');
  const isDelete = key === 'Backspace';
  input.value = isDelete
    ? value.slice(0, cursor - 1) + value.slice(cursor)
    : value.slice(0, cursor) + key + value.slice(cursor);
  const position = isDelete ? cursor - 1 : cursor + key.length;
  input.setSelectionRange(position, position);
  const event = {
    currentTarget: input,
    nativeEvent: {
      inputType: isDelete ? 'deleteContentBackward' : 'insertText',
    },
  };
  const text = typeAmount(
    event as unknown as ChangeEvent<HTMLInputElement>,
    value,
    decimals,
  );
  return { text, cursor: input.selectionStart };
}
const write = (keys: string, decimals?: number) =>
  [...keys].reduce(
    (value, key) => press(value, value.length, key, decimals).text,
    '',
  );

it('pone los puntos de miles mientras se escribe', () => {
  expect(write('6000')).toBe('6.000');
  expect(write('6000,50')).toBe('6.000,50');
  expect(write('1234567')).toBe('1.234.567');
  expect(write('007')).toBe('7');
  expect(write(',5')).toBe('0,5');
});

it('toma el punto del teclado como coma e ignora lo que no corresponde', () => {
  expect(write('6000.5')).toBe('6.000,5');
  expect(write('6x0-00')).toBe('6.000');
  expect(write('10,999')).toBe('10,99');
  expect(write('10,9999', 4)).toBe('10,9999');
  expect(write('1,2,3')).toBe('1,23');
});

it('conserva el cursor y borra el dígito que está detrás de un punto', () => {
  expect(press('1.234', 1, '9')).toEqual({ text: '19.234', cursor: 3 });
  expect(press('1.234.567', 2, 'Backspace')).toEqual({
    text: '234.567',
    cursor: 0,
  });
  expect(press('1.234', 5, 'Backspace')).toEqual({ text: '123', cursor: 3 });
});

it('completa los centavos al salir y no toca lo que no es un número', () => {
  expect(completeAmount('6000,5', 2, 2)).toBe('6.000,50');
  expect(completeAmount('6.000', 2, 2)).toBe('6.000,00');
  expect(completeAmount('', 2, 2)).toBe('');
  expect(completeAmount(' abc ', 2, 2)).toBe('abc');
});
