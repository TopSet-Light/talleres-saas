import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { calls, json, mockApi, owner, renderAt } from '../../../test-utils';
import type { WorkOrder, WorkOrderDetail } from '../api/work-orders';

const customer = {
  id: 'client',
  name: 'Sofía Ríos',
  phone: '351 555 1234',
  type: 'INDIVIDUAL',
  active: true,
};
const vehicle = {
  id: 'car',
  customerId: 'client',
  plate: 'AB123CD',
  brand: 'Fiat',
  model: 'Cronos',
  mileage: 68420,
  active: true,
};
const available: WorkOrder = {
  id: 'order',
  number: 'OT-0042',
  status: 'RECEIVED',
  statusVersion: 0,
  customerId: customer.id,
  vehicleId: vehicle.id,
  mileage: 69000,
  receivedAt: '2026-12-08T12:30:00Z',
  createdAt: '2026-12-08T13:30:00Z',
  createdById: owner.user.id,
  reportedIssue: 'Ruido al frenar.',
};

const session = {
  ...owner,
  role: 'RECEPTION',
  permissions: [
    'customers.read',
    'customers.write',
    'workOrders.open',
    'workOrders.read',
  ],
};
const endpoints = {
  'GET /api/auth/me': () => json(200, session),
  'GET /api/customers?q=Sof%C3%ADa': () => json(200, [customer]),
  'GET /api/vehicles?q=AB123CD': () => json(200, [vehicle]),
  'GET /api/customers/client': () => json(200, customer),
  'GET /api/vehicles/car': () => json(200, vehicle),
  'GET /api/work-orders/order': () => json(200, available),
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const managedSession = {
  ...session,
  permissions: [
    ...session.permissions,
    'workOrders.assign',
    'workOrders.diagnose',
    'inventory.consume',
  ],
};
const detail: WorkOrderDetail = {
  ...available,
  diagnosis: null,
  diagnosisAt: null,
  diagnosisBy: null,
  technicalNotes: null,
  mechanic: null,
  statusChangedAt: available.createdAt,
  finishedAt: null,
  deliveredAt: null,
  items: [],
  allowedTransitions: ['IN_DIAGNOSIS', 'CANCELLED'],
};
const boardRoute =
  'GET /api/work-orders?status=RECEIVED%2CIN_DIAGNOSIS%2CAWAITING_APPROVAL%2CIN_REPAIR%2CIN_TESTING%2CREADY_FOR_DELIVERY%2CDELIVERED%2CCANCELLED&limit=500';

it('abre la orden desde Ingresado y el tablero muestra la finalización y entrega confirmadas', async () => {
  let current = detail;
  const timeline = [
    {
      id: 'initial',
      fromStatus: null,
      toStatus: 'RECEIVED',
      createdAt: detail.createdAt,
      user: owner.user,
    },
    {
      id: 'repair',
      fromStatus: 'IN_DIAGNOSIS',
      toStatus: 'IN_REPAIR',
      createdAt: '2026-12-08T14:30:00Z',
      user: { id: 'm1', name: 'Nicolás Sosa' },
    },
  ];
  const fetchMock = mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, managedSession),
    [boardRoute]: () =>
      json(200, {
        items: [{ ...current, vehicle, customer }],
        truncated: false,
      }),
    'GET /api/work-orders/order': () => {
      current = {
        ...current,
        status: 'IN_REPAIR',
        statusVersion: 2,
        allowedTransitions: ['IN_TESTING', 'READY_FOR_DELIVERY'],
      };
      return json(200, current);
    },
    'GET /api/work-orders/order/mechanics': () => json(200, []),
    'GET /api/work-orders/order/history': () => json(200, timeline),
    'POST /api/work-orders/order/status': (body) => {
      const { status } = body as { status: 'READY_FOR_DELIVERY' | 'DELIVERED' };
      current = {
        ...current,
        status,
        statusVersion: current.statusVersion + 1,
        allowedTransitions:
          status === 'READY_FOR_DELIVERY' ? ['DELIVERED'] : [],
      };
      return json(200, current);
    },
  });
  const router = renderAt('/ordenes');
  const received = await screen.findByRole('region', { name: 'Ingresado' });
  fireEvent.click(within(received).getByRole('link', { name: /OT-0042/ }));
  await waitFor(() =>
    expect(router.state.location.pathname).toBe('/ordenes/order'),
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Historial' }));
  const events = await screen.findAllByRole('listitem');
  expect(events).toHaveLength(2);
  expect(events[0]).toHaveTextContent(/Ingresado.*Dueña Norte/);
  expect(events[1]).toHaveTextContent(
    /En diagnóstico → En reparación.*Nicolás Sosa/,
  );
  expect(events[1].querySelector('time')).toHaveAttribute(
    'datetime',
    timeline[1].createdAt,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Resumen' }));
  fireEvent.click(screen.getByRole('button', { name: 'Finalizar orden' }));
  fireEvent.click(
    screen.getByRole('button', { name: 'Confirmar finalización' }),
  );
  await screen.findByText('Estado actualizado a Listo para entregar.');
  fireEvent.click(screen.getByRole('link', { name: '‹ Órdenes' }));
  const ready = await screen.findByRole('region', {
    name: 'Listo para entregar',
  });
  fireEvent.click(
    within(ready).getByRole('button', { name: /Gestionar estado/ }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Registrar entrega' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar entrega' }));
  const delivered = screen.getByRole('region', { name: 'Entregado' });
  expect(
    await within(delivered).findByRole('link', { name: /OT-0042/ }),
  ).toBeVisible();
  expect(
    within(ready).queryByRole('link', { name: /OT-0042/ }),
  ).not.toBeInTheDocument();
  expect(calls(fetchMock, 'POST /api/work-orders/order/status')).toEqual([
    {
      expectedStatus: 'IN_REPAIR',
      expectedStatusVersion: 2,
      status: 'READY_FOR_DELIVERY',
      note: null,
    },
    {
      expectedStatus: 'READY_FOR_DELIVERY',
      expectedStatusVersion: 3,
      status: 'DELIVERED',
      note: null,
    },
  ]);
});

