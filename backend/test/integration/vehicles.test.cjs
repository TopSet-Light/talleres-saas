const { test } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { PrismaService } = require('../../dist/database/prisma.service');
const {
  R2VehiclePhotoStorage,
} = require('../../dist/modules/files/r2-vehicle-photo-storage.service');
const {
  VehiclesService,
} = require('../../dist/modules/vehicles/vehicles.service');
const {
  VehiclePhotosService,
} = require('../../dist/modules/vehicles/vehicle-photos.service');
const {
  setup,
  Browser,
  registerOwner,
  inviteAndAccept,
} = require('./http-helpers.cjs');

const { startApi } = setup('vehicles_http');

const makePhoto = (format) =>
  sharp({ create: { width: 16, height: 16, channels: 3, background: '#456' } })
    .toFormat(format)
    .toBuffer();

function uploadPhoto(browser, route, bytes) {
  const body = new FormData();
  body.append('photo', new Blob([bytes], { type: 'image/png' }), 'photo.png');
  return browser.raw('POST', route, { body });
}

test('TS-30 · API de vehículos y transacciones con dos talleres', async (t) => {
  const api = await startApi();
  t.after(() => api.app.close());
  const prisma = api.app.get(PrismaService);
  const vehicles = api.app.get(VehiclesService);
  const { browser: a, me: meA } = await registerOwner(api, {
    workshopName: 'Taller ficticio A',
    ownerName: 'Persona de prueba A',
    email: 'vehiculos-a@example.test',
  });
  const { browser: b, me: meB } = await registerOwner(api, {
    workshopName: 'Taller ficticio B',
    ownerName: 'Persona de prueba B',
    email: 'vehiculos-b@example.test',
  });
  const reception = await inviteAndAccept(api, a, {
    name: 'Recepción de prueba',
    email: 'vehiculos-recepcion@example.test',
    role: 'RECEPTION',
  });
  const mechanic = await inviteAndAccept(api, a, {
    name: 'Mecánico de prueba',
    email: 'vehiculos-mecanico@example.test',
    role: 'MECHANIC',
  });
  const customerA = await a.post('/customers', { phone: '0000-0031' });
  const customerB = await b.post('/customers', { phone: '0000-0032' });
  assert.equal(customerA.status, 201);
  assert.equal(customerB.status, 201);
  const customerId = customerA.body.id;
  const foreignCustomerId = customerB.body.id;
  const workshopId = meA.workshop.id;

  const initial = await reception.post('/vehicles', { customerId });
  assert.equal(initial.status, 201);
  const vehicleId = initial.body.id;
  const route = `/vehicles/${vehicleId}`;

  await t.test(
    'rejects new associations with archived owners and preserves existing vehicles',
    async () => {
      const customer = await a.post('/customers', { phone: '0000-0398' });
      assert.equal(customer.status, 201);
      const archivedId = customer.body.id;
      const existing = await reception.post('/vehicles', {
        customerId: archivedId,
      });
      assert.equal(existing.status, 201);
      assert.equal(
        (await a.patch(`/customers/${archivedId}/archive`)).status,
        200,
      );
      for (const rejected of [
        await reception.post('/vehicles', { customerId: archivedId }),
        await reception.put(`${route}/ownership`, { customerId: archivedId }),
      ]) {
        assert.equal(rejected.status, 400);
        assert.match(rejected.body.fields.customerId, /cliente activo/);
      }
      assert.equal((await a.get(route)).body.customerId, customerId);
      assert.equal(
        (await a.get(`/vehicles/${existing.body.id}`)).body.customerId,
        archivedId,
      );
      assert.deepEqual(
        (await a.get(`/customers/${archivedId}/vehicles`)).body.map(
          ({ id }) => id,
        ),
        [existing.body.id],
      );
    },
  );

  await t.test(
    'VEH-01 y VEH-02 · ficha incompleta, edición parcial y titularidad inicial',
    async () => {
      assert.deepEqual(initial.body, {
        id: vehicleId,
        customerId,
        plate: null,
        brand: null,
        model: null,
        year: null,
        vin: null,
        mileage: null,
        active: true,
      });
      const changes = {
        brand: ' Marca de prueba ',
        model: ' Modelo de prueba ',
        year: 2022,
        vin: ' chasis-3051 ',
        mileage: 0,
      };
      const edited = await reception.patch(route, changes);
      assert.equal(edited.status, 200);
      assert.deepEqual(edited.body, {
        ...initial.body,
        ...changes,
        brand: 'Marca de prueba',
        model: 'Modelo de prueba',
        vin: 'CHASIS-3051',
      });
      assert.deepEqual((await mechanic.get(route)).body, edited.body);
      assert.deepEqual(
        (await a.get(`/customers/${customerId}/vehicles`)).body,
        [edited.body],
      );
      const ownership = await prisma.vehicleOwnership.findMany({
        where: { workshopId, vehicleId },
        select: { customerId: true, endedAt: true },
      });
      assert.deepEqual(ownership, [{ customerId, endedAt: null }]);

      const invalid = await a.patch(route, {
        plate: 'ABC.123',
        brand: 'Cambio descartado',
        model: 'dato\u0000inválido',
        year: 1885,
        vin: 123,
        mileage: 2_147_483_648,
      });
      assert.equal(invalid.status, 400);
      assert.equal(invalid.body.code, 'VALIDATION_ERROR');
      assert.deepEqual(Object.keys(invalid.body.fields).sort(), [
        'mileage',
        'model',
        'plate',
        'vin',
        'year',
      ]);
      assert.equal((await a.patch(route, {})).status, 400);
      assert.deepEqual((await a.get(route)).body, edited.body);
    },
  );

  await t.test(
    'VEH-03 · búsqueda aislada y unicidad de patente ante altas simultáneas',
    async () => {
      const archived = await prisma.vehicle.create({
        data: { workshopId, customerId, plate: 'AB123CD', active: false },
      });
      const concurrent = await Promise.all([
        a.post('/vehicles', { customerId, plate: ' ab - 123 cd ' }),
        reception.post('/vehicles', { customerId, plate: 'AB123CD' }),
      ]);
      assert.deepEqual(
        concurrent.map(({ status }) => status).sort(),
        [201, 409],
      );
      const created = concurrent.find(({ status }) => status === 201).body;
      assert.equal(created.plate, 'AB123CD');
      const conflict = concurrent.find(({ status }) => status === 409).body;
      assert.equal(conflict.code, 'VEHICLE_PLATE_IN_USE');
      assert.ok(conflict.fields.plate);
      const duplicatePatch = await a.patch(route, { plate: 'aB 123-cd' });
      assert.equal(duplicatePatch.status, 409);
      assert.equal(duplicatePatch.body.code, conflict.code);

      const foreign = await b.post('/vehicles', {
        customerId: foreignCustomerId,
        plate: 'AB123CD',
        vin: 'CHASIS-3051',
      });
      assert.equal(foreign.status, 201);
      const search = (browser, query) =>
        browser.get(`/vehicles?q=${encodeURIComponent(query)}`);
      assert.deepEqual(
        (await search(mechanic, 'ab - 123')).body.map(({ id }) => id),
        [created.id, archived.id],
      );
      assert.deepEqual(
        (await search(a, 'chasis-305')).body.map(({ id }) => id),
        [vehicleId],
      );
      assert.deepEqual(
        (await search(b, 'AB123CD')).body.map(({ id }) => id),
        [foreign.body.id],
      );
      assert.deepEqual(
        (await search(b, 'ChAsIs-3051')).body.map(({ id }) => id),
        [foreign.body.id],
      );
      for (const q of ['marca', 'modelo', 'MARCA MODELO']) {
        const url = '/vehicles?' + new URLSearchParams({ q, byModel: 'true' });
        assert.deepEqual(
          (await a.get(url)).body.map(({ id }) => id),
          [vehicleId],
        );
        assert.deepEqual((await b.get(url)).body, []);
      }
      assert.deepEqual((await search(a, '%')).body, []);

      // El listado encuentra por titular, sin tildes ni mayúsculas y sin cruzar talleres.
      const { name: ownerName } = await prisma.customer.update({
        where: { id: customerId },
        data: { name: 'Ñandú Gómez del Sur' },
      });
      await prisma.customer.update({
        where: { id: foreignCustomerId },
        data: { name: ownerName },
      });
      const byOwner = (browser, q, extra = {}) =>
        browser.get(
          '/vehicles?' +
            new URLSearchParams({ page: '1', q, byOwner: 'true', ...extra }),
        );
      const owned = await prisma.vehicle.findMany({ where: { customerId } });
      const found = (await byOwner(a, 'nandu gomez')).body;
      assert.equal(found.total, owned.length);
      assert.deepEqual(
        found.items.map(({ id }) => id).sort(),
        owned.map(({ id }) => id).sort(),
      );
      assert.equal(
        (await byOwner(a, 'nandu gomez', { status: 'active' })).body.total,
        owned.filter(({ active }) => active).length,
      );
      assert.deepEqual(
        (await byOwner(b, 'nandu gomez')).body.items.map(({ id }) => id),
        [foreign.body.id],
      );
      assert.equal((await byOwner(a, '%')).body.total, 0);
      assert.equal((await a.get('/vehicles?page=1&q=nandu')).body.total, 0);

      const legacy = await prisma.vehicle.create({
        data: { workshopId, customerId, vin: ' Chasis_50%X ' },
      });
      assert.deepEqual(
        (await search(a, 'chasis_50%x')).body.map(({ id }) => id),
        [legacy.id],
      );
      assert.equal((await a.get(route)).body.plate, null);
      assert.deepEqual(
        (await b.get('/vehicles')).body.map(({ id }) => id),
        [foreign.body.id],
      );
    },
  );

  await t.test(
    'permisos de escritura y acceso cruzado a fichas, historial y clientes',
    async () => {
      const anonymous = new Browser(api);
      for (const response of [
        await anonymous.get('/vehicles'),
        await anonymous.get(route),
        await anonymous.get(`${route}/history`),
        await anonymous.post('/vehicles', { customerId }),
        await anonymous.patch(route, { mileage: 25 }),
      ]) {
        assert.equal(response.status, 401);
      }
      assert.equal(
        (await mechanic.post('/vehicles', { customerId })).status,
        403,
      );
      assert.equal((await mechanic.patch(route, { mileage: 25 })).status, 403);
      assert.equal(
        (
          await reception.patch(
            route,
            { mileage: 25 },
            { origin: 'https://otro.example.test' },
          )
        ).body.code,
        'ORIGIN_NOT_ALLOWED',
      );
      for (const response of [
        await b.get(route),
        await b.get(`${route}/history`),
        await b.patch(route, { mileage: 25 }),
      ]) {
        assert.equal(response.status, 404);
        assert.equal(response.body.code, 'VEHICLE_NOT_FOUND');
      }
      const foreignCustomer = await a.post('/vehicles', {
        customerId: foreignCustomerId,
      });
      assert.equal(foreignCustomer.status, 400);
      assert.ok(foreignCustomer.body.fields.customerId);
      assert.equal(
        (await a.patch(route, { customerId: foreignCustomerId })).status,
        400,
      );
      const wrongWorkshop = await a.post('/vehicles', {
        customerId,
        workshopId: meB.workshop.id,
      });
      assert.equal(wrongWorkshop.status, 400);
      assert.ok(wrongWorkshop.body.fields.workshopId);
      assert.equal((await a.get(route)).body.mileage, 0);
    },
  );

  await t.test(
    'VEH-06 saves and clears notes only within the authorized workshop',
    async () => {
      const notesRoute = `${route}/notes`;
      assert.deepEqual((await a.get(notesRoute)).body, { notes: null });
      assert.equal(
        (await mechanic.put(notesRoute, { notes: 'Denied' })).status,
        403,
      );
      assert.equal((await b.get(notesRoute)).status, 404);
      assert.equal((await b.put(notesRoute, { notes: 'Denied' })).status, 404);
      assert.equal((await reception.put(notesRoute, {})).status, 400);
      assert.equal(
        (await reception.put(notesRoute, { notes: 'a'.repeat(2001) })).status,
        400,
      );
      const saved = await reception.put(notesRoute, {
        notes: '  Nota de prueba  ',
      });
      assert.equal(saved.status, 200);
      assert.deepEqual(saved.body, { notes: 'Nota de prueba' });
      assert.deepEqual((await mechanic.get(notesRoute)).body, saved.body);
      assert.deepEqual(
        (await reception.put(notesRoute, { notes: null })).body,
        {
          notes: null,
        },
      );
    },
  );

  await t.test(
    'VEH-06 validates photo uploads and restricts metadata and content by workshop',
    async (t) => {
      const photosRoute = `${route}/photos`;
      const storage = api.app.get(R2VehiclePhotoStorage);
      const objects = new Map();
      const [png, jpeg, webp] = await Promise.all(
        ['png', 'jpeg', 'webp'].map(makePhoto),
      );
      const upload = (browser, bytes) =>
        uploadPhoto(browser, photosRoute, bytes);

      const unavailable = await upload(reception, png);
      assert.equal(unavailable.status, 503);
      assert.equal(
        (await unavailable.json()).code,
        'PHOTO_STORAGE_NOT_CONFIGURED',
      );
      t.mock.method(storage, 'assertConfigured', () => {});
      t.mock.method(storage, 'save', async (key, content) => {
        objects.set(key, content);
      });
      t.mock.method(storage, 'read', async (key) => objects.get(key));
      t.mock.method(storage, 'remove', async (key) => objects.delete(key));

      assert.equal((await upload(b, png)).status, 404);
      assert.equal((await upload(mechanic, png)).status, 403);
      assert.equal((await b.get(photosRoute)).status, 404);
      assert.deepEqual((await a.get(photosRoute)).body, []);
      assert.equal(
        (await upload(reception, Buffer.from('<svg/>'))).status,
        400,
      );
      const corruptPng = Buffer.from(png);
      const firstImageData = corruptPng.indexOf('IDAT') + 4;
      corruptPng[firstImageData] ^= 0xff;
      for (const invalid of [
        corruptPng,
        ...[png, jpeg, webp].map((bytes) => bytes.subarray(0, -1)),
      ]) {
        const rejected = await upload(reception, invalid);
        assert.equal(rejected.status, 400);
        assert.ok((await rejected.json()).fields.photo);
      }
      const maxSize = 500_000;
      const oversized = await upload(
        reception,
        Buffer.concat([png, Buffer.alloc(maxSize + 1 - png.length)]),
      );
      assert.equal(oversized.status, 413);
      const error = await oversized.json();
      assert.equal(error.code, 'FILE_TOO_LARGE');
      assert.match(error.fields.photo, /500 KB/);
      assert.equal(storage.save.mock.callCount(), 0);
      assert.equal(
        await prisma.vehiclePhoto.count({ where: { vehicleId } }),
        0,
      );

      const uploaded = await upload(reception, png);
      assert.equal(uploaded.status, 201);
      const metadata = await uploaded.json();
      assert.deepEqual(Object.keys(metadata).sort(), [
        'contentType',
        'createdAt',
        'id',
        'size',
        'workOrderId',
      ]);
      assert.equal(metadata.workOrderId, null);
      assert.equal(metadata.contentType, 'image/png');
      assert.equal(metadata.size, png.length);
      assert.deepEqual((await mechanic.get(photosRoute)).body, [metadata]);
      const photoRoute = `${photosRoute}/${metadata.id}`;
      assert.equal((await b.get(photoRoute)).status, 404);
      assert.equal(storage.read.mock.callCount(), 0);
      const photo = await mechanic.raw('GET', photoRoute);
      assert.equal(photo.status, 200);
      assert.equal(photo.headers.get('content-type'), 'image/png');
      assert.equal(photo.headers.get('cache-control'), 'private, no-store');
      assert.deepEqual(Buffer.from(await photo.arrayBuffer()), png);

      const limit = await upload(
        reception,
        Buffer.concat([png, Buffer.alloc(maxSize - png.length)]),
      );
      assert.equal(limit.status, 201);
      assert.equal((await limit.json()).size, maxSize);
      assert.equal(objects.size, 2);

      for (const [bytes, type] of [
        [jpeg, 'image/jpeg'],
        [webp, 'image/webp'],
      ]) {
        const accepted = await upload(reception, bytes);
        assert.equal(accepted.status, 201);
        assert.equal((await accepted.json()).contentType, type);
      }
    },
  );

  await t.test(
    'conserva la clave si falla PostgreSQL tras subir a R2 y reintenta su limpieza',
    async (t) => {
      const photosRoute = `${route}/photos`;
      const storage = api.app.get(R2VehiclePhotoStorage);
      const photos = api.app.get(VehiclePhotosService);
      const objects = new Map();
      const png = await makePhoto('png');
      let pending;
      const before = (await a.get(photosRoute)).body;

      t.mock.method(storage, 'assertConfigured', () => {});
      t.mock.method(storage, 'save', async (key, content) => {
        pending = await prisma.vehiclePhoto.findUniqueOrThrow({
          where: { objectKey: key },
        });
        assert.equal(pending.status, 'PENDING');
        const removalCount = storage.remove.mock.callCount();
        await photos.reconcilePendingUploads();
        assert.equal(storage.remove.mock.callCount(), removalCount);
        objects.set(key, content);
      });
      let failCleanup = true;
      t.mock.method(storage, 'remove', async (key) => {
        if (failCleanup) throw new Error('R2 temporalmente inaccesible');
        objects.delete(key);
      });
      let failStage = true;
      let failConfirm = false;
      let loseConfirmation = false;
      photos.prisma = prisma.$extends({
        query: {
          vehiclePhoto: {
            create({ args, query }) {
              if (failStage)
                throw new Error('PostgreSQL temporalmente inaccesible');
              return query(args);
            },
            async update({ args, query }) {
              if (failConfirm)
                throw new Error('PostgreSQL temporalmente inaccesible');
              const result = await query(args);
              if (loseConfirmation)
                throw new Error('Se perdió la respuesta de PostgreSQL');
              return result;
            },
            findUnique({ args, query }) {
              if (failConfirm)
                throw new Error('PostgreSQL temporalmente inaccesible');
              return query(args);
            },
          },
        },
      });
      t.after(() => {
        photos.prisma = prisma;
      });
      const dbDownBeforeUpload = await uploadPhoto(reception, photosRoute, png);
      assert.equal(dbDownBeforeUpload.status, 503);
      assert.equal(storage.save.mock.callCount(), 0);

      failStage = false;
      failConfirm = true;
      const dbDownAfterUpload = await uploadPhoto(reception, photosRoute, png);
      assert.equal(dbDownAfterUpload.status, 503);
      assert.equal(
        (await dbDownAfterUpload.json()).code,
        'PHOTO_STORAGE_UNAVAILABLE',
      );
      failConfirm = false;

      const where = { id: pending.id };
      assert.ok(objects.has(pending.objectKey));
      assert.equal(
        (await prisma.vehiclePhoto.findUniqueOrThrow({ where })).status,
        'PENDING',
      );
      assert.deepEqual((await a.get(photosRoute)).body, before);
      assert.equal((await a.get(`${photosRoute}/${pending.id}`)).status, 404);

      const expire = () =>
        prisma.vehiclePhoto.update({
          where,
          data: { cleanupAfter: new Date(0) },
        });
      await expire();
      await photos.reconcilePendingUploads();
      assert.ok(objects.has(pending.objectKey));
      assert.equal(
        (await prisma.vehiclePhoto.findUniqueOrThrow({ where })).status,
        'DELETING',
      );

      failCleanup = false;
      await expire();
      await Promise.all([
        photos.reconcilePendingUploads(),
        photos.reconcilePendingUploads(),
      ]);
      assert.equal(storage.remove.mock.callCount(), 2);
      assert.equal(await prisma.vehiclePhoto.findUnique({ where }), null);
      assert.equal(objects.size, 0);
      assert.deepEqual((await a.get(photosRoute)).body, before);

      loseConfirmation = true;
      const alreadyConfirmed = await uploadPhoto(reception, photosRoute, png);
      assert.equal(alreadyConfirmed.status, 201);
      assert.equal((await alreadyConfirmed.json()).id, pending.id);
      await photos.reconcilePendingUploads();
      assert.ok(objects.has(pending.objectKey));
      assert.equal(storage.remove.mock.callCount(), 2);
    },
  );

  await t.test(
    'VEH-04 y VEH-05 · historial, cliente de la OT y rollback de una escritura real',
    async () => {
      const access = { workshopId, role: 'OWNER' };
      // TS-59 conecta el lector real de OT: sin órdenes, el historial está disponible y vacío.
      assert.deepEqual((await mechanic.get(`${route}/history`)).body, {
        vehicleId,
        workOrders: { status: 'available', items: [] },
      });
      // Tabla de pruebas que representa la persistencia que conectará EP-04.
      await prisma.$executeRaw`
      CREATE TABLE ingreso_prueba (
        id text PRIMARY KEY,
        taller_id uuid NOT NULL,
        vehiculo_id uuid NOT NULL,
        cliente_id uuid NOT NULL,
        mileage integer NOT NULL,
        received_at timestamptz(3) NOT NULL DEFAULT now(),
        FOREIGN KEY (taller_id, vehiculo_id) REFERENCES vehiculo(taller_id, id),
        FOREIGN KEY (taller_id, cliente_id) REFERENCES cliente(taller_id, id)
      )
    `;
      const withOrders = new VehiclesService(
        prisma,
        ({ workshopId }, id) =>
          prisma.$queryRaw`
        SELECT id, cliente_id AS "customerId", mileage, received_at AS "receivedAt"
        FROM ingreso_prueba
        WHERE taller_id = ${workshopId}::uuid AND vehiculo_id = ${id}::uuid
        ORDER BY id
      `,
      );
      assert.deepEqual(await withOrders.getHistory(access, vehicleId), {
        vehicleId,
        workOrders: { status: 'available', items: [] },
      });

      const insert = (id) => (tx, intake) => tx.$executeRaw`
      INSERT INTO ingreso_prueba(id, taller_id, vehiculo_id, cliente_id, mileage)
      VALUES (${id}, ${intake.workshopId}::uuid, ${intake.vehicleId}::uuid, ${customerId}::uuid, ${intake.mileage})
    `;
      await vehicles.recordIntake(access, vehicleId, 12_000, insert('OT-1'));
      await vehicles.recordIntake(access, vehicleId, 13_000, insert('OT-2'));
      await assert.rejects(
        vehicles.recordIntake(access, vehicleId, 99_999, async (tx, intake) => {
          await insert('OT-3')(tx, intake);
          await insert('OT-2')(tx, intake);
        }),
        { code: 'P2010' },
      );
      await assert.rejects(
        vehicles.recordIntake(
          { ...access, workshopId: meB.workshop.id },
          vehicleId,
          20_000,
          insert('OT-4'),
        ),
        (error) => error.getStatus() === 404,
      );
      assert.throws(
        () =>
          vehicles.recordIntake(
            { ...access, role: 'MECHANIC' },
            vehicleId,
            20_000,
            insert('OT-4'),
          ),
        (error) => error.getStatus() === 403,
      );
      assert.equal((await a.get(route)).body.mileage, 13_000);

      const nextCustomer = await a.post('/customers', { phone: '0000-0033' });
      assert.equal(nextCustomer.status, 201);
      const ownershipRoute = `${route}/ownership`;
      const change = { customerId: nextCustomer.body.id };
      const foreignChange = { customerId: foreignCustomerId };
      const original = await a.get(ownershipRoute);
      assert.equal(original.status, 200);
      assert.equal(original.body.length, 1);
      assert.equal(original.body[0].customerId, customerId);
      assert.equal(original.body[0].endedAt, null);
      assert.equal((await b.get(ownershipRoute)).status, 404);
      assert.equal((await b.put(ownershipRoute, foreignChange)).status, 404);
      assert.equal((await mechanic.put(ownershipRoute, change)).status, 403);
      const rejected = await reception.put(ownershipRoute, foreignChange);
      assert.equal(rejected.status, 400);
      assert.ok(rejected.body.fields.customerId);
      assert.deepEqual((await a.get(ownershipRoute)).body, original.body);

      const changes = await Promise.all([
        reception.put(ownershipRoute, change),
        a.put(ownershipRoute, change),
      ]);
      for (const result of changes) {
        assert.equal(result.status, 200);
        assert.deepEqual(result.body, change);
      }
      const periods = await mechanic.get(ownershipRoute);
      assert.equal(periods.status, 200);
      assert.equal(periods.body.length, 2);
      const [current, previous] = periods.body;
      assert.equal(current.customerId, change.customerId);
      assert.equal(current.endedAt, null);
      assert.deepEqual(previous, {
        ...original.body[0],
        endedAt: current.startedAt,
      });
      assert.equal((await a.get(route)).body.customerId, nextCustomer.body.id);
      const { workOrders } = await withOrders.getHistory(access, vehicleId);
      assert.equal(workOrders.status, 'available');
      assert.deepEqual(
        workOrders.items.map(({ id, customerId, mileage }) => [
          id,
          customerId,
          mileage,
        ]),
        [
          ['OT-1', customerId, 12_000],
          ['OT-2', customerId, 13_000],
        ],
      );
    },
  );

  await t.test(
    'archiva un vehículo sin perder su titularidad ni sus órdenes',
    async () => {
      const created = await reception.post('/vehicles', {
        customerId,
        plate: 'AD395ZZ',
      });
      assert.equal(created.status, 201);
      const id = created.body.id;
      const profileRoute = `/vehicles/${id}`;
      const archiveRoute = `${profileRoute}/archive`;
      const order = await reception.post('/work-orders', {
        customerId,
        vehicleId: id,
        mileage: 100,
        reportedIssue: 'Ruidos en el tren delantero',
      });
      assert.equal(order.status, 201, JSON.stringify(order.body));
      const ownership = await a.get(`${profileRoute}/ownership`);
      assert.equal(ownership.status, 200);
      assert.equal((await mechanic.patch(archiveRoute)).status, 403);
      assert.equal((await b.patch(archiveRoute)).status, 404);
      const archived = await reception.patch(archiveRoute);
      assert.equal(archived.status, 200);
      assert.deepEqual(archived.body, {
        ...created.body,
        mileage: 100,
        active: false,
      });
      assert.deepEqual(
        (await reception.patch(archiveRoute)).body,
        archived.body,
      );
      assert.deepEqual((await mechanic.get(profileRoute)).body, archived.body);
      assert.deepEqual(
        (await mechanic.get(`${profileRoute}/ownership`)).body,
        ownership.body,
      );
      const archivedOrder = await reception.get(
        `/work-orders/${order.body.id}`,
      );
      assert.equal(archivedOrder.status, 200);
      assert.equal(archivedOrder.body.vehicleId, id);

      const replacement = await reception.post('/vehicles', {
        customerId,
        plate: created.body.plate,
      });
      assert.equal(replacement.status, 201, JSON.stringify(replacement.body));
      const intake = {
        customerId,
        mileage: 200,
        reportedIssue: 'Revisión de frenos',
      };
      const rejected = await reception.post('/work-orders', {
        ...intake,
        vehicleId: id,
      });
      assert.equal(rejected.status, 400);
      assert.equal(rejected.body.code, 'VALIDATION_ERROR');
      assert.ok(rejected.body.fields.vehicleId);
      assert.deepEqual((await reception.get(profileRoute)).body, archived.body);
      assert.equal(
        await prisma.workOrder.count({ where: { vehicleId: id } }),
        1,
      );

      const accepted = await reception.post('/work-orders', {
        ...intake,
        vehicleId: replacement.body.id,
      });
      assert.equal(accepted.status, 201, JSON.stringify(accepted.body));
      assert.equal(accepted.body.vehicleId, replacement.body.id);
    },
  );
});

