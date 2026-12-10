const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PrismaService } = require('../../dist/database/prisma.service');
const { AuditService } = require('../../dist/modules/audit/audit.service');
const {
  setup,
  Browser,
  registerOwner,
  inviteAndAccept,
} = require('./http-helpers.cjs');

const { startApi } = setup('history_search_http');

async function ok(promise, status = 200) {
  const response = await promise;
  assert.equal(response.status, status, response.text);
  return response.body;
}

test('TS-59 · Historial, búsqueda, filtros de OT y auditoría con dos talleres', async (t) => {
  const api = await startApi();
  t.after(() => api.app.close());
  const prisma = api.app.get(PrismaService);

  const { browser: owner, me } = await registerOwner(api, {
    workshopName: 'Taller Historial A',
    ownerName: 'Dueña A',
    email: 'historial-a@example.test',
  });
  const { browser: other, me: otherMe } = await registerOwner(api, {
    workshopName: 'Taller Historial B',
    ownerName: 'Dueño B',
    email: 'historial-b@example.test',
  });
  const reception = await inviteAndAccept(api, owner, {
    name: 'Recepción A',
    email: 'historial-recepcion@example.test',
    role: 'RECEPTION',
  });
  const mechanic = await inviteAndAccept(api, owner, {
    name: 'Mecánico Uno',
    email: 'historial-mecanico1@example.test',
    role: 'MECHANIC',
  });
  const mechanic2 = await inviteAndAccept(api, owner, {
    name: 'Mecánico Dos',
    email: 'historial-mecanico2@example.test',
    role: 'MECHANIC',
  });
  const userId = async (browser) => (await ok(browser.get('/auth/me'))).user.id;
  const ids = {
    owner: me.user.id,
    mechanic: await userId(mechanic),
    mechanic2: await userId(mechanic2),
  };

  const firstOwner = await ok(
    owner.post('/customers', { name: 'Sofía Ríos', phone: '0000-5901' }),
    201,
  );
  const secondOwner = await ok(
    owner.post('/customers', { name: 'Martín Paz', phone: '0000-5902' }),
    201,
  );
  const vehicle = await ok(
    owner.post('/vehicles', {
      customerId: firstOwner.id,
      plate: 'AB059CD',
      vin: '9BWZZZ377VT004251',
    }),
    201,
  );
  const foreignCustomer = await ok(
    other.post('/customers', { name: 'Sofía Ajena', phone: '0000-5903' }),
    201,
  );
  // Misma patente en otro taller: la búsqueda nunca la devuelve en el taller A.
  const foreignVehicle = await ok(
    other.post('/vehicles', {
      customerId: foreignCustomer.id,
      plate: 'AB059CD',
    }),
    201,
  );
  const open = (browser, receivedAt, customerId = firstOwner.id) =>
    ok(
      browser.post('/work-orders', {
        customerId,
        vehicleId: vehicle.id,
        reportedIssue: 'Revisión general',
        mileage: 10000,
        receivedAt,
      }),
      201,
    );
  const assign = (order, mechanicId) =>
    ok(owner.put(`/work-orders/${order.id}/mechanic`, { mechanicId }));

  // 9/12 a las 23:30 en Argentina es 10/12 en UTC: el filtro por día debe usar la hora local.
  const first = await open(reception, '2026-12-09T23:30:00-03:00');
  await ok(
    owner.put(`/vehicles/${vehicle.id}/ownership`, {
      customerId: secondOwner.id,
    }),
  );
  const second = await open(owner, '2026-12-10T00:30:00-03:00', secondOwner.id);
  await assign(second, ids.mechanic2);
  const foreignOrder = await ok(
    other.post('/work-orders', {
      customerId: foreignCustomer.id,
      vehicleId: foreignVehicle.id,
      reportedIssue: 'Ajena',
      mileage: 1,
      receivedAt: '2026-11-01T10:00:00-03:00',
    }),
    201,
  );

  await t.test(
    'HIS-02 · el historial del cliente conserva sus OT tras vender el vehículo y sus presupuestos',
    async () => {
      const estimate = await ok(
        owner.post('/estimates', {
          customerId: firstOwner.id,
          vehicleId: vehicle.id,
        }),
        201,
      );
      await ok(
        owner.post('/estimates', {
          contact: { name: 'Contacto suelto', phone: '0000-5909' },
        }),
        201,
      );
      const route = `/customers/${firstOwner.id}/history`;
      const history = await ok(reception.get(route));
      assert.deepEqual(history.workOrders, {
        status: 'available',
        items: [
          {
            id: first.id,
            number: first.number,
            status: 'RECEIVED',
            date: first.receivedAt,
            vehicle: { plate: 'AB059CD', brand: null, model: null },
          },
        ],
      });
      assert.deepEqual(history.estimates, {
        status: 'available',
        items: [
          {
            id: estimate.id,
            number: estimate.number,
            status: 'DRAFT',
            date: estimate.createdAt,
            amount: '0.00',
            vehicle: { plate: 'AB059CD', brand: null, model: null },
          },
        ],
      });
      // El nuevo titular solo ve su propia OT.
      const buyer = await ok(owner.get(`/customers/${secondOwner.id}/history`));
      assert.deepEqual(
        buyer.workOrders.items.map(({ id }) => id),
        [second.id],
      );
      assert.deepEqual(buyer.estimates, { status: 'available', items: [] });
      // El Mecánico no ve presupuestos ni la OT asignada a otro mecánico.
      const forMechanic = await ok(
        mechanic.get(`/customers/${secondOwner.id}/history`),
      );
      assert.deepEqual(forMechanic.workOrders, {
        status: 'available',
        items: [],
      });
      assert.deepEqual(forMechanic.estimates, { status: 'restricted' });
      assert.equal((await other.get(route)).status, 404);
      const foreign = await ok(
        other.get(`/customers/${foreignCustomer.id}/history`),
      );
      assert.deepEqual(
        foreign.workOrders.items.map(({ id }) => id),
        [foreignOrder.id],
      );
    },
  );

  await t.test(
    'HIS-02 · el historial del vehículo lista sus OT reales, también las del titular anterior',
    async () => {
      const route = `/vehicles/${vehicle.id}/history`;
      const expected = (order, customerId) => ({
        id: order.id,
        number: order.number,
        status: 'RECEIVED',
        customerId,
        receivedAt: order.receivedAt,
        mileage: 10000,
      });
      assert.deepEqual(await ok(owner.get(route)), {
        vehicleId: vehicle.id,
        workOrders: {
          status: 'available',
          items: [
            expected(second, secondOwner.id),
            expected(first, firstOwner.id),
          ],
        },
      });
      // El Mecánico no ve la OT asignada a otro mecánico, igual que en el tablero.
      const visible = await ok(mechanic.get(route));
      assert.deepEqual(
        visible.workOrders.items.map(({ id }) => id),
        [first.id],
      );
      assert.equal((await other.get(route)).status, 404);
      assert.equal((await new Browser(api).get(route)).status, 401);
    },
  );

  await t.test(
    'HIS-03 · cada cambio de estado expone el estado anterior, el nuevo, la fecha y el autor',
    async () => {
      const current = await ok(owner.get(`/work-orders/${first.id}`));
      await ok(
        mechanic.post(`/work-orders/${first.id}/status`, {
          expectedStatus: 'RECEIVED',
          expectedStatusVersion: current.statusVersion,
          status: 'IN_DIAGNOSIS',
        }),
      );
      const history = await ok(owner.get(`/work-orders/${first.id}/history`));
      const last = history.at(-1);
      assert.equal(last.fromStatus, 'RECEIVED');
      assert.equal(last.toStatus, 'IN_DIAGNOSIS');
      assert.deepEqual(last.user, { id: ids.mechanic, name: 'Mecánico Uno' });
      assert.ok(Date.parse(last.createdAt));
    },
  );

  await t.test(
    'HIS-05 · los filtros de fecha de ingreso, estado y mecánico se combinan',
    async () => {
      const list = async (browser, query) =>
        (await ok(browser.get(`/work-orders?${query}`))).items.map(
          ({ id }) => id,
        );
      // Fecha de calendario: día completo en hora argentina.
      assert.deepEqual(
        await list(owner, 'receivedFrom=2026-12-09&receivedTo=2026-12-09'),
        [first.id],
      );
      assert.deepEqual(
        await list(owner, 'receivedFrom=2026-12-10&receivedTo=2026-12-10'),
        [second.id],
      );
      assert.deepEqual(
        await list(
          owner,
          `receivedFrom=2026-12-09&receivedTo=2026-12-10&status=RECEIVED&mechanicId=${ids.mechanic2}`,
        ),
        [second.id],
      );
      assert.deepEqual(
        await list(
          owner,
          'receivedFrom=2026-12-09&receivedTo=2026-12-10&status=IN_DIAGNOSIS',
        ),
        [first.id],
      );
      assert.deepEqual(
        await list(owner, 'status=RECEIVED&mechanicId=unassigned'),
        [],
      );
      // El filtro no amplía lo que el Mecánico puede ver.
      assert.deepEqual(await list(mechanic, `mechanicId=${ids.mechanic2}`), []);
      const inverted = await owner.get(
        '/work-orders?receivedFrom=2026-12-10&receivedTo=2026-12-09',
      );
      assert.equal(inverted.status, 400);
      assert.ok(inverted.body.fields.receivedTo);
      assert.deepEqual(
        await list(other, 'receivedFrom=2026-12-09&receivedTo=2026-12-10'),
        [],
      );
    },
  );

  await t.test(
    'HIS-01 · la búsqueda global devuelve patente, cliente y OT del taller de la sesión',
    async () => {
      const search = (browser, q) =>
        ok(browser.get(`/search?q=${encodeURIComponent(q)}`));
      const idsOf = ({ items }) => items.map(({ id }) => id);

      const byPlate = await search(owner, 'ab 059');
      assert.deepEqual(idsOf(byPlate.vehicles), [vehicle.id]);
      assert.equal(byPlate.vehicles.truncated, false);
      // Las OT del vehículo encontrado, también las del titular anterior.
      assert.deepEqual(idsOf(byPlate.workOrders), [second.id, first.id]);

      const byCustomer = await search(reception, 'sofía');
      assert.deepEqual(idsOf(byCustomer.customers), [firstOwner.id]);
      // Las OT del cliente encontrado, no las del nuevo titular del vehículo.
      assert.deepEqual(idsOf(byCustomer.workOrders), [first.id]);
      // También por marca y modelo, aunque el listado de Vehículos busque solo patente o VIN.
      const byModel = await ok(
        owner.post('/vehicles', {
          customerId: firstOwner.id,
          plate: 'AE111AA',
          brand: 'Toyota',
          model: 'Hilux',
        }),
        201,
      );
      for (const q of ['hilux', 'TOYOTA hil']) {
        assert.deepEqual(
          idsOf((await search(owner, q)).vehicles),
          [byModel.id],
          q,
        );
      }
      assert.deepEqual(
        idsOf((await search(owner, 'toyota corolla')).vehicles),
        [],
      );
      // Sin tildes ni mayúsculas también encuentra «Sofía Ríos».
      for (const q of ['sofia', 'SOFIA RIOS', 'rios']) {
        assert.deepEqual(
          idsOf((await search(reception, q)).customers),
          [firstOwner.id],
          q,
        );
      }
      // Los comodines de LIKE se buscan literalmente.
      assert.deepEqual(idsOf((await search(reception, '%_')).customers), []);

      const sequence = Number(first.number.replace(/\D/g, ''));
      const prefix = first.number.replace(/[-\d]/g, '');
      for (const q of [
        first.number,
        String(sequence),
        `${prefix}-${sequence}`,
      ]) {
        const found = await search(owner, q);
        assert.ok(idsOf(found.workOrders).includes(first.id), q);
        assert.equal(found.workOrders.items[0].vehicle.plate, 'AB059CD');
      }
      // Una patente con dígitos no se confunde con el correlativo de una OT.
      assert.deepEqual(
        idsOf((await search(owner, `ABC${sequence}`)).workOrders),
        [],
      );

      // Otro taller: sus propios datos, nunca los del taller A.
      const foreign = await search(other, 'AB059CD');
      assert.deepEqual(idsOf(foreign.vehicles), [foreignVehicle.id]);
      assert.deepEqual(idsOf((await search(other, 'Sofía')).customers), [
        foreignCustomer.id,
      ]);
      assert.deepEqual(
        idsOf((await search(other, first.number)).workOrders),
        first.number === foreignOrder.number ? [foreignOrder.id] : [],
      );

      // Buscar por patente no le muestra al Mecánico la OT de otro mecánico.
      assert.deepEqual(idsOf((await search(mechanic, 'AB059CD')).workOrders), [
        first.id,
      ]);
      // El Mecánico encuentra la OT sin asignar, pero no la de otro mecánico.
      assert.deepEqual(
        idsOf((await search(mechanic, first.number)).workOrders),
        [first.id],
      );
      assert.deepEqual(
        idsOf((await search(mechanic, second.number)).workOrders),
        [],
      );
      assert.deepEqual(
        idsOf((await search(mechanic2, second.number)).workOrders),
        [second.id],
      );

      // Un solo carácter se acepta únicamente para el correlativo de una OT.
      assert.equal((await owner.get('/search?q=7')).status, 200);
      const short = await owner.get('/search?q=a');
      assert.equal(short.status, 400);
      assert.ok(short.body.fields.q);
      assert.equal((await owner.get('/search')).status, 400);
      assert.equal((await new Browser(api).get('/search?q=AB059')).status, 401);
    },
  );

  await t.test(
    'HIS-04 · la auditoría se guarda con la operación, no se altera y solo la consulta el Dueño',
    async () => {
      const audit = api.app.get(AuditService);
      const access = {
        workshopId: me.workshop.id,
        userId: ids.owner,
        role: 'OWNER',
      };
      const event = (amount) => ({
        action: 'payment.registered',
        entityType: 'payment',
        entityId: first.id,
        reference: first.number,
        changes: { amount: { from: null, to: amount } },
        details: { method: 'CASH' },
      });

      // Una operación fallida no deja evento.
      await assert.rejects(
        prisma.$transaction(async (tx) => {
          await audit.record(tx, access, event('100.00'));
          throw new Error('falla posterior de la operación');
        }),
        /falla posterior/,
      );
      assert.deepEqual((await ok(owner.get('/audit-events'))).items, []);

      await prisma.$transaction((tx) =>
        audit.record(tx, access, event('100.00')),
      );
      // Fechas distintas: el orden de la página no depende del desempate por id.
      await new Promise((resolve) => setTimeout(resolve, 10));
      await prisma.$transaction((tx) =>
        audit.record(tx, access, event('250.50')),
      );
      const page = await ok(owner.get('/audit-events?limit=1'));
      assert.equal(page.items.length, 1);
      assert.deepEqual(page.items[0].changes, {
        amount: { from: null, to: '250.50' },
      });
      assert.deepEqual(page.items[0].details, { method: 'CASH' });
      assert.deepEqual(page.items[0].user, { id: ids.owner, name: 'Dueña A' });
      assert.equal(page.items[0].reference, first.number);
      const next = await ok(
        owner.get(`/audit-events?limit=1&before=${page.nextCursor}`),
      );
      assert.deepEqual(next.items[0].changes.amount.to, '100.00');
      assert.equal(next.nextCursor, null);

      // Aislamiento y permisos.
      assert.deepEqual((await ok(other.get('/audit-events'))).items, []);
      const foreignCursor = await other.get(
        `/audit-events?before=${page.nextCursor}`,
      );
      assert.equal(foreignCursor.status, 400);
      assert.equal((await reception.get('/audit-events')).status, 403);
      assert.equal((await mechanic.get('/audit-events')).status, 403);

      // Un evento de otro taller no puede atribuirse a un usuario del taller A.
      await assert.rejects(
        prisma.$transaction((tx) =>
          audit.record(
            tx,
            { ...access, workshopId: otherMe.workshop.id },
            event('1'),
          ),
        ),
      );

      // Solo se agrega: no se modifica ni se borra.
      await assert.rejects(
        prisma.$executeRaw`UPDATE evento_auditoria SET referencia = 'X'`,
        /no se modifican ni se borran/,
      );
      await assert.rejects(
        prisma.$executeRaw`DELETE FROM evento_auditoria`,
        /no se modifican ni se borran/,
      );
    },
  );
});
