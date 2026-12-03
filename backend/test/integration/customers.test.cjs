const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PrismaService } = require('../../dist/database/prisma.service');
const {
  setup,
  Browser,
  registerOwner,
  inviteAndAccept,
} = require('./http-helpers.cjs');

const { startApi } = setup('customers_http');

test('TS-26 · API de clientes con dos talleres', async (t) => {
  const api = await startApi();
  t.after(() => api.app.close());
  const prisma = api.app.get(PrismaService);
  const { browser: a, me: meA } = await registerOwner(api, {
    workshopName: 'Taller ficticio A',
    ownerName: 'Persona de prueba A',
    email: 'clientes-a@example.test',
  });
  const { browser: b, me: meB } = await registerOwner(api, {
    workshopName: 'Taller ficticio B',
    ownerName: 'Persona de prueba B',
    email: 'clientes-b@example.test',
  });

  await t.test(
    'CLI-01 y CLI-02: alta con solo teléfono y edición parcial',
    async () => {
      const initial = await a.post('/customers', { phone: ' 011 0000-0026 ' });
      assert.equal(initial.status, 201);
      assert.equal(initial.body.phone, '011 0000-0026');
      assert.equal(initial.body.type, 'INDIVIDUAL');
      assert.equal(initial.body.active, true);
      for (const field of ['name', 'taxId', 'email', 'address', 'notes']) {
        assert.equal(initial.body[field], null);
      }
      const route = `/customers/${initial.body.id}`;
      const changes = {
        name: ' Particular de prueba ',
        taxId: '13.345.678',
        email: ' CONTACTO@EXAMPLE.TEST ',
        address: ' Domicilio de prueba ',
        notes: ' Nota interna ',
        active: false,
      };
      const updated = await a.patch(route, changes);
      assert.equal(updated.status, 200);
      const expected = {
        ...initial.body,
        name: 'Particular de prueba',
        taxId: '13345678',
        email: 'contacto@example.test',
        address: 'Domicilio de prueba',
        notes: 'Nota interna',
        active: false,
      };
      assert.deepEqual(updated.body, expected);
      assert.deepEqual((await a.get(route)).body, expected);
      assert.equal(Object.hasOwn(expected, 'workshopId'), false);

      const invalid = await a.patch(route, {
        name: 'Este cambio tampoco se guarda',
        email: 'inválido',
        phone: null,
        taxId: '20-12345678-5',
        type: null,
        active: 'false',
        address: 'x'.repeat(301),
        notes: 'texto\u0000inválido',
      });
      assert.equal(invalid.status, 400);
      assert.equal(invalid.body.code, 'VALIDATION_ERROR');
      assert.deepEqual(Object.keys(invalid.body.fields).sort(), [
        'active',
        'address',
        'email',
        'notes',
        'phone',
        'taxId',
        'type',
      ]);
      assert.deepEqual((await a.get(route)).body, expected);
      assert.equal((await a.patch(route, {})).status, 400);
      assert.equal((await a.patch(route, [])).status, 400);

      const cleared = await a.patch(route, { email: null, notes: ' ' });
      assert.equal(cleared.status, 200);
      assert.deepEqual(cleared.body, { ...expected, email: null, notes: null });

      for (const phone of [undefined, null, ' ', '()+', 'letras', 1100000026]) {
        const response = await a.post('/customers', { phone });
        assert.equal(response.status, 400);
        assert.ok(response.body.fields.phone);
      }
      const company = await a.post('/customers', {
        type: 'COMPANY',
        name: 'Operador Ficticio SRL',
        phone: '+54 (11) 0000-0054',
        taxId: '20-12345678-6',
      });
      assert.equal(company.status, 201);
      assert.equal(company.body.type, 'COMPANY');
      assert.equal(company.body.taxId, '20123456786');
    },
  );

  await t.test(
    'CLI-03: búsqueda por los cuatro campos y listado acotado al taller',
    async () => {
      await prisma.customer.create({
        data: {
          workshopId: meA.workshop.id,
          name: 'Registro anterior %_',
          phone: '0000-0062',
          taxId: '30-11111111-8',
        },
      });
      const other = await b.post('/customers', {
        name: 'Empresa exclusiva del taller B',
        phone: '0000-0999',
      });
      assert.equal(other.status, 201);

      for (const [query, name] of [
        ['pArTiCuLaR', 'Particular de prueba'],
        ['ficticio srl', 'Operador Ficticio SRL'],
        ['00000054', 'Operador Ficticio SRL'],
        ['0000-0054', 'Operador Ficticio SRL'],
        ['13.345.678', 'Particular de prueba'],
        ['20-12345678-6', 'Operador Ficticio SRL'],
        ['30111111118', 'Registro anterior %_'],
        ['%_', 'Registro anterior %_'],
      ]) {
        const found = await a.get(`/customers?q=${encodeURIComponent(query)}`);
        assert.equal(found.status, 200);
        assert.deepEqual(
          found.body.map((item) => item.name),
          [name],
          query,
        );
        assert.equal(Object.hasOwn(found.body[0], 'notes'), false);
      }
      for (const query of ['sin coincidencia', 'exclusiva', '00000999', '()']) {
        const found = await a.get(`/customers?q=${encodeURIComponent(query)}`);
        assert.equal(found.status, 200);
        assert.deepEqual(found.body, []);
      }
      const list = await a.get('/customers');
      assert.equal(list.status, 200);
      assert.deepEqual(
        list.body.map((item) => item.name),
        [
          'Operador Ficticio SRL',
          'Particular de prueba',
          'Registro anterior %_',
        ],
      );
      assert.deepEqual((await a.get('/customers?q=%20')).body, list.body);
      const repeatedQuery = await a.get('/customers?q=a&q=b');
      assert.equal(repeatedQuery.status, 400);
      assert.ok(repeatedQuery.body.fields.q);
      const tenantQuery = await a.get(
        `/customers?workshopId=${meB.workshop.id}`,
      );
      assert.equal(tenantQuery.status, 400);
      assert.ok(tenantQuery.body.fields.workshopId);
    },
  );

  await t.test(
    'CLI-04: devuelve todos los vehículos del titular actual y distingue ficha vacía de ajena',
    async () => {
      const customerA = (await a.get('/customers?q=Operador')).body[0];
      const customerB = (await b.get('/customers?q=exclusiva')).body[0];
      const routeA = `/customers/${customerA.id}`;
      const routeB = `/customers/${customerB.id}`;
      const empty = await a.get(`${routeA}/vehicles`);
      assert.equal(empty.status, 200);
      assert.deepEqual(empty.body, []);

      const vehicles = await Promise.all([
        prisma.vehicle.create({
          data: {
            workshopId: meA.workshop.id,
            customerId: customerA.id,
            plate: 'AB123CD',
            brand: 'Marca ficticia',
            model: 'Modelo de prueba',
            year: 2020,
            vin: 'VIN-DEMO-26',
            mileage: 2500,
          },
        }),
        prisma.vehicle.create({
          data: {
            workshopId: meA.workshop.id,
            customerId: customerA.id,
            active: false,
          },
        }),
      ]);
      const otherVehicle = await prisma.vehicle.create({
        data: { workshopId: meB.workshop.id, customerId: customerB.id },
      });
      assert.equal(
        (await b.get(`${routeB}/vehicles`)).body[0].id,
        otherVehicle.id,
      );
      const associated = await a.get(`${routeA}/vehicles`);
      assert.equal(associated.status, 200);
      assert.deepEqual(
        associated.body.map((vehicle) => vehicle.id).sort(),
        vehicles.map((vehicle) => vehicle.id).sort(),
      );
      assert.deepEqual(
        associated.body.find((vehicle) => vehicle.id === vehicles[0].id),
        {
          id: vehicles[0].id,
          customerId: customerA.id,
          plate: 'AB123CD',
          brand: 'Marca ficticia',
          model: 'Modelo de prueba',
          year: 2020,
          vin: 'VIN-DEMO-26',
          mileage: 2500,
          active: true,
        },
      );
      const inactive = associated.body.find(
        (vehicle) => vehicle.id === vehicles[1].id,
      );
      assert.equal(inactive.plate, null);
      assert.equal(inactive.active, false);
      for (const response of [
        await a.get(routeB),
        await a.patch(routeB, { active: false }),
        await a.get(`${routeB}/vehicles`),
        await a.get(`/customers/${otherVehicle.id}/vehicles`),
      ]) {
        assert.equal(response.status, 404);
        assert.equal(response.body.code, 'CUSTOMER_NOT_FOUND');
      }
      assert.equal((await b.get(routeB)).body.active, true);

      const nextOwner = (await a.get('/customers?q=Particular')).body[0];
      await prisma.vehicle.update({
        where: { id: vehicles[0].id },
        data: { customerId: nextOwner.id },
      });
      const previousVehicles = await a.get(`${routeA}/vehicles`);
      const currentVehicles = await a.get(
        `/customers/${nextOwner.id}/vehicles`,
      );
      assert.deepEqual(
        previousVehicles.body.map((vehicle) => vehicle.id),
        [vehicles[1].id],
      );
      assert.deepEqual(
        currentVehicles.body.map((vehicle) => vehicle.id),
        [vehicles[0].id],
      );
    },
  );

  await t.test('roles, sesión y protección de escritura', async () => {
    const reception = await inviteAndAccept(api, a, {
      email: 'clientes-recepcion@example.test',
      role: 'RECEPTION',
      name: 'Recepción de prueba',
    });
    const mechanic = await inviteAndAccept(api, a, {
      email: 'clientes-mecanico@example.test',
      role: 'MECHANIC',
      name: 'Mecánico de prueba',
    });
    const created = await reception.post('/customers', { phone: '0000-0033' });
    assert.equal(created.status, 201);
    const route = `/customers/${created.body.id}`;
    assert.equal(
      (await reception.patch(route, { name: 'Cliente de recepción' })).status,
      200,
    );
    assert.equal((await mechanic.get('/customers?q=recepción')).status, 200);
    assert.equal((await mechanic.get(route)).status, 200);
    assert.equal((await mechanic.get(`${route}/vehicles`)).status, 200);
    assert.equal(
      (await mechanic.post('/customers', { phone: '0000-0034' })).status,
      403,
    );
    assert.equal(
      (await mechanic.patch(route, { name: 'Cambio denegado' })).status,
      403,
    );
    const anonymous = new Browser(api);
    for (const response of [
      await anonymous.get('/customers'),
      await anonymous.get(route),
      await anonymous.get(`${route}/vehicles`),
      await anonymous.post('/customers', { phone: '0000-0034' }),
      await anonymous.patch(route, { active: false }),
    ]) {
      assert.equal(response.status, 401);
    }
    const forged = await a.post('/customers', {
      phone: '0000-0035',
      workshopId: meB.workshop.id,
    });
    assert.equal(forged.status, 400);
    assert.ok(forged.body.fields.workshopId);
    const forgedUpdate = await a.patch(route, {
      active: false,
      workshopId: meB.workshop.id,
    });
    assert.equal(forgedUpdate.status, 400);
    assert.ok(forgedUpdate.body.fields.workshopId);
    const wrongOrigin = await reception.post(
      '/customers',
      { phone: '0000-0036' },
      { origin: 'https://otro.example.test' },
    );
    assert.equal(wrongOrigin.status, 403);
    assert.equal(wrongOrigin.body.code, 'ORIGIN_NOT_ALLOWED');
    const profile = (await a.get(route)).body;
    assert.equal(profile.name, 'Cliente de recepción');
    assert.equal(profile.active, true);
  });
});
