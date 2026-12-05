const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PrismaService } = require('../../dist/database/prisma.service');
const {
  VehiclesService,
} = require('../../dist/modules/vehicles/vehicles.service');
const {
  setup,
  Browser,
  registerOwner,
  inviteAndAccept,
} = require('./http-helpers.cjs');

const { startApi } = setup('vehicles_http');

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
      assert.deepEqual((await search(a, '%')).body, []);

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
    'VEH-04 y VEH-05 · historial, cliente de la OT y rollback de una escritura real',
    async () => {
      const access = { workshopId, role: 'OWNER' };
      assert.deepEqual((await mechanic.get(`${route}/history`)).body, {
        vehicleId,
        workOrders: { status: 'unavailable' },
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
      await prisma.vehicle.update({
        where: { workshopId_id: { workshopId, id: vehicleId } },
        data: { customerId: nextCustomer.body.id },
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
});
