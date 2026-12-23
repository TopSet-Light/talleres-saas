import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { calls, json, mockApi, owner, renderAt } from '../../../test-utils';
import type { WorkOrderDetail } from '../../work-orders/api/work-orders';
import type { Estimate } from '../api/estimates';

const customer = {
  id: 'c1',
  name: 'Ana Pérez',
  phone: '3515550123',
  email: null,
  active: true,
  type: 'INDIVIDUAL',
};
const vehicle = {
  id: 'v1',
  customerId: customer.id,
  active: true,
  plate: 'AB123CD',
  brand: 'Fiat',
  model: 'Cronos',
  year: 2024,
  vin: null,
  mileage: 45_000,
};
const issuedAt = '2026-12-10T15:00:00.000Z';

const sent: Estimate = {
  id: 'e1',
  number: 'PRE-0001',
  status: 'SENT',
  customer,
  contact: null,
  vehicle,
  vehicleBrand: null,
  vehicleModel: null,
  vehicleYear: null,
  vehiclePlate: null,
  vehicleDescription: null,
  validUntil: '2099-12-20',
  sentAt: issuedAt,
  updatedAt: issuedAt,
  subtotal: '1000.00',
  discountAmount: '0.00',
  total: '1000.00',
  items: [
    {
      id: 'i1',
      type: 'PART',
      code: null,
      description: 'Filtro',
      quantity: '1',
      unitPrice: '1000.00',
      amount: '1000.00',
    },
  ],
  discount: null,
  terms: null,
  notes: null,
  version: 2,
  acceptedAt: null,
  acceptedVersion: null,
  rejectedAt: null,
  rejectionReason: null,
  convertedAt: null,
  workOrder: null,
  sourceWorkOrder: null,
};
const accepted: Estimate = {
  ...sent,
  status: 'ACCEPTED',
  acceptedAt: issuedAt,
  acceptedVersion: 2,
};
const order: WorkOrderDetail = {
  id: 'o1',
  number: 'OT-0001',
  status: 'RECEIVED',
  statusVersion: 1,
  customerId: customer.id,
  vehicleId: vehicle.id,
  createdById: 'u1',
  receivedAt: issuedAt,
  mileage: 45_000,
  reportedIssue: 'Se siente un golpeteo',
  createdAt: issuedAt,
  estimatedDeliveryAt: null,
  fuelLevel: null,
  damages: null,
  belongings: null,
  diagnosis: 'Filtro deteriorado',
  technicalNotes: null,
  diagnosisBy: null,
  diagnosisAt: null,
  mechanic: null,
  statusChangedAt: issuedAt,
  finishedAt: null,
  deliveredAt: null,
  cancelledAt: null,
  receptionUpdatedAt: null,
  photos: [],
  items: [],
  allowedTransitions: [],
};
const quotePath = '/presupuestos/e1';
const quoteApi = '/api/estimates/e1';
const orderApi = '/api/work-orders/o1';
const me = (
  permissions = [
    'estimates.manage',
    'workOrders.open',
    'workOrders.read',
    'customers.read',
  ],
) => json(200, { ...owner, permissions });
const linkedRecords = {
  'GET /api/customers/c1': () => json(200, customer),
  'GET /api/vehicles/v1': () => json(200, vehicle),
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openAction(label: string, title = label) {
  fireEvent.click(await screen.findByRole('button', { name: label }));
  return within(await screen.findByRole('dialog', { name: title }));
}

test('un error al enviar conserva el borrador y permite confirmar de nuevo', async () => {
  const draft = { ...sent, status: 'DRAFT', version: null, sentAt: null };
  let fail = true;
  const fetchMock = mockApi({
    'GET /api/auth/me': () => me(),
    ['GET ' + quoteApi]: () => json(200, draft),
    ['POST ' + quoteApi + '/send']: () => {
      if (!fail) return json(200, sent);
      fail = false;
      return json(503, { message: 'No pudimos guardar la emisión.' });
    },
  });
  renderAt(quotePath);
  const dialog = await openAction('Marcar como enviado');
  expect(dialog.getByText(/se guarda una copia/i)).toBeVisible();
  expect(calls(fetchMock, 'POST ' + quoteApi + '/send')).toHaveLength(0);
  fireEvent.click(dialog.getByRole('button', { name: 'Confirmar envío' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent(
    'No pudimos guardar la emisión',
  );
  expect(screen.getByText('Borrador', { exact: true })).toBeVisible();
  fireEvent.click(dialog.getByRole('button', { name: 'Confirmar envío' }));
  expect(
    await screen.findByText('Presupuesto marcado como enviado.'),
  ).toBeVisible();
  expect(calls(fetchMock, 'POST ' + quoteApi + '/send')).toHaveLength(2);
});

test('acepta la versión que se confirmó y exige actualizar antes de aceptar una versión nueva', async () => {
  let current = sent;
  const fetchMock = mockApi({
    'GET /api/auth/me': () => me(),
    ['GET ' + quoteApi]: () => json(200, current),
    ['POST ' + quoteApi + '/accept']: (body) => {
      if ((body as { version: number }).version === 2) {
        current = { ...sent, version: 3 };
        return json(409, {
          code: 'ESTIMATE_VERSION_MISMATCH',
          message: 'Ya hay otra versión emitida.',
        });
      }
      return json(200, { ...accepted, version: 3, acceptedVersion: 3 });
    },
  });
  renderAt(quotePath);
  const firstDialog = await openAction('Registrar aceptación');
  fireEvent.click(
    firstDialog.getByRole('button', { name: 'Confirmar aceptación' }),
  );
  expect(await firstDialog.findByRole('alert')).toHaveTextContent(
    'Ya hay otra versión emitida',
  );
  expect(screen.getByText('Enviado', { exact: true })).toBeVisible();
  fireEvent.click(
    firstDialog.getByRole('button', { name: 'Actualizar ficha' }),
  );
  const latestDialog = await openAction('Registrar aceptación');
  expect(calls(fetchMock, 'POST ' + quoteApi + '/accept')).toEqual([
    { version: 2 },
  ]);
  expect(latestDialog.getByText('PRE-0001 · Versión 3')).toBeVisible();
  fireEvent.click(
    latestDialog.getByRole('button', { name: 'Confirmar aceptación' }),
  );
  expect(
    await screen.findByRole('heading', { name: 'Aceptado por el cliente' }),
  ).toBeVisible();
  expect(
    screen.getByText('Versión aceptada').nextElementSibling,
  ).toHaveTextContent('3');
  expect(
    screen.queryByRole('button', { name: 'Registrar aceptación' }),
  ).toBeNull();
  expect(screen.getByRole('link', { name: 'Ver PDF' })).toHaveAttribute(
    'href',
    quotePath + '/pdf',
  );
  expect(calls(fetchMock, 'POST ' + quoteApi + '/accept')).toEqual([
    { version: 2 },
    { version: 3 },
  ]);
});

test('un presupuesto vencido permite rechazar y conserva el motivo si la API falla', async () => {
  const expired = { ...sent, validUntil: '2000-01-01' };
  let fail = true;
  const fetchMock = mockApi({
    'GET /api/auth/me': () => me(),
    ['GET ' + quoteApi]: () => json(200, expired),
    ['POST ' + quoteApi + '/reject']: (body) => {
      if (fail) {
        fail = false;
        return json(503, { message: 'Intentá de nuevo.' });
      }
      return json(200, {
        ...expired,
        status: 'REJECTED',
        rejectedAt: issuedAt,
        rejectionReason: (body as { reason: string }).reason,
      });
    },
  });
  renderAt(quotePath);
  const dialog = await openAction('Registrar rechazo');
  expect(
    screen.queryByRole('button', { name: 'Registrar aceptación' }),
  ).toBeNull();
  fireEvent.change(dialog.getByLabelText('Motivo del rechazo (opcional)'), {
    target: { value: 'Cliente pospuso el arreglo.' },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Confirmar rechazo' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent(
    'Intentá de nuevo',
  );
  expect(dialog.getByLabelText('Motivo del rechazo (opcional)')).toHaveValue(
    'Cliente pospuso el arreglo.',
  );
  expect(screen.getByText('Enviado', { exact: true })).toBeVisible();
  fireEvent.click(dialog.getByRole('button', { name: 'Confirmar rechazo' }));
  expect(
    await screen.findByRole('heading', { name: 'Rechazado por el cliente' }),
  ).toBeVisible();
  expect(screen.getByText('Cliente pospuso el arreglo.')).toBeVisible();
  expect(calls(fetchMock, 'POST ' + quoteApi + '/reject')).toEqual([
    { reason: 'Cliente pospuso el arreglo.' },
    { reason: 'Cliente pospuso el arreglo.' },
  ]);
  expect(screen.queryByRole('button', { name: 'Convertir en OT' })).toBeNull();
});

test('convierte con los datos vinculados, conserva el ingreso tras un error y permite volver desde la OT', async () => {
  const linked = { id: accepted.id, number: accepted.number };
  let current = accepted;
  let fail = true;
  const fetchMock = mockApi({
    'GET /api/auth/me': () => me(),
    ['GET ' + quoteApi]: () => json(200, current),
    ['GET ' + orderApi]: () => json(200, { ...order, estimate: linked }),
    ['POST ' + quoteApi + '/work-order']: () => {
      if (fail) {
        fail = false;
        return json(409, { message: 'Revisá los datos de ingreso.' });
      }
      current = {
        ...accepted,
        workOrder: { id: order.id, number: order.number, status: order.status },
        convertedAt: issuedAt,
      };
      return json(201, { ...order, estimate: linked });
    },
    ...linkedRecords,
  });
  const router = renderAt(quotePath);
  const dialog = await openAction('Convertir en OT', 'Convertir en orden');
  expect(dialog.getByLabelText('Cliente vinculado')).toHaveAttribute(
    'readonly',
  );
  expect(dialog.getByLabelText('Vehículo vinculado')).toHaveAttribute(
    'readonly',
  );
  fireEvent.change(dialog.getByLabelText('Kilometraje de la visita'), {
    target: { value: '45000' },
  });
  fireEvent.change(dialog.getByLabelText('Motivo del ingreso'), {
    target: { value: 'Cambio de filtro' },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Crear orden' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent(
    'Revisá los datos de ingreso',
  );
  expect(dialog.getByLabelText('Motivo del ingreso')).toHaveValue(
    'Cambio de filtro',
  );
  expect(
    screen.getByRole('heading', { name: 'Aceptado por el cliente' }),
  ).toBeVisible();
  fireEvent.click(dialog.getByRole('button', { name: 'Crear orden' }));
  let orderLink = await screen.findByRole('link', { name: 'Ver OT-0001' });
  expect(screen.getByRole('status')).toHaveTextContent(
    'Orden de trabajo OT-0001 vinculada.',
  );
  expect(calls(fetchMock, 'POST ' + quoteApi + '/work-order')[1]).toEqual(
    expect.objectContaining({
      customerId: customer.id,
      vehicleId: vehicle.id,
      mileage: 45_000,
      reportedIssue: 'Cambio de filtro',
    }),
  );
  expect(screen.queryByRole('button', { name: 'Convertir en OT' })).toBeNull();
  for (let visit = 0; visit < 2; visit++) {
    fireEvent.click(orderLink);
    fireEvent.click(
      await screen.findByRole('link', { name: 'Ver cotización original' }),
    );
    orderLink = await screen.findByRole('link', { name: 'Ver OT-0001' });
    expect(orderLink).toBeVisible();
    expect(router.state.location.pathname).toBe(quotePath);
    expect(screen.queryByRole('button', { name: 'Cerrar aviso' })).toBeNull();
    expect(
      screen.queryByText('Orden de trabajo OT-0001 vinculada.'),
    ).toBeNull();
  }
});

test.each([
  ['Fiat Cronos', '', ''],
  ['Fiat Cronos · AB123CD', '', 'AB123CD'],
  [null, '', 'AC123DE'],
])(
  'precarga el vehículo de una cotización con descripción %s',
  async (description, model, plate) => {
    const data = {
      ...accepted,
      vehicle: null,
      vehicleDescription: description,
      vehiclePlate: description ? null : plate,
    };
    mockApi({
      'GET /api/auth/me': () => me(),
      ['GET ' + quoteApi]: () => json(200, data),
    });
    renderAt(quotePath);
    const dialog = await openAction('Convertir en OT', 'Convertir en orden');
    expect(dialog.getByLabelText('Patente')).toHaveValue(plate);
    expect(dialog.getByLabelText('Modelo')).toHaveValue(model);
    expect(
      dialog.getByRole('button', { name: 'Elegir vehículo existente' }),
    ).toBeEnabled();
  },
);

test('permite registrar cliente y vehículo al convertir una cotización de contacto', async () => {
  const quote = {
    ...accepted,
    customer: null,
    contact: { name: 'Ana Pérez', phone: '3515550123', email: null },
    vehicle: null,
    vehicleDescription: null,
    vehicleBrand: 'Fiat',
    vehicleModel: 'Cronos',
    vehicleYear: 2023,
    vehiclePlate: 'AC123DE',
  };
  const fetchMock = mockApi({
    'GET /api/auth/me': () => me(),
    ['GET ' + quoteApi]: () => json(200, quote),
    ['POST ' + quoteApi + '/work-order']: () => json(201, order),
  });
  renderAt(quotePath);
  const dialog = await openAction('Convertir en OT', 'Convertir en orden');
  expect(dialog.getByLabelText('Nombre', { exact: false })).toHaveValue(
    'Ana Pérez',
  );
  expect(dialog.getByLabelText('Patente')).toHaveValue('AC123DE');
  expect(dialog.getByLabelText('Marca')).toHaveValue('Fiat');
  expect(dialog.getByLabelText('Modelo')).toHaveValue('Cronos');
  expect(dialog.getByLabelText('Año')).toHaveValue('2023');
  fireEvent.change(dialog.getByLabelText('Kilometraje de la visita'), {
    target: { value: '30' },
  });
  fireEvent.change(dialog.getByLabelText('Motivo del ingreso'), {
    target: { value: 'Revisión inicial' },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Crear orden' }));
  expect(
    await screen.findByRole('link', { name: 'Ver OT-0001' }),
  ).toBeVisible();
  expect(calls(fetchMock, 'POST ' + quoteApi + '/work-order')[0]).toEqual(
    expect.objectContaining({
      customer: {
        name: 'Ana Pérez',
        phone: '3515550123',
        email: null,
        taxId: null,
      },
      vehicle: {
        model: 'Cronos',
        brand: 'Fiat',
        plate: 'AC123DE',
        year: 2023,
        vin: null,
      },
    }),
  );
});

test('inicia el borrador desde una OT abierta y ofrece volver a la orden de origen', async () => {
  const draft = {
    ...sent,
    status: 'DRAFT',
    sourceWorkOrder: { id: order.id, number: order.number },
    items: [],
    version: null,
    sentAt: null,
    notes: order.diagnosis,
  };
  const fetchMock = mockApi({
    'GET /api/auth/me': () => me(),
    ['GET ' + orderApi]: () => json(200, order),
    ['GET ' + quoteApi]: () => json(200, draft),
    'POST /api/estimates/from-work-order': () => json(201, draft),
    ...linkedRecords,
  });
  const router = renderAt('/ordenes/o1');
  fireEvent.click(
    await screen.findByRole('link', { name: 'Presupuesto desde OT' }),
  );
  expect(await screen.findByLabelText('Cliente')).toHaveValue(customer.name);
  expect(screen.getByLabelText('Vehículo')).toHaveValue(
    'Fiat Cronos · AB 123 CD',
  );
  expect(screen.getByText('Filtro deteriorado')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
  expect(
    await screen.findByText(
      'Presupuesto guardado. Quedó vinculado a la orden de origen.',
    ),
  ).toBeVisible();
  expect(calls(fetchMock, 'POST /api/estimates/from-work-order')).toEqual([
    { workOrderId: order.id },
  ]);
  fireEvent.click(
    screen.getByRole('link', { name: 'Volver a la orden OT-0001' }),
  );
  await waitFor(() =>
    expect(router.state.location.pathname).toBe('/ordenes/o1'),
  );
});

test('el permiso de presupuestos habilita el vínculo comercial y la conversión exige abrir órdenes', async () => {
  mockApi({
    'GET /api/auth/me': () => me(['estimates.manage', 'workOrders.read']),
    ['GET ' + quoteApi]: () => json(200, accepted),
  });
  renderAt(quotePath);
  expect(
    await screen.findByRole('heading', { name: 'Aceptado por el cliente' }),
  ).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Convertir en OT' })).toBeNull();
});

test('una orden cerrada mantiene la cotización original y no permite iniciar un presupuesto', async () => {
  mockApi({
    'GET /api/auth/me': () => me(),
    ['GET ' + orderApi]: () =>
      json(200, {
        ...order,
        status: 'DELIVERED',
        estimate: { id: 'e1', number: 'PRE-0001' },
      }),
    ...linkedRecords,
  });
  renderAt('/ordenes/o1');
  expect(
    await screen.findByRole('link', { name: 'Ver cotización original' }),
  ).toHaveAttribute('href', quotePath);
  expect(
    screen.queryByRole('link', { name: 'Presupuesto desde OT' }),
  ).toBeNull();
});

test('la orden no ofrece crear un presupuesto sin el permiso de Presupuestos', async () => {
  mockApi({
    'GET /api/auth/me': () => me(['workOrders.read', 'workOrders.open']),
    ['GET ' + orderApi]: () => json(200, order),
    ...linkedRecords,
  });
  renderAt('/ordenes/o1');
  await screen.findByRole('button', { name: 'Resumen' });
  expect(
    screen.queryByRole('link', { name: 'Presupuesto desde OT' }),
  ).toBeNull();
});

test('al cancelar el presupuesto desde OT la orden conserva el regreso al tablero filtrado', async () => {
  mockApi({
    'GET /api/auth/me': () => me(),
    ['GET ' + orderApi]: () => json(200, order),
    ...linkedRecords,
  });
  const router = renderAt('/ordenes/o1');
  await screen.findByRole('link', { name: 'Presupuesto desde OT' });
  await router.navigate('/ordenes/o1', { state: { board: '?q=cronos' } });
  await waitFor(() =>
    expect(
      screen.getByRole('link', { name: 'Volver a órdenes' }),
    ).toHaveAttribute('href', '/ordenes?q=cronos'),
  );
  fireEvent.click(
    await screen.findByRole('link', { name: 'Presupuesto desde OT' }),
  );
  await screen.findByLabelText('Observaciones del borrador');
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(
    await screen.findByRole('link', { name: 'Volver a órdenes' }),
  ).toHaveAttribute('href', '/ordenes?q=cronos');
});

test('cancela la conversión sin crear la orden', async () => {
  const fetchMock = mockApi({
    'GET /api/auth/me': () => me(),
    ['GET ' + quoteApi]: () => json(200, accepted),
    ...linkedRecords,
  });
  renderAt(quotePath);
  const dialog = await openAction('Convertir en OT', 'Convertir en orden');
  expect(dialog.getByText('PRE-0001 · Versión 2')).toBeVisible();
  fireEvent.click(dialog.getByRole('button', { name: 'Cancelar' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(calls(fetchMock, 'POST ' + quoteApi + '/work-order')).toHaveLength(0);
});

test('al cerrar el popup de presupuesto desde OT vuelve a la orden y cuida las observaciones cargadas', async () => {
  const fetchMock = mockApi({
    'GET /api/auth/me': () => me(),
    ['GET ' + orderApi]: () => json(200, order),
    ...linkedRecords,
  });
  const router = renderAt('/presupuestos/desde-orden/o1');
  await screen.findByLabelText('Observaciones del borrador');
  const popup = within(
    screen.getByRole('dialog', { name: 'Presupuesto desde OT' }),
  );
  fireEvent.change(popup.getByLabelText('Observaciones del borrador'), {
    target: { value: 'Cotizar con repuesto original' },
  });
  fireEvent.click(popup.getByRole('button', { name: 'Cancelar' }));
  const unsaved = within(
    await screen.findByRole('dialog', { name: 'Cambios sin guardar' }),
  );
  fireEvent.click(unsaved.getByRole('button', { name: 'Seguir editando' }));
  expect(popup.getByLabelText('Observaciones del borrador')).toHaveValue(
    'Cotizar con repuesto original',
  );
  fireEvent.click(popup.getByRole('button', { name: 'Cancelar' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Descartar cambios' }),
  );
  await waitFor(() =>
    expect(router.state.location.pathname).toBe('/ordenes/o1'),
  );
  expect(calls(fetchMock, 'POST /api/estimates/from-work-order')).toHaveLength(
    0,
  );
});

test('una orden cerrada no permite cargar el presupuesto desde su enlace directo', async () => {
  mockApi({
    'GET /api/auth/me': () => me(),
    ['GET ' + orderApi]: () => json(200, { ...order, status: 'DELIVERED' }),
  });
  renderAt('/presupuestos/desde-orden/o1');
  expect(
    await screen.findByText(/la orden tiene que estar abierta/),
  ).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Guardar borrador' })).toBeNull();
});
