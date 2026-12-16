// TS-57 · CFG-03: el comprobante interno de cobro muestra los datos comerciales del taller.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { Prisma } = require('@prisma/client');
const {
  createPaymentReceipt,
} = require('../dist/modules/settlements/payment-receipt');
const { pdfPages, pdfText } = require('./pdf-text.cjs');

const money = (value) => new Prisma.Decimal(value);

const workshop = (overrides = {}) => ({
  name: 'Taller Horizonte',
  taxId: '20123456786',
  address: 'Calle Falsa 123',
  locality: 'Córdoba',
  phone: '0351-0000000',
  email: 'taller@example.test',
  footer: 'Gracias por elegirnos.',
  logo: null,
  ...overrides,
});

const advance = {
  id: '00000000-0000-4000-8000-000000000057',
  amount: money('25000'),
  method: 'CASH',
  type: 'ADVANCE',
  createdAt: new Date('2026-12-13T15:00:00.000Z'),
};

const payment = (overrides = {}) => ({
  ...advance,
  workOrder: {
    number: 'OT-0042',
    mileage: 120000,
    reportedIssue: 'Ruido al frenar',
    diagnosis: null,
    fuelLevel: null,
    damages: null,
    belongings: null,
    customer: { name: 'Valentina Acosta' },
    vehicle: { brand: 'Toyota', model: 'Etios', plate: 'AB123CD' },
    // TS-67: los controles del vehículo se leen de la configuración de órdenes.
    workshop: { name: 'Taller Horizonte', orderSettings: null },
    settlement: null,
  },
  ...overrides,
});

const logo = () =>
  sharp({
    create: { width: 40, height: 20, channels: 3, background: '#234' },
  })
    .png()
    .toBuffer();

test('TS-57 · el comprobante muestra nombre, CUIT, domicilio, contacto y texto para documentos', async () => {
  const pdf = await createPaymentReceipt(workshop(), payment(), [advance], []);
  const text = pdfText(pdf);
  for (const expected of [
    'Taller Horizonte',
    'CUIT 20-12345678-6',
    'Calle Falsa 123, Córdoba',
    '0351-0000000 · taller@example.test',
    'Gracias por elegirnos.',
    'COMPROBANTE · ANTICIPO',
    'OT-0042',
    'Sin validez fiscal',
  ]) {
    assert.ok(text.includes(expected), `falta «${expected}»`);
  }
  // Sin logo se usa el monograma y no se incrusta ninguna imagen.
  assert.doesNotMatch(pdf.toString('latin1'), /\/Subtype \/Image/);
});

test('TS-57 · con logo se incrusta la imagen; sin datos opcionales el comprobante se emite igual', async () => {
  const withLogo = await createPaymentReceipt(
    workshop({ logo: await logo() }),
    payment(),
    [advance],
    [],
  );
  assert.match(withLogo.toString('latin1'), /\/Subtype \/Image/);

  const minimal = await createPaymentReceipt(
    workshop({
      taxId: null,
      address: null,
      locality: null,
      phone: null,
      email: null,
      footer: null,
    }),
    payment(),
    [advance],
    [],
  );
  const pages = pdfPages(minimal);
  assert.equal(pages.length, 1);
  assert.ok(pages[0].includes('Taller Horizonte'));
  assert.ok(!pages[0].includes('CUIT'));
  assert.ok(!pages[0].includes('Gracias por elegirnos.'));
});

test('TS-57 · un logo ilegible no impide emitir el comprobante', async () => {
  const pdf = await createPaymentReceipt(
    workshop({ logo: Buffer.from('no es una imagen') }),
    payment(),
    [advance],
    [],
  );
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdfText(pdf).includes('Taller Horizonte'));
});

test('TS-57 · el texto para documentos más largo admitido se lee completo y cada página identifica al taller', async () => {
  // La API admite hasta 1000 caracteres (UpdateWorkshopSettingsDto.documentFooter).
  const footer = Array.from(
    { length: 120 },
    (_, index) => `Condición ${index + 1} del taller.`,
  )
    .join(' ')
    .slice(0, 1000);
  const last = footer.slice(footer.lastIndexOf('Condición'));
  const pages = pdfPages(
    await createPaymentReceipt(workshop({ footer }), payment(), [advance], []),
  );
  assert.ok(pages.length >= 1);
  // El texto se parte en renglones: se comparan las palabras sin los saltos.
  const all = pages.join('\n').replace(/\s+/g, ' ');
  assert.ok(all.includes('Condición 1 del taller.'));
  assert.ok(all.includes(last.trim()), last);
  for (const page of pages) {
    assert.ok(page.includes('CUIT 20-12345678-6'));
  }
});

test('TS-71 · el folio se repite, la identidad se completa y el control largo es optativo', async () => {
  const data = payment();
  data.receiptSequence = 123;
  Object.assign(data.workOrder.customer, {
    taxId: '20123456786',
    phone: '3515551234',
    address: 'Calle de prueba 45',
    email: 'prueba@example.test',
  });
  Object.assign(data.workOrder.vehicle, { year: 2020, vin: 'VIN123' });
  data.inspection = {
    checks: Array.from({ length: 70 }, (_, i) => ({
      key: String(i),
      label: 'Punto personalizado ' + i,
      result: 'observed',
      note: 'Revisar',
    })),
    notes: 'Última observación',
  };
  const plain = pdfText(
    await createPaymentReceipt(workshop(), data, [advance], []),
  );
  for (const field of [
    'DNI/CUIT 20-12345678-6',
    '3515551234',
    'prueba@example.test',
    'Calle de prueba 45',
    'Toyota Etios 2020',
    'VIN123',
    'COB-000123',
  ])
    assert.ok(plain.includes(field), field);
  assert.doesNotMatch(plain, /Punto personalizado/);
  const pages = pdfPages(
    await createPaymentReceipt(workshop(), data, [advance], [], true),
  );
  assert.ok(pages.length > 1);
  for (const page of pages) assert.ok(page.includes('COB-000123'));
  assert.match(pages.join(' '), /Punto personalizado 69/);
  assert.match(pages.at(-1), /Última observación/);
});
