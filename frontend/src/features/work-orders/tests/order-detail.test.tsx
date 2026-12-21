import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { calls, json, mockApi, owner, renderAt } from '../../../test-utils';
import type { WorkOrderBilling, WorkOrderDetail } from '../api/work-orders';

afterEach(cleanup);

const order: WorkOrderDetail = {
  id: 'order',
  number: 'OT-0138',
  status: 'READY_FOR_DELIVERY',
  statusVersion: 5,
  customerId: 'client',
  vehicleId: 'car',
  createdById: owner.user.id,
  receivedAt: '2026-12-12T12:30:00Z',
  createdAt: '2026-12-12T12:30:00Z',
  mileage: 154200,
  reportedIssue: 'Ruido al frenar.',
  diagnosis: null,
  diagnosisAt: null,
  diagnosisBy: null,
  technicalNotes: null,
  mechanic: null,
  statusChangedAt: '2026-12-20T18:00:00Z',
  finishedAt: '2026-12-20T18:00:00Z',
  deliveredAt: null,
  cancelledAt: null,
  estimatedDeliveryAt: null,
  fuelLevel: null,
  damages: null,
  belongings: null,
  receptionUpdatedAt: null,
  photos: [],
  items: [
    {
      id: 'pads',
      type: 'PART',
      description: 'Pastillas de freno delanteras',
      code: 'PAS-RNG',
      quantity: '1',
      voidedAt: null,
      voidReason: null,
      loadedBy: null,
    },
    {
      id: 'discs',
      type: 'SERVICE',
      description: 'Rectificado de discos',
      code: null,
      quantity: '1',
      voidedAt: null,
      voidReason: null,
      loadedBy: null,
    },
    {
      id: 'voided',
      type: 'SERVICE',
      description: 'Trabajo anulado',
      code: null,
      quantity: '1',
      voidedAt: '2026-12-13T12:00:00Z',
      voidReason: 'Error de carga',
      loadedBy: null,
    },
  ],
  allowedTransitions: ['DELIVERED', 'CANCELLED'],
};

const billing: WorkOrderBilling = {
  workOrderId: 'order',
  currency: 'ARS',
  total: '218000.00',
  canSettle: false,
  canRegisterPayment: true,
  totalPaid: '150000.00',
  balance: '68000.00',
  credit: '0.00',
  settlement: {
    id: 'settlement',
    number: 'LIQ-0091',
    total: '218000.00',
    createdAt: '2026-12-20T18:10:00Z',
    items: [
      {
        workOrderItemId: 'pads',
        type: 'PART',
        description: 'Pastillas de freno delanteras',
        code: 'PAS-RNG',
        quantity: '1',
        unitPrice: '98000.00',
        amount: '98000.00',
      },
      {
        workOrderItemId: 'discs',
        type: 'SERVICE',
        description: 'Rectificado de discos',
        code: null,
        quantity: '1',
        unitPrice: '120000.00',
        amount: '120000.00',
      },
    ],
  },
  payments: [
    {
      id: 'advance',
      operationId: 'advance-operation',
      type: 'ADVANCE',
      method: 'TRANSFER',
      amount: '150000.00',
      createdAt: '2026-12-12T13:00:00Z',
    },
  ],
  adjustments: [],
};

const reception = {
  ...owner,
  role: 'RECEPTION',
  permissions: ['customers.read', 'workOrders.open', 'workOrders.read'],
};
const cashier = {
  ...reception,
  permissions: [...reception.permissions, 'pricing.manage'],
};

function api(session: typeof reception) {
  return mockApi({
    'GET /api/auth/me': () => json(200, session),
    'GET /api/customers/client': () =>
      json(200, {
        id: 'client',
        name: 'Transportes Sur SRL',
        phone: '3515550199',
        type: 'COMPANY',
        active: true,
      }),
    'GET /api/vehicles/car': () =>
      json(200, {
        id: 'car',
        customerId: 'client',
        plate: 'OPK913',
        brand: 'Ford',
        model: 'Ranger',
        year: 2016,
        mileage: 154200,
        active: true,
      }),
    'GET /api/work-orders/order': () => json(200, order),
    'GET /api/work-orders/order/billing': () => json(200, billing),
  });
}

it('muestra patente, avance, trabajos y cobro de la orden', async () => {
  api(cashier);
  renderAt('/ordenes/order');

  const title = await screen.findByRole('heading', {
    name: 'OT-0138 · Ford Ranger',
  });
  const header = title.closest('header')!;
  expect(within(header).getByText('Listo para entregar')).toBeVisible();
  expect(within(header).getByText('OPK 913')).toHaveClass('vehicle-plate');
  expect(within(header).getByText('Paso 6 de 7')).toBeInTheDocument();
  expect(
    within(header).getByText('2016 · Transportes Sur SRL'),
  ).toBeInTheDocument();

  const jobs = screen.getByRole('region', { name: 'Trabajos' });
  expect(within(jobs).getByText('Pastillas de freno delanteras')).toBeVisible();
  expect(within(jobs).queryByText('Trabajo anulado')).toBeNull();
  expect(await within(jobs).findByText('$ 98.000,00')).toBeInTheDocument();
  expect(within(jobs).getByText('$ 120.000,00')).toBeInTheDocument();

  const charge = screen.getByRole('region', { name: 'Cobro' });
  expect(within(charge).getByText('$ 218.000,00')).toBeInTheDocument();
  expect(within(charge).getByText('− $ 150.000,00')).toBeInTheDocument();
  expect(within(charge).getByText('$ 68.000,00')).toBeInTheDocument();

  expect(
    screen.getByRole('button', { name: 'Ver PDF de la orden' }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Cobrar saldo' }));
  expect(
    await screen.findByRole('heading', {
      level: 1,
      name: /^Liquidación y cobros · OT-/,
    }),
  ).toBeInTheDocument();
});

it('no pide ni muestra importes sin permiso de liquidación', async () => {
  const fetchMock = api(reception);
  renderAt('/ordenes/order');

  const jobs = await screen.findByRole('region', { name: 'Trabajos' });
  expect(within(jobs).getByText('Rectificado de discos')).toBeVisible();
  expect(within(jobs).queryByText(/\$/)).toBeNull();
  expect(screen.queryByRole('region', { name: 'Cobro' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Cobrar saldo' })).toBeNull();
  expect(calls(fetchMock, 'GET /api/work-orders/order/billing')).toEqual([]);
});
