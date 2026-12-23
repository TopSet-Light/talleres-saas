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

  async function orderWithItems(browser, phone, items, vehicleData = {}) {
    const customer = await post(browser, '/customers', { phone });
    const vehicle = await post(browser, '/vehicles', {
      customerId: customer.id,
      ...vehicleData,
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
      assert.deepEqual(panel.body, {
        items: [],
        hasMore: false,
        total: 0,
        summary: { pending: '0.00', today: '0.00', ready: 0, paid: 0 },
      });
      assert.equal((await reception.get('/billing?limit=99')).status, 400);
    },
  );

  await t.test(
    'records an advance, freezes the final detail and updates the balance independently of order status',
    async () => {
      const { route, settlement, order } = await orderWithItems(
        owner,
        '0000-4747',
        [service, part],
        { brand: 'Fiat', model: 'Cronos', plate: 'AB123CD' },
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
      assert.equal(empty.body.contact.receivedAt, order.receivedAt);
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
      assert.equal(available.body.items[0].canSettle, true);
      assert.equal(available.body.items[0].vehicleName, 'Fiat Cronos');
      assert.equal(available.body.items[0].vehiclePlate, 'AB123CD');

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
      const hidden = (await reception.get('/billing?method=CASH&limit=10'))
        .body;
      assert.equal(hidden.total, 0);
      assert.deepEqual(hidden.summary, {
        pending: '0.00',
        today: '100000.00',
        ready: 1,
        paid: 0,
      });
      assert.equal((await foreign.get('/billing')).body.summary.today, '0.00');
      assert.equal(
        (await reception.get('/billing')).body.items[0].canSettle,
        true,
      );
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
      const beyond = (await owner.get('/billing?limit=10&page=2')).body;
      assert.deepEqual(beyond.items, []);
      assert.equal(beyond.total, 1);
      assert.deepEqual(beyond.summary, {
        pending: '150000.00',
        today: '100000.00',
        ready: 0,
        paid: 0,
      });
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
      // Un anticipo anterior al comienzo del día argentino sigue descontando del saldo.
      await prisma.$executeRaw`UPDATE cobro_ot SET created_at =
        date_trunc('day', CURRENT_TIMESTAMP, 'America/Argentina/Buenos_Aires') - interval '1 millisecond'
        WHERE id = ${advance.payments[0].id}::uuid`;
      const today = (await reception.get('/billing')).body;
      assert.equal(today.summary.today, '150000.00');
      assert.equal(today.items[0].balance, '0.00');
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
      assert.ok(!pages[0].includes('Control general del vehículo'));
      const localDate = new Intl.DateTimeFormat('es-AR', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: 'America/Argentina/Buenos_Aires',
        hour12: false,
      }).format(new Date(recorded.createdAt));
      for (const expected of [
        'Liquidación y cobro',
        'COB-',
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
  await t.test(
    'TS-71 liquida sin ítems y descuenta anticipos sin alterar la OT entregada',
    async () => {
      const { route, order } = await orderWithItems(owner, '0000-4781', []);
      const path = route + '/settlement/manual';
      const body = { description: 'Trabajo de prueba', total: '150.25' };
      assert.equal((await owner.get(route + '/billing')).body.canSettle, true);
      assert.equal((await mechanic.post(path, body)).status, 403);
      assert.equal((await foreign.post(path, body)).status, 404);
      await ready(owner, route);
      assert.equal(
        (await reception.get('/billing?q=' + order.number)).body.items[0]
          .canSettle,
        true,
      );
      await post(owner, route + '/payments', payment('50'));
      assert.equal(
        (
          await owner.post(route + '/status', {
            status: 'DELIVERED',
            expectedStatus: 'READY_FOR_DELIVERY',
            expectedStatusVersion: 3,
          })
        ).status,
        200,
      );
      for (const invalid of [
        { description: ' ' },
        { total: '0' },
        { total: '-1' },
        { total: '1.234' },
      ]) {
        assert.equal(
          (await owner.post(path, { ...body, ...invalid })).status,
          400,
        );
      }
      const [a, b] = await Promise.all([
        post(owner, path, body),
        post(reception, path, body),
      ]);
      assert.equal(a.settlement.id, b.settlement.id);
      assert.equal(a.balance, '100.25');
      assert.equal(a.settlement.manualDescription, body.description);
      const unexpected = await owner.post(route + '/payments', {
        ...payment(a.balance),
        breakdown: {
          concepts: [
            {
              type: 'LABOR',
              description: 'Otro concepto',
              quantity: '1',
              unitPrice: body.total,
            },
          ],
        },
      });
      assert.equal(unexpected.status, 400);
      assert.equal(
        (await owner.post(path, { ...body, total: '180' })).status,
        409,
      );
      const paid = await post(
        reception,
        route + '/payments',
        payment(a.balance),
      );
      assert.equal(paid.balance, '0.00');
      const receipt = await owner.raw(
        'GET',
        route + '/payments/' + paid.payments[0].id + '/receipt',
      );
      assert.equal(receipt.status, 200);
      assert.ok(
        pdfPages(Buffer.from(await receipt.arrayBuffer()))[0].includes(
          body.description,
        ),
      );
      const unchanged = (await owner.get(route)).body;
      assert.equal(unchanged.status, 'DELIVERED');
      assert.deepEqual(unchanged.items, []);
      const active = await orderWithItems(owner, '0000-4782', [service]);
      await ready(owner, active.route);
      assert.equal(
        (await owner.post(active.route + '/settlement/manual', body)).status,
        400,
      );
      const quick = active.route + '/settlement/quick';
      assert.equal((await mechanic.post(quick, { total: '150' })).status, 403);
      assert.equal((await foreign.post(quick, { total: '150' })).status, 404);
      assert.equal((await owner.post(quick, { total: '0' })).status, 400);
      await post(owner, active.route + '/payments', payment('20.00'));
      const [first, second] = await Promise.all([
        post(owner, quick, { total: '150.25' }),
        post(reception, quick, { total: '150.25' }),
      ]);
      assert.equal(first.settlement.id, second.settlement.id);
      assert.equal(first.balance, '130.25');
      assert.equal(first.payments.length, 1);
      assert.equal((await owner.get(active.route)).body.items.length, 1);
      assert.equal((await owner.post(quick, { total: '151' })).status, 409);
      const readyOrder = await orderWithItems(owner, '0000-4783', []);
      await ready(owner, readyOrder.route);
      await post(owner, readyOrder.route + '/payments', payment('200'));
      const credit = await post(
        owner,
        readyOrder.route + '/settlement/manual',
        body,
      );
      assert.equal(credit.credit, '49.75');
      assert.equal(credit.canRegisterPayment, false);
    },
  );
  await t.test(
    'TS-71 cobro en ingreso y complementarias independientes del estado, sin alterar comprobantes',
    async () => {
      const { route, order, settlement } = await orderWithItems(
        owner,
        '0000-4791',
        [{ ...service, unitPrice: '100000' }],
      );
      const path = route + '/settlement/supplements';
      const extra = {
        description: 'Trabajo adicional',
        total: '30000.00',
        expectedCount: 0,
        operationId: randomUUID(),
      };
      assert.equal((await owner.post(path, extra)).status, 409);
      await post(reception, route + '/settlement', settlement);
      const original = await post(
        reception,
        route + '/payments',
        payment('100000'),
      );
      assert.equal(original.balance, '0.00');
      assert.equal((await owner.get(route)).body.status, 'RECEIVED');
      const receipt = async (id) => {
        const res = await owner.raw(
          'GET',
          route + '/payments/' + id + '/receipt',
        );
        return pdfPages(Buffer.from(await res.arrayBuffer())).join(' ');
      };
      const first = await receipt(original.payments[0].id);
      const before = (await owner.get('/billing')).body.summary;
      assert.equal((await foreign.post(path, extra)).status, 404);
      assert.equal((await mechanic.post(path, extra)).status, 403);
      assert.equal(
        (await owner.post(path, { ...extra, total: '-1' })).status,
        400,
      );
      const [a, b] = await Promise.all([
        post(owner, path, extra),
        post(reception, path, extra),
      ]);
      assert.equal(a.settlement.supplements.length, 1);
      assert.equal(
        a.settlement.supplements[0].number,
        b.settlement.supplements[0].number,
      );
      assert.equal(a.settlement.total, '100000.00');
      assert.equal(a.total, '130000.00');
      assert.equal(a.balance, '30000.00');
      assert.equal(
        (await owner.post(path, { ...extra, total: '20' })).status,
        409,
      );
      assert.equal(
        (await owner.post(path, { ...extra, operationId: randomUUID() }))
          .status,
        409,
      );
      const overview = (
        await owner.get(
          '/billing?balance=pending&q=' + a.settlement.supplements[0].number,
        )
      ).body;
      assert.deepEqual(
        overview.items.map((x) => [x.id, x.balance, x.total]),
        [[order.id, '30000.00', '130000.00']],
      );
      assert.equal(overview.summary.paid, before.paid - 1);
      assert.equal(
        Number(overview.summary.pending),
        Number(before.pending) + 30000,
      );
      assert.equal(
        (await owner.post(route + '/payments', payment('30000.01'))).status,
        409,
      );
      const paid = await post(owner, route + '/payments', payment('30000'));
      assert.equal(paid.balance, '0.00');
      assert.equal(await receipt(original.payments[0].id), first);
      const second = await receipt(paid.payments[0].id);
      assert.ok(second.includes(extra.description));
      assert.ok(second.includes('$ 130.000,00'));
      assert.equal(
        (await owner.get('/billing')).body.summary.paid,
        before.paid,
      );
      assert.equal(
        (
          await owner.post(route + '/status', {
            status: 'CANCELLED',
            expectedStatus: 'RECEIVED',
            expectedStatusVersion: 0,
            note: 'Cancelación de prueba',
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await owner.post(path, {
            ...extra,
            expectedCount: 1,
            operationId: randomUUID(),
          })
        ).status,
        409,
      );
      assert.equal(
        (await owner.post(route + '/payments', payment('1'))).status,
        409,
      );
    },
  );
  await t.test(
    'TS-71 confirma el primer parcial con su liquidación o revierte ambos',
    async () => {
      const { route } = await orderWithItems(owner, '0000-4792', []);
      const path = route + '/payments';
      await post(owner, path, payment('20'));
      const input = {
        ...payment('30'),
        manualSettlement: { description: 'Trabajo de prueba', total: '100.00' },
      };
      assert.equal((await foreign.post(path, input)).status, 404);
      assert.equal((await mechanic.post(path, input)).status, 403);
      for (const bad of [
        { amount: '80' },
        { amount: '81' },
        { manualSettlement: { total: '-10', description: 'Inválido' } },
      ]) {
        assert.ok(
          [400, 409].includes(
            (await owner.post(path, { ...input, ...bad })).status,
          ),
        );
        const current = (await owner.get(route + '/billing')).body;
        assert.equal(current.settlement, null);
        assert.equal(current.totalPaid, '20.00');
      }
      const [a, b] = await Promise.all([
        post(owner, path, input),
        post(reception, path, input),
      ]);
      assert.equal(a.settlement.id, b.settlement.id);
      assert.equal(b.balance, '50.00');
      assert.equal(b.payments.length, 2);
      assert.equal(
        b.payments.find((x) => x.operationId === input.operationId).type,
        'PAYMENT',
      );
      assert.equal(
        (await owner.post(path, { ...input, operationId: randomUUID() }))
          .status,
        409,
      );
      const priced = await orderWithItems(owner, '0000-4793', [service]);
      const result = await post(reception, priced.route + '/payments', {
        ...payment('10.50'),
        settlement: priced.settlement,
      });
      assert.equal(result.balance, '149989.50');
      assert.equal(result.settlement.items.length, 1);
    },
  );

  await t.test(
    'TS-71 · total atómico, folio e inspección histórica por taller',
    async () => {
      const { route, order } = await orderWithItems(owner, '0000-4794', []);
      const save = (version) =>
        prisma.workOrderInspection.create({
          data: {
            workshopId: me.workshop.id,
            workOrderId: order.id,
            authorId: me.user.id,
            version,
            checks: [
              {
                key: 'custom',
                label: 'Control especial ' + version,
                result: 'observed',
                note: 'Revisar junta',
              },
              { key: 'lights', result: 'ok', note: '' },
              {
                key: 'brakes',
                result: 'critical',
                note: 'Revisar antes de circular',
              },
              { key: 'coolant', result: 'na', note: '' },
              { key: 'oil', result: 'pending', note: '' },
            ],
            notes: 'Prueba de control',
          },
        });
      await save(1);
      await post(owner, route + '/payments', {
        ...payment('10'),
        mode: 'advance',
      });
      const input = {
        ...payment('90'),
        mode: 'full',
        manualSettlement: { description: 'Servicio', total: '100' },
      };
      assert.equal(
        (await owner.post(route + '/payments', { ...input, amount: '89' }))
          .status,
        409,
      );
      assert.equal((await owner.get(route + '/billing')).body.settlement, null);
      const [a, b] = await Promise.all([
        post(owner, route + '/payments', input),
        post(reception, route + '/payments', input),
      ]);
      assert.equal(a.balance, '0.00');
      assert.equal(a.payments.length, 2);
      assert.equal(a.payments[0].receiptNumber, b.payments[0].receiptNumber);
      assert.notEqual(a.payments[0].receiptNumber, a.payments[1].receiptNumber);
      assert.equal(a.payments[0].hasChecklist, true);
      assert.equal((await owner.get(route)).body.status, 'RECEIVED');
      await save(2);
      const path = route + '/payments/' + a.payments[0].id + '/receipt';
      const read = async (query) =>
        pdfPages(
          Buffer.from(
            await (await owner.raw('GET', path + query)).arrayBuffer(),
          ),
        ).join(' ');
      assert.doesNotMatch(await read(''), /Control especial/);
      const text = await read('?checklist=true');
      assert.match(
        text,
        /MOTIVO DEL INGRESO.*Evaluación técnica.*Control especial 1.*Detalle de la reparación/s,
      );
      for (const expected of [
        'Observado',
        'Revisar junta',
        'Luces exteriores',
        'Conforme',
        'Crítico',
        'Revisar antes de circular',
        'No aplica',
        'Sin revisar',
        'Observaciones del control',
        'Prueba de control',
      ])
        assert.ok(text.includes(expected), expected);
      assert.doesNotMatch(text, /Control especial 2/);
      assert.equal((await foreign.get(path + '?checklist=true')).status, 404);
    },
  );

  await t.test(
    'TS-71 · conceptos financieros, pestañas y saldo reabierto',
    async () => {
      const { route, order } = await orderWithItems(owner, '0000-4795', []);
      const list = async (tab) =>
        (await owner.get('/billing?tab=' + tab + '&limit=10&q=' + order.number))
          .body.total;
      assert.equal(await list('active'), 1);
      const concept = {
        type: 'LABOR',
        description: 'Trabajo especial',
        code: 'C01',
        quantity: '1.5',
        unitPrice: '10.01',
      };
      const input = {
        ...payment('13.52'),
        workDescription:
          'Control de prueba.\n'.repeat(130) + 'Prueba final completada.',
        mode: 'full',
        settlement: {
          items: [],
          concepts: [concept],
          discount: { type: 'PERCENT', value: '10' },
        },
      };
      assert.equal(
        (await foreign.post(route + '/payments', input)).status,
        404,
      );
      for (const discount of [
        { type: 'PERCENT', value: '100.01' },
        { type: 'AMOUNT', value: '15.03' },
      ]) {
        assert.equal(
          (
            await owner.post(route + '/payments', {
              ...input,
              settlement: { ...input.settlement, discount },
            })
          ).status,
          400,
        );
      }
      const paid = await post(owner, route + '/payments', input);
      assert.equal(paid.settlement.discount.amount, '1.50');
      assert.equal(paid.settlement.total, '13.52');
      assert.equal(paid.settlement.concepts[0].amount, '15.02');
      assert.equal(
        (await post(owner, route + '/payments', input)).payments.length,
        1,
      );
      assert.equal(await list('active'), 0);
      assert.equal(await list('history'), 1);
      const pdf = await owner.raw(
        'GET',
        route + '/payments/' + paid.payments[0].id + '/receipt',
      );
      const pages = pdfPages(Buffer.from(await pdf.arrayBuffer()));
      const contents = pages.join(' ');
      assert.match(contents, /Trabajo especial.*Descuento 10 %/s);
      assert.doesNotMatch(contents, /Importe recibido|Total cobrado/);
      assert.match(
        contents,
        /Saldo pendiente.*Importe final.*Descripción del trabajo finalizado/s,
      );
      assert.ok(pages.length > 1);
      assert.match(pages.at(-1), /Prueba final completada/);
      assert.equal(
        (
          await owner.post(route + '/payments', {
            ...input,
            workDescription: 'Cambio',
          })
        ).status,
        409,
      );
      assert.equal(
        (
          await owner.post(route + '/payments', {
            ...input,
            workDescription: 'a'.repeat(4001),
          })
        ).status,
        400,
      );
      const extra = {
        operationId: randomUUID(),
        expectedCount: 0,
        description: 'Extra',
        total: '15.02',
        discount: { type: 'AMOUNT', value: '5' },
        concepts: [concept],
      };
      assert.equal(
        (
          await owner.post(route + '/settlement/supplements', {
            ...extra,
            total: '20',
          })
        ).status,
        400,
      );
      assert.equal(
        (await post(owner, route + '/settlement/supplements', extra)).balance,
        '10.02',
      );
      assert.equal(await list('active'), 1);
      assert.equal(await list('history'), 0);
      assert.equal((await owner.get(route)).body.items.length, 0);
    },
  );

  await t.test(
    'desglose único al cobrar una rápida, independiente del saldo y adicionales',
    async () => {
      const { route, order } = await orderWithItems(owner, '0000-4796', []);
      const path = route + '/payments';
      const listed = async () =>
        (await owner.get('/billing?tab=active&limit=10&q=' + order.number)).body
          .items[0];
      await post(owner, path, payment('10'));
      await post(owner, route + '/settlement/quick', { total: '90.00' });
      const prior = await post(owner, path, {
        ...payment('20'),
        mode: 'partial',
      });
      assert.equal((await listed()).needsBreakdown, true);
      const read = async (id) =>
        pdfPages(
          Buffer.from(
            await (
              await owner.raw('GET', path + '/' + id + '/receipt')
            ).arrayBuffer(),
          ),
        ).join(' ');
      const old = await read(prior.payments[0].id);
      assert.match(old, /importe global/);
      await post(owner, route + '/settlement/supplements', {
        operationId: randomUUID(),
        expectedCount: 0,
        total: '5',
        description: 'Extra',
      });
      const concepts = [
        {
          type: 'LABOR',
          description: 'Trabajo detallado',
          code: 'M01',
          quantity: '2',
          unitPrice: '50',
        },
      ];
      const input = {
        ...payment('15'),
        mode: 'partial',
        breakdown: { concepts, discount: { type: 'PERCENT', value: '10' } },
      };
      assert.equal((await foreign.post(path, input)).status, 404);
      assert.equal((await mechanic.post(path, input)).status, 403);
      for (const breakdown of [
        { concepts: [] },
        ...['10.01', '9.99'].map((value) => ({
          concepts,
          discount: { type: 'AMOUNT', value },
        })),
      ]) {
        assert.equal(
          (await owner.post(path, { ...input, breakdown })).status,
          400,
        );
      }
      const [first, retry] = await Promise.all([
        post(owner, path, input),
        post(owner, path, input),
      ]);
      assert.equal(first.payments[0].id, retry.payments[0].id);
      assert.equal(first.payments.length, 3);
      assert.equal(first.total, '95.00');
      assert.equal(first.balance, '50.00');
      assert.equal(first.settlement.total, '90.00');
      assert.equal(
        first.settlement.concepts[0].description,
        'Trabajo detallado',
      );
      assert.ok(!(await listed()).needsBreakdown);
      assert.equal(
        (await owner.post(path, { ...input, breakdown: undefined })).status,
        409,
      );
      assert.equal(
        (await owner.post(path, { ...input, operationId: randomUUID() }))
          .status,
        409,
      );
      const last = await post(owner, path, { ...payment('50'), mode: 'full' });
      assert.equal(last.balance, '0.00');
      assert.equal(await read(prior.payments[0].id), old);
      for (const row of [first, last]) {
        const pdf = await read(row.payments[0].id);
        assert.match(pdf, /Trabajo detallado.*Descuento 10 %/s);
        assert.doesNotMatch(pdf, /importe global/);
      }
      const unchanged = (await owner.get(route)).body;
      assert.equal(unchanged.status, order.status);
      assert.deepEqual(unchanged.items, []);
    },
  );

  await t.test(
    'restablece toda la liquidación y los cobros sin modificar la OT',
    async () => {
      const { route, order, settlement } = await orderWithItems(
        owner,
        '0000-4797',
        [{ ...service, unitPrice: '100' }],
      );
      const foreignOrder = await orderWithItems(foreign, '0000-4798', []);
      const foreignBilling = await post(
        foreign,
        foreignOrder.route + '/payments',
        payment('5'),
      );
      const before = (await owner.get(route)).body;
      await post(owner, route + '/payments', payment('10'));
      const initial = await post(owner, route + '/settlement', settlement);
      await post(owner, route + '/settlement/supplements', {
        operationId: randomUUID(),
        expectedCount: 0,
        total: '20',
        description: 'Adicional de prueba',
      });
      const {
        payments: [latest],
      } = await post(owner, route + '/payments', payment('110'));
      const receipt = route + '/payments/' + latest.id + '/receipt';
      await post(owner, route + '/payments/' + latest.id + '/adjustments', {
        operationId: randomUUID(),
        type: 'REFUND',
        amount: '1',
        reason: 'Error de prueba',
      });
      const path = route + '/billing/reset';
      const input = { operationId: randomUUID() };
      const dashboardBefore = (await owner.get('/billing')).body.summary;
      assert.equal((await new Browser(api).post(path, input)).status, 401);
      assert.equal((await reception.post(path, input)).status, 403);
      assert.equal((await foreign.post(path, input)).status, 404);
      assert.equal((await owner.post(path, {})).status, 400);

      await prisma.$executeRaw`ALTER TABLE evento_auditoria ADD CONSTRAINT qa_billing_reset CHECK (accion <> 'billing.reset')`;
      try {
        assert.equal((await owner.post(path, input)).status, 500);
        const restored = (await owner.get(route + '/billing')).body;
        assert.equal(restored.settlement.items.length, 1);
        assert.equal(restored.settlement.supplements.length, 1);
        assert.equal(restored.payments.length, 2);
        assert.equal(restored.adjustments.length, 1);
      } finally {
        await prisma.$executeRaw`ALTER TABLE evento_auditoria DROP CONSTRAINT qa_billing_reset`;
      }

      const results = await Promise.all([
        owner.post(path, input),
        owner.post(path, input),
      ]);
      for (const result of results)
        assert.equal(result.status, 204, result.text);
      const cleared = (await owner.get(route + '/billing')).body;
      assert.equal(cleared.settlement, null);
      assert.equal(cleared.total, null);
      assert.equal(cleared.balance, null);
      assert.equal(cleared.totalPaid, '0.00');
      assert.deepEqual(cleared.payments, []);
      assert.deepEqual(cleared.adjustments, []);
      assert.deepEqual((await owner.get(route)).body, before);
      assert.equal((await owner.get(receipt)).status, 404);
      const panel = (await owner.get('/billing?tab=active&q=' + order.number))
        .body;
      assert.equal(panel.items[0].id, order.id);
      assert.equal(panel.items[0].canSettle, true);
      assert.equal(
        Number(panel.summary.today),
        Number(dashboardBefore.today) - 119,
      );
      assert.deepEqual(
        (await foreign.get(foreignOrder.route + '/billing')).body,
        foreignBilling,
      );
      const audit = await prisma.auditEvent.findMany({
        where: { entityId: order.id, action: 'billing.reset' },
      });
      assert.equal(audit.length, 1);
      assert.equal(audit[0].userId, me.user.id);
      assert.deepEqual(audit[0].changes.changes.payments, { from: 2, to: 0 });

      const renewed = await post(owner, route + '/settlement', settlement);
      assert.notEqual(renewed.settlement.number, initial.settlement.number);
      const {
        payments: [newPayment],
      } = await post(owner, route + '/payments', payment('100'));
      assert.ok(newPayment.receiptNumber > latest.receiptNumber);
      assert.equal((await owner.post(path, input)).status, 204);
      const current = (await owner.get(route + '/billing')).body;
      assert.equal(current.settlement.id, renewed.settlement.id);
      assert.equal(current.payments[0].id, newPayment.id);
    },
  );

  await t.test(
    'mantiene en Historial una OT cancelada con un anticipo restablecido',
    async () => {
      const { route, order } = await orderWithItems(owner, '0000-4799', []);
      await post(owner, route + '/payments', payment('10'));
      const cancelled = await owner.post(route + '/status', {
        status: 'CANCELLED',
        expectedStatus: 'RECEIVED',
        expectedStatusVersion: 0,
        note: 'Cancelación de prueba',
      });
      assert.equal(cancelled.status, 200, cancelled.text);
      const reset = await owner.post(route + '/billing/reset', {
        operationId: randomUUID(),
      });
      assert.equal(reset.status, 204, reset.text);
      const { body } = await owner.get(
        '/billing?tab=history&q=' + order.number,
      );
      assert.equal(body.items[0].id, order.id);
      assert.equal(body.items[0].status, 'CANCELLED');
      assert.equal(body.items[0].hasPayments, false);
      assert.equal(body.items[0].canSettle, false);
    },
  );
});
