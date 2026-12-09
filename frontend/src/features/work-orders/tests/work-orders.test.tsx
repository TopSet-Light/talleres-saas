import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { calls, json, mockApi, owner, renderAt } from '../../../test-utils';
import type { WorkOrder } from '../api/work-orders';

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
