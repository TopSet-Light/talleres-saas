const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  lineAmount,
  computeTotals,
  formatArs,
  formatQuantity,
  MAX_AMOUNT,
} = require('../dist/modules/estimates/estimate-money');
const {
  todayInArgentina,
} = require('../dist/modules/estimates/estimates.service');

const fixed = (value) => value.toFixed(2);

test('TS-41 · importes de línea con precisión decimal y redondeo a centavos', () => {
  assert.equal(fixed(lineAmount('1.5', '333.33')), '500.00'); // 499,995 → 500,00
  assert.equal(fixed(lineAmount('3', '0.1')), '0.30'); // sin errores de float
  assert.equal(fixed(lineAmount('0.001', '0.01')), '0.00');
  assert.equal(fixed(lineAmount('2.125', '10')), '21.25');
  assert.equal(fixed(lineAmount('1', '999999999999.99')), '999999999999.99');
  assert.ok(lineAmount('2', '999999999999.99').greaterThan(MAX_AMOUNT));
});

test('TS-41 · subtotal, descuento y total', () => {
  const amounts = ['115000.00', '75000.00'];
  let totals = computeTotals(amounts, null);
  assert.deepEqual(
    [totals.subtotal, totals.discountAmount, totals.total].map(fixed),
    ['190000.00', '0.00', '190000.00'],
  );
  totals = computeTotals(amounts, { type: 'AMOUNT', value: '5000' });
  assert.deepEqual([totals.discountAmount, totals.total].map(fixed), [
    '5000.00',
    '185000.00',
  ]);
  // 10,5 % de 99,99 = 10,49895 → 10,50.
  totals = computeTotals(['99.99'], { type: 'PERCENT', value: '10.5' });
  assert.deepEqual([totals.discountAmount, totals.total].map(fixed), [
    '10.50',
    '89.49',
  ]);
  // El descuento nunca supera el subtotal ni deja el total negativo.
  totals = computeTotals(['100'], { type: 'AMOUNT', value: '150' });
  assert.deepEqual([totals.discountAmount, totals.total].map(fixed), [
    '100.00',
    '0.00',
  ]);
  totals = computeTotals([], { type: 'PERCENT', value: '100' });
  assert.deepEqual([totals.subtotal, totals.total].map(fixed), [
    '0.00',
    '0.00',
  ]);
});

test('TS-41 · formato de pesos y cantidades en es-AR', () => {
  assert.equal(formatArs('185000'), '$ 185.000,00');
  assert.equal(formatArs('1234567.891'), '$ 1.234.567,89');
  assert.equal(formatArs('0.5'), '$ 0,50');
  assert.equal(formatArs('999999999999.99'), '$ 999.999.999.999,99');
  assert.equal(formatQuantity('2.500'), '2,5');
  assert.equal(formatQuantity('1000'), '1.000');
  assert.equal(formatQuantity('0.001'), '0,001');
});

test('TS-41 · la fecha de hoy se calcula en hora de Argentina', () => {
  // 02:30 UTC del 10/12 todavía es 9/12 en Argentina (UTC-3).
  assert.equal(
    todayInArgentina(new Date('2026-12-10T02:30:00Z')),
    '2026-12-09',
  );
  assert.equal(
    todayInArgentina(new Date('2026-12-10T03:00:00Z')),
    '2026-12-10',
  );
});
