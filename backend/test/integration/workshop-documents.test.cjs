// TS-57 · CFG-01 a CFG-05: la configuración comercial de cada taller llega a sus documentos.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mkdtempSync, rmSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');
const { pdfPages } = require('../pdf-text.cjs');
const { setup, registerOwner, inviteAndAccept } = require('./http-helpers.cjs');

// Carpeta privada de archivos propia de la prueba; se borra al terminar.
const filesDir = mkdtempSync(path.join(os.tmpdir(), 'talleres-ts57-files-'));
process.on('exit', () => rmSync(filesDir, { recursive: true, force: true }));
const { startApi } = setup('workshop_documents', { FILES_DIR: filesDir });

async function ok(request, status = 200) {
  const response = await request;
  assert.equal(response.status, status, response.text);
  return response.body;
}

/** Texto de todas las páginas, sin saltos de renglón. */
async function pdfOf(browser, route) {
  const response = await browser.raw('GET', route);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/pdf');
  const file = Buffer.from(await response.arrayBuffer());
  return {
    text: pdfPages(file).join('\n').replace(/\s+/g, ' '),
    hasImage: /\/Subtype \/Image/.test(file.toString('latin1')),
  };
}

const settingsA = {
  workshopName: 'Taller Documentos A',
  taxId: '20-12345678-6',
  address: 'Av. Ficticia 100',
  locality: 'Córdoba',
  contactPhone: '0351-000-0100',
  contactEmail: 'a@example.test',
  documentFooter: 'Texto de documentos del taller A.',
  quoteValidityDays: 10,
  defaultTerms: 'Condiciones del taller A.',
  numbering: {
    workOrder: { prefix: 'ORD-', next: 500 },
    estimate: { prefix: 'COT-', next: 70 },
  },
};

const settingsB = {
  workshopName: 'Taller Documentos B',
  taxId: '27-23456789-1',
  address: 'Calle Inventada 200',
  locality: 'Rosario',
  contactPhone: '0341-000-0200',
  contactEmail: 'b@example.test',
  documentFooter: 'Texto de documentos del taller B.',
  quoteValidityDays: 20,
  defaultTerms: 'Condiciones del taller B.',
  numbering: {
    workOrder: { prefix: 'OTB-', next: 1 },
    estimate: { prefix: 'PB-', next: 9 },
  },
};

