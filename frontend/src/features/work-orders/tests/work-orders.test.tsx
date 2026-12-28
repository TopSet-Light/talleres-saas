import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { calls, json, mockApi, owner, renderAt } from '../../../test-utils';
import type {
  WorkOrder,
  WorkOrderBilling,
  WorkOrderDetail,
  WorkOrderPayment,
  WorkOrderPaymentAdjustmentInput,
  WorkOrderPaymentInput,
} from '../api/work-orders';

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
  'GET /api/vehicles?q=AB123CD&byModel=true': () => json(200, [vehicle]),
  'GET /api/customers/client': () => json(200, customer),
  'GET /api/customers/client/vehicles': () => json(200, [vehicle]),
  'GET /api/vehicles/car': () => json(200, vehicle),
  'GET /api/work-orders/order': () => json(200, available),
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// En PC los filtros de órdenes quedan a la vista; en el celular van en un popup.
function desktopViewport() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(min-width: 900px)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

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
  cancelledAt: null,
  estimatedDeliveryAt: null,
  fuelLevel: null,
  damages: null,
  belongings: null,
  receptionUpdatedAt: null,
  photos: [],
  items: [],
  allowedTransitions: ['IN_DIAGNOSIS', 'CANCELLED'],
};
const boardRoute =
  'GET /api/work-orders?view=board&status=RECEIVED%2CIN_DIAGNOSIS%2CAWAITING_APPROVAL%2CIN_REPAIR%2CIN_TESTING%2CREADY_FOR_DELIVERY&limit=30&page=1';
const listRoute = boardRoute
  .replace('view=board', 'view=list')
  .replace('limit=30', 'limit=10');
const historyRoute =
  'GET /api/work-orders?view=history&status=DELIVERED%2CCANCELLED&period=30&limit=10&page=1';

const emptyBilling: WorkOrderBilling = {
  workOrderId: available.id,
  currency: 'ARS',
  canSettle: false,
  canRegisterPayment: true,
  totalPaid: '0.00',
  balance: null,
  credit: '0.00',
  settlement: null,
  payments: [],
};
const billingSession = {
  ...session,
  permissions: [...session.permissions, 'pricing.manage', 'payments.register'],
};

async function openBilling() {
  // En CI la página de la orden puede tardar más de 1 s en cargar.
  const sections = await screen.findByRole(
    'navigation',
    { name: 'Secciones de la orden' },
    { timeout: 5000 },
  );
  fireEvent.click(
    within(sections).getByRole('button', { name: 'Liquidación y cobros' }),
  );
}

const originalPayment: WorkOrderPayment = {
  id: 'payment',
  operationId: 'payment-operation',
  amount: '100.00',
  netAmount: '100.00',
  type: 'PAYMENT',
  method: 'TRANSFER',
  createdAt: available.createdAt,
};
const settledBilling: WorkOrderBilling = {
  ...emptyBilling,
  totalPaid: originalPayment.amount,
  balance: '0.00',
  canRegisterPayment: false,
  settlement: {
    id: 'settlement',
    number: 'LIQ-0042',
    total: originalPayment.amount,
    createdAt: available.createdAt,
    items: [],
  },
  payments: [originalPayment],
  adjustments: [],
};
const adjustmentSession = {
  ...billingSession,
  role: 'OWNER',
  permissions: [...billingSession.permissions, 'payments.adjust'],
};

const press = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole('button', { name }));

it('TS-71 abre el comprobante de escritorio en un popup con la selección de checklist', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(min-width: 900px)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  let urls = 0;
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, {
      createObjectURL: () => 'blob:receipt-' + ++urls,
      revokeObjectURL: vi.fn(),
    }),
  );
  const path = 'GET /api/work-orders/order/payments/payment/receipt';
  const pdf = () =>
    new Response('%PDF-1.7', {
      headers: { 'Content-Type': 'application/pdf' },
    });
  const mock = mockApi({
    [path]: pdf,
    [path + '?checklist=true']: pdf,
    ...endpoints,
    'GET /api/auth/me': () => json(200, billingSession),
    'GET /api/work-orders/order': () => json(200, detail),
    'GET /api/work-orders/order/billing': () =>
      json(200, {
        ...settledBilling,
        payments: [{ ...originalPayment, hasChecklist: true }],
      }),
  });
  renderAt('/ordenes/order');
  await openBilling();
  fireEvent.click(await screen.findByRole('button', { name: 'Comprobante' }));
  const dialog = within(
    screen.getByRole('dialog', { name: 'Comprobante de cobro' }),
  );
  const view = { name: 'Ver comprobante-payment.pdf' };
  const link = await dialog.findByRole('link', view);
  expect(link).toHaveAttribute('target', '_blank');
  expect(link).toHaveAttribute('href', expect.stringMatching(/^blob:receipt/));
  expect(calls(mock, path + '?checklist=true')).toHaveLength(1);
  const toggle = () =>
    dialog.getByRole('switch', { name: /Incluir el checklist/ });
  fireEvent.click(toggle());
  await dialog.findByRole('link', view);
  expect(calls(mock, path)).toHaveLength(1);
  expect(screen.queryByTitle('Vista previa del comprobante')).toBeNull();
  fireEvent.click(toggle());
  expect(toggle()).toBeChecked();
});

it('lets reception retry and download the original receipt without offering adjustments', async () => {
  const createObjectURL = vi.fn(() => 'blob:payment-receipt');
  const revokeObjectURL = vi.fn();
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL }),
  );
  let attempts = 0;
  mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, billingSession),
    'GET /api/work-orders/order': () => json(200, detail),
    'GET /api/work-orders/order/billing': () => json(200, settledBilling),
    'GET /api/work-orders/order/payments/payment/receipt': () =>
      ++attempts === 1
        ? json(503, { message: 'El comprobante no está disponible.' })
        : new Response('%PDF-1.7', {
            headers: { 'Content-Type': 'application/pdf' },
          }),
  });
  renderAt('/ordenes/order');
  await openBilling();
  fireEvent.click(await screen.findByRole('button', { name: 'Comprobante' }));
  expect(screen.getByText('Preparando comprobante…')).toBeVisible();
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'El comprobante no está disponible.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(
    await screen.findByRole('link', {
      name: 'Descargar comprobante-payment.pdf',
    }),
  ).toHaveAttribute('download', 'comprobante-payment.pdf');
  press('Ver comprobante-payment.pdf');
  expect(screen.getByTitle('Vista previa del comprobante')).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Devolver' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Corregir' }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:payment-receipt');
});

it('reviews and retries a refund using the same operation ID, then displays the linked history and new balance', async () => {
  const path = 'POST /api/work-orders/order/payments/payment/adjustments';
  let attempts = 0;
  const mock = mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, adjustmentSession),
    'GET /api/work-orders/order': () => json(200, detail),
    'GET /api/work-orders/order/billing': () => json(200, settledBilling),
    [path]: (body) => {
      if (++attempts === 1)
        return json(409, { message: 'La devolución no se confirmó.' });
      return json(201, {
        ...settledBilling,
        canRegisterPayment: true,
        totalPaid: '87.75',
        balance: '12.25',
        payments: [{ ...originalPayment, netAmount: '87.75' }],
        adjustments: [
          {
            ...(body as WorkOrderPaymentAdjustmentInput),
            id: 'refund',
            amount: '-12.25',
            paymentId: originalPayment.id,
            createdAt: available.createdAt,
            createdById: owner.user.id,
          },
        ],
      });
    },
  });
  renderAt('/ordenes/order');
  await openBilling();
  fireEvent.click(await screen.findByRole('button', { name: 'Devolver' }));
  const refundDialog = screen.getByRole('dialog', { name: 'Devolver cobro' });
  expect(refundDialog).toBeVisible();
  const refundActions = within(
    refundDialog.querySelector('.billing-confirm-actions')!,
  );
  expect(refundActions.getAllByRole('button')).toEqual([
    refundActions.getByRole('button', { name: 'Revisar' }),
    refundActions.getByRole('button', { name: 'Cancelar' }),
  ]);
  expect(
    screen.getByText('Cobro original').nextElementSibling,
  ).toHaveTextContent('$ 100,00');
  fireEvent.change(screen.getByLabelText('Importe a devolver (ARS)'), {
    target: { value: '12,25' },
  });
  fireEvent.change(screen.getByLabelText('Motivo del ajuste'), {
    target: { value: 'Pago duplicado' },
  });
  press('Revisar');
  expect(calls(mock, path)).toHaveLength(0);
  const reviewDialog = screen.getByRole('dialog', {
    name: 'Revisar devolución',
  });
  expect(reviewDialog).toBeVisible();
  const reviewActions = within(
    reviewDialog.querySelector('.billing-confirm-actions')!,
  );
  expect(reviewActions.getAllByRole('button')).toEqual([
    reviewActions.getByRole('button', { name: 'Confirmar' }),
    reviewActions.getByRole('button', { name: 'Editar ajuste' }),
  ]);
  expect(screen.getByText('-$ 12,25')).toBeVisible();
  expect(screen.getByText('Pago duplicado')).toBeVisible();
  press('Confirmar');
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'La devolución no se confirmó.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Editar ajuste' }));
  expect(screen.getByLabelText('Importe a devolver (ARS)')).toHaveValue(
    '12,25',
  );
  expect(screen.getByLabelText('Motivo del ajuste')).toHaveValue(
    'Pago duplicado',
  );
  press('Revisar');
  press('Confirmar');
  expect(await screen.findByText('Devolución registrada.')).toBeVisible();
  expect(calls(mock, path)).toHaveLength(2);
  expect(calls(mock, path)[0]).toEqual(calls(mock, path)[1]);
  expect(calls(mock, path)[0]).toMatchObject({
    type: 'REFUND',
    amount: '12.25',
    reason: 'Pago duplicado',
  });
  const adjustments = screen.getByRole('list', {
    name: 'Ajustes de este cobro',
  });
  expect(within(adjustments).getByText('Devolución · -$ 12,25')).toBeVisible();
  expect(within(adjustments).getByText(/Pago duplicado/)).toBeVisible();
  expect(screen.getByText('Saldo pendiente').parentElement).toHaveTextContent(
    '$ 12,25',
  );
});

it('offers only available correction directions and submits a reduction as a negative decimal', async () => {
  const path = 'POST /api/work-orders/order/payments/payment/adjustments';
  const mock = mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, adjustmentSession),
    'GET /api/work-orders/order': () =>
      json(200, { ...detail, status: 'CANCELLED' }),
    'GET /api/work-orders/order/billing': () =>
      json(200, {
        ...settledBilling,
        payments: [
          originalPayment,
          { ...originalPayment, id: 'refunded', netAmount: '0.00' },
        ],
      }),
    [path]: () => json(201, settledBilling),
  });
  renderAt('/ordenes/order');
  await openBilling();
  // El segundo cobro ya se devolvió completo: no admite reducciones.
  fireEvent.click(await screen.findByRole('button', { name: 'Corregir' }));
  const correctionDialog = screen.getByRole('dialog', {
    name: 'Corregir cobro',
  });
  const correctionActions = within(
    correctionDialog.querySelector('.billing-confirm-actions')!,
  );
  expect(correctionActions.getAllByRole('button')).toEqual([
    correctionActions.getByRole('button', { name: 'Revisar' }),
    correctionActions.getByRole('button', { name: 'Cancelar' }),
  ]);
  expect(screen.getAllByRole('button', { name: 'Devolver' })).toHaveLength(1);
  const directions = within(
    screen.getByRole('group', { name: 'Sentido de la corrección' }),
  );
  expect(directions.queryByRole('button', { name: 'Aumentar' })).toBeNull();
  expect(directions.getByRole('button', { name: 'Reducir' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  fireEvent.change(screen.getByLabelText('Importe del ajuste (ARS)'), {
    target: { value: '0,01' },
  });
  fireEvent.change(screen.getByLabelText('Motivo del ajuste'), {
    target: { value: 'Diferencia de caja' },
  });
  press('Revisar');
  expect(screen.getByText('-$ 0,01')).toBeVisible();
  press('Confirmar');
  expect(await screen.findByText('Corrección registrada.')).toBeVisible();
  expect(calls(mock, path)[0]).toMatchObject({
    type: 'CORRECTION',
    amount: '-0.01',
  });
});

it('allows a positive correction on a fully refunded payment when the order has an outstanding balance', async () => {
  const path = 'POST /api/work-orders/order/payments/payment/adjustments';
  const mock = mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, adjustmentSession),
    'GET /api/work-orders/order': () => json(200, detail),
    'GET /api/work-orders/order/billing': () =>
      json(200, {
        ...settledBilling,
        totalPaid: '0.00',
        balance: '100.00',
        canRegisterPayment: true,
        payments: [{ ...originalPayment, netAmount: '0.00' }],
      }),
    [path]: () => json(201, settledBilling),
  });
  renderAt('/ordenes/order');
  await openBilling();
  fireEvent.click(await screen.findByRole('button', { name: 'Corregir' }));
  expect(screen.queryByRole('button', { name: 'Devolver' })).toBeNull();
  const directions = within(
    screen.getByRole('group', { name: 'Sentido de la corrección' }),
  );
  expect(directions.queryByRole('button', { name: 'Reducir' })).toBeNull();
  expect(directions.getByRole('button', { name: 'Aumentar' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  fireEvent.change(screen.getByLabelText('Importe del ajuste (ARS)'), {
    target: { value: '100' },
  });
  fireEvent.change(screen.getByLabelText('Motivo del ajuste'), {
    target: { value: 'Regularización de caja' },
  });
  press('Revisar');
  expect(screen.getByText('+$ 100,00')).toBeVisible();
  press('Confirmar');
  expect(await screen.findByText('Corrección registrada.')).toBeVisible();
  expect(calls(mock, path)[0]).toMatchObject({
    type: 'CORRECTION',
    amount: '100.00',
  });
});

it('records an advance, reuses its operation ID on retry and preserves the operating status', async () => {
  let listAttempts = 0;
  let saves = 0;
  let finish!: () => void;
  const waiting = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const mock = mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, billingSession),
    'GET /api/work-orders/order': () => json(200, detail),
    'GET /api/work-orders/order/billing': () =>
      ++listAttempts === 1
        ? json(503, { message: 'Servicio temporalmente no disponible.' })
        : json(200, emptyBilling),
    'POST /api/work-orders/order/payments': async (input) => {
      if (++saves === 1)
        return json(503, { message: 'No se confirmó el anticipo.' });
      await waiting;
      return json(201, {
        ...emptyBilling,
        totalPaid: '100000.00',
        payments: [
          {
            ...(input as WorkOrderPaymentInput),
            id: 'advance',
            type: 'ADVANCE',
            createdAt: '2026-12-10T15:10:00Z',
          },
        ],
      });
    },
  });
  renderAt('/ordenes/order');
  await openBilling();
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Servicio temporalmente no disponible.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(
    await screen.findByText('Todavía no hay movimientos registrados.'),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Generar liquidación' }),
  ).not.toBeInTheDocument();
  press('Registrar cobro');
  // Sin poder liquidar, solo se admite un anticipo.
  expect(screen.getByRole('button', { name: 'Cobro total' })).toBeDisabled();
  const amount = screen.getByRole('textbox', {
    name: 'Importe a cobrar (ARS)',
  });
  const method = screen.getByRole('combobox', { name: 'Medio de pago' });
  fireEvent.change(amount, { target: { value: '100000,00' } });
  fireEvent.change(method, { target: { value: 'TRANSFER' } });
  press('Resumen');
  const unsaved = within(
    screen.getByRole('dialog', { name: 'Cambios sin guardar' }),
  );
  fireEvent.click(unsaved.getByRole('button', { name: 'Seguir editando' }));
  expect(amount).toHaveValue('100.000,00');
  press(/^Registrar anticipo/);
  press('Confirmar');
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'No se confirmó el anticipo.',
  );
  expect(amount).toHaveValue('100.000,00');
  expect(method).toHaveValue('TRANSFER');
  press(/^Registrar anticipo/);
  press('Confirmar');
  const saving = screen.getByRole('button', { name: 'Guardando…' });
  expect(saving).toBeDisabled();
  fireEvent.submit(saving.closest('form')!);
  expect(calls(mock, 'POST /api/work-orders/order/payments')).toHaveLength(2);
  expect(calls(mock, 'POST /api/work-orders/order/payments')[1]).toEqual(
    calls(mock, 'POST /api/work-orders/order/payments')[0],
  );
  expect(calls(mock, 'POST /api/work-orders/order/payments')[0]).toMatchObject({
    amount: '100000.00',
    method: 'TRANSFER',
  });
  finish();
  await screen.findByText('Movimiento registrado.');
  const history = within(
    screen.getByRole('region', { name: 'Historial de cobros' }),
  );
  expect(history.getByText('Anticipo · $ 100.000,00')).toBeInTheDocument();
  expect(history.getByText(/Transferencia/)).toHaveTextContent('Transferencia');
  expect(history.getByText(/10\/12\/26.*12:10/)).toHaveAttribute(
    'datetime',
    '2026-12-10T15:10:00Z',
  );
  // El cobro no cambia el estado operativo, que se ve en el encabezado.
  expect(screen.getAllByText('Ingresado')[0]).toBeVisible();
  press('Registrar cobro');
  expect(screen.getByLabelText('Importe a cobrar (ARS)')).toHaveValue('');
});

