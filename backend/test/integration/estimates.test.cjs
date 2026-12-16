const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PrismaService } = require('../../dist/database/prisma.service');
const {
  EstimatesService,
  todayInArgentina,
} = require('../../dist/modules/estimates/estimates.service');
const {
  setup,
  Browser,
  registerOwner,
  inviteAndAccept,
} = require('./http-helpers.cjs');
const { pdfText } = require('../pdf-text.cjs');

const { startApi } = setup('estimates_http');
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

test('TS-41 · Presupuestos: alta, ítems, importes, envío y PDF en dos talleres', async (t) => {
  const api = await startApi();
  t.after(() => api.app.close());
  const prisma = api.app.get(PrismaService);

  const { browser: owner, me } = await registerOwner(api, {
    workshopName: 'Taller Presupuestos A',
    ownerName: 'Dueño A',
    email: 'presupuestos-a@example.test',
  });
  const { browser: other, me: otherMe } = await registerOwner(api, {
    workshopName: 'Taller Presupuestos B',
    ownerName: 'Dueño B',
    email: 'presupuestos-b@example.test',
  });
  const reception = await inviteAndAccept(api, owner, {
    name: 'Recepción A',
    email: 'presupuestos-recepcion@example.test',
    role: 'RECEPTION',
  });
  const mechanic = await inviteAndAccept(api, owner, {
    name: 'Mecánico A',
    email: 'presupuestos-mecanico@example.test',
    role: 'MECHANIC',
  });
  const workshopId = me.workshop.id;
  await prisma.workshopSettings.update({
    where: { workshopId },
    data: { quoteValidityDays: 10, defaultTerms: 'Precios finales en pesos.' },
  });

  const customer = await ok(
    owner.post('/customers', { name: 'Valentina Acosta', phone: '0000-0041' }),
    201,
  );
  const vehicle = await ok(
    owner.post('/vehicles', {
      customerId: customer.id,
      plate: 'AB041CD',
      brand: 'Toyota',
      model: 'Etios',
    }),
    201,
  );
  const foreignCustomer = await ok(
    other.post('/customers', { phone: '0000-0141' }),
    201,
  );
  const contact = { name: '  Carlos Pérez  ', phone: '0000-0042' };
  const items = (id) => `${route}/${id}/items`;
  const part = {
    type: 'PART',
    description: 'Kit de frenos delanteros',
    code: 'FR-021',
    quantity: '1',
    unitPrice: '115000',
  };
  const labor = {
    type: 'LABOR',
    description: 'Reemplazo y prueba',
    quantity: 2.5,
    unitPrice: 30000,
  };

  await t.test(
    'PRE-01: un Borrador para un contacto no registrado, sin vehículo ni alta de cliente',
    async () => {
      const customersBefore = await prisma.customer.count({
        where: { workshopId },
      });
      const estimate = await ok(reception.post(route, { contact }), 201);
      const creator = (await ok(reception.get('/auth/me'))).user;
      assert.deepEqual(estimate, {
        id: estimate.id,
        number: 'PRE-0001',
        status: 'DRAFT',
        customer: null,
        contact: { name: 'Carlos Pérez', phone: '0000-0042', email: null },
        vehicle: null,
        vehicleDescription: null,
        vehicleBrand: null,
        vehicleModel: null,
        vehicleYear: null,
        vehiclePlate: null,
        validUntil: addDays(todayInArgentina(), 10),
        terms: 'Precios finales en pesos.',
        notes: null,
        discount: null,
        subtotal: '0.00',
        discountAmount: '0.00',
        total: '0.00',
        createdAt: estimate.createdAt,
        updatedAt: estimate.updatedAt,
        sentAt: null,
        createdBy: { id: creator.id, name: 'Recepción A' },
        sentBy: null,
        acceptedVersion: null,
        acceptedAt: null,
        acceptedBy: null,
        rejectedAt: null,
        rejectedBy: null,
        rejectionReason: null,
        sourceWorkOrder: null,
        workOrder: null,
        convertedAt: null,
        convertedBy: null,
        version: null,
        items: [],
      });
      assert.equal(
        await prisma.customer.count({ where: { workshopId } }),
        customersBefore,
      );
      assert.deepEqual(
        await ok(owner.get(`${route}/${estimate.id}`)),
        estimate,
      );

      // Cliente registrado con vehículo, o vehículo descripto sin registrar.
      const registered = await ok(
        owner.post(route, {
          customerId: customer.id,
          vehicleId: vehicle.id,
          validUntil: addDays(todayInArgentina(), 30),
          terms: null,
          notes: 'Cliente frecuente',
        }),
        201,
      );
      assert.equal(registered.customer.name, 'Valentina Acosta');
      assert.equal(registered.vehicle.plate, 'AB041CD');
      assert.equal(registered.terms, null);
      const described = await ok(
        owner.post(route, {
          contact,
          vehicleDescription: 'Fiat Cronos',
          vehiclePlate: 'ac 123-de',
        }),
        201,
      );
      assert.equal(described.vehicleDescription, 'Fiat Cronos');
      assert.equal(described.vehiclePlate, 'AC123DE');
      const pdf = await owner.raw('GET', `${route}/${described.id}/pdf`);
      assert.ok(
        pdfText(Buffer.from(await pdf.arrayBuffer())).includes(
          'Patente: AC123DE',
        ),
      );
    },
  );

  await t.test(
    'PRE-01: valida destinatario, vehículo, fechas y referencias',
    async () => {
      const before = await prisma.estimate.count({ where: { workshopId } });
      for (const [field, body] of [
        ['customerId', {}],
        ['customerId', { customerId: customer.id, contact }],
        ['contact.name', { contact: { name: '  ' } }],
        ['contact.phone', { contact: { name: 'X', phone: 'abc' } }],
        ['contact.email', { contact: { name: 'X', email: 'no-es-email' } }],
        [
          'vehicleId',
          { contact, vehicleId: vehicle.id, vehicleDescription: 'Otro' },
        ],
        [
          'vehicleId',
          { contact, vehicleId: vehicle.id, vehiclePlate: 'ABC123' },
        ],
        ['vehiclePlate', { contact, vehiclePlate: 'AB@123' }],
        ['vehicleBrand', { contact, vehicleBrand: 'x'.repeat(81) }],
        ['vehicleModel', { contact, vehicleModel: 'x'.repeat(101) }],
        ['vehicleYear', { contact, vehicleYear: 1885 }],
        ['vehicleYear', { contact, vehicleYear: 2020.5 }],
        [
          'vehicleId',
          { contact, vehicleId: vehicle.id, vehicleModel: 'Cronos' },
        ],
        [
          'validUntil',
          { contact, validUntil: addDays(todayInArgentina(), -1) },
        ],
        ['validUntil', { contact, validUntil: '2026-02-30' }],
        ['workshopId', { contact, workshopId }],
        ['status', { contact, status: 'SENT' }],
      ]) {
        const rejected = await owner.post(route, body);
        assert.equal(rejected.status, 400, `${field}: ${rejected.text}`);
      }
      for (const body of [
        { customerId: foreignCustomer.id },
        { customerId: randomUUID() },
        { contact, vehicleId: randomUUID() },
      ]) {
        assert.equal((await owner.post(route, body)).status, 404);
      }
      assert.equal(
        await prisma.estimate.count({ where: { workshopId } }),
        before,
      );
    },
  );

  await t.test('permisos y aislamiento entre talleres', async () => {
    const estimate = await ok(owner.post(route, { contact }), 201);
    const url = `${route}/${estimate.id}`;
    const anonymous = new Browser(api);
    assert.equal((await anonymous.get(route)).status, 401);
    for (const response of [
      await mechanic.get(route),
      await mechanic.get(url),
      await mechanic.post(route, { contact }),
      await mechanic.get(`${url}/pdf`),
    ]) {
      assert.equal(response.status, 403);
    }
    const missing = await other.get(`${route}/${randomUUID()}`);
    for (const response of [
      await other.get(url),
      await other.get(`${url}/pdf`),
      await other.put(url, {
        contact,
        validUntil: todayInArgentina(),
        discount: null,
      }),
      await other.post(items(estimate.id), part),
      await other.post(`${url}/send`),
    ]) {
      assert.equal(response.status, 404, response.text);
      assert.deepEqual(response.body, missing.body);
    }
    const foreignList = await ok(other.get(route));
    assert.ok(foreignList.items.every((e) => e.id !== estimate.id));
  });

  await t.test(
    'numeración única por taller ante altas simultáneas',
    async () => {
      const created = await Promise.all([
        ...Array.from({ length: 6 }, (_, i) =>
          ok((i % 2 ? owner : reception).post(route, { contact }), 201),
        ),
        ok(other.post(route, { contact }), 201),
      ]);
      const numbers = created.slice(0, 6).map((e) => e.number);
      assert.equal(new Set(numbers).size, 6);
      assert.equal(created[6].number, 'PRE-0001');
      const all = await prisma.estimate.findMany({
        where: { workshopId },
        select: { sequence: true },
        orderBy: { sequence: 'asc' },
      });
      assert.deepEqual(
        all.map((e) => e.sequence),
        all.map((_, i) => i + 1),
      );
      assert.equal(
        await prisma.estimate.count({
          where: { workshopId: otherMe.workshop.id },
        }),
        1,
      );
    },
  );

  await t.test(
    'PRE-02/03: ítems, descuento e importes exactos; una edición rechazada no cambia nada',
    async () => {
      const estimate = await ok(
        owner.post(route, { customerId: customer.id }),
        201,
      );
      const url = `${route}/${estimate.id}`;
      let current = await ok(owner.post(items(estimate.id), part), 201);
      assert.equal(current.items[0].unitPrice, '115000.00');
      assert.equal(current.items[0].amount, '115000.00');
      await ok(reception.post(items(estimate.id), labor), 201);
      current = await ok(
        owner.post(items(estimate.id), {
          type: 'OTHER',
          description: 'Insumos',
          quantity: '1.5',
          unitPrice: '333.33',
        }),
        201,
      );
      assert.equal(current.items[2].amount, '500.00');
      assert.equal(current.items[2].quantity, '1.5');
      assert.equal(current.subtotal, '190500.00');
      assert.equal(current.total, '190500.00');

      const header = {
        customerId: customer.id,
        vehicleId: vehicle.id,
        validUntil: addDays(todayInArgentina(), 7),
        terms: 'Seña del 30 %.',
        notes: null,
      };
      current = await ok(
        owner.put(url, {
          ...header,
          discount: { type: 'PERCENT', value: '10.5' },
        }),
      );
      assert.deepEqual(current.discount, { type: 'PERCENT', value: '10.50' });
      assert.equal(current.discountAmount, '20002.50');
      assert.equal(current.total, '170497.50');

      // Cambiar o quitar ítems recalcula con el mismo descuento.
      const laborId = current.items[1].id;
      current = await ok(
        owner.put(`${items(estimate.id)}/${laborId}`, {
          ...labor,
          quantity: '1',
        }),
      );
      assert.equal(current.items[1].amount, '30000.00');
      assert.equal(current.subtotal, '145500.00');
      assert.equal(current.discountAmount, '15277.50');
      current = await ok(
        owner.delete(`${items(estimate.id)}/${current.items[2].id}`),
      );
      assert.equal(current.items.length, 2);
      assert.equal(current.subtotal, '145000.00');
      current = await ok(
        owner.put(url, {
          ...header,
          discount: { type: 'AMOUNT', value: 5000 },
        }),
      );
      assert.equal(current.total, '140000.00');

      // Rechazos: el presupuesto queda igual.
      const snapshot = await ok(owner.get(url));
      for (const [path, body, method = 'post'] of [
        [items(estimate.id), { ...part, unitPrice: '-1' }],
        [items(estimate.id), { ...part, unitPrice: '10.001' }],
        [items(estimate.id), { ...part, quantity: '0' }],
        [items(estimate.id), { ...part, description: ' ' }],
        [items(estimate.id), { ...part, type: 'DISCOUNT' }],
        [
          items(estimate.id),
          { ...part, quantity: '2', unitPrice: '999999999999.99' },
        ],
        [
          url,
          { ...header, discount: { type: 'AMOUNT', value: '145000.01' } },
          'put',
        ],
        [
          url,
          { ...header, discount: { type: 'PERCENT', value: '100.01' } },
          'put',
        ],
        [url, { ...header, discount: { type: 'PERCENT', value: '-1' } }, 'put'],
        [url, { ...header }, 'put'],
        [url, { ...header, discount: null, validUntil: undefined }, 'put'],
        [
          `${items(estimate.id)}/${laborId}`,
          { ...labor, quantity: '-2' },
          'put',
        ],
      ]) {
        const rejected = await owner[method](path, body);
        assert.equal(rejected.status, 400, `${path}: ${rejected.text}`);
      }
      assert.equal(
        (await owner.put(`${items(estimate.id)}/${randomUUID()}`, labor))
          .status,
        404,
      );
      assert.equal(
        (await owner.delete(`${items(estimate.id)}/${randomUUID()}`)).body.code,
        'ITEM_NOT_FOUND',
      );
      // Una línea de otro presupuesto tampoco se toca desde este.
      const another = await ok(owner.post(route, { contact }), 201);
      assert.equal(
        (await owner.delete(`${items(another.id)}/${laborId}`)).status,
        404,
      );
      assert.deepEqual(await ok(owner.get(url)), snapshot);
    },
  );

  await t.test(
    'TS-69: cada dato manual del vehículo se puede guardar de forma independiente',
    async () => {
      const draft = await ok(owner.post(route, { contact }), 201);
      for (const [key, value] of Object.entries({
        vehicleBrand: 'Land Rover',
        vehicleModel: 'Range Rover',
        vehicleYear: 2023,
        vehiclePlate: 'AC123DE',
      })) {
        const updated = await ok(
          owner.put(`${route}/${draft.id}`, {
            contact,
            validUntil: draft.validUntil,
            discount: null,
            [key]: value,
          }),
        );
        assert.equal(updated[key], value);
        assert.equal(updated.vehicle, null);
      }
    },
  );

  await t.test('listado con filtros', async () => {
    const list = await ok(owner.get(`${route}?q=valentina`));
    assert.ok(list.items.length >= 2);
    assert.ok(list.items.every((e) => e.customer?.name === 'Valentina Acosta'));
    const byNumber = await ok(owner.get(`${route}?q=PRE-0001`));
    assert.deepEqual(
      byNumber.items.map((e) => e.number),
      ['PRE-0001'],
    );
    const limited = await ok(owner.get(`${route}?limit=2`));
    assert.equal(limited.items.length, 2);
    assert.equal(limited.truncated, true);
    assert.deepEqual(Object.keys(limited.items[0]).sort(), [
      'contactName',
      'createdAt',
      'customer',
      'id',
      'number',
      'sentAt',
      'sourceWorkOrderId',
      'status',
      'total',
      'updatedAt',
      'validUntil',
      'vehicle',
      'vehicleBrand',
      'vehicleDescription',
      'vehicleModel',
      'vehiclePlate',
      'vehicleYear',
      'workOrderId',
    ]);
    for (const query of [
      'status=EXPIRED',
      'limit=0',
      'customerId=x',
      'workOrderId=x',
    ]) {
      assert.equal((await owner.get(`${route}?${query}`)).status, 400, query);
    }
  });

  await t.test(
    'PRE-04: el PDF del Borrador usa los datos actuales y el del Enviado, la copia emitida',
    async () => {
      const estimate = await ok(
        owner.post(route, {
          customerId: customer.id,
          vehicleId: vehicle.id,
          terms: 'Seña del 30 %.',
        }),
        201,
      );
      const url = `${route}/${estimate.id}`;
      const empty = await owner.post(`${url}/send`);
      assert.equal(empty.status, 409);
      assert.equal(empty.body.code, 'ESTIMATE_EMPTY');
      await ok(owner.post(items(estimate.id), part), 201);
      await ok(owner.post(items(estimate.id), labor), 201);

      const response = await reception.raw('GET', `${url}/pdf`);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'application/pdf');
      assert.equal(
        response.headers.get('content-disposition'),
        `inline; filename="presupuesto-${estimate.number}.pdf"`,
      );
      assert.equal(response.headers.get('cache-control'), 'private, no-store');
      const draftPdf = Buffer.from(await response.arrayBuffer());
      assert.equal(draftPdf.subarray(0, 5).toString(), '%PDF-');
      let text = pdfText(draftPdf);
      for (const expected of [
        'Presupuesto comercial',
        'Taller Presupuestos A',
        'PRESUPUESTO · BORRADOR',
        estimate.number,
        'Valentina Acosta',
        'Toyota Etios',
        'Patente: AB041CD',
        'Kit de frenos delanteros',
        '$ 190.000,00',
        'Seña del 30 %.',
      ]) {
        assert.ok(
          text.includes(expected),
          `falta «${expected}» en el borrador`,
        );
      }
      // Descargar no cambia el estado.
      assert.equal((await ok(owner.get(url))).status, 'DRAFT');

      // Enviar congela la copia y bloquea la edición.
      const sent = await ok(owner.post(`${url}/send`));
      assert.equal(sent.status, 'SENT');
      assert.equal(sent.version, 1);
      assert.ok(sent.sentAt);
      assert.equal(sent.sentBy.name, 'Dueño A');
      const again = await owner.post(`${url}/send`);
      assert.equal(again.status, 409);
      assert.equal(again.body.code, 'ESTIMATE_ALREADY_SENT');
      for (const response of [
        await owner.post(items(estimate.id), part),
        await owner.delete(url),
        await owner.delete(`${items(estimate.id)}/${sent.items[0].id}`),
        await owner.put(url, {
          customerId: customer.id,
          validUntil: todayInArgentina(),
          discount: null,
        }),
      ]) {
        assert.equal(response.status, 409);
        assert.equal(response.body.code, 'ESTIMATE_NOT_EDITABLE');
      }

      // Cambian el cliente y el taller: el PDF emitido conserva la copia.
      await ok(
        owner.patch(`/customers/${customer.id}`, {
          name: 'Valentina A. Nueva',
        }),
      );
      await prisma.workshop.update({
        where: { id: workshopId },
        data: { name: 'Taller Renombrado' },
      });
      text = pdfText(
        Buffer.from(await (await owner.raw('GET', `${url}/pdf`)).arrayBuffer()),
      );
      assert.ok(text.includes('PRESUPUESTO · VERSIÓN 1'));
      assert.ok(text.includes('Emitido el'));
      assert.ok(text.includes('Valentina Acosta'));
      assert.ok(!text.includes('Valentina A. Nueva'));
      assert.ok(text.includes('Taller Presupuestos A'));
      assert.equal((await ok(owner.get(url))).status, 'SENT');

      // Un borrador del mismo cliente sí muestra los datos nuevos.
      const draft = await ok(
        owner.post(route, { customerId: customer.id }),
        201,
      );
      text = pdfText(
        Buffer.from(
          await (
            await owner.raw('GET', `${route}/${draft.id}/pdf`)
          ).arrayBuffer(),
        ),
      );
      assert.ok(text.includes('Valentina A. Nueva'));
      assert.ok(text.includes('Taller Renombrado'));
      assert.equal((await other.get(`${url}/pdf`)).status, 404);
    },
  );

  await t.test(
    'muchas filas: el PDF las incluye todas en varias páginas',
    async () => {
      const estimate = await ok(owner.post(route, { contact }), 201);
      for (let i = 1; i <= 45; i++) {
        await ok(
          owner.post(items(estimate.id), {
            type: 'OTHER',
            description: `Concepto ${i} ${'con descripción larga '.repeat(i % 9 === 0 ? 15 : 1)}fin-${i}`,
            quantity: 1,
            unitPrice: '10.10',
          }),
          201,
        );
      }
      const pdf = Buffer.from(
        await (
          await owner.raw('GET', `${route}/${estimate.id}/pdf`)
        ).arrayBuffer(),
      );
      const pages = (pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? [])
        .length;
      assert.ok(pages >= 2, `esperaba varias páginas y hubo ${pages}`);
      const text = pdfText(pdf).replace(/\n/g, ' ');
      for (let i = 1; i <= 45; i++)
        assert.ok(text.includes(`fin-${i}`), `falta la fila ${i}`);
      assert.ok(text.includes('$ 454,50'));
    },
  );

  await t.test(
    'PRE-04: un envío entre las lecturas del PDF no mezcla el estado nuevo con datos actuales',
    async () => {
      const estimate = await ok(owner.post(route, { contact }), 201);
      await ok(owner.post(items(estimate.id), part), 201);
      const service = api.app.get(EstimatesService);
      const access = {
        workshopId,
        userId: me.user.id,
        role: 'OWNER',
      };
      // Envía el presupuesto justo después de leer el estado y antes de armar el contenido.
      const original = service.buildContent;
      service.buildContent = async function (...args) {
        service.buildContent = original;
        await service.send(access, estimate.id);
        return original.apply(this, args);
      };
      try {
        const content = await service.pdfContent(access, estimate.id);
        assert.equal(content.status, 'DRAFT');
        assert.equal(content.version, null);
        assert.equal(content.issuedAt, null);
      } finally {
        service.buildContent = original;
      }
      // Ya enviado, el PDF sale de la copia emitida.
      const sent = await service.pdfContent(access, estimate.id);
      assert.equal(sent.status, 'SENT');
      assert.equal(sent.version, 1);
    },
  );

  await t.test(
    'TS-72 · solo el taller puede eliminar su borrador y conserva el correlativo',
    async () => {
      const draft = await ok(
        owner.post(route, { customerId: customer.id }),
        201,
      );
      const url = route + '/' + draft.id;
      await ok(owner.post(items(draft.id), part), 201);
      assert.equal((await mechanic.delete(url)).status, 403);
      assert.equal((await other.delete(url)).status, 404);
      await ok(reception.delete(url), 204);
      for (const response of [
        await owner.get(url),
        await owner.get(url + '/pdf'),
        await owner.get(url + '/versions'),
        await owner.post(url + '/send'),
        await owner.delete(url),
        await owner.post(items(draft.id), part),
      ])
        assert.equal(response.status, 404);
      const history = await ok(
        owner.get('/customers/' + customer.id + '/history'),
      );
      assert.ok(!history.estimates.items.some((row) => row.id === draft.id));
      assert.deepEqual(
        (await ok(owner.get(route + '?q=' + draft.number))).items,
        [],
      );
      const row = await prisma.estimate.findUniqueOrThrow({
        where: { id: draft.id },
        include: { items: true },
      });
      assert.ok(row.deletedAt);
      assert.equal(
        row.deletedById,
        (await ok(reception.get('/auth/me'))).user.id,
      );
      assert.equal(row.items.length, 1);
      assert.equal(row.number, draft.number);
      const next = await ok(owner.post(route, { contact }), 201);
      assert.notEqual(next.number, draft.number);
    },
  );

  await t.test(
    'TS-72 · envío y eliminación simultáneos no pueden completarse juntos',
    async () => {
      const draft = await ok(owner.post(route, { contact }), 201);
      await ok(owner.post(items(draft.id), part), 201);
      const url = route + '/' + draft.id;
      const [sent, deleted] = await Promise.all([
        owner.post(url + '/send'),
        reception.delete(url),
      ]);
      if (deleted.status === 204) {
        assert.equal(sent.status, 404);
        assert.equal((await owner.get(url)).status, 404);
      } else {
        assert.equal(sent.status, 200);
        assert.equal(deleted.status, 409);
        assert.equal((await ok(owner.get(url))).status, 'SENT');
      }
    },
  );

  await t.test(
    'PostgreSQL protege la copia emitida y los ítems enviados',
    async () => {
      const sent = await prisma.estimate.findFirstOrThrow({
        where: { workshopId, status: 'SENT' },
        select: { id: true },
      });
      await assert.rejects(
        prisma.$executeRaw`UPDATE version_presupuesto SET version = 2 WHERE presupuesto_id = ${sent.id}::uuid`,
      );
      await assert.rejects(
        prisma.$executeRaw`DELETE FROM item_presupuesto WHERE presupuesto_id = ${sent.id}::uuid`,
      );
      await assert.rejects(
        prisma.$executeRaw`UPDATE presupuesto SET total = total + 1 WHERE id = ${sent.id}::uuid`,
      );
      await assert.rejects(
        prisma.$executeRaw`UPDATE presupuesto SET contacto_nombre = 'X' WHERE id = ${sent.id}::uuid`,
      );
    },
  );

  await t.test(
    'TS-72 · pagina y filtra antes del límite, con más de 500 registros',
    async () => {
      await prisma.estimate.createMany({
        data: Array.from({ length: 501 }, (_, i) => ({
          workshopId,
          createdById: me.user.id,
          sequence: 10000 + i,
          number: 'PG-' + (10000 + i),
          contactName: i === 0 ? 'Paginación Única' : 'Paginación',
          vehiclePlate: i === 0 ? 'XY123ZZ' : null,
          validUntil: new Date(i === 0 ? '2020-01-01' : todayInArgentina()),
          updatedAt: new Date('2025-01-01'),
        })),
      });
      const url = route + '?q=paginacion&status=DRAFT&limit=10';
      const first = await ok(owner.get(url));
      assert.equal(first.total, 501);
      assert.equal(first.items.length, 10);
      assert.equal(first.items[0].number, 'PG-10500');
      assert.equal(first.truncated, true);
      const last = await ok(owner.get(url + '&page=99'));
      assert.equal(last.page, 51);
      assert.equal(last.truncated, false);
      assert.deepEqual(
        last.items.map((row) => row.number),
        ['PG-10000'],
      );
      assert.equal((await ok(owner.get(url + '&validity=current'))).total, 500);
      assert.equal((await ok(owner.get(url + '&validity=expired'))).total, 1);
      assert.equal(
        (await ok(owner.get(route + '?q=xy-123+zz&limit=10'))).items[0].number,
        'PG-10000',
      );
      assert.equal((await ok(other.get(url))).total, 0);
      for (const query of ['page=0', 'page=1.2', 'validity=invalid'])
        assert.equal((await owner.get(route + '?' + query)).status, 400);
    },
  );
});