it('conserva la columna y muestra el motivo si la API rechaza la transición', async () => {
  mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, managedSession),
    [boardRoute]: () =>
      json(200, {
        items: [
          {
            ...detail,
            vehicle,
            customer,
            allowedTransitions: ['IN_DIAGNOSIS'],
          },
        ],
        truncated: false,
      }),
    'POST /api/work-orders/order/status': () =>
      json(409, {
        code: 'STATUS_CHANGED',
        message: 'Otra persona cambió el estado de la orden.',
      }),
  });
  renderAt('/ordenes');
  const received = await screen.findByRole('region', { name: 'Ingresado' });
  fireEvent.click(
    within(received).getByRole('button', { name: /Gestionar estado/ }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar estado' }));
  expect(
    within(screen.getByRole('form', { name: 'Estado de OT-0042' })).queryByRole(
      'option',
      { name: 'Cancelado' },
    ),
  ).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Próximo estado'), {
    target: { value: 'IN_DIAGNOSIS' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar estado' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Otra persona cambió el estado de la orden.',
  );
  expect(within(received).getByRole('link', { name: /OT-0042/ })).toBeVisible();
  expect(
    within(screen.getByRole('region', { name: 'En diagnóstico' })).queryByRole(
      'link',
    ),
  ).not.toBeInTheDocument();
});

