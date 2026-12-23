import { afterEach, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { calls, json, mockApi, owner, renderAt } from '../../../test-utils';
import type { WorkOrderBilling } from '../../work-orders/api/work-orders';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Con una pantalla ancha el listado es una tabla; si no, son tarjetas. */
function viewport(width: number) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: width >= Number(/min-width: (\d+)px/.exec(query)?.[1] ?? Infinity),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

const press = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole('button', { name }));

function rowActions(name: string) {
  return within(screen.getByRole('group', { name: 'Acciones de ' + name }));
}

const summaryCard = () =>
  within(screen.getByRole('region', { name: 'Resumen del cobro' }));

const reception = {
  ...owner,
  role: 'RECEPTION',
  permissions: ['pricing.manage', 'payments.register', 'workOrders.read'],
};
const emptyBilling: WorkOrderBilling = {
  workOrderId: 'order',
  currency: 'ARS',
  canSettle: false,
  canRegisterPayment: true,
  settlement: null,
  totalPaid: '0.00',
  balance: null,
  credit: '0.00',
  payments: [],
  adjustments: [],
};
const order = {
  id: 'order',
  number: 'OT-0042',
  status: 'RECEIVED',
  createdAt: '2026-12-11T12:00:00Z',
  receivedAt: '2026-12-11T12:00:00Z',
  mileage: 12345,
  inspections: [],
  history: [],
  customerId: 'customer',
  vehicleId: 'vehicle',
  items: [],
};
const overview = {
  id: order.id,
  status: order.status,
  number: order.number,
  customerName: 'Sofía Ríos',
  credit: '0.00',
  vehicle: 'Fiat Cronos AB123CD',
  vehicleName: 'Fiat Cronos',
  vehiclePlate: 'AB123CD',
  canSettle: false,
  hasPayments: false,
  cancelled: false,
  settlementNumber: null,
  total: null,
  totalPaid: '0.00',
  balance: null,
  canRegisterPayment: true,
};

it('confirma el restablecimiento desde Historial y vuelve a mostrar la misma OT sin cobros', async () => {
  viewport(1440);
  const action = { name: /^Restablecer liquidación y cobros/ };
  const resetPath = 'POST /api/work-orders/order/billing/reset';
  let attempts = 0;
  const http = mockApi({
    'GET /api/auth/me': () =>
      json(200, {
        ...owner,
        permissions: [...reception.permissions, 'payments.adjust'],
      }),
    'GET /api/billing?limit=10&tab=history': () =>
      json(200, {
        items: [
          {
            ...overview,
            settlementNumber: 'LIQ-0042',
            total: '100.00',
            totalPaid: '100.00',
            balance: '0.00',
            hasPayments: true,
            canRegisterPayment: false,
          },
        ],
        total: 1,
      }),
    'GET /api/billing?limit=10&tab=active&q=OT-0042': () =>
      json(200, {
        items: [{ ...overview, canSettle: true }],
        total: 1,
        activeCount: 1,
      }),
    [resetPath]: () =>
      ++attempts === 1
        ? json(500, { message: 'No se pudo completar el restablecimiento.' })
        : json(204),
  });
  renderAt('/liquidaciones?tab=history');
  await screen.findByRole('table');
  const row = screen.getByRole('group', { name: 'Acciones de LIQ-0042' });
  expect(row.lastElementChild).toHaveAccessibleName(
    'Restablecer liquidación y cobros LIQ-0042',
  );
  fireEvent.click(rowActions('LIQ-0042').getByRole('button', action));
  let dialog = screen.getByRole('dialog', {
    name: 'Restablecer cobros',
  });
  expect(dialog).toHaveClass('workspace-modal-confirm');
  const actions = within(dialog.querySelector('.billing-confirm-actions')!);
  expect(actions.getAllByRole('button')).toEqual([
    actions.getByRole('button', { name: 'Restablecer' }),
    actions.getByRole('button', { name: 'Cancelar' }),
  ]);
  expect(
    within(dialog).getByText(/Se borran todas las liquidaciones/),
  ).toBeVisible();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(calls(http, resetPath)).toEqual([]);

  fireEvent.click(rowActions('LIQ-0042').getByRole('button', action));
  dialog = screen.getByRole('dialog');
  const confirm = within(dialog).getByRole('button', {
    name: 'Restablecer',
  });
  fireEvent.click(confirm);
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'No se pudo completar el restablecimiento.',
  );
  fireEvent.click(confirm);

  expect(
    await screen.findByRole('tab', { name: 'Por cobrar (1)' }),
  ).toHaveAttribute('aria-selected', 'true');
  const updated = await screen.findByRole('table');
  expect(within(updated).getByRole('link', { name: 'OT-0042' })).toBeVisible();
  expect(within(updated).getByText('Sin cobrar')).toBeVisible();
  expect(
    screen.getByText(
      'Se restablecieron la liquidación y los cobros de OT-0042.',
    ),
  ).toBeVisible();
  expect(rowActions('OT-0042').queryByRole('button', action)).toBeNull();
  expect(calls(http, resetPath)).toHaveLength(2);
  const [first, second] = calls(http, resetPath);
  expect(first).toEqual({ operationId: expect.any(String) });
  expect(second).toEqual(first);
});

it('oculta a Recepción el restablecimiento aun cuando la orden tiene un anticipo', async () => {
  viewport(1440);
  mockApi({
    'GET /api/auth/me': () => json(200, reception),
    'GET /api/billing?limit=10&tab=active': () =>
      json(200, {
        items: [{ ...overview, totalPaid: '50.00', hasPayments: true }],
        total: 1,
      }),
  });
  renderAt('/liquidaciones');
  const table = await screen.findByRole('table');
  expect(within(table).getByText('Con anticipos')).toBeVisible();
  const actions = rowActions('OT-0042');
  expect(actions.getByRole('link', { name: 'Ver OT-0042' })).toBeVisible();
  expect(actions.queryByRole('button', { name: /Restablecer/ })).toBeNull();
});

it('TS-71 separa Por cobrar de Historial y conserva el contador al cambiar de pestaña', async () => {
  mockApi({
    'GET /api/auth/me': () => json(200, reception),
    'GET /api/billing?limit=10&tab=active': () =>
      json(200, { items: [overview], total: 1, activeCount: 1 }),
    'GET /api/billing?limit=10&tab=history': () =>
      json(200, { items: [], total: 0, activeCount: 1 }),
  });
  const router = renderAt('/liquidaciones');
  expect(
    await screen.findByRole('tab', { name: 'Por cobrar (1)' }),
  ).toHaveAttribute('aria-selected', 'true');
  fireEvent.click(screen.getByRole('tab', { name: 'Historial' }));
  expect(
    await screen.findByText('Todavía no hay órdenes en el historial.'),
  ).toBeVisible();
  expect(router.state.location.search).toContain('tab=history');
  expect(screen.getByRole('tab', { name: 'Por cobrar (1)' })).toHaveAttribute(
    'aria-selected',
    'false',
  );
  expect(screen.queryByText(order.number)).toBeNull();
});