test('pages both directories by tenant and safely deletes only unlinked records', async (t) => {
  const api = await startApi();
  t.after(() => api.app.close());
  const { browser: a } = await registerOwner(api, {
    workshopName: 'Directory A',
    ownerName: 'Owner A',
    email: 'directory-a@example.test',
  });
  const { browser: b } = await registerOwner(api, {
    workshopName: 'Directory B',
    ownerName: 'Owner B',
    email: 'directory-b@example.test',
  });
  const ids = [];
  for (let i = 0; i < 11; i++) {
    const { body: client } = await a.post('/customers', {
      phone: '11100000' + String(i).padStart(2, '0'),
      name: 'Demo ' + i,
    });
    const { body: car } = await a.post('/vehicles', {
      customerId: client.id,
      plate: 'AB' + String(i).padStart(3, '0') + 'CD',
    });
    ids.push([client.id, car.id]);
  }
  for (const resource of ['customers', 'vehicles']) {
    const route = '/' + resource + '?status=active&page=';
    const first = await a.get(route + '1'),
      second = await a.get(route + '2');
    assert.equal(first.body.total, 11);
    assert.equal(second.body.total, 11);
    assert.equal(second.body.page, 2);
    const large = await a.get(route + '2&limit=25');
    assert.equal(large.body.page, 1);
    assert.equal(large.body.items.length, 11);
    assert.equal(large.body.total, 11);
    assert.equal((await a.get(route + '1&limit=100')).status, 400);
    assert.equal(first.body.items.length, 10);
    assert.equal(first.body.hasNext, true);
    assert.equal(second.body.items.length, 1);
    assert.equal(second.body.hasNext, false);
    assert.equal(
      new Set(
        [...first.body.items, ...second.body.items].map((item) => item.id),
      ).size,
      11,
    );
    assert.equal((await b.get(route + '1')).body.total, 0);
    const filter = resource === 'customers' ? 'Demo%2010' : 'AB010CD';
    const filtered = await a.get(route + '1&q=' + filter);
    assert.equal(filtered.body.total, 1);
    assert.equal(filtered.body.items.length, 1);
    assert.equal((await a.get(route + '0')).status, 400);
  }
  const [client, car] = ids[0];
  const transferred = '/vehicles/' + ids[1][1];
  assert.equal(
    (await a.put(transferred + '/ownership', { customerId: ids[2][0] })).status,
    200,
  );
  const history = await a.get(transferred + '/ownership');
  assert.equal(history.body.length, 2);
  assert.equal((await a.delete(transferred)).status, 409);
  assert.deepEqual(
    (await a.get(transferred + '/ownership')).body,
    history.body,
  );
  assert.equal(
    (await a.get('/vehicles?page=1&status=active&q=AB000CD')).body.items[0]
      .customer.name,
    'Demo 0',
  );
  assert.equal((await b.delete('/customers/' + client)).status, 404);
  assert.equal((await b.delete('/vehicles/' + car)).status, 404);
  assert.equal((await a.delete('/customers/' + client)).status, 409);
  await a.patch('/customers/' + client + '/archive');
  assert.equal(
    (await a.get('/customers?q=Demo&status=archived&page=1')).body.items.length,
    1,
  );
  assert.equal((await a.delete('/vehicles/' + car)).status, 204);
  assert.equal((await a.delete('/customers/' + client)).status, 204);
  assert.equal((await a.delete('/vehicles/' + car)).status, 404);
});
