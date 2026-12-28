const assert = require('node:assert/strict');
const { test } = require('node:test');
const sharp = require('sharp');
const { PrismaService } = require('../../dist/database/prisma.service');
const {
  R2VehiclePhotoStorage,
} = require('../../dist/modules/files/r2-vehicle-photo-storage.service');
const {
  InvoiceReaderService,
  ReaderUnavailableError,
} = require('../../dist/modules/purchases/invoice-reader.service');
const {
  PurchaseReadingsService,
} = require('../../dist/modules/purchases/purchase-readings.service');
const {
  setup,
  Browser,
  registerOwner,
  inviteAndAccept,
} = require('./http-helpers.cjs');

const { startApi } = setup('purchase_readings_http', {
  CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32),
  CLOUDFLARE_AI_TOKEN: 'token-ficticio',
});

async function expect(promise, status = 200) {
  const response = await promise;
  assert.equal(response.status, status, response.text);
  return response.body;
}

const line = (code, more = {}) => ({
  code,
  description: `PRODUCTO ${code}`,
  quantity: '2',
  unitCost: '100.00',
  discountPercent: '0',
  subtotal: '200.00',
  ...more,
});
let sequence = 0;
const invoice = (lines, more = {}) => ({
  type: 'B',
  supplier: 'Distribuidora Ficticia',
  cuit: '30-71234567-1',
  number: `1-${++sequence}`,
  date: '2026-12-18',
  lines,
  vat: null,
  perceptions: null,
  total: null,
  ...more,
});