it('generates a settlement using active order items and renders the server balance after a partial payment', async () => {
  const labor = {
    id: 'labor',
    type: 'SERVICE',
    description: 'Cambio de pastillas',
    code: null,
    quantity: '1',
    voidedAt: null,
    voidReason: null,
    loadedBy: null,
  } as const;
  const part = {
    ...labor,
    id: 'part',
    type: 'PART',
    description: 'Pastillas',
    quantity: '2',
  } as const;
  const voided = {
    ...part,
    id: 'voided',
    description: 'Ítem anulado',
    voidedAt: '2026-12-10T15:10:00Z',
  };
  const before = { ...emptyBilling, canSettle: true, totalPaid: '100000.00' };
  const settled: WorkOrderBilling = {
    ...before,
    canSettle: false,
    balance: '150000.00',
    settlement: {
      id: 'settlement',
      number: 'LIQ-0001',
      total: '250000.00',
      createdAt: '2026-12-10T15:10:00Z',
      items: [
        {
          ...labor,
          workOrderItemId: labor.id,
          unitPrice: '150000.00',
          amount: '150000.00',
        },
        {
          ...part,
          workOrderItemId: part.id,
          unitPrice: '50000.00',
          amount: '100000.00',
        },
      ],
    },
  };
  let attempts = 0;
  const mock = mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, billingSession),
    'GET /api/work-orders/order': () =>
      json(200, {
        ...detail,
        status: 'READY_FOR_DELIVERY',
        items: [labor, part, voided],
      }),
    'GET /api/work-orders/order/billing': () => json(200, before),
    'POST /api/work-orders/order/settlement': () =>
      ++attempts === 1
        ? json(409, { message: 'No se pudo confirmar la liquidación.' })
        : json(201, settled),
    'POST /api/work-orders/order/payments': (input) =>
      json(201, {
        ...settled,
        totalPaid: '150000.01',
        balance: '99999.99',
        payments: [
          {
            ...(input as WorkOrderPaymentInput),
            id: 'partial',
            type: 'PAYMENT',
            createdAt: '2026-12-10T16:15:00Z',
          },
        ],
      }),
  });
  renderAt('/ordenes/order');
  await openBilling();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Registrar cobro' }),
  );
  const priceOf = (name: string) =>
    within(screen.getByRole('group', { name })).getByRole('textbox', {
      name: 'Precio unitario',
    });
  const price = priceOf('Cambio de pastillas');
  expect(screen.queryByRole('group', { name: 'Ítem anulado' })).toBeNull();
  fireEvent.change(price, { target: { value: '150000' } });
  fireEvent.change(priceOf('Pastillas'), { target: { value: '50000' } });
  fireEvent.click(
    screen.getByRole('button', { name: 'Solo liquidar, sin cobrar' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'No se pudo confirmar la liquidación.',
  );
  expect(price).toHaveValue('150.000,00');
  fireEvent.click(
    screen.getByRole('button', { name: 'Solo liquidar, sin cobrar' }),
  );
  expect(
    await screen.findByRole('heading', { name: 'Liquidación LIQ-0001' }),
  ).toBeVisible();
  expect(calls(mock, 'POST /api/work-orders/order/settlement')[1]).toEqual({
    items: [
      { workOrderItemId: 'labor', unitPrice: '150000.00' },
      { workOrderItemId: 'part', unitPrice: '50000.00' },
    ],
  });
  expect(screen.getByText('Liquidación generada.')).toBeVisible();
  const summary = within(
    screen.getByRole('region', { name: 'Estado de la cuenta' }),
  );
  expect(
    summary.getByText('Total liquidado').nextElementSibling,
  ).toHaveTextContent('$ 250.000,00');
  expect(
    summary.getByText('Saldo pendiente').nextElementSibling,
  ).toHaveTextContent('$ 150.000,00');
  press('Registrar cobro');
  press('Cobro parcial');
  fireEvent.change(
    screen.getByRole('textbox', { name: 'Importe a cobrar (ARS)' }),
    { target: { value: '50000,01' } },
  );
  fireEvent.change(screen.getByRole('combobox', { name: 'Medio de pago' }), {
    target: { value: 'CASH' },
  });
  press(/^Cobrar/);
  press('Confirmar');
  expect(await screen.findByText('Cobro · $ 50.000,01')).toBeVisible();
  expect(
    screen.getByText('Saldo pendiente').nextElementSibling,
  ).toHaveTextContent('$ 99.999,99');
  expect(screen.getAllByText('Listo para entregar')[0]).toBeVisible();
});

it('does not expose billing or request financial data without the pricing permission', async () => {
  const mock = mockApi({
    ...endpoints,
    'GET /api/auth/me': () =>
      json(200, {
        ...session,
        role: 'MECHANIC',
        permissions: ['workOrders.read'],
      }),
    'GET /api/work-orders/order': () => json(200, detail),
  });
  renderAt('/ordenes/order');
  const sections = await screen.findByRole('navigation', {
    name: 'Secciones de la orden',
  });
  expect(
    within(sections).queryByRole('button', { name: 'Liquidación y cobros' }),
  ).not.toBeInTheDocument();
  expect(calls(mock, 'GET /api/work-orders/order/billing')).toHaveLength(0);
});

it('crea la orden en un modal, conserva el borrador ante un error y refresca la vista actual', async () => {
  let hasOrder = false;
  let attempts = 0;
  let complete!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    complete = resolve;
  });
  const mock = mockApi({
    ...endpoints,
    [listRoute]: () =>
      json(200, {
        items: hasOrder ? [{ ...detail, customer, vehicle }] : [],
        truncated: false,
      }),
    [boardRoute]: () =>
      json(200, {
        items: hasOrder ? [{ ...detail, customer, vehicle }] : [],
        truncated: false,
      }),
    'POST /api/work-orders': async () => {
      if (++attempts === 1) return json(400, { message: 'Revisá el ingreso.' });
      const response = await pending;
      hasOrder = response.ok;
      return response;
    },
  });
  const router = renderAt('/ordenes');
  fireEvent.click(await screen.findByRole('button', { name: 'Lista' }));
  fireEvent.click(screen.getByRole('button', { name: '+ NUEVO INGRESO' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Nuevo ingreso' }));
  expect(router.state.location.pathname).toBe('/ordenes');
  expect(dialog.getByRole('button', { name: 'Cerrar' })).toBeEnabled();
  expect(dialog.queryByRole('button', { name: 'Cancelar' })).toBeNull();
  fireEvent.change(dialog.getByRole('combobox', { name: 'Cliente' }), {
    target: { value: 'Sofía' },
  });
  fireEvent.click(
    await dialog.findByRole('option', { name: 'Sofía Ríos · 351 555 1234' }),
  );
  fireEvent.change(dialog.getByRole('combobox', { name: 'Vehículo' }), {
    target: { value: 'AB123CD' },
  });
  fireEvent.click(
    await dialog.findByRole('option', { name: /Fiat Cronos · AB 123 CD/ }),
  );
  fillReception();
  const fuel = dialog.getByLabelText('Combustible');
  expect(fuel).toHaveValue('');
  fireEvent.change(fuel, { target: { value: 'THREE_QUARTERS' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Confirmar ingreso' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent(
    'Revisá el ingreso.',
  );
  expect(fuel).toHaveValue('THREE_QUARTERS');
  expect(dialog.getByLabelText('Motivo del ingreso')).toHaveValue(
    available.reportedIssue,
  );
  fireEvent.click(dialog.getByRole('button', { name: 'Confirmar ingreso' }));
  expect(dialog.getByRole('button', { name: 'Cerrar' })).toBeDisabled();
  fireEvent(
    screen.getByRole('dialog'),
    new Event('cancel', { cancelable: true }),
  );
  expect(screen.getByRole('dialog')).toBeVisible();
  complete(json(201, available));

  const orderLink = await screen.findByRole('link', { name: 'Ver orden' });
  const rows = await screen.findByRole('table', {
    name: 'Lista de órdenes de trabajo',
  });
  expect(
    await within(rows).findByRole('link', { name: 'OT-0042' }),
  ).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(calls(mock, 'POST /api/work-orders')[1]).toMatchObject({
    fuelLevel: 'THREE_QUARTERS',
  });
  expect(orderLink).toHaveAttribute('href', '/ordenes/order');
  expect(orderLink.closest('.workspace-notice')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
  expect(screen.queryByText(/quedó en Ingresado/)).toBeNull();
  expect(screen.queryByRole('link', { name: 'Ver orden' })).toBeNull();
  expect(router.state.location.pathname).toBe('/ordenes');
});

it.each(['Tablero', 'Lista'])(
  'gestiona el estado en un modal desde %s y conserva la vista',
  async (view) => {
    let current = detail;
    const fetchMock = mockApi({
      ...endpoints,
      [listRoute]: () =>
        json(200, {
          items: [{ ...current, customer, vehicle }],
          truncated: false,
        }),
      [boardRoute]: () =>
        json(200, {
          items: [{ ...current, customer, vehicle }],
          truncated: false,
        }),
      'POST /api/work-orders/order/status': () =>
        json(
          200,
          (current = {
            ...detail,
            status: 'IN_DIAGNOSIS',
            statusVersion: 1,
            allowedTransitions: [],
          }),
        ),
    });
    const router = renderAt('/ordenes');
    fireEvent.click(await screen.findByRole('button', { name: view }));
    const listName = 'Lista de órdenes de trabajo';
    const origin =
      view === 'Lista'
        ? await screen.findByRole('table', { name: listName })
        : await screen.findByRole('region', { name: 'Ingresado' });
    const otherView =
      view === 'Lista'
        ? screen.queryByRole('region', { name: 'Ingresado' })
        : screen.queryByRole('table', { name: listName });
    expect(otherView).not.toBeInTheDocument();
    const manage = within(origin).getByRole('button', {
      name: 'Gestionar estado de OT-0042',
    });
    fireEvent.click(manage);
    const modal = screen.getByRole('dialog', { name: 'Estado de OT-0042' });
    expect(within(modal).getByRole('heading')).toHaveFocus();
    fireEvent(modal, new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(calls(fetchMock, 'POST /api/work-orders/order/status')).toHaveLength(
      0,
    );

    fireEvent.click(manage);
    const dialog = within(
      screen.getByRole('dialog', { name: 'Estado de OT-0042' }),
    );
    fireEvent.change(dialog.getByLabelText('Próximo estado'), {
      target: { value: 'IN_DIAGNOSIS' },
    });
    fireEvent.click(dialog.getByRole('button', { name: 'Confirmar estado' }));
    expect(
      await screen.findByText('OT-0042 pasó a En diagnóstico.'),
    ).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: view })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: view === 'Lista' ? 'Tablero' : 'Lista',
      }),
    );
    const switchedView =
      view === 'Lista'
        ? await screen.findByRole('region', { name: 'En diagnóstico' })
        : await screen.findByRole('table', { name: listName });
    expect(within(switchedView).getByText('OT-0042')).toBeVisible();
    expect(origin).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/ordenes');
  },
);

function dragCard(
  handle: HTMLElement,
  column: HTMLElement | string,
  pointerType = 'mouse',
  onMove?: () => void,
) {
  const hitTest = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
  Object.defineProperty(document, 'elementFromPoint', {
    configurable: true,
    value: () =>
      typeof column === 'string'
        ? document.querySelector('[data-board-status="' + column + '"]')
        : column,
  });
  function pointer(type: string, x: number) {
    const event = new MouseEvent(type, {
      bubbles: true,
      clientX: x,
      clientY: 180,
      button: 0,
    });
    fireEvent(handle, Object.assign(event, { pointerId: 1, pointerType }));
  }
  try {
    pointer('pointerdown', 30);
    pointer('pointermove', 250);
    onMove?.();
    pointer('pointerup', 250);
    fireEvent.click(handle, { detail: 1 });
  } finally {
    if (hitTest) Object.defineProperty(document, 'elementFromPoint', hitTest);
    else Reflect.deleteProperty(document, 'elementFromPoint');
  }
}