it('abre el panel desde la barra lateral aun cuando no existen órdenes ni cobros', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(min-width: 900px)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  mockApi({
    'GET /api/auth/me': () => json(200, reception),
    'GET /api/billing?limit=10&tab=active': () =>
      json(200, {
        items: [],
        total: 0,
        summary: { pending: '0.00', today: '0.00', ready: 0, paid: 0 },
      }),
  });
  const router = renderAt('/');
  const sidebar = await screen.findByRole('navigation', { name: 'Operación' });
  fireEvent.click(
    within(sidebar).getByRole('link', { name: 'Liquidaciones y cobros' }),
  );
  expect(
    await screen.findByRole('heading', { name: 'Liquidaciones y cobros' }),
  ).toBeVisible();
  expect(
    await screen.findByText('Todavía no hay órdenes para registrar cobros.'),
  ).toBeVisible();
  expect(
    screen.queryByRole('link', { name: /^Volver/ }),
  ).not.toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/liquidaciones');
});

it('registra el primer anticipo desde el panel móvil y actualiza los importes del listado', async () => {
  let billing = { ...emptyBilling, canSettle: true };
  const http = mockApi({
    'GET /api/auth/me': () => json(200, reception),
    'GET /api/billing?limit=10&tab=active': () =>
      json(200, {
        items: [{ ...overview, totalPaid: billing.totalPaid }],
        total: 1,
        summary: { pending: '50.00', today: '50.25', ready: 0, paid: 0 },
      }),
    'GET /api/work-orders/order': () => json(200, order),
    'GET /api/customers/customer': () => json(200, { name: 'Sofía Ríos' }),
    'GET /api/vehicles/vehicle': () =>
      json(200, { brand: 'Fiat', model: 'Cronos', plate: 'AB123CD' }),
    'GET /api/work-orders/order/billing': () => json(200, billing),
    'POST /api/work-orders/order/payments': () => {
      billing = {
        ...emptyBilling,
        totalPaid: '50.25',
        payments: [
          {
            id: 'advance',
            type: 'ADVANCE',
            method: 'TRANSFER',
            amount: '50.25',
            operationId: 'test-op',
            createdAt: '2026-12-11T12:00:00Z',
          },
        ],
      };
      return json(201, billing);
    },
  });
  renderAt('/mas');
  fireEvent.click(
    await screen.findByRole('link', {
      name: /liquidaciones y cobros anticipos, pagos y saldos/i,
    }),
  );
  const list = await screen.findByRole('list', {
    name: 'Liquidaciones y cobros',
  });
  expect(screen.getByRole('link', { name: 'Volver al menú' })).toHaveAttribute(
    'href',
    '/mas',
  );
  expect(within(list).getByText('AB 123 CD')).toHaveClass('vehicle-plate');
  fireEvent.click(within(list).getByRole('link', { name: 'Cobrar OT-0042' }));
  expect(
    await screen.findByRole('heading', { name: 'Registrar cobro' }),
  ).toBeVisible();
  expect(
    screen.queryByRole('region', { name: 'Historial de cobros' }),
  ).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Cobro parcial' }));
  expect(screen.getByRole('radio', { name: /No, todavía/ })).toBeChecked();
  expect(
    screen.queryByRole('switch', { name: /Incluir el checklist/ }),
  ).toBeNull();
  fireEvent.change(screen.getByLabelText('Importe a cobrar (ARS)'), {
    target: { value: '50,25' },
  });
  press(/^Registrar anticipo/);
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Elegí efectivo o transferencia.',
  );
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.change(screen.getByRole('combobox', { name: 'Medio de pago' }), {
    target: { value: 'TRANSFER' },
  });
  fireEvent.click(
    screen.getByRole('link', { name: 'Volver a liquidaciones y cobros' }),
  );
  const unsaved = within(
    screen.getByRole('dialog', { name: 'Cambios sin guardar' }),
  );
  expect(unsaved.getByText(/Tenés cambios sin guardar/)).toBeVisible();
  fireEvent.click(unsaved.getByRole('button', { name: 'Seguir editando' }));
  expect(screen.getByLabelText('Importe a cobrar (ARS)')).toHaveValue('50,25');
  expect(screen.queryByRole('alert')).toBeNull();
  press(/^Registrar anticipo · \$\s50,25$/);
  const confirmation = within(
    screen.getByRole('dialog', { name: 'Confirmar cobro' }),
  );
  expect(confirmation.getByText('$ 50,25')).toBeVisible();
  expect(confirmation.getByText('Transferencia')).toBeVisible();
  expect(calls(http, 'POST /api/work-orders/order/payments')).toHaveLength(0);
  fireEvent.click(confirmation.getByRole('button', { name: 'Cancelar' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByLabelText('Importe a cobrar (ARS)')).toHaveValue('50,25');
  expect(screen.getByRole('combobox', { name: 'Medio de pago' })).toHaveValue(
    'TRANSFER',
  );
  expect(calls(http, 'POST /api/work-orders/order/payments')).toHaveLength(0);
  press(/^Registrar anticipo/);
  press('Confirmar');
  expect(await screen.findByText('Movimiento registrado.')).toBeVisible();
  expect(screen.getByText('Anticipo · $ 50,25')).toBeVisible();
  expect(calls(http, 'POST /api/work-orders/order/payments')).toEqual([
    {
      mode: 'advance',
      amount: '50.25',
      method: 'TRANSFER',
      operationId: expect.any(String),
    },
  ]);
  fireEvent.click(
    screen.getByRole('link', { name: 'Volver a liquidaciones y cobros' }),
  );
  const updated = await screen.findByRole('list', {
    name: 'Liquidaciones y cobros',
  });
  expect(within(updated).getByText('Cobrado $ 50,25')).toBeVisible();
});

it('abre una liquidación con cobros previos y registra un pago con saldo', async () => {
  viewport(1440);
  const settled: WorkOrderBilling = {
    ...emptyBilling,
    contact: {
      number: 'OT-0042',
      customer: { name: 'Sofía Ríos', phone: '0000000000' },
      vehicle: { brand: 'Fiat', model: 'Cronos', plate: 'AB123CD' },
    },
    canRegisterPayment: true,
    totalPaid: '50.00',
    balance: '50.00',
    settlement: {
      id: 'settlement',
      number: 'LIQ-0042',
      total: '100.00',
      createdAt: '2026-12-11T12:00:00Z',
      items: [],
    },
    payments: [
      {
        id: 'advance',
        type: 'ADVANCE',
        method: 'CASH',
        amount: '50.00',
        operationId: 'advance',
        createdAt: '2026-12-11T12:00:00Z',
      },
    ],
  };
  const http = mockApi({
    'GET /api/auth/me': () => json(200, reception),
    'GET /api/billing?limit=10&tab=active': () =>
      json(200, {
        items: [
          {
            ...overview,
            settlementNumber: 'LIQ-0042',
            total: '100.00',
            totalPaid: '50.00',
            balance: '50.00',
          },
        ],
        total: 1,
        summary: { pending: '50.00', today: '50.25', ready: 0, paid: 0 },
      }),
    'GET /api/work-orders/order': () => json(200, order),
    'GET /api/customers/customer': () => json(200, { name: 'Sofía Ríos' }),
    'GET /api/vehicles/vehicle': () =>
      json(200, { brand: 'Fiat', model: 'Cronos', plate: 'AB123CD' }),
    'GET /api/work-orders/order/billing': () => json(200, settled),
    'POST /api/work-orders/order/payments': (body) =>
      json(201, {
        ...settled,
        payments: [
          {
            ...(body as object),
            type: 'PAYMENT',
            id: 'final',
            createdAt: '2026-12-11T14:00:00Z',
          },
          ...settled.payments,
        ],
        balance: '0.00',
        totalPaid: '100.00',
        canRegisterPayment: false,
      }),
  });
  renderAt('/liquidaciones');
  const table = await screen.findByRole('table', {
    name: 'Liquidaciones y cobros',
  });
  fireEvent.click(within(table).getByRole('link', { name: 'Cobrar LIQ-0042' }));
  expect(
    await screen.findByRole('heading', { name: 'Registrar cobro' }),
  ).toBeVisible();
  expect(screen.getByText('Anticipo · $ 50,00')).toBeVisible();
  expect(screen.getByLabelText('Importe a cobrar')).toHaveTextContent(
    '$ 50,00',
  );
  expect(
    screen.queryByRole('textbox', { name: 'Importe a cobrar (ARS)' }),
  ).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Cobro parcial' }));
  fireEvent.change(screen.getByLabelText('Importe a cobrar (ARS)'), {
    target: { value: '55' },
  });
  press(/^Cobrar/);
  expect(screen.getByRole('alert')).toHaveTextContent('debe ser menor');
  expect(calls(http, 'POST /api/work-orders/order/payments')).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'Cobro total' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Medio de pago' }), {
    target: { value: 'CASH' },
  });
  press(/^Cobrar \$\s50,00$/);
  const confirmation = within(
    screen.getByRole('dialog', { name: 'Confirmar cobro' }),
  );
  expect(confirmation.getByText('$ 50,00')).toBeVisible();
  expect(confirmation.getByText('Efectivo')).toBeVisible();
  expect(calls(http, 'POST /api/work-orders/order/payments')).toHaveLength(0);
  expect(confirmation.getAllByRole('button')).toEqual([
    confirmation.getByRole('button', { name: 'Cerrar' }),
    confirmation.getByRole('button', { name: 'Cancelar' }),
    confirmation.getByRole('button', { name: 'Confirmar cobro' }),
  ]);
  fireEvent.click(
    confirmation.getByRole('button', { name: 'Confirmar cobro' }),
  );
  expect(
    await screen.findByText('Cobro completado. La liquidación quedó saldada.'),
  ).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Volver al listado' })).toBeNull();
  expect(
    screen.getByRole('link', { name: 'Volver a liquidaciones y cobros' }),
  ).toHaveAttribute('href', '/liquidaciones');
  const history = screen.getByRole('region', { name: 'Historial de cobros' });
  const detail = screen.getByRole('region', { name: 'Liquidación LIQ-0042' });
  expect(
    history.compareDocumentPosition(detail) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  const movements = within(history).getAllByRole('listitem');
  expect(movements).toHaveLength(2);
  // El recién registrado es el que se ofrece enviar.
  expect(
    within(movements[0]).getByRole('button', { name: 'Enviar comprobante' }),
  ).toBeVisible();
  expect(
    within(movements[1]).getByRole('button', { name: 'Comprobante' }),
  ).toBeVisible();
  expect(
    screen.queryByRole('heading', { name: 'Registrar cobro' }),
  ).not.toBeInTheDocument();
  expect(calls(http, 'POST /api/work-orders/order/payments')).toEqual([
    {
      mode: 'full',
      amount: '50.00',
      method: 'CASH',
      operationId: expect.any(String),
    },
  ]);
});

