const { pdfText } = require('../pdf-text.cjs');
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

const { startApi } = setup('work_order_management_http');
const route = '/work-orders';

async function ok(promise, status = 200) {
  const response = await promise;
  assert.equal(response.status, status, response.text);
  return response.body;
}

test('TS-36 · Gestión operativa, tablero e historial de estados', async (t) => {
  const api = await startApi();
  t.after(() => api.app.close());
  const prisma = api.app.get(PrismaService);

  const { browser: owner, me } = await registerOwner(api, {
    workshopName: 'Taller A',
    ownerName: 'Dueño A',
    email: 'gestion-a@example.test',
  });
  const { browser: other } = await registerOwner(api, {
    workshopName: 'Taller B',
    ownerName: 'Dueño B',
    email: 'gestion-b@example.test',
  });
  const reception = await inviteAndAccept(api, owner, {
    name: 'Recepción A',
    email: 'gestion-recepcion@example.test',
    role: 'RECEPTION',
  });
  const mechanic = await inviteAndAccept(api, owner, {
    name: 'Mecánico Uno',
    email: 'gestion-mecanico1@example.test',
    role: 'MECHANIC',
  });
  const mechanic2 = await inviteAndAccept(api, owner, {
    name: 'Mecánico Dos',
    email: 'gestion-mecanico2@example.test',
    role: 'MECHANIC',
  });
  const foreignMechanic = await inviteAndAccept(api, other, {
    name: 'Mecánico B',
    email: 'gestion-mecanico-b@example.test',
    role: 'MECHANIC',
  });
  const userId = async (browser) => (await ok(browser.get('/auth/me'))).user.id;
  const ids = {
    owner: me.user.id,
    foreignOwner: await userId(other),
    reception: await userId(reception),
    mechanic: await userId(mechanic),
    mechanic2: await userId(mechanic2),
    foreignMechanic: await userId(foreignMechanic),
  };

  const customer = await ok(
    owner.post('/customers', { phone: '0000-0036' }),
    201,
  );
  const vehicle = await ok(
    owner.post('/vehicles', { customerId: customer.id, plate: 'AB036CD' }),
    201,
  );
  const foreignCustomer = await ok(
    other.post('/customers', { phone: '0000-0136' }),
    201,
  );
  const foreignVehicle = await ok(
    other.post('/vehicles', { customerId: foreignCustomer.id }),
    201,
  );
  const open = (browser = reception, reportedIssue = 'No arranca') =>
    ok(
      browser.post(route, {
        customerId: customer.id,
        vehicleId: vehicle.id,
        reportedIssue,
        mileage: 10000,
      }),
      201,
    );
  const move = async (browser, order, expectedStatus, status, note, version) =>
    browser.post(`${route}/${order.id}/status`, {
      expectedStatus,
      expectedStatusVersion:
        version ?? (await ok(owner.get(`${route}/${order.id}`))).statusVersion,
      status,
      ...(note === undefined ? {} : { note }),
    });
  const historyOf = (browser, order) =>
    ok(browser.get(`${route}/${order.id}/history`));

  await t.test(
    'TS-67 · control versionado por OT, permisos, búsqueda y métricas',
    async () => {
      const order = await open();
      const url = route + '/' + order.id;
      const path = url + '/inspection';
      const checks = [
        'oil',
        'tires',
        'coolant',
        'lights',
        'brakeFluid',
        'wipers',
        'leaks',
        'brakes',
      ].map((key) => ({
        key,
        result: key === 'oil' ? 'critical' : 'pending',
        note: '',
      }));
      const payload = { version: 0, checks, notes: 'Revisar' };
      assert.equal((await other.put(path, payload)).status, 404);
      assert.equal((await mechanic.put(path, payload)).status, 403);
      assert.equal((await reception.put(path, payload)).status, 403);
      assert.equal(
        (
          await owner.put(path, {
            ...payload,
            checks: checks.map(() => checks[0]),
          })
        ).status,
        400,
      );
      await ok(owner.put(url + '/mechanic', { mechanicId: ids.mechanic }));
      assert.equal((await mechanic2.put(path, payload)).status, 404);
      const saved = await ok(mechanic.put(path, payload));
      assert.equal(saved.inspection.author.id, ids.mechanic);
      assert.equal(saved.inspection.version, 1);
      assert.equal((await owner.put(path, payload)).status, 409);
      const edits = await Promise.all(
        [owner, mechanic].map((user) =>
          user.put(path, { ...payload, version: 1 }),
        ),
      );
      assert.deepEqual(edits.map((r) => r.status).sort(), [200, 409]);
      const board = await ok(
        owner.get(
          route + '?page=1&limit=1&q=mecanico%20uno&sort=number&direction=desc',
        ),
      );
      assert.equal(board.items[0].id, order.id);
      assert.equal(board.items[0].inspectionSummary.critical, 1);
      const history = await ok(
        owner.get('/vehicles/' + vehicle.id + '/history'),
      );
      assert.equal(
        history.workOrders.items.find((row) => row.id === order.id)
          .inspectionSummary.critical,
        1,
      );
      const rendered = await owner.raw('GET', url + '/pdf');
      assert.equal(rendered.status, 200);
      const pdf = pdfText(Buffer.from(await rendered.arrayBuffer()));
      assert.ok(pdf.includes('Nivel de aceite del motor'));
      assert.ok(pdf.includes('Crítico'));
      assert.ok(board.indicators.active >= board.total);
      assert.ok(board.counts.RECEIVED >= 1);
      const byPlate = await ok(owner.get(route + '?page=1&q=AB%20036%20CD'));
      assert.ok(byPlate.items.some((item) => item.id === order.id));
      assert.equal((await ok(other.get(route + '?page=1&q=AB036CD'))).total, 0);
      await ok(
        owner.post(url + '/status', {
          status: 'CANCELLED',
          expectedStatus: 'RECEIVED',
          expectedStatusVersion: 0,
          note: 'Cancelada',
        }),
      );
      assert.equal(
        (await owner.put(path, { ...payload, version: 2 })).status,
        409,
      );
      assert.equal((await ok(owner.get(url))).inspection.version, 2);
    },
  );
  await t.test(
    'TS-37: el selector expone mecánicos y dueños activos del taller a quienes pueden asignar',
    async () => {
      const mechanics = `${route}/mechanics`;
      assert.deepEqual(await ok(reception.get(mechanics)), [
        { id: ids.owner, name: 'Dueño A', role: 'OWNER' },
        { id: ids.mechanic2, role: 'MECHANIC', name: 'Mecánico Dos' },
        { id: ids.mechanic, role: 'MECHANIC', name: 'Mecánico Uno' },
      ]);
      assert.deepEqual(await ok(other.get(mechanics)), [
        { id: ids.foreignOwner, name: 'Dueño B', role: 'OWNER' },
        { id: ids.foreignMechanic, role: 'MECHANIC', name: 'Mecánico B' },
      ]);
      assert.equal((await mechanic.get(mechanics)).status, 403);
      assert.equal((await new Browser(api).get(mechanics)).status, 401);
    },
  );

  await t.test(
    'el alta deja el historial inicial y la ficha expone los nuevos campos',
    async () => {
      const order = await open();
      assert.equal(order.statusChangedAt, order.createdAt);
      assert.equal(order.statusVersion, 0);
      assert.equal(order.mechanic, null);
      assert.deepEqual(order.items, []);
      const history = await historyOf(owner, order);
      assert.deepEqual(history, [
        {
          id: history[0].id,
          fromStatus: null,
          toStatus: 'RECEIVED',
          note: null,
          createdAt: order.createdAt,
          user: { id: ids.reception, name: 'Recepción A' },
        },
      ]);
    },
  );

  await t.test(
    'OT-04/05: el diagnóstico se guarda aparte del problema informado',
    async () => {
      const order = await open(reception, 'Ruido en el tren delantero');
      const url = `${route}/${order.id}/diagnosis`;
      const updated = await ok(
        mechanic.put(url, {
          diagnosis: '  Bujes de parrilla gastados  ',
          technicalNotes: 'Revisar rótulas en la próxima visita',
        }),
      );
      assert.equal(updated.reportedIssue, 'Ruido en el tren delantero');
      assert.equal(updated.diagnosis, 'Bujes de parrilla gastados');
      assert.equal(
        updated.technicalNotes,
        'Revisar rótulas en la próxima visita',
      );
      assert.deepEqual(updated.diagnosisBy, {
        id: ids.mechanic,
        name: 'Mecánico Uno',
      });
      // El mecánico que trabaja una orden sin asignar la toma.
      assert.deepEqual(updated.mechanic, {
        id: ids.mechanic,
        name: 'Mecánico Uno',
      });
      assert.ok(updated.diagnosisAt);
      // Sin cambios de estado: el diagnóstico no toca el historial.
      assert.equal((await historyOf(owner, order)).length, 1);

      const cleared = await ok(
        owner.put(url, { diagnosis: 'Bujes y rótulas', technicalNotes: null }),
      );
      assert.equal(cleared.technicalNotes, null);
      assert.deepEqual(cleared.diagnosisBy, { id: ids.owner, name: 'Dueño A' });

      for (const body of [
        {},
        { diagnosis: '   ' },
        { diagnosis: 'x'.repeat(4001) },
        { diagnosis: 'ok', technicalNotes: 'x'.repeat(4001) },
        { diagnosis: 'ok', workshopId: me.workshop.id },
      ]) {
        assert.equal((await owner.put(url, body)).status, 400);
      }
      assert.equal((await other.put(url, { diagnosis: 'Ajeno' })).status, 404);
      assert.equal(
        (await new Browser(api).put(url, { diagnosis: 'Anónimo' })).status,
        401,
      );
    },
  );

  await t.test(
    'asigna mecánicos o dueños activos del mismo taller y solo Dueño o Recepción',
    async () => {
      const order = await open();
      const url = `${route}/${order.id}/mechanic`;
      const assigned = await ok(
        reception.put(url, { mechanicId: ids.mechanic2 }),
      );
      assert.deepEqual(assigned.mechanic, {
        id: ids.mechanic2,
        name: 'Mecánico Dos',
      });
      assert.equal(
        (await mechanic.put(url, { mechanicId: ids.mechanic })).status,
        403,
      );

      for (const mechanicId of [
        ids.foreignMechanic,
        ids.reception,
        ids.foreignOwner,
        randomUUID(),
      ]) {
        const rejected = await owner.put(url, { mechanicId });
        assert.equal(rejected.status, 400, rejected.text);
        assert.ok(rejected.body.fields.mechanicId);
      }
      assert.equal((await owner.put(url, {})).status, 400);
      assert.equal((await owner.put(url, { mechanicId: 'x' })).status, 400);
      assert.equal(
        (await other.put(url, { mechanicId: ids.foreignMechanic })).status,
        404,
      );

      // Un mecánico desactivado ya no se puede asignar.
      const employees = await ok(owner.get('/employees'));
      const membership = employees.find(
        (e) => e.email === 'gestion-mecanico2@example.test',
      );
      await ok(
        owner.patch(`/employees/${membership.id}`, { status: 'INACTIVE' }),
      );
      assert.deepEqual(await ok(reception.get(`${route}/mechanics`)), [
        { id: ids.owner, name: 'Dueño A', role: 'OWNER' },
        { id: ids.mechanic, role: 'MECHANIC', name: 'Mecánico Uno' },
      ]);
      assert.equal(
        (await owner.put(url, { mechanicId: ids.mechanic2 })).status,
        400,
      );
      await ok(
        owner.patch(`/employees/${membership.id}`, { status: 'ACTIVE' }),
      );

      const self = await ok(owner.put(url, { mechanicId: ids.owner }));
      assert.deepEqual(self.mechanic, { id: ids.owner, name: 'Dueño A' });
      const filtered = await ok(
        reception.get(route + '?mechanicId=' + ids.owner),
      );
      assert.ok(filtered.items.some((item) => item.id === order.id));
      const unassigned = await ok(owner.put(url, { mechanicId: null }));
      assert.equal(unassigned.mechanic, null);
      const edited = await ok(
        reception.patch(route + '/' + order.id, {
          version: unassigned.editVersion,
          reason: 'Trabaja el dueño',
          mechanicId: ids.owner,
        }),
      );
      assert.deepEqual(edited.mechanic, self.mechanic);
    },
  );

  await t.test(
    'OT-06/12/13: transiciones válidas con historial; las rechazadas no cambian nada',
    async () => {
      const order = await open();
      const url = `${route}/${order.id}`;
      const snapshot = async () => ({
        order: await ok(owner.get(url)),
        history: await historyOf(owner, order),
      });

      // Transición inválida, estado esperado viejo, rol sin permiso y cancelación sin motivo.
      const before = await snapshot();
      const invalid = await move(owner, order, 'RECEIVED', 'RECEIVED');
      assert.equal(invalid.status, 409);
      assert.equal(invalid.body.code, 'INVALID_TRANSITION');
      const stale = await move(owner, order, 'IN_REPAIR', 'IN_TESTING');
      assert.equal(stale.status, 409);
      assert.equal(stale.body.code, 'STATUS_CHANGED');
      assert.equal(stale.body.currentStatus, 'RECEIVED');
      assert.equal(
        (await move(mechanic, order, 'RECEIVED', 'CANCELLED', 'No')).status,
        403,
      );
      const noReason = await move(owner, order, 'RECEIVED', 'CANCELLED');
      assert.equal(noReason.status, 400);
      assert.ok(noReason.body.fields.note);
      const noVersion = await owner.post(`${url}/status`, {
        expectedStatus: 'RECEIVED',
        status: 'IN_DIAGNOSIS',
      });
      assert.equal(noVersion.status, 400);
      assert.ok(noVersion.body.fields.expectedStatusVersion);
      assert.equal((await move(owner, order, 'RECEIVED', 'NOPE')).status, 400);
      assert.equal(
        (await move(other, order, 'RECEIVED', 'IN_DIAGNOSIS')).status,
        404,
      );
      assert.deepEqual(await snapshot(), before);

      // Recorrido completo: el mecánico hace las técnicas y Recepción las de gestión.
      let current = await ok(move(mechanic, order, 'RECEIVED', 'IN_DIAGNOSIS'));
      assert.equal(current.status, 'IN_DIAGNOSIS');
      assert.deepEqual(current.mechanic, {
        id: ids.mechanic,
        name: 'Mecánico Uno',
      });
      // Las opciones dependen del rol de quien consulta.
      assert.deepEqual(current.allowedTransitions, [
        'IN_REPAIR',
        'IN_TESTING',
        'READY_FOR_DELIVERY',
      ]);
      assert.deepEqual((await ok(reception.get(url))).allowedTransitions, [
        'IN_REPAIR',
        'AWAITING_APPROVAL',
        'IN_TESTING',
        'READY_FOR_DELIVERY',
        'DELIVERED',
        'CANCELLED',
      ]);
      assert.equal(
        (await move(mechanic, order, 'IN_DIAGNOSIS', 'AWAITING_APPROVAL'))
          .status,
        403,
      );
      await ok(
        move(
          reception,
          order,
          'IN_DIAGNOSIS',
          'AWAITING_APPROVAL',
          'Presupuesto enviado',
        ),
      );
      await ok(
        move(
          reception,
          order,
          'AWAITING_APPROVAL',
          'IN_REPAIR',
          'Aprobado por teléfono',
        ),
      );
      await ok(move(mechanic, order, 'IN_REPAIR', 'IN_TESTING'));
      current = await ok(
        move(mechanic, order, 'IN_TESTING', 'READY_FOR_DELIVERY'),
      );
      assert.ok(current.finishedAt);
      assert.equal(current.deliveredAt, null);
      const previousVersion = current.statusVersion;
      // Reabrir quita la finalización y volver a terminar la renueva.
      current = await ok(
        move(owner, order, 'READY_FOR_DELIVERY', 'IN_REPAIR', 'Pierde aceite'),
      );
      assert.equal(current.finishedAt, null);
      assert.ok(
        (await ok(owner.get(route + '?view=board&page=1'))).items.some(
          (o) => o.id === order.id && o.status === 'IN_REPAIR',
        ),
      );
      current = await ok(
        move(mechanic, order, 'IN_REPAIR', 'READY_FOR_DELIVERY'),
      );
      assert.equal(current.statusVersion, previousVersion + 2);
      const oldDelivery = await move(
        reception,
        order,
        'READY_FOR_DELIVERY',
        'DELIVERED',
        undefined,
        previousVersion,
      );
      assert.equal(oldDelivery.status, 409);
      assert.equal(oldDelivery.body.code, 'STATUS_CHANGED');
      assert.equal(oldDelivery.body.currentStatus, 'READY_FOR_DELIVERY');
      assert.equal(
        oldDelivery.body.currentStatusVersion,
        current.statusVersion,
      );
      assert.equal(
        (await move(mechanic, order, 'READY_FOR_DELIVERY', 'DELIVERED')).status,
        403,
      );
      current = await ok(
        move(reception, order, 'READY_FOR_DELIVERY', 'DELIVERED'),
      );
      assert.equal(current.status, 'DELIVERED');
      assert.ok(current.finishedAt && current.deliveredAt);
      assert.equal(current.statusChangedAt, current.deliveredAt);
      assert.deepEqual(current.allowedTransitions, []);

      const history = await historyOf(mechanic, order);
      assert.deepEqual(
        history.map((h) => [h.fromStatus, h.toStatus, h.user.id, h.note]),
        [
          [null, 'RECEIVED', ids.reception, null],
          ['RECEIVED', 'IN_DIAGNOSIS', ids.mechanic, null],
          [
            'IN_DIAGNOSIS',
            'AWAITING_APPROVAL',
            ids.reception,
            'Presupuesto enviado',
          ],
          [
            'AWAITING_APPROVAL',
            'IN_REPAIR',
            ids.reception,
            'Aprobado por teléfono',
          ],
          ['IN_REPAIR', 'IN_TESTING', ids.mechanic, null],
          ['IN_TESTING', 'READY_FOR_DELIVERY', ids.mechanic, null],
          ['READY_FOR_DELIVERY', 'IN_REPAIR', ids.owner, 'Pierde aceite'],
          ['IN_REPAIR', 'READY_FOR_DELIVERY', ids.mechanic, null],
          ['READY_FOR_DELIVERY', 'DELIVERED', ids.reception, null],
        ],
      );
      assert.equal(history.at(-1).createdAt, current.deliveredAt);

      // Una orden entregada ya no admite cambios.
      const closed = await snapshot();
      assert.equal(
        (await move(owner, order, 'DELIVERED', 'IN_REPAIR')).status,
        409,
      );
      for (const response of [
        await owner.put(`${url}/diagnosis`, { diagnosis: 'Tarde' }),
        await owner.put(`${url}/mechanic`, { mechanicId: null }),
        await owner.post(`${url}/items`, {
          operationId: randomUUID(),
          type: 'SERVICE',
          description: 'Tarde',
          quantity: 1,
        }),
      ]) {
        assert.equal(response.status, 409, response.text);
        assert.equal(response.body.code, 'WORK_ORDER_CLOSED');
      }
      assert.deepEqual(await snapshot(), closed);

      // TS-78: entrega directa, con los permisos e historial de una entrega normal.
      const direct = await open();
      assert.equal(
        (await move(mechanic, direct, 'RECEIVED', 'DELIVERED')).status,
        403,
      );
      const delivered = await ok(move(owner, direct, 'RECEIVED', 'DELIVERED'));
      assert.equal(delivered.status, 'DELIVERED');
      assert.ok(delivered.finishedAt);
      assert.equal(delivered.finishedAt, delivered.deliveredAt);
      assert.deepEqual(
        (await historyOf(owner, direct)).map((event) => event.toStatus),
        ['RECEIVED', 'DELIVERED'],
      );

      // Cancelar exige motivo y lo guarda.
      const cancelled = await open();
      const result = await ok(
        move(owner, cancelled, 'RECEIVED', 'CANCELLED', 'El cliente desistió'),
      );
      assert.ok(result.cancelledAt);
      assert.equal(
        (await historyOf(owner, cancelled)).at(-1).note,
        'El cliente desistió',
      );
    },
  );

  await t.test(
    'dos cambios simultáneos sobre el mismo estado: gana uno y el otro recibe 409',
    async () => {
      const order = await open();
      const responses = await Promise.all([
        move(
          owner,
          order,
          'RECEIVED',
          'IN_DIAGNOSIS',
          undefined,
          order.statusVersion,
        ),
        move(
          reception,
          order,
          'RECEIVED',
          'CANCELLED',
          'Duplicada',
          order.statusVersion,
        ),
      ]);
      const statuses = responses.map((r) => r.status).sort();
      assert.deepEqual(statuses, [200, 409]);
      const history = await historyOf(owner, order);
      assert.equal(history.length, 2);
      const winner = responses.find((r) => r.status === 200).body;
      assert.equal(history[1].toStatus, winner.status);
    },
  );

  await t.test(
    'OT-07: el tablero muestra solo lo que cada usuario puede ver',
    async () => {
      const mine = await open(reception, 'Asignada al mecánico uno');
      await ok(
        owner.put(`${route}/${mine.id}/mechanic`, { mechanicId: ids.mechanic }),
      );
      const theirs = await open(reception, 'Asignada al mecánico dos');
      await ok(
        owner.put(`${route}/${theirs.id}/mechanic`, {
          mechanicId: ids.mechanic2,
        }),
      );
      const free = await open(reception, 'Sin asignar');
      await ok(
        other.post(route, {
          customerId: foreignCustomer.id,
          vehicleId: foreignVehicle.id,
          reportedIssue: 'De otro taller',
          mileage: 10000,
        }),
        201,
      );

      const board = await ok(owner.get(route));
      assert.equal(board.truncated, false);
      const boardIds = board.items.map((o) => o.id);
      for (const order of [mine, theirs, free])
        assert.ok(boardIds.includes(order.id));
      // Por defecto, solo activas.
      assert.ok(
        board.items.every(
          (o) => !['DELIVERED', 'CANCELLED'].includes(o.status),
        ),
      );
      const card = board.items.find((o) => o.id === mine.id);
      assert.deepEqual(card, {
        id: mine.id,
        number: mine.number,
        status: 'RECEIVED',
        estimatedDeliveryAt: null,
        inspectionSummary: { total: 8, reviewed: 0, observed: 0, critical: 0 },
        statusVersion: mine.statusVersion,
        editVersion: 1,
        statusChangedAt: mine.statusChangedAt,
        receivedAt: mine.receivedAt,
        reportedIssue: 'Asignada al mecánico uno',
        mechanic: { id: ids.mechanic, name: 'Mecánico Uno' },
        vehicle: { id: vehicle.id, plate: 'AB036CD', brand: null, model: null },
        customer: { id: customer.id, name: null, phone: '0000-0036' },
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
      // Ninguna orden de otro taller.
      const foreignBoard = await ok(other.get(route));
      assert.ok(foreignBoard.items.every((o) => !boardIds.includes(o.id)));
      assert.equal(foreignBoard.items.length, 1);

      // El mecánico ve sus órdenes y las sin asignar; las de otro mecánico, como inexistentes.
      const mechanicCards = (await ok(mechanic.get(route))).items;
      assert.deepEqual(
        mechanicCards.find((order) => order.id === mine.id).allowedTransitions,
        ['IN_DIAGNOSIS', 'IN_REPAIR', 'IN_TESTING', 'READY_FOR_DELIVERY'],
      );
      const mechanicBoard = mechanicCards.map((o) => o.id);
      assert.ok(mechanicBoard.includes(mine.id));
      assert.ok(mechanicBoard.includes(free.id));
      assert.ok(!mechanicBoard.includes(theirs.id));
      const hidden = await mechanic.get(`${route}/${theirs.id}`);
      assert.equal(hidden.status, 404);
      assert.equal(hidden.body.code, 'WORK_ORDER_NOT_FOUND');
      for (const response of [
        await mechanic.get(`${route}/${theirs.id}/history`),
        await move(mechanic, theirs, 'RECEIVED', 'IN_DIAGNOSIS'),
        await mechanic.put(`${route}/${theirs.id}/diagnosis`, {
          diagnosis: 'x',
        }),
        await mechanic.post(`${route}/${theirs.id}/items`, {
          operationId: randomUUID(),
          type: 'PART',
          description: 'Filtro',
          quantity: 1,
        }),
      ]) {
        assert.equal(response.status, 404, response.text);
      }

      // Filtros: estado, mecánico, sin asignar, fechas y límite.
      const byMechanic = await ok(
        owner.get(`${route}?mechanicId=${ids.mechanic2}`),
      );
      assert.deepEqual(
        byMechanic.items.map((o) => o.id),
        [theirs.id],
      );
      const unassigned = await ok(owner.get(`${route}?mechanicId=unassigned`));
      assert.ok(unassigned.items.every((o) => o.mechanic === null));
      assert.ok(unassigned.items.some((o) => o.id === free.id));
      const delivered = await ok(
        owner.get(`${route}?status=DELIVERED,CANCELLED`),
      );
      assert.ok(delivered.items.length >= 2);
      assert.ok(
        delivered.items.every((o) =>
          ['DELIVERED', 'CANCELLED'].includes(o.status),
        ),
      );
      const future = await ok(
        owner.get(`${route}?receivedFrom=2999-01-01T00:00:00Z`),
      );
      assert.deepEqual(future.items, []);
      for (const field of ['receivedFrom', 'receivedTo']) {
        const response = await owner.get(`${route}?${field}=2026-W50-3`);
        assert.equal(response.status, 400, response.text);
        assert.ok(response.body.fields[field]);
      }
      const limited = await ok(owner.get(`${route}?limit=1`));
      assert.equal(limited.items.length, 1);
      assert.equal(limited.truncated, true);
      // Orden del tablero: el último cambio de estado primero.
      assert.equal(limited.items[0].id, free.id);
      for (const query of [
        'status=PAID',
        'mechanicId=x',
        'limit=0',
        'limit=501',
        'receivedFrom=ayer',
      ]) {
        assert.equal((await owner.get(`${route}?${query}`)).status, 400, query);
      }
      assert.equal((await new Browser(api).get(route)).status, 401);
    },
  );

  await t.test(
    'OT-08: servicios y repuestos idempotentes por operationId y anulables',
    async () => {
      const order = await open();
      const url = `${route}/${order.id}/items`;
      const part = {
        operationId: randomUUID(),
        type: 'PART',
        description: '  Pastillas de freno  ',
        code: 'FR-021',
        quantity: '2.500',
      };
      const first = await mechanic.post(url, part);
      assert.equal(first.status, 201, first.text);
      assert.deepEqual(first.body, {
        id: first.body.id,
        operationId: part.operationId,
        type: 'PART',
        description: 'Pastillas de freno',
        code: 'FR-021',
        quantity: '2.5',
        createdAt: first.body.createdAt,
        voidedAt: null,
        voidReason: null,
        loadedBy: { id: ids.mechanic, name: 'Mecánico Uno' },
        voidedBy: null,
      });

      // Reintentos secuenciales y simultáneos: una sola línea.
      const retry = await mechanic.post(
        `${route}/${order.id.toUpperCase()}/items`,
        {
          ...part,
          quantity: 2.5,
        },
      );
      assert.equal(retry.status, 200);
      assert.deepEqual(retry.body, first.body);
      const service = {
        operationId: randomUUID(),
        type: 'SERVICE',
        description: 'Cambio de pastillas',
        quantity: 1,
      };
      const parallel = await Promise.all(
        Array.from({ length: 4 }, () => owner.post(url, service)),
      );
      assert.deepEqual(
        parallel.map((r) => r.status).sort(),
        [200, 200, 200, 201],
      );
      assert.equal(new Set(parallel.map((r) => r.body.id)).size, 1);

      // El mismo operationId con otros datos o en otra orden no se reutiliza.
      const reused = await owner.post(url, { ...part, quantity: 3 });
      assert.equal(reused.status, 409);
      assert.equal(reused.body.code, 'OPERATION_ID_REUSED');
      const otherOrder = await open();
      assert.equal(
        (await owner.post(`${route}/${otherOrder.id}/items`, part)).status,
        409,
      );
      // Otro taller puede usar el mismo id sin chocar ni ver la línea.
      const foreignOrder = await ok(
        other.post(route, {
          customerId: foreignCustomer.id,
          vehicleId: foreignVehicle.id,
          reportedIssue: 'Ajena',
          mileage: 10000,
        }),
        201,
      );
      assert.equal(
        (await other.post(`${route}/${foreignOrder.id}/items`, part)).status,
        201,
      );
      assert.equal(
        (await other.post(url, { ...part, operationId: randomUUID() })).status,
        404,
      );

      for (const body of [
        { ...part, operationId: 'x' },
        { ...part, operationId: randomUUID(), type: 'LABOR' },
        { ...part, operationId: randomUUID(), description: ' ' },
        { ...part, operationId: randomUUID(), quantity: 0 },
        { ...part, operationId: randomUUID(), quantity: '-1' },
        { ...part, operationId: randomUUID(), quantity: '1.0001' },
        { ...part, operationId: randomUUID(), price: 100 },
      ]) {
        assert.equal(
          (await owner.post(url, body)).status,
          400,
          JSON.stringify(body),
        );
      }

      // Anulación: una sola vez, con motivo; la línea sigue en la ficha.
      const voidUrl = `${url}/${first.body.id}/void`;
      assert.equal((await owner.post(voidUrl, {})).status, 400);
      assert.equal(
        (await other.post(voidUrl, { reason: 'Ajeno' })).status,
        404,
      );
      assert.equal(
        (await owner.post(`${url}/${randomUUID()}/void`, { reason: 'x' })).body
          .code,
        'ITEM_NOT_FOUND',
      );
      const voided = await ok(
        mechanic.post(voidUrl, { reason: 'Cargado de más' }),
      );
      assert.equal(voided.voidReason, 'Cargado de más');
      assert.deepEqual(voided.voidedBy, {
        id: ids.mechanic,
        name: 'Mecánico Uno',
      });
      const again = await owner.post(voidUrl, { reason: 'Otra vez' });
      assert.equal(again.status, 409);
      assert.equal(again.body.code, 'ITEM_ALREADY_VOIDED');

      const detail = await ok(owner.get(`${route}/${order.id}`));
      assert.deepEqual(
        detail.items.map((i) => [
          i.type,
          i.description,
          i.quantity,
          i.voidedAt !== null,
        ]),
        [
          ['PART', 'Pastillas de freno', '2.5', true],
          ['SERVICE', 'Cambio de pastillas', '1', false],
        ],
      );
      assert.equal(
        await prisma.workOrderItem.count({
          where: { workshopId: me.workshop.id, workOrderId: order.id },
        }),
        2,
      );
    },
  );

  await t.test(
    'TS-67 · configuración aislada, etapas omitidas y plantillas históricas',
    async () => {
      const path = route + '/settings';
      const config = await ok(other.get(path));
      assert.equal(config.points.length, 8);
      const body = {
        version: 0,
        disabled: [
          'IN_DIAGNOSIS',
          'IN_REPAIR',
          'AWAITING_APPROVAL',
          'IN_TESTING',
          'READY_FOR_DELIVERY',
        ],
        labels: ['Batería', 'Correas'],
      };
      assert.equal((await reception.put(path, body)).status, 403);
      assert.equal(
        (await other.put(path, { ...body, disabled: ['RECEIVED'] })).status,
        400,
      );
      assert.equal(
        (await other.put(path, { ...body, labels: ['Luz', ' luz '] })).status,
        400,
      );
      const occupied = await open();
      await ok(
        owner.post(route + '/' + occupied.id + '/status', {
          status: 'IN_DIAGNOSIS',
          expectedStatus: 'RECEIVED',
          expectedStatusVersion: 0,
        }),
      );
      assert.equal((await owner.put(path, body)).body.code, 'STATUS_IN_USE');
      const saved = await ok(other.put(path, body));
      assert.equal((await other.put(path, body)).status, 409);
      assert.equal((await ok(owner.get(path))).points.length, 8);
      const board = await ok(other.get(route + '?page=1'));
      assert.deepEqual(board.disabledStatuses, body.disabled);
      const card = board.items.find((o) => o.status === 'RECEIVED');
      assert.deepEqual(card.allowedTransitions.sort(), [
        'CANCELLED',
        'DELIVERED',
      ]);
      assert.equal(card.inspectionSummary.total, 2);
      const url = route + '/' + card.id;
      assert.equal(
        (
          await other.post(url + '/status', {
            expectedStatus: 'RECEIVED',
            expectedStatusVersion: 0,
            status: 'IN_DIAGNOSIS',
          })
        ).status,
        409,
      );
      const answers = {
        version: 0,
        notes: '',
        checks: saved.points.map(({ key }) => ({
          key,
          result: 'ok',
          note: '',
        })),
      };
      const reviewed = await ok(other.put(url + '/inspection', answers));
      assert.equal(reviewed.inspection.checks[0].label, 'Batería');
      await ok(other.put(path, { ...body, version: 1, labels: [] }));
      assert.equal((await ok(other.get(url))).inspectionPoints.length, 2);
      const document = await other.raw('GET', url + '/pdf');
      assert.ok(
        pdfText(Buffer.from(await document.arrayBuffer())).includes('Batería'),
      );
      await ok(other.put(url + '/inspection', { ...answers, version: 1 }));
      const delivered = await ok(
        other.post(url + '/status', {
          expectedStatus: 'RECEIVED',
          expectedStatusVersion: 0,
          status: 'DELIVERED',
        }),
      );
      assert.ok(delivered.finishedAt);
      assert.equal(delivered.status, 'DELIVERED');
    },
  );

  await t.test(
    'TS-70 · edición auditada, aislamiento, vínculos y concurrencia',
    async () => {
      const original = await ok(
        owner.post('/vehicles', { customerId: customer.id, mileage: 600 }),
        201,
      );
      const newCustomer = await ok(
        owner.post('/customers', { phone: '0000-0070' }),
        201,
      );
      const target = await ok(
        owner.post('/vehicles', { customerId: newCustomer.id }),
        201,
      );
      const order = await ok(
        owner.post(route, {
          vehicleId: original.id,
          customerId: customer.id,
          mileage: 700,
          reportedIssue: 'Inicial',
        }),
        201,
      );
      const path = route + '/' + order.id;
      const edit = {
        version: 0,
        reason: ' Corregir recepción ',
        reportedIssue: 'Falla intermitente',
      };
      await ok(mechanic.patch(path, edit), 403);
      await ok(other.patch(path, edit), 404);
      for (const invalid of [
        { reason: ' ' },
        { mileage: -1 },
        { number: 'XYZ' },
        { mechanicId: ids.foreignMechanic },
        { vehicleId: foreignVehicle.id },
        { customerId: foreignCustomer.id },
        { vehicleId: target.id },
        { reportedIssue: 'Inicial' },
        { estimatedDeliveryAt: '2020-01-01T00:00:00Z' },
      ]) {
        await ok(owner.patch(path, { ...edit, ...invalid }), 400);
      }
      const saved = await ok(
        reception.patch(path, {
          ...edit,
          vehicleId: target.id,
          customerId: newCustomer.id,
          mileage: 800,
          mechanicId: ids.mechanic,
          estimatedDeliveryAt: '2035-01-01T12:00:00Z',
        }),
      );
      assert.equal(saved.number, order.number);
      assert.equal(saved.editVersion, 1);
      await ok(
        owner.put(path + '/mechanic', { editVersion: 0, mechanicId: null }),
        409,
      );
      await ok(
        owner.put(path + '/reception', {
          editVersion: 0,
          estimatedDeliveryAt: null,
          fuelLevel: null,
          damages: null,
          belongings: null,
        }),
        409,
      );
      assert.equal(saved.mechanic.id, ids.mechanic);
      assert.equal(
        (await ok(owner.get('/vehicles/' + original.id))).mileage,
        600,
      );
      assert.equal(
        (await ok(owner.get('/vehicles/' + target.id))).mileage,
        800,
      );
      const event = (await historyOf(owner, order)).at(-1);
      assert.equal(event.user.id, ids.reception);
      assert.equal(event.reason, edit.reason.trim());
      const issue = event.changes.find((c) => c.field === 'reportedIssue');
      assert.equal(issue.before, 'Inicial');
      assert.equal(issue.after, edit.reportedIssue);
      assert.equal((await historyOf(mechanic, order)).length, 1);
      const doc = await owner.raw('GET', path + '/pdf');
      assert.ok(
        pdfText(Buffer.from(await doc.arrayBuffer())).includes(
          edit.reportedIssue,
        ),
      );
      await ok(
        owner.post(route, {
          vehicleId: target.id,
          customerId: newCustomer.id,
          mileage: 900,
          reportedIssue: 'Otra visita',
          receivedAt: '2034-01-01T12:00:00Z',
        }),
        201,
      );
      const responses = await Promise.all(
        [owner, reception].map((user, i) =>
          user.patch(path, { ...edit, version: 1, mileage: 801 + i }),
        ),
      );
      assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
      assert.equal(
        (await ok(owner.get('/vehicles/' + target.id))).mileage,
        900,
      );
      assert.equal((await historyOf(owner, order)).length, 3);
      const draft = await ok(
        owner.post('/estimates/from-work-order', { workOrderId: order.id }),
        201,
      );
      await ok(
        owner.patch(path, {
          ...edit,
          version: 2,
          vehicleId: original.id,
          customerId: customer.id,
        }),
        409,
      );
      await ok(owner.delete('/estimates/' + draft.id), 204);
      assert.equal((await ok(owner.get(path))).identityLock, null);
      assert.deepEqual(
        (await ok(owner.get('/estimates?workOrderId=' + order.id))).items,
        [],
      );
      await ok(move(owner, order, 'RECEIVED', 'IN_DIAGNOSIS'));
      await ok(owner.patch(path, { ...edit, version: 2, mileage: 500 }), 409);
      await ok(owner.patch(path, { ...edit, version: 3, mileage: 500 }));
      await ok(move(owner, order, 'IN_DIAGNOSIS', 'CANCELLED', 'Duplicada'));
      await ok(owner.patch(path, { ...edit, version: 5, mileage: 450 }), 409);
    },
  );

  await t.test(
    'TS-70 · respeta controles, anticipos, kilometraje manual y entrega',
    async () => {
      const order = await open();
      const path = route + '/' + order.id;
      const base = { reason: 'Corrección de ingreso', version: 0 };
      const relink = { ...base, vehicleId: randomUUID() };
      await ok(
        owner.post(path + '/payments', {
          amount: '100.00',
          method: 'CASH',
          operationId: randomUUID(),
        }),
        201,
      );
      const blocked = await owner.patch(path, relink);
      assert.equal(blocked.body.code, 'IDENTITY_LOCKED');
      await ok(owner.patch('/vehicles/' + order.vehicleId, { mileage: 22222 }));
      await ok(owner.patch(path, { ...base, mileage: 11111 }));
      assert.equal(
        (await ok(owner.get('/vehicles/' + order.vehicleId))).mileage,
        22222,
      );
      assert.equal(
        (await ok(owner.get(path + '/billing'))).totalPaid,
        '100.00',
      );
      let current = order;
      for (const status of [
        'IN_DIAGNOSIS',
        'IN_REPAIR',
        'READY_FOR_DELIVERY',
      ]) {
        current = await ok(move(owner, order, current.status, status));
      }
      const update = { ...base, version: current.editVersion };
      await ok(owner.patch(path, { ...update, reportedIssue: 'Otro' }), 409);
      await ok(
        owner.patch(path, {
          ...update,
          mechanicId: ids.mechanic,
          estimatedDeliveryAt: '2036-01-01T12:00:00Z',
        }),
      );
      const delivered = await ok(
        move(owner, order, current.status, 'DELIVERED'),
      );
      await ok(
        owner.patch(path, {
          ...base,
          version: delivered.editVersion,
          mechanicId: null,
        }),
        409,
      );
      const inspected = await open();
      const url = route + '/' + inspected.id;
      await ok(
        owner.put(url + '/inspection', {
          version: 0,
          notes: '',
          checks: inspected.inspectionPoints.map(({ key }) => ({
            key,
            result: 'ok',
            note: '',
          })),
        }),
      );
      assert.equal(
        (await owner.patch(url, relink)).body.code,
        'IDENTITY_LOCKED',
      );
    },
  );
  await t.test(
    'TS-73 · 20.000 cierres y columnas desiguales, por taller y rol',
    async () => {
      const base = {
        workshopId: me.workshop.id,
        customerId: customer.id,
        vehicleId: vehicle.id,
        createdById: ids.owner,
        mileage: 1,
        receivedAt: new Date('2019-01-01'),
        reportedIssue: 'Prueba',
      };
      await prisma.workOrder.createMany({
        data: Array.from({ length: 20045 }, (_, i) => {
          const at = new Date(
            i === 0 ? '2020-04-02T02:59:59.999Z' : '2020-04-02T03:00:00Z',
          );
          return {
            ...base,
            sequence: 100000 + i,
            number: 'TS-' + (100000 + i),
            mechanicId: i % 2 ? ids.mechanic : ids.mechanic2,
            ...(i >= 20000
              ? { status: i === 20000 ? 'IN_DIAGNOSIS' : 'RECEIVED' }
              : i % 2
                ? { status: 'DELIVERED', finishedAt: at, deliveredAt: at }
                : { status: 'CANCELLED', cancelledAt: at }),
          };
        }),
      });
      const get = (user, view, params = '') =>
        ok(user.get(route + '?view=' + view + '&page=1&q=TS-1&' + params));
      const first = await get(owner, 'board', 'limit=30');
      assert.equal(first.total, 45);
      assert.equal(first.items.length, 30);
      assert.equal(first.counts.RECEIVED, 44);
      assert.equal(
        (await get(owner, 'list', 'limit=10&sort=number&direction=asc'))
          .items[0].number,
        'TS-120000',
      );
      assert.equal((await get(owner, 'board', 'status=CANCELLED')).total, 0);
      assert.equal((await get(owner, 'history', 'status=RECEIVED')).total, 0);
      assert.equal(
        (await get(owner, 'history', 'mechanicId=' + ids.mechanic2)).total,
        10000,
      );
      assert.equal(
        (
          await owner.get(
            route + '?view=history&closedFrom=2026-05-02&closedTo=2026-05-01',
          )
        ).status,
        400,
      );
      assert.ok(first.items.some((o) => o.status === 'IN_DIAGNOSIS'));
      const second = await ok(
        owner.get(route + '?view=board&q=TS-1&limit=30&page=2'),
      );
      assert.equal(
        new Set([...first.items, ...second.items].map((o) => o.id)).size,
        45,
      );
      assert.equal((await get(other, 'history')).total, 0);
      const old = await get(reception, 'history', 'limit=10');
      assert.equal(old.total, 20000);
      assert.equal(old.items.length, 10);
      assert.equal(old.items[0].number, 'TS-119999');
      assert.equal((await get(owner, 'history', 'period=30')).total, 0);
      const day = await get(
        owner,
        'history',
        'closedFrom=2020-04-01&closedTo=2020-04-01',
      );
      assert.equal(day.total, 1);
      assert.equal(day.items[0].closedAt, '2020-04-02T02:59:59.999Z');
      const mine = await get(mechanic, 'history', 'limit=10');
      assert.equal(mine.total, 10000);
      assert.ok(
        mine.items.every(
          (o) =>
            o.status === 'DELIVERED' &&
            !o.billing &&
            !o.allowedTransitions.length,
        ),
      );
      assert.equal(
        (await get(mechanic, 'history', 'status=CANCELLED')).total,
        0,
      );
      const last = await ok(
        owner.get(route + '?view=history&q=TS-1&limit=50&page=900'),
      );
      assert.equal(last.page, 400);
      assert.equal(last.items.at(-1).number, 'TS-100000');
    },
  );
});