it.each(['mouse', 'touch'])(
  'mueve una tarjeta solo después de que la API confirma el cambio soltado (%s)',
  async (pointerType) => {
    let complete!: (value: Response) => void;
    const response = new Promise<Response>((resolve) => {
      complete = resolve;
    });
    const fetchMock = mockApi({
      ...endpoints,
      [boardRoute]: () =>
        json(200, {
          items: [{ ...detail, vehicle, customer }],
          truncated: false,
        }),
      'POST /api/work-orders/order/status': () => response,
    });
    renderAt('/ordenes');
    const from = await screen.findByRole('region', { name: 'Ingresado' });
    const to = screen.getByRole('region', { name: 'En diagnóstico' });
    const handle = within(from).getByRole('button', { name: 'Mover OT-0042' });
    const card = within(from).getByRole('article');
    const actions = within(card).getByRole('button', {
      name: 'Más acciones de OT-0042',
    });
    const changeStatus = within(card).getByRole('button', {
      name: 'Gestionar estado de OT-0042',
    });
    expect(actions.parentElement).toBe(changeStatus.parentElement);
    dragCard(handle, to, pointerType, () => {
      expect(card).toHaveAttribute('data-dragging', 'true');
      expect(
        document.querySelector('.work-order-drag-preview'),
      ).toHaveTextContent('OT-0042');
      expect(
        calls(fetchMock, 'POST /api/work-orders/order/status'),
      ).toHaveLength(0);
    });
    expect(within(from).getByRole('link', { name: /OT-0042/ })).toBeVisible();
    expect(within(to).queryByRole('link')).not.toBeInTheDocument();
    expect(calls(fetchMock, 'POST /api/work-orders/order/status')).toEqual([
      {
        status: 'IN_DIAGNOSIS',
        note: null,
        expectedStatus: 'RECEIVED',
        expectedStatusVersion: 0,
      },
    ]);
    complete(
      json(200, { ...detail, status: 'IN_DIAGNOSIS', statusVersion: 1 }),
    );
    expect(
      await within(to).findByRole('link', { name: /OT-0042/ }),
    ).toBeVisible();
    expect(within(from).queryByRole('link')).not.toBeInTheDocument();
  },
);

it('ignora una columna prohibida y conserva la tarjeta si el servidor rechaza el arrastre', async () => {
  const fetchMock = mockApi({
    ...endpoints,
    [boardRoute]: () =>
      json(200, {
        items: [{ ...detail, vehicle, customer }],
        truncated: false,
      }),
    'POST /api/work-orders/order/status': () =>
      json(409, {
        code: 'STATUS_CHANGED',
        message: 'Otra persona cambió el estado de la orden.',
      }),
  });
  renderAt('/ordenes');
  const from = await screen.findByRole('region', { name: 'Ingresado' });
  const handle = within(from).getByRole('button', { name: 'Mover OT-0042' });
  dragCard(handle, screen.getByRole('region', { name: 'En pruebas' }));
  expect(calls(fetchMock, 'POST /api/work-orders/order/status')).toHaveLength(
    0,
  );
  dragCard(handle, screen.getByRole('region', { name: 'En diagnóstico' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Otra persona cambió el estado de la orden.',
  );
  expect(within(from).getByRole('link', { name: /OT-0042/ })).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Recargar tablero' }),
  ).toBeVisible();
});

it.each([
  [
    'READY_FOR_DELIVERY',
    'Listo para entregar',
    'Confirmar listo para entregar',
  ],
  ['DELIVERED', 'Entregado', 'Confirmar finalización'],
  ['CANCELLED', 'Cancelado', 'Confirmar cancelación'],
] as const)(
  'confirma un arrastre a %s antes de cambiar el estado',
  async (status, column, confirmation) => {
    const initial = {
      ...detail,
      status: 'IN_REPAIR',
      statusVersion: 4,
      allowedTransitions: [status],
    };
    const fetchMock = mockApi({
      ...endpoints,
      [boardRoute]: () =>
        json(200, {
          items: [{ ...initial, vehicle, customer }],
          truncated: false,
        }),
      'POST /api/work-orders/order/status': () =>
        json(200, {
          ...initial,
          status,
          statusVersion: 5,
          allowedTransitions: [],
        }),
    });
    renderAt('/ordenes');
    const from = await screen.findByRole('region', { name: 'En reparación' });
    const to =
      status === 'READY_FOR_DELIVERY'
        ? screen.getByRole('region', { name: column })
        : status;
    dragCard(within(from).getByRole('button', { name: 'Mover OT-0042' }), to);
    expect(calls(fetchMock, 'POST /api/work-orders/order/status')).toHaveLength(
      0,
    );
    if (status === 'CANCELLED') {
      fireEvent.change(screen.getByLabelText('Motivo de la cancelación'), {
        target: { value: 'Retiró el vehículo.' },
      });
    }
    fireEvent.click(screen.getByRole('button', { name: confirmation }));
    if (typeof to === 'string')
      await waitFor(() =>
        expect(screen.queryByRole('link', { name: /OT-0042/ })).toBeNull(),
      );
    else
      expect(
        await within(to).findByRole('link', { name: /OT-0042/ }),
      ).toBeVisible();
    expect(calls(fetchMock, 'POST /api/work-orders/order/status')).toEqual([
      {
        status,
        note: status === 'CANCELLED' ? 'Retiró el vehículo.' : null,
        expectedStatus: 'IN_REPAIR',
        expectedStatusVersion: 4,
      },
    ]);
  },
);

it('guarda los cuatro datos de recepción y los muestra al volver a abrir la ficha', async () => {
  let current = detail;
  let attempts = 0;
  const fetchMock = mockApi({
    ...endpoints,
    'GET /api/work-orders/order': () => json(200, current),
    [boardRoute]: () =>
      json(200, {
        items: [{ ...current, customer, vehicle }],
        truncated: false,
      }),
    'PUT /api/work-orders/order/reception': (body) => {
      if (++attempts === 1)
        return json(400, {
          message: 'Revisá los datos ingresados.',
          fields: {
            estimatedDeliveryAt:
              'La entrega estimada no puede ser anterior al ingreso.',
          },
        });
      current = {
        ...current,
        ...(body as Pick<
          WorkOrderDetail,
          'fuelLevel' | 'damages' | 'belongings'
        >),
        estimatedDeliveryAt: '2026-12-10T21:00:00.000Z',
        receptionUpdatedAt: detail.createdAt,
      };
      return json(200, current);
    },
  });
  renderAt('/ordenes/order');
  fireEvent.click(await screen.findByRole('button', { name: 'Recepción' }));
  fireEvent.change(screen.getByLabelText('Fecha estimada de entrega'), {
    target: { value: '2026-12-10T18:00' },
  });
  fireEvent.change(screen.getByLabelText('Combustible'), {
    target: { value: 'HALF' },
  });
  fireEvent.change(screen.getByLabelText('Daños y accesorios'), {
    target: { value: ' Raspón en el lateral ' },
  });
  fireEvent.change(screen.getByLabelText('Pertenencias'), {
    target: { value: ' Balizas ' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar recepción' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'La entrega estimada no puede ser anterior al ingreso.',
  );
  expect(screen.getByLabelText('Daños y accesorios')).toHaveValue(
    ' Raspón en el lateral ',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Guardar recepción' }));
  await screen.findByText('Recepción guardada.');
  expect(calls(fetchMock, 'PUT /api/work-orders/order/reception')[1]).toEqual({
    estimatedDeliveryAt: '2026-12-10T18:00:00-03:00',
    fuelLevel: 'HALF',
    damages: 'Raspón en el lateral',
    belongings: 'Balizas',
  });
  fireEvent.click(screen.getByRole('link', { name: 'Volver a órdenes' }));
  const entered = await screen.findByRole('region', { name: 'Ingresado' });
  fireEvent.click(within(entered).getByRole('link', { name: /OT-0042/ }));
  expect(await screen.findByText('Entrega estimada')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Recepción' }));
  expect(screen.getByLabelText('Fecha estimada de entrega')).toHaveValue(
    '2026-12-10T18:00',
  );
  expect(screen.getByLabelText('Combustible')).toHaveValue('HALF');
  expect(screen.getByLabelText('Daños y accesorios')).toHaveValue(
    'Raspón en el lateral',
  );
  expect(screen.getByLabelText('Pertenencias')).toHaveValue('Balizas');
});

it('reintenta la foto seleccionada sin perder un checklist sin guardar', async () => {
  const postedPhotos: File[] = [];
  const photo = {
    id: 'photo-1',
    contentType: 'image/png',
    size: 12,
    createdAt: detail.createdAt,
  };
  mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, managedSession),
    'GET /api/work-orders/order': () => json(200, detail),
    'POST /api/work-orders/order/photos': (body) => {
      postedPhotos.push((body as FormData).get('photo') as File);
      return postedPhotos.length === 1
        ? json(503, { message: 'El almacenamiento no está disponible.' })
        : json(201, photo);
    },
  });
  renderAt('/ordenes/order');
  fireEvent.click(await screen.findByRole('button', { name: 'Recepción' }));
  fireEvent.change(screen.getByLabelText('Daños y accesorios'), {
    target: { value: 'Paragolpes rayado' },
  });
  const input = screen.getByLabelText('Elegí una foto');
  const tooLarge = new File([new Uint8Array(500_001)], 'grande.png', {
    type: 'image/png',
  });
  fireEvent.change(input, { target: { files: [tooLarge] } });
  expect(screen.getByRole('alert')).toHaveTextContent('hasta 500 KB');
  expect(postedPhotos).toHaveLength(0);
  const file = new File([new Uint8Array(500_000)], 'lateral.png', {
    type: 'image/png',
  });
  fireEvent.change(input, { target: { files: [file] } });
  fireEvent.click(screen.getByRole('button', { name: 'Adjuntar foto' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'El almacenamiento no está disponible.',
  );
  expect(screen.getByLabelText('Daños y accesorios')).toHaveValue(
    'Paragolpes rayado',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar carga' }));
  const image = await screen.findByRole('img', { name: 'Foto 1 de la orden' });
  expect(image).toHaveAttribute('src', '/api/work-orders/order/photos/photo-1');
  expect(screen.getByLabelText('Daños y accesorios')).toHaveValue(
    'Paragolpes rayado',
  );
  expect(postedPhotos.map(({ name, size }) => ({ name, size }))).toEqual([
    { name: file.name, size: file.size },
    { name: file.name, size: file.size },
  ]);
  fireEvent.error(image);
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar vista' }));
  expect(
    screen.getByRole('link', { name: 'Abrir foto 1 de la orden' }),
  ).toHaveAttribute('target', '_blank');
});

it('cancela con confirmación y motivo, y actualiza la ficha, el historial y el tablero', async () => {
  let current = detail;
  const fetchMock = mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, managedSession),
    'GET /api/work-orders/order': () => json(200, current),
    [boardRoute]: () =>
      json(200, {
        items:
          current.status === 'CANCELLED'
            ? []
            : [{ ...current, customer, vehicle }],
        truncated: false,
      }),
    [historyRoute]: () =>
      json(200, {
        items: [{ ...current, customer, vehicle }],
        truncated: false,
      }),
    'POST /api/work-orders/order/status': () => {
      current = {
        ...current,
        status: 'CANCELLED',
        statusVersion: 1,
        allowedTransitions: [],
        cancelledAt: detail.createdAt,
      };
      return json(200, current);
    },
    'GET /api/work-orders/order/history': () =>
      json(200, [
        {
          id: 'cancelled',
          fromStatus: 'RECEIVED',
          toStatus: 'CANCELLED',
          note: 'El cliente retiró el vehículo.',
          user: owner.user,
          createdAt: detail.createdAt,
        },
      ]),
  });
  const statusRequest = 'POST /api/work-orders/order/status';
  renderAt('/ordenes/order');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Cancelar orden' }),
  );
  const notice = screen
    .getByText(/La orden OT-0042 quedará cancelada/)
    .closest<HTMLElement>('.alert-info');
  expect(notice).toBeVisible();
  expect(within(notice!).getByTestId('InfoOutlinedIcon')).toHaveAttribute(
    'aria-hidden',
    'true',
  );
  expect(calls(fetchMock, statusRequest)).toEqual([]);
  fireEvent.change(screen.getByLabelText('Motivo de la cancelación'), {
    target: { value: '   ' },
  });
  fireEvent.click(
    screen.getByRole('button', { name: 'Confirmar cancelación' }),
  );
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Ingresá el motivo de la cancelación.',
  );
  expect(calls(fetchMock, statusRequest)).toEqual([]);
  fireEvent.change(screen.getByLabelText('Motivo de la cancelación'), {
    target: { value: ' El cliente retiró el vehículo. ' },
  });
  fireEvent.click(
    screen.getByRole('button', { name: 'Confirmar cancelación' }),
  );
  await screen.findByText('Estado actualizado a Cancelado.');
  expect(screen.getByText('Cancelado', { exact: true })).toBeVisible();
  expect(calls(fetchMock, statusRequest)).toEqual([
    {
      status: 'CANCELLED',
      note: 'El cliente retiró el vehículo.',
      expectedStatus: 'RECEIVED',
      expectedStatusVersion: 0,
    },
  ]);
  fireEvent.click(screen.getByRole('button', { name: 'Historial' }));
  expect(
    await screen.findByText('El cliente retiró el vehículo.'),
  ).toBeVisible();
  // HIS-03 · Cada cambio muestra la transición, la fecha y el autor.
  const change = (
    await screen.findByText('El cliente retiró el vehículo.')
  ).closest('li') as HTMLElement;
  expect(within(change).getByText('Ingresado → Cancelado')).toBeVisible();
  expect(within(change).getByText(/Dueña Norte/)).toBeVisible();
  expect(within(change).getByRole('time')).toHaveAttribute(
    'datetime',
    detail.createdAt,
  );
  fireEvent.click(screen.getByRole('link', { name: 'Volver a órdenes' }));
  await screen.findByText('Sin órdenes');
  fireEvent.click(screen.getByRole('tab', { name: 'Historial' }));
  const cancelled = await screen.findByRole('table');
  expect(
    within(cancelled).getByRole('link', { name: /OT-0042/ }),
  ).toBeVisible();
});