it('bloquea el acceso directo sin permiso de precios', async () => {
  const http = mockApi({
    'GET /api/auth/me': () =>
      json(200, {
        ...reception,
        role: 'MECHANIC',
        permissions: ['workOrders.read'],
      }),
  });
  renderAt('/liquidaciones');
  expect(
    await screen.findByRole('heading', { name: 'Acceso denegado' }),
  ).toBeVisible();
  expect(calls(http, 'GET /api/billing?limit=10&tab=active')).toHaveLength(0);
});

it('TS-71 muestra el resumen global, permite filtrar sin liquidar y vuelve a los filtros desde la OT', async () => {
  const summary = { pending: '350.75', today: '-10.20', ready: 1, paid: 0 };
  const ready = {
    ...overview,
    status: 'READY_FOR_DELIVERY',
    canSettle: true,
    totalPaid: '40.00',
  };
  const page = { items: [ready], total: 1, summary };
  mockApi({
    'GET /api/auth/me': () => json(200, reception),
    'GET /api/billing?limit=10&tab=active': () => json(200, page),
    'GET /api/billing?limit=10&tab=active&balance=unsettled': () =>
      json(200, page),
    'GET /api/work-orders/order': () =>
      json(200, {
        ...order,
        status: 'READY_FOR_DELIVERY',
        items: [
          {
            id: 'part',
            type: 'PART',
            description: 'Aceite',
            quantity: '1.5',
            voidedAt: null,
          },
        ],
      }),
    'GET /api/customers/customer': () => json(200, { name: 'Sofía Ríos' }),
    'GET /api/vehicles/vehicle': () =>
      json(200, { brand: 'Fiat', model: 'Cronos', plate: 'AB123CD' }),
    'GET /api/work-orders/order/billing': () =>
      json(200, { ...emptyBilling, totalPaid: '40.00', canSettle: true }),
  });
  const router = renderAt('/liquidaciones');
  expect(await screen.findByText('-$ 10,20')).toBeVisible();
  press(/^Órdenes sin liquidar/);
  const list = await screen.findByRole('list', {
    name: 'Liquidaciones y cobros',
  });
  expect(
    screen.getByRole('button', { name: /^Órdenes sin liquidar/ }),
  ).toHaveAttribute('aria-pressed', 'true');
  expect(within(list).getByText('Con anticipos')).toBeVisible();
  expect(screen.getByText('$ 350,75')).toBeVisible();
  fireEvent.click(within(list).getByRole('link', { name: 'Cobrar OT-0042' }));
  const price = within(
    await screen.findByRole('group', { name: 'Aceite' }),
  ).getByLabelText('Precio unitario');
  fireEvent.change(price, { target: { value: '10,01' } });
  expect(summaryCard().getByText('Total').nextElementSibling).toHaveTextContent(
    '$ 15,02',
  );
  expect(
    screen.getByText('Saldo a favor').nextElementSibling,
  ).toHaveTextContent('$ 24,98');
  expect(
    screen.getByRole('button', { name: 'Confirmar liquidación' }),
  ).toBeVisible();
  expect(screen.queryByRole('combobox', { name: 'Medio de pago' })).toBeNull();
  fireEvent.click(screen.getByRole('link', { name: 'Ver orden de trabajo' }));
  const unsaved = within(
    screen.getByRole('dialog', { name: 'Cambios sin guardar' }),
  );
  fireEvent.click(unsaved.getByRole('button', { name: 'Descartar cambios' }));
  await screen.findByText('Actividad de la orden');
  fireEvent.click(
    screen.getByRole('link', { name: 'Volver a la liquidación' }),
  );
  await screen.findByRole('link', { name: 'Ver orden de trabajo' });
  fireEvent.click(
    screen.getByRole('link', {
      name: 'Volver a liquidaciones y cobros',
    }),
  );
  await screen.findByRole('list', { name: 'Liquidaciones y cobros' });
  expect(router.state.location.search).toBe('?balance=unsettled');
  press(/^Órdenes sin liquidar/);
  await screen.findByRole('list', { name: 'Liquidaciones y cobros' });
  expect(router.state.location.search).toBe('');
});

