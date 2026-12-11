const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  CustomersService,
} = require('../dist/modules/customers/customers.service');

test('CLI-05: historial con operaciones, historial vacío y módulo no disponible', async () => {
  const access = { workshopId: 'taller-a', role: 'OWNER' };
  const workshopId_id = { workshopId: access.workshopId, id: 'cliente-a' };
  const prisma = {
    customer: {
      async findUnique({ where }) {
        assert.deepEqual(where, { workshopId_id });
        return { id: 'cliente-a' };
      },
    },
  };
  const orders = [{ id: 'orden-de-prueba' }];
  const service = new CustomersService(prisma, {
    async workOrders(readerAccess, id) {
      assert.equal(readerAccess, access);
      assert.equal(id, 'cliente-a');
      return orders;
    },
    async estimates(readerAccess, id) {
      assert.equal(readerAccess, access);
      assert.equal(id, 'cliente-a');
      return [];
    },
  });
  assert.deepEqual(await service.getHistory(access, 'cliente-a'), {
    customerId: 'cliente-a',
    workOrders: { status: 'available', items: orders },
    estimates: { status: 'available', items: [] },
    payments: { status: 'unavailable' },
  });
});

test('HIS-02: una categoría que el rol no puede leer figura como restringida', async () => {
  const access = { workshopId: 'taller-a', role: 'MECHANIC' };
  const prisma = {
    customer: { findUnique: async () => ({ id: 'cliente-a' }) },
  };
  const service = new CustomersService(prisma, {
    workOrders: async () => [],
    estimates: async () => null,
  });
  assert.deepEqual(await service.getHistory(access, 'cliente-a'), {
    customerId: 'cliente-a',
    workOrders: { status: 'available', items: [] },
    estimates: { status: 'restricted' },
    payments: { status: 'unavailable' },
  });
});