it('exhibe el checklist y las fotos sin edición ni cancelación en una orden cerrada', async () => {
  mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, managedSession),
    'GET /api/work-orders/order': () =>
      json(200, {
        ...detail,
        status: 'DELIVERED',
        allowedTransitions: [],
        fuelLevel: 'HALF',
        damages: 'Raspón',
        photos: [{ id: 'photo-1' }],
      }),
  });
  renderAt('/ordenes/order');
  fireEvent.click(await screen.findByRole('button', { name: 'Recepción' }));
  expect(screen.getByText('½ tanque')).toBeVisible();
  expect(screen.getByRole('img', { name: 'Foto 1 de la orden' })).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Guardar recepción' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: '+ Adjuntar fotos' }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Resumen' }));
  expect(
    screen.queryByRole('button', { name: 'Cancelar orden' }),
  ).not.toBeInTheDocument();
});

const quoteList = 'GET /api/estimates?workOrderId=order&limit=500';
const quote = {
  id: 'quote',
  number: 'PRE-0042',
  status: 'ACCEPTED',
  total: '100.00',
};
const documentEndpoints = {
  ...endpoints,
  'GET /api/auth/me': () =>
    json(200, {
      ...billingSession,
      permissions: [...billingSession.permissions, 'estimates.manage'],
    }),
  'GET /api/work-orders/order': () => json(200, detail),
  [quoteList]: () => json(200, { items: [], truncated: false }),
  'GET /api/work-orders/order/billing': () => json(200, emptyBilling),
};
it('muestra el presupuesto y cada comprobante de la OT sin pedir el PDF operativo', async () => {
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, {
      createObjectURL: () => 'blob:document',
      revokeObjectURL: vi.fn(),
    }),
  );
  const pdf = () =>
    new Response('%PDF-1.7', {
      headers: { 'Content-Type': 'application/pdf' },
    });
  const mock = mockApi({
    ...documentEndpoints,
    [quoteList]: () => json(200, { items: [quote], truncated: false }),
    'GET /api/work-orders/order/billing': () =>
      json(200, {
        ...settledBilling,
        payments: [
          originalPayment,
          { ...originalPayment, id: 'advance', type: 'ADVANCE' },
        ],
      }),
    'GET /api/work-orders/order/payments/payment/receipt': pdf,
    'GET /api/work-orders/order/payments/advance/receipt': pdf,
    'GET /api/estimates/quote/pdf': pdf,
  });
  renderAt('/ordenes/order');
  fireEvent.click(await screen.findByRole('button', { name: 'PDF' }));
  for (const [name, filename] of [
    [/Presupuesto · PRE-0042/, 'presupuesto-PRE-0042.pdf'],
    [/Cobro ·/, 'comprobante-payment.pdf'],
    [/Anticipo ·/, 'comprobante-advance.pdf'],
  ] as const) {
    const row = within(await screen.findByRole('region', { name }));
    fireEvent.click(row.getByRole('button', { name: 'Ver PDF' }));
    expect(
      await row.findByRole('link', { name: 'Descargar PDF' }),
    ).toHaveAttribute('download', filename);
  }
  expect(calls(mock, 'GET /api/work-orders/order/pdf')).toHaveLength(0);
});
it('avisa cuando la orden no tiene documentos vinculados', async () => {
  mockApi(documentEndpoints);
  renderAt('/ordenes/order');
  fireEvent.click(await screen.findByRole('button', { name: 'PDF' }));
  expect(
    await screen.findByText(/Todavía no hay documentos PDF/),
  ).toBeVisible();
});
it('no ofrece documentos comerciales al mecánico', async () => {
  mockApi({
    ...documentEndpoints,
    'GET /api/auth/me': () =>
      json(200, {
        ...session,
        role: 'MECHANIC',
        permissions: ['workOrders.read', 'customers.read'],
      }),
  });
  renderAt('/ordenes/order');
  await screen.findByRole('navigation', { name: 'Secciones de la orden' });
  expect(screen.queryByRole('button', { name: 'PDF' })).toBeNull();
});
it('abre el comprobante desde la ficha aunque falle la consulta de presupuestos', async () => {
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, {
      createObjectURL: () => 'blob:receipt',
      revokeObjectURL: vi.fn(),
    }),
  );
  mockApi({
    ...documentEndpoints,
    [boardRoute]: () =>
      json(200, {
        items: [{ ...detail, customer, vehicle }],
        truncated: false,
      }),
    [quoteList]: () =>
      json(503, { message: 'Servicio temporalmente no disponible.' }),
    'GET /api/work-orders/order/billing': () => json(200, settledBilling),
    'GET /api/work-orders/order/payments/payment/receipt': () =>
      new Response('%PDF-1.7', {
        headers: { 'Content-Type': 'application/pdf' },
      }),
  });
  renderAt('/ordenes/order');
  fireEvent.click(await screen.findByRole('button', { name: 'PDF' }));
  expect(await screen.findByText(/LIQ-0042/)).toBeVisible();
  expect(
    await screen.findByRole('link', { name: 'Descargar PDF' }),
  ).toHaveAttribute('download', 'comprobante-payment.pdf');
});
it('reintenta y descarga el mismo PDF de Presupuestos desde la OT', async () => {
  let attempts = 0;
  const createObjectURL = vi.fn(() => 'blob:quote');
  const revokeObjectURL = vi.fn();
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL }),
  );
  mockApi({
    ...endpoints,
    'GET /api/auth/me': () =>
      json(200, {
        ...session,
        role: 'RECEPTION',
        permissions: ['workOrders.read', 'customers.read', 'estimates.manage'],
      }),
    'GET /api/work-orders/order': () => json(200, detail),
    [quoteList]: () => json(200, { items: [quote] }),
    'GET /api/estimates/quote/pdf': () => {
      attempts++;
      if (attempts === 1)
        return json(503, { message: 'El PDF no está disponible.' });
      if (attempts === 2) return json(200, { message: 'Respuesta inesperada' });
      return new Response('%PDF-1.7', {
        headers: { 'Content-Type': 'application/pdf' },
      });
    },
  });
  renderAt('/ordenes/order');
  fireEvent.click(await screen.findByRole('button', { name: 'PDF' }));
  expect(await screen.findByText('Presupuesto · PRE-0042')).toBeVisible();
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'El PDF no está disponible.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'El servidor no devolvió un PDF válido.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  const download = await screen.findByRole('link', { name: 'Descargar PDF' });
  expect(download).toHaveAttribute('href', 'blob:quote');
  expect(download).toHaveAttribute('download', 'presupuesto-PRE-0042.pdf');
  expect(
    screen.getByRole('link', { name: 'Abrir para imprimir' }),
  ).toHaveAttribute('target', '_blank');
  expect(createObjectURL).toHaveBeenCalledWith(
    expect.objectContaining({ type: 'application/pdf' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Resumen' }));
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:quote');
});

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
  fireEvent.click(screen.getByRole('button', { name: 'Más acciones' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar estado' }));
  fireEvent.change(screen.getByLabelText('Próximo estado'), {
    target: { value: 'READY_FOR_DELIVERY' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar estado' }));
  await screen.findByText('Estado actualizado a Listo para entregar.');
  fireEvent.click(screen.getByRole('link', { name: 'Volver a órdenes' }));
  const ready = await screen.findByRole('region', {
    name: 'Listo para entregar',
  });
  fireEvent.click(within(ready).getByRole('button', { name: /Más acciones/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Finalizar orden' }));
  expect(screen.queryByLabelText('Próximo estado')).toBeNull();
  fireEvent.click(
    screen.getByRole('button', { name: 'Confirmar finalización' }),
  );
  await screen.findByText('OT-0042 pasó a Entregado.');
  expect(screen.queryByRole('region', { name: 'Entregado' })).toBeNull();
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
    'GET /api/work-orders/mechanics': () =>
      json(200, [
        { ...mechanic, role: 'MECHANIC' },
        { id: owner.user.id, name: owner.user.name, role: 'OWNER' },
      ]),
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
  expect(screen.getByText('Todavía no hay diagnóstico cargado.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Cargar diagnóstico' }));
  const form = within(
    screen.getByRole('dialog', { name: 'Cargar diagnóstico' }),
  );
  fireEvent.change(form.getByLabelText('Diagnóstico'), {
    target: { value: ' Frenos ' },
  });
  fireEvent.change(form.getByLabelText('Observaciones técnicas'), {
    target: { value: ' Revisar pastillas ' },
  });
  expect(form.getAllByRole('button').map((b) => b.textContent)).toEqual([
    '',
    'Guardar diagnóstico',
    'Cancelar',
  ]);
  fireEvent.click(form.getByRole('button', { name: 'Guardar diagnóstico' }));
  await screen.findByText('Diagnóstico guardado.');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  const panel = within(screen.getByRole('region', { name: 'Diagnóstico' }));
  expect(panel.getByText('Diagnóstico confirmado')).toBeVisible();
  expect(panel.getByText('Notas confirmadas')).toBeVisible();
  expect(
    panel.getByRole('button', { name: 'Editar diagnóstico' }),
  ).toBeVisible();
  expect(calls(fetchMock, 'PUT /api/work-orders/order/diagnosis')).toEqual([
    { diagnosis: 'Frenos', technicalNotes: 'Revisar pastillas' },
  ]);
  fireEvent.click(screen.getByRole('button', { name: 'Resumen' }));
  expect(screen.queryByRole('button', { name: 'Asignar mecánico' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Más acciones/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Asignar mecánico' }));
  expect(screen.getByRole('dialog', { name: 'Asignar mecánico' })).toHaveClass(
    'workspace-modal-docked',
  );
  expect(screen.getByRole('button', { name: 'Resumen' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(
    await screen.findByRole('option', {
      name: owner.user.name + ' · Dueño/Administrador',
    }),
  ).toHaveValue(owner.user.id);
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
  fireEvent.click(screen.getByRole('radio', { name: 'Repuesto' }));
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

it('busca fichas existentes y ofrece solo vehículos activos para el ingreso', async () => {
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const fetchMock = mockApi({
    ...endpoints,
    'GET /api/customers/client/vehicles': () =>
      json(200, [
        { ...vehicle, id: 'archived', plate: 'AA111AA', active: false },
        vehicle,
      ]),
    'POST /api/work-orders': () => pending,
  });
  const router = renderAt('/ordenes/nueva');
  const customerField = await screen.findByRole('combobox', {
    name: 'Cliente',
  });
  fireEvent.focus(customerField);
  expect(
    screen.queryByText('Escribí un nombre, teléfono o DNI.'),
  ).not.toBeInTheDocument();
  fireEvent.change(customerField, {
    target: { value: 'Sofía' },
  });
  fireEvent.click(
    await screen.findByRole('option', { name: 'Sofía Ríos · 351 555 1234' }),
  );
  expect(customerField).toHaveValue('Sofía Ríos');
  const vehicleField = screen.getByRole('combobox', { name: 'Vehículo' });
  fireEvent.focus(vehicleField);
  const activeVehicle = await screen.findByRole('option', {
    name: /Fiat Cronos · AB 123 CD/,
  });
  expect(screen.queryByRole('option', { name: /AA 111 AA/ })).toBeNull();
  fireEvent.click(activeVehicle);
  expect(
    screen.getByLabelText('Kilometraje de la visita'),
  ).toHaveAccessibleDescription('Último kilometraje registrado: 68.420 km.');
  fillReception();
  const submit = screen.getByRole('button', { name: 'Confirmar ingreso' });
  const mileage = screen.getByLabelText('Kilometraje de la visita');
  expect(mileage).toHaveValue('69.000');
  for (const invalid of ['12.34', '-10', '2.147.483.648']) {
    fireEvent.change(mileage, { target: { value: invalid } });
    fireEvent.click(submit);
    expect(mileage).toHaveAccessibleDescription(
      /Ingresá un kilometraje entero/,
    );
    expect(calls(fetchMock, 'POST /api/work-orders')).toHaveLength(0);
  }
  fireEvent.change(mileage, { target: { value: '69.000' } });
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

it('impide abrir un ingreso desde el enlace directo a un vehículo archivado', async () => {
  const fetchMock = mockApi({
    ...endpoints,
    'GET /api/vehicles/car': () => json(200, { ...vehicle, active: false }),
  });

  renderAt('/vehiculos/car/ingreso');

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'El vehículo está archivado.',
  );
  expect(
    screen.queryByRole('button', { name: 'Confirmar ingreso' }),
  ).toBeNull();
  expect(calls(fetchMock, 'GET /api/customers/client')).toHaveLength(0);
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
  expect(screen.getByLabelText('Kilometraje de la visita')).toHaveValue(
    '69.000',
  );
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
    screen.queryByRole('link', { name: '+ NUEVO INGRESO' }),
  ).not.toBeInTheDocument();
  await router.navigate('/ordenes/nueva');
  await waitFor(() =>
    expect(
      screen.getByRole('heading', { name: 'Acceso denegado' }),
    ).toBeVisible(),
  );
  expect(calls(fetchMock, 'POST /api/work-orders')).toHaveLength(0);
});

it('HIS-05 · combina fecha de ingreso, estado y mecánico, y vuelve a la vista sin filtros', async () => {
  desktopViewport();
  const mechanic = { id: 'm1', name: 'Mecánico Uno' };
  const filtered =
    'GET /api/work-orders?view=board&status=IN_REPAIR&receivedFrom=2026-12-01&receivedTo=2026-12-09&mechanicId=m1&limit=30&page=1';
  const inverted =
    'GET /api/work-orders?view=board&status=IN_REPAIR&mechanicId=m1&limit=30&page=1';
  const fetchMock = mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, managedSession),
    'GET /api/work-orders/mechanics': () => json(200, [mechanic]),
    [boardRoute]: () =>
      json(200, {
        items: [{ ...detail, customer, vehicle }],
        truncated: false,
      }),
    [filtered]: () => json(200, { items: [], truncated: false }),
    [inverted]: () => json(200, { items: [], truncated: false }),
  });
  renderAt('/ordenes');
  await screen.findByRole('link', { name: /OT-0042/ });
  expect(screen.queryByRole('button', { name: 'Quitar filtros' })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Filtros' }));
  fireEvent.change(screen.getByLabelText('Filtrar por estado'), {
    target: { value: 'IN_REPAIR' },
  });
  fireEvent.change(screen.getByLabelText('Ingreso desde'), {
    target: { value: '2026-12-01' },
  });
  fireEvent.change(screen.getByLabelText('Ingreso hasta'), {
    target: { value: '2026-12-09' },
  });
  await screen.findByRole('option', { name: 'Mecánico Uno' });
  fireEvent.change(screen.getByLabelText('Mecánico'), {
    target: { value: 'm1' },
  });
  await waitFor(() => expect(calls(fetchMock, filtered)).toHaveLength(1));
  expect(await screen.findByText('Sin órdenes')).toBeVisible();

  // Un rango invertido se informa y no se envía a la API.
  fireEvent.change(screen.getByLabelText('Ingreso desde'), {
    target: { value: '2026-12-10' },
  });
  expect(screen.getByRole('alert')).toHaveTextContent(
    'La fecha final no puede ser anterior a la inicial.',
  );
  expect(calls(fetchMock, inverted)).toHaveLength(0);

  fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }));
  expect(await screen.findByRole('link', { name: /OT-0042/ })).toBeVisible();
  expect(screen.getByLabelText('Ingreso desde')).toHaveValue('');
  expect(screen.getByLabelText('Mecánico')).toHaveValue('');
  expect(screen.getByLabelText('Filtrar por estado')).toHaveValue('Todas');
});

it('en el celular los filtros se abren en un popup y Limpiar vuelve a la vista sin filtros', async () => {
  const filtered =
    'GET /api/work-orders?view=board&status=IN_REPAIR&limit=30&page=1';
  const fetchMock = mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, managedSession),
    'GET /api/work-orders/mechanics': () => json(200, []),
    [boardRoute]: () =>
      json(200, {
        items: [{ ...detail, customer, vehicle }],
        truncated: false,
      }),
    [filtered]: () => json(200, { items: [], truncated: false }),
  });
  renderAt('/ordenes');
  await screen.findByRole('link', { name: /OT-0042/ });
  // Sin filtros, el indicador de activas queda marcado y no hay selector suelto.
  expect(screen.getByRole('button', { name: /Activas$/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(screen.queryByLabelText('Filtrar por estado')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Filtros' }));
  const sheet = within(await screen.findByRole('dialog', { name: 'Filtros' }));
  fireEvent.change(sheet.getByLabelText('Filtrar por estado'), {
    target: { value: 'IN_REPAIR' },
  });
  await waitFor(() => expect(calls(fetchMock, filtered)).toHaveLength(1));
  fireEvent.click(sheet.getByRole('button', { name: /^Ver \d+ órdenes$/ }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog', { name: 'Filtros' })).toBeNull(),
  );
  expect(screen.getByRole('button', { name: 'Quitar filtros' })).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: 'Filtros' }));
  fireEvent.click(
    within(await screen.findByRole('dialog', { name: 'Filtros' })).getByRole(
      'button',
      { name: 'Limpiar' },
    ),
  );
  expect(await screen.findByRole('link', { name: /OT-0042/ })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Quitar filtros' })).toBeNull();
});

it('HIS-05 · el Mecánico filtra por fecha sin el selector de mecánicos', async () => {
  mockApi({
    ...endpoints,
    'GET /api/auth/me': () =>
      json(200, {
        ...session,
        role: 'MECHANIC',
        permissions: ['customers.read', 'workOrders.read'],
      }),
    [boardRoute]: () => json(200, { items: [], truncated: false }),
  });
  renderAt('/ordenes');
  fireEvent.click(await screen.findByRole('button', { name: 'Filtros' }));
  expect(await screen.findByLabelText('Ingreso desde')).toBeVisible();
  expect(screen.queryByLabelText('Mecánico')).toBeNull();
});

it('busca un repuesto, conserva el consumo rechazado y reutiliza el UUID después de desconectarse', async () => {
  let current = detail;
  let attempts = 0;
  const path = 'POST /api/work-orders/order/items';
  const http = mockApi({
    ...endpoints,
    'GET /api/auth/me': () =>
      json(200, {
        ...managedSession,
        permissions: [...managedSession.permissions, 'products.read'],
      }),
    'GET /api/work-orders/order': () => json(200, current),
    'GET /api/products?q=FR-021': () =>
      json(200, [
        {
          id: 'pastillas',
          code: 'FR-021',
          name: 'Pastillas delanteras',
          currentStock: '2',
        },
      ]),
    [path]: () => {
      attempts += 1;
      if (attempts === 1)
        return json(409, {
          code: 'INSUFFICIENT_STOCK',
          message: 'La existencia no alcanza para descontar esa cantidad.',
        });
      if (attempts === 2) {
        current = {
          ...detail,
          items: [
            {
              id: 'consumo',
              type: 'PART',
              productId: 'pastillas',
              description: 'Pastillas delanteras',
              code: 'FR-021',
              quantity: '2',
              returnedQuantity: '0',
              loadedBy: null,
              voidedAt: null,
              voidReason: null,
            },
          ],
        };
        throw new TypeError('Se cortó la conexión después de guardar');
      }
      return json(200, current.items[0]);
    },
  });
  renderAt('/ordenes/order');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Repuestos y servicios' }),
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Agregar servicio o repuesto' }),
  );
  fireEvent.click(screen.getByRole('radio', { name: 'Repuesto' }));
  fireEvent.change(
    screen.getByRole('searchbox', { name: 'Repuesto del catálogo' }),
    { target: { value: 'FR-021' } },
  );
  fireEvent.click(
    await screen.findByRole('button', {
      name: /FR-021 · Pastillas delanteras/,
    }),
  );
  expect(
    screen.getByText('Quedan 1 unidad en stock después de guardar.'),
  ).toBeVisible();
  fireEvent.change(screen.getByLabelText('Cantidad'), {
    target: { value: '3' },
  });
  // Sin permiso de excepción, se avisa antes de guardar y la API decide.
  expect(screen.getByRole('status')).toHaveTextContent(
    'Hay 2 unidades y pediste 3.',
  );
  expect(
    screen.queryByRole('button', { name: 'Autorizar consumo sin stock' }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar carga' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'La existencia no alcanza',
  );
  expect(
    screen.getByRole('button', {
      name: 'FR-021 · Pastillas delanteras · 2 disponibles',
    }),
  ).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByLabelText('Cantidad')).toHaveValue('3');
  fireEvent.change(screen.getByLabelText('Cantidad'), {
    target: { value: '2' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar carga' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'No pudimos conectar',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar carga' }));
  expect(await screen.findByText('Del catálogo · −2 stock')).toBeVisible();
  expect(screen.getByText('Pastillas delanteras')).toBeVisible();
  const [rejected, sent, replay] = calls(http, path);
  expect(rejected).toMatchObject({
    productId: 'pastillas',
    quantity: '3',
    operationId: expect.any(String),
  });
  expect(sent).toMatchObject({
    type: 'PART',
    productId: 'pastillas',
    quantity: '2',
    operationId: expect.any(String),
  });
  expect(sent).not.toHaveProperty('description');
  expect(sent).not.toEqual(rejected);
  expect(replay).toEqual(sent);
});

it('TS-76 · el Dueño autoriza consumir sin stock desde el selector del catálogo', async () => {
  let current = detail;
  const path = 'POST /api/work-orders/order/items';
  const http = mockApi({
    ...endpoints,
    'GET /api/auth/me': () =>
      json(200, {
        ...managedSession,
        permissions: [
          ...managedSession.permissions,
          'products.read',
          'inventory.allowNegative',
        ],
      }),
    'GET /api/work-orders/order': () => json(200, current),
    'GET /api/products?q=bujia': () =>
      json(200, [
        {
          id: 'bujia',
          code: 'BJ-IR22',
          name: 'Bujía de iridio',
          brand: 'NGK',
          currentStock: '0',
          minimumStock: '8',
        },
      ]),
    [path]: (body) => {
      current = {
        ...detail,
        items: [
          {
            id: 'consumo',
            type: 'PART',
            productId: 'bujia',
            description: 'Bujía de iridio',
            code: 'BJ-IR22',
            quantity: '2',
            returnedQuantity: '0',
            loadedBy: null,
            voidedAt: null,
            voidReason: null,
          },
          {
            id: 'libre',
            type: 'PART',
            productId: null,
            description: 'Abrazadera de escape',
            code: null,
            quantity: '1',
            returnedQuantity: '0',
            loadedBy: null,
            voidedAt: null,
            voidReason: null,
          },
        ],
      } as WorkOrderDetail;
      return json(201, { ...current.items[0], request: body });
    },
  });
  renderAt('/ordenes/order');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Repuestos y servicios' }),
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Agregar servicio o repuesto' }),
  );
  fireEvent.click(screen.getByRole('radio', { name: 'Repuesto' }));
  fireEvent.change(
    screen.getByRole('searchbox', { name: 'Repuesto del catálogo' }),
    { target: { value: 'bujia' } },
  );
  const option = await screen.findByRole('button', {
    name: 'BJ-IR22 · Bujía de iridio · 0 disponibles',
  });
  expect(option).toHaveTextContent('Sin stock');
  fireEvent.click(option);
  fireEvent.click(screen.getByRole('button', { name: 'Sumar uno' }));
  expect(screen.getByLabelText('Cantidad')).toHaveValue('2');
  expect(screen.getByRole('status')).toHaveTextContent(
    'Hay 0 unidades y pediste 2.',
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Autorizar consumo sin stock' }),
  );
  fireEvent.change(screen.getByLabelText('Motivo de la excepción'), {
    target: { value: 'Llega mañana con la factura' },
  });
  fireEvent.click(
    screen.getByRole('button', { name: 'Autorizar y descontar' }),
  );
  expect(await screen.findByText('Del catálogo · −2 stock')).toBeVisible();
  expect(screen.getByText('Fuera de catálogo · no mueve stock')).toBeVisible();
  expect(calls(http, path)[0]).toMatchObject({
    type: 'PART',
    productId: 'bujia',
    quantity: '2',
    negativeStockReason: 'Llega mañana con la factura',
    operationId: expect.any(String),
  });
});

it('repone el saldo de un consumo anulado en una OT cerrada y muestra la devolución', async () => {
  const item = {
    id: 'consumo',
    type: 'PART' as const,
    productId: 'pastillas',
    description: 'Pastillas delanteras',
    code: 'FR-021',
    quantity: '3',
    returnedQuantity: '1',
    loadedBy: null,
    voidedAt: detail.createdAt,
    voidReason: 'Anulación del ítem',
  };
  let current: WorkOrderDetail = {
    ...detail,
    status: 'CANCELLED',
    allowedTransitions: [],
    items: [item],
  };
  const path = 'POST /api/work-orders/order/items/consumo/returns';
  const http = mockApi({
    ...endpoints,
    'GET /api/auth/me': () =>
      json(200, {
        ...managedSession,
        permissions: [...managedSession.permissions, 'products.read'],
      }),
    'GET /api/work-orders/order': () => json(200, current),
    [path]: () => {
      current = { ...current, items: [{ ...item, returnedQuantity: '3' }] };
      return json(201, {
        id: 'devolucion',
        productId: 'pastillas',
        workOrderItemId: item.id,
        originalMovementId: 'salida',
        quantity: '2',
        balanceAfter: '8',
        type: 'RETURN',
      });
    },
  });
  renderAt('/ordenes/order');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Repuestos y servicios' }),
  );
  expect(screen.getByText('Anulado · Anulación del ítem')).toBeVisible();
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Registrar devolución de Pastillas delanteras',
    }),
  );
  const dialog = within(
    screen.getByRole('dialog', { name: 'Registrar devolución' }),
  );
  expect(dialog.getByText('Consumo original: 3 unidades.')).toBeVisible();
  expect(
    dialog.getByText('Pendiente de devolución: 2 unidades.'),
  ).toBeVisible();
  fireEvent.change(dialog.getByLabelText('Cantidad'), {
    target: { value: '2' },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Confirmar movimiento' }));
  expect(
    await screen.findByText(/Existencia confirmada: 8 unidades/),
  ).toBeVisible();
  expect(
    await screen.findByText('Devuelto al stock: 3 unidades.'),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', {
      name: 'Registrar devolución de Pastillas delanteras',
    }),
  ).not.toBeInTheDocument();
  expect(calls(http, path)).toEqual([
    { quantity: '2', operationId: expect.any(String) },
  ]);
});

it('TS-67 · permite guardar una revisión parcial con nota y conserva el borrador ante error', async () => {
  let attempts = 0;
  const fetchMock = mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, { ...managedSession, role: 'OWNER' }),
    'GET /api/work-orders/order': () => json(200, detail),
    'PUT /api/work-orders/order/inspection': (body) => {
      if (!attempts++)
        return json(409, { message: 'No se guardó el control.' });
      return json(200, {
        ...detail,
        inspection: {
          ...(body as object),
          version: 1,
          author: owner.user,
          createdAt: detail.createdAt,
        },
      });
    },
  });
  renderAt('/ordenes/order');
  const form = within(
    await screen.findByRole('form', { name: 'Control general del vehículo' }),
  );
  expect(form.getAllByRole('combobox')).toHaveLength(8);
  fireEvent.change(form.getByLabelText('Presión y estado de neumáticos'), {
    target: { value: 'observed' },
  });
  const note = form.getByLabelText('Nota de Presión y estado de neumáticos');
  fireEvent.change(note, { target: { value: 'Presión baja' } });
  fireEvent.change(form.getByLabelText('Observaciones generales'), {
    target: { value: 'Verificar' },
  });
  expect(form.getByText('1/8 revisados')).toBeVisible();
  fireEvent.click(form.getByRole('button', { name: 'Guardar control' }));
  expect(await form.findByRole('alert')).toHaveTextContent('No se guardó');
  expect(note).toHaveValue('Presión baja');
  fireEvent.click(form.getByRole('button', { name: 'Guardar control' }));
  expect(await screen.findByText(/Último control · Dueña Norte/)).toBeVisible();
  expect(
    calls(fetchMock, 'PUT /api/work-orders/order/inspection')[1],
  ).toMatchObject({
    version: 0,
    notes: 'Verificar',
    checks: expect.arrayContaining([
      { key: 'tires', result: 'observed', note: 'Presión baja' },
    ]),
  });
});

it.each([
  ['OWNER', 'DELIVERED'],
  ['RECEPTION', 'RECEIVED'],
  ['MECHANIC', 'RECEIVED'],
])(
  'TS-67 · control de solo lectura para %s en %s sin mecánico',
  async (role, status) => {
    mockApi({
      ...endpoints,
      'GET /api/auth/me': () => json(200, { ...managedSession, role }),
      'GET /api/work-orders/order': () => json(200, { ...detail, status }),
    });
    renderAt('/ordenes/order');
    expect(await screen.findByLabelText('Luces exteriores')).toBeDisabled();
    expect(
      screen.queryByRole('button', { name: 'Guardar control' }),
    ).toBeNull();
  },
);

it('TS-67 · busca en el servidor, vuelve desde la ficha a la lista filtrada y limpia la búsqueda', async () => {
  const page = {
    items: [{ ...detail, vehicle, customer }],
    total: 1,
    counts: { RECEIVED: 1 },
    truncated: false,
  };
  const search = listRoute + '&q=AB+123';
  const fetchMock = mockApi({
    ...endpoints,
    [listRoute]: () => json(200, page),
    [search]: () => json(200, page),
    'GET /api/work-orders/order': () => json(200, detail),
  });
  const router = renderAt('/ordenes?view=list');
  fireEvent.change(
    await screen.findByRole('searchbox', { name: 'Buscar órdenes' }),
    { target: { value: 'AB 123' } },
  );
  fireEvent.click(await screen.findByRole('link', { name: 'OT-0042' }));
  expect(calls(fetchMock, search)).toHaveLength(1);
  await screen.findByRole('heading', { name: /OT-0042 · Fiat Cronos/ });
  const back = screen.getByRole('link', { name: 'Volver a órdenes' });
  expect(back).toHaveAttribute('href', '/ordenes?view=list&q=AB+123');
  fireEvent.click(back);
  expect(await screen.findByRole('table')).toHaveTextContent('Sofía Ríos');
  expect(screen.getByRole('searchbox')).toHaveValue('AB 123');
  fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }));
  expect(router.state.location.search).toBe('?view=list');
  expect(screen.getByRole('searchbox')).toHaveValue('');
});

