const assert = require('node:assert/strict');
const { test } = require('node:test');
const { PrismaService } = require('../../dist/database/prisma.service');
const {
  setup,
  registerOwner,
  inviteAndAccept,
  Browser,
} = require('./http-helpers.cjs');
const { startApi } = setup('appointments_http');
const path = '/appointments';
const schedule = path + '/schedule';
const day = '2099-01-05';
const slot = { date: day, start: '09:00', duration: 60 };
const query = path + '?from=' + day + '&to=' + day;
const availability = path + '/availability?date=' + day + '&duration=60';
const settings = {
  capacity: 1,
  windows: [{ weekday: 1, start: '08:00', end: '12:00' }],
};
async function check(promise, status = 200) {
  const response = await promise;
  assert.equal(response.status, status, response.text);
  return response.body;
}
async function records(browser) {
  const customer = await check(
    browser.post('/customers', { phone: '0000-0062' }),
    201,
  );
  const vehicle = await check(
    browser.post('/vehicles', { customerId: customer.id }),
    201,
  );
  return { customerId: customer.id, vehicleId: vehicle.id };
}
test('TS-62 · Agenda del taller', async (t) => {
  const api = await startApi();
  t.after(() => api.app.close());
  const { browser: owner } = await registerOwner(api, {
    workshopName: 'Agenda A',
    extra: { address: 'Calle Taller 123', locality: 'Rosario' },
    ownerName: 'Dueño A',
    email: 'agenda-a@example.test',
  });
  const { browser: other } = await registerOwner(api, {
    workshopName: 'Agenda B',
    ownerName: 'Dueño B',
    email: 'agenda-b@example.test',
  });
  const reception = await inviteAndAccept(api, owner, {
    name: 'Recepción A',
    email: 'recepcion-a@example.test',
    role: 'RECEPTION',
  });
  const mechanic = await inviteAndAccept(api, owner, {
    name: 'Mecánico A',
    email: 'mecanico-a@example.test',
    role: 'MECHANIC',
  });
  const local = await records(owner),
    foreign = await records(other);
  const booking = { ...slot, ...local, reason: 'Revisar frenos' };
  await t.test('permisos, horarios y referencias', async () => {
    await check(new Browser(api).get(query), 401);
    await check(mechanic.get(query), 403);
    await check(mechanic.post(path, booking), 403);
    await check(reception.put(schedule, settings), 403);
    assert.deepEqual(await check(reception.get(availability)), []);
    await check(
      owner.put(schedule, {
        ...settings,
        windows: [...settings.windows, ...settings.windows],
      }),
      400,
    );
    await check(owner.put(schedule, { ...settings, capacity: 0 }), 400);
    await check(owner.put(schedule, settings));
    assert.deepEqual(await check(reception.get(schedule)), settings);
    await check(owner.post(path, { ...booking, ...foreign }), 400);
    const another = await check(
      owner.post('/customers', { phone: '0000-0162' }),
      201,
    );
    await check(owner.post(path, { ...booking, customerId: another.id }), 400);
    await check(owner.post(path, { ...booking, start: '11:30' }), 409);
    await check(owner.post(path, { ...booking, date: '2099-02-30' }), 400);
  });
  const race = await Promise.all([
    owner.post(path, booking),
    reception.post(path, booking),
  ]);
  assert.deepEqual(race.map((r) => r.status).sort(), [201, 409]);
  const id = race.find((r) => r.status === 201).body.id;
  const route = path + '/' + id;
  await t.test(
    'aislamiento, disponibilidad y extremos consecutivos',
    async () => {
      assert.deepEqual(await check(other.get(query)), []);
      await check(other.get(route), 404);
      await check(other.patch(route + '/cancel', { reason: 'Cambio' }), 404);
      await check(other.get(availability + '&excludeId=' + id), 404);
      assert.deepEqual(await check(owner.get(availability)), [
        { start: '08:00', end: '09:00' },
        { start: '10:00', end: '12:00' },
      ]);
      await check(reception.post(path, { ...booking, start: '10:00' }), 201);
      await check(owner.patch(route + '/no-show', {}), 409);
      await check(
        owner.patch(route + '/reschedule', { ...slot, start: '09:30' }),
        409,
      );
      const appointment = await check(reception.get(route));
      assert.equal(appointment.start, '09:00');
      assert.deepEqual(appointment.workshop, {
        name: 'Agenda A',
        address: 'Calle Taller 123',
        locality: 'Rosario',
      });
    },
  );
  await t.test('historial, cancelación y recuperación del cupo', async () => {
    await check(
      owner.patch(route + '/reason', { reason: 'Cambio de filtros' }),
    );
    await check(
      reception.patch(route + '/reschedule', { ...slot, start: '08:00' }),
    );
    await check(owner.patch(route + '/cancel', { reason: '  ' }), 400);
    await check(reception.patch(route + '/cancel', { reason: 'Viaje' }));
    await check(owner.patch(route + '/reschedule', slot), 409);
    const detail = await check(owner.get(route));
    assert.equal(detail.status, 'CANCELLED');
    assert.deepEqual(
      detail.history.map((e) => e.action),
      ['CREATED', 'EDITED', 'RESCHEDULED', 'CANCELLED'],
    );
    assert.equal(detail.history[1].snapshot.start, '09:00');
    assert.equal(detail.history[2].snapshot.start, '08:00');
    assert.equal(detail.history[3].cancellationReason, 'Viaje');
    assert.equal(detail.history[3].userName, 'Recepción A');
    assert.ok(detail.history.every((e) => e.userId && e.createdAt));
    await check(owner.post(path, { ...booking, start: '08:00' }), 201);
  });
  await t.test(
    'ausencia y capacidad de dos con turnos consecutivos',
    async () => {
      const past = await check(
        owner.post(path, { ...booking, date: '2020-01-06' }),
        201,
      );
      assert.equal(
        (await check(reception.patch(path + '/' + past.id + '/no-show', {})))
          .status,
        'NO_SHOW',
      );
      await check(
        owner.post('/work-orders', {
          appointmentId: past.id,
          mileage: 15,
          reportedIssue: 'Control',
        }),
        409,
      );
      await check(owner.put(schedule, { ...settings, capacity: 2 }));
      await check(owner.post(path, booking), 201);
      await check(
        owner.post(path, { ...booking, start: '08:30', duration: 120 }),
        201,
      );
      await check(owner.post(path, { ...booking, start: '10:15' }), 409);
    },
  );
  await t.test('Ingreso atómico, reintentos y alta habitual', async () => {
    const db = api.app.get(PrismaService);
    const orders = '/work-orders';
    const appointment = await check(
      owner.post(path, { ...booking, date: '2099-01-12' }),
      201,
    );
    const detail = () => check(owner.get(path + '/' + appointment.id));
    const input = {
      appointmentId: appointment.id,
      mileage: 12345,
      reportedIssue: 'Revisar pastillas',
    };
    await check(other.post(orders, input), 404);
    await check(mechanic.post(orders, input), 403);
    await check(
      owner.post(orders, { ...input, vehicleId: foreign.vehicleId }),
      400,
    );
    await check(owner.post(orders, { ...input, appointmentId: id }), 409);
    const before = await db.workOrder.count();
    const vehicle = () =>
      db.vehicle.findUniqueOrThrow({ where: { id: local.vehicleId } });
    const original = await vehicle();
    // Forzar un fallo en el último paso, después de crear la OT y actualizar la ficha.
    await db.$executeRaw`ALTER TABLE turno_evento ADD CONSTRAINT fallo_ingreso CHECK (action <> 'RECEIVED')`;
    try {
      await check(owner.post(orders, input), 500);
      assert.equal(await db.workOrder.count(), before);
      assert.deepEqual(await vehicle(), original);
      const pending = await detail();
      assert.equal(pending.status, 'SCHEDULED');
      assert.equal(pending.workOrderId, null);
      assert.equal(pending.history.length, 1);
    } finally {
      await db.$executeRaw`ALTER TABLE turno_evento DROP CONSTRAINT fallo_ingreso`;
    }
    const [first, second] = await Promise.all([
      check(reception.post(orders, input), 201),
      check(owner.post(orders, { ...input, ...local }), 201),
    ]);
    assert.equal(first.id, second.id);
    assert.equal(first.customerId, local.customerId);
    assert.equal(first.vehicleId, local.vehicleId);
    assert.equal(first.reportedIssue, input.reportedIssue);
    assert.equal(first.number, 'OT-0001');
    const retry = await check(
      owner.post(orders, { ...input, mileage: 99999 }),
      201,
    );
    assert.equal(retry.id, first.id);
    assert.equal((await vehicle()).mileage, input.mileage);
    assert.equal(await db.workOrder.count(), before + 1);
    const received = await detail();
    assert.equal(received.status, 'RECEIVED');
    assert.equal(received.workOrderId, first.id);
    assert.deepEqual(
      received.history.map((e) => e.action),
      ['CREATED', 'RECEIVED'],
    );
    await check(
      owner.patch(path + '/' + appointment.id + '/cancel', {
        reason: 'Cambio',
      }),
      409,
    );
    const regular = await check(
      owner.post(orders, {
        ...local,
        mileage: 12346,
        reportedIssue: 'Control',
      }),
      201,
    );
    assert.equal(regular.number, 'OT-0002');
    assert.equal((await detail()).workOrderId, first.id);
  });
  await t.test(
    'Reserva provisoria, reprogramación y vínculo por etapas',
    async () => {
      const data = {
        ...slot,
        date: '2099-02-02',
        reason: 'Service',
        contactName: 'Contacto de prueba',
        contactPhone: '0000-1234',
        vehicleBrand: 'Ford',
        vehicleModel: 'Ka',
        vehiclePlate: 'abc 123',
      };
      const provisional = await check(reception.post(path, data), 201);
      assert.equal(provisional.customer, null);
      assert.equal(provisional.vehicle, null);
      assert.equal(provisional.contactPhone, data.contactPhone);
      const resource = path + '/' + provisional.id;
      const saved = await check(reception.get(resource));
      assert.equal(saved.vehicleBrand, 'Ford');
      assert.equal(saved.vehicleModel, 'Ka');
      assert.equal(saved.vehiclePlate, 'ABC123');
      assert.equal(saved.vehicleDescription, 'Ford Ka · ABC123');
      await check(
        owner.patch(resource + '/reschedule', {
          ...slot,
          date: data.date,
          start: '10:00',
        }),
      );
      const endpoint = resource + '/records';
      await check(other.patch(endpoint, foreign), 404);
      await check(mechanic.patch(endpoint, local), 403);
      await check(
        owner.patch(endpoint, { customerId: foreign.customerId }),
        400,
      );
      await check(owner.patch(endpoint, { vehicleId: foreign.vehicleId }), 400);
      const partial = await check(
        reception.patch(endpoint, { customerId: local.customerId }),
      );
      assert.equal(partial.customer.id, local.customerId);
      assert.equal(partial.vehicle, null);
      const linked = await check(
        reception.patch(endpoint, { vehicleId: local.vehicleId }),
      );
      assert.equal(linked.vehicle.id, local.vehicleId);
      assert.equal(linked.start, '10:00');
      await check(owner.patch(endpoint, local));
      const detail = await check(owner.get(resource));
      assert.deepEqual(
        detail.history.map((e) => e.action),
        ['CREATED', 'RESCHEDULED', 'LINKED', 'LINKED'],
      );
      const byPlate = await check(
        owner.post(path, { ...data, vehicleId: local.vehicleId }),
        201,
      );
      assert.equal(byPlate.customer.id, local.customerId);
      await check(owner.post(path, { ...data, start: '10:00' }), 201);
      await check(owner.post(path, { ...data, start: '10:00' }), 409);
      await check(owner.patch(resource + '/cancel', { reason: 'Cambio' }));
      await check(owner.patch(endpoint, local), 409);
    },
  );

  await t.test(
    'Vincula las fichas nuevas y la OT en un único ingreso',
    async () => {
      const reserved = await check(
        owner.post(path, { ...slot, date: '2099-02-09', reason: 'Control' }),
        201,
      );
      const input = {
        appointmentId: reserved.id,
        customer: { phone: '0000-0263' },
        vehicle: { plate: 'AB987XX' },
        mileage: 100,
        reportedIssue: 'Control',
      };
      const order = await check(reception.post('/work-orders', input), 201);
      const again = await check(reception.post('/work-orders', input), 201);
      assert.equal(again.id, order.id);
      const received = await check(owner.get(path + '/' + reserved.id));
      assert.equal(received.customer.id, order.customerId);
      assert.equal(received.vehicle.id, order.vehicleId);
      assert.equal(received.workOrderId, order.id);
      assert.equal(received.status, 'RECEIVED');
    },
  );

  await t.test('El ingreso revalida titular y fichas activas', async () => {
    const vehicle = await check(
      owner.post('/vehicles', { customerId: local.customerId }),
      201,
    );
    const turn = await check(
      owner.post(path, {
        ...booking,
        date: '2099-01-19',
        vehicleId: vehicle.id,
      }),
      201,
    );
    const post = () =>
      owner.post('/work-orders', {
        appointmentId: turn.id,
        mileage: 42,
        reportedIssue: 'Control',
      });
    const next = await check(
      owner.post('/customers', { phone: '0000-0262' }),
      201,
    );
    const ownership = '/vehicles/' + vehicle.id + '/ownership';
    await check(owner.put(ownership, { customerId: next.id }));
    await check(post(), 400);
    await check(owner.put(ownership, { customerId: local.customerId }));
    await check(owner.patch('/vehicles/' + vehicle.id + '/archive'));
    await check(post(), 400);
    assert.equal(
      (await check(owner.get(path + '/' + turn.id))).status,
      'SCHEDULED',
    );
  });
  await t.test(
    'rechaza fichas archivadas aun con cupo disponible',
    async () => {
      const route = '/vehicles/' + local.vehicleId + '/archive';
      await check(owner.patch(route));
      await check(owner.post(path, { ...booking, start: '11:00' }), 400);
      const vehicle = await check(
        owner.post('/vehicles', { customerId: local.customerId }),
        201,
      );
      const pending = await check(
        owner.post(path, {
          ...booking,
          date: '2099-01-26',
          vehicleId: vehicle.id,
        }),
        201,
      );
      await check(owner.patch('/customers/' + local.customerId + '/archive'));
      await check(
        owner.post('/work-orders', {
          appointmentId: pending.id,
          mileage: 15,
          reportedIssue: 'Control',
        }),
        400,
      );
      await check(
        owner.post(path, { ...booking, start: '11:00', vehicleId: vehicle.id }),
        400,
      );
    },
  );
});
