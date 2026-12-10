import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { calls, json, mockApi, owner, renderAt } from '../../../test-utils';
import type { SearchResults } from '../api/search';

const session = {
  ...owner,
  role: 'RECEPTION',
  permissions: ['customers.read', 'workOrders.read', 'workOrders.open'],
};
const vehicle = {
  id: 'car',
  customerId: 'client',
  plate: 'AB123CD',
  brand: 'Fiat',
  model: 'Cronos',
  year: 2021,
  vin: null,
  mileage: 68420,
  active: true,
};
const results: SearchResults = {
  query: 'AB 123',
  vehicles: { items: [vehicle], truncated: false },
  customers: {
    items: [
      {
        id: 'client',
        type: 'INDIVIDUAL',
        name: 'Sofía Ríos',
        phone: '351 555 1234',
        taxId: null,
        active: true,
      },
    ],
    truncated: true,
  },
  workOrders: {
    items: [
      {
        id: 'order',
        number: 'OT-0042',
        status: 'IN_REPAIR',
        receivedAt: '2026-11-06T14:30:00.000Z',
        vehicle,
        customer: { id: 'client', name: 'Sofía Ríos', phone: '351 555 1234' },
      },
    ],
    truncated: false,
  },
};
const searchRoute = 'GET /api/search?q=AB+123';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('HIS-01 · busca desde Inicio, indica el tipo de cada resultado y abre su ficha', async () => {
  mockApi({
    'GET /api/auth/me': () => json(200, session),
    [searchRoute]: () => json(200, results),
    'GET /api/vehicles/car': () => json(200, vehicle),
    'GET /api/vehicles/car/history': () =>
      json(200, { workOrders: { status: 'available', items: [] } }),
    'GET /api/vehicles/car/notes': () => json(200, { notes: null }),
    'GET /api/vehicles/car/photos': () => json(200, []),
    'GET /api/vehicles/car/ownership': () => json(200, []),
    'GET /api/customers/client': () => json(200, results.customers.items[0]),
  });
  const router = renderAt('/');
  const input = await screen.findByRole('searchbox', {
    name: 'Buscar patente, cliente u orden',
  });
  fireEvent.change(input, { target: { value: ' AB 123 ' } });
  fireEvent.submit(input.closest('form') as HTMLFormElement);
  expect(router.state.location.pathname).toBe('/buscar');
  expect(router.state.location.search).toBe('?q=AB+123');

  const table = await screen.findByRole('table', {
    name: 'Resultados de AB 123',
  });
  const rows = within(table).getAllByRole('row').slice(1);
  expect(
    rows.map((row) => within(row).getByRole('rowheader').textContent),
  ).toEqual(['Vehículo', 'OT', 'Cliente']);
  expect(
    within(table).getByRole('link', { name: 'OT-0042 · Fiat Cronos' }),
  ).toHaveAttribute('href', '/ordenes/order');
  expect(
    within(table).getByRole('link', { name: 'Sofía Ríos' }),
  ).toHaveAttribute('href', '/clientes/client');
  expect(within(table).getByText(/En reparación/)).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent(
    'Hay más coincidencias de Cliente.',
  );

  fireEvent.change(screen.getByLabelText('Tipo de resultado'), {
    target: { value: 'workOrders' },
  });
  expect(within(table).getAllByRole('row')).toHaveLength(2);
  expect(screen.queryByRole('status')).toBeNull();

  fireEvent.change(screen.getByLabelText('Tipo de resultado'), {
    target: { value: 'all' },
  });
  fireEvent.click(
    within(table).getByRole('link', { name: 'Fiat Cronos · AB 123 CD' }),
  );
  expect(router.state.location.pathname).toBe('/vehiculos/car');
});

it('HIS-01 · informa cuando no hay coincidencias y permite reintentar un error', async () => {
  let attempts = 0;
  const fetchMock = mockApi({
    'GET /api/auth/me': () => json(200, session),
    'GET /api/search?q=ZZ9': () =>
      attempts++ === 0
        ? json(503, { message: 'Servicio no disponible.' })
        : json(200, {
            query: 'ZZ9',
            vehicles: { items: [], truncated: false },
            customers: { items: [], truncated: false },
            workOrders: { items: [], truncated: false },
          }),
  });
  renderAt('/buscar?q=ZZ9');
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'No pudimos completar la búsqueda.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(
    await screen.findByText('No encontramos coincidencias para «ZZ9».'),
  ).toBeVisible();

  // Una búsqueda demasiado corta no consulta la API.
  const input = screen.getByRole('searchbox', {
    name: 'Patente, cliente u OT',
  });
  fireEvent.change(input, { target: { value: 'Z' } });
  fireEvent.submit(input.closest('form') as HTMLFormElement);
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Ingresá al menos 2 caracteres.',
  );
  expect(calls(fetchMock, 'GET /api/search?q=Z')).toEqual([]);
});