it.each([true, false])(
  'aplica la selección del checklist antes del cobro (escritorio %s)',
  async (desktop) => {
    viewport(desktop ? 1200 : 375);
    vi.stubGlobal(
      'URL',
      Object.assign(class extends URL {}, {
        createObjectURL: () => 'blob:receipt',
        revokeObjectURL: vi.fn(),
      }),
    );
    const preference =
      'receipt.checklist.' + reception.workshop.id + '.' + reception.user.id;
    localStorage.removeItem(preference);
    const settled: WorkOrderBilling = {
      ...emptyBilling,
      balance: '50.00',
      settlement: {
        id: 'settlement',
        number: 'LIQ-0042',
        total: '50.00',
        createdAt: order.createdAt,
        items: [],
      },
    };
    const receipt = 'GET /api/work-orders/order/payments/final/receipt';
    const pdf = () =>
      new Response('%PDF-1.7', {
        headers: { 'Content-Type': 'application/pdf' },
      });
    const mock = mockApi({
      'GET /api/auth/me': () => json(200, reception),
      'GET /api/work-orders/order': () =>
        json(200, {
          ...order,
          inspection: {
            checks: [
              { key: 'oil', result: desktop ? 'ok' : 'pending', note: '' },
            ],
            notes: desktop ? '' : 'Control realizado',
            version: 1,
            author: owner.user,
            createdAt: order.createdAt,
          },
        }),
      'GET /api/customers/customer': () => json(200, { name: 'Sofía Ríos' }),
      'GET /api/vehicles/vehicle': () =>
        json(200, { brand: 'Fiat', model: 'Cronos', plate: 'AB123CD' }),
      'GET /api/work-orders/order/billing': () => json(200, settled),
      'POST /api/work-orders/order/payments': (body) =>
        json(201, {
          ...settled,
          canRegisterPayment: false,
          balance: '0.00',
          totalPaid: '50.00',
          payments: [
            {
              ...(body as object),
              id: 'final',
              type: 'PAYMENT',
              hasChecklist: true,
              createdAt: order.createdAt,
            },
          ],
        }),
      [receipt]: pdf,
      [receipt + '?checklist=true']: pdf,
    });
    try {
      renderAt('/liquidaciones/order#registrar-cobro');
      // Espera el formulario completo: mientras carga puede volver a dibujarse
      // y el interruptor tomado antes deja de ser el que está en pantalla.
      await screen.findByRole('combobox', { name: 'Medio de pago' });
      const checklistSwitch = () =>
        screen.getByRole('switch', { name: /Incluir el checklist/ });
      const toggle = checklistSwitch();
      expect(toggle).toBeChecked();
      expect(
        toggle.compareDocumentPosition(
          screen.getByLabelText(
            desktop
              ? /Descripción del trabajo finalizado/
              : /Descripción de trabajo realizado/,
          ),
        ) & Node.DOCUMENT_POSITION_PRECEDING,
      ).toBeTruthy();
      fireEvent.click(toggle);
      await waitFor(() => expect(checklistSwitch()).not.toBeChecked());
      fireEvent.change(
        screen.getByRole('combobox', { name: 'Medio de pago' }),
        { target: { value: 'CASH' } },
      );
      press(/^Cobrar/);
      press(desktop ? 'Confirmar cobro' : 'Confirmar');
      await screen.findByText(/Cobro completado/);
      press('Enviar comprobante');
      const dialog = within(
        screen.getByRole('dialog', {
          name: desktop ? 'Comprobante de cobro' : 'Comprobante',
        }),
      );
      const download = { name: 'Descargar comprobante-final.pdf' };
      await dialog.findByRole('link', download);
      expect(calls(mock, receipt)).toHaveLength(1);
      const saved = () =>
        dialog.getByRole('switch', { name: /Incluir el checklist/ });
      expect(saved()).not.toBeChecked();
      fireEvent.click(saved());
      await dialog.findByRole('link', download);
      expect(saved()).toBeChecked();
      expect(calls(mock, receipt + '?checklist=true')).toHaveLength(1);
    } finally {
      localStorage.removeItem(preference);
    }
  },
);

it('TS-71 permite cobrar el total de una OT entregada sin ítems y descuenta el anticipo una sola vez', async () => {
  const manualPath = 'POST /api/work-orders/order/settlement/manual';
  const payPath = 'POST /api/work-orders/order/payments';
  const row = {
    ...overview,
    status: 'DELIVERED',
    canSettle: true,
    totalPaid: '100.00',
    hasPayments: true,
  };
  const liquidated = {
    ...emptyBilling,
    totalPaid: row.totalPaid,
    balance: '150.25',
    settlement: {
      number: 'LIQ-0001',
      manualDescription: 'Trabajo de prueba',
      total: '250.25',
      items: [],
      createdAt: '2026-12-11T14:00:00Z',
    },
  };
  const http = mockApi({
    'GET /api/auth/me': () => json(200, reception),
    'GET /api/billing?limit=10&tab=active': () =>
      json(200, {
        items: [row],
        total: 1,
        summary: { pending: '0.00', today: '100.00', ready: 1, paid: 0 },
      }),
    'GET /api/work-orders/order': () =>
      json(200, { ...order, status: 'DELIVERED' }),
    'GET /api/customers/customer': () => json(200, { name: 'Sofía Ríos' }),
    'GET /api/vehicles/vehicle': () =>
      json(200, { brand: 'Fiat', model: 'Cronos', plate: 'AB123CD' }),
    'GET /api/work-orders/order/billing': () =>
      json(200, { ...emptyBilling, totalPaid: row.totalPaid, canSettle: true }),
    [manualPath]: () => json(201, liquidated),
    [payPath]: () =>
      json(201, {
        ...liquidated,
        totalPaid: '250.25',
        balance: '0.00',
        canRegisterPayment: false,
      }),
  });
  renderAt('/liquidaciones');
  fireEvent.click(await screen.findByRole('link', { name: 'Cobrar OT-0042' }));
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Ingresar un total sin desglose',
    }),
  );
  const concept = await screen.findByLabelText('Concepto');
  expect(
    screen.getByRole('heading', { level: 1, name: 'Registrar cobro' }),
  ).toBeVisible();
  expect(await screen.findByText('Sofía Ríos')).toBeVisible();
  expect(await screen.findByText('AB 123 CD')).toBeVisible();
  expect(summaryCard().getByText('Total').nextElementSibling).toHaveTextContent(
    '—',
  );
  const confirm = screen.getByRole('button', {
    name: 'Solo liquidar, sin cobrar',
  });
  fireEvent.click(confirm);
  expect(screen.getByRole('alert')).toHaveTextContent('Ingresá el concepto');
  expect(calls(http, manualPath)).toHaveLength(0);
  fireEvent.change(concept, { target: { value: 'Trabajo de prueba' } });
  fireEvent.change(screen.getByLabelText('Total del trabajo (ARS)'), {
    target: { value: '250,25' },
  });
  expect(
    screen.getByText('Saldo a cobrar').nextElementSibling,
  ).toHaveTextContent('$ 150,25');
  fireEvent.change(screen.getByLabelText(/Descripción de trabajo realizado/), {
    target: { value: '  Verificación completa  ' },
  });
  expect(screen.getByLabelText('Importe a cobrar')).toHaveTextContent(
    '$ 150,25',
  );
  expect(calls(http, manualPath)).toHaveLength(0);
  expect(calls(http, payPath)).toHaveLength(0);
  fireEvent.change(screen.getByRole('combobox', { name: 'Medio de pago' }), {
    target: { value: 'CASH' },
  });
  press(/^Cobrar \$\s150,25$/);
  press('Confirmar');
  expect(
    await screen.findByText('Cobro completado. La liquidación quedó saldada.'),
  ).toBeVisible();
  expect(calls(http, payPath)).toEqual([
    {
      mode: 'full',
      workDescription: 'Verificación completa',
      manualSettlement: { description: 'Trabajo de prueba', total: '250.25' },
      amount: '150.25',
      method: 'CASH',
      operationId: expect.any(String),
    },
  ]);
});