it('TS-67 · pagina, ordena y ofrece acciones según los permisos en lista', async () => {
  const first = {
    items: [{ ...detail, vehicle, customer }],
    counts: { RECEIVED: 31 },
    total: 31,
    truncated: true,
  };
  vi.stubGlobal('scrollTo', vi.fn());
  const second = listRoute.replace('page=1', 'page=2');
  const fetchMock = mockApi({
    ...endpoints,
    [listRoute]: () => json(200, first),
    [second]: () => json(200, { ...first, truncated: false }),
    [listRoute + '&sort=plate&direction=asc']: () => json(200, first),
  });
  renderAt('/ordenes?view=list');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Página siguiente' }),
  );
  expect(await screen.findByText(/Mostrando 11–11 de 31/)).toBeVisible();
  expect(calls(fetchMock, second)).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Patente' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Más acciones de OT-0042' }),
  );
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.queryByText('Asignar mecánico')).toBeNull();
  expect(dialog.queryByText('Contactar por WhatsApp')).toBeNull();
  expect(dialog.queryByText('Ver y descargar PDF')).toBeNull();
  expect(dialog.getByRole('button', { name: 'Ver orden' })).toHaveClass(
    'secondary',
  );
  expect(dialog.getAllByRole('button')[1]).toHaveTextContent('Cambiar estado');
  fireEvent.click(dialog.getByRole('button', { name: 'Cancelar orden' }));
  expect(screen.getByLabelText('Motivo de la cancelación')).toBeVisible();
});

