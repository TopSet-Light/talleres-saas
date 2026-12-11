const assert = require('node:assert/strict');
const { test } = require('node:test');
const { PrismaService } = require('../../dist/database/prisma.service');
const {
  setup,
  Browser,
  registerOwner,
  inviteAndAccept,
} = require('./http-helpers.cjs');

const { startApi } = setup('products_http');
const route = '/products';
const fields = {
  code: ' FIL-01 ',
  name: ' Filtro de aceite ',
  description: 'Motor naftero',
  category: 'Lubricación',
  brand: 'Marca de prueba',
  location: 'Estante A',
  supplier: 'Proveedor de prueba',
  cost: '10.05',
  salePrice: '999999999999.99',
  minimumStock: '2.125',
};

async function ok(promise, status = 200) {
  const response = await promise;
  assert.equal(response.status, status, response.text);
  return response.body;
}

const ids = (rows) => rows.map(({ id }) => id);

test('TS-51 · Catálogo y stock bajo a través de la API', async (t) => {
  const api = await startApi();
  t.after(() => api.app.close());
  const prisma = api.app.get(PrismaService);
  const { browser: owner } = await registerOwner(api, {
    workshopName: 'Taller Productos A',
    ownerName: 'Dueña A',
    email: 'productos-a@example.test',
  });
  const { browser: other } = await registerOwner(api, {
    workshopName: 'Taller Productos B',
    ownerName: 'Dueño B',
    email: 'productos-b@example.test',
  });
  const reception = await inviteAndAccept(api, owner, {
    role: 'RECEPTION',
    name: 'Recepción A',
    email: 'productos-recepcion@example.test',
  });
  const mechanic = await inviteAndAccept(api, owner, {
    role: 'MECHANIC',
    name: 'Mecánico A',
    email: 'productos-mecanico@example.test',
  });
  const anonymous = new Browser(api);

  let product;
  let foreignProduct;
  await t.test('alta, consulta, permisos y auditoría de precios', async () => {
    await ok(anonymous.post(route, fields), 401);
    await ok(anonymous.get(route), 401);
    await ok(anonymous.get(`${route}/low-stock`), 401);
    await ok(mechanic.post(route, fields), 403);

    product = await ok(reception.post(route, fields), 201);
    assert.deepEqual(product, {
      ...fields,
      id: product.id,
      createdAt: product.createdAt,
      code: 'FIL-01',
      name: 'Filtro de aceite',
      currentStock: '0',
    });
    assert.deepEqual(await ok(owner.get(`${route}/${product.id}`)), product);
    const mechanicView = { ...product };
    delete mechanicView.cost;
    delete mechanicView.salePrice;
    assert.deepEqual(
      await ok(mechanic.get(`${route}/${product.id}`)),
      mechanicView,
    );
    assert.deepEqual(await ok(mechanic.get(route)), [mechanicView]);
    assert.deepEqual(await ok(mechanic.get(`${route}/low-stock`)), [
      mechanicView,
    ]);
    await ok(
      mechanic.patch(`${route}/${product.id}/minimum-stock`, {
        minimumStock: '5',
      }),
      403,
    );

    const { items } = await ok(
      owner.get(`/audit-events?entityType=product&entityId=${product.id}`),
    );
    assert.equal(items.length, 1);
    assert.equal(items[0].action, 'product.priceChanged');
    assert.equal(items[0].reference, 'FIL-01');
    assert.deepEqual(items[0].changes, {
      cost: { from: null, to: '10.05' },
      salePrice: { from: null, to: '999999999999.99' },
    });
  });

  await t.test('búsqueda y códigos únicos por taller', async () => {
    foreignProduct = await ok(other.post(route, fields), 201);
    assert.notEqual(foreignProduct.id, product.id);
    for (const q of ['fil-01', 'filtro', 'lubricación']) {
      assert.deepEqual(
        ids(await ok(owner.get(`${route}?q=${encodeURIComponent(q)}`))),
        [product.id],
      );
    }
    assert.deepEqual(await ok(owner.get(`${route}?q=%25`)), []);
    assert.deepEqual(await ok(owner.get(`${route}?q=_`)), []);
    assert.deepEqual(ids(await ok(other.get(route))), [foreignProduct.id]);
    assert.deepEqual(ids(await ok(other.get(`${route}/low-stock`))), [
      foreignProduct.id,
    ]);
    await ok(other.get(`${route}/${product.id}`), 404);
    await ok(owner.get(`${route}/${foreignProduct.id}`), 404);
    await ok(
      other.patch(`${route}/${product.id}/minimum-stock`, {
        minimumStock: '0',
      }),
      404,
    );

    const responses = await Promise.all([
      owner.post(route, { ...fields, code: 'FIL-SIMULTÁNEO' }),
      reception.post(route, { ...fields, code: 'fil-simultáneo' }),
    ]);
    assert.deepEqual(responses.map(({ status }) => status).sort(), [201, 409]);
    assert.equal(
      responses.find(({ status }) => status === 409).body.code,
      'PRODUCT_CODE_EXISTS',
    );
  });

  await t.test(
    'valida campos, escala decimal y origen de la existencia',
    async () => {
      for (const [field, value] of [
        ['name', '  '],
        ['code', undefined],
        ['cost', 10.05],
        ['cost', '0.001'],
        ['salePrice', '-1'],
        ['salePrice', '1000000000000.00'],
        ['salePrice', '1e3'],
        ['minimumStock', '-0.01'],
        ['minimumStock', '0.0001'],
        ['minimumStock', null],
        ['currentStock', '9'],
        ['workshopId', foreignProduct.id],
      ]) {
        const error = await ok(
          owner.post(route, { ...fields, [field]: value }),
          400,
        );
        assert.equal(error.code, 'VALIDATION_ERROR');
        assert.ok(error.fields[field]);
      }
      const { code, cost, salePrice, minimumStock, currentStock, category } =
        await ok(
          owner.post(route, {
            code: 'sin-existencia',
            name: 'Producto sin datos opcionales',
            cost: '0',
            salePrice: '0',
            minimumStock: '0',
          }),
          201,
        );
      assert.deepEqual(
        { code, cost, salePrice, minimumStock, currentStock, category },
        {
          code: 'SIN-EXISTENCIA',
          cost: '0.00',
          salePrice: '0.00',
          minimumStock: '0',
          currentStock: '0',
          category: null,
        },
      );
      const error = await ok(
        owner.patch(`${route}/${product.id}/minimum-stock`, {
          minimumStock: '1.0001',
        }),
        400,
      );
      assert.ok(error.fields.minimumStock);
    },
  );

  await t.test(
    'stock bajo refleja la existencia actual y el mínimo inclusivo',
    async () => {
      const lowStock = () => ok(owner.get(`${route}/low-stock?q=fil-01`));
      // Simula la escritura del saldo que hará Movimientos de stock.
      const setStock = (currentStock) =>
        prisma.product.update({
          where: { id: product.id },
          data: { currentStock },
        });
      for (const currentStock of ['2.124', '2.125']) {
        await setStock(currentStock);
        const rows = await lowStock();
        assert.deepEqual(ids(rows), [product.id]);
        assert.equal(rows[0].currentStock, currentStock);
      }
      await setStock('2.126');
      assert.deepEqual(await lowStock(), []);

      const updated = await ok(
        reception.patch(`${route}/${product.id}/minimum-stock`, {
          minimumStock: '2.126',
        }),
      );
      assert.equal(updated.minimumStock, '2.126');
      assert.equal(updated.currentStock, '2.126');
      assert.deepEqual(ids(await lowStock()), [product.id]);
      assert.equal(
        (await ok(owner.get(`${route}/low-stock?q=sin-existencia`))).length,
        1,
      );
    },
  );

  await t.test(
    'edita el catálogo con permisos, conserva el saldo y audita el cambio de precio',
    async () => {
      const detail = `${route}/${product.id}`;
      const changes = {
        ...fields,
        code: ' FIL-S53 ',
        name: 'Filtro actualizado',
        category: null,
        salePrice: '225.50',
        minimumStock: '3',
      };
      await ok(anonymous.put(detail, changes), 401);
      await ok(mechanic.put(detail, changes), 403);
      await ok(other.put(detail, changes), 404);
      await ok(owner.put(detail, { ...changes, currentStock: '99' }), 400);
      await ok(owner.put(detail, { ...changes, salePrice: '225.501' }), 400);
      const duplicate = await ok(
        owner.put(detail, { ...changes, code: 'fil-simultáneo' }),
        409,
      );
      assert.equal(duplicate.code, 'PRODUCT_CODE_EXISTS');
      const updated = await ok(reception.put(detail, changes));
      assert.equal(updated.code, 'FIL-S53');
      assert.equal(updated.name, changes.name);
      assert.equal(updated.category, null);
      assert.equal(updated.currentStock, '2.126');
      assert.equal(updated.minimumStock, '3');
      assert.equal(updated.salePrice, '225.50');
      assert.deepEqual(await ok(owner.get(detail)), updated);
      assert.deepEqual(await ok(owner.put(detail, changes)), updated);
      const { items } = await ok(
        owner.get(`/audit-events?entityType=product&entityId=${product.id}`),
      );
      assert.equal(items.length, 2);
      const edit = items.find(({ reference }) => reference === updated.code);
      assert.deepEqual(edit.changes, {
        salePrice: { from: fields.salePrice, to: '225.50' },
      });
    },
  );
});
