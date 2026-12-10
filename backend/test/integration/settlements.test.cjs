const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { PrismaService } = require('../../dist/database/prisma.service');
const {
  setup,
  Browser,
  registerOwner,
  inviteAndAccept,
} = require('./http-helpers.cjs');

const { startApi } = setup('settlements_http');

async function post(browser, path, body) {
  const result = await browser.post(path, body);
  assert.equal(result.status, 201, result.text);
  return result.body;
}

function payment(amount, method = 'CASH') {
  return { operationId: randomUUID(), amount, method };
}

test('TS-47 settles orders and records payments in PostgreSQL across two workshops', async (t) => {
  const api = await startApi();
  t.after(() => api.app.close());
  const prisma = api.app.get(PrismaService);
  const { browser: owner, me } = await registerOwner(api, {
    workshopName: 'Taller ficticio A',
    ownerName: 'Dueño A',
    email: 'settlements-a@example.test',
  });
  const { browser: foreign } = await registerOwner(api, {
    workshopName: 'Taller ficticio B',
    ownerName: 'Dueño B',
    email: 'settlements-b@example.test',
  });
  const reception = await inviteAndAccept(api, owner, {
    name: 'Recepción ficticia',
    email: 'settlements-reception@example.test',
    role: 'RECEPTION',
  });
  const mechanic = await inviteAndAccept(api, owner, {
    name: 'Mecánico ficticio',
    email: 'settlements-mechanic@example.test',
    role: 'MECHANIC',
  });

  async function orderWithItems(browser, phone, items) {
    const customer = await post(browser, '/customers', { phone });
    const vehicle = await post(browser, '/vehicles', {
      customerId: customer.id,
    });
    const order = await post(browser, '/work-orders', {
      customerId: customer.id,
      vehicleId: vehicle.id,
      mileage: 1000,
      reportedIssue: 'Reporte de prueba',
    });
    const route = `/work-orders/${order.id}`;
    const prices = [];
    for (const { unitPrice, ...item } of items) {
      const saved = await post(browser, `${route}/items`, {
        ...item,
        operationId: randomUUID(),
      });
      prices.push({ workOrderItemId: saved.id, unitPrice });
    }
    return { route, order, settlement: { items: prices } };
  }

  async function ready(browser, route) {
    let expectedStatus = 'RECEIVED';
    let expectedStatusVersion = 0;
    for (const status of ['IN_DIAGNOSIS', 'IN_REPAIR', 'READY_FOR_DELIVERY']) {
      const response = await browser.post(`${route}/status`, {
        status,
        expectedStatus,
        expectedStatusVersion,
      });
      assert.equal(response.status, 200, response.text);
      expectedStatus = status;
      expectedStatusVersion++;
    }
  }

  const service = {
    type: 'SERVICE',
    description: 'Mano de obra de prueba',
    quantity: '1',
    unitPrice: '150000',
  };
  const part = {
    type: 'PART',
    description: 'Repuesto de prueba',
    quantity: '2',
    unitPrice: '50000',
  };

  await t.test(
    'records an advance, freezes the final detail and updates the balance independently of order status',
    async () => {
      const { route, settlement } = await orderWithItems(owner, '0000-4747', [
        service,
        part,
      ]);
      assert.equal(
        (await new Browser(api).get(`${route}/billing`)).status,
        401,
      );
      assert.equal((await mechanic.get(`${route}/billing`)).status, 403);
      assert.equal(
        (await mechanic.post(`${route}/payments`, payment('1'))).status,
        403,
      );
      assert.equal((await foreign.get(`${route}/billing`)).status, 404);
      assert.equal(
        (await foreign.post(`${route}/settlement`, settlement)).status,
        404,
      );
      assert.equal(
        (await foreign.post(`${route}/payments`, payment('1'))).status,
        404,
      );
      const empty = await owner.get(`${route}/billing`);
      assert.equal(empty.body.settlement, null);
      assert.deepEqual(empty.body.payments, []);
      assert.equal(empty.body.balance, null);
      const beforeReady = await owner.post(`${route}/settlement`, settlement);
      assert.equal(beforeReady.body.code, 'WORK_ORDER_NOT_READY_TO_SETTLE');

      const deposit = payment('100000.00', 'TRANSFER');
      const advance = await post(reception, `${route}/payments`, deposit);
      assert.equal(advance.totalPaid, '100000.00');
      assert.equal(advance.payments[0].type, 'ADVANCE');
      assert.equal(advance.payments[0].method, 'TRANSFER');
      assert.ok(advance.payments[0].createdAt);
      assert.equal(advance.balance, null);
      assert.equal(
        (await owner.post(`${route}/payments`, { ...deposit, amount: '2' }))
          .body.code,
        'PAYMENT_OPERATION_REUSED',
      );
      assert.equal(
        (await owner.post(`${route}/payments`, payment('0.00'))).status,
        400,
      );
      assert.equal(
        (await owner.post(`${route}/payments`, payment('1.001'))).status,
        400,
      );
      assert.equal(
        (
          await owner.post(`${route}/payments`, payment('1000'), {
            origin: 'https://otro.example.test',
          })
        ).status,
        403,
      );

      await ready(owner, route);
      assert.equal(
        (
          await owner.post(`${route}/settlement`, {
            items: settlement.items.slice(0, 1),
          })
        ).status,
        400,
      );
      const results = await Promise.all([
        post(owner, `${route}/settlement`, settlement),
        post(reception, `${route}/settlement`, settlement),
      ]);
      assert.equal(results[0].settlement.id, results[1].settlement.id);
      assert.equal(results[0].settlement.number, 'LIQ-0001');
      assert.equal(results[0].settlement.total, '250000.00');
      assert.equal(results[0].balance, '150000.00');
      assert.deepEqual(
        results[0].settlement.items
          .map(({ type, quantity, unitPrice, amount }) => [
            type,
            quantity,
            unitPrice,
            amount,
          ])
          .sort(),
        [
          ['PART', '2', '50000.00', '100000.00'],
          ['SERVICE', '1', '150000.00', '150000.00'],
        ],
      );

      const partial = payment('50000.01');
      const receipts = await Promise.all([
        post(owner, `${route}/payments`, partial),
        post(reception, `${route}/payments`, partial),
      ]);
      for (const receipt of receipts) {
        assert.equal(receipt.balance, '99999.99');
        assert.equal(receipt.payments.length, 2);
        assert.ok(
          receipt.payments.some(
            (entry) =>
              entry.type === 'PAYMENT' &&
              entry.method === 'CASH' &&
              entry.amount === '50000.01',
          ),
        );
      }
      const concurrent = await Promise.all([
        owner.post(`${route}/payments`, payment('99999.99')),
        reception.post(`${route}/payments`, payment('99999.99')),
      ]);
      assert.deepEqual(
        concurrent.map(({ status }) => status).sort(),
        [201, 409],
      );
      const final = (await owner.get(`${route}/billing`)).body;
      assert.equal(final.balance, '0.00');
      assert.equal(final.totalPaid, '250000.00');
      assert.equal(final.payments.length, 3);
      assert.equal(final.canRegisterPayment, false);
      assert.equal((await owner.get(route)).body.status, 'READY_FOR_DELIVERY');
    },
  );

  await t.test(
    'assigns separate sequences and keeps excess advances visible with exact rounding',
    async () => {
      const small = { ...service, quantity: '0.5', unitPrice: '0.05' };
      const first = await orderWithItems(owner, '0000-4748', [small]);
      const second = await orderWithItems(owner, '0000-4749', [small]);
      const other = await orderWithItems(foreign, '0000-4750', [small]);
      await post(owner, `${first.route}/payments`, payment('0.04'));
      await ready(owner, first.route);
      await ready(owner, second.route);
      await ready(foreign, other.route);
      const [one, two, three] = await Promise.all([
        post(owner, `${first.route}/settlement`, first.settlement),
        post(reception, `${second.route}/settlement`, second.settlement),
        post(foreign, `${other.route}/settlement`, other.settlement),
      ]);
      assert.deepEqual([one.settlement.number, two.settlement.number].sort(), [
        'LIQ-0002',
        'LIQ-0003',
      ]);
      assert.equal(three.settlement.number, 'LIQ-0001');
      assert.equal(one.settlement.total, '0.03');
      assert.equal(one.balance, '0.00');
      assert.equal(one.credit, '0.01');
    },
  );

  await t.test(
    'rolls back a late settlement write failure and preserves the sequence',
    async () => {
      const order = await orderWithItems(owner, '0000-4751', [service]);
      await ready(owner, order.route);
      const workshopId = me.workshop.id;
      const key = { workshopId_kind: { workshopId, kind: 'SETTLEMENT' } };
      const counter = await prisma.documentNumbering.findUniqueOrThrow({
        where: key,
      });
      await prisma.$executeRaw`ALTER TABLE item_liquidacion ADD CONSTRAINT qa_force_rollback CHECK (importe < 0) NOT VALID`;
      try {
        const failure = await owner.post(
          `${order.route}/settlement`,
          order.settlement,
        );
        assert.equal(failure.status, 500);
        assert.equal(
          (await owner.get(`${order.route}/billing`)).body.settlement,
          null,
        );
        const after = await prisma.documentNumbering.findUniqueOrThrow({
          where: key,
        });
        assert.equal(after.next, counter.next);
      } finally {
        await prisma.$executeRaw`ALTER TABLE item_liquidacion DROP CONSTRAINT qa_force_rollback`;
      }
      const saved = await post(
        owner,
        `${order.route}/settlement`,
        order.settlement,
      );
      assert.equal(saved.settlement.number, 'LIQ-0004');
    },
  );
});
