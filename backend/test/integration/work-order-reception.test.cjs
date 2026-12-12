const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const sharp = require('sharp');
const { PrismaService } = require('../../dist/database/prisma.service');
const {
  R2VehiclePhotoStorage,
} = require('../../dist/modules/files/r2-vehicle-photo-storage.service');
const {
  WORK_ORDER_PHOTO_LIMIT,
} = require('../../dist/modules/work-orders/work-order-photos.service');
const {
  setup,
  Browser,
  registerOwner,
  inviteAndAccept,
} = require('./http-helpers.cjs');
const { pdfText } = require('../pdf-text.cjs');

const filesDir = mkdtempSync(path.join(os.tmpdir(), 'talleres-ts38-files-'));
process.on('exit', () => rmSync(filesDir, { recursive: true, force: true }));
const { startApi } = setup('work_order_reception_http', {
  FILES_DIR: filesDir,
});
const route = '/work-orders';

async function ok(promise, status = 200) {
  const response = await promise;
  assert.equal(response.status, status, response.text);
  return response.body;
}

const makeImage = (format, background = '#456') =>
  sharp({ create: { width: 16, height: 16, channels: 3, background } })
    .toFormat(format)
    .toBuffer();

function upload(browser, url, field, bytes, type = 'image/png') {
  const body = new FormData();
  body.append(field, new Blob([bytes], { type }), 'archivo');
  return browser.raw(url.startsWith('/workshop') ? 'PUT' : 'POST', url, {
    body,
  });
}

