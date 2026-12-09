const { test } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const {
  renderWorkOrderPdf,
  printable,
} = require('../dist/modules/work-orders/work-order-pdf');
const { pdfText } = require('./pdf-text.cjs');

const base = () => ({
  workshop: {
    name: 'Taller Ficticio',
    taxId: '20123456786',
    address: 'Calle Falsa 123',
    locality: 'Córdoba',
    phone: '0351-0000000',
    email: 'taller@example.test',
    footer: 'Gracias por su visita.',
    logo: null,
  },
  order: {
    number: 'OT-0042',
    status: 'CANCELLED',
    receivedAt: new Date('2026-12-08T11:30:00Z'),
    estimatedDeliveryAt: new Date('2026-12-10T21:00:00Z'),
    finishedAt: null,
    deliveredAt: null,
    cancelledAt: new Date('2026-12-09T12:00:00Z'),
    cancelReason: 'El cliente retiró el vehículo',
    mileage: 68420,
    reportedIssue: 'Ruido al frenar a baja velocidad 😀',
    fuelLevel: 'HALF',
    damages: 'Raspón en puerta derecha',
    belongings: 'Matafuego',
    diagnosis: 'Pastillas gastadas',
    technicalNotes: null,
    mechanic: 'Mecánico Uno',
    items: [
      {
        type: 'PART',
        code: 'FR-021',
        description: 'Pastillas de freno',
        quantity: '2.5',
      },
    ],
  },
  customer: { name: 'Sofía Ríos', phone: '0000-0042', taxId: null },
  vehicle: {
    plate: 'AB123CD',
    brand: 'Fiat',
    model: 'Cronos',
    year: 2020,
    vin: null,
  },
  generatedAt: new Date('2026-12-09T13:00:00Z'),
});

test('TS-38 · el PDF de la OT incluye los datos de la orden sin precios', async () => {
  const pdf = await renderWorkOrderPdf(base());
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  const text = pdfText(pdf);
  for (const expected of [
    'Taller Ficticio',
    'CUIT 20-12345678-6',
    'Orden de trabajo OT-0042',
    'Estado: Cancelado',
    '08/12/2026, 08:30',
    '10/12/2026, 18:00',
    'El cliente retiró el vehículo',
    'Sofía Ríos',
    'AB123CD',
    'Fiat Cronos 2020',
    '68.420 km',
    'Ruido al frenar a baja velocidad ?',
    '½ tanque',
    'Raspón en puerta derecha',
    'Matafuego',
    'Pastillas gastadas',
    'Mecánico Uno',
    'Repuesto [FR-021]: Pastillas de freno',
    'Cantidad: 2.5',
    'Firma del cliente',
    'Gracias por su visita.',
    'no válido como factura',
  ]) {
    assert.ok(text.includes(expected), `falta «${expected}» en el PDF`);
  }
  assert.ok(!/\$|precio/i.test(text));
});

test('TS-38 · el PDF admite datos vacíos, logo y textos largos', async () => {
  const data = base();
  data.workshop = {
    ...data.workshop,
    taxId: null,
    address: null,
    locality: null,
    phone: null,
    email: null,
    footer: null,
    logo: await sharp({
      create: { width: 40, height: 20, channels: 3, background: '#234' },
    })
      .png()
      .toBuffer(),
  };
  data.order = {
    ...data.order,
    status: 'RECEIVED',
    estimatedDeliveryAt: null,
    cancelledAt: null,
    cancelReason: null,
    fuelLevel: null,
    damages: null,
    belongings: null,
    diagnosis: null,
    mechanic: null,
    items: [],
    reportedIssue: 'Texto largo. '.repeat(300),
  };
  data.customer = { name: null, phone: '0000', taxId: null };
  const pdf = await renderWorkOrderPdf(data);
  const text = pdfText(pdf);
  assert.ok(text.includes('Estado: Ingresado'));
  assert.ok(text.includes('Sin nombre registrado'));
  assert.ok(text.includes('Sin servicios ni repuestos cargados.'));
  assert.ok(!text.includes('Cancelada'));
  // El texto largo pasa a una segunda página.
  assert.ok(
    (pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length >= 2,
  );
});

test('TS-38 · los caracteres fuera de las fuentes estándar se reemplazan', () => {
  assert.equal(printable('Añoñó ½ – “ok” €'), 'Añoñó ½ – “ok” €');
  assert.equal(printable('auto 🚗 → listo'), 'auto ? ? listo');
  assert.equal(printable('a\r\nb\tc'), 'a\nb c');
});
