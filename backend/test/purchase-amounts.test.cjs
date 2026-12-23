const assert = require('node:assert/strict');
const { test } = require('node:test');
const { Prisma } = require('@prisma/client');
const {
  checkTotals,
  lineSubtotal,
  normalizeDocumentNumber,
  stockQuantity,
  stockUnitCost,
} = require('../dist/modules/purchases/purchase-amounts');

const d = (value) => new Prisma.Decimal(value);

test('TS-76 · el descuento y el envase se reflejan en stock y costo por unidad', () => {
  const line = {
    quantity: d('2'),
    unitCost: d('1200'),
    discountPercent: d('10'),
    unitsPerPackage: d('12'),
  };
  assert.equal(lineSubtotal(line).toFixed(2), '2160.00');
  assert.equal(stockQuantity(line).toFixed(), '24');
  assert.equal(stockUnitCost(line).toFixed(2), '90.00');
});

test('TS-76 · el IVA se suma en facturas A y no en las B', () => {
  const printed = {
    net: d('1000'),
    vat: d('210'),
    perceptions: d('30'),
    total: d('1240'),
  };
  const lines = [d('600'), d('400')];
  assert.deepEqual(
    checkTotals({ ...printed, documentType: 'INVOICE_A' }, lines),
    {
      linesTotal: '1000.00',
      expectedTotal: '1240.00',
      matches: true,
    },
  );
  const invoiceB = { ...printed, documentType: 'INVOICE_B', perceptions: null };
  assert.equal(
    checkTotals({ ...invoiceB, total: d('1000') }, lines).matches,
    true,
  );
  assert.equal(
    checkTotals({ ...invoiceB, total: d('1210') }, lines).matches,
    false,
  );
});

test('TS-76 · tolera redondeo, detecta diferencias y acepta comprobantes sin importes', () => {
  const none = { net: null, vat: null, perceptions: null, total: null };
  const check = (more, lines) =>
    checkTotals({ ...none, documentType: 'INVOICE_A', ...more }, lines).matches;
  assert.equal(check({ total: d('100.99') }, [d('100')]), true);
  assert.equal(check({ total: d('101.01') }, [d('100')]), false);
  assert.equal(check({ net: d('90'), total: d('100') }, [d('100')]), false);
  assert.equal(check({}, [d('100')]), true);
});

test('TS-76 · sin factura o con un costo sin informar no hay total que comparar', () => {
  const none = { net: null, vat: null, perceptions: null };
  assert.equal(
    checkTotals({ ...none, documentType: null, total: null }, [d('100')])
      .matches,
    true,
  );
  assert.deepEqual(
    checkTotals({ ...none, documentType: 'INVOICE_B', total: d('500') }, [
      d('100'),
      null,
    ]),
    { linesTotal: '100.00', expectedTotal: '100.00', matches: true },
  );
  assert.equal(
    stockUnitCost({
      quantity: d('2'),
      unitCost: null,
      discountPercent: d('0'),
      unitsPerPackage: d('1'),
    }),
    null,
  );
});

test('TS-76 · el número de comprobante se compara sin importar los ceros', () => {
  assert.equal(normalizeDocumentNumber('1-1234'), '00001-00001234');
  assert.equal(normalizeDocumentNumber('0001 - 00001234'), '00001-00001234');
  assert.equal(normalizeDocumentNumber('r-55'), 'R-55');
});