test('TS-38 · Datos de recepción, fotos, cancelación y PDF de la OT', async (t) => {
  const api = await startApi();
  t.after(() => api.app.close());
  const prisma = api.app.get(PrismaService);

  // R2 en memoria: la prueba no contacta al proveedor.
  const storage = api.app.get(R2VehiclePhotoStorage);
  const objects = new Map();
  t.mock.method(storage, 'assertConfigured', () => {});
  t.mock.method(storage, 'save', async (key, content) => {
    objects.set(key, content);
  });
  t.mock.method(storage, 'read', async (key) => objects.get(key));
  t.mock.method(storage, 'remove', async (key) => objects.delete(key));

  const { browser: owner, me } = await registerOwner(api, {
    workshopName: 'Taller Recepción A',
    ownerName: 'Dueño A',
    email: 'recepcion-a@example.test',
  });
  const { browser: other } = await registerOwner(api, {
    workshopName: 'Taller Recepción B',
    ownerName: 'Dueño B',
    email: 'recepcion-b@example.test',
  });
  const reception = await inviteAndAccept(api, owner, {
    name: 'Recepción A',
    email: 'recepcion-recepcion@example.test',
    role: 'RECEPTION',
  });
  const mechanic = await inviteAndAccept(api, owner, {
    name: 'Mecánico Uno',
    email: 'recepcion-mecanico1@example.test',
    role: 'MECHANIC',
  });
  const mechanic2 = await inviteAndAccept(api, owner, {
    name: 'Mecánico Dos',
    email: 'recepcion-mecanico2@example.test',
    role: 'MECHANIC',
  });
  const userId = async (browser) => (await ok(browser.get('/auth/me'))).user.id;
  const ids = {
    reception: await userId(reception),
    mechanic2: await userId(mechanic2),
  };

  const customer = await ok(
    owner.post('/customers', { name: 'Sofía Ríos', phone: '0000-0038' }),
    201,
  );
  const vehicle = await ok(
    owner.post('/vehicles', {
      customerId: customer.id,
      plate: 'AB038CD',
      brand: 'Fiat',
      model: 'Cronos',
    }),
    201,
  );
  const foreignCustomer = await ok(
    other.post('/customers', { phone: '0000-0138' }),
    201,
  );
  const foreignVehicle = await ok(
    other.post('/vehicles', { customerId: foreignCustomer.id }),
    201,
  );
  const open = (body = {}) =>
    ok(
      reception.post(route, {
        customerId: customer.id,
        vehicleId: vehicle.id,
        mileage: 68420,
        reportedIssue: 'Ruido al frenar a baja velocidad',
        receivedAt: '2026-12-08T08:30:00-03:00',
        ...body,
      }),
      201,
    );
  const foreignOrder = await ok(
    other.post(route, {
      customerId: foreignCustomer.id,
      vehicleId: foreignVehicle.id,
      mileage: 1000,
      reportedIssue: 'Ajena',
    }),
    201,
  );
  const move = async (browser, order, expectedStatus, status, note) =>
    browser.post(`${route}/${order.id}/status`, {
      expectedStatus,
      expectedStatusVersion: (await ok(owner.get(`${route}/${order.id}`)))
        .statusVersion,
      status,
      ...(note === undefined ? {} : { note }),
    });
  const reception1 = {
    estimatedDeliveryAt: '2026-12-10T18:00:00-03:00',
    fuelLevel: 'HALF',
    damages: '  Raspón previo en puerta derecha  ',
    belongings: 'Sin pertenencias declaradas',
  };

  await t.test(
    'OT-09/11: la entrega estimada y el checklist se guardan y se ven en la ficha',
    async () => {
      const order = await open();
      const url = `${route}/${order.id}/reception`;
      const saved = await ok(reception.put(url, reception1));
      assert.equal(saved.estimatedDeliveryAt, '2026-12-10T21:00:00.000Z');
      assert.equal(saved.fuelLevel, 'HALF');
      assert.equal(saved.damages, 'Raspón previo en puerta derecha');
      assert.equal(saved.belongings, 'Sin pertenencias declaradas');
      assert.deepEqual(saved.receptionUpdatedBy, {
        id: ids.reception,
        name: 'Recepción A',
      });
      assert.ok(saved.receptionUpdatedAt);
      // El problema informado y el historial de estados no cambian.
      assert.equal(saved.reportedIssue, 'Ruido al frenar a baja velocidad');
      assert.equal(
        (await ok(owner.get(`${route}/${order.id}/history`))).length,
        1,
      );
      const read = await ok(mechanic.get(`${route}/${order.id}`));
      assert.equal(read.fuelLevel, 'HALF');
      assert.equal(read.estimatedDeliveryAt, saved.estimatedDeliveryAt);

      const cleared = await ok(
        owner.put(url, {
          estimatedDeliveryAt: null,
          fuelLevel: null,
          damages: '   ',
          belongings: null,
        }),
      );
      assert.equal(cleared.estimatedDeliveryAt, null);
      assert.equal(cleared.fuelLevel, null);
      assert.equal(cleared.damages, null);

      assert.equal((await mechanic.put(url, reception1)).status, 403);
      assert.equal((await other.put(url, reception1)).status, 404);
      assert.equal((await new Browser(api).put(url, reception1)).status, 401);
      for (const [field, body] of [
        [
          'estimatedDeliveryAt',
          { ...reception1, estimatedDeliveryAt: undefined },
        ],
        [
          'estimatedDeliveryAt',
          { ...reception1, estimatedDeliveryAt: '2026-12-10' },
        ],
        [
          'estimatedDeliveryAt',
          { ...reception1, estimatedDeliveryAt: '2026-12-08T08:00:00-03:00' },
        ],
        ['fuelLevel', { ...reception1, fuelLevel: 'MEDIO' }],
        ['fuelLevel', { ...reception1, fuelLevel: undefined }],
        ['damages', { ...reception1, damages: 'x'.repeat(1001) }],
        ['damages', { ...reception1, damages: 'a\u0000b' }],
        ['belongings', { ...reception1, belongings: undefined }],
        ['workshopId', { ...reception1, workshopId: me.workshop.id }],
      ]) {
        const rejected = await owner.put(url, body);
        assert.equal(rejected.status, 400, `${field}: ${rejected.text}`);
        if (field !== 'workshopId')
          assert.ok(rejected.body.fields[field], field);
      }
    },
  );

  await t.test(
    'OT-14: se cancela desde cualquier estado no final, con motivo, y la OT se conserva',
    async () => {
      const order = await open();
      await ok(move(owner, order, 'RECEIVED', 'IN_DIAGNOSIS'));
      await ok(move(owner, order, 'IN_DIAGNOSIS', 'IN_REPAIR'));
      for (const note of [undefined, '', '    ']) {
        const rejected = await move(
          reception,
          order,
          'IN_REPAIR',
          'CANCELLED',
          note,
        );
        assert.equal(rejected.status, 400);
        assert.ok(rejected.body.fields.note);
      }
      assert.equal(
        (await move(mechanic, order, 'IN_REPAIR', 'CANCELLED', 'Motivo'))
          .status,
        403,
      );
      assert.equal(
        (await ok(owner.get(`${route}/${order.id}/history`))).length,
        3,
      );
      const cancelled = await ok(
        move(
          reception,
          order,
          'IN_REPAIR',
          'CANCELLED',
          ' El cliente retiró el vehículo antes de reparar ',
        ),
      );
      assert.equal(cancelled.status, 'CANCELLED');
      assert.ok(cancelled.cancelledAt);
      const history = await ok(owner.get(`${route}/${order.id}/history`));
      assert.deepEqual(
        {
          from: history.at(-1).fromStatus,
          to: history.at(-1).toStatus,
          note: history.at(-1).note,
          user: history.at(-1).user.id,
          at: history.at(-1).createdAt,
        },
        {
          from: 'IN_REPAIR',
          to: 'CANCELLED',
          note: 'El cliente retiró el vehículo antes de reparar',
          user: ids.reception,
          at: cancelled.cancelledAt,
        },
      );
      // La orden sigue en la base y en la consulta de canceladas.
      assert.equal((await ok(owner.get(`${route}/${order.id}`))).id, order.id);
      const board = await ok(owner.get(`${route}?status=CANCELLED`));
      assert.ok(board.items.some((o) => o.id === order.id));

      // También desde Listo para entregar.
      const ready = await open();
      await ok(move(owner, ready, 'RECEIVED', 'IN_DIAGNOSIS'));
      await ok(move(owner, ready, 'IN_DIAGNOSIS', 'IN_REPAIR'));
      await ok(move(owner, ready, 'IN_REPAIR', 'READY_FOR_DELIVERY'));
      await ok(
        move(owner, ready, 'READY_FOR_DELIVERY', 'CANCELLED', 'No retira'),
      );
      assert.equal(
        (await move(owner, ready, 'CANCELLED', 'IN_REPAIR')).status,
        409,
      );
    },
  );

  await t.test(
    'OT-10: las fotos quedan ligadas a la orden y no se cruzan entre talleres',
    async () => {
      const order = await open();
      const photosUrl = `${route}/${order.id}/photos`;
      const png = await makeImage('png');
      const maxSize = 500_000;
      const maxSizePhoto = Buffer.concat([
        png,
        Buffer.alloc(maxSize - png.length),
      ]);
      const uploaded = await upload(
        reception,
        photosUrl,
        'photo',
        maxSizePhoto,
      );
      assert.equal(uploaded.status, 201);
      const photo = await uploaded.json();
      assert.equal(photo.workOrderId, order.id);
      assert.equal(photo.contentType, 'image/png');

      // Aparece en la ficha de la OT y en la galería del vehículo.
      const detail = await ok(owner.get(`${route}/${order.id}`));
      assert.deepEqual(detail.photos, [
        {
          id: photo.id,
          contentType: 'image/png',
          size: maxSize,
          createdAt: photo.createdAt,
        },
      ]);
      const gallery = await ok(owner.get(`/vehicles/${vehicle.id}/photos`));
      assert.ok(
        gallery.some((p) => p.id === photo.id && p.workOrderId === order.id),
      );

      const content = await mechanic.raw('GET', `${photosUrl}/${photo.id}`);
      assert.equal(content.status, 200);
      assert.equal(content.headers.get('content-type'), 'image/png');
      assert.equal(content.headers.get('cache-control'), 'private, no-store');
      assert.deepEqual(Buffer.from(await content.arrayBuffer()), maxSizePhoto);

      // Otro taller no adjunta ni consulta fotos de esta OT; tampoco por el id de la foto.
      const foreignUpload = await upload(other, photosUrl, 'photo', png);
      assert.equal(foreignUpload.status, 404);
      assert.equal((await other.get(`${photosUrl}/${photo.id}`)).status, 404);
      assert.equal(
        (await other.get(`${route}/${foreignOrder.id}/photos/${photo.id}`))
          .status,
        404,
      );
      assert.equal(
        (await other.get(`/vehicles/${vehicle.id}/photos/${photo.id}`)).status,
        404,
      );
      // Una foto del vehículo cargada fuera de esta OT no se lee por la ruta de la OT.
      const vehiclePhoto = await (
        await upload(owner, `/vehicles/${vehicle.id}/photos`, 'photo', png)
      ).json();
      assert.equal(vehiclePhoto.workOrderId, null);
      assert.equal(
        (await owner.get(`${photosUrl}/${vehiclePhoto.id}`)).status,
        404,
      );
      assert.equal(
        (await new Browser(api).get(`${photosUrl}/${photo.id}`)).status,
        401,
      );

      // Validación de archivos.
      const invalid = await upload(
        reception,
        photosUrl,
        'photo',
        Buffer.from('<svg/>'),
      );
      assert.equal(invalid.status, 400);
      assert.ok((await invalid.json()).fields.photo);
      const big = await upload(
        reception,
        photosUrl,
        'photo',
        Buffer.concat([png, Buffer.alloc(maxSize + 1 - png.length)]),
      );
      assert.equal(big.status, 413);
      assert.equal((await big.json()).code, 'FILE_TOO_LARGE');
      for (const format of ['jpeg', 'webp']) {
        assert.equal(
          (await upload(reception, photosUrl, 'photo', await makeImage(format)))
            .status,
          201,
        );
      }

      // Mecánico: carga en órdenes visibles; las de otro mecánico responden 404.
      const theirs = await open();
      await ok(
        owner.put(`${route}/${theirs.id}/mechanic`, {
          mechanicId: ids.mechanic2,
        }),
      );
      assert.equal(
        (await upload(mechanic, `${route}/${theirs.id}/photos`, 'photo', png))
          .status,
        404,
      );
      assert.equal(
        (await upload(mechanic2, `${route}/${theirs.id}/photos`, 'photo', png))
          .status,
        201,
      );
      const theirsPhoto = (await ok(owner.get(`${route}/${theirs.id}`)))
        .photos[0];
      assert.equal(
        (await mechanic.get(`${route}/${theirs.id}/photos/${theirsPhoto.id}`))
          .status,
        404,
      );
      const vehicleGallery = `/vehicles/${vehicle.id}/photos`;
      const mechanicGallery = await ok(mechanic.get(vehicleGallery));
      assert.ok(mechanicGallery.some((p) => p.id === vehiclePhoto.id));
      assert.ok(!mechanicGallery.some((p) => p.id === theirsPhoto.id));
      assert.equal(
        (await mechanic.get(`${vehicleGallery}/${theirsPhoto.id}`)).status,
        404,
      );
      const assignedGallery = await ok(mechanic2.get(vehicleGallery));
      assert.ok(assignedGallery.some((p) => p.id === theirsPhoto.id));
      assert.equal(
        (await mechanic2.raw('GET', `${vehicleGallery}/${theirsPhoto.id}`))
          .status,
        200,
      );

      // Tope por orden, también con cargas simultáneas.
      const full = await open();
      const fullUrl = `${route}/${full.id}/photos`;
      const responses = await Promise.all(
        Array.from({ length: WORK_ORDER_PHOTO_LIMIT + 3 }, () =>
          upload(owner, fullUrl, 'photo', png),
        ),
      );
      const statuses = responses.map((r) => r.status);
      assert.equal(
        statuses.filter((s) => s === 201).length,
        WORK_ORDER_PHOTO_LIMIT,
      );
      assert.equal(statuses.filter((s) => s === 409).length, 3);
      assert.equal(
        (await ok(owner.get(`${route}/${full.id}`))).photos.length,
        WORK_ORDER_PHOTO_LIMIT,
      );

      // Una orden cerrada no admite fotos nuevas.
      await ok(move(owner, order, 'RECEIVED', 'CANCELLED', 'Duplicada'));
      const closed = await upload(owner, photosUrl, 'photo', png);
      assert.equal(closed.status, 409);
      assert.equal((await closed.json()).code, 'WORK_ORDER_CLOSED');
      assert.equal(
        await prisma.vehiclePhoto.count({
          where: { workshopId: me.workshop.id, workOrderId: order.id },
        }),
        3,
      );
    },
  );

  await t.test(
    'OT-10: una carga en curso se descarta si se cancela la orden',
    async () => {
      const order = await open();
      const png = await makeImage('png');
      const { promise: started, resolve: startedSaving } =
        Promise.withResolvers();
      const { promise: resume, resolve: resumeSaving } =
        Promise.withResolvers();
      storage.save.mock.mockImplementationOnce(async (key, content) => {
        startedSaving(key);
        await resume;
        objects.set(key, content);
      });
      const pending = upload(
        owner,
        `${route}/${order.id}/photos`,
        'photo',
        png,
      );
      try {
        const key = await Promise.race([
          started,
          pending.then((response) =>
            assert.fail(
              `La carga terminó con ${response.status} antes del cierre`,
            ),
          ),
        ]);
        await ok(move(owner, order, 'RECEIVED', 'CANCELLED', 'Duplicada'));
        resumeSaving();
        const result = await pending;
        assert.equal(result.status, 409);
        assert.equal((await result.json()).code, 'WORK_ORDER_CLOSED');
        assert.deepEqual(
          (await ok(owner.get(`${route}/${order.id}`))).photos,
          [],
        );
        const discarded = await prisma.vehiclePhoto.findUniqueOrThrow({
          where: { objectKey: key },
        });
        assert.equal(discarded.status, 'DELETING');
        assert.ok(discarded.cleanupAfter);
      } finally {
        resumeSaving();
        await pending;
      }
    },
  );

  await t.test(
    'OT-10: un error de almacenamiento libera el último cupo para reintentar',
    async () => {
      const order = await open();
      const png = await makeImage('png');
      const url = `${route}/${order.id}/photos`;
      const responses = await Promise.all(
        Array.from({ length: WORK_ORDER_PHOTO_LIMIT - 1 }, () =>
          upload(owner, url, 'photo', png),
        ),
      );
      assert.ok(responses.every((response) => response.status === 201));
      storage.save.mock.mockImplementationOnce(async (key, content) => {
        objects.set(key, content);
        throw new Error('Se perdió la respuesta de R2');
      });
      const failed = await upload(owner, url, 'photo', png);
      assert.equal(failed.status, 503);
      assert.equal((await failed.json()).code, 'PHOTO_STORAGE_UNAVAILABLE');
      assert.equal((await upload(owner, url, 'photo', png)).status, 201);
      const detail = await ok(owner.get(`${route}/${order.id}`));
      assert.equal(detail.photos.length, WORK_ORDER_PHOTO_LIMIT);
      const discarded = await prisma.vehiclePhoto.findFirstOrThrow({
        where: { workOrderId: order.id, status: 'DELETING' },
      });
      assert.ok(discarded.cleanupAfter);
      assert.ok(objects.has(discarded.objectKey));
    },
  );

  await t.test(
    'OT-15: el PDF se genera para usuarios autorizados y no para otro taller',
    async () => {
      const order = await open({ reportedIssue: 'Ruido al frenar 🚗' });
      await ok(reception.put(`${route}/${order.id}/reception`, reception1));
      await ok(
        owner.put(`${route}/${order.id}/diagnosis`, {
          diagnosis: 'Pastillas gastadas',
        }),
      );
      await ok(
        owner.post(`${route}/${order.id}/items`, {
          operationId: randomUUID(),
          type: 'PART',
          code: 'FR-021',
          description: 'Pastillas de freno',
          quantity: 1,
        }),
        201,
      );
      // Con logo WebP: el PDF lo convierte a PNG.
      assert.equal(
        (
          await upload(
            owner,
            '/workshop-settings/logo',
            'logo',
            await makeImage('webp', '#123'),
            'image/webp',
          )
        ).status,
        200,
      );

      const pdfUrl = `${route}/${order.id}/pdf`;
      const response = await mechanic.raw('GET', pdfUrl);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'application/pdf');
      assert.equal(
        response.headers.get('content-disposition'),
        `inline; filename="${order.number}.pdf"`,
      );
      assert.equal(response.headers.get('cache-control'), 'private, no-store');
      const pdf = Buffer.from(await response.arrayBuffer());
      assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
      assert.match(pdf.toString('latin1'), /\/Subtype \/Image/);
      const text = pdfText(pdf);
      for (const expected of [
        'Taller Recepción A',
        `Orden de trabajo ${order.number}`,
        'Sofía Ríos',
        'AB038CD',
        '68.420 km',
        'Ruido al frenar ?',
        '½ tanque',
        'Raspón previo en puerta derecha',
        '10/12/2026, 18:00',
        'Pastillas gastadas',
        'Repuesto [FR-021]: Pastillas de freno',
      ]) {
        assert.ok(text.includes(expected), `falta «${expected}» en el PDF`);
      }

      const foreign = await other.get(pdfUrl);
      const missing = await other.get(`${route}/${randomUUID()}/pdf`);
      assert.equal(foreign.status, 404);
      assert.deepEqual(foreign.body, missing.body);
      assert.equal((await new Browser(api).get(pdfUrl)).status, 401);
      assert.equal(
        (await other.raw('GET', `${route}/${foreignOrder.id}/pdf`)).status,
        200,
      );

      // Un mecánico no obtiene el PDF de una orden asignada a otro mecánico.
      await ok(
        owner.put(`${route}/${order.id}/mechanic`, {
          mechanicId: ids.mechanic2,
        }),
      );
      assert.equal((await mechanic.get(pdfUrl)).status, 404);
      assert.equal((await mechanic2.raw('GET', pdfUrl)).status, 200);
    },
  );
});