it('TS-71 agrega una complementaria a una OT en reparación, reutiliza el intento y cobra solo la diferencia', async () => {
  viewport(1440);
  const path = 'POST /api/work-orders/order/settlement/supplements';
  const settled = {
    ...emptyBilling,
    canRegisterPayment: false,
    total: '100000.00',
    totalPaid: '100000.00',
    balance: '0.00',
    settlement: {
      id: 's',
      number: 'LIQ-0001',
      total: '100000.00',
      items: [],
      supplements: [],
      createdAt: '2026-12-10T16:15:00Z',
      manualDescription: 'Trabajo inicial',
    },
  };
  const row = {
    ...overview,
    status: 'IN_REPAIR',
    total: settled.total,
    totalPaid: settled.totalPaid,
    balance: settled.balance,
    canRegisterPayment: false,
    hasPayments: true,
    settlementNumber: 'LIQ-0001',
  };
  const supplement = {
    id: 'extra',
    number: 'LIQ-0002',
    description: 'Revisión adicional',
    amount: '30000.50',
    createdAt: '2026-12-11T16:15:00Z',
  };
  let retry = false;
  const http = mockApi({
    'GET /api/auth/me': () => json(200, reception),
    'GET /api/billing?limit=10&tab=active': () =>
      json(200, {
        items: [row],
        total: 1,
        summary: { today: '100000.00', pending: '0.00', ready: 0, paid: 1 },
      }),
    'GET /api/work-orders/order': () =>
      json(200, { ...order, status: 'IN_REPAIR' }),
    'GET /api/customers/customer': () => json(200, { name: 'Sofía Ríos' }),
    'GET /api/vehicles/vehicle': () =>
      json(200, { brand: 'Fiat', model: 'Cronos', plate: 'AB123CD' }),
    'GET /api/work-orders/order/billing': () => json(200, settled),
    [path]: () => {
      if (!retry) {
        retry = true;
        return json(503, { message: 'Error de prueba' });
      }
      return json(201, {
        ...settled,
        canRegisterPayment: true,
        total: '130000.50',
        balance: '30000.50',
        settlement: { ...settled.settlement, supplements: [supplement] },
      });
    },
  });
  renderAt('/liquidaciones');
  const table = within(await screen.findByRole('table'));
  expect(table.getByText('Orden: En reparación')).toBeVisible();
  expect(table.getByText('Saldada')).toBeVisible();
  expect(
    screen.getByRole('button', { name: /^Órdenes saldadas/ }),
  ).toHaveTextContent('Órdenes saldadas 1');
  fireEvent.click(
    rowActions('LIQ-0001').getByRole('link', {
      name: 'Agregar complementaria LIQ-0001',
    }),
  );
  expect(
    await screen.findByRole('dialog', { name: 'Liquidación complementaria' }),
  ).toBeVisible();
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Ingresar un total sin desglose',
    }),
  );
  fireEvent.change(await screen.findByLabelText('Concepto'), {
    target: { value: supplement.description },
  });
  fireEvent.change(screen.getByLabelText('Importe adicional (ARS)'), {
    target: { value: '30000,50' },
  });
  expect(screen.getByText('Nuevo total').nextElementSibling).toHaveTextContent(
    '$ 130.000,50',
  );
  expect(
    screen.getByText('Saldo a cobrar').nextElementSibling,
  ).toHaveTextContent('$ 30.000,50');
  const confirm = screen.getByRole('button', { name: 'Confirmar' });
  fireEvent.click(confirm);
  await screen.findByRole('alert');
  expect(screen.getByLabelText('Importe adicional (ARS)')).toHaveValue(
    '30.000,50',
  );
  fireEvent.click(confirm);
  expect(
    await screen.findByText('Liquidación complementaria registrada.'),
  ).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getAllByText('Pago parcial')).toHaveLength(2);
  expect(screen.getByText('En reparación')).toBeVisible();
  expect(screen.getByText('LIQ-0002 · Revisión adicional')).toBeVisible();
  expect(
    screen.getByText('Saldo pendiente').nextElementSibling,
  ).toHaveTextContent('$ 30.000,50');
  const attempts = calls(http, path);
  expect(attempts).toHaveLength(2);
  expect(attempts[0]).toEqual({
    description: supplement.description,
    total: '30000.50',
    expectedCount: 0,
    operationId: expect.any(String),
  });
  expect(attempts[1]).toEqual(attempts[0]);
  expect(calls(http, 'POST /api/work-orders/order/payments')).toHaveLength(0);
});

it('TS-71 ofrece cobro parcial desde el ingreso y no permite cobrar ni sumar cargos en canceladas', async () => {
  viewport(1440);
  const active = { ...overview, canSettle: true };
  const cancelled = {
    ...overview,
    id: 'cancel',
    number: 'OT-0043',
    vehiclePlate: null,
    status: 'CANCELLED',
    cancelled: true,
    canRegisterPayment: false,
    total: '10.00',
    balance: '10.00',
  };
  mockApi({
    'GET /api/auth/me': () => json(200, reception),
    'GET /api/billing?limit=10&tab=active': () =>
      json(200, {
        items: [active, cancelled],
        total: 2,
        summary: { today: '0.00', pending: '10.00', ready: 1, paid: 0 },
      }),
  });
  renderAt('/liquidaciones');
  const table = within(await screen.findByRole('table'));
  expect(table.getByRole('link', { name: 'Cobrar OT-0042' })).toHaveAttribute(
    'href',
    '/liquidaciones/order#registrar-cobro',
  );
  expect(table.getByText('AB 123 CD')).toHaveClass('vehicle-plate');
  expect(table.getByText('Sin patente')).toHaveAttribute('data-empty', 'true');
  expect(
    table.getByRole('link', { name: 'Cobrar OT-0042' }).querySelector('svg'),
  ).toBeVisible();
  const activeActions = rowActions('OT-0042');
  expect(activeActions.getAllByRole('link')).toHaveLength(2);
  expect(activeActions.getAllByRole('button')).toHaveLength(1);
  expect(activeActions.getByTestId('AttachMoneyRoundedIcon')).toBeVisible();
  expect(
    Array.from(
      screen.getByRole('group', { name: 'Acciones de OT-0042' }).children,
    ).map((action) => action.getAttribute('aria-label')),
  ).toEqual(['Cobrar OT-0042', 'Agregar liquidación OT-0042', 'Ver OT-0042']);
  for (const action of [
    activeActions.getByRole('link', { name: 'Cobrar OT-0042' }),
    activeActions.getByRole('link', { name: 'Ver OT-0042' }),
    activeActions.getByRole('button', { name: 'Agregar liquidación OT-0042' }),
  ]) {
    expect(action.querySelector('svg')).toBeVisible();
  }

  expect(table.queryByRole('link', { name: 'Cobrar OT-0043' })).toBeNull();
  expect(table.getByRole('link', { name: 'Ver OT-0043' })).toHaveAttribute(
    'href',
    '/liquidaciones/cancel#historial',
  );
  const cancelledActions = rowActions('OT-0043');
  expect(cancelledActions.getAllByRole('link')).toHaveLength(1);
  expect(cancelledActions.queryByRole('button')).toBeNull();
});