it('muestra el diagnóstico y la asignación confirmados por la API', async () => {
  let current = detail;
  const mechanic = { id: 'm1', name: 'Nicolás Sosa' };
  const fetchMock = mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, managedSession),
    'GET /api/work-orders/order': () => json(200, current),
    'GET /api/work-orders/mechanics': () => json(200, [mechanic]),
    'PUT /api/work-orders/order/diagnosis': () => {
      current = {
        ...current,
        diagnosis: 'Diagnóstico confirmado',
        diagnosisAt: detail.createdAt,
        technicalNotes: 'Notas confirmadas',
      };
      return json(200, current);
    },
    'PUT /api/work-orders/order/mechanic': () =>
      json(200, { ...current, mechanic }),
  });
  renderAt('/ordenes/order');
  fireEvent.click(await screen.findByRole('button', { name: 'Diagnóstico' }));
  fireEvent.change(screen.getByLabelText('Diagnóstico'), {
    target: { value: ' Frenos ' },
  });
  fireEvent.change(screen.getByLabelText('Observaciones técnicas'), {
    target: { value: ' Revisar pastillas ' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar diagnóstico' }));
  await screen.findByText('Diagnóstico guardado.');
  expect(screen.getByLabelText('Diagnóstico')).toHaveValue(
    'Diagnóstico confirmado',
  );
  expect(screen.getByLabelText('Observaciones técnicas')).toHaveValue(
    'Notas confirmadas',
  );
  expect(calls(fetchMock, 'PUT /api/work-orders/order/diagnosis')).toEqual([
    { diagnosis: 'Frenos', technicalNotes: 'Revisar pastillas' },
  ]);
  fireEvent.click(screen.getByRole('button', { name: 'Resumen' }));
  fireEvent.click(screen.getByRole('button', { name: 'Asignar mecánico' }));
  fireEvent.change(await screen.findByLabelText('Mecánico responsable'), {
    target: { value: mechanic.id },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar asignación' }));
  await screen.findByText('Asignación guardada.');
  expect(await screen.findByText(mechanic.name)).toBeVisible();
  expect(calls(fetchMock, 'PUT /api/work-orders/order/mechanic')).toEqual([
    { mechanicId: mechanic.id },
  ]);
});

it('conserva el identificador de operación al reintentar un repuesto y permite cargar un servicio', async () => {
  let current = detail;
  let attempt = 0;
  const path = 'POST /api/work-orders/order/items';
  const fetchMock = mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, managedSession),
    'GET /api/work-orders/order': () => json(200, current),
    [path]: (body) => {
      const item = {
        ...(body as WorkOrderDetail['items'][number]),
        id: String(++attempt),
      };
      if (attempt === 1) {
        current = { ...current, items: [item] };
        throw new TypeError('Se cortó la conexión después de guardar');
      }
      if (attempt === 2) return json(200, current.items[0]);
      current = { ...current, items: [...current.items, item] };
      return json(201, item);
    },
  });
  renderAt('/ordenes/order');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Repuestos y servicios' }),
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Agregar servicio o repuesto' }),
  );
  fireEvent.change(screen.getByLabelText('Tipo'), {
    target: { value: 'PART' },
  });
  fireEvent.change(screen.getByLabelText('Descripción'), {
    target: { value: 'Aceite' },
  });
  fireEvent.change(screen.getByLabelText('Cantidad'), {
    target: { value: '1,250' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar carga' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'No pudimos conectar con el servidor.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar carga' }));
  expect(await screen.findByText('Aceite')).toBeVisible();
  const [first, retry] = calls(fetchMock, path);
  expect(first).toMatchObject({
    type: 'PART',
    quantity: '1.250',
    operationId: expect.any(String),
  });
  expect(retry).toEqual(first);
  fireEvent.click(
    screen.getByRole('button', { name: 'Agregar servicio o repuesto' }),
  );
  fireEvent.change(screen.getByLabelText('Descripción'), {
    target: { value: 'Cambio de aceite' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar carga' }));
  expect(await screen.findByText('Cambio de aceite')).toBeVisible();
  expect(calls(fetchMock, path)[2]).toMatchObject({
    type: 'SERVICE',
    quantity: '1',
  });
});

function fillReception(issue = available.reportedIssue) {
  fireEvent.change(screen.getByLabelText('Fecha de ingreso'), {
    target: { value: '2026-12-08T09:30' },
  });
  fireEvent.change(screen.getByLabelText('Kilometraje de la visita'), {
    target: { value: '69000' },
  });
  fireEvent.change(screen.getByLabelText('Motivo del ingreso'), {
    target: { value: issue },
  });
}

it.each([
  ['IN_DIAGNOSIS', 'En diagnóstico'],
  ['AWAITING_APPROVAL', 'Esperando aprobación'],
  ['IN_REPAIR', 'En reparación'],
  ['IN_TESTING', 'En pruebas'],
  ['READY_FOR_DELIVERY', 'Listo para entregar'],
  ['DELIVERED', 'Entregado'],
  ['CANCELLED', 'Cancelado'],
])('muestra el estado %s en la ficha', async (status, label) => {
  mockApi({
    ...endpoints,
    'GET /api/work-orders/order': () =>
      json(200, { ...available, status, statusVersion: 1 }),
  });
  renderAt('/ordenes/order');
  expect(await screen.findByText(label, { exact: true })).toBeVisible();
});

it('busca fichas existentes, muestra la lectura anterior y abre la orden confirmada', async () => {
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const fetchMock = mockApi({
    ...endpoints,
    'POST /api/work-orders': () => pending,
  });
  const router = renderAt('/ordenes/nueva');
  fireEvent.change(await screen.findByRole('searchbox', { name: 'Cliente' }), {
    target: { value: 'Sofía' },
  });
  fireEvent.click(
    await screen.findByRole('button', { name: 'Sofía Ríos · 351 555 1234' }),
  );
  fireEvent.change(screen.getByRole('searchbox', { name: 'Vehículo' }), {
    target: { value: 'AB123CD' },
  });
  fireEvent.click(
    await screen.findByRole('button', { name: /Fiat Cronos · AB 123 CD/ }),
  );
  expect(
    screen.getByLabelText('Kilometraje de la visita'),
  ).toHaveAccessibleDescription('Último kilometraje registrado: 68.420 km.');
  fillReception();
  const submit = screen.getByRole('button', { name: 'Confirmar ingreso' });
  fireEvent.click(submit);
  fireEvent.click(submit);
  expect(submit).toBeDisabled();
  expect(calls(fetchMock, 'POST /api/work-orders')).toEqual([
    {
      customerId: customer.id,
      vehicleId: vehicle.id,
      mileage: 69000,
      reportedIssue: available.reportedIssue,
      receivedAt: new Date('2026-12-08T09:30').toISOString(),
    },
  ]);

  finish(json(201, available));
  expect(
    await screen.findByRole('heading', { name: 'OT-0042 · Fiat Cronos' }),
  ).toBeVisible();
  expect(router.state.location.pathname).toBe('/ordenes/order');
  expect(screen.getByText('Ingresado', { exact: true })).toBeVisible();
  expect(screen.getByText(available.reportedIssue)).toBeVisible();
  expect(screen.getByText('69.000 km')).toBeVisible();
});

it('manda el alta conjunta en un solo pedido y conserva los datos cuando la API rechaza un campo', async () => {
  let attempts = 0;
  const fetchMock = mockApi({
    ...endpoints,
    'POST /api/work-orders': () =>
      ++attempts === 1
        ? json(409, {
            code: 'VEHICLE_PLATE_IN_USE',
            message: 'Ya hay una ficha con esa patente.',
            fields: { plate: 'Patente en uso.' },
          })
        : json(201, {
            ...available,
            warnings: [
              {
                code: 'POSSIBLE_DUPLICATE',
                matches: [{ id: 'duplicate', name: 'Otra Sofía' }],
              },
            ],
          }),
  });
  renderAt('/ordenes/nueva');
  fireEvent.click(
    await screen.findByRole('button', { name: '+ Crear cliente' }),
  );
  fireEvent.change(screen.getByLabelText('Nombre o razón social'), {
    target: { value: 'Sofía' },
  });
  fireEvent.change(screen.getByLabelText('Teléfono / WhatsApp'), {
    target: { value: customer.phone },
  });
  fireEvent.click(screen.getByRole('button', { name: '+ Crear vehículo' }));
  fireEvent.change(screen.getByLabelText('Patente'), {
    target: { value: 'ab-123-cd' },
  });
  fireEvent.change(screen.getByLabelText('Marca'), {
    target: { value: 'Fiat' },
  });
  fillReception();

  fireEvent.click(screen.getByRole('button', { name: 'Confirmar ingreso' }));
  expect(
    await screen.findByText('Ya hay una ficha con esa patente.'),
  ).toBeVisible();
  expect(screen.getByLabelText('Patente')).toHaveAccessibleDescription(
    'Patente en uso.',
  );
  expect(screen.getByLabelText('Nombre o razón social')).toHaveValue('Sofía');
  expect(screen.getByLabelText('Kilometraje de la visita')).toHaveValue(69000);
  expect(screen.getByLabelText('Motivo del ingreso')).toHaveValue(
    available.reportedIssue,
  );
  expect(calls(fetchMock, 'POST /api/work-orders')[0]).toMatchObject({
    customer: { name: 'Sofía', phone: customer.phone },
    vehicle: { plate: 'AB123CD', brand: 'Fiat' },
  });
  expect(calls(fetchMock, 'POST /api/customers')).toHaveLength(0);
  expect(calls(fetchMock, 'POST /api/vehicles')).toHaveLength(0);

  fireEvent.change(screen.getByLabelText('Patente'), {
    target: { value: 'AB124CD' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar ingreso' }));
  expect(
    await screen.findByRole('link', { name: 'Otra Sofía' }),
  ).toHaveAttribute('href', '/clientes/duplicate');
});

it('permite consultar la ficha por enlace directo al mecánico y restringe el alta', async () => {
  const fetchMock = mockApi({
    ...endpoints,
    'GET /api/auth/me': () =>
      json(200, {
        ...session,
        role: 'MECHANIC',
        permissions: ['customers.read', 'workOrders.read'],
      }),
  });
  const router = renderAt('/ordenes/order');
  expect(
    await screen.findByRole('heading', { name: 'OT-0042 · Fiat Cronos' }),
  ).toBeVisible();
  expect(
    screen.queryByRole('link', { name: '+ Nuevo ingreso' }),
  ).not.toBeInTheDocument();
  await router.navigate('/ordenes/nueva');
  await waitFor(() =>
    expect(
      screen.getByRole('heading', { name: 'Acceso denegado' }),
    ).toBeVisible(),
  );
  expect(calls(fetchMock, 'POST /api/work-orders')).toHaveLength(0);
});
