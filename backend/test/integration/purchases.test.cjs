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

const { startApi } = setup('purchases_http');

async function expect(promise, status = 200) {
  const response = await promise;
  assert.equal(response.status, status, response.text);
  return response.body;
}

test('TS-76 · Compras recibidas con PostgreSQL real', async (t) => {
  const api = await startApi();
  t.after(() => api.app.close());
  const prisma = api.app.get(PrismaService);
  const { browser: owner } = await registerOwner(api, {
    workshopName: 'Taller Compras A',
    ownerName: 'Dueña A',
    email: 'compras-a@example.test',
  });
  const { browser: other } = await registerOwner(api, {
    workshopName: 'Taller Compras B',
    ownerName: 'Dueño B',
    email: 'compras-b@example.test',
  });
  const reception = await inviteAndAccept(api, owner, {
    role: 'RECEPTION',
    name: 'Recepción A',
    email: 'compras-recepcion@example.test',
  });
  const mechanic = await inviteAndAccept(api, owner, {
    role: 'MECHANIC',
    name: 'Mecánico A',
    email: 'compras-mecanico@example.test',
  });

  let sequence = 0;
  const product = (browser, code, more = {}) =>
    expect(
      browser.post('/products', {
        code,
        name: `Producto ${code}`,
        cost: '10',
        salePrice: '20',
        minimumStock: '0',
        ...more,
      }),
      201,
    );
  const existing = (productId, more = {}) => ({
    description: 'Renglón de prueba',
    quantity: '2',
    unitCost: '15',
    resolution: 'EXISTING',
    productId,
    ...more,
  });
  const fresh = (code, more = {}) => ({
    description: 'Producto nuevo',
    quantity: '3',
    unitCost: '50',
    resolution: 'NEW',
    newProduct: { code, name: `Nuevo ${code}`, salePrice: '80' },
    ...more,
  });
  const purchase = (lines, more = {}) => ({
    supplierName: 'Distribuidora Ejemplo',
    documentType: 'INVOICE_A',
    documentNumber: `1-${++sequence}`,
    lines,
    ...more,
  });
  const draft = (lines, more) =>
    expect(owner.post('/purchases', purchase(lines, more)), 201);
  const path = ({ id }, action = '') => `/purchases/${id}${action}`;
  const confirm = (browser, target, more = {}) =>
    browser.post(path(target, '/confirm'), {
      version: target.version,
      ...more,
    });
  const read = (id) => expect(owner.get(`/products/${id}`));
  const movements = async (id) =>
    (await expect(owner.get(`/products/${id}/movements`))).items;

  await t.test('permisos y aislamiento entre talleres', async () => {
    const own = await product(owner, 'AIS-1');
    const foreign = await product(other, 'AIS-1');
    const body = purchase([existing(own.id)]);
    await expect(new Browser(api).post('/purchases', body), 401);
    await expect(mechanic.post('/purchases', body), 403);
    await expect(mechanic.get('/purchases'), 403);
    const saved = await expect(reception.post('/purchases', body), 201);
    await expect(other.get(path(saved)), 404);
    await expect(
      other.put(path(saved), { ...purchase([]), version: saved.version }),
      404,
    );
    await expect(other.delete(path(saved)), 404);
    await expect(confirm(other, saved), 404);
    assert.deepEqual((await expect(other.get('/purchases'))).items, []);
    const rejected = await expect(
      owner.post('/purchases', purchase([existing(foreign.id)])),
      400,
    );
    assert.ok(rejected.fields['lines.0.productId']);
    await expect(confirm(reception, saved));
    await expect(reception.post(path(saved, '/void'), { reason: 'x' }), 403);
    await expect(other.post(path(saved, '/void'), { reason: 'x' }), 404);
    assert.deepEqual(await expect(other.get('/purchases/suppliers')), []);
    assert.equal((await read(own.id)).currentStock, '2');
  });

  await t.test(
    'el borrador no toca el stock y controla la versión',
    async () => {
      const item = await product(owner, 'BOR-1');
      const saved = await draft([existing(item.id)]);
      assert.equal(saved.status, 'DRAFT');
      assert.equal((await read(item.id)).currentStock, '0');
      const updated = await expect(
        owner.put(path(saved), {
          ...purchase([existing(item.id, { quantity: '5' })]),
          version: saved.version,
        }),
      );
      assert.equal(updated.version, saved.version + 1);
      assert.equal(updated.lines[0].quantity, '5');
      const stale = await expect(
        owner.put(path(saved), { ...purchase([]), version: saved.version }),
        409,
      );
      assert.equal(stale.code, 'PURCHASE_CHANGED');
      assert.equal(
        (await expect(confirm(owner, saved), 409)).code,
        'PURCHASE_CHANGED',
      );
      await expect(owner.delete(path(saved)), 204);
      await expect(owner.get(path(saved)), 404);
    },
  );

  await t.test(
    'confirmar crea productos, suma stock, audita el costo y no se repite',
    async () => {
      const item = await product(owner, 'CON-1');
      const saved = await draft(
        [
          existing(item.id, {
            code: 'prov-9',
            quantity: '2',
            unitCost: '120',
            unitsPerPackage: '12',
          }),
          fresh('CON-NUEVO'),
          { ...fresh('X'), description: 'Flete', resolution: 'IGNORED' },
        ],
        { supplierTaxId: '30-71234567-1' },
      );
      const results = await Promise.all([
        confirm(owner, saved),
        confirm(reception, saved),
      ]);
      const [first, second] = await Promise.all(
        results.map((result) => expect(result)),
      );
      assert.deepEqual(first, second);
      assert.equal(first.status, 'CONFIRMED');
      const updated = await read(item.id);
      assert.equal(updated.currentStock, '24');
      assert.equal(updated.cost, '10.00');
      const created = await read(first.lines[1].product.id);
      assert.equal(created.code, 'CON-NUEVO');
      assert.equal(created.currentStock, '3');
      assert.equal(created.cost, '50.00');
      assert.equal(created.salePrice, '80.00');
      assert.equal(first.lines[2].product, null);
      const [entry, ...rest] = await movements(item.id);
      assert.equal(rest.length, 0);
      assert.equal(entry.type, 'ENTRY');
      assert.equal(entry.purchase.id, saved.id);
      await expect(owner.delete(path(saved)), 409);
      await expect(
        owner.put(path(saved), { ...purchase([]), version: saved.version }),
        409,
      );
      await assert.rejects(
        prisma.purchaseLine.deleteMany({ where: { purchaseId: saved.id } }),
      );
      await assert.rejects(
        prisma.purchase.update({
          where: { id: saved.id },
          data: { documentNumber: 'OTRO' },
        }),
      );

      const next = await draft(
        [
          {
            code: 'PROV-9',
            description: 'Filtro',
            quantity: '1',
            unitCost: '240',
            resolution: 'PENDING',
          },
          {
            code: 'con-nuevo',
            description: 'Otro',
            quantity: '1',
            unitCost: '1',
            resolution: 'PENDING',
          },
        ],
        { supplierName: 'Otro nombre impreso', supplierTaxId: '30712345671' },
      );
      assert.deepEqual(next.lines[0].suggestion, {
        source: 'SUPPLIER_CODE',
        unitsPerPackage: '12',
        product: { id: item.id, code: 'CON-1', name: 'Producto CON-1' },
      });
      assert.equal(next.lines[1].suggestion.source, 'PRODUCT_CODE');
      const pending = await expect(confirm(owner, next), 400);
      assert.ok(pending.fields['lines.0.resolution']);

      const repriced = await draft([existing(item.id, { unitCost: '33.5' })]);
      await expect(confirm(owner, repriced));
      assert.equal((await read(item.id)).cost, '33.50');
      const { items: audit } = await expect(
        owner.get(`/audit-events?entityType=product&entityId=${item.id}`),
      );
      assert.deepEqual(audit[0].changes, {
        cost: { from: '10.00', to: '33.50' },
      });
      const keep = await draft([existing(item.id, { unitCost: '99' })], {
        updateCosts: false,
      });
      await expect(confirm(owner, keep));
      assert.equal((await read(item.id)).cost, '33.50');
    },
  );

  await t.test(
    'se carga sin factura, sin costo y con productos que todavía no entraron',
    async () => {
      const item = await product(owner, 'SIN-1');
      const bare = (lines, more) =>
        expect(owner.post('/purchases', { lines, ...more }), 201);
      const saved = await bare([
        existing(item.id, { unitCost: null }),
        fresh('SIN-NUEVO', { quantity: '0' }),
        fresh('SIN-OTRO', { quantity: '4' }),
      ]);
      assert.equal(saved.documentType, null);
      assert.equal(saved.lines[0].unitCost, null);
      const done = await expect(confirm(owner, saved));
      assert.equal(done.status, 'CONFIRMED');
      assert.equal(done.supplierId, null);
      const updated = await read(item.id);
      assert.equal(updated.currentStock, '2');
      assert.equal(updated.cost, '10.00');
      const { id: createdId } = done.lines[1].product;
      assert.equal((await read(createdId)).currentStock, '0');
      assert.deepEqual(await movements(createdId), []);
      const { items } = await expect(owner.get('/purchases?limit=1'));
      assert.equal(items[0].id, saved.id);
      assert.equal(items[0].productCount, 3);
      assert.equal(items[0].units, '6');
      assert.deepEqual(items[0].productNames, [
        'Producto SIN-1',
        'Nuevo SIN-NUEVO',
      ]);
      await expect(owner.post(path(saved, '/void'), { reason: 'Error' }));
      assert.equal((await read(item.id)).currentStock, '0');

      await expect(
        owner.post('/purchases', {
          lines: [existing(item.id, { quantity: '0' })],
        }),
        400,
      );
      const incomplete = await bare(
        [existing(item.id), fresh('SIN-COSTO', { unitCost: null })],
        { documentNumber: '1-1' },
      );
      const { fields } = await expect(confirm(owner, incomplete), 400);
      assert.deepEqual(Object.keys(fields).sort(), [
        'documentType',
        'lines.1.unitCost',
        'supplierName',
      ]);
    },
  );

  await t.test(
    'un comprobante repetido se bloquea, aun en simultáneo',
    async () => {
      const item = await product(owner, 'DUP-1');
      const more = { supplierName: 'Repuestos Dup', documentNumber: '3-77' };
      const first = await draft([existing(item.id)], more);
      const second = await draft([existing(item.id)], {
        supplierName: 'REPUESTOS DUP',
        documentNumber: '0003-00000077',
      });
      const results = await Promise.all([
        confirm(owner, first),
        confirm(owner, second),
      ]);
      assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
      const rejected = results.find(({ status }) => status === 409).body;
      assert.equal(rejected.code, 'PURCHASE_DUPLICATED');
      const winner = results[0].status === 200 ? first : second;
      const loser = winner === first ? second : first;
      assert.equal(rejected.purchaseId, winner.id);
      assert.equal((await read(item.id)).currentStock, '2');
      const suppliers = await expect(owner.get('/purchases/suppliers?q=dup'));
      assert.equal(suppliers.length, 1);
      await expect(
        owner.post(path(winner, '/void'), { reason: 'Mal cargada' }),
      );
      await expect(confirm(owner, loser));
      assert.equal((await read(item.id)).currentStock, '2');
    },
  );

  await t.test('pide revisar cuando los importes no coinciden', async () => {
    const item = await product(owner, 'TOT-1');
    const saved = await draft([existing(item.id)], {
      net: '30',
      vat: '6.30',
      total: '50',
    });
    assert.equal(saved.totals.matches, false);
    assert.equal(saved.totals.expectedTotal, '36.30');
    const rejected = await expect(confirm(owner, saved), 409);
    assert.equal(rejected.code, 'PURCHASE_TOTALS_MISMATCH');
    assert.equal((await read(item.id)).currentStock, '0');
    await expect(confirm(owner, saved, { acceptDifference: true }));
    assert.equal((await read(item.id)).currentStock, '2');
  });

  await t.test('señala los datos incompletos de cada renglón', async () => {
    await product(owner, 'INC-USADO');
    const saved = await draft(
      [
        fresh('INC-1', { newProduct: {} }),
        fresh('INC-USADO'),
        fresh('INC-2'),
        fresh('INC-2'),
        fresh('INC-3', { quantity: '0.001', unitsPerPackage: '0.5' }),
      ],
      { supplierName: null },
    );
    const { fields } = await expect(confirm(owner, saved), 400);
    assert.deepEqual(Object.keys(fields).sort(), [
      'lines.0.newProduct.code',
      'lines.0.newProduct.name',
      'lines.0.newProduct.salePrice',
      'lines.1.newProduct.code',
      'lines.3.newProduct.code',
      'lines.4.unitsPerPackage',
      'supplierName',
    ]);
    await expect(owner.post('/purchases', purchase([existing(null)])), 400);
    await expect(
      owner.post(
        '/purchases',
        purchase([existing(randomUUID(), { quantity: '0' })]),
      ),
      400,
    );
    await expect(
      owner.post('/purchases', purchase([], { supplierTaxId: '30712345670' })),
      400,
    );
  });

  await t.test('si falla un renglón no queda nada a medias', async () => {
    const item = await product(owner, 'FAL-1');
    const saved = await draft(
      [existing(item.id), fresh('FAL-NUEVO', { quantity: '7.777' })],
      { supplierName: 'Proveedor Falla' },
    );
    await prisma.$executeRaw`ALTER TABLE movimiento_stock ADD CONSTRAINT falla_ts76 CHECK (cantidad <> 7.777)`;
    try {
      await expect(confirm(owner, saved), 500);
    } finally {
      await prisma.$executeRaw`ALTER TABLE movimiento_stock DROP CONSTRAINT falla_ts76`;
    }
    const unchanged = await read(item.id);
    assert.equal(unchanged.currentStock, '0');
    assert.equal(unchanged.cost, '10.00');
    assert.deepEqual(await expect(owner.get('/products?q=FAL-NUEVO')), []);
    assert.deepEqual(
      await expect(owner.get('/purchases/suppliers?q=Falla')),
      [],
    );
    assert.equal((await expect(owner.get(path(saved)))).status, 'DRAFT');
    await expect(confirm(owner, saved));
    assert.equal((await read(item.id)).currentStock, '2');
  });

  await t.test('anular compensa el stock una sola vez', async () => {
    const item = await product(owner, 'ANU-1');
    const saved = await draft([existing(item.id), existing(item.id)]);
    await expect(owner.post(path(saved, '/void'), { reason: 'x' }), 409);
    await expect(confirm(owner, saved));
    await expect(owner.post(path(saved, '/void'), { reason: ' ' }), 400);
    await expect(
      owner.post(`/products/${item.id}/stock-adjustments`, {
        operationId: randomUUID(),
        quantity: '-1',
        reason: 'Uso',
      }),
      201,
    );
    const short = await expect(
      owner.post(path(saved, '/void'), { reason: 'Error' }),
      409,
    );
    assert.equal(short.code, 'INSUFFICIENT_STOCK');
    assert.match(short.message, /Producto ANU-1/);
    assert.equal((await read(item.id)).currentStock, '3');
    const input = { reason: 'Error', negativeStockReason: 'Ya se usó una' };
    const voided = await Promise.all([
      owner.post(path(saved, '/void'), input),
      owner.post(path(saved, '/void'), input),
    ]);
    for (const result of voided)
      assert.equal((await expect(result)).status, 'VOIDED');
    assert.equal((await read(item.id)).currentStock, '-1');
    assert.equal((await movements(item.id)).length, 5);
    await expect(confirm(owner, saved), 409);
  });

  await t.test('una compra de 100 renglones se confirma completa', async () => {
    const saved = await draft(
      Array.from({ length: 100 }, (_, index) =>
        fresh(`LAR-${index}`, { code: `P-${index}` }),
      ),
    );
    const started = Date.now();
    await expect(confirm(owner, saved));
    t.diagnostic(`100 renglones: ${Date.now() - started} ms`);
    assert.equal((await expect(owner.get('/products?q=LAR-'))).length, 100);
    await expect(
      owner.post(
        '/purchases',
        purchase(Array.from({ length: 101 }, () => fresh('X'))),
      ),
      400,
    );
    const page = await expect(owner.get('/purchases?limit=2&status=CONFIRMED'));
    assert.equal(page.items.length, 2);
    assert.equal(page.page, 1);
    const second = await expect(
      owner.get('/purchases?limit=2&status=CONFIRMED&page=2'),
    );
    assert.equal(second.page, 2);
    assert.equal(second.total, page.total);
    const next = await expect(
      owner.get(
        `/purchases?limit=2&status=CONFIRMED&before=${page.nextCursor}`,
      ),
    );
    assert.deepEqual(second.items, next.items);
    assert.ok(
      next.items.every(({ id }) => !page.items.some((p) => p.id === id)),
    );
  });
});
