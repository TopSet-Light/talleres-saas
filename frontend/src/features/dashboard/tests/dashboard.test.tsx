import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { calls, json, mockApi, owner, renderAt } from '../../../test-utils';

const reception = {
  ...owner,
  role: 'RECEPTION',
  permissions: [
    'workOrders.open',
    'workOrders.read',
    'workOrders.manage',
    'pricing.manage',
    'estimates.manage',
    'products.read',
  ],
};

const indicators = {
  vehiclesInWorkshop: 2,
  workOrdersByStatus: [
    { status: 'RECEIVED', count: 2 },
    { status: 'IN_DIAGNOSIS', count: 0 },
    { status: 'AWAITING_APPROVAL', count: 0 },
    { status: 'IN_REPAIR', count: 0 },
    { status: 'IN_TESTING', count: 0 },
    { status: 'READY_FOR_DELIVERY', count: 1 },
    { status: 'DELIVERED', count: 4 },
    { status: 'CANCELLED', count: 1 },
  ],
};

const noItems = () => json(200, { items: [] });
const noBalances = () =>
  json(200, {
    items: [],
    hasMore: false,
    total: 0,
    summary: { pending: '0.00', today: '0.00', ready: 0, paid: 0 },
  });
const emptyIndicators = () =>
  json(200, {
    vehiclesInWorkshop: 0,
    workOrdersByStatus: indicators.workOrdersByStatus.map(({ status }) => ({
      status,
      count: 0,
    })),
  });

const indicatorCards = () =>
  within(screen.getByLabelText('Indicadores del taller'));
