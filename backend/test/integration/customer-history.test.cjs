const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PrismaService } = require('../../dist/database/prisma.service');
const {
  setup,
  Browser,
  registerOwner,
  inviteAndAccept,
} = require('./http-helpers.cjs');

const { startApi } = setup('customer_history_http');

test('TS-28 · Historial, archivo y duplicados con dos talleres', async (t) => {
  const api = await startApi();
  t.after(() => api.app.close());
  const prisma = api.app.get(PrismaService);
  const { browser: a, me } = await registerOwner(api, {
    workshopName: 'Taller de prueba A',
    ownerName: 'Dueño de prueba A',
    email: 'historial-a@example.test',
  });
  const { browser: b } = await registerOwner(api, {
    workshopName: 'Taller de prueba B',
    ownerName: 'Dueño de prueba B',
    email: 'historial-b@example.test',
  });
  const workshopId = me.workshop.id;
  const reception = await inviteAndAccept(api, a, {
    email: 'historial-recepcion@example.test',
    role: 'RECEPTION',
    name: 'Recepción de prueba',
  });
  const mechanic = await inviteAndAccept(api, a, {
    email: 'historial-mecanico@example.test',
    role: 'MECHANIC',
    name: 'Mecánico de prueba',
  });

  await t.test(
    'CLI-05 and CLI-06: archiving preserves relations and empty history',
    async () => {
      const created = await a.post('/customers', {
        phone: '0000-0028',
        name: 'Cliente para archivar',
        notes: 'Nota que debe conservarse',
      });
      assert.equal(created.status, 201);
      const route = `/customers/${created.body.id}`;
      const vehicle = await prisma.vehicle.create({
        data: { workshopId, customerId: created.body.id, plate: 'AB028CD' },
      });
      const beforeOwnership = await prisma.vehicleOwnership.findMany({
        where: { workshopId, vehicleId: vehicle.id },
      });
      assert.equal(beforeOwnership.length, 1);
      const beforeVehicles = await a.get(`${route}/vehicles`);
      assert.equal(beforeVehicles.status, 200);
      assert.equal(beforeVehicles.body[0].id, vehicle.id);

      const history = {
        customerId: created.body.id,
        workOrders: { status: 'available', items: [] },
        estimates: { status: 'available', items: [] },
        payments: { status: 'available', items: [] },
      };
      const before = await a.get(`${route}/history`);
      assert.equal(before.status, 200);
      assert.deepEqual(before.body, history);

      assert.equal((await mechanic.patch(`${route}/archive`)).status, 403);
      assert.equal((await a.get(route)).body.active, true);
      const anonymous = new Browser(api);
      assert.equal((await anonymous.get(`${route}/history`)).status, 401);
      assert.equal((await anonymous.patch(`${route}/archive`)).status, 401);
      const wrongOrigin = await reception.patch(`${route}/archive`, undefined, {
        origin: 'https://otro.example.test',
      });
      assert.equal(wrongOrigin.status, 403);
      assert.equal(wrongOrigin.body.code, 'ORIGIN_NOT_ALLOWED');

      const archived = { ...created.body, active: false };
      for (const user of [reception, a]) {
        const response = await user.patch(`${route}/archive`);
        assert.equal(response.status, 200);
        assert.deepEqual(response.body, archived);
      }
      assert.deepEqual((await a.get(route)).body, archived);
      assert.deepEqual((await mechanic.get(`${route}/history`)).body, {
        ...history,
        estimates: { status: 'restricted' },
        payments: { status: 'restricted' },
      });
      assert.deepEqual(
        (await mechanic.get(`${route}/vehicles`)).body,
        beforeVehicles.body,
      );
      assert.deepEqual(
        await prisma.vehicleOwnership.findMany({
          where: { workshopId, vehicleId: vehicle.id },
        }),
        beforeOwnership,
      );

      const ownB = await b.post('/customers', { phone: '0000-0058' });
      assert.equal(ownB.status, 201);
      const routeB = `/customers/${ownB.body.id}`;
      const missing = `/customers/${randomUUID()}`;
      for (const target of [routeB, missing]) {
        for (const response of [
          await a.patch(`${target}/archive`),
          await a.get(`${target}/history`),
        ]) {
          assert.equal(response.status, 404);
          assert.equal(response.body.code, 'CUSTOMER_NOT_FOUND');
        }
      }
      assert.equal((await b.get(`${route}/history`)).status, 404);
      assert.equal((await b.get(routeB)).body.active, true);
    },
  );

  await t.test(
    'CLI-05: payment history follows the work order customer and billing permissions',
    async () => {
      const customer = await a.post('/customers', { phone: '0000-4950' });
      const nextOwner = await a.post('/customers', { phone: '0000-4951' });
      const vehicle = await a.post('/vehicles', {
        customerId: customer.body.id,
      });
      assert.equal(vehicle.status, 201);
      const order = await a.post('/work-orders', {
        customerId: customer.body.id,
        vehicleId: vehicle.body.id,
        mileage: 1000,
        reportedIssue: 'Ingreso ficticio',
      });
      assert.equal(order.status, 201);
      const paymentsPath = `/work-orders/${order.body.id}/payments`;
      const historyPath = `/customers/${customer.body.id}/history`;
      const billing = await reception.post(paymentsPath, {
        operationId: randomUUID(),
        amount: '100.50',
        method: 'CASH',
      });
      assert.equal(billing.status, 201);
      const [payment] = billing.body.payments;
      const refund = await a.post(`${paymentsPath}/${payment.id}/adjustments`, {
        operationId: randomUUID(),
        amount: '20.25',
        type: 'REFUND',
        reason: 'Devolución parcial',
      });
      assert.equal(refund.status, 201);
      const [adjustment] = refund.body.adjustments;
      const ownership = await a.put(`/vehicles/${vehicle.body.id}/ownership`, {
        customerId: nextOwner.body.id,
      });
      assert.equal(ownership.status, 200);

      const common = { workOrderId: order.body.id, number: order.body.number };
      for (const browser of [a, reception]) {
        const history = await browser.get(historyPath);
        assert.equal(history.status, 200);
        assert.deepEqual(history.body.payments, {
          status: 'available',
          items: [
            {
              ...common,
              id: adjustment.id,
              status: 'REFUND',
              date: adjustment.createdAt,
              amount: '-20.25',
              description: 'Devolución parcial',
            },
            {
              ...common,
              id: payment.id,
              status: 'ADVANCE',
              date: payment.createdAt,
              amount: '100.50',
            },
          ],
        });
      }
      assert.deepEqual((await mechanic.get(historyPath)).body.payments, {
        status: 'restricted',
      });
      assert.equal((await b.get(historyPath)).status, 404);
      assert.deepEqual(
        (await a.get(`/customers/${nextOwner.body.id}/history`)).body.payments,
        {
          status: 'available',
          items: [],
        },
      );
    },
  );

  await t.test(
    'CLI-07: compara datos normalizados de fichas propias, incluso archivadas',
    async () => {
      const other = await b.post('/customers', {
        name: 'Ficha de otro taller',
        phone: '+54 (11) 0000-0299',
        taxId: '20-12345678-6',
        email: 'compartido@example.test',
      });
      assert.equal(other.status, 201);
      assert.equal(other.body.warnings, undefined);

      const legacy = await prisma.customer.create({
        data: {
          workshopId,
          name: 'Ficha de prueba anterior',
          phone: '+54 (11) 0000-0299',
          taxId: '20-12345678-6',
          email: ' COMPARTIDO@EXAMPLE.TEST ',
          active: false,
        },
      });
      const emailOnly = await prisma.customer.create({
        data: {
          workshopId,
          name: 'Ficha con el mismo email',
          phone: '0000-0269',
          email: 'compartido@example.test',
        },
      });

      const created = await reception.post('/customers', {
        phone: '541100000299',
        taxId: '20123456786',
        email: ' Compartido@Example.Test ',
      });
      assert.equal(created.status, 201);
      const { warnings, ...profile } = created.body;
      assert.notEqual(profile.id, legacy.id);
      assert.deepEqual(warnings, [
        {
          code: 'POSSIBLE_DUPLICATE',
          matches: [
            {
              id: emailOnly.id,
              name: emailOnly.name,
              active: true,
              matchedFields: ['email'],
            },
            {
              id: legacy.id,
              name: legacy.name,
              active: false,
              matchedFields: ['phone', 'taxId', 'email'],
            },
          ],
        },
      ]);
      assert.deepEqual((await a.get(`/customers/${profile.id}`)).body, profile);
      assert.equal((await a.get(`/customers/${legacy.id}`)).body.active, false);
      assert.equal(
        (await b.get(`/customers/${other.body.id}`)).body.name,
        'Ficha de otro taller',
      );

      const distinct = await a.post('/customers', {
        phone: '0000-0299',
        taxId: '12.345.678',
        name: legacy.name,
      });
      assert.equal(distinct.status, 201);
      assert.equal(distinct.body.warnings, undefined);
      const route = `/customers/${distinct.body.id}`;
      const selfExcluded = await a.patch(route, {
        address: 'Domicilio de prueba',
      });
      assert.equal(selfExcluded.status, 200);
      assert.equal(selfExcluded.body.warnings, undefined);
      const edited = await a.patch(route, { taxId: '20-12345678-6' });
      assert.equal(edited.status, 200);
      assert.deepEqual(
        edited.body.warnings[0].matches.map(({ id, matchedFields }) => [
          id,
          matchedFields,
        ]),
        [
          [legacy.id, ['taxId']],
          [profile.id, ['taxId']],
        ],
      );
      const cleared = await a.patch(route, { taxId: null });
      assert.equal(cleared.status, 200);
      assert.equal(cleared.body.taxId, null);
      assert.equal(cleared.body.warnings, undefined);
    },
  );

  await t.test(
    'CLI-07: altas concurrentes se guardan por separado y detectan las previas',
    async () => {
      const responses = await Promise.all([
        a.post('/customers', { phone: '1111-0028' }),
        reception.post('/customers', { phone: '11110028' }),
        a.post('/customers', { phone: '1111 0028' }),
      ]);
      for (const response of responses) assert.equal(response.status, 201);
      assert.equal(new Set(responses.map(({ body }) => body.id)).size, 3);
      assert.deepEqual(
        responses
          .map(({ body }) => body.warnings?.[0].matches.length ?? 0)
          .sort(),
        [0, 1, 2],
      );
    },
  );
});