test('TS-57 · configuración comercial, documentos y numeración en dos talleres', async (t) => {
  const api = await startApi();
  t.after(() => api.app.close());

  const { browser: ownerA } = await registerOwner(api, {
    workshopName: 'Taller inicial A',
    ownerName: 'Dueño A',
    email: 'ts57-a@example.test',
  });
  const { browser: ownerB } = await registerOwner(api, {
    workshopName: 'Taller inicial B',
    ownerName: 'Dueño B',
    email: 'ts57-b@example.test',
  });
  const receptionA = await inviteAndAccept(api, ownerA, {
    name: 'Recepción A',
    email: 'ts57-recepcion@example.test',
    role: 'RECEPTION',
  });

  await ok(ownerA.put('/workshop-settings', settingsA));
  await ok(ownerB.put('/workshop-settings', settingsB));
  const png = await sharp({
    create: { width: 40, height: 20, channels: 3, background: '#234' },
  })
    .png()
    .toBuffer();
  const form = new FormData();
  form.append('logo', new Blob([png], { type: 'image/png' }), 'logo.png');
  assert.equal(
    (await ownerA.raw('PUT', '/workshop-settings/logo', { body: form })).status,
    200,
  );

  async function orderFor(browser, phone) {
    const customer = await ok(browser.post('/customers', { phone }), 201);
    const vehicle = await ok(
      browser.post('/vehicles', { customerId: customer.id }),
      201,
    );
    return ok(
      browser.post('/work-orders', {
        customerId: customer.id,
        vehicleId: vehicle.id,
        mileage: 1000,
        reportedIssue: 'Reporte de prueba',
      }),
      201,
    );
  }

  async function sentEstimate(browser) {
    const estimate = await ok(
      browser.post('/estimates', {
        contact: { name: 'Contacto de prueba', phone: '0000-5700' },
      }),
      201,
    );
    await ok(
      browser.post(`/estimates/${estimate.id}/items`, {
        type: 'LABOR',
        description: 'Mano de obra de prueba',
        quantity: '1',
        unitPrice: '1000',
      }),
      201,
    );
    await ok(browser.post(`/estimates/${estimate.id}/send`));
    return estimate;
  }

  let estimateA;
  let estimateB;
  let orderA;
  let orderB;

  await t.test(
    'CFG-05: OT y presupuestos nuevos toman el prefijo y el correlativo de su taller',
    async () => {
      orderA = await orderFor(ownerA, '0000-5701');
      orderB = await orderFor(ownerB, '0000-5702');
      estimateA = await sentEstimate(ownerA);
      estimateB = await sentEstimate(ownerB);
      assert.equal(orderA.number, 'ORD-0500');
      assert.equal(orderB.number, 'OTB-0001');
      assert.equal(estimateA.number, 'COT-0070');
      assert.equal(estimateB.number, 'PB-0009');
    },
  );

  await t.test(
    'CFG-05: altas simultáneas en un taller no repiten números',
    async () => {
      const customer = await ok(
        ownerA.post('/customers', { phone: '0000-5703' }),
        201,
      );
      const vehicles = [];
      for (let i = 0; i < 4; i++) {
        vehicles.push(
          await ok(ownerA.post('/vehicles', { customerId: customer.id }), 201),
        );
      }
      const [orders, estimates] = await Promise.all([
        Promise.all(
          vehicles.map((vehicle) =>
            ok(
              ownerA.post('/work-orders', {
                customerId: customer.id,
                vehicleId: vehicle.id,
                mileage: 1000,
                reportedIssue: 'Alta simultánea',
              }),
              201,
            ),
          ),
        ),
        Promise.all(
          Array.from({ length: 4 }, (_, i) =>
            ok(
              ownerA.post('/estimates', {
                contact: { name: 'Contacto de prueba', phone: `0000-571${i}` },
              }),
              201,
            ),
          ),
        ),
      ]);
      assert.deepEqual(orders.map((o) => o.number).sort(), [
        'ORD-0501',
        'ORD-0502',
        'ORD-0503',
        'ORD-0504',
      ]);
      assert.deepEqual(estimates.map((e) => e.number).sort(), [
        'COT-0071',
        'COT-0072',
        'COT-0073',
        'COT-0074',
      ]);
    },
  );

  await t.test(
    'CFG-04: un presupuesto nuevo toma las condiciones predeterminadas de su taller',
    async () => {
      assert.equal(estimateA.terms, 'Condiciones del taller A.');
      assert.equal(estimateB.terms, 'Condiciones del taller B.');
    },
  );

  await t.test(
    'CFG-03: cada documento muestra los datos comerciales de su propio taller',
    async () => {
      const ownA = [
        'Taller Documentos A',
        'CUIT 20-12345678-6',
        'Av. Ficticia 100, Córdoba',
        '0351-000-0100',
        'a@example.test',
        'Texto de documentos del taller A.',
      ];
      const ownB = [
        'Taller Documentos B',
        'CUIT 27-23456789-1',
        'Calle Inventada 200, Rosario',
        '0341-000-0200',
        'b@example.test',
        'Texto de documentos del taller B.',
      ];

      // Comprobante interno de un anticipo en cada taller.
      const receipts = {};
      for (const [browser, order, key] of [
        [ownerA, orderA, 'A'],
        [ownerB, orderB, 'B'],
      ]) {
        const route = `/work-orders/${order.id}`;
        const billing = await ok(
          browser.post(`${route}/payments`, {
            operationId: randomUUID(),
            amount: '5000',
            method: 'CASH',
          }),
          201,
        );
        receipts[key] = await pdfOf(
          browser,
          `${route}/payments/${billing.payments[0].id}/receipt`,
        );
      }

      const documentsA = {
        estimate: await pdfOf(receptionA, `/estimates/${estimateA.id}/pdf`),
        order: await pdfOf(receptionA, `/work-orders/${orderA.id}/pdf`),
        receipt: receipts.A,
      };
      const documentsB = {
        estimate: await pdfOf(ownerB, `/estimates/${estimateB.id}/pdf`),
        order: await pdfOf(ownerB, `/work-orders/${orderB.id}/pdf`),
        receipt: receipts.B,
      };
      for (const [name, document] of Object.entries(documentsA)) {
        for (const value of ownA)
          assert.ok(document.text.includes(value), `${name} A: ${value}`);
        for (const value of ownB)
          assert.ok(!document.text.includes(value), `${name} A: ${value}`);
        assert.ok(document.hasImage, `${name} A incluye el logo`);
      }
      // El taller B no tiene logo y emite igual, con sus propios datos.
      for (const [name, document] of Object.entries(documentsB)) {
        for (const value of ownB)
          assert.ok(document.text.includes(value), `${name} B: ${value}`);
        for (const value of ownA)
          assert.ok(!document.text.includes(value), `${name} B: ${value}`);
        assert.ok(!document.hasImage, `${name} B no tiene logo`);
      }
      assert.ok(documentsA.estimate.text.includes('COT-0070'));
      assert.ok(documentsA.order.text.includes('ORD-0500'));
      assert.ok(documentsB.receipt.text.includes('OTB-0001'));
    },
  );

  await t.test(
    'CFG-04 y CFG-05: cambiar la configuración no altera lo ya emitido',
    async () => {
      await ok(
        ownerA.put('/workshop-settings', {
          ...settingsA,
          defaultTerms: 'Condiciones nuevas del taller A.',
          numbering: {
            workOrder: { prefix: 'NUEVA-', next: 900 },
            estimate: { prefix: 'NP-', next: 300 },
          },
        }),
      );
      const kept = await ok(ownerA.get(`/estimates/${estimateA.id}`));
      assert.equal(kept.number, 'COT-0070');
      assert.equal(kept.terms, 'Condiciones del taller A.');
      assert.ok(
        (await pdfOf(ownerA, `/estimates/${estimateA.id}/pdf`)).text.includes(
          'Condiciones del taller A.',
        ),
      );
      assert.equal(
        (await ok(ownerA.get(`/work-orders/${orderA.id}`))).number,
        'ORD-0500',
      );

      const fresh = await ok(
        ownerA.post('/estimates', {
          contact: { name: 'Contacto de prueba', phone: '0000-5720' },
        }),
        201,
      );
      assert.equal(fresh.number, 'NP-0300');
      assert.equal(fresh.terms, 'Condiciones nuevas del taller A.');
      assert.equal((await orderFor(ownerA, '0000-5721')).number, 'NUEVA-0900');

      // El otro taller no se ve afectado.
      const otherFresh = await ok(
        ownerB.post('/estimates', {
          contact: { name: 'Contacto de prueba', phone: '0000-5722' },
        }),
        201,
      );
      assert.equal(otherFresh.number, 'PB-0010');
      assert.equal(otherFresh.terms, 'Condiciones del taller B.');
    },
  );
});