it('configura estados y controles por taller, protege etapas ocupadas y evita duplicados', async () => {
  const settings = {
    version: 1,
    disabled: [],
    points: [{ key: 'oil', label: 'Aceite' }],
    counts: { IN_DIAGNOSIS: 1 },
  };
  const fetchMock = mockApi({
    'GET /api/auth/me': () => json(200, owner),
    'GET /api/work-orders/settings': () => json(200, settings),
    'PUT /api/work-orders/settings': () =>
      json(200, {
        ...settings,
        version: 2,
        disabled: ['IN_TESTING'],
        points: [{ key: 'new', label: 'Batería' }],
      }),
  });
  renderAt('/configuracion/ordenes');
  expect(
    await screen.findByRole('checkbox', { name: /En diagnóstico/ }),
  ).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: 'En pruebas' }));
  const input = screen.getByLabelText('Nuevo control');
  fireEvent.change(input, { target: { value: ' aceite ' } });
  expect(screen.getByRole('button', { name: 'Agregar' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Quitar Aceite' }));
  const removalDialog = screen.getByRole('dialog', {
    name: '¿Quitar este control?',
  });
  expect(
    within(removalDialog)
      .getAllByRole('button')
      .map((button) => button.textContent),
  ).toEqual(['Quitar control', 'Cancelar']);
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: 'Cancelar',
    }),
  );
  expect(
    screen.getByRole('button', { name: 'Quitar Aceite' }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Quitar Aceite' }));
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: 'Quitar control',
    }),
  );
  expect(
    screen.queryByRole('button', { name: 'Quitar Aceite' }),
  ).not.toBeInTheDocument();
  expect(calls(fetchMock, 'PUT /api/work-orders/settings')).toHaveLength(0);
  fireEvent.change(input, { target: { value: 'Batería' } });
  fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));
  fireEvent.click(
    screen.getByRole('button', { name: 'Guardar configuración' }),
  );
  expect(await screen.findByText('Configuración guardada.')).toBeVisible();
  expect(calls(fetchMock, 'PUT /api/work-orders/settings')).toEqual([
    { version: 1, disabled: ['IN_TESTING'], labels: ['Batería'] },
  ]);
});

it('oculta las etapas desactivadas y usa la plantilla de la orden', async () => {
  const order = {
    ...detail,
    vehicle,
    customer,
    inspectionPoints: [{ key: 'battery', label: 'Batería' }],
    inspectionSummary: { reviewed: 0, total: 1, critical: 0, observed: 0 },
  };
  mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, { ...managedSession, role: 'OWNER' }),
    [boardRoute]: () =>
      json(200, {
        items: [order],
        disabledStatuses: ['IN_TESTING', 'AWAITING_APPROVAL'],
        truncated: false,
      }),
    'GET /api/work-orders/order': () => json(200, order),
  });
  renderAt('/ordenes');
  const card = await screen.findByRole('link', { name: /OT-0042/ });
  expect(card).toHaveTextContent('Control 0/1');
  expect(screen.queryByRole('region', { name: 'En pruebas' })).toBeNull();
  expect(screen.queryByRole('option', { name: 'En pruebas' })).toBeNull();
  expect(screen.queryByText('En aprobación')).toBeNull();
  fireEvent.click(card);
  expect(await screen.findByLabelText('Batería')).toBeEnabled();
  expect(screen.getByText('0/1 revisados')).toBeVisible();
  expect(screen.queryByLabelText('Luces exteriores')).toBeNull();
});

it('vuelve de configurar órdenes a la lista con sus filtros', async () => {
  mockApi({
    ...endpoints,
    'GET /api/auth/me': () =>
      json(200, {
        ...owner,
        permissions: [...owner.permissions, 'workOrders.read'],
      }),
    'GET /api/work-orders/settings': () =>
      json(200, { version: 0, disabled: [], points: [], counts: {} }),
    'GET /api/work-orders?view=list&status=IN_REPAIR&limit=10&page=1': () =>
      json(200, { items: [], truncated: false }),
  });
  const router = renderAt('/ordenes?view=list&status=IN_REPAIR');
  fireEvent.click(
    await screen.findByRole('link', { name: 'Ir a configuración de órdenes' }),
  );
  await screen.findByRole('heading', { name: 'Órdenes', level: 1 });
  fireEvent.click(screen.getByRole('link', { name: 'Volver a órdenes' }));
  await screen.findByRole('button', { name: 'Lista' });
  expect(router.state.location.search).toBe('?view=list&status=IN_REPAIR');
});

it.each(['board', 'list'])(
  'Todas solo ofrece los estados del taller sin duplicados en %s, incluso al actualizar',
  async (view) => {
    desktopViewport();
    const response = {
      items: [],
      truncated: false,
      disabledStatuses: [
        'IN_DIAGNOSIS',
        'IN_TESTING',
        'AWAITING_APPROVAL',
        'READY_FOR_DELIVERY',
      ],
    };
    mockApi({
      ...endpoints,
      [view === 'list' ? listRoute : boardRoute]: () => json(200, response),
    });
    renderAt('/ordenes?view=' + view);
    await screen.findByText('Sin órdenes');
    const filter = within(screen.getByLabelText('Filtrar por estado'));
    const options = () =>
      filter.getAllByRole('option').map((o) => o.textContent);
    const expected = ['Todas', 'Ingresado', 'En reparación'];
    expect(options()).toEqual(expected);
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar órdenes' }));
    expect(options()).toEqual(expected);
    await screen.findByText('Sin órdenes');
    expect(options()).toEqual(expected);
  },
);

it('al volver a un estado desactivado usa Todas y conserva la vista', async () => {
  desktopViewport();
  const response = {
    items: [],
    truncated: false,
    disabledStatuses: ['IN_TESTING'],
  };
  mockApi({
    ...endpoints,
    [listRoute]: () => json(200, response),
    'GET /api/work-orders?view=list&status=IN_TESTING&limit=10&page=1': () =>
      json(200, response),
  });
  const router = renderAt('/ordenes?view=list&status=IN_TESTING');
  await screen.findByText('Sin órdenes');
  expect(router.state.location.search).toBe('?view=list');
  expect(screen.getByLabelText('Filtrar por estado')).toHaveValue('Todas');
  expect(screen.queryByRole('option', { name: 'En pruebas' })).toBeNull();
});

it.each(['board', 'list'])(
  'identifica al cliente y al mecánico en %s con y sin asignación',
  async (view) => {
    const card = { ...detail, vehicle, customer };
    mockApi({
      ...endpoints,
      [view === 'list' ? listRoute : boardRoute]: () =>
        json(200, {
          items: [
            card,
            {
              ...card,
              id: 'other',
              number: 'OT-0043',
              mechanic: { id: 'm1', name: 'Nicolás Sosa' },
            },
          ],
          truncated: false,
        }),
    });
    renderAt('/ordenes?view=' + view);
    const rows = await screen.findAllByRole(
      view === 'board' ? 'article' : 'row',
    );
    const [first, second] = rows.slice(-2);
    expect(first).toHaveTextContent(/Cliente\s*:\s*Sofía Ríos/);
    expect(first).toHaveTextContent(/Mecánico\s*:\s*Sin asignar/);
    expect(second).toHaveTextContent(/Mecánico\s*:\s*Nicolás Sosa/);
    if (view === 'list') {
      expect(within(first).getByText('AB 123 CD')).toHaveClass('vehicle-plate');
      expect(within(first).getByText('Fiat Cronos')).toBeVisible();
    }
  },
);

