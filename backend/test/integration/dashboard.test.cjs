const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { PrismaService } = require('../../dist/database/prisma.service');
const {
  Browser,
  inviteAndAccept,
  registerOwner,
  setup,
} = require('./http-helpers.cjs');

const { startApi } = setup('dashboard_http');
const routes = [
  'indicators',
  'pending-deliveries',
  'pending-balances',
  'pending-estimates',
  'low-stock',
];

async function expect(request, status = 200) {
  const response = await request;
  assert.equal(response.status, status, response.text);
  return response.body;
}

const dashboard = (browser, route) => browser.get(`/dashboard/${route}`);
const post = (browser, route, body) => expect(browser.post(route, body), 201);

async function registerVehicle(browser, plate) {
  const customer = await post(browser, '/customers', { phone: '0000-0055' });
  return post(browser, '/vehicles', { customerId: customer.id, plate });
}

const openOrder = (browser, vehicle) =>
  post(browser, '/work-orders', {
    customerId: vehicle.customerId,
    vehicleId: vehicle.id,
    mileage: 1000,
    reportedIssue: 'Reporte ficticio',
  });

async function advanceOrder(browser, order, statuses) {
  let expectedStatus = 'RECEIVED';
  for (const [expectedStatusVersion, status] of statuses.entries()) {
    await expect(
      browser.post(`/work-orders/${order.id}/status`, {
        status,
        expectedStatus,
        expectedStatusVersion,
      }),
    );
    expectedStatus = status;
  }
}

async function sendEstimate(browser, contactName) {
  const estimate = await post(browser, '/estimates', {
    contact: { name: contactName },
  });
  const route = `/estimates/${estimate.id}`;
  await post(browser, `${route}/items`, {
    type: 'LABOR',
    description: 'Servicio ficticio',
    quantity: '1',
    unitPrice: '10',
  });
  return expect(browser.post(`${route}/send`));
}

const countsByStatus = ({
  RECEIVED = 0,
  READY_FOR_DELIVERY = 0,
  DELIVERED = 0,
  CANCELLED = 0,
} = {}) => [
  { status: 'RECEIVED', count: RECEIVED },
  { status: 'IN_DIAGNOSIS', count: 0 },
  { status: 'AWAITING_APPROVAL', count: 0 },
  { status: 'IN_REPAIR', count: 0 },
  { status: 'IN_TESTING', count: 0 },
  { status: 'READY_FOR_DELIVERY', count: READY_FOR_DELIVERY },
  { status: 'DELIVERED', count: DELIVERED },
  { status: 'CANCELLED', count: CANCELLED },
];