const section = (name: string) => within(screen.getByRole('region', { name }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('muestra los seis indicadores y abre los pendientes en sus módulos', async () => {
  const vehicle = {
    id: 'car',
    plate: 'AB123CD',
    brand: 'Fiat',
    model: 'Cronos',
  };
  const fetchMock = mockApi({
    'GET /api/auth/me': () => json(200, reception),
    'GET /api/dashboard/indicators': () => json(200, indicators),
    'GET /api/dashboard/pending-deliveries': () =>
      json(200, {
        items: [
          {
            id: 'ot-42',
            number: 'OT-0042',
            status: 'READY_FOR_DELIVERY',
            vehicle,
          },
        ],
      }),
    'GET /api/dashboard/pending-estimates': () =>
      json(200, {
        items: [
          {
            id: 'pre-13',
            number: 'PRE-0013',
            contactName: 'Sofía Ríos',
            validUntil: '2026-12-10',
            vehicle,
          },
        ],
      }),
    'GET /api/dashboard/pending-balances': () =>
      json(200, {
        items: [
          {
            id: 'ot-41',
            number: 'OT-0041',
            customerName: 'Eva Ruiz',
            balance: '125000.25',
          },
          ...Array.from({ length: 5 }, (_, index) => ({
            id: `ot-3${index}`,
            number: `OT-003${index}`,
            customerName: `Cliente ${index}`,
            balance: '1000.00',
          })),
        ],
        hasMore: true,
        total: 40,
        summary: { pending: '150000.00', today: '0.00', ready: 0, paid: 0 },
      }),
    'GET /api/dashboard/low-stock': () =>
      json(200, {
        items: [
          {
            id: 'pastillas',
            code: 'FR-021',
            name: 'Pastillas delanteras',
            currentStock: '1.5',
            minimumStock: '2',
          },
        ],
      }),
  });
  renderAt('/');
  await screen.findByRole('link', { name: /Saldo pendiente.*150\.000,00/ });
  expect(indicatorCards().getAllByRole('link')).toHaveLength(6);
  expect(
    indicatorCards().getByRole('link', { name: /Vehículos en el taller.*2/ }),
  ).toBeInTheDocument();
  expect(
    indicatorCards().getByRole('link', { name: /Órdenes activas.*3/ }),
  ).toBeInTheDocument();
  expect(
    indicatorCards().getByRole('link', { name: /Listos para entregar.*1/ }),
  ).toHaveAttribute('href', '#para-atender-hoy');
  expect(
    indicatorCards().getByRole('link', {
      name: /Presupuestos sin respuesta.*1/,
    }),
  ).toHaveAttribute('href', '#presupuestos-pendientes');
  expect(
    indicatorCards().getByRole('link', { name: /Alerta de stock mínimo.*1/ }),
  ).toBeInTheDocument();
  expect(
    section('Órdenes por estado').getByText('Entregado').closest('div'),
  ).toHaveTextContent('Entregado4');
  expect(
    section('Para atender hoy').getByRole('link', {
      name: /OT-0042.*Fiat Cronos.*AB 123 CD/,
    }),
  ).toHaveAttribute('href', '/ordenes/ot-42');
  expect(
    section('Presupuestos sin respuesta').getByRole('link', {
      name: /PRE-0013.*Sofía Ríos/,
    }),
  ).toHaveAttribute('href', '/presupuestos/pre-13');
  expect(
    section('Saldos pendientes en ARS').getByRole('link', {
      name: /OT-0041.*125\.000,25/,
    }),
  ).toHaveAttribute('href', '/liquidaciones/ot-41');
  expect(
    section('Alertas de stock mínimo').getByRole('link', {
      name: /FR-021.*Existencia: 1,5 unidades · Mínimo: 2 unidades/,
    }),
  ).toHaveAttribute('href', '/productos/pastillas');
  const balances = section('Saldos pendientes en ARS');
  expect(balances.getAllByRole('link', { name: /^OT-00/ })).toHaveLength(6);
  expect(balances.getByText('Ver 1 más')).toBeInTheDocument();
  expect(balances.getByText('Se muestran 6 de 40.')).toBeVisible();
  expect(
    fetchMock.mock.calls.filter(([url]) =>
      url.startsWith('/api/dashboard/pending-balances'),
    ),
  ).toHaveLength(1);
});

it('distingue carga, errores y vacíos y reintenta solo la consulta afectada', async () => {
  let attempts = 0;
  let failFirst!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    failFirst = resolve;
  });
  const fetchMock = mockApi({
    'GET /api/auth/me': () => json(200, reception),
    'GET /api/dashboard/indicators': emptyIndicators,
    'GET /api/dashboard/pending-balances': noBalances,
    'GET /api/dashboard/pending-deliveries': () =>
      attempts++ === 0 ? pending : noItems(),
    'GET /api/dashboard/pending-estimates': noItems,
    'GET /api/dashboard/low-stock': noItems,
  });
  renderAt('/');
  expect(
    await screen.findByRole('link', { name: /Listos para entregar.*Cargando/ }),
  ).toBeVisible();
  failFirst(json(503, { message: 'No se pudieron consultar las entregas.' }));
  expect(
    await section('Para atender hoy').findByRole('alert'),
  ).toHaveTextContent('No se pudieron consultar las entregas.');
  expect(
    screen.getByText('No hay presupuestos pendientes de respuesta.'),
  ).toBeVisible();
  expect(screen.getByText('No hay productos en stock mínimo.')).toBeVisible();
  expect(
    screen.getByText('No hay liquidaciones con saldo pendiente.'),
  ).toBeVisible();
  fireEvent.click(
    section('Para atender hoy').getByRole('button', { name: 'Reintentar' }),
  );
  expect(
    await screen.findByText(
      'No hay turnos, entregas ni presupuestos que venzan hoy.',
    ),
  ).toBeVisible();
  expect(
    indicatorCards().getByRole('link', { name: /Listos para entregar.*0/ }),
  ).toBeVisible();
  expect(
    indicatorCards().getByRole('link', { name: /Saldo pendiente.*0,00/ }),
  ).toBeVisible();
  expect(
    calls(fetchMock, 'GET /api/dashboard/pending-deliveries'),
  ).toHaveLength(2);
  expect(calls(fetchMock, 'GET /api/dashboard/indicators')).toHaveLength(1);
});

