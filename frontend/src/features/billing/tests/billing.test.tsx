import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { calls, json, mockApi, owner, renderAt } from '../../../test-utils';
import type { WorkOrderBilling } from '../../work-orders/api/work-orders';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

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
  customerId: 'customer',
  vehicleId: 'vehicle',
  items: [],
};
const overview = {
  id: order.id,
  number: order.number,
  customerName: 'Sofía Ríos',
  settlementNumber: null,
  total: null,
  totalPaid: '0.00',
  balance: null,
  canRegisterPayment: true,
};

it('abre el panel desde la barra lateral aun cuando no existen órdenes ni cobros', async () => {
  mockApi({
    'GET /api/auth/me': () => json(200, reception),
    'GET /api/billing': () => json(200, { items: [], hasMore: false }),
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
  expect(router.state.location.pathname).toBe('/liquidaciones');
});

it('registra el primer anticipo desde el panel móvil y actualiza los importes del listado', async () => {
  let billing = emptyBilling;
  const http = mockApi({
    'GET /api/auth/me': () => json(200, reception),
    'GET /api/billing': () =>
      json(200, {
        items: [{ ...overview, totalPaid: billing.totalPaid }],
        hasMore: false,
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
  const table = await screen.findByRole('table', {
    name: 'Liquidaciones y cobros',
  });
  fireEvent.click(
    within(table).getByRole('link', { name: 'Registrar anticipo en OT-0042' }),
  );
  expect(
    await screen.findByRole('heading', { name: 'Registrar anticipo' }),
  ).toBeVisible();
  expect(
    screen.getByText('Todavía no hay movimientos registrados.'),
  ).toBeVisible();
  fireEvent.change(screen.getByLabelText('Importe (ARS)'), {
    target: { value: '50,25' },
  });
  fireEvent.change(screen.getByLabelText('Medio de pago'), {
    target: { value: 'TRANSFER' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar anticipo' }));
  expect(await screen.findByText('Movimiento registrado.')).toBeVisible();
  expect(screen.getByText('Anticipo · $ 50,25')).toBeVisible();
  expect(calls(http, 'POST /api/work-orders/order/payments')).toEqual([
    { amount: '50.25', method: 'TRANSFER', operationId: expect.any(String) },
  ]);
  fireEvent.click(
    screen.getByRole('link', { name: '‹ Liquidaciones y cobros' }),
  );
  const updated = await screen.findByRole('table', {
    name: 'Liquidaciones y cobros',
  });
  expect(within(updated).getByText('$ 50,25')).toBeVisible();
});

it('abre una liquidación con cobros previos y registra un pago con saldo', async () => {
  const settled: WorkOrderBilling = {
    ...emptyBilling,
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
    'GET /api/billing': () =>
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
        hasMore: false,
      }),
    'GET /api/work-orders/order': () => json(200, order),
    'GET /api/customers/customer': () => json(200, { name: 'Sofía Ríos' }),
    'GET /api/vehicles/vehicle': () =>
      json(200, { brand: 'Fiat', model: 'Cronos', plate: 'AB123CD' }),
    'GET /api/work-orders/order/billing': () => json(200, settled),
    'POST /api/work-orders/order/payments': () =>
      json(201, {
        ...settled,
        balance: '0.00',
        totalPaid: '100.00',
        canRegisterPayment: false,
      }),
  });
  renderAt('/liquidaciones');
  const table = await screen.findByRole('table', {
    name: 'Liquidaciones y cobros',
  });
  fireEvent.click(
    within(table).getByRole('link', { name: 'Registrar cobro en OT-0042' }),
  );
  expect(
    await screen.findByRole('heading', { name: 'Registrar cobro' }),
  ).toBeVisible();
  expect(screen.getByText('Anticipo · $ 50,00')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Importe (ARS)'), {
    target: { value: '50' },
  });
  fireEvent.change(screen.getByLabelText('Medio de pago'), {
    target: { value: 'CASH' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cobro' }));
  expect(await screen.findByText('Movimiento registrado.')).toBeVisible();
  expect(
    screen.queryByRole('heading', { name: 'Registrar cobro' }),
  ).not.toBeInTheDocument();
  expect(calls(http, 'POST /api/work-orders/order/payments')).toEqual([
    { amount: '50.00', method: 'CASH', operationId: expect.any(String) },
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
  expect(calls(http, 'GET /api/billing')).toHaveLength(0);
});
