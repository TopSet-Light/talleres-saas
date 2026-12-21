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

const { startApi } = setup('work_orders_http');
const route = '/work-orders';
const intake = { mileage: 12000, reportedIssue: '  Ruido al frenar  ' };

async function create(browser, endpoint, body) {
  const response = await browser.post(endpoint, body);
  assert.equal(response.status, 201, response.text);
  return response.body;
}

test('TS-34 · Ingreso de vehículos y órdenes en dos talleres', async (t) => {
  const api = await startApi();
  t.after(() => api.app.close());
  const prisma = api.app.get(PrismaService);
  const { browser: owner, me } = await registerOwner(api, {
    workshopName: 'Taller A',
    ownerName: 'Dueño A',
    email: 'ordenes-a@example.test',
  });
  const { browser: other } = await registerOwner(api, {
    workshopName: 'Taller B',
    ownerName: 'Dueño B',
    email: 'ordenes-b@example.test',
  });
  const reception = await inviteAndAccept(api, owner, {
    name: 'Recepción de prueba',
    email: 'ordenes-recepcion@example.test',
    role: 'RECEPTION',
  });
  const mechanic = await inviteAndAccept(api, owner, {
    name: 'Mecánico de prueba',
    email: 'ordenes-mecanico@example.test',
    role: 'MECHANIC',
  });

  const customer = await create(owner, '/customers', { phone: '0000-0034' });
  const vehicle = await create(owner, '/vehicles', { customerId: customer.id });
  const foreignCustomer = await create(other, '/customers', {
    phone: '0000-0134',
  });
  const foreignVehicle = await create(other, '/vehicles', {
    customerId: foreignCustomer.id,
  });
  const existing = {
    ...intake,
    customerId: customer.id,
    vehicleId: vehicle.id,
  };

  await t.test(
    'guarda todos los datos con fichas existentes y controla la lectura',
    async () => {
      const anonymous = new Browser(api);
      assert.equal((await anonymous.post(route, existing)).status, 401);
      assert.equal((await mechanic.post(route, existing)).status, 403);
      assert.equal(
        (
          await reception.post(route, existing, {
            origin: 'https://otro.example.test',
          })
        ).status,
        403,
      );

      const order = await create(reception, route, {
        ...existing,
        receivedAt: '2026-12-08T08:30:00-03:00',
        fuelLevel: 'THREE_QUARTERS',
      });
      const creator = (await reception.get('/auth/me')).body.user;
      assert.deepEqual(order, {
        id: order.id,
        number: 'OT-0001',
        status: 'RECEIVED',
        customerId: customer.id,
        vehicleId: vehicle.id,
        createdById: creator.id,
        receivedAt: '2026-12-08T11:30:00.000Z',
        mileage: 12000,
        reportedIssue: 'Ruido al frenar',
        createdAt: order.createdAt,
        diagnosis: null,
        technicalNotes: null,
        diagnosisAt: null,
        statusChangedAt: order.createdAt,
        statusVersion: 0,
        editVersion: 0,
        identityLock: 'La orden tiene controles registrados.',
        finishedAt: null,
        deliveredAt: null,
        cancelledAt: null,
        estimatedDeliveryAt: null,
        fuelLevel: 'THREE_QUARTERS',
        damages: null,
        belongings: null,
        inspectionPoints: require('../../dist/modules/work-orders/inspection')
          .defaultPoints,
        inspection: null,
        receptionUpdatedAt: order.receptionUpdatedAt,
        receptionUpdatedBy: { id: creator.id, name: creator.name },
        estimate: null,
        mechanic: null,
        diagnosisBy: null,
        items: [],
        photos: [],
        allowedTransitions: [
          'IN_DIAGNOSIS',
          'AWAITING_APPROVAL',
          'IN_REPAIR',
          'IN_TESTING',
          'READY_FOR_DELIVERY',
          'DELIVERED',
          'CANCELLED',
        ],
      });
      assert.ok(order.receptionUpdatedAt);
      assert.equal(new Date(order.createdAt).toISOString(), order.createdAt);
      assert.equal(
        (await owner.get(`/vehicles/${vehicle.id}`)).body.mileage,
        12000,
      );
      const url = `${route}/${order.id}`;
      const read = await mechanic.get(url);
      assert.equal(read.status, 200);
      const expected = { ...order };
      delete expected.identityLock;
      assert.deepEqual(read.body, {
        ...expected,
        allowedTransitions: [
          'IN_DIAGNOSIS',
          'IN_REPAIR',
          'IN_TESTING',
          'READY_FOR_DELIVERY',
        ],
      });
      assert.equal((await anonymous.get(url)).status, 401);
      const missing = await other.get(`${route}/${randomUUID()}`);
      const foreign = await other.get(url);
      assert.equal(foreign.status, 404);
      assert.deepEqual(foreign.body, missing.body);
      assert.equal(foreign.body.code, 'WORK_ORDER_NOT_FOUND');
    },
  );

  await t.test(
    'rechaza fichas ajenas y valida el cuerpo antes de escribir',
    async () => {
      for (const overrides of [
        { customerId: foreignCustomer.id },
        { vehicleId: foreignVehicle.id },
      ]) {
        assert.equal(
          (await owner.post(route, { ...existing, ...overrides })).status,
          404,
        );
      }
      for (const [field, overrides] of [
        ['customerId', { customerId: undefined }],
        ['customerId', { customer: { phone: '0000-0050' } }],
        ['customer.phone', { customerId: undefined, customer: {} }],
        ['vehicleId', { vehicle: {} }],
        ['vehicle', { vehicleId: undefined, vehicle: [] }],
        [
          'vehicle.mileage',
          { vehicleId: undefined, vehicle: { mileage: 100 } },
        ],
        ['receivedAt', { receivedAt: '2026-02-30T08:30:00Z' }],
        ['mileage', { mileage: -1 }],
        ['fuelLevel', { fuelLevel: 'INVALID' }],
        ['reportedIssue', { reportedIssue: '  ' }],
        ['workshopId', { workshopId: me.workshop.id }],
        ['status', { status: 'RECEIVED' }],
      ]) {
        const rejected = await owner.post(route, { ...existing, ...overrides });
        assert.equal(rejected.status, 400, rejected.text);
        assert.ok(rejected.body.fields[field], rejected.text);
      }
      assert.equal(
        (await owner.get(`/vehicles/${vehicle.id}`)).body.mileage,
        12000,
      );
      assert.equal(
        (await other.get(`/vehicles/${foreignVehicle.id}`)).body.mileage,
        null,
      );
    },
  );

  await t.test(
    'las altas simultáneas comparten un correlativo y cada taller empieza por separado',
    async () => {
      const orders = await Promise.all([
        create(owner, route, { ...existing, mileage: 13000 }),
        create(reception, route, { ...existing, mileage: 14000 }),
        create(other, route, {
          ...intake,
          customerId: foreignCustomer.id,
          vehicleId: foreignVehicle.id,
        }),
      ]);
      assert.deepEqual(
        orders
          .slice(0, 2)
          .map(({ number }) => number)
          .sort(),
        ['OT-0002', 'OT-0003'],
      );
      assert.equal(orders[0].fuelLevel, null);
      assert.equal(orders[0].receptionUpdatedAt, null);
      assert.equal(orders[0].receptionUpdatedBy, null);
      assert.equal(orders[0].identityLock, null);
      const latest = orders.find(({ number }) => number === 'OT-0003');
      assert.equal(
        (await owner.get(`/vehicles/${vehicle.id}`)).body.mileage,
        latest.mileage,
      );
      assert.equal(orders[2].number, 'OT-0001');
      const first = await prisma.workOrder.findUnique({
        where: {
          workshopId_number: { workshopId: me.workshop.id, number: 'OT-0001' },
        },
      });
      assert.equal(first.mileage, 12000);
    },
  );

  await t.test(
    'reutiliza el alta de fichas y mantiene separado el cliente registrado de la titularidad',
    async () => {
      const created = await create(reception, route, {
        ...intake,
        mileage: 0,
        customer: {
          phone: customer.phone,
          name: 'Cliente registrado en recepción',
        },
        vehicle: { plate: ' ab-034 xy ' },
      });
      assert.notEqual(created.customerId, customer.id);
      assert.equal(created.number, 'OT-0004');
      assert.equal(created.warnings[0].matches[0].id, customer.id);
      assert.equal(
        new Date(created.receivedAt).toISOString(),
        created.receivedAt,
      );
      const createdVehicle = (await owner.get(`/vehicles/${created.vehicleId}`))
        .body;
      assert.equal(createdVehicle.customerId, created.customerId);
      assert.equal(createdVehicle.mileage, 0);
      assert.equal(createdVehicle.plate, 'AB034XY');

      const alternateCustomer = await create(owner, route, {
        ...intake,
        customer: { phone: '0000-0036' },
        vehicleId: vehicle.id,
      });
      assert.notEqual(alternateCustomer.customerId, customer.id);
      assert.equal(
        (await owner.get(`/vehicles/${vehicle.id}`)).body.customerId,
        customer.id,
      );
      const newVehicle = await create(owner, route, {
        ...intake,
        customerId: customer.id,
        vehicle: {},
      });
      assert.equal(
        (await owner.get(`/vehicles/${newVehicle.vehicleId}`)).body.customerId,
        customer.id,
      );
    },
  );

  await t.test(
    'un error en la escritura de la OT revierte fichas, titularidad, lectura y número',
    async () => {
      const where = { workshopId: me.workshop.id };
      const counter = { workshopId_kind: { ...where, kind: 'WORK_ORDER' } };
      async function snapshot() {
        return {
          customers: await prisma.customer.count({ where }),
          vehicles: await prisma.vehicle.count({ where }),
          ownerships: await prisma.vehicleOwnership.count({ where }),
          workOrders: await prisma.workOrder.count({ where }),
          statusChanges: await prisma.workOrderStatusChange.count({ where }),
          numbering: await prisma.documentNumbering.findUniqueOrThrow({
            where: counter,
          }),
          vehicle: await prisma.vehicle.findUniqueOrThrow({
            where: { id: vehicle.id },
          }),
        };
      }
      await prisma.$executeRaw`
      ALTER TABLE orden_trabajo ADD CONSTRAINT prueba_error_al_guardar_ot
      CHECK (problema_informado <> 'Forzar fallo de escritura')
    `;
      const before = await snapshot();
      const failing = {
        reportedIssue: 'Forzar fallo de escritura',
        mileage: 88888,
      };
      for (const body of [
        { ...existing, ...failing },
        {
          ...failing,
          customer: { phone: '0000-0055' },
          vehicle: { plate: 'AB055XY' },
        },
      ]) {
        assert.equal((await owner.post(route, body)).status, 500);
        assert.deepEqual(await snapshot(), before);
      }
      const retry = await create(owner, route, existing);
      assert.equal(
        retry.number,
        `OT-${String(before.numbering.next).padStart(4, '0')}`,
      );
    },
  );
});
