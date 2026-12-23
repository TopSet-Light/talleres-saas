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

const { startApi } = setup('inventory_http');
const failedOperation = '887ac000-34b4-417f-8a91-e8dd569c2753';

async function expect(promise, status = 200) {
  const response = await promise;
  assert.equal(response.status, status, response.text);
  return response.body;
}

test('TS-53 · Movimientos, consumos y devoluciones con PostgreSQL real', async (t) => {
  const api = await startApi();
  t.after(() => api.app.close());
  const prisma = api.app.get(PrismaService);
  const anonymous = new Browser(api);
  const { browser: owner, me } = await registerOwner(api, {
    workshopName: 'Taller Inventario A',
    ownerName: 'Dueña A',
    email: 'inventario-a@example.test',
  });
  const { browser: other } = await registerOwner(api, {
    workshopName: 'Taller Inventario B',
    ownerName: 'Dueño B',
    email: 'inventario-b@example.test',
  });
  const reception = await inviteAndAccept(api, owner, {
    role: 'RECEPTION',
    name: 'Recepción A',
    email: 'inventario-recepcion@example.test',
  });
  const mechanic = await inviteAndAccept(api, owner, {
    role: 'MECHANIC',
    name: 'Mecánico A',
    email: 'inventario-mecanico@example.test',
  });
  const anotherMechanic = await inviteAndAccept(api, owner, {
    role: 'MECHANIC',
    name: 'Mecánico B',
    email: 'inventario-otro-mecanico@example.test',
  });
  const productFields = {
    name: 'Filtro de prueba',
    cost: '8',
    salePrice: '12',
    minimumStock: '2',
  };
  const product = (browser, code) =>
    expect(browser.post('/products', { ...productFields, code }), 201);
  const first = await product(owner, 'FIL-53-A');
  const foreign = await product(other, 'FIL-53-B');
  const productPath = (id) => `/products/${id}`;
  const entry = (id) => `${productPath(id)}/stock-entries`;
  const adjust = (id) => `${productPath(id)}/stock-adjustments`;
  const history = (id) => `${productPath(id)}/movements`;
  const stock = async (id) =>
    (await expect(owner.get(productPath(id)))).currentStock;
  const { id: customerId } = await expect(
    owner.post('/customers', { name: 'Pruebas A', phone: '0000-0053' }),
    201,
  );
  const { id: vehicleId } = await expect(
    owner.post('/vehicles', { customerId }),
    201,
  );
  const open = () =>
    expect(
      owner.post('/work-orders', {
        customerId,
        vehicleId,
        mileage: 10000,
        reportedIssue: 'Cambio de filtro',
      }),
      201,
    );
  const orderPath = (order) => `/work-orders/${order.id}`;
  const items = (order) => `${orderPath(order)}/items`;
  const stockItem = (productId, quantity, more = {}) => ({
    operationId: randomUUID(),
    type: 'PART',
    productId,
    quantity,
    ...more,
  });

  await t.test(
    'entradas y ajustes respetan permisos, motivo y reintentos',
    async () => {
      const input = {
        operationId: randomUUID(),
        quantity: '3.125',
        reason: 'Remito ficticio',
      };
      await expect(anonymous.post(entry(first.id), input), 401);
      await expect(mechanic.post(entry(first.id), input), 403);
      await expect(other.post(entry(first.id), input), 404);
      await expect(owner.post(entry(foreign.id), input), 404);
      await expect(
        owner.post(entry(first.id), { ...input, quantity: '0.0001' }),
        400,
      );
      const registered = await expect(
        reception.post(entry(first.id), input),
        201,
      );
      assert.equal(registered.type, 'ENTRY');
      assert.equal(registered.balanceAfter, '3.125');
      assert.equal(registered.user.name, 'Recepción A');
      assert.deepEqual(
        await expect(reception.post(entry(first.id), input)),
        registered,
      );
      await expect(
        owner.post(entry(first.id), { ...input, quantity: '4' }),
        409,
      );
      await expect(
        reception.post(adjust(first.id), { ...input, reason: 'Corrección' }),
        403,
      );

      const adjustment = {
        operationId: randomUUID(),
        quantity: '-1.125',
        reason: 'Conteo físico',
      };
      await expect(
        owner.post(adjust(first.id), { ...adjustment, reason: ' ' }),
        400,
      );
      const corrected = await expect(
        owner.post(adjust(first.id), adjustment),
        201,
      );
      assert.equal(corrected.type, 'ADJUSTMENT');
      assert.equal(corrected.reason, 'Conteo físico');
      assert.equal(corrected.quantity, '-1.125');
      assert.equal(corrected.balanceAfter, '2');
      assert.deepEqual(
        await expect(owner.post(adjust(first.id), adjustment)),
        corrected,
      );
      assert.equal(await stock(first.id), '2');
      assert.ok(
        (await expect(owner.get('/products/low-stock'))).some(
          ({ id }) => id === first.id,
        ),
      );
    },
  );

  await t.test(
    'dos OT compiten por existencias y un reintento simultáneo descuenta una sola vez',
    async () => {
      const firstOrder = await open();
      const secondOrder = await open();
      const firstInput = stockItem(first.id, '2');
      const secondInput = stockItem(first.id, '2');
      const responses = await Promise.all([
        mechanic.post(items(firstOrder), firstInput),
        mechanic.post(items(secondOrder), secondInput),
      ]);
      assert.deepEqual(
        responses.map(({ status }) => status).sort(),
        [201, 409],
      );
      assert.equal(
        responses.find(({ status }) => status === 409).body.code,
        'INSUFFICIENT_STOCK',
      );
      const winner = responses[0].status === 201 ? firstOrder : secondOrder;
      const loser = winner === firstOrder ? secondOrder : firstOrder;
      const input = winner === firstOrder ? firstInput : secondInput;
      assert.deepEqual(
        await expect(mechanic.post(items(winner), input)),
        responses.find(({ status }) => status === 201).body,
      );
      const losingOrder = await expect(owner.get(orderPath(loser)));
      assert.deepEqual(losingOrder.items, []);
      assert.equal(losingOrder.mechanic, null);
      assert.equal(await stock(first.id), '0');

      await expect(
        owner.post(entry(first.id), {
          operationId: randomUUID(),
          quantity: '2',
        }),
        201,
      );
      const retry = stockItem(first.id, '2');
      const repeats = await Promise.all([
        owner.post(items(loser), retry),
        owner.post(items(loser), retry),
      ]);
      assert.deepEqual(repeats.map(({ status }) => status).sort(), [200, 201]);
      assert.deepEqual(repeats[0].body, repeats[1].body);
      assert.equal(repeats[0].body.productId, first.id);
      assert.equal(repeats[0].body.description, productFields.name);
      assert.equal(repeats[0].body.code, first.code);
      assert.equal(await stock(first.id), '0');
      await expect(owner.post(items(loser), { ...retry, quantity: '1' }), 409);

      const timeline = await expect(reception.get(history(first.id)));
      const consumptions = timeline.items.filter(
        ({ type }) => type === 'CONSUMPTION',
      );
      assert.equal(consumptions.length, 2);
      const movement = consumptions.find(
        ({ operationId }) => operationId === input.operationId,
      );
      assert.equal(movement.quantity, '-2');
      assert.equal(movement.productId, first.id);
      assert.equal(movement.user.name, 'Mecánico A');
      assert.deepEqual(movement.workOrder, {
        id: winner.id,
        number: winner.number,
      });
      assert.ok(Number.isFinite(Date.parse(movement.createdAt)));
      await expect(mechanic.get(history(first.id)), 403);
      await expect(other.get(history(first.id)), 404);
      const page = await expect(owner.get(`${history(first.id)}?limit=2`));
      assert.equal(page.items.length, 2);
      const next = await expect(
        owner.get(`${history(first.id)}?limit=2&before=${page.nextCursor}`),
      );
      assert.equal(next.items.length, 2);
      assert.ok(
        next.items.every(({ id }) =>
          page.items.every((previous) => previous.id !== id),
        ),
      );
      await expect(
        other.get(`${history(foreign.id)}?before=${movement.id}`),
        400,
      );
      await expect(
        mechanic.post(items(winner), stockItem(foreign.id, '1')),
        404,
      );
      await expect(
        owner.post(items(loser), stockItem(first.id, '1', { type: 'SERVICE' })),
        400,
      );
    },
  );

  await t.test(
    'una falla al guardar el movimiento revierte saldo, línea y asignación de OT',
    async () => {
      const affected = await product(owner, 'FIL-53-FALLA');
      await expect(
        owner.post(entry(affected.id), {
          operationId: randomUUID(),
          quantity: '3',
        }),
        201,
      );
      // Fuerza el error en PostgreSQL después de que el servicio escribe el saldo y la línea.
      await prisma.$executeRaw`ALTER TABLE movimiento_stock ADD CONSTRAINT falla_ts53
      CHECK (operacion_id <> '887ac000-34b4-417f-8a91-e8dd569c2753'::uuid)`;
      try {
        const order = await open();
        await expect(
          owner.post(entry(affected.id), {
            operationId: failedOperation,
            quantity: '1',
          }),
          500,
        );
        await expect(
          mechanic.post(
            items(order),
            stockItem(affected.id, '1', { operationId: failedOperation }),
          ),
          500,
        );
        assert.equal(await stock(affected.id), '3');
        assert.equal(
          (await expect(owner.get(history(affected.id)))).items.length,
          1,
        );
        const detail = await expect(owner.get(orderPath(order)));
        assert.deepEqual(detail.items, []);
        assert.equal(detail.mechanic, null);
      } finally {
        await prisma.$executeRaw`ALTER TABLE movimiento_stock DROP CONSTRAINT falla_ts53`;
      }
    },
  );

  await t.test(
    'solo Dueño puede autorizar y registrar stock negativo',
    async () => {
      const productId = (await product(owner, 'FIL-53-EXCEPCION')).id;
      const order = await open();
      const input = stockItem(productId, '2');
      const rejected = await expect(owner.post(items(order), input), 409);
      assert.equal(rejected.code, 'INSUFFICIENT_STOCK');
      await expect(
        reception.post(items(order), {
          ...input,
          negativeStockReason: 'Sin recuento',
        }),
        403,
      );
      await expect(
        owner.post(items(order), { ...input, negativeStockReason: ' ' }),
        400,
      );
      await expect(
        owner.post(items(order), {
          ...input,
          negativeStockReason: 'Uso autorizado por Dueña',
        }),
        201,
      );
      assert.equal(await stock(productId), '-2');
      const {
        items: [movement],
      } = await expect(owner.get(history(productId)));
      assert.equal(movement.negativeOverride, true);
      assert.equal(movement.negativeStockReason, 'Uso autorizado por Dueña');
      assert.equal(movement.user.id, me.user.id);
      await expect(
        owner.post(entry(productId), {
          operationId: randomUUID(),
          quantity: '1',
        }),
        201,
      );
      assert.equal(await stock(productId), '-1');
      await expect(
        owner.post(adjust(productId), {
          operationId: randomUUID(),
          quantity: '-1',
          reason: 'Conteo',
        }),
        409,
      );
      await expect(
        owner.post(adjust(productId), {
          operationId: randomUUID(),
          quantity: '-1',
          reason: 'Conteo',
          negativeStockReason: 'Diferencia verificada',
        }),
        201,
      );
      assert.equal(await stock(productId), '-2');
    },
  );

  await t.test(
    'anular y devolver son acciones separadas y la devolución acumulada tiene tope',
    async () => {
      const productId = (await product(owner, 'FIL-53-DEVOLUCION')).id;
      await expect(
        owner.post(entry(productId), {
          operationId: randomUUID(),
          quantity: '4',
        }),
        201,
      );
      const order = await open();
      const item = await expect(
        mechanic.post(items(order), stockItem(productId, '4')),
        201,
      );
      const returnPath = `${items(order)}/${item.id}/returns`;
      const input = {
        operationId: randomUUID(),
        quantity: '1.5',
        reason: 'Repuesto sin abrir',
      };
      await expect(anotherMechanic.post(returnPath, input), 404);
      await expect(other.post(returnPath, input), 404);
      await expect(mechanic.post(returnPath, { ...input, reason: ' ' }), 400);
      const returned = await expect(mechanic.post(returnPath, input), 201);
      assert.equal(returned.type, 'RETURN');
      assert.equal(returned.balanceAfter, '1.5');
      assert.equal(returned.reason, 'Repuesto sin abrir');
      assert.deepEqual(
        await expect(mechanic.post(returnPath, input)),
        returned,
      );
      const [activeItem] = (await expect(owner.get(orderPath(order)))).items;
      assert.equal(activeItem.voidedAt, null);
      assert.equal(activeItem.quantity, '4');
      assert.equal(activeItem.returnedQuantity, '1.5');

      await expect(
        mechanic.post(`${items(order)}/${item.id}/void`, {
          reason: 'Se anuló la línea',
        }),
      );
      assert.equal(await stock(productId), '1.5');
      await expect(
        owner.post(`${orderPath(order)}/status`, {
          expectedStatus: 'RECEIVED',
          expectedStatusVersion: order.statusVersion,
          status: 'CANCELLED',
          note: 'Se cerró la orden de prueba',
        }),
      );
      const results = await Promise.all([
        mechanic.post(returnPath, {
          operationId: randomUUID(),
          quantity: '2.5',
        }),
        owner.post(returnPath, {
          operationId: randomUUID(),
          quantity: '2.5',
        }),
      ]);
      assert.deepEqual(results.map(({ status }) => status).sort(), [201, 409]);
      assert.equal(
        results.find(({ status }) => status === 201).body.reason,
        null,
      );
      assert.equal(
        results.find(({ status }) => status === 409).body.code,
        'RETURN_EXCEEDS_CONSUMPTION',
      );
      assert.equal(await stock(productId), '4');
      const timeline = (await expect(owner.get(history(productId)))).items;
      const original = timeline.find(({ type }) => type === 'CONSUMPTION');
      assert.equal(original.quantity, '-4');
      const returns = timeline.filter(({ type }) => type === 'RETURN');
      assert.equal(returns.length, 2);
      assert.ok(
        returns.every(
          ({ originalMovementId }) => originalMovementId === original.id,
        ),
      );
      assert.equal(
        (await expect(owner.get(orderPath(order)))).items[0].returnedQuantity,
        '4',
      );
      await assert.rejects(
        prisma.stockMovement.delete({ where: { id: returned.id } }),
      );
    },
  );

  await t.test(
    'TS-76 · uso en 30 días y órdenes donde se usó el producto',
    async () => {
      const { id: productId } = await expect(
        owner.post('/products', {
          ...productFields,
          code: 'PF-76',
          name: 'Pastillas de prueba',
          brand: 'Marca Ficticia',
          supplier: 'Distribuidora Ficticia',
        }),
        201,
      );
      await expect(
        owner.post(entry(productId), {
          operationId: randomUUID(),
          quantity: '5',
        }),
        201,
      );
      const order = await open();
      const item = await expect(
        mechanic.post(items(order), stockItem(productId, '3')),
        201,
      );
      await expect(
        mechanic.post(`${items(order)}/${item.id}/returns`, {
          operationId: randomUUID(),
          quantity: '1',
          reason: 'Sobró un juego',
        }),
        201,
      );

      const listed = (await expect(owner.get('/products?q=ficticia'))).find(
        ({ id }) => id === productId,
      );
      assert.deepEqual(listed.usage30Days, { quantity: '2', workOrders: 1 });
      assert.ok(
        (await expect(owner.get('/products'))).every(
          ({ usage30Days }) =>
            typeof usage30Days?.quantity === 'string' &&
            Number.isInteger(usage30Days.workOrders),
        ),
      );
      const forMechanic = (await expect(mechanic.get('/products'))).find(
        ({ id }) => id === productId,
      );
      assert.equal(forMechanic.usage30Days, undefined);

      const usagePath = `${productPath(productId)}/work-orders`;
      await expect(anonymous.get(usagePath), 401);
      await expect(mechanic.get(usagePath), 403);
      await expect(other.get(usagePath), 404);
      await expect(owner.get(`${productPath(foreign.id)}/work-orders`), 404);
      const usage = await expect(reception.get(usagePath));
      assert.equal(usage.truncated, false);
      assert.equal(usage.items.length, 1);
      assert.equal(usage.items[0].id, order.id);
      assert.equal(usage.items[0].number, order.number);
      assert.equal(usage.items[0].quantity, '2');
      assert.ok(usage.items[0].lastUsedAt);
      assert.deepEqual(Object.keys(usage.items[0].vehicle).sort(), [
        'brand',
        'model',
        'plate',
        'year',
      ]);
      assert.deepEqual(
        (await expect(other.get('/products?q=ficticia'))).map(({ id }) => id),
        [],
      );
    },
  );
});