test('TS-76 · Productos desde la foto de la factura con PostgreSQL real', async (t) => {
  // La prueba nunca contacta al proveedor: cada lectura responde lo que se indica acá.
  let answer;
  const api = await startApi({
    override: (app) => {
      app.get(InvoiceReaderService).read = async () => {
        const result = await answer();
        return {
          content: typeof result === 'string' ? result : JSON.stringify(result),
          neurons: 150,
        };
      };
    },
  });
  t.after(() => api.app.close());
  // R2 en memoria: la prueba no contacta al proveedor.
  const storage = api.app.get(R2VehiclePhotoStorage);
  const objects = new Map();
  Object.defineProperty(storage, 'isConfigured', {
    value: true,
    configurable: true,
  });
  t.mock.method(storage, 'save', async (key, content, contentType) => {
    assert.equal(contentType, 'image/jpeg');
    objects.set(key, content);
  });
  t.mock.method(storage, 'readUpTo', async (key) => objects.get(key) ?? null);
  t.mock.method(storage, 'remove', async (key) => objects.delete(key));
  const prisma = api.app.get(PrismaService);
  const service = api.app.get(PurchaseReadingsService);
  const { browser: owner } = await registerOwner(api, {
    workshopName: 'Taller Lecturas A',
    ownerName: 'Dueña A',
    email: 'lecturas-a@example.test',
  });
  const { browser: other } = await registerOwner(api, {
    workshopName: 'Taller Lecturas B',
    ownerName: 'Dueño B',
    email: 'lecturas-b@example.test',
  });
  const mechanic = await inviteAndAccept(api, owner, {
    role: 'MECHANIC',
    name: 'Mecánico A',
    email: 'lecturas-mecanico@example.test',
  });
  let shade = 0;
  // Cada foto es distinta: la API no lee dos veces la misma.
  const newPhoto = () => {
    shade += 1;
    return sharp({
      create: {
        width: 60,
        height: 80,
        channels: 3,
        background: { r: shade * 3, g: 255 - shade * 3, b: 128 },
      },
    })
      .png()
      .toBuffer();
  };

  const base = '/purchases/readings';
  async function upload(browser, content) {
    const body = new FormData();
    const photo = content ?? (await newPhoto());
    body.append('photo', new Blob([photo]), 'factura.jpg');
    const response = await browser.raw('POST', base, { body });
    const text = await response.text();
    return { status: response.status, text, body: JSON.parse(text) };
  }
  async function finished(browser, { id }) {
    for (let i = 0; i < 200; i += 1) {
      const reading = await expect(browser.get(`${base}/${id}`));
      if (reading.status !== 'PROCESSING') return reading;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('La lectura no terminó.');
  }
  async function readInvoice(browser, content) {
    answer = async () => content;
    const reading = await finished(browser, await expect(upload(browser), 202));
    assert.equal(reading.status, 'READY');
    return expect(browser.get(`/purchases/${reading.purchaseId}`));
  }
  const resetQuota = () =>
    prisma.purchaseReading.updateMany({
      data: { startedAt: new Date(Date.now() - 2 * 86_400_000) },
    });
  const stored = (id) =>
    prisma.purchaseReading.findUniqueOrThrow({ where: { id } });

  await t.test('permisos, aislamiento y foto privada', async () => {
    await expect(upload(new Browser(api)), 401);
    await expect(upload(mechanic), 403);
    const purchase = await readInvoice(owner, invoice([line('AIS-1')]));
    const { id, hasPhoto } = purchase.reading;
    assert.equal(hasPhoto, true);
    for (const route of [`${base}/${id}`, `${base}/${id}/photo`])
      await expect(other.get(route), 404);
    await expect(other.delete(`${base}/${id}`), 404);
    await expect(other.post(`${base}/${id}/retry`), 404);
    await expect(other.get(`/purchases/${purchase.id}`), 404);
    await expect(mechanic.get(`${base}/${id}/photo`), 403);
    const photo = await owner.raw('GET', `${base}/${id}/photo`);
    assert.equal(photo.headers.get('content-type'), 'image/jpeg');
    assert.equal(photo.headers.get('cache-control'), 'private, no-store');
    assert.equal(
      (await sharp(Buffer.from(await photo.arrayBuffer())).metadata()).width,
      60,
    );
    // En la base queda solo la clave; el contenido está en el bucket, en la carpeta del taller.
    const { objectKey, workshopId } = await stored(id);
    assert.equal(objectKey, `workshops/${workshopId}/purchases/${id}.jpg`);
    assert.ok(objects.has(objectKey));
  });

  await t.test('si el bucket falla, avisa y se puede seguir', async () => {
    answer = async () => invoice([line('BUC-1')]);
    storage.save.mock.mockImplementationOnce(async () => {
      throw new Error('R2 no responde');
    });
    const rejected = await expect(upload(owner), 503);
    assert.equal(rejected.code, 'READING_UNAVAILABLE');
    const [failed] = await expect(owner.get(base));
    assert.equal(failed.failure, 'UNAVAILABLE');
    const original = await stored(failed.id);
    assert.equal(original.photoExpiresAt - original.createdAt, 30 * 86_400_000);
    assert.equal((await stored(failed.id)).neurons, 0);
    await expect(owner.get(`${base}/${failed.id}/photo`), 404);
    await expect(owner.delete(`${base}/${failed.id}`), 204);

    const purchase = await readInvoice(owner, invoice([line('BUC-2')]));
    const photo = `${base}/${purchase.reading.id}/photo`;
    storage.readUpTo.mock.mockImplementationOnce(async () => {
      throw new Error('R2 no responde');
    });
    await expect(owner.get(photo), 503);
    await expect(owner.get(photo));
  });

  await t.test('rechaza archivos que no son fotos', async () => {
    const before = await prisma.purchaseReading.count();
    await expect(upload(owner, Buffer.from('%PDF-1.7 falso')), 400);
    await expect(upload(owner, Buffer.alloc(3_000_000)), 413);
    assert.equal(await prisma.purchaseReading.count(), before);
  });

  await t.test(
    'deja una carga para revisar y aprende los códigos del proveedor',
    async () => {
      const product = await expect(
        owner.post('/products', {
          code: 'LAM-H7',
          name: 'Lámpara H7',
          cost: '10',
          salePrice: '20',
          minimumStock: '0',
        }),
        201,
      );
      const first = await readInvoice(
        owner,
        invoice([
          line('LH7-10', { subtotal: '200.00' }),
          line(null, { description: 'FLETE' }),
        ]),
      );
      assert.equal(first.status, 'DRAFT');
      assert.deepEqual(
        first.lines.map(({ resolution }) => resolution),
        ['PENDING', 'IGNORED'],
      );
      assert.equal(first.lines[0].printedSubtotal, '200.00');
      const stock = async () =>
        (await expect(owner.get(`/products/${product.id}`))).currentStock;
      assert.equal(await stock(), '0', 'leer no suma stock');
      const { id, version, lines, ...header } = first;
      const updated = await expect(
        owner.put(`/purchases/${id}`, {
          supplierName: header.supplierName,
          supplierTaxId: header.supplierTaxId,
          documentType: header.documentType,
          documentNumber: header.documentNumber,
          version,
          lines: lines.map((item, index) => ({
            code: item.code,
            description: item.description,
            quantity: item.quantity,
            unitCost: item.unitCost,
            printedSubtotal: item.printedSubtotal,
            resolution: index ? 'IGNORED' : 'EXISTING',
            productId: index ? null : product.id,
            unitsPerPackage: index ? '1' : '10',
          })),
        }),
      );
      assert.equal(updated.lines[0].printedSubtotal, '200.00');
      await expect(
        owner.post(`/purchases/${id}/confirm`, { version: updated.version }),
      );
      assert.equal(await stock(), '20');

      const second = await readInvoice(
        owner,
        invoice([
          line('LH7-10'),
          line('LH7-10', { quantity: '3' }),
          line('LH7-10', { quantity: null, subtotal: null }),
        ]),
      );
      const [ready, wrong, blank] = second.lines;
      assert.equal(ready.resolution, 'EXISTING');
      assert.equal(ready.product.id, product.id);
      assert.equal(ready.unitsPerPackage, '10');
      // Si no cierra o falta la cantidad, lo decide la persona.
      assert.equal(wrong.resolution, 'PENDING');
      assert.equal(blank.resolution, 'PENDING');
      assert.equal(blank.quantity, '0');
      await expect(
        owner.post(`/purchases/${second.id}/confirm`, {
          version: second.version,
        }),
        400,
      );

      const repeated = await readInvoice(
        owner,
        invoice([line('LH7-10')], { number: first.documentNumber }),
      );
      assert.equal(repeated.duplicateOf, id);
      assert.equal(second.duplicateOf, null);
    },
  );

  await t.test(
    'en factura A deduce el IVA solo si el total cierra',
    async () => {
      const exact = await readInvoice(
        owner,
        invoice([line('IVA-1')], { type: 'A', total: '242.00' }),
      );
      assert.equal(exact.vat, '42.00');
      assert.equal(exact.totals.matches, true);
      const wrong = await readInvoice(
        owner,
        invoice([line('IVA-2')], { type: 'A', total: '900.00' }),
      );
      assert.equal(wrong.vat, null);
      assert.equal(wrong.totals.matches, false);
    },
  );

  await t.test('no lee dos veces la misma foto', async () => {
    await resetQuota();
    answer = async () => invoice([line('REP-1')], { number: null });
    const photo = await newPhoto();
    // Dos toques a la vez: una sola lectura.
    const both = await Promise.all([
      upload(owner, photo),
      upload(owner, photo),
    ]);
    assert.deepEqual(both.map(({ status }) => status).sort(), [202, 409]);
    const started = both.find(({ status }) => status === 202).body;
    const { purchaseId } = await finished(owner, started);
    const repeated = await expect(upload(owner, photo), 409);
    assert.equal(repeated.code, 'PHOTO_REPEATED');
    assert.equal(repeated.purchaseId, purchaseId);
    assert.equal(repeated.readingId, started.id);
    // Otro taller no se entera, y al borrar la carga se puede volver a leer.
    const foreign = await expect(upload(other, photo), 202);
    await finished(other, foreign);
    await expect(owner.delete(`/purchases/${purchaseId}`), 204);
    const again = await expect(upload(owner, photo), 202);
    assert.equal((await finished(owner, again)).status, 'READY');
  });

  await t.test('si falla se puede reintentar con la misma foto', async () => {
    answer = async () => {
      throw new ReaderUnavailableError();
    };
    const failed = await finished(owner, await expect(upload(owner), 202));
    assert.equal(failed.failure, 'UNAVAILABLE');
    const original = await stored(failed.id);
    assert.equal(original.photoExpiresAt - original.createdAt, 30 * 86_400_000);
    assert.deepEqual(
      (await expect(owner.get(base))).map(({ id }) => id),
      [failed.id],
    );
    assert.deepEqual(await expect(other.get(base)), []);
    let reads = 0;
    answer = async () => {
      reads += 1;
      return invoice([line('REI-1')]);
    };
    const retried = await Promise.all([
      owner.post(`${base}/${failed.id}/retry`),
      owner.post(`${base}/${failed.id}/retry`),
    ]);
    for (const response of retried) assert.equal(response.status, 202);
    assert.equal((await finished(owner, failed)).status, 'READY');
    assert.equal(reads, 1);
    const saved = await stored(failed.id);
    assert.deepEqual(saved.photoExpiresAt, original.photoExpiresAt);
    assert.equal(saved.attempts, 2);
    assert.equal(saved.neurons, 450 + 150);
    assert.deepEqual(await expect(owner.get(base)), []);

    answer = async () => 'No es una factura';
    const unreadable = await finished(owner, await expect(upload(owner), 202));
    assert.equal(unreadable.failure, 'UNREADABLE');
    await expect(owner.delete(`${base}/${unreadable.id}`), 204);
  });

  await t.test(
    'una lectura descartada no crea una carga y borra su foto',
    async () => {
      await resetQuota();
      let release;
      answer = () =>
        new Promise((resolve) => {
          release = () => resolve(invoice([line('DES-1')]));
        });
      const reading = await expect(upload(owner), 202);
      const { objectKey } = await stored(reading.id);
      assert.ok(objects.has(objectKey));
      for (let i = 0; !release && i < 100; i += 1)
        await new Promise((resolve) => setTimeout(resolve, 10));
      const before = await prisma.purchase.count();
      await expect(owner.delete(`${base}/${reading.id}`), 204);
      release();
      let saved;
      for (let i = 0; i < 100; i += 1) {
        saved = await stored(reading.id);
        if (saved.neurons === 150 && !saved.objectKey) break;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      assert.equal(saved.status, 'DISCARDED');
      assert.equal(saved.neurons, 150, 'cuenta lo que gastó');
      assert.equal(saved.objectKey, null);
      assert.equal(objects.has(objectKey), false);
      assert.equal(await prisma.purchase.count(), before);
    },
  );

  await t.test(
    'la limpieza solo borra fotos vencidas y conserva la compra',
    async () => {
      const purchase = await readInvoice(owner, invoice([line('VENC-1')]));
      const { id } = purchase.reading;
      const { objectKey, createdAt, photoExpiresAt } = await stored(id);
      assert.equal(photoExpiresAt - createdAt, 30 * 86_400_000);
      await service.removeExpiredPhotos();
      assert.equal(objects.has(objectKey), true);
      await prisma.purchaseReading.update({
        where: { id },
        data: { photoExpiresAt: new Date(Date.now() - 1) },
      });
      await service.removeExpiredPhotos();
      assert.equal(objects.has(objectKey), false);
      assert.equal((await stored(id)).objectKey, null);
      const saved = await expect(owner.get('/purchases/' + purchase.id));
      assert.equal(saved.reading.hasPhoto, false);
    },
  );

  await t.test('borrar la carga borra la foto y conserva el cupo', async () => {
    const purchase = await readInvoice(owner, invoice([line('BOR-1')]));
    const { objectKey } = await stored(purchase.reading.id);
    await expect(owner.delete(`/purchases/${purchase.id}`), 204);
    await service.removeExpiredPhotos();
    const saved = await stored(purchase.reading.id);
    assert.equal(saved.status, 'DISCARDED');
    assert.equal(saved.purchaseId, null);
    assert.equal(saved.attempts, 1);
    assert.equal(objects.has(objectKey), false);
  });

  await t.test('una lectura cortada se informa como fallida', async () => {
    answer = async () => {
      throw new ReaderUnavailableError();
    };
    const reading = await finished(owner, await expect(upload(owner), 202));
    await prisma.purchaseReading.update({
      where: { id: reading.id },
      data: {
        status: 'PROCESSING',
        failure: null,
        startedAt: new Date(Date.now() - 10 * 60_000),
      },
    });
    const stale = await expect(owner.get(`${base}/${reading.id}`));
    assert.equal(stale.status, 'FAILED');
    assert.equal(stale.failure, 'UNAVAILABLE');
  });

  await t.test(
    'respeta el cupo del taller y el de toda la cuenta',
    async () => {
      await resetQuota();
      answer = async () => 'nada';
      // Diez a la vez y una más: el bloqueo impide pasarse aunque lleguen juntas.
      const results = await Promise.all(
        Array.from({ length: 11 }, () => upload(owner)),
      );
      assert.equal(results.filter(({ status }) => status === 202).length, 10);
      const rejected = results.find(({ status }) => status === 429);
      assert.equal(rejected.body.code, 'READING_LIMIT');
      assert.equal(
        rejected.body.message,
        'Tu taller ya usó las 10 lecturas del día. El cupo se renueva todos los días a las 21:00.',
      );
      await expect(upload(other), 202);

      await resetQuota();
      const { id } = await prisma.purchaseReading.findFirstOrThrow();
      await prisma.purchaseReading.update({
        where: { id },
        data: { startedAt: new Date(), neurons: 8_600 },
      });
      const full = await upload(other);
      assert.equal(full.status, 429);
      assert.match(full.body.message, /se renueva todos los días a las 21:00/);
    },
  );

  await t.test('sin configurar, avisa que no está disponible', async () => {
    const before = await prisma.purchaseReading.count();
    Object.defineProperty(storage, 'isConfigured', { value: false });
    const withoutBucket = await expect(upload(owner), 503);
    assert.equal(withoutBucket.code, 'READING_UNAVAILABLE');
    assert.equal(await prisma.purchaseReading.count(), before);
    Object.defineProperty(storage, 'isConfigured', { value: true });
    Object.defineProperty(api.app.get(InvoiceReaderService), 'isConfigured', {
      value: false,
    });
    const response = await upload(owner);
    assert.equal(response.status, 503);
    assert.equal(response.body.code, 'READING_UNAVAILABLE');
  });
});