const editorApi = {
  ...endpoints,
  'GET /api/auth/me': () => json(200, managedSession),
  'GET /api/work-orders/order': () =>
    json(200, { ...detail, editVersion: 4, identityLock: null }),
  'GET /api/work-orders/mechanics': () =>
    json(200, [{ id: 'm1', name: 'Ana' }]),
};
it.each(['Tablero', 'Lista'])(
  'TS-70 · edita desde %s sin cambiar la vista y conserva el borrador ante errores',
  async (view) => {
    let attempts = 0;
    const patch = 'PATCH /api/work-orders/order';
    const mock = mockApi({
      ...editorApi,
      [listRoute]: () =>
        json(200, {
          items: [{ ...detail, customer, vehicle }],
          truncated: false,
        }),
      [boardRoute]: () =>
        json(200, {
          items: [{ ...detail, customer, vehicle }],
          truncated: false,
        }),
      [patch]: () =>
        ++attempts === 1
          ? json(409, { message: 'La orden cambió.' })
          : json(200, { ...detail, mileage: 70100, editVersion: 5 }),
    });
    const router = renderAt('/ordenes');
    fireEvent.click(await screen.findByRole('button', { name: view }));
    const search = router.state.location.search;
    fireEvent.click(
      await screen.findByRole('button', { name: 'Más acciones de OT-0042' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Editar orden' }));
    const mileage = await screen.findByLabelText('Kilometraje de la visita');
    expect(mileage).toHaveValue(69000);
    const dialog = within(screen.getByRole('dialog'));
    const save = dialog.getByRole('button', { name: 'Guardar cambios' });
    expect(save.parentElement?.querySelector('button')).toBe(save);
    fireEvent.change(mileage, { target: { value: '70100' } });
    expect(save).toBeDisabled();
    fireEvent.change(dialog.getByLabelText('Motivo de la modificación'), {
      target: { value: 'Corregir lectura' },
    });
    fireEvent.click(save);
    expect(await dialog.findByRole('alert')).toHaveTextContent(
      'La orden cambió.',
    );
    expect(mileage).toHaveValue(70100);
    fireEvent.click(dialog.getByRole('button', { name: 'Cancelar' }));
    const confirm = within(
      screen.getByRole('dialog', { name: 'Cambios sin guardar' }),
    );
    fireEvent.click(confirm.getByRole('button', { name: 'Seguir editando' }));
    fireEvent.click(save);
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(calls(mock, patch)[1]).toEqual({
      version: 4,
      reason: 'Corregir lectura',
      mileage: 70100,
    });
    expect(router.state.location.search).toBe(search);
    await waitFor(() =>
      expect(
        calls(mock, view === 'Lista' ? listRoute : boardRoute).length,
      ).toBeGreaterThan(1),
    );
  },
);
it('TS-70 · limita la edición en Listo para entregar y muestra el historial', async () => {
  const ready = { ...detail, status: 'READY_FOR_DELIVERY', editVersion: 6 };
  mockApi({
    ...editorApi,
    'GET /api/work-orders/order': () => json(200, ready),
    'PATCH /api/work-orders/order': () =>
      json(200, {
        ...ready,
        editVersion: 7,
        mechanic: { id: 'm1', name: 'Ana' },
      }),
    'GET /api/work-orders/order/history': () =>
      json(200, [
        {
          id: 'edit-7',
          createdAt: detail.createdAt,
          user: owner.user,
          reason: 'Cambio de turno',
          changes: [
            {
              field: 'mechanicId',
              before: null,
              after: 'm1',
              beforeLabel: 'Sin asignar',
              afterLabel: 'Ana',
            },
          ],
        },
      ]),
  });
  renderAt('/ordenes/order');
  fireEvent.click(await screen.findByRole('button', { name: 'Editar orden' }));
  expect(
    await screen.findByLabelText('Kilometraje de la visita'),
  ).toHaveAttribute('readonly');
  expect(screen.queryByRole('button', { name: 'Cambiar cliente' })).toBeNull();
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.change(dialog.getByLabelText('Mecánico responsable'), {
    target: { value: 'm1' },
  });
  fireEvent.change(dialog.getByLabelText('Motivo de la modificación'), {
    target: { value: 'Cambio de turno' },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Guardar cambios' }));
  expect(await screen.findByText('Orden actualizada.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Historial' }));
  expect(await screen.findByText(/Sin asignar → Ana/)).toBeVisible();
  expect(screen.getByText('Cambio de turno')).toBeVisible();
});

it('TS-70 · filtra vehículos por titular y valida las fechas antes de guardar', async () => {
  const patch = 'PATCH /api/work-orders/order';
  const mock = mockApi({
    ...editorApi,
    'GET /api/vehicles?q=AB&byModel=true': () =>
      json(200, [
        { ...vehicle, id: 'other', customerId: 'different', model: 'Otro' },
        { ...vehicle, id: 'next', model: 'Palio' },
      ]),
    [patch]: () => json(200, { ...detail, vehicleId: 'next', editVersion: 5 }),
    'GET /api/vehicles/next': () =>
      json(200, { ...vehicle, id: 'next', model: 'Palio' }),
  });
  renderAt('/ordenes/order');
  fireEvent.click(await screen.findByRole('button', { name: 'Editar orden' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Cambiar vehículo' }),
  );
  const form = within(screen.getByRole('dialog'));
  fireEvent.change(form.getByRole('searchbox', { name: 'Vehículo' }), {
    target: { value: 'AB' },
  });
  const next = await form.findByRole('button', { name: /Palio/ });
  expect(form.queryByText(/Otro/)).toBeNull();
  fireEvent.click(next);
  fireEvent.change(form.getByLabelText('Motivo de la modificación'), {
    target: { value: 'Corregir patente' },
  });
  const delivery = form.getByLabelText('Entrega estimada');
  fireEvent.change(delivery, { target: { value: '2026-12-07T16:00' } });
  const save = form.getByRole('button', { name: 'Guardar cambios' });
  expect(save).toBeDisabled();
  fireEvent.change(delivery, { target: { value: '2026-12-09T16:00' } });
  fireEvent.click(save);
  expect(
    await screen.findByRole('heading', { name: /OT-0042 · Fiat Palio/ }),
  ).toBeVisible();
  expect(calls(mock, patch)[0]).toEqual({
    version: 4,
    reason: 'Corregir patente',
    vehicleId: 'next',
    estimatedDeliveryAt: '2026-12-09T16:00:00-03:00',
  });
});

it.each(['MECHANIC', 'CANCELLED', 'DELIVERED'])(
  'TS-70 · no ofrece editar en %s',
  async (scenario) => {
    mockApi({
      ...editorApi,
      'GET /api/auth/me': () =>
        json(
          200,
          scenario === 'MECHANIC'
            ? {
                ...session,
                role: 'MECHANIC',
                permissions: ['workOrders.read', 'workOrders.diagnose'],
              }
            : managedSession,
        ),
      'GET /api/work-orders/order': () =>
        json(200, {
          ...detail,
          status: scenario === 'MECHANIC' ? 'RECEIVED' : scenario,
        }),
    });
    renderAt('/ordenes/order');
    await screen.findByRole('navigation', { name: 'Secciones de la orden' });
    expect(screen.queryByRole('button', { name: 'Editar orden' })).toBeNull();
  },
);
it('TS-73 · Historial busca fuera de los 30 días y conserva la página al volver de la ficha', async () => {
  desktopViewport();
  vi.stubGlobal('scrollTo', vi.fn());
  const order = {
    ...detail,
    vehicle,
    customer,
    status: 'DELIVERED',
    closedAt: '2020-04-02T02:59:59Z',
    allowedTransitions: [],
  };
  const old = historyRoute.replace('period=30', 'period=all') + '&q=Sof%C3%ADa';
  const page = {
    items: [order],
    total: 20000,
    indicators: { active: 15 },
    counts: { DELIVERED: 20000 },
  };
  mockApi({
    ...endpoints,
    [boardRoute]: () => json(200, { ...page, items: [] }),
    [historyRoute]: () => json(200, { ...page, items: [], total: 0 }),
    [old]: () => json(200, page),
    [old.replace('page=1', 'page=2')]: () => json(200, { ...page, page: 2 }),
    'GET /api/work-orders/order': () => json(200, order),
  });
  const router = renderAt('/ordenes');
  await screen.findByRole('tab', { name: 'Activas (15)' });
  fireEvent.click(screen.getByRole('tab', { name: 'Historial' }));
  await screen.findByText('Sin órdenes');
  expect(screen.queryByRole('button', { name: 'Tablero' })).toBeNull();
  expect(screen.getByLabelText('Fecha de cierre')).toHaveValue('30');
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'Sofía' },
  });
  await screen.findByText(/Mostrando 1–1 de 20.000/);
  expect(screen.getByLabelText('Fecha de cierre')).toHaveValue('all');
  fireEvent.click(screen.getByRole('button', { name: 'Página 2' }));
  await screen.findByText(/Mostrando 11–11 de 20.000/);
  const search = router.state.location.search;
  fireEvent.click(screen.getByRole('link', { name: 'OT-0042' }));
  await screen.findByRole('heading', { name: /OT-0042 · Fiat Cronos/ });
  fireEvent.click(
    await screen.findByRole('link', { name: 'Volver a órdenes' }),
  );
  await screen.findByRole('table');
  expect(router.state.location.search).toBe(search);
  fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }));
  await screen.findByText('Sin órdenes');
  expect(router.state.location.search).toBe('?tab=history');
});
it('TS-73 · corrige la página vacía y aplica estado y cierre personalizado antes de paginar', async () => {
  desktopViewport();
  const empty = { items: [], total: 0, page: 1, counts: {}, truncated: false };
  const filtered =
    'GET /api/work-orders?view=history&status=CANCELLED&period=all&closedFrom=2020-04-01&closedTo=2020-04-03&limit=10&page=1';
  const mock = mockApi({
    ...endpoints,
    [historyRoute.replace('page=1', 'page=99')]: () => json(200, empty),
    [historyRoute]: () => json(200, empty),
    [filtered]: () =>
      json(200, {
        ...empty,
        total: 1,
        items: [
          {
            ...detail,
            vehicle,
            customer,
            allowedTransitions: [],
            status: 'CANCELLED',
            closedAt: '2020-04-02T00:00:00Z',
          },
        ],
      }),
  });
  const router = renderAt('/ordenes?tab=history&page=99');
  await screen.findByText('Sin órdenes');
  expect(router.state.location.search).toBe('?tab=history');
  fireEvent.change(screen.getByLabelText('Filtrar por estado'), {
    target: { value: 'CANCELLED' },
  });
  fireEvent.change(screen.getByLabelText('Fecha de cierre'), {
    target: { value: 'custom' },
  });
  fireEvent.change(screen.getByLabelText('Cierre desde'), {
    target: { value: '2020-04-01' },
  });
  fireEvent.change(screen.getByLabelText('Cierre hasta'), {
    target: { value: '2020-04-03' },
  });
  await screen.findByRole('link', { name: 'OT-0042' });
  expect(calls(mock, filtered)).toHaveLength(1);
  expect(screen.queryByRole('button', { name: /Gestionar estado/ })).toBeNull();
  expect(router.state.location.search).toContain('period=custom');
});

it.each([
  { desktop: true, nativeShare: false },
  { desktop: false, nativeShare: true },
  { desktop: false, nativeShare: false },
])(
  'TS-71 · comparte el PDF elegido (escritorio $desktop, compartir nativo $nativeShare)',
  async ({ desktop, nativeShare }) => {
    localStorage.removeItem(
      'receipt.checklist.' +
        billingSession.workshop.id +
        '.' +
        billingSession.user.id,
    );
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: desktop && query === '(min-width: 900px)',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const share = vi
      .fn<(data: ShareData) => Promise<void>>()
      .mockResolvedValue(undefined);
    vi.stubGlobal(
      'navigator',
      Object.create(navigator, {
        share: { value: nativeShare ? share : undefined },
        canShare: { value: nativeShare ? () => true : undefined },
      }),
    );
    vi.stubGlobal(
      'URL',
      Object.assign(class extends URL {}, {
        createObjectURL: () => 'blob:ts71',
        revokeObjectURL: vi.fn(),
      }),
    );
    const pdf = () =>
      new Response('%PDF-1.7', {
        headers: { 'Content-Type': 'application/pdf' },
      });
    const path = 'GET /api/work-orders/order/payments/payment/receipt';
    const mock = mockApi({
      ...endpoints,
      'GET /api/auth/me': () => json(200, billingSession),
      'GET /api/work-orders/order': () => json(200, detail),
      'GET /api/work-orders/order/billing': () =>
        json(200, {
          ...settledBilling,
          contact: {
            number: 'OT-0042',
            receivedAt: '2026-12-09T01:30:00.000Z',
            customer: { name: 'Ana', phone: '3515551234' },
            vehicle: { brand: 'Fiat', model: 'Cronos', plate: 'AB123CD' },
          },
          payments: [
            {
              ...originalPayment,
              receiptNumber: 'COB-000123',
              hasChecklist: true,
            },
          ],
        }),
      [path]: pdf,
      [path + '?checklist=true']: pdf,
    });
    renderAt('/ordenes/order');
    await openBilling();
    const receiptButton = await screen.findByRole('button', {
      name: 'Comprobante',
    });
    expect(receiptButton).toHaveClass('billing-strong');
    fireEvent.click(receiptButton);
    const toggle = await screen.findByRole('switch', {
      name: 'Incluir el checklist de la orden en el PDF',
    });
    expect(toggle).toBeChecked();
    const download = { name: 'Descargar comprobante-COB-000123.pdf' };
    await screen.findByRole('link', download);
    fireEvent.click(toggle);
    expect(await screen.findByRole('link', download)).toHaveAttribute(
      'download',
      'comprobante-COB-000123.pdf',
    );
    expect(calls(mock, path + '?checklist=true')).toHaveLength(1);
    expect(calls(mock, path)).toHaveLength(1);
    expect(screen.getByText('Mensaje preparado')).toBeVisible();
    const prepared = screen.getByText(/ingresó a nuestro taller/).textContent;
    expect(prepared).toContain(
      'Tu Fiat Cronos patente AB123CD ingresó a nuestro taller el 08/12/2026.',
    );
    expect(prepared).not.toContain('OT-0042');
    expect(prepared).not.toContain('COB-000123');
    if (desktop) {
      expect(
        screen.getByRole('link', { name: 'Ver comprobante-COB-000123.pdf' }),
      ).toHaveAttribute('target', '_blank');
      const link = screen.getByRole('link', { name: 'Abrir WhatsApp' });
      const actions = link.parentElement!;
      expect(actions).toHaveClass('billing-confirm-actions');
      expect(Array.from(actions.children)).toEqual([
        link,
        within(actions).getByRole('button', { name: 'Cancelar' }),
      ]);
      const url = new URL(link.getAttribute('href')!);
      expect(url.pathname).toBe('/5493515551234');
      expect(url.searchParams.get('text')).toBe(prepared);
      expect(url.searchParams.get('text')).toContain('completamente abonado');
      expect(url.searchParams.get('text')).toContain(
        'Fiat Cronos patente AB123CD',
      );
      expect(screen.getByLabelText(/Teléfono para WhatsApp/)).toHaveValue(
        '3515551234',
      );
      const note = screen.getByText(
        /primero descargá el PDF y después adjuntalo manualmente/,
      );
      expect(note).toBeVisible();
      const alert = note.closest<HTMLElement>('.alert-info')!;
      expect(within(alert).getByTestId('InfoOutlinedIcon')).toBeVisible();
    } else {
      expect(
        screen.queryByRole('link', { name: 'Ver comprobante-COB-000123.pdf' }),
      ).toBeNull();
      fireEvent.click(
        screen.getByRole('button', { name: 'Ver comprobante-COB-000123.pdf' }),
      );
      expect(screen.getByTitle('Vista previa del comprobante')).toBeVisible();
      expect(screen.queryByRole('link', { name: 'Abrir WhatsApp' })).toBeNull();
      expect(screen.queryByLabelText(/Teléfono para WhatsApp/)).toBeNull();
      expect(
        screen.queryByText(
          /primero descargá el PDF y después adjuntalo manualmente/,
        ),
      ).toBeNull();
      if (nativeShare) {
        fireEvent.click(screen.getByRole('button', { name: 'Compartir PDF' }));
        expect(share).toHaveBeenCalledWith({
          files: [
            expect.objectContaining({
              name: 'comprobante-COB-000123.pdf',
              type: 'application/pdf',
            }),
          ],
          text: prepared,
        });
        expect(share.mock.calls[0][0].text).toContain(
          'Fiat Cronos patente AB123CD',
        );
      } else {
        expect(
          screen.queryByRole('button', { name: 'Compartir PDF' }),
        ).toBeNull();
        expect(
          screen.queryByText('Descargá el PDF para compartirlo manualmente.'),
        ).toBeNull();
      }
    }
    expect(calls(mock, 'POST /api/work-orders/order/payments')).toHaveLength(0);
    fireEvent.click(toggle);
  },
);

