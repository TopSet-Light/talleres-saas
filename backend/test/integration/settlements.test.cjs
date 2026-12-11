const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { PrismaService } = require('../../dist/database/prisma.service');
const { pdfPages } = require('../pdf-text.cjs');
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
    'El panel se puede consultar antes de registrar órdenes o cobros',
    async () => {
      assert.equal((await new Browser(api).get('/billing')).status, 401);
      assert.equal((await mechanic.get('/billing')).status, 403);
      const panel = await reception.get('/billing');
      assert.equal(panel.status, 200);
      assert.deepEqual(panel.body, { items: [], hasMore: false });
    },
  );

  await t.test(
    'records an advance, freezes the final detail and updates the balance independently of order status',
    async () => {
      const { route, settlement, order } = await orderWithItems(
        owner,
        '0000-4747',
        [service, part],
      );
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
      const available = await reception.get(
        `/billing?q=${order.number}&balance=unsettled`,
      );
      assert.equal(available.status, 200);
      assert.deepEqual(
        available.body.items.map(
          ({ id, total, totalPaid, canRegisterPayment }) => ({
            id,
            total,
            totalPaid,
            canRegisterPayment,
          }),
        ),
        [
          {
            id: order.id,
            total: null,
            totalPaid: '0.00',
            canRegisterPayment: true,
          },
        ],
      );
      assert.deepEqual(
        (await foreign.get(`/billing?q=${order.number}`)).body.items,
        [],
      );
      const beforeReady = await owner.post(`${route}/settlement`, settlement);
      assert.equal(beforeReady.body.code, 'WORK_ORDER_NOT_READY_TO_SETTLE');

      const deposit = payment('100000.00', 'TRANSFER');
      const advance = await post(reception, `${route}/payments`, deposit);
      assert.equal(advance.totalPaid, '100000.00');
      assert.equal(advance.payments[0].type, 'ADVANCE');
      assert.equal(advance.payments[0].method, 'TRANSFER');
      assert.ok(advance.payments[0].createdAt);
      assert.equal(advance.balance, null);
      const cashOnly = await reception.get('/billing?method=CASH');
      assert.equal(cashOnly.status, 200);
      assert.deepEqual(cashOnly.body.items, []);
      const transfers = await reception.get('/billing?method=TRANSFER');
      assert.equal(transfers.status, 200);
      assert.equal(transfers.body.items[0].totalPaid, '100000.00');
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
      const paidOverview = await reception.get(
        '/billing?q=LIQ-0001&balance=paid&sort=oldest&page=1',
      );
      assert.equal(paidOverview.status, 200);
      assert.equal(paidOverview.body.items[0].balance, '0.00');
      assert.equal(paidOverview.body.items[0].canRegisterPayment, false);
      assert.equal((await owner.get(route)).body.status, 'READY_FOR_DELIVERY');
      const last = final.payments.find(({ amount }) => amount === '99999.99');
      const print = await owner.raw(
        'GET',
        `${route}/payments/${last.id}/receipt`,
      );
      assert.equal(print.status, 200);
      const file = Buffer.from(await print.arrayBuffer());
      assert.match(
        file.toString('latin1'),
        /\/MediaBox \[0 0 595\.28 841\.89\]/,
      );
      const [page] = pdfPages(file);
      for (const value of [
        'LIQ-0001',
        'COMPROBANTE · PAGO FINAL',
        'Anticipo aplicado',
        '$ 250.000,00',
        '$ 0,00',
      ]) {
        assert.ok(page.includes(value), value);
      }
      assert.ok(!page.includes('Crédito a favor'));
      const advancePrint = await owner.raw(
        'GET',
        `${route}/payments/${advance.payments[0].id}/receipt`,
      );
      assert.equal(advancePrint.status, 200);
      const [advancePage] = pdfPages(
        Buffer.from(await advancePrint.arrayBuffer()),
      );
      assert.ok(advancePage.includes('Liquidación pendiente.'));
      assert.ok(!advancePage.includes('LIQ-0001'));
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

  await t.test(
    'TS-49 issues private receipts and audits adjustments without replacing the original payment',
    async () => {
      const { route, order, settlement } = await orderWithItems(
        owner,
        '0000-4752',
        [{ ...service, unitPrice: '10.50' }],
      );
      const other = await orderWithItems(owner, '0000-4753', [service]);
      await ready(owner, route);
      await post(owner, `${route}/settlement`, settlement);
      const original = payment('10.50', 'TRANSFER');
      const {
        payments: [recorded],
      } = await post(owner, `${route}/payments`, original);
      await post(owner, `${route}/payments`, original);
      const receipt = `${route}/payments/${recorded.id}/receipt`;
      const adjustment = `${route}/payments/${recorded.id}/adjustments`;
      const refund = {
        type: 'REFUND',
        amount: '2.23',
        reason: '  Devolución parcial  ',
        operationId: randomUUID(),
      };
      assert.equal((await new Browser(api).get(receipt)).status, 401);
      assert.equal(
        (await new Browser(api).post(adjustment, refund)).status,
        401,
      );
      assert.equal((await mechanic.get(receipt)).status, 403);
      assert.equal((await foreign.get(receipt)).status, 404);
      assert.equal(
        (await owner.get(`${other.route}/payments/${recorded.id}/receipt`))
          .status,
        404,
      );
      assert.equal((await reception.post(adjustment, refund)).status, 403);
      assert.equal((await mechanic.post(adjustment, refund)).status, 403);
      assert.equal((await foreign.post(adjustment, refund)).status, 404);
      assert.equal(
        (
          await owner.post(
            `${other.route}/payments/${recorded.id}/adjustments`,
            refund,
          )
        ).status,
        404,
      );
      assert.equal(
        (await owner.post(adjustment, { ...refund, amount: '-1' })).status,
        400,
      );
      assert.equal(
        (await owner.post(adjustment, { ...refund, amount: '0.00' })).status,
        400,
      );
      assert.equal(
        (await owner.post(adjustment, { ...refund, reason: ' ' })).status,
        400,
      );
      assert.equal(
        (await owner.post(adjustment, { ...refund, reason: 'motivo\u0000' }))
          .status,
        400,
      );

      const adjusted = await post(owner, adjustment, refund);
      assert.equal(adjusted.totalPaid, '8.27');
      assert.equal(adjusted.balance, '2.23');
      assert.equal(adjusted.payments[0].amount, '10.50');
      assert.equal(adjusted.payments[0].netAmount, '8.27');
      assert.equal(adjusted.adjustments[0].amount, '-2.23');
      assert.equal(adjusted.adjustments[0].reason, 'Devolución parcial');
      assert.equal(adjusted.adjustments[0].paymentId, recorded.id);
      assert.equal(adjusted.adjustments[0].createdById, recorded.createdById);
      assert.ok(adjusted.adjustments[0].createdAt);
      assert.deepEqual(
        (await post(owner, adjustment, refund)).adjustments,
        adjusted.adjustments,
      );
      assert.equal(
        (await owner.post(adjustment, { ...refund, reason: 'Otro motivo' }))
          .body.code,
        'PAYMENT_ADJUSTMENT_OPERATION_REUSED',
      );

      const pdf = await reception.raw('GET', receipt);
      assert.equal(pdf.status, 200);
      assert.equal(pdf.headers.get('content-type'), 'application/pdf');
      assert.equal(
        pdf.headers.get('content-disposition'),
        `inline; filename="comprobante-${recorded.id}.pdf"`,
      );
      assert.equal(pdf.headers.get('cache-control'), 'private, no-store');
      const pages = pdfPages(Buffer.from(await pdf.arrayBuffer()));
      assert.equal(pages.length, 1);
      const localDate = new Intl.DateTimeFormat('es-AR', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: 'America/Argentina/Buenos_Aires',
        hour12: false,
      }).format(new Date(recorded.createdAt));
      for (const expected of [
        'Liquidación y cobro',
        'Control general del vehículo',
        'Detalle de la reparación',
        'Pagos registrados',
        'Saldo pendiente',
        'Sin validez fiscal',
        order.number,
        recorded.id,
        'Fecha y hora del cobro',
        localDate,
        'Transferencia',
        '$ 10,50',
      ]) {
        assert.ok(pages[0].includes(expected), expected);
      }

      const correct = (amount) => ({
        type: 'CORRECTION',
        amount,
        reason: 'Diferencia de caja',
        operationId: randomUUID(),
      });
      assert.equal(
        (await owner.post(adjustment, correct('2.24'))).body.code,
        'PAYMENT_EXCEEDS_BALANCE',
      );
      assert.equal(
        (await post(owner, adjustment, correct('0.11'))).balance,
        '2.12',
      );
      assert.equal(
        (await post(owner, adjustment, correct('-0.01'))).balance,
        '2.13',
      );
      const reverse = (amount = '5.00') => ({
        ...refund,
        amount,
        operationId: randomUUID(),
      });
      const attempts = await Promise.all([
        owner.post(adjustment, reverse()),
        owner.post(adjustment, reverse()),
      ]);
      assert.deepEqual(attempts.map(({ status }) => status).sort(), [201, 409]);
      assert.equal(
        attempts.find(({ status }) => status === 409).body.code,
        'PAYMENT_ADJUSTMENT_EXCEEDS_PAYMENT',
      );
      const updated = await post(
        reception,
        `${route}/payments`,
        payment('7.13'),
      );
      assert.equal(updated.totalPaid, '10.50');
      assert.equal(updated.balance, '0.00');
      assert.equal(updated.payments.length, 2);
      assert.equal(updated.adjustments.length, 4);

      const auditRoute = `/audit-events?entityType=payment&entityId=${recorded.id}`;
      const audit = await owner.get(auditRoute);
      assert.equal(audit.status, 200, audit.text);
      assert.deepEqual(audit.body.items.map(({ action }) => action).sort(), [
        'payment.corrected',
        'payment.corrected',
        'payment.refunded',
        'payment.refunded',
        'payment.registered',
      ]);
      const event = audit.body.items.find(
        ({ reference }) => reference === adjusted.adjustments[0].id,
      );
      assert.deepEqual(event.changes.amount, { from: '10.50', to: '8.27' });
      assert.equal(event.details.reason, 'Devolución parcial');
      assert.equal(event.user.id, recorded.createdById);
      assert.deepEqual((await foreign.get(auditRoute)).body.items, []);

      await prisma.$executeRaw`ALTER TABLE evento_auditoria ADD CONSTRAINT qa_reject_refund_audit CHECK (accion <> 'payment.refunded') NOT VALID`;
      try {
        assert.equal(
          (await owner.post(adjustment, reverse('1.00'))).status,
          500,
        );
        const afterFailure = (await owner.get(`${route}/billing`)).body;
        assert.equal(afterFailure.balance, '0.00');
        assert.equal(afterFailure.adjustments.length, 4);
      } finally {
        await prisma.$executeRaw`ALTER TABLE evento_auditoria DROP CONSTRAINT qa_reject_refund_audit`;
      }
    },
  );
});