it('conserva los datos del vehículo cuando la API anterior todavía no separa la patente', async () => {
  viewport(1440);
  mockApi({
    'GET /api/auth/me': () => json(200, reception),
    'GET /api/billing?limit=10&tab=active': () =>
      json(200, {
        items: [
          { ...overview, vehicleName: undefined, vehiclePlate: undefined },
        ],
        total: 1,
      }),
  });
  renderAt('/liquidaciones');
  const table = within(await screen.findByRole('table'));
  expect(table.getByText('Fiat Cronos AB123CD')).toBeVisible();
  expect(table.queryByText('Sin patente')).toBeNull();
});

it('TS-71 liquida y cobra en una operación desde la tarjeta móvil con anticipos previos', async () => {
  const path = 'POST /api/work-orders/order/payments';
  const before = { ...emptyBilling, canSettle: true, totalPaid: '20.00' };
  const http = mockApi({
    'GET /api/auth/me': () => json(200, reception),
    'GET /api/billing?limit=10&tab=active': () =>
      json(200, {
        items: [{ ...overview, canSettle: true, totalPaid: '20.00' }],
        total: 1,
        summary: { today: '20.00', pending: '0.00', ready: 1, paid: 0 },
      }),
    'GET /api/work-orders/order': () => json(200, order),
    'GET /api/customers/customer': () => json(200, { name: 'Sofía Ríos' }),
    'GET /api/vehicles/vehicle': () =>
      json(200, { brand: 'Fiat', model: 'Cronos', plate: 'AB123CD' }),
    'GET /api/work-orders/order/billing': () => json(200, before),
    [path]: () =>
      json(201, {
        ...before,
        canSettle: false,
        totalPaid: '50.50',
        balance: '39.50',
        settlement: {
          number: 'LIQ-0001',
          manualDescription: 'Diagnóstico',
          total: '90.00',
          items: [],
          createdAt: '2026-12-11T14:00:00Z',
        },
      }),
  });
  renderAt('/liquidaciones');
  fireEvent.click(await screen.findByRole('link', { name: 'Cobrar OT-0042' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Cobro parcial' }));
  const amount = await screen.findByLabelText('Importe a cobrar (ARS)');
  fireEvent.change(amount, { target: { value: '80' } });
  fireEvent.click(screen.getByRole('radio', { name: /Sí, ingresar/ }));
  fireEvent.click(screen.getByRole('button', { name: '+ Agregar concepto' }));
  const modal = await screen.findByRole('dialog', { name: 'Agregar concepto' });
  const dialog = within(modal);
  expect(dialog.getByRole('button', { name: 'Cerrar' })).toBeVisible();
  expect(dialog.getAllByRole('button')).toEqual([
    dialog.getByRole('button', { name: 'Cerrar' }),
    dialog.getByRole('button', { name: 'Guardar y agregar otro' }),
    dialog.getByRole('button', { name: 'Guardar concepto' }),
  ]);
  expect(dialog.queryByRole('button', { name: 'Cancelar' })).toBeNull();
  expect(dialog.queryByLabelText('Medio de pago')).toBeNull();
  fireEvent.change(dialog.getByLabelText('Descripción'), {
    target: { value: 'Diagnóstico' },
  });
  fireEvent.change(dialog.getByLabelText('Cantidad'), {
    target: { value: '2' },
  });
  fireEvent.change(dialog.getByLabelText('Precio unitario (ARS)'), {
    target: { value: '40' },
  });
  fireEvent.click(
    dialog.getByRole('button', { name: 'Guardar y agregar otro' }),
  );
  expect(dialog.getByLabelText('Descripción')).toHaveValue('');
  expect(dialog.getByLabelText('Descripción')).toHaveFocus();
  expect(dialog.queryByRole('button', { name: /Listo|Cancelar/ })).toBeNull();
  expect(dialog.getByLabelText('Cantidad')).toHaveValue('1');
  expect(dialog.getByLabelText('Precio unitario (ARS)')).toHaveValue('');
  fireEvent.change(dialog.getByLabelText('Descripción'), {
    target: { value: 'Filtro' },
  });
  fireEvent.change(dialog.getByLabelText('Precio unitario (ARS)'), {
    target: { value: '20' },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Guardar concepto' }));
  expect(screen.queryByRole('dialog', { name: 'Agregar concepto' })).toBeNull();
  const methodField = screen.getByRole('combobox', { name: 'Medio de pago' });
  const discountField = screen.getByLabelText('Tipo de descuento');
  expect(
    screen.getByText('Filtro').compareDocumentPosition(methodField) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    methodField.compareDocumentPosition(discountField) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Tipo de descuento'), {
    target: { value: 'PERCENT' },
  });
  fireEvent.change(screen.getByLabelText('Descuento (%)'), {
    target: { value: '101' },
  });
  expect(screen.getByText('El porcentaje admite hasta 100.')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Descuento (%)'), {
    target: { value: '10' },
  });
  fireEvent.change(screen.getByRole('combobox', { name: 'Medio de pago' }), {
    target: { value: 'TRANSFER' },
  });
  const summary = summaryCard();
  expect(summary.getByText('Subtotal').nextElementSibling).toHaveTextContent(
    '$ 100,00',
  );
  expect(
    summary.getByText('Descuento (10 %)').nextElementSibling,
  ).toHaveTextContent('−$ 10,00');
  expect(summary.getByText('Total').nextElementSibling).toHaveTextContent(
    '$ 90,00',
  );
  expect(
    summary.getByText('Saldo a cobrar').nextElementSibling,
  ).toHaveTextContent('$ 70,00');
  expect(calls(http, path)).toHaveLength(0);
  press(/^Cobrar/);
  expect(screen.getByRole('alert')).toHaveTextContent('debe ser menor');
  expect(calls(http, path)).toHaveLength(0);
  fireEvent.change(amount, { target: { value: '30,50' } });
  expect(screen.getByText(/Saldo después del cobro/)).toHaveTextContent(
    '$ 39,50',
  );
  press(/^Cobrar \$\s30,50$/);
  press('Confirmar');
  expect(await screen.findByText(/Cobro registrado/)).toHaveTextContent(
    '$ 39,50',
  );
  expect(calls(http, path)).toEqual([
    {
      mode: 'partial',
      amount: '30.50',
      method: 'TRANSFER',
      operationId: expect.any(String),
      settlement: {
        discount: { type: 'PERCENT', value: '10' },
        items: [],
        concepts: [
          {
            type: 'PART',
            code: null,
            description: 'Diagnóstico',
            quantity: '2',
            unitPrice: '40',
          },
          {
            type: 'PART',
            code: null,
            description: 'Filtro',
            quantity: '1',
            unitPrice: '20',
          },
        ],
      },
    },
  ]);
  expect(screen.queryByRole('radio', { name: /Sí, ingresar/ })).toBeNull();
});

it('TS-71 ofrece un único acceso al detalle de cada liquidación saldada', async () => {
  viewport(1440);
  mockApi({
    'GET /api/auth/me': () => json(200, reception),
    'GET /api/billing?limit=10&tab=history': () =>
      json(200, {
        items: [
          {
            ...overview,
            hasPayments: true,
            canRegisterPayment: false,
            total: '100.00',
            totalPaid: '100.00',
            balance: '0.00',
          },
        ],
        total: 1,
      }),
  });
  renderAt('/liquidaciones?tab=history');
  const table = within(await screen.findByRole('table'));
  const detail = '/liquidaciones/order?tab=history';
  expect(table.getByRole('link', { name: 'Ver OT-0042' })).toHaveAttribute(
    'href',
    detail + '#historial',
  );
  const actions = rowActions('OT-0042');
  expect(actions.getAllByRole('link')).toHaveLength(2);
  expect(
    actions.getByRole('link', { name: 'Agregar complementaria OT-0042' }),
  ).toHaveAttribute('href', detail + '#complementaria');
});

it('TS-71 Nuevo cobro busca órdenes activas desde Historial y conserva el regreso', async () => {
  mockApi({
    'GET /api/auth/me': () => json(200, reception),
    'GET /api/billing?limit=10&tab=history': () =>
      json(200, { items: [], total: 0 }),
    'GET /api/billing?limit=10&tab=active': () =>
      json(200, { items: [], total: 0 }),
    'GET /api/billing?limit=10&tab=active&q=Fiat': () =>
      json(200, {
        items: [
          { ...overview, totalPaid: '20.00', hasPayments: true },
          {
            ...overview,
            id: 'order-2',
            number: 'OT-0043',
            customerName: 'María Ríos',
            vehicle: 'Fiat Toro AC123BD',
            vehicleName: 'Fiat Toro',
            vehiclePlate: 'AC123BD',
            settlementNumber: 'LIQ-0002',
            total: '100.00',
            totalPaid: '30.00',
            balance: '70.00',
            hasPayments: true,
          },
        ],
        total: 2,
      }),
  });
  renderAt('/liquidaciones?tab=history');
  fireEvent.click(await screen.findByRole('button', { name: 'Nuevo cobro' }));
  const modal = screen.getByRole('dialog', { name: 'Nuevo cobro' });
  const dialog = within(modal);
  fireEvent.change(dialog.getByRole('searchbox'), {
    target: { value: 'Fiat' },
  });
  const first = await dialog.findByRole('link', { name: /OT-0042/ });
  expect(first).toHaveAttribute(
    'href',
    '/liquidaciones/order?tab=history#registrar-cobro',
  );
  const advance = within(first);
  expect(advance.getByText('Sofía Ríos')).toBeVisible();
  expect(advance.getByText('OT-0042 · Fiat Cronos')).toBeVisible();
  expect(advance.getByText('AB 123 CD')).toHaveClass('vehicle-plate');
  expect(advance.getByText('Total por definir')).toBeVisible();
  expect(advance.getByText('Con anticipos')).toBeVisible();
  const second = dialog.getByRole('link', { name: /OT-0043/ });
  expect(second).toHaveAttribute(
    'href',
    '/liquidaciones/order-2?tab=history#registrar-cobro',
  );
  const partial = within(second);
  expect(partial.getByText('María Ríos')).toBeVisible();
  expect(partial.getByText('OT-0043 · Fiat Toro')).toBeVisible();
  expect(partial.getByText('AC 123 BD')).toHaveClass('vehicle-plate');
  expect(partial.getByText('Pago parcial')).toBeVisible();
  expect(partial.getByText('$ 70,00')).toBeVisible();
});

it('TS-71 liquida por importe sin cobrar y actualiza el listado tras descontar anticipos', async () => {
  const path = 'POST /api/work-orders/order/settlement/quick';
  const list = 'GET /api/billing?limit=10&tab=active';
  const http = mockApi({
    'GET /api/auth/me': () => json(200, reception),
    [list]: () =>
      json(200, {
        items: [{ ...overview, canSettle: true, totalPaid: '20.00' }],
        total: 1,
      }),
    [path]: () => json(201, { ...emptyBilling, balance: '59980.50' }),
  });
  renderAt('/liquidaciones');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Más acciones de OT-0042' }),
  );
  const sheet = within(screen.getByRole('dialog', { name: 'OT-0042' }));
  expect(
    sheet.getByRole('button', { name: /^Registrar cobro/ }),
  ).toHaveTextContent('Total por definir');
  fireEvent.click(sheet.getByRole('button', { name: /^Agregar liquidación/ }));
  const modal = screen.getByRole('dialog', { name: 'Agregar liquidación' });
  const dialog = within(modal);
  const confirm = dialog.getByRole('button', { name: 'Confirmar liquidación' });
  const actions = within(modal.querySelector('.billing-confirm-actions')!);
  expect(actions.getAllByRole('button')).toEqual([
    confirm,
    actions.getByRole('button', { name: 'Cancelar' }),
  ]);
  fireEvent.click(confirm);
  const amount = dialog.getByLabelText('Importe total (ARS)');
  expect(dialog.getByText(/mayor que cero/)).toBeVisible();
  expect(amount).toHaveAttribute('aria-invalid', 'true');
  fireEvent.focus(amount);
  fireEvent.change(amount, { target: { value: '60000' } });
  expect(amount).toHaveValue('60.000');
  fireEvent.change(amount, { target: { value: '$60.000,50' } });
  fireEvent.blur(amount);
  expect(amount).toHaveValue('60.000,50');
  expect(
    dialog.getByText('Saldo pendiente').nextElementSibling,
  ).toHaveTextContent('$ 59.980,50');
  fireEvent.click(confirm);
  expect(
    await screen.findByText(/Liquidación registrada para OT-0042/),
  ).toBeVisible();
  await screen.findByRole('list', { name: 'Liquidaciones y cobros' });
  expect(calls(http, path)).toEqual([{ total: '60000.50' }]);
  expect(calls(http, list)).toHaveLength(2);
  expect(calls(http, 'POST /api/work-orders/order/payments')).toHaveLength(0);
});

it('TS-71 exige desglosar el importe original solo cuando se agregan conceptos', async () => {
  const path = 'POST /api/work-orders/order/payments';
  const before = {
    ...emptyBilling,
    totalPaid: '30.00',
    balance: '65.00',
    total: '95.00',
    settlement: {
      id: 'quick',
      quick: true,
      number: 'LIQ-0001',
      manualDescription: 'Trabajo de la orden · importe global',
      total: '90.00',
      items: [],
      concepts: [],
      createdAt: order.createdAt,
      supplements: [
        {
          id: 'extra',
          description: 'Extra',
          number: 'LIQ-0002',
          amount: '5.00',
          createdAt: order.createdAt,
        },
      ],
    },
  };
  const http = mockApi({
    'GET /api/auth/me': () => json(200, reception),
    'GET /api/work-orders/order': () => json(200, order),
    'GET /api/customers/customer': () => json(200, { name: 'Sofía Ríos' }),
    'GET /api/vehicles/vehicle': () =>
      json(200, { brand: 'Fiat', model: 'Cronos', plate: 'AB123CD' }),
    'GET /api/work-orders/order/billing': () => json(200, before),
    [path]: () =>
      json(201, {
        ...before,
        totalPaid: '95.00',
        balance: '0.00',
        canRegisterPayment: false,
      }),
  });
  renderAt('/liquidaciones/order#registrar-cobro');
  await screen.findByText('Desglose opcional');
  expect(screen.getByText(/Podés cobrar sin detallar/)).toHaveTextContent(
    'el total con descuento tiene que ser de $ 90,00',
  );
  fireEvent.change(screen.getByRole('combobox', { name: 'Medio de pago' }), {
    target: { value: 'CASH' },
  });
  const confirm = screen.getByRole('button', { name: /^Cobrar/ });
  expect(confirm).toBeEnabled();
  async function add(price: string) {
    fireEvent.click(screen.getByRole('button', { name: '+ Agregar concepto' }));
    const dialog = within(
      await screen.findByRole('dialog', { name: 'Agregar concepto' }),
    );
    fireEvent.change(dialog.getByLabelText('Descripción'), {
      target: { value: 'Mano de obra' },
    });
    fireEvent.change(dialog.getByLabelText('Precio unitario (ARS)'), {
      target: { value: price },
    });
    fireEvent.click(dialog.getByRole('button', { name: 'Guardar concepto' }));
  }
  await add('89,99');
  expect(screen.getByText(/Falta detallar/)).toHaveTextContent('0,01');
  expect(confirm).toBeDisabled();
  fireEvent.submit(confirm.closest('form')!);
  expect(calls(http, path)).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'Quitar Mano de obra' }));
  expect(confirm).toBeEnabled();
  await add('100');
  expect(screen.getByText(/Importe excedido/)).toHaveTextContent('10,00');
  expect(confirm).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Tipo de descuento'), {
    target: { value: 'PERCENT' },
  });
  expect(confirm).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Descuento (%)'), {
    target: { value: '10' },
  });
  expect(screen.getByText(/El desglose coincide/)).toBeVisible();
  expect(confirm).toBeEnabled();
  fireEvent.click(confirm);
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
  await screen.findByText(/Cobro completado/);
  expect(calls(http, path)).toEqual([
    {
      mode: 'full',
      amount: '65.00',
      method: 'CASH',
      operationId: expect.any(String),
      breakdown: {
        concepts: [expect.objectContaining({ unitPrice: '100' })],
        discount: { type: 'PERCENT', value: '10' },
      },
    },
  ]);
});