it('TS-78 · ofrece los estados posteriores desde Más acciones en el resumen', async () => {
  const order = {
    ...detail,
    allowedTransitions: [
      'IN_DIAGNOSIS',
      'IN_REPAIR',
      'READY_FOR_DELIVERY',
      'DELIVERED',
      'CANCELLED',
    ],
  };
  const mock = mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, managedSession),
    'GET /api/work-orders/order': () => json(200, order),
    'POST /api/work-orders/order/status': () =>
      json(200, {
        ...order,
        status: 'IN_REPAIR',
        statusVersion: 1,
      }),
  });
  renderAt('/ordenes/order');
  const finish = await screen.findByRole('button', { name: 'Finalizar orden' });
  const cancel = screen.getByRole('button', { name: 'Cancelar orden' });
  expect(
    screen.queryByRole('button', { name: 'Registrar entrega' }),
  ).toBeNull();
  expect(
    finish.compareDocumentPosition(cancel) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Cambiar estado' })).toBeNull();
  expect(screen.queryByRole('link', { name: '+ NUEVO INGRESO' })).toBeNull();
  const more = screen.getByRole('button', { name: 'Más acciones' });
  expect(more).toHaveTextContent(/^•••$/);
  fireEvent.click(more);
  const menu = screen.getByRole('dialog', { name: 'Más acciones' });
  expect(menu).toHaveClass('workspace-modal-docked');
  expect(
    within(menu).queryByRole('button', { name: 'Finalizar orden' }),
  ).toBeNull();
  fireEvent.click(within(menu).getByRole('button', { name: 'Cambiar estado' }));
  fireEvent.change(screen.getByLabelText('Próximo estado'), {
    target: { value: 'IN_REPAIR' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar estado' }));
  await screen.findByText('Estado actualizado a En reparación.');
  expect(calls(mock, 'POST /api/work-orders/order/status')).toEqual([
    {
      expectedStatus: 'RECEIVED',
      expectedStatusVersion: 0,
      status: 'IN_REPAIR',
      note: null,
    },
  ]);
});

it.each([false, true])(
  'TS-78 · muestra iconos directos en historial (escritorio %s) respetando el acceso a PDF',
  async (desktop) => {
    if (desktop) desktopViewport();
    const order = {
      ...detail,
      vehicle,
      customer,
      status: 'DELIVERED',
      allowedTransitions: [],
    };
    mockApi({
      ...endpoints,
      'GET /api/auth/me': () => json(200, billingSession),
      'GET /api/work-orders/order': () => json(200, order),
      'GET /api/work-orders/order/billing': () => json(200, emptyBilling),
      [historyRoute]: () =>
        json(200, {
          items: [order],
          total: 1,
          page: 1,
          counts: {},
        }),
    });
    const router = renderAt('/ordenes?tab=history');
    const view = await screen.findByRole('button', {
      name: 'Ver orden OT-0042',
    });
    const pdf = screen.getByRole('button', {
      name: 'Ver y descargar PDF OT-0042',
    });
    expect(view).toHaveClass('ot-history-action');
    expect(pdf).toHaveClass('ot-history-action');
    expect(
      screen.queryByRole('button', { name: 'Más acciones de OT-0042' }),
    ).toBeNull();
    fireEvent.click(pdf);
    const dialog = screen.getByRole('dialog', {
      name: 'Documentos PDF · OT-0042',
    });
    expect(
      await within(dialog).findByText(
        'Todavía no hay documentos PDF vinculados a esta orden.',
      ),
    ).toBeVisible();
    expect(within(dialog).queryByText('Contactar por WhatsApp')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }));
    fireEvent.click(view);
    await screen.findByRole('heading', { name: /OT-0042 · Fiat Cronos/ });
    expect(router.state.location.pathname).toBe('/ordenes/order');
    fireEvent.click(screen.getByRole('link', { name: 'Volver a órdenes' }));
    await screen.findByRole('button', { name: 'Ver orden OT-0042' });
    expect(router.state.location.search).toBe('?tab=history');
  },
);

it('oculta el icono PDF del historial si el usuario no tiene permisos para los documentos', async () => {
  mockApi({
    ...endpoints,
    [historyRoute]: () =>
      json(200, {
        items: [
          {
            ...detail,
            vehicle,
            customer,
            status: 'DELIVERED',
            allowedTransitions: [],
          },
        ],
        total: 1,
        page: 1,
        counts: {},
      }),
  });
  renderAt('/ordenes?tab=history');
  const view = await screen.findByRole('button', { name: 'Ver orden OT-0042' });
  expect(view).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Ver y descargar PDF OT-0042' }),
  ).toBeNull();
});

it('TS-78 · abre directamente el selector desde el menú de acciones del tablero', async () => {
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
            allowedTransitions: ['IN_DIAGNOSIS', 'DELIVERED', 'CANCELLED'],
          },
        ],
        truncated: false,
      }),
  });
  renderAt('/ordenes');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Más acciones de OT-0042' }),
  );
  const menu = within(screen.getByRole('dialog'));
  expect(
    menu
      .getAllByRole('button')
      .slice(1, 3)
      .map((button) => button.textContent),
  ).toEqual(['Cambiar estado', 'Asignar mecánico']);
  expect(menu.getByRole('button', { name: 'Ver orden' })).toHaveClass(
    'secondary',
  );
  expect(menu.getByRole('button', { name: 'Finalizar orden' })).toBeVisible();
  fireEvent.click(menu.getByRole('button', { name: 'Cambiar estado' }));
  const selector = within(
    screen.getByRole('dialog', { name: 'Estado de OT-0042' }),
  );
  const combo = selector.getByRole('combobox', { name: 'Próximo estado' });
  expect(combo).toBeVisible();
  expect(combo.tagName).toBe('SELECT');
  fireEvent.change(combo, { target: { value: 'DELIVERED' } });
  expect(combo).toHaveValue('DELIVERED');
  expect(
    selector.queryByRole('button', { name: 'Finalizar orden' }),
  ).toBeNull();
  expect(selector.queryByRole('button', { name: 'Cambiar estado' })).toBeNull();
  fireEvent.click(selector.getByRole('button', { name: 'Volver' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('TS-78 · abre Nuevo ingreso en Inicio desde ambos accesos y lleva a la OT al guardar', async () => {
  const mock = mockApi({
    ...endpoints,
    'GET /api/dashboard/indicators': () =>
      json(200, { vehiclesInWorkshop: 0, workOrdersByStatus: [] }),
    'POST /api/work-orders': () => json(201, available),
  });
  localStorage.setItem('onboarding.v1.w1.u1', 'done');
  const router = renderAt('/');
  await screen.findByRole('heading', { name: 'Hoy en el taller.' });
  const triggers = screen.getAllByRole('button', { name: '+ NUEVO INGRESO' });
  expect(triggers).toHaveLength(2);
  for (const trigger of triggers) {
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Nuevo ingreso' });
    expect(dialog).toHaveClass(
      'workspace-modal-docked',
      'workspace-modal-wide',
    );
    expect(router.state.location.pathname).toBe('/');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  }
  fireEvent.click(triggers[1]);
  const dialog = within(screen.getByRole('dialog', { name: 'Nuevo ingreso' }));
  fireEvent.change(dialog.getByRole('combobox', { name: 'Cliente' }), {
    target: { value: 'Sofía' },
  });
  fireEvent.click(
    await dialog.findByRole('option', { name: 'Sofía Ríos · 351 555 1234' }),
  );
  fireEvent.change(dialog.getByRole('combobox', { name: 'Vehículo' }), {
    target: { value: 'AB123CD' },
  });
  fireEvent.click(
    await dialog.findByRole('option', { name: /Fiat Cronos · AB 123 CD/ }),
  );
  fillReception();
  fireEvent.click(dialog.getByRole('button', { name: 'Confirmar ingreso' }));
  await screen.findByText('Ingreso registrado. La orden quedó en Ingresado.');
  expect(router.state.location.pathname).toBe('/ordenes/order');
  expect(calls(mock, 'POST /api/work-orders')).toHaveLength(1);
});

it('TS-78 · Finalizar orden desde el resumen confirma directamente Entregado', async () => {
  const order: WorkOrderDetail = {
    ...detail,
    allowedTransitions: ['READY_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'],
  };
  const mock = mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, managedSession),
    'GET /api/work-orders/order': () => json(200, order),
    'POST /api/work-orders/order/status': () =>
      json(200, {
        ...order,
        status: 'DELIVERED',
        statusVersion: 1,
        allowedTransitions: [],
      }),
  });
  renderAt('/ordenes/order');
  const finish = await screen.findByRole('button', { name: 'Finalizar orden' });
  expect(
    screen.queryByRole('button', { name: 'Registrar entrega' }),
  ).toBeNull();
  fireEvent.click(finish);
  const dialog = screen.getByRole('dialog', { name: 'Confirmar finalización' });
  expect(within(dialog).getByText('Entregado')).toBeVisible();
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Confirmar finalización' }),
  );
  await screen.findByText('Estado actualizado a Entregado.');
  expect(calls(mock, 'POST /api/work-orders/order/status')).toEqual([
    {
      expectedStatus: 'RECEIVED',
      expectedStatusVersion: 0,
      status: 'DELIVERED',
      note: null,
    },
  ]);
});

it('protege el borrador de recepción al navegar entre secciones y guarda antes de salir', async () => {
  const fetchMock = mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, { ...managedSession, role: 'OWNER' }),
    'GET /api/work-orders/order': () => json(200, detail),
    'PUT /api/work-orders/order/reception': (body) =>
      json(200, { ...detail, ...(body as object) }),
  });
  renderAt('/ordenes/order');
  fireEvent.click(await screen.findByRole('button', { name: 'Recepción' }));
  fireEvent.change(screen.getByLabelText('Daños y accesorios'), {
    target: { value: 'Rayón' },
  });
  press('Resumen');
  let confirm = within(
    screen.getByRole('dialog', { name: 'Cambios sin guardar' }),
  );
  fireEvent.click(confirm.getByRole('button', { name: 'Seguir editando' }));
  expect(screen.getByLabelText('Daños y accesorios')).toHaveValue('Rayón');
  press('Resumen');
  confirm = within(screen.getByRole('dialog', { name: 'Cambios sin guardar' }));
  fireEvent.click(confirm.getByRole('button', { name: 'Guardar' }));
  expect(
    await screen.findByRole('heading', { name: 'Estado operativo' }),
  ).toBeVisible();
  expect(
    calls(fetchMock, 'PUT /api/work-orders/order/reception')[0],
  ).toMatchObject({ damages: 'Rayón' });
});

it('mantiene el control general al seguir editando y permite descartar al volver a órdenes', async () => {
  mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, { ...managedSession, role: 'OWNER' }),
    'GET /api/work-orders/order': () => json(200, detail),
  });
  const router = renderAt('/ordenes/order');
  const notes = await screen.findByLabelText('Observaciones generales');
  fireEvent.change(notes, { target: { value: 'Revisar frenos' } });
  fireEvent.click(screen.getByRole('link', { name: 'Volver a órdenes' }));
  let dialog = within(
    screen.getByRole('dialog', { name: 'Cambios sin guardar' }),
  );
  fireEvent.click(dialog.getByRole('button', { name: 'Seguir editando' }));
  expect(notes).toHaveValue('Revisar frenos');
  expect(router.state.location.pathname).toBe('/ordenes/order');
  fireEvent.click(screen.getByRole('link', { name: 'Volver a órdenes' }));
  dialog = within(screen.getByRole('dialog', { name: 'Cambios sin guardar' }));
  fireEvent.click(dialog.getByRole('button', { name: 'Descartar cambios' }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/ordenes'));
});

it('guarda el control general antes de volver a órdenes', async () => {
  const fetchMock = mockApi({
    ...endpoints,
    'GET /api/auth/me': () => json(200, { ...managedSession, role: 'OWNER' }),
    'GET /api/work-orders/order': () => json(200, detail),
    'PUT /api/work-orders/order/inspection': (body) =>
      json(200, {
        ...detail,
        inspection: {
          ...(body as object),
          version: 1,
          author: owner.user,
          createdAt: detail.createdAt,
        },
      }),
  });
  const router = renderAt('/ordenes/order');
  fireEvent.change(await screen.findByLabelText('Observaciones generales'), {
    target: { value: 'Revisión realizada' },
  });
  fireEvent.click(screen.getByRole('link', { name: 'Volver a órdenes' }));
  const dialog = within(
    screen.getByRole('dialog', { name: 'Cambios sin guardar' }),
  );
  fireEvent.click(dialog.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/ordenes'));
  expect(
    calls(fetchMock, 'PUT /api/work-orders/order/inspection')[0],
  ).toMatchObject({
    notes: 'Revisión realizada',
  });
});

it('muestra los vehículos del cliente sin buscar y limpia la selección al cambiar de cliente', async () => {
  const other = { ...customer, id: 'other', name: 'Juan Pérez' };
  const otherVehicle = {
    ...vehicle,
    id: 'other-car',
    customerId: other.id,
    plate: 'AC456EF',
  };
  const mock = mockApi({
    ...endpoints,
    'GET /api/customers?q=Juan': () => json(200, [other]),
    'GET /api/customers/other/vehicles': () => json(200, [otherVehicle]),
  });
  renderAt('/ordenes/nueva');
  fireEvent.change(await screen.findByRole('combobox', { name: 'Cliente' }), {
    target: { value: 'Sofía' },
  });
  fireEvent.click(await screen.findByRole('option', { name: /Sofía Ríos/ }));
  await waitFor(() =>
    expect(calls(mock, 'GET /api/customers/client/vehicles')).toHaveLength(1),
  );
  fireEvent.focus(screen.getByRole('combobox', { name: 'Vehículo' }));
  fireEvent.click(await screen.findByRole('option', { name: /AB 123 CD/ }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Cliente' }), {
    target: { value: 'Juan' },
  });
  fireEvent.click(await screen.findByRole('option', { name: /Juan Pérez/ }));
  const field = screen.getByRole('combobox', { name: 'Vehículo' });
  expect(field).toHaveValue('');
  fireEvent.focus(field);
  expect(
    await screen.findByRole('option', { name: /AC 456 EF/ }),
  ).toBeVisible();
  expect(screen.queryByRole('option', { name: /AB 123 CD/ })).toBeNull();
});

it('prefills the vehicle owner and uses both records when confirming the intake', async () => {
  let finishOwner!: (response: Response) => void;
  const pendingOwner = new Promise<Response>((resolve) => {
    finishOwner = resolve;
  });
  const mock = mockApi({
    ...endpoints,
    'GET /api/customers/client': () => pendingOwner,
    'POST /api/work-orders': () => json(201, available),
  });
  renderAt('/ordenes/nueva');
  const search = await screen.findByRole('searchbox', { name: 'Vehículo' });
  fireEvent.change(search, { target: { value: 'AB123CD' } });
  fireEvent.click(
    await screen.findByRole('button', { name: /Fiat Cronos · AB 123 CD/ }),
  );
  const confirm = screen.getByRole('button', { name: 'Confirmar ingreso' });
  expect(confirm).toBeDisabled();
  expect(screen.getByText('Cargando titular del vehículo…')).toBeVisible();
  finishOwner(json(200, customer));
  await waitFor(() =>
    expect(screen.getByRole('combobox', { name: 'Cliente' })).toHaveValue(
      'Sofía Ríos',
    ),
  );
  expect(screen.getByLabelText('Teléfono de contacto')).toHaveValue(
    customer.phone,
  );
  fillReception();
  fireEvent.click(confirm);
  expect(calls(mock, 'POST /api/work-orders')[0]).toMatchObject({
    customerId: customer.id,
    vehicleId: vehicle.id,
  });
});