it('para Mecánico solo consulta los indicadores de OT y las alertas de stock', async () => {
  const fetchMock = mockApi({
    'GET /api/auth/me': () =>
      json(200, {
        ...reception,
        role: 'MECHANIC',
        permissions: ['workOrders.read', 'products.read'],
      }),
    'GET /api/dashboard/indicators': emptyIndicators,
    'GET /api/dashboard/low-stock': noItems,
  });
  renderAt('/');
  expect(
    await screen.findByText('No hay productos en stock mínimo.'),
  ).toBeVisible();
  expect(indicatorCards().getAllByRole('link')).toHaveLength(3);
  expect(
    screen.queryByRole('region', { name: 'Saldos pendientes en ARS' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('region', { name: 'Presupuestos sin respuesta' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('region', { name: 'Para atender hoy' }),
  ).not.toBeInTheDocument();
  expect(
    fetchMock.mock.calls
      .map(([url]) => url)
      .filter((url) => url.startsWith('/api/dashboard/'))
      .sort(),
  ).toEqual(['/api/dashboard/indicators', '/api/dashboard/low-stock']);
});

it('reúne turnos, entregas y presupuestos que vencen hoy, ordenados por hora', async () => {
  const day = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(new Date());
  const vehicle = {
    id: 'car',
    plate: 'AB123CD',
    brand: 'Fiat',
    model: 'Cronos',
  };
  const appointment = (id: string, start: string, status: string) => ({
    id,
    date: day,
    start,
    end: '23:59',
    reason: 'Service',
    status,
    contactName: `Contacto ${id}`,
    contactPhone: null,
    vehicleDescription: 'Ford Ka',
    customer: null,
    vehicle: null,
    workOrderId: null,
  });
  const fetchMock = mockApi({
    'GET /api/auth/me': () =>
      json(200, {
        ...reception,
        permissions: [...reception.permissions, 'appointments.manage'],
      }),
    'GET /api/dashboard/indicators': emptyIndicators,
    'GET /api/dashboard/pending-balances': noBalances,
    'GET /api/dashboard/low-stock': noItems,
    [`GET /api/appointments?from=${day}&to=${day}`]: () =>
      json(200, [
        appointment('t2', '11:00', 'SCHEDULED'),
        appointment('t1', '09:30', 'RECEIVED'),
        appointment('t3', '10:00', 'CANCELLED'),
      ]),
    'GET /api/dashboard/pending-deliveries': () =>
      json(200, {
        items: [
          {
            id: 'ot-hoy',
            number: 'OT-0050',
            status: 'READY_FOR_DELIVERY',
            estimatedDeliveryAt: `${day}T23:59:00-03:00`,
            vehicle,
          },
          {
            id: 'ot-atrasada',
            number: 'OT-0049',
            status: 'READY_FOR_DELIVERY',
            estimatedDeliveryAt: new Date(
              Date.now() - 2 * 86400000,
            ).toISOString(),
            vehicle,
          },
        ],
      }),
    'GET /api/dashboard/pending-estimates': () =>
      json(200, {
        items: [
          {
            id: 'pre-hoy',
            number: 'PRE-0020',
            contactName: 'Ana',
            validUntil: day,
          },
          {
            id: 'pre-luego',
            number: 'PRE-0021',
            contactName: 'Luis',
            validUntil: '2999-01-01',
          },
        ],
      }),
  });
  renderAt('/');
  await screen.findByRole('link', { name: /Turno · Contacto t1/ });
  const today = section('Para atender hoy');
  expect(
    today
      .getAllByRole('link', { name: /^(?!Ver)/ })
      .map((row) => row.textContent),
  ).toEqual([
    expect.stringMatching(/Entregar OT-0049.*Entrega atrasada/),
    expect.stringMatching(/^09:30.*Turno · Contacto t1.*Ingresado/),
    expect.stringMatching(/^11:00.*Turno · Contacto t2.*Agendado/),
    expect.stringMatching(/^23:59.*Entregar OT-0050.*Listo para entregar/),
    expect.stringMatching(/PRE-0020 · Ana.*Vence hoy/),
  ]);
  // Cada fila muestra la patente; sin vehículo identificado, lo dice.
  expect(
    within(today.getByRole('link', { name: /Entregar OT-0050/ })).getByText(
      'AB 123 CD',
    ),
  ).toHaveClass('vehicle-plate');
  expect(
    within(today.getByRole('link', { name: /Turno · Contacto t1/ })).getByText(
      'Sin patente',
    ),
  ).toHaveClass('vehicle-plate');
  expect(today.queryByText(/Contacto t3/)).not.toBeInTheDocument();
  expect(today.queryByText(/PRE-0021/)).not.toBeInTheDocument();
  expect(today.getByRole('link', { name: 'Ver agenda' })).toHaveAttribute(
    'href',
    '/agenda',
  );
  expect(
    calls(fetchMock, `GET /api/appointments?from=${day}&to=${day}`),
  ).toHaveLength(1);
});
