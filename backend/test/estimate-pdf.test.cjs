const { test } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { renderEstimatePdf } = require('../dist/modules/estimates/estimate-pdf');
const { pdfText } = require('./pdf-text.cjs');

const pages = (pdf) =>
  (pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;

const content = (overrides = {}) => ({
  number: 'PRE-0018',
  status: 'SENT',
  version: 1,
  issuedAt: '2026-11-06T15:00:00.000Z',
  validUntil: '2026-11-13',
  workshop: {
    name: 'Taller Horizonte',
    taxId: '20123456786',
    address: 'Calle Falsa 123',
    locality: 'Córdoba',
    phone: '0351-0000000',
    email: 'taller@example.test',
    footer: 'Gracias por elegirnos.',
  },
  recipient: {
    name: 'Valentina Acosta',
    phone: '0000-0018',
    email: null,
    taxId: null,
  },
  vehicle: 'Toyota Etios · AB123CD',
  items: [
    {
      type: 'PART',
      description: 'Kit de frenos delanteros',
      code: 'FR-021',
      quantity: '1',
      unitPrice: '115000.00',
      amount: '115000.00',
    },
    {
      type: 'LABOR',
      description: 'Reemplazo y prueba',
      code: null,
      quantity: '2.5',
      unitPrice: '30000.00',
      amount: '75000.00',
    },
  ],
  subtotal: '190000.00',
  discount: { type: 'AMOUNT', value: '5000.00', amount: '5000.00' },
  total: '185000.00',
  terms: 'Precios finales en pesos. Seña del 30 %.',
  notes: null,
  ...overrides,
});

test('TS-41 · el PDF comercial incluye título, taller, destinatario, ítems, importes y condiciones', async () => {
  const pdf = await renderEstimatePdf(content(), null);
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  const text = pdfText(pdf);
  for (const expected of [
    'Presupuesto comercial',
    'Taller Horizonte',
    'CUIT 20-12345678-6',
    'PRESUPUESTO · VERSIÓN 1',
    'PRE-0018',
    'Emitido el 06/11/2026',
    'Válido hasta el 13/11/2026',
    'Valentina Acosta',
    'Toyota Etios · AB123CD',
    'Kit de frenos delanteros',
    'Repuesto · Código FR-021',
    'Mano de obra',
    '2,5',
    '$ 115.000,00',
    '$ 190.000,00',
    '-$ 5.000,00',
    'Total ARS',
    '$ 185.000,00',
    'Condiciones',
    'Precios finales en pesos. Seña del 30 %.',
    'Respondé al taller indicando el número PRE-0018 antes del 13/11/2026.',
    'Gracias por elegirnos.',
    'Página 1 de 1',
  ]) {
    assert.ok(text.includes(expected), `falta «${expected}» en el PDF`);
  }
  assert.equal(pages(pdf), 1);
});

test('TS-41 · un borrador se identifica como tal y muestra el porcentaje de descuento', async () => {
  const pdf = await renderEstimatePdf(
    content({
      status: 'DRAFT',
      version: null,
      issuedAt: null,
      discount: { type: 'PERCENT', value: '10.00', amount: '19000.00' },
      total: '171000.00',
    }),
    await sharp({
      create: { width: 40, height: 20, channels: 3, background: '#234' },
    })
      .png()
      .toBuffer(),
  );
  const text = pdfText(pdf);
  assert.ok(text.includes('PRESUPUESTO · BORRADOR'));
  assert.ok(text.includes('Borrador sin emitir'));
  assert.ok(text.includes('Descuento (10 %)'));
  assert.ok(!text.includes('Emitido el'));
  assert.match(pdf.toString('latin1'), /\/Subtype \/Image/);
});

test('TS-41 · muchas filas y descripciones largas se leen completas en varias páginas', async () => {
  const items = Array.from({ length: 80 }, (_, i) => ({
    type: 'OTHER',
    description: `Concepto ${i + 1}: ${'detalle extenso del trabajo '.repeat(i % 7 === 0 ? 12 : 1)}fin-${i + 1}`,
    code: null,
    quantity: '1',
    unitPrice: '100.00',
    amount: '100.00',
  }));
  const pdf = await renderEstimatePdf(
    content({
      items,
      subtotal: '8000.00',
      discount: null,
      total: '8000.00',
      terms: 'Condición. '.repeat(400),
    }),
    null,
  );
  const total = pages(pdf);
  assert.ok(total >= 3, `esperaba varias páginas y hubo ${total}`);
  const text = pdfText(pdf).replace(/\n/g, ' ');
  for (let i = 1; i <= 80; i++) {
    assert.ok(text.includes(`Concepto ${i}:`), `falta la fila ${i}`);
    assert.ok(text.includes(`fin-${i}`), `la fila ${i} quedó cortada`);
  }
  assert.ok(text.includes(`Página ${total} de ${total}`));
  assert.ok(text.includes('$ 8.000,00'));
});