it('filtra en el celular con la hoja de filtros y respeta el saldo de la URL', async () => {
  const list = 'GET /api/billing?limit=10&tab=active';
  const page = () =>
    json(200, {
      items: [overview],
      total: 1,
      summary: { pending: '0.00', today: '0.00', ready: 1, paid: 0 },
    });
  mockApi({
    'GET /api/auth/me': () => json(200, reception),
    [list + '&balance=today']: page,
    [list + '&method=CASH&balance=today']: page,
    [list + '&method=CASH&balance=today&sort=oldest']: page,
  });
  const router = renderAt('/liquidaciones?balance=today');
  expect(
    await screen.findByRole('button', { name: /^Cobrado hoy/ }),
  ).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('combobox', { name: 'Saldo' })).toBeNull();
  press('Filtros');
  const sheet = within(screen.getByRole('dialog', { name: 'Filtros' }));
  fireEvent.click(sheet.getByRole('button', { name: 'Efectivo' }));
  fireEvent.click(sheet.getByRole('button', { name: 'Más antiguas' }));
  fireEvent.click(await sheet.findByRole('button', { name: 'Ver 1 orden' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(router.state.location.search).toBe(
    '?balance=today&method=CASH&sort=oldest',
  );
  press('Filtros (2)');
  press('Limpiar');
  expect(router.state.location.search).toBe('?balance=today');
});

const paidBilling: WorkOrderBilling = {
  ...emptyBilling,
  canRegisterPayment: false,
  total: '100.00',
  totalPaid: '100.00',
  balance: '0.00',
  settlement: {
    id: 'settlement',
    number: 'LIQ-0042',
    manualDescription: 'Trabajo completo',
    total: '100.00',
    createdAt: order.createdAt,
    items: [],
  },
  payments: [
    {
      id: 'payment',
      type: 'PAYMENT',
      method: 'CASH',
      amount: '100.00',
      operationId: 'payment',
      receiptNumber: 'COB-000001',
      createdAt: order.createdAt,
    },
  ],
};
const orderEndpoints = {
  'GET /api/auth/me': () => json(200, reception),
  'GET /api/work-orders/order': () => json(200, order),
  'GET /api/customers/customer': () => json(200, { name: 'Sofía Ríos' }),
  'GET /api/vehicles/vehicle': () =>
    json(200, { brand: 'Fiat', model: 'Cronos', plate: 'AB123CD' }),
  'GET /api/work-orders/order/billing': () => json(200, paidBilling),
};

it('restablece desde el detalle solo con permiso y vuelve a consultar la cuenta', async () => {
  viewport(1440);
  mockApi(orderEndpoints);
  renderAt('/liquidaciones/order#historial');
  await screen.findByRole('button', { name: 'Agregar complementaria' });
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'LIQ-0042',
  );
  expect(screen.queryByRole('button', { name: 'Restablecer' })).toBeNull();
  cleanup();

  let billing = paidBilling;
  const reset = 'POST /api/work-orders/order/billing/reset';
  const http = mockApi({
    ...orderEndpoints,
    'GET /api/auth/me': () =>
      json(200, {
        ...owner,
        permissions: [...reception.permissions, 'payments.adjust'],
      }),
    'GET /api/work-orders/order/billing': () => json(200, billing),
    [reset]: () => {
      billing = { ...emptyBilling, canSettle: true };
      return json(204);
    },
  });
  renderAt('/liquidaciones/order#historial');
  fireEvent.click(await screen.findByRole('button', { name: 'Restablecer' }));
  const dialog = within(
    screen.getByRole('dialog', { name: 'Restablecer cobros' }),
  );
  expect(calls(http, reset)).toHaveLength(0);
  fireEvent.click(dialog.getByRole('button', { name: 'Restablecer' }));
  expect(
    await screen.findByText(
      'Se restablecieron la liquidación y los cobros de OT-0042.',
    ),
  ).toBeVisible();
  expect(
    await screen.findByText('Todavía no hay movimientos registrados.'),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: 'Registrar cobro' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Restablecer' })).toBeNull();
});

it.each([
  ['#comprobante', 'Comprobante de cobro', 1440],
  ['#complementaria', 'Liquidación complementaria', 1440],
  ['#complementaria', 'Liquidación complementaria', 375],
] as const)(
  'abre %s en un popup sobre el detalle (%s a %i px)',
  async (hash, name, width) => {
    viewport(width);
    mockApi({
      ...orderEndpoints,
      'GET /api/work-orders/order/payments/payment/receipt': () =>
        json(503, { message: 'El comprobante no está disponible.' }),
    });
    renderAt('/liquidaciones/order' + hash);
    const dialog = await screen.findByRole('dialog', { name });
    if (hash === '#complementaria') {
      const actions = within(dialog.querySelector('.billing-confirm-actions')!);
      expect(actions.getAllByRole('button')).toEqual([
        actions.getByRole('button', { name: 'Confirmar' }),
        actions.getByRole('button', { name: 'Cancelar' }),
      ]);
    }
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.getByRole('region', { name: 'Historial de cobros' }),
    ).toBeVisible();
  },
);

it('una orden cancelada muestra la cuenta sin ofrecer cargos ni cobros', async () => {
  mockApi({
    ...orderEndpoints,
    'GET /api/work-orders/order': () =>
      json(200, { ...order, status: 'CANCELLED' }),
    'GET /api/work-orders/order/billing': () =>
      json(200, { ...paidBilling, canRegisterPayment: true }),
  });
  renderAt('/liquidaciones/order#complementaria');
  expect(
    await screen.findByText(
      'La orden está cancelada. No admite nuevos cargos ni cobros.',
    ),
  ).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  for (const name of ['Registrar cobro', 'Agregar complementaria'])
    expect(screen.queryByRole('button', { name })).toBeNull();
  expect(screen.getByRole('button', { name: 'Comprobante' })).toBeVisible();
});
