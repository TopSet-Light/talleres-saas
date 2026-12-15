const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PrismaService } = require('../../dist/database/prisma.service');
const {
  todayInArgentina,
} = require('../../dist/modules/estimates/estimates.service');
const { setup, registerOwner, inviteAndAccept } = require('./http-helpers.cjs');
const { pdfText } = require('../pdf-text.cjs');

const { startApi } = setup('estimate_decisions_http');
const route = '/estimates';

async function ok(promise, status = 200) {
  const response = await promise;
  assert.equal(response.status, status, response.text);
  return response.body;
}

function addDays(date, days) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

test('TS-42 · Estados del presupuesto y vínculo con órdenes de trabajo en dos talleres', async (t) => {
  const api = await startApi();
  t.after(() => api.app.close());
  const prisma = api.app.get(PrismaService);

  const { browser: owner, me } = await registerOwner(api, {
    workshopName: 'Taller Decisiones A',
    ownerName: 'Dueño A',
    email: 'decisiones-a@example.test',
  });
  const { browser: other } = await registerOwner(api, {
    workshopName: 'Taller Decisiones B',
    ownerName: 'Dueño B',
    email: 'decisiones-b@example.test',
  });
  const reception = await inviteAndAccept(api, owner, {
    name: 'Recepción A',
    email: 'decisiones-recepcion@example.test',
    role: 'RECEPTION',
  });
  const mechanic = await inviteAndAccept(api, owner, {
    name: 'Mecánico A',
    email: 'decisiones-mecanico@example.test',
    role: 'MECHANIC',
  });
  const workshopId = me.workshop.id;
  const receptionId = (await ok(reception.get('/auth/me'))).user.id;

  const customer = await ok(
    owner.post('/customers', { name: 'Lucía Romero', phone: '0000-0042' }),
    201,
  );
  const vehicle = await ok(
    owner.post('/vehicles', {
      customerId: customer.id,
      plate: 'AC042DE',
      brand: 'Ford',
      model: 'Ka',
    }),
    201,
  );
  const part = {
    type: 'PART',
    description: 'Bomba de agua',
    quantity: '1',
    unitPrice: '80000',
  };
  const intake = { mileage: 54000, reportedIssue: 'Pierde agua' };

  /** Presupuesto Enviado (versión 1) con un ítem. */
  async function sentEstimate(header) {
    const estimate = await ok(owner.post(route, header), 201);
    await ok(owner.post(`${route}/${estimate.id}/items`, part), 201);
    return ok(owner.post(`${route}/${estimate.id}/send`));
  }
  const accept = (browser, id, version = 1) =>
    browser.post(`${route}/${id}/accept`, { version });
  const convert = (browser, id, body) =>
    browser.post(`${route}/${id}/work-order`, body);
  const workOrderCount = () =>
    prisma.workOrder.count({ where: { workshopId } });

  await t.test(
    'PRE-06: Enviado pasa a Aceptado o Rechazado; los rechazos no cambian nada',
    async () => {
      const draft = await ok(
        owner.post(route, { customerId: customer.id }),
        201,
      );
      const early = await accept(owner, draft.id);
      assert.equal(early.status, 409);
      assert.equal(early.body.code, 'INVALID_ESTIMATE_TRANSITION');
      assert.equal(early.body.status, 'DRAFT');
      assert.equal(
        (await owner.post(`${route}/${draft.id}/reject`, {})).status,
        409,
      );

      const estimate = await sentEstimate({
        customerId: customer.id,
        vehicleId: vehicle.id,
      });
      const url = `${route}/${estimate.id}`;
      const before = await ok(owner.get(url));

      assert.equal((await accept(mechanic, estimate.id)).status, 403);
      assert.equal((await accept(other, estimate.id)).status, 404);
      assert.equal(
        (await owner.post(`${url}/accept`, { version: 0 })).status,
        400,
      );
      assert.equal((await owner.post(`${url}/accept`, {})).status, 400);
      // Solo un entero JSON: ni booleanos ni textos se convierten en una aceptación.
      for (const version of [true, '1', 1.5, null]) {
        const invalid = await owner.post(`${url}/accept`, { version });
        assert.equal(invalid.status, 400, JSON.stringify(version));
        assert.ok(invalid.body.fields.version);
      }
      const mismatch = await accept(owner, estimate.id, 2);
      assert.equal(mismatch.status, 409);
      assert.equal(mismatch.body.code, 'ESTIMATE_VERSION_MISMATCH');
      assert.equal(mismatch.body.version, 1);
      assert.deepEqual(await ok(owner.get(url)), before);

      const accepted = await ok(accept(reception, estimate.id));
      assert.equal(accepted.status, 'ACCEPTED');
      assert.equal(accepted.acceptedVersion, 1);
      assert.equal(accepted.version, 1);
      assert.deepEqual(accepted.acceptedBy, {
        id: receptionId,
        name: 'Recepción A',
      });
      assert.ok(accepted.acceptedAt);
      assert.equal(accepted.rejectedAt, null);
      assert.equal(accepted.total, before.total);

      // Aceptado es final: ni otra decisión, ni edición, ni reenvío.
      const again = await accept(owner, estimate.id);
      assert.equal(again.status, 409);
      assert.equal(again.body.status, 'ACCEPTED');
      assert.equal((await owner.post(`${url}/reject`, {})).status, 409);
      assert.equal((await owner.post(`${url}/send`)).status, 409);
      const edit = await owner.post(`${url}/items`, part);
      assert.equal(edit.status, 409);
      assert.equal(edit.body.code, 'ESTIMATE_NOT_EDITABLE');
      // El PDF sigue saliendo de la copia emitida y descargarlo no cambia el estado.
      const pdf = await owner.raw('GET', `${url}/pdf`);
      assert.equal(pdf.status, 200);
      assert.match(
        pdfText(Buffer.from(await pdf.arrayBuffer())),
        /PRESUPUESTO · VERSIÓN 1/,
      );
      assert.equal((await ok(owner.get(url))).status, 'ACCEPTED');

      const toReject = await sentEstimate({
        contact: { name: 'Martín Gómez' },
      });
      const rejected = await ok(
        owner.post(`${route}/${toReject.id}/reject`, {
          reason: '  Prefiere otro taller  ',
        }),
      );
      assert.equal(rejected.status, 'REJECTED');
      assert.equal(rejected.rejectionReason, 'Prefiere otro taller');
      assert.equal(rejected.rejectedBy.name, 'Dueño A');
      assert.equal(rejected.acceptedVersion, null);
      assert.equal((await accept(owner, toReject.id)).status, 409);

      const silent = await sentEstimate({ contact: { name: 'Sin motivo' } });
      const noReason = await ok(owner.post(`${route}/${silent.id}/reject`));
      assert.equal(noReason.rejectionReason, null);
      assert.equal(
        (
          await owner.post(`${route}/${silent.id}/reject`, {
            reason: 'x'.repeat(501),
          })
        ).status,
        400,
      );

      const listed = await ok(owner.get(`${route}?status=ACCEPTED,REJECTED`));
      assert.ok(
        listed.items.every((e) => ['ACCEPTED', 'REJECTED'].includes(e.status)),
      );
      assert.ok(listed.items.some((e) => e.id === estimate.id));
    },
  );

  await t.test('PRE-06: un presupuesto vencido no se acepta', async () => {
    const estimate = await sentEstimate({ contact: { name: 'Vencido' } });
    // Simula el paso del tiempo: fuera de la prueba la vigencia de un Enviado no cambia.
    await prisma.$transaction([
      prisma.$executeRawUnsafe(
        'ALTER TABLE presupuesto DISABLE TRIGGER presupuesto_transiciones',
      ),
      prisma.estimate.update({
        where: { id: estimate.id },
        data: {
          validUntil: new Date(
            `${addDays(todayInArgentina(), -1)}T00:00:00.000Z`,
          ),
        },
      }),
      prisma.$executeRawUnsafe(
        'ALTER TABLE presupuesto ENABLE TRIGGER presupuesto_transiciones',
      ),
    ]);
    const expired = await accept(owner, estimate.id);
    assert.equal(expired.status, 409);
    assert.equal(expired.body.code, 'ESTIMATE_EXPIRED');
    assert.equal(
      (await ok(owner.get(`${route}/${estimate.id}`))).status,
      'SENT',
    );
    // Rechazarlo sí se puede.
    await ok(owner.post(`${route}/${estimate.id}/reject`, {}));
  });

  await t.test(
    'TS-43 · Revisiones conservan las copias y solo se acepta la vigente',
    async () => {
      const original = await sentEstimate({
        contact: { name: 'Contacto original' },
        terms: 'Vigencia y condiciones originales',
      });
      const url = `${route}/${original.id}`;
      const versions = `${url}/versions`;
      const v1 = await ok(owner.get(`${versions}/1`));
      assert.equal(v1.content.validUntil, original.validUntil);
      assert.equal(v1.content.total, '80000.00');
      assert.equal(v1.acceptedAt, null);
      const pending = await ok(owner.get(versions));
      assert.equal(pending.acceptedVersion, null);
      assert.deepEqual(
        pending.items.map(({ version }) => version),
        [1],
      );

      const revision = {
        version: 1,
        customerId: customer.id,
        vehicleId: vehicle.id,
        validUntil: addDays(todayInArgentina(), 40),
        terms: 'Condiciones revisadas',
        discount: { type: 'PERCENT', value: '10' },
        items: [
          { ...part, description: 'Bomba revisada', unitPrice: '120000' },
          { ...part, description: 'Filtro adicional', unitPrice: '10000' },
        ],
      };
      for (const [browser, status] of [
        [mechanic, 403],
        [other, 404],
      ]) {
        assert.equal((await browser.post(versions, revision)).status, status);
        assert.equal((await browser.get(versions)).status, status);
        assert.equal((await browser.get(`${versions}/1`)).status, status);
        assert.equal((await browser.get(`${versions}/1/pdf`)).status, status);
      }
      const invalid = await owner.post(versions, {
        ...revision,
        discount: { type: 'AMOUNT', value: '200000' },
      });
      assert.equal(invalid.status, 400);
      assert.deepEqual(await ok(owner.get(url)), original);
      assert.deepEqual(await ok(owner.get(versions)), pending);

      const requests = await Promise.all([
        reception.post(versions, revision),
        reception.post(versions, revision),
      ]);
      assert.deepEqual(requests.map(({ status }) => status).sort(), [201, 409]);
      const updated = requests.find(({ status }) => status === 201).body;
      assert.equal(updated.number, original.number);
      assert.equal(updated.version, 2);
      assert.equal(updated.status, 'SENT');
      assert.equal(updated.validUntil, revision.validUntil);
      assert.equal(updated.total, '117000.00');
      assert.equal(
        requests.find(({ status }) => status === 409).body.code,
        'ESTIMATE_VERSION_MISMATCH',
      );
      assert.deepEqual(await ok(owner.get(`${versions}/1`)), v1);
      const v2 = await ok(owner.get(`${versions}/2`));
      assert.equal(v2.content.terms, revision.terms);
      assert.deepEqual(v2.content.discount, {
        type: 'PERCENT',
        value: '10.00',
        amount: '13000.00',
      });
      assert.deepEqual(
        v2.content.items.map(({ description }) => description),
        ['Bomba revisada', 'Filtro adicional'],
      );

      const previousPdf = await owner.raw('GET', `${versions}/1/pdf`);
      assert.equal(previousPdf.status, 200);
      assert.match(previousPdf.headers.get('content-disposition'), /-v1\.pdf/);
      assert.match(
        pdfText(Buffer.from(await previousPdf.arrayBuffer())),
        /Contacto original/,
      );
      assert.equal((await owner.get(`${versions}/3000000000`)).status, 404);

      assert.equal(
        (await accept(owner, original.id, 1)).body.code,
        'ESTIMATE_VERSION_MISMATCH',
      );
      const accepted = await ok(accept(reception, original.id, 2));
      assert.ok(accepted.acceptedAt);
      assert.equal(accepted.acceptedVersion, 2);
      assert.equal(
        (await ok(owner.get(`${versions}/2`))).acceptedAt,
        accepted.acceptedAt,
      );
      assert.deepEqual(await ok(owner.get(`${versions}/1`)), v1);
      const history = await ok(owner.get(versions));
      assert.equal(history.acceptedVersion, 2);
      assert.deepEqual(
        history.items.map(({ acceptedAt }) => acceptedAt),
        [accepted.acceptedAt, null],
      );
      assert.equal(
        (await owner.post(versions, { ...revision, version: 2 })).status,
        409,
      );
      const order = await ok(convert(owner, original.id, intake), 201);
      assert.equal(order.customerId, customer.id);
      assert.equal(order.vehicleId, vehicle.id);
    },
  );

  await t.test(
    'PRE-07: convierte un aceptado de contacto con datos nuevos; el reintento devuelve la misma OT',
    async () => {
      const sent = await sentEstimate({
        contact: { name: 'Pablo Díaz', phone: '0000-0043' },
        vehicleBrand: 'VW',
        vehicleModel: 'Gol',
        vehicleYear: 2023,
        vehiclePlate: 'ad 043 ef',
      });
      const url = `${route}/${sent.id}`;
      const version = await ok(owner.get(`${url}/versions/1`));
      assert.equal(version.content.vehiclePlate, 'AD043EF');
      assert.equal(version.content.vehicle, 'VW Gol 2023');
      const pdf = await owner.raw('GET', `${url}/pdf`);
      assert.ok(
        pdfText(Buffer.from(await pdf.arrayBuffer())).includes('VW Gol 2023'),
      );
      await assert.rejects(
        prisma.estimate.update({
          where: { id: sent.id },
          data: { vehicleYear: 2024 },
        }),
        /Un presupuesto enviado no se modifica/,
      );
      await assert.rejects(
        prisma.estimate.update({
          where: { id: sent.id },
          data: { vehiclePlate: 'ABC123' },
        }),
        /Un presupuesto enviado no se modifica/,
      );
      const notAccepted = await convert(owner, sent.id, intake);
      assert.equal(notAccepted.status, 409);
      assert.equal(notAccepted.body.code, 'ESTIMATE_NOT_ACCEPTED');
      await ok(accept(owner, sent.id));

      assert.equal((await convert(mechanic, sent.id, intake)).status, 403);
      assert.equal((await convert(other, sent.id, intake)).status, 404);
      const missing = await convert(owner, sent.id, intake);
      assert.equal(missing.status, 400);
      assert.ok(missing.body.fields.customerId);

      // Una falla dentro de la transacción no deja OT, cliente ni vínculo.
      const countBefore = await workOrderCount();
      const customersBefore = await prisma.customer.count({
        where: { workshopId },
      });
      const duplicated = await convert(owner, sent.id, {
        ...intake,
        customer: { name: 'Pablo Díaz', phone: '0000-0043' },
        vehicle: { plate: 'AC042DE', brand: 'VW', model: 'Gol' },
      });
      assert.equal(duplicated.status, 409, duplicated.text);
      assert.equal(await workOrderCount(), countBefore);
      assert.equal(
        await prisma.customer.count({ where: { workshopId } }),
        customersBefore,
      );
      assert.equal((await ok(owner.get(url))).workOrder, null);

      const body = {
        ...intake,
        customer: { name: 'Pablo Díaz', phone: '0000-0043' },
        vehicle: { plate: 'AD043EF', brand: 'VW', model: 'Gol' },
      };
      const order = await ok(convert(reception, sent.id, body), 201);
      assert.equal(order.status, 'RECEIVED');
      assert.equal(order.reportedIssue, 'Pierde agua');
      assert.deepEqual(order.estimate, { id: sent.id, number: sent.number });
      assert.deepEqual(order.items, []);
      assert.equal(await workOrderCount(), countBefore + 1);

      const linked = await ok(owner.get(url));
      assert.deepEqual(linked.workOrder, {
        id: order.id,
        number: order.number,
        status: 'RECEIVED',
      });
      assert.equal(linked.convertedBy.name, 'Recepción A');
      assert.ok(linked.convertedAt);
      // El presupuesto conserva el contacto y la cotización aceptada.
      assert.equal(linked.contact.name, 'Pablo Díaz');
      assert.equal(linked.customer, null);
      assert.equal(linked.total, sent.total);

      const retry = await ok(convert(owner, sent.id, body));
      assert.equal(retry.id, order.id);
      assert.equal(await workOrderCount(), countBefore + 1);
      // La ficha de la OT muestra el presupuesto de origen también al Mecánico, sin importes.
      const seen = await ok(mechanic.get(`/work-orders/${order.id}`));
      assert.deepEqual(seen.estimate, { id: sent.id, number: sent.number });

      const byOrder = await ok(owner.get(`${route}?workOrderId=${order.id}`));
      assert.deepEqual(
        byOrder.items.map((e) => e.id),
        [sent.id],
      );
    },
  );

  await t.test(
    'PRE-07: solicitudes simultáneas crean una sola OT con el cliente y vehículo del presupuesto',
    async () => {
      const sent = await sentEstimate({
        customerId: customer.id,
        vehicleId: vehicle.id,
      });
      await ok(accept(owner, sent.id));
      const otherCustomer = await ok(
        owner.post('/customers', { name: 'Otro cliente', phone: '0000-0044' }),
        201,
      );
      const swapped = await convert(owner, sent.id, {
        ...intake,
        customerId: otherCustomer.id,
      });
      assert.equal(swapped.status, 400);
      assert.ok(swapped.body.fields.customerId);
      const newVehicle = await convert(owner, sent.id, {
        ...intake,
        vehicle: { plate: 'AE044FG' },
      });
      assert.equal(newVehicle.status, 400);
      assert.ok(newVehicle.body.fields.vehicleId);

      // Los mismos UUID en mayúsculas son el mismo cliente y el mismo vehículo.
      const sameIds = await sentEstimate({
        customerId: customer.id,
        vehicleId: vehicle.id,
      });
      await ok(accept(owner, sameIds.id));
      const upper = await convert(owner, sameIds.id, {
        ...intake,
        customerId: customer.id.toUpperCase(),
        vehicleId: vehicle.id.toUpperCase(),
      });
      assert.equal(upper.status, 201, upper.text);
      assert.equal(upper.body.customerId, customer.id);
      assert.equal(upper.body.vehicleId, vehicle.id);

      const countBefore = await workOrderCount();
      const responses = await Promise.all(
        Array.from({ length: 6 }, () => convert(owner, sent.id, intake)),
      );
      const statuses = responses.map((r) => r.status).sort();
      assert.deepEqual(statuses, [200, 200, 200, 200, 200, 201]);
      const ids = new Set(responses.map((r) => r.body.id));
      assert.equal(ids.size, 1);
      assert.equal(await workOrderCount(), countBefore + 1);
      const [order] = responses.map((r) => r.body);
      assert.equal(order.customerId, customer.id);
      assert.equal(order.vehicleId, vehicle.id);
    },
  );

  await t.test(
    'PRE-08: presupuesto desde una OT del taller, con vínculo consultable',
    async () => {
      const order = await ok(
        owner.post('/work-orders', {
          customerId: customer.id,
          vehicleId: vehicle.id,
          mileage: 55000,
          reportedIssue: 'Ruido en el tren delantero',
        }),
        201,
      );
      assert.equal(
        (
          await mechanic.post(`${route}/from-work-order`, {
            workOrderId: order.id,
          })
        ).status,
        403,
      );
      const foreign = await other.post(`${route}/from-work-order`, {
        workOrderId: order.id,
      });
      assert.equal(foreign.status, 404);
      assert.equal(foreign.body.code, 'WORK_ORDER_NOT_FOUND');
      assert.equal(
        (await owner.post(`${route}/from-work-order`, { workOrderId: 'x' }))
          .status,
        400,
      );

      const estimate = await ok(
        reception.post(`${route}/from-work-order`, { workOrderId: order.id }),
        201,
      );
      assert.equal(estimate.status, 'DRAFT');
      assert.equal(estimate.customer.id, customer.id);
      assert.equal(estimate.vehicle.id, vehicle.id);
      assert.equal(estimate.contact, null);
      assert.equal(estimate.notes, 'Ruido en el tren delantero');
      assert.deepEqual(estimate.sourceWorkOrder, {
        id: order.id,
        number: order.number,
        status: 'RECEIVED',
      });
      assert.equal(estimate.workOrder, null);
      assert.match(estimate.number, /^PRE-/);

      // Con diagnóstico, las observaciones lo toman; `notes` explícito manda.
      await prisma.workOrder.update({
        where: { id: order.id },
        data: { diagnosis: 'Rótula izquierda gastada' },
      });
      const diagnosed = await ok(
        owner.post(`${route}/from-work-order`, { workOrderId: order.id }),
        201,
      );
      assert.equal(diagnosed.notes, 'Rótula izquierda gastada');
      const explicit = await ok(
        owner.post(`${route}/from-work-order`, {
          workOrderId: order.id,
          notes: null,
          terms: 'Seña del 30 %',
        }),
        201,
      );
      assert.equal(explicit.notes, null);
      assert.equal(explicit.terms, 'Seña del 30 %');

      const listed = await ok(owner.get(`${route}?workOrderId=${order.id}`));
      assert.deepEqual(
        listed.items.map((e) => e.id).sort(),
        [estimate.id, diagnosed.id, explicit.id].sort(),
      );
      assert.ok(listed.items.every((e) => e.sourceWorkOrderId === order.id));

      // Conserva cliente y vehículo de la OT al editarlo.
      const url = `${route}/${estimate.id}`;
      const header = {
        customerId: customer.id,
        vehicleId: vehicle.id,
        validUntil: estimate.validUntil,
        terms: null,
        notes: 'Cambiar rótula',
        discount: null,
      };
      const moved = await owner.put(url, {
        ...header,
        vehicleId: null,
        vehicleDescription: 'Otro auto',
      });
      assert.equal(moved.status, 400);
      assert.ok(moved.body.fields.customerId);
      const upperCase = await ok(
        owner.put(url, {
          ...header,
          customerId: customer.id.toUpperCase(),
          vehicleId: vehicle.id.toUpperCase(),
        }),
      );
      assert.equal(upperCase.customer.id, customer.id);
      const edited = await ok(owner.put(url, header));
      assert.equal(edited.notes, 'Cambiar rótula');
      assert.equal(edited.sourceWorkOrder.id, order.id);

      // Ya está vinculado a su OT: aceptado, no genera otra.
      await ok(owner.post(`${url}/items`, part), 201);
      await ok(owner.post(`${url}/send`));
      await ok(accept(owner, estimate.id));
      const linkedTwice = await convert(owner, estimate.id, intake);
      assert.equal(linkedTwice.status, 409);
      assert.equal(linkedTwice.body.code, 'ESTIMATE_HAS_WORK_ORDER');

      const closed = await ok(
        owner.post('/work-orders', {
          customerId: customer.id,
          vehicleId: vehicle.id,
          mileage: 56000,
          reportedIssue: 'Revisión',
        }),
        201,
      );
      await ok(
        owner.post(`/work-orders/${closed.id}/status`, {
          expectedStatus: 'RECEIVED',
          expectedStatusVersion: closed.statusVersion,
          status: 'CANCELLED',
          note: 'El cliente no vino',
        }),
      );
      const late = await owner.post(`${route}/from-work-order`, {
        workOrderId: closed.id,
      });
      assert.equal(late.status, 409);
      assert.equal(late.body.code, 'WORK_ORDER_CLOSED');
    },
  );

  await t.test(
    'PRE-08: un alta simultánea con la cancelación de la OT espera y ve la orden cancelada',
    async () => {
      const order = await ok(
        owner.post('/work-orders', {
          customerId: customer.id,
          vehicleId: vehicle.id,
          mileage: 57000,
          reportedIssue: 'Carrera con la cancelación',
        }),
        201,
      );
      const before = await prisma.estimate.count({ where: { workshopId } });
      let pending;
      // Cancela la OT como lo hace la API, con la fila bloqueada, mientras llega el alta.
      await prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM orden_trabajo WHERE id = ${order.id}::uuid FOR UPDATE`;
          pending = owner.post(`${route}/from-work-order`, {
            workOrderId: order.id,
          });
          await new Promise((resolve) => setTimeout(resolve, 500));
          const now = new Date();
          await tx.workOrder.update({
            where: { id: order.id },
            data: {
              status: 'CANCELLED',
              statusVersion: { increment: 1 },
              statusChangedAt: now,
              cancelledAt: now,
            },
          });
          await tx.workOrderStatusChange.create({
            data: {
              workshopId,
              workOrderId: order.id,
              fromStatus: 'RECEIVED',
              toStatus: 'CANCELLED',
              userId: me.user.id,
              note: 'Cancelada durante el alta',
              createdAt: now,
            },
          });
        },
        { timeout: 10000 },
      );
      const response = await pending;
      assert.equal(response.status, 409, response.text);
      assert.equal(response.body.code, 'WORK_ORDER_CLOSED');
      assert.equal(
        await prisma.estimate.count({ where: { workshopId } }),
        before,
      );
    },
  );

  await t.test(
    'PostgreSQL protege transiciones, decisión y vínculos',
    async () => {
      const sent = await sentEstimate({ contact: { name: 'Base' } });
      const rejects = (data) =>
        assert.rejects(
          prisma.estimate.update({ where: { id: sent.id }, data }),
          undefined,
          JSON.stringify(data),
        );
      await rejects({ status: 'DRAFT', sentAt: null, sentById: null });
      await rejects({ total: '1.00', subtotal: '1.00' });
      await rejects({
        status: 'ACCEPTED',
        acceptedVersion: 2,
        acceptedAt: new Date(),
        acceptedById: me.user.id,
      });
      await rejects({ status: 'ACCEPTED' });

      const accepted = await ok(accept(owner, sent.id));
      assert.equal(accepted.status, 'ACCEPTED');
      await rejects({
        status: 'REJECTED',
        rejectedAt: new Date(),
        rejectedById: me.user.id,
      });
      await rejects({ acceptedAt: new Date() });
      const order = await ok(
        owner.post('/work-orders', {
          customerId: customer.id,
          vehicleId: vehicle.id,
          ...intake,
        }),
        201,
      );
      await rejects({ sourceWorkOrderId: order.id });
      await rejects({ workOrderId: order.id });
    },
  );
});