test('TS-55 · Dashboard con PostgreSQL y dos talleres', async (t) => {
  const api = await startApi();
  t.after(() => api.app.close());
  const prisma = api.app.get(PrismaService);
  const { browser: owner } = await registerOwner(api, {
    workshopName: 'Taller Dashboard A',
    ownerName: 'Dueña A',
    email: 'dashboard-a@example.test',
  });
  const { browser: other } = await registerOwner(api, {
    workshopName: 'Taller Dashboard B',
    ownerName: 'Dueño B',
    email: 'dashboard-b@example.test',
  });
  const reception = await inviteAndAccept(api, owner, {
    role: 'RECEPTION',
    name: 'Recepción A',
    email: 'dashboard-reception@example.test',
  });
  const mechanic = await inviteAndAccept(api, owner, {
    role: 'MECHANIC',
    name: 'Mecánico A',
    email: 'dashboard-mechanic@example.test',
  });
  const anotherMechanic = await inviteAndAccept(api, owner, {
    role: 'MECHANIC',
    name: 'Mecánico B',
    email: 'dashboard-mechanic-2@example.test',
  });

  await t.test('requiere sesión y devuelve ceros y listas vacías', async () => {
    for (const route of routes) {
      await expect(dashboard(new Browser(api), route), 401);
    }
    const response = await dashboard(reception, 'indicators');
    assert.equal(response.status, 200, response.text);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(response.body, {
      vehiclesInWorkshop: 0,
      workOrdersByStatus: countsByStatus(),
    });
    for (const route of [
      'pending-deliveries',
      'pending-estimates',
      'low-stock',
    ]) {
      assert.deepEqual(await expect(dashboard(reception, route)), {
        items: [],
      });
    }
    assert.deepEqual(await expect(dashboard(reception, 'pending-balances')), {
      items: [],
      hasMore: false,
      total: 0,
      summary: { pending: '0.00', today: '0.00', ready: 0, paid: 0 },
    });
  });

  const vehicle = await registerVehicle(owner, 'AA055AA');
  const delivery = await openOrder(owner, vehicle);
  const assignedToMechanic = await openOrder(owner, vehicle);
  const hidden = await openOrder(
    owner,
    await registerVehicle(owner, 'AB055AB'),
  );
  const delivered = await openOrder(
    owner,
    await registerVehicle(owner, 'AC055AC'),
  );
  const cancelled = await openOrder(
    owner,
    await registerVehicle(owner, 'AD055AD'),
  );
  const otherVehicle = await registerVehicle(other, 'AE055AE');
  const otherDelivery = await openOrder(other, otherVehicle);
  const items = new Map();
  for (const [browser, order] of [
    [owner, delivered],
    [owner, hidden],
    [other, otherDelivery],
  ]) {
    const item = await post(browser, `/work-orders/${order.id}/items`, {
      operationId: randomUUID(),
      type: 'SERVICE',
      description: 'Mano de obra ficticia',
      quantity: '1',
    });
    items.set(order.id, item.id);
  }
  const ready = ['IN_DIAGNOSIS', 'IN_REPAIR', 'READY_FOR_DELIVERY'];
  for (const [browser, order] of [
    [owner, delivery],
    [owner, hidden],
    [other, otherDelivery],
  ]) {
    await advanceOrder(browser, order, ready);
  }
  await advanceOrder(owner, delivered, [...ready, 'DELIVERED']);
  await expect(
    owner.post(`/work-orders/${cancelled.id}/status`, {
      status: 'CANCELLED',
      expectedStatus: 'RECEIVED',
      expectedStatusVersion: 0,
      note: 'Retiro ficticio',
    }),
  );
  for (const [order, assignee] of [
    [assignedToMechanic, mechanic],
    [hidden, anotherMechanic],
  ]) {
    const { user } = await expect(assignee.get('/auth/me'));
    await expect(
      owner.put(`/work-orders/${order.id}/mechanic`, { mechanicId: user.id }),
    );
  }

  await t.test(
    'cuenta vehículos únicos, agrupa todas las OT visibles y aísla las entregas',
    async () => {
      const indicators = {
        vehiclesInWorkshop: 2,
        workOrdersByStatus: countsByStatus({
          RECEIVED: 1,
          READY_FOR_DELIVERY: 2,
          DELIVERED: 1,
          CANCELLED: 1,
        }),
      };
      assert.deepEqual(
        await expect(dashboard(owner, 'indicators')),
        indicators,
      );
      assert.deepEqual(
        await expect(dashboard(reception, 'indicators')),
        indicators,
      );
      assert.deepEqual(await expect(dashboard(mechanic, 'indicators')), {
        vehiclesInWorkshop: 1,
        workOrdersByStatus: countsByStatus({
          RECEIVED: 1,
          READY_FOR_DELIVERY: 1,
          DELIVERED: 1,
          CANCELLED: 1,
        }),
      });
      assert.deepEqual(await expect(dashboard(other, 'indicators')), {
        vehiclesInWorkshop: 1,
        workOrdersByStatus: countsByStatus({ READY_FOR_DELIVERY: 1 }),
      });
      const pending = await expect(dashboard(reception, 'pending-deliveries'));
      assert.deepEqual(
        pending.items.map(({ id }) => id),
        [delivery.id, hidden.id],
      );
      assert.equal(pending.items[0].number, delivery.number);
      assert.equal(pending.items[0].vehicle.id, vehicle.id);
      assert.equal(pending.items[0].vehicle.plate, vehicle.plate);
      const otherPending = await expect(dashboard(other, 'pending-deliveries'));
      assert.deepEqual(
        otherPending.items.map(({ id }) => id),
        [otherDelivery.id],
      );
      assert.equal(otherPending.items[0].vehicle.id, otherVehicle.id);
      await expect(dashboard(mechanic, 'pending-deliveries'), 403);
    },
  );

  await t.test(
    'reusa los saldos con anticipos y devoluciones, incluso para OT entregadas',
    async () => {
      async function settle(browser, order, amountPaid) {
        const route = `/work-orders/${order.id}`;
        const payment = await post(browser, `${route}/payments`, {
          operationId: randomUUID(),
          method: 'CASH',
          amount: amountPaid,
        });
        await post(browser, `${route}/settlement`, {
          items: [
            { workOrderItemId: items.get(order.id), unitPrice: '100.50' },
          ],
        });
        return payment.payments[0].id;
      }
      const paymentId = await settle(owner, delivered, '40.25');
      await settle(owner, hidden, '100.50');
      await settle(other, otherDelivery, '20');
      const refund = await post(
        owner,
        `/work-orders/${delivered.id}/payments/${paymentId}/adjustments`,
        {
          operationId: randomUUID(),
          type: 'REFUND',
          amount: '5.10',
          reason: 'Devolución ficticia',
        },
      );
      const pending = await expect(dashboard(reception, 'pending-balances'));
      assert.deepEqual(
        pending,
        await expect(reception.get('/billing?balance=pending')),
      );
      assert.deepEqual(
        pending.items.map(({ id, balance }) => [id, balance]),
        [[delivered.id, '65.35']],
      );
      assert.equal(pending.items[0].balance, refund.balance);
      assert.equal(pending.summary.pending, '65.35');
      assert.equal(pending.summary.today, '135.65');
      const active = await expect(
        reception.get('/work-orders?view=board&page=1'),
      );
      const history = await expect(
        reception.get('/work-orders?view=history&page=1&period=all'),
      );
      for (const order of [delivered, cancelled]) {
        assert.ok(!active.items.some((o) => o.id === order.id));
        assert.ok(history.items.some((o) => o.id === order.id && o.closedAt));
      }
      const otherPending = await expect(dashboard(other, 'pending-balances'));
      assert.deepEqual(
        otherPending.items.map(({ id, balance }) => [id, balance]),
        [[otherDelivery.id, '80.50']],
      );
      await expect(dashboard(reception, 'pending-balances?page=0'), 400);
      assert.deepEqual(
        await expect(dashboard(reception, 'pending-balances?page=2')),
        {
          items: [],
          hasMore: false,
          total: 1,
          summary: pending.summary,
        },
      );
      await expect(dashboard(mechanic, 'pending-balances'), 403);
    },
  );

  await t.test(
    'lista presupuestos enviados con o sin vigencia, del taller autenticado',
    async () => {
      const sent = await sendEstimate(owner, 'Contacto pendiente');
      const expired = await sendEstimate(owner, 'Contacto vencido');
      // Simula el paso del tiempo en el esquema descartable, como en las pruebas de PRE-06.
      await prisma.$transaction([
        prisma.$executeRaw`ALTER TABLE presupuesto DISABLE TRIGGER presupuesto_transiciones`,
        prisma.estimate.update({
          where: { id: expired.id },
          data: { validUntil: new Date('2020-01-01') },
        }),
        prisma.$executeRaw`ALTER TABLE presupuesto ENABLE TRIGGER presupuesto_transiciones`,
      ]);
      const accepted = await sendEstimate(owner, 'Contacto que aceptó');
      await expect(
        owner.post(`/estimates/${accepted.id}/accept`, { version: 1 }),
      );
      const rejected = await sendEstimate(owner, 'Contacto que rechazó');
      await expect(owner.post(`/estimates/${rejected.id}/reject`));
      await post(owner, '/estimates', {
        contact: { name: 'Contacto de borrador' },
      });
      const foreign = await sendEstimate(other, 'Contacto del otro taller');
      const pending = await expect(dashboard(reception, 'pending-estimates'));
      assert.deepEqual(
        pending.items.map(({ id }) => id),
        [sent.id, expired.id],
      );
      assert.equal(pending.items[0].number, sent.number);
      assert.equal(pending.items[0].contactName, 'Contacto pendiente');
      assert.equal(pending.items[1].validUntil, '2020-01-01');
      const otherPending = await expect(dashboard(other, 'pending-estimates'));
      assert.deepEqual(
        otherPending.items.map(({ id }) => id),
        [foreign.id],
      );
      await expect(dashboard(mechanic, 'pending-estimates'), 403);
    },
  );

  await t.test(
    'reusa stock bajo, incluye el mínimo exacto y omite precios',
    async () => {
      const product = (browser, code, minimumStock) =>
        post(browser, '/products', {
          code,
          name: 'Filtro ficticio',
          minimumStock,
          cost: '5.25',
          salePrice: '10',
        });
      const below = await product(owner, 'A-BAJO', '2');
      const equal = await product(owner, 'B-IGUAL', '2');
      const above = await product(owner, 'C-ALTO', '2');
      const foreign = await product(other, 'D-AJENO', '0');
      for (const [item, quantity] of [
        [equal, '2'],
        [above, '2.001'],
      ]) {
        await post(owner, `/products/${item.id}/stock-entries`, {
          operationId: randomUUID(),
          quantity,
          reason: 'Ingreso ficticio',
        });
      }
      const pending = await expect(dashboard(reception, 'low-stock'));
      assert.deepEqual(
        pending.items.map(({ id }) => id),
        [below.id, equal.id],
      );
      assert.deepEqual(
        pending.items,
        (await expect(reception.get('/products/low-stock'))).map(
          ({ id, code, name, currentStock, minimumStock }) => ({
            id,
            code,
            name,
            currentStock,
            minimumStock,
          }),
        ),
      );
      assert.deepEqual(await expect(dashboard(mechanic, 'low-stock')), pending);
      const otherPending = await expect(dashboard(other, 'low-stock'));
      assert.deepEqual(
        otherPending.items.map(({ id, currentStock }) => [id, currentStock]),
        [[foreign.id, '0']],
      );
    },
  );

  await t.test(
    'TS-74 · oculta las etapas que el taller quitó en Configuración',
    async () => {
      const settings = await expect(other.get('/work-orders/settings'));
      await expect(
        other.put('/work-orders/settings', {
          version: settings.version,
          disabled: ['IN_TESTING'],
          labels: settings.points.map(({ label }) => label),
        }),
      );
      const statuses = async (browser) =>
        (await expect(dashboard(browser, 'indicators'))).workOrdersByStatus.map(
          ({ status }) => status,
        );
      const all = countsByStatus().map(({ status }) => status);
      assert.deepEqual(
        await statuses(other),
        all.filter((status) => status !== 'IN_TESTING'),
      );
      // La configuración es por taller: el otro taller conserva todas las etapas.
      assert.deepEqual(await statuses(reception), all);
    },
  );
});
