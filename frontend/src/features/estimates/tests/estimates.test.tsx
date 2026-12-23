import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { afterEach, expect, test, vi } from 'vitest';
import { calls, json, mockApi, owner, renderAt } from '../../../test-utils';
import type { Estimate, EstimateItemInput } from '../api/estimates';
import { whatsappNumber } from '../lib/whatsapp';

const estimateId = 'est-1';
const estimatePath = '/api/estimates/' + estimateId;
const estimateUrl = '/presupuestos/' + estimateId;
const session = () =>
  json(200, {
    ...owner,
    permissions: [...owner.permissions, 'estimates.manage', 'customers.read'],
  });
const apiError = (message: string) => json(400, { message });

const concept = (id: string, description: string, unitPrice: string) => ({
  id,
  type: 'PART' as const,
  description,
  code: null,
  quantity: '1',
  unitPrice,
  amount: unitPrice,
});

function draft(changes: Partial<Estimate> = {}): Estimate {
  return {
    id: estimateId,
    number: 'PRE-0001',
    status: 'DRAFT',
    customer: null,
    contact: { name: 'Ana Pérez', phone: '0351 15 555 0123', email: null },
    vehicle: null,
    vehicleBrand: null,
    vehicleModel: null,
    vehicleYear: null,
    vehiclePlate: null,
    vehicleDescription: 'Fiat Cronos',
    validUntil: '2099-12-20',
    sentAt: null,
    updatedAt: '2026-12-10T13:00:00.000Z',
    subtotal: '0.00',
    discountAmount: '0.00',
    total: '0.00',
    items: [],
    discount: null,
    terms: null,
    notes: null,
    acceptedAt: null,
    acceptedVersion: null,
    rejectedAt: null,
    rejectionReason: null,
    convertedAt: null,
    workOrder: null,
    sourceWorkOrder: null,
    version: null,
    ...changes,
  };
}

/** Escritorio de `width` píxeles: evalúa los `min-width` de las consultas. */
function screenWidth(width: number) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: width >= Number(/min-width: (\d+)px/.exec(query)?.[1]),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

function fill(container: typeof screen, name: string, value: string) {
  fireEvent.change(container.getByLabelText(name), { target: { value } });
}

async function addConcept(description: string, price: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Agregar concepto' }));
  const form = within(
    await screen.findByRole('dialog', { name: 'Agregar concepto' }),
  );
  fireEvent.change(form.getByLabelText('Descripción'), {
    target: { value: description },
  });
  fireEvent.change(form.getByLabelText('Precio unitario (ARS)'), {
    target: { value: price },
  });
  fireEvent.click(form.getByRole('button', { name: 'Guardar concepto' }));
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('en escritorio el listado principal no ofrece volver al menú móvil', async () => {
  screenWidth(900);
  mockApi({
    'GET /api/auth/me': session,
    'GET /api/estimates?limit=10&page=1': () =>
      json(200, { items: [], page: 1, total: 0, truncated: false }),
  });
  renderAt('/presupuestos');
  await screen.findByRole('heading', { name: 'Presupuestos' });
  expect(screen.queryByRole('link', { name: 'Volver al menú' })).toBeNull();
});

test('abre la sección desde el menú y filtra por patente en el listado', async () => {
  const data = draft({
    customer: {
      id: 'customer-1',
      name: 'Ana Pérez',
      phone: '3515550123',
      email: null,
    },
    vehicle: {
      id: 'vehicle-1',
      plate: 'AB123CD',
      brand: 'Fiat',
      model: 'Cronos',
      year: 2020,
    },
  });
  mockApi({
    'GET /api/auth/me': session,
    'GET /api/estimates?limit=10&page=1': () =>
      json(200, { items: [data], page: 1, total: 1, truncated: false }),
    'GET /api/estimates?limit=10&page=1&q=otro': () =>
      json(200, { items: [], page: 1, total: 0, truncated: false }),
    'GET /api/estimates?limit=10&page=1&q=ab+123+cd': () =>
      json(200, { items: [data], page: 1, total: 1, truncated: false }),
    ['GET ' + estimatePath]: () => json(200, data),
  });
  const router = renderAt('/mas');
  await screen.findByRole('heading', { name: 'Menú' });
  const mobileMenu = screen.getByRole('main');
  fireEvent.click(
    within(mobileMenu).getByRole('link', { name: /Presupuestos/ }),
  );
  const folio = await screen.findByRole('link', { name: /PRE-0001/ });
  expect(folio).toHaveTextContent('Fiat Cronos 2020');
  expect(within(folio).getByText('AB 123 CD')).toHaveClass('vehicle-plate');
  expect(screen.getByRole('link', { name: 'Volver al menú' })).toHaveAttribute(
    'href',
    '/mas',
  );
  fill(screen, 'Buscar presupuestos', 'otro');
  expect(
    await screen.findByText(
      'No hay presupuestos que coincidan con los filtros.',
    ),
  ).toBeVisible();
  fill(screen, 'Buscar presupuestos', 'ab 123 cd');
  expect(folio.getAttribute('href')).toBe(estimateUrl);
  fireEvent.click(await screen.findByRole('link', { name: /PRE-0001/ }));
  await screen.findByRole('heading', { name: /PRE-0001/ });
  expect(router.state.location.pathname).toBe(estimateUrl);
  fireEvent.click(screen.getByRole('link', { name: 'Editar presupuesto' }));
  await screen.findByRole('heading', { name: 'Editar presupuesto' });
  fireEvent.click(screen.getByRole('link', { name: 'Volver al presupuesto' }));
  await screen.findByRole('heading', { name: /PRE-0001/ });
  fireEvent.click(screen.getByRole('link', { name: 'Volver a presupuestos' }));
  await screen.findByRole('link', { name: /PRE-0001/ });
  expect(screen.getByLabelText('Buscar presupuestos')).toHaveValue('ab 123 cd');
});

test('avisa al descartar cambios y conserva la edición si se cancela la salida', async () => {
  const data = draft();
  mockApi({
    'GET /api/auth/me': session,
    'GET /api/estimates?limit=10&page=1': () =>
      json(200, { items: [data], page: 1, total: 1, truncated: false }),
    ['GET ' + estimatePath]: () => json(200, data),
  });
  const router = renderAt(estimateUrl + '/editar');
  await screen.findByRole('heading', { name: 'Editar presupuesto' });
  fill(screen, 'Nombre', 'Nuevo contacto');
  fireEvent.click(screen.getByRole('link', { name: 'Cancelar' }));
  const dialog = within(
    screen.getByRole('dialog', { name: 'Cambios sin guardar' }),
  );
  expect(dialog.getAllByRole('button')).toEqual([
    dialog.getByRole('button', { name: 'Seguir editando' }),
    dialog.getByRole('button', { name: 'Guardar' }),
    dialog.getByRole('button', { name: 'Descartar cambios' }),
  ]);
  expect(
    dialog.getByText(
      'Tenés cambios sin guardar. Si salís del formulario, se perderán.',
    ),
  ).toBeVisible();
  fireEvent.click(dialog.getByRole('button', { name: 'Seguir editando' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByLabelText('Nombre')).toHaveValue('Nuevo contacto');
  fireEvent.click(screen.getByRole('link', { name: 'Volver al presupuesto' }));
  fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }));
  await screen.findByRole('heading', { name: /PRE-0001/ });
  expect(router.state.location.pathname).toBe(estimateUrl);
});

test('guarda desde el modal y continúa al destino solicitado solo si el guardado tiene éxito', async () => {
  const data = draft();
  let fail = true;
  const mock = mockApi({
    'GET /api/auth/me': session,
    'GET /api/estimates?limit=10&page=1': () =>
      json(200, { items: [data], page: 1, total: 1, truncated: false }),
    ['GET ' + estimatePath]: () => json(200, data),
    ['PUT ' + estimatePath]: () =>
      fail ? apiError('No pudimos guardar.') : json(200, data),
  });
  const router = renderAt(estimateUrl + '/editar');
  await screen.findByRole('heading', { name: 'Editar presupuesto' });
  fill(screen, 'Nombre', 'Nuevo contacto');
  const leave = async () => {
    void router.navigate('/presupuestos');
    const dialog = within(
      await screen.findByRole('dialog', { name: 'Cambios sin guardar' }),
    );
    fireEvent.click(dialog.getByRole('button', { name: 'Guardar' }));
  };
  await leave();
  expect(await screen.findByText('No pudimos guardar.')).toBeVisible();
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(router.state.location.pathname).toBe(estimateUrl + '/editar');
  expect(screen.getByLabelText('Nombre')).toHaveValue('Nuevo contacto');
  fail = false;
  await leave();
  await screen.findByRole('list', { name: 'Presupuestos' });
  expect(router.state.location.pathname).toBe('/presupuestos');
  expect(calls(mock, 'PUT ' + estimatePath)).toHaveLength(2);
});

test('si faltan campos obligatorios vuelve al editor al intentar guardar desde el modal', async () => {
  const mock = mockApi({
    'GET /api/auth/me': session,
    ['GET ' + estimatePath]: () => json(200, draft()),
  });
  const router = renderAt(estimateUrl + '/editar');
  await screen.findByRole('heading', { name: 'Editar presupuesto' });
  fill(screen, 'Nombre', '');
  fill(screen, 'Vigencia', '');
  fireEvent.click(screen.getByRole('link', { name: 'Cancelar' }));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(screen.getByText('Revisá los campos del presupuesto.')).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(router.state.location.pathname).toBe(estimateUrl + '/editar');
  expect(calls(mock, 'PUT ' + estimatePath)).toHaveLength(0);
});

test('formatea el precio en pesos al escribir, pegar y volver a editar', async () => {
  mockApi({ 'GET /api/auth/me': session });
  renderAt('/presupuestos/nuevo');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Agregar concepto' }),
  );
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByText('$')).toBeVisible();
  fireEvent.change(dialog.getByLabelText('Descripción'), {
    target: { value: 'Distribución' },
  });
  const price = dialog.getByLabelText('Precio unitario (ARS)');
  fireEvent.focus(price);
  fireEvent.change(price, { target: { value: '290000' } });
  expect(price).toHaveValue('290.000');
  fireEvent.blur(price);
  expect(price).toHaveValue('290.000,00');
  fireEvent.focus(price);
  fireEvent.change(price, { target: { value: '$290.000,50' } });
  expect(price).toHaveValue('290.000,50');
  fireEvent.click(dialog.getByRole('button', { name: 'Guardar concepto' }));
  expect(screen.getAllByText('$ 290.000,50').length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole('button', { name: 'Editar Distribución' }));
  expect(screen.getByLabelText('Precio unitario (ARS)')).toHaveValue(
    '290.000,50',
  );
});

test('permite seguir editando un concepto antes de descartarlo', async () => {
  mockApi({ 'GET /api/auth/me': session });
  renderAt('/presupuestos/nuevo');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Agregar concepto' }),
  );
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.change(dialog.getByLabelText('Descripción'), {
    target: { value: 'Cambio de aceite' },
  });
  expect(dialog.queryByRole('button', { name: 'Cancelar' })).toBeNull();
  fireEvent.click(dialog.getByRole('button', { name: 'Cerrar' }));
  const confirm = within(
    screen.getByRole('dialog', { name: 'Cambios sin guardar' }),
  );
  expect(
    confirm.getByRole('button', { name: 'Descartar cambios' }),
  ).toHaveClass('danger-solid');
  fireEvent.click(confirm.getByRole('button', { name: 'Seguir editando' }));
  expect(dialog.getByLabelText('Descripción')).toHaveValue('Cambio de aceite');
  fireEvent.click(dialog.getByRole('button', { name: 'Cerrar' }));
  fireEvent.click(
    within(
      screen.getByRole('dialog', { name: 'Cambios sin guardar' }),
    ).getByRole('button', { name: 'Descartar cambios' }),
  );
  expect(screen.queryByRole('dialog')).toBeNull();
});

test.each(['/presupuestos/nuevo', estimateUrl + '/editar'])(
  'abre Agregar concepto en un modal inferior en %s',
  async (path) => {
    mockApi({
      'GET /api/auth/me': session,
      ['GET ' + estimatePath]: () => json(200, draft()),
    });
    renderAt(path);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Agregar concepto' }),
    );
    expect(
      screen.getByRole('dialog', { name: 'Agregar concepto' }),
    ).toHaveClass('workspace-modal-docked');
  },
);

test.each([
  ['/presupuestos/nuevo', 375],
  ['/presupuestos/nuevo', 1440],
  [estimateUrl + '/editar', 375],
  [estimateUrl + '/editar', 1440],
] as const)(
  'ubica el descuento en conceptos y permite cargar varios conceptos en %s a %i px',
  async (path, width) => {
    screenWidth(width);
    mockApi({
      'GET /api/auth/me': session,
      ['GET ' + estimatePath]: () => json(200, draft()),
    });
    renderAt(path);
    const add = await screen.findByRole('button', { name: 'Agregar concepto' });
    const card = screen
      .getByRole('heading', { name: 'Conceptos' })
      .closest('section')!;
    expect(within(card).getByLabelText('Descuento')).toBeVisible();
    expect(
      add.compareDocumentPosition(within(card).getByLabelText('Descuento')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(add);
    const dialog = within(screen.getByRole('dialog'));
    const type = dialog.getByRole('combobox', { name: 'Tipo de concepto' });
    expect(
      within(type)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Repuesto', 'Mano de obra', 'Concepto libre']);
    expect(dialog.queryByRole('button', { name: 'Cancelar' })).toBeNull();
    fireEvent.change(type, { target: { value: 'LABOR' } });
    fireEvent.change(dialog.getByLabelText('Descripción'), {
      target: { value: 'Diagnóstico' },
    });
    fireEvent.change(dialog.getByLabelText('Precio unitario (ARS)'), {
      target: { value: '100' },
    });
    fireEvent.click(
      dialog.getByRole('button', { name: 'Guardar y agregar otro' }),
    );
    expect(dialog.getByLabelText('Descripción')).toHaveValue('');
    expect(dialog.getByLabelText('Descripción')).toHaveFocus();
    expect(type).toHaveValue('PART');
    fireEvent.change(type, { target: { value: 'OTHER' } });
    fireEvent.change(dialog.getByLabelText('Descripción'), {
      target: { value: 'Traslado' },
    });
    fireEvent.change(dialog.getByLabelText('Precio unitario (ARS)'), {
      target: { value: '50' },
    });
    fireEvent.click(dialog.getByRole('button', { name: 'Guardar concepto' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(card).getByText('Diagnóstico')).toBeVisible();
    expect(within(card).getByText('Traslado')).toBeVisible();
  },
);

test('filtra rechazados vencidos, cuenta resultados y limpia los filtros', async () => {
  const data = { ...draft(), validUntil: '2020-01-01', status: 'REJECTED' };
  mockApi({
    'GET /api/auth/me': session,
    'GET /api/estimates?limit=10&page=1&status=REJECTED&validity=expired': () =>
      json(200, { items: [data], page: 1, total: 1, truncated: false }),
    'GET /api/estimates?limit=10&page=1': () =>
      json(200, {
        items: [data, { ...draft(), id: 'est-2', number: 'PRE-0002' }],
        page: 1,
        total: 2,
        truncated: false,
      }),
  });
  const router = renderAt('/presupuestos?estado=REJECTED&vigencia=vencidos');
  await screen.findByText('1 presupuesto');
  expect(
    screen.getByRole('button', { name: 'Rechazados', pressed: true }),
  ).toBeVisible();
  expect(screen.getByLabelText('Vigencia')).toHaveValue('vencidos');
  expect(screen.getAllByText(/Vencido ·/)).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
  await screen.findByText('2 presupuestos');
  expect(router.state.location.search).toBe('');
});

test('conserva la cabecera, el descuento y los conceptos si falla el guardado y reintenta desde el último cambio confirmado', async () => {
  let saved = draft();
  let shouldFail = true;
  const mock = mockApi({
    'GET /api/auth/me': session,
    'POST /api/estimates': () => json(201, saved),
    ['POST ' + estimatePath + '/items']: (body) => {
      const input = body as EstimateItemInput;
      if (input.description === 'Mano de obra' && shouldFail) {
        shouldFail = false;
        return apiError('No pudimos guardar el último concepto.');
      }
      saved = {
        ...saved,
        items: [
          ...saved.items,
          {
            ...input,
            id: String(saved.items.length + 1),
            amount: input.unitPrice,
          },
        ],
      };
      return json(201, saved);
    },
    ['PUT ' + estimatePath]: () => {
      saved = {
        ...saved,
        subtotal: '1400.00',
        discount: { type: 'PERCENT', value: '10.00' },
        discountAmount: '140.00',
        total: '1260.00',
      };
      return json(200, saved);
    },
    ['GET ' + estimatePath]: () => json(200, saved),
  });
  const router = renderAt('/presupuestos/nuevo');
  await screen.findByRole('heading', { name: 'Nuevo presupuesto' });
  fill(screen, 'Nombre', 'Ana Pérez');
  fill(screen, 'Teléfono', '0351 15 555 0123');
  fill(screen, 'Marca', 'Fiat');
  fill(screen, 'Modelo', 'Cronos');
  fill(screen, 'Año (opcional)', '2023');
  fill(screen, 'Patente', 'ab123cd');
  await addConcept('Pastillas', '$1.000,25');
  await addConcept('Mano de obra', '400');
  fill(screen, 'Descuento', 'PERCENT');
  fill(screen, 'Descuento (%)', '10');
  fireEvent.click(screen.getByRole('button', { name: 'Guardar presupuesto' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'No pudimos guardar el último concepto.',
  );
  expect(screen.getByLabelText('Nombre')).toHaveValue('Ana Pérez');
  expect(screen.getByLabelText('Descuento (%)')).toHaveValue('10');
  expect(
    screen.getByRole('button', { name: 'Editar Pastillas' }),
  ).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Editar Mano de obra' }),
  ).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: 'Guardar presupuesto' }));
  await screen.findByText('Presupuesto guardado.');
  expect(router.state.location.pathname).toBe(estimateUrl);
  expect(screen.getByText('$ 1.260,00')).toBeVisible();
  expect(calls(mock, 'POST /api/estimates')).toEqual([
    {
      contact: { name: 'Ana Pérez', phone: '0351 15 555 0123', email: null },
      notes: null,
      vehicleBrand: 'Fiat',
      vehicleModel: 'Cronos',
      vehicleYear: 2023,
      vehiclePlate: 'AB123CD',
    },
  ]);
  expect(
    calls(mock, 'POST ' + estimatePath + '/items').map(
      (body) => body.description,
    ),
  ).toEqual(['Pastillas', 'Mano de obra', 'Mano de obra']);
  expect(calls(mock, 'POST ' + estimatePath + '/items')[0].unitPrice).toBe(
    '1000.25',
  );
  expect(calls(mock, 'PUT ' + estimatePath)[0].discount).toEqual({
    type: 'PERCENT',
    value: '10',
  });
  expect(calls(mock, 'POST ' + estimatePath + '/send')).toHaveLength(0);
});

test('edita y quita ítems de un borrador sin volver a crear el presupuesto', async () => {
  let saved = draft({
    items: [
      concept('i1', 'Filtro', '200.00'),
      concept('i2', 'Aceite', '1000.00'),
    ],
  });
  const mock = mockApi({
    'GET /api/auth/me': session,
    ['GET ' + estimatePath]: () => json(200, saved),
    ['DELETE ' + estimatePath + '/items/i2']: () => {
      saved = { ...saved, items: saved.items.slice(0, 1) };
      return json(200, saved);
    },
    ['PUT ' + estimatePath + '/items/i1']: () => {
      saved = { ...saved, items: [concept('i1', 'Filtro nuevo', '200.00')] };
      return json(200, saved);
    },
    ['PUT ' + estimatePath]: () => json(200, saved),
  });
  renderAt(estimateUrl + '/editar');
  await screen.findByRole('heading', { name: 'Editar presupuesto' });
  fireEvent.click(screen.getByRole('button', { name: 'Quitar Aceite' }));
  fireEvent.click(screen.getByRole('button', { name: 'Editar Filtro' }));
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Editar concepto' }),
  );
  fireEvent.change(dialog.getByLabelText('Descripción'), {
    target: { value: 'Filtro nuevo' },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Guardar concepto' }));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar presupuesto' }));
  expect(await screen.findByText('Filtro nuevo')).toBeVisible();
  expect(calls(mock, 'POST /api/estimates')).toEqual([]);
  expect(calls(mock, 'DELETE ' + estimatePath + '/items/i2')).toHaveLength(1);
  expect(calls(mock, 'PUT ' + estimatePath + '/items/i1')).toHaveLength(1);
});

test('al editar con un vehículo registrado muestra los cuatro datos y conserva el vínculo', async () => {
  const data = draft({
    vehicleDescription: null,
    vehicle: {
      id: 'v1',
      brand: 'Land Rover',
      model: 'Range Rover',
      plate: 'AB123CD',
      year: 2023,
    },
  });
  const mock = mockApi({
    'GET /api/auth/me': session,
    ['GET ' + estimatePath]: () => json(200, data),
    ['PUT ' + estimatePath]: () => json(200, data),
  });
  renderAt(estimateUrl + '/editar');
  await screen.findByRole('heading', { name: 'Editar presupuesto' });
  const vehicle = screen.getByLabelText('Vehículo (opcional)');
  expect(vehicle).toHaveValue('Land Rover Range Rover 2023 · AB 123 CD');
  expect(vehicle).toHaveAttribute('readonly');
  fireEvent.click(screen.getByRole('button', { name: 'Guardar presupuesto' }));
  await screen.findByText('Presupuesto guardado.');
  const [header] = calls(mock, 'PUT ' + estimatePath);
  expect(header.vehicleId).toBe('v1');
  for (const key of [
    'vehicleBrand',
    'vehicleModel',
    'vehiclePlate',
    'vehicleYear',
  ])
    expect(header).not.toHaveProperty(key);
});

test('selecciona un cliente registrado y guarda un borrador sin vehículo', async () => {
  const customer = {
    id: 'c1',
    name: 'Ana Pérez',
    phone: '3515550123',
    email: null,
    active: true,
  };
  const saved = draft({ customer, contact: null, vehicleDescription: null });
  const mock = mockApi({
    'GET /api/auth/me': session,
    'GET /api/customers?q=Ana': () => json(200, [customer]),
    'GET /api/customers/c1/vehicles': () => json(200, []),
    'POST /api/estimates': () => json(201, saved),
    ['PUT ' + estimatePath]: () => json(200, saved),
    ['GET ' + estimatePath]: () => json(200, saved),
  });
  renderAt('/presupuestos/nuevo');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Cliente registrado' }),
  );
  fill(screen, 'Cliente', 'Ana');
  fireEvent.click(await screen.findByRole('button', { name: 'Ana Pérez' }));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar presupuesto' }));
  await screen.findByText('Presupuesto guardado.');
  expect(calls(mock, 'POST /api/estimates')).toEqual([
    { customerId: 'c1', notes: null },
  ]);
});

test.each([375, 1440])(
  'ofrece solo vehículos activos del cliente seleccionado a %i px y limpia la selección al cambiarlo',
  async (width) => {
    screenWidth(width);
    const ana = {
      id: 'c1',
      name: 'Ana Pérez',
      phone: '3515550123',
      active: true,
    };
    const juan = {
      id: 'c2',
      name: 'Juan Díaz',
      phone: '3515550124',
      active: true,
    };
    const fiat = {
      id: 'v1',
      brand: 'Fiat',
      model: 'Cronos',
      plate: 'AB123CD',
      year: 2023,
      active: true,
    };
    const ford = {
      id: 'v2',
      brand: 'Ford',
      model: 'Focus',
      plate: 'AC123CD',
      year: 2020,
      active: true,
    };
    const saved = draft({
      customer: { ...juan, email: null },
      contact: null,
      vehicle: ford,
      vehicleDescription: null,
    });
    const mock = mockApi({
      'GET /api/auth/me': session,
      'GET /api/customers?q=Ana': () => json(200, [ana]),
      'GET /api/customers?q=Juan': () => json(200, [juan]),
      'GET /api/customers/c1/vehicles': () =>
        json(200, [fiat, { ...ford, id: 'archived', active: false }]),
      'GET /api/customers/c2/vehicles': () => json(200, [ford]),
      'POST /api/estimates': () => json(201, saved),
      ['PUT ' + estimatePath]: () => json(200, saved),
      ['GET ' + estimatePath]: () => json(200, saved),
    });
    renderAt('/presupuestos/nuevo');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Cliente registrado' }),
    );
    fill(screen, 'Cliente', 'Ana');
    fireEvent.click(await screen.findByRole('button', { name: 'Ana Pérez' }));
    const select = screen.getByRole('combobox', {
      name: 'Vehículo (opcional)',
    });
    await within(select).findByRole('option', {
      name: 'Fiat Cronos 2023 · AB 123 CD',
    });
    expect(within(select).getAllByRole('option')).toHaveLength(2);
    fireEvent.change(select, { target: { value: 'v1' } });
    expect(select).toHaveValue('v1');
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar cliente' }));
    fill(screen, 'Cliente', 'Juan');
    fireEvent.click(await screen.findByRole('button', { name: 'Juan Díaz' }));
    const nextSelect = screen.getByRole('combobox', {
      name: 'Vehículo (opcional)',
    });
    await within(nextSelect).findByRole('option', {
      name: 'Ford Focus 2020 · AC 123 CD',
    });
    expect(nextSelect).toHaveValue('');
    expect(
      within(nextSelect).queryByRole('option', { name: /Fiat/ }),
    ).toBeNull();
    fireEvent.change(nextSelect, { target: { value: 'v2' } });
    fireEvent.click(
      screen.getByRole('button', { name: 'Guardar presupuesto' }),
    );
    await screen.findByText('Presupuesto guardado.');
    expect(calls(mock, 'POST /api/estimates')).toEqual([
      { customerId: 'c2', vehicleId: 'v2', notes: null },
    ]);
  },
);

test('al editar un presupuesto sin vehículo de un cliente registrado ofrece sus vehículos', async () => {
  const customer = {
    id: 'c1',
    name: 'Ana Pérez',
    phone: '3515550123',
    email: null,
  };
  const vehicle = {
    id: 'v1',
    brand: 'Fiat',
    model: 'Cronos',
    plate: 'AB123CD',
    year: 2023,
    active: true,
  };
  const initial = draft({ customer, contact: null, vehicleDescription: null });
  const mock = mockApi({
    'GET /api/auth/me': session,
    ['GET ' + estimatePath]: () => json(200, initial),
    'GET /api/customers/c1/vehicles': () => json(200, [vehicle]),
    ['PUT ' + estimatePath]: () => json(200, { ...initial, vehicle }),
  });
  renderAt(estimateUrl + '/editar');
  const select = await screen.findByRole('combobox', {
    name: 'Vehículo (opcional)',
  });
  await within(select).findByRole('option', {
    name: 'Fiat Cronos 2023 · AB 123 CD',
  });
  fireEvent.change(select, { target: { value: 'v1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar presupuesto' }));
  await screen.findByText('Presupuesto guardado.');
  expect(calls(mock, 'PUT ' + estimatePath)[0]).toMatchObject({
    customerId: 'c1',
    vehicleId: 'v1',
  });
});

test('muestra la espera del PDF, permite reintentar y crea la descarga con el número de presupuesto', async () => {
  let finish!: (response: Response) => void;
  let attempts = 0;
  const download = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe('presupuesto-PRE-0001.pdf');
    });
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = vi.fn(() => 'blob:estimate-test');
      static revokeObjectURL = vi.fn();
    },
  );
  mockApi({
    'GET /api/auth/me': session,
    ['GET ' + estimatePath]: () => json(200, draft()),
    ['GET ' + estimatePath + '/pdf']: () => {
      attempts++;
      if (attempts === 1)
        return new Promise<Response>((resolve) => {
          finish = resolve;
        });
      return new Response('%PDF-1.7', {
        headers: { 'Content-Type': 'application/pdf' },
      });
    },
  });
  renderAt(estimateUrl);
  fireEvent.click(await screen.findByRole('button', { name: 'Descargar PDF' }));
  expect(
    screen.getByRole('button', { name: 'Descargando PDF…' }),
  ).toBeDisabled();
  finish(apiError('No disponible por el momento.'));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'No pudimos descargar el PDF.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  await waitFor(() => expect(download).toHaveBeenCalledOnce());
  expect(
    screen.getByText('PDF preparado. Podés adjuntarlo en WhatsApp.'),
  ).toBeVisible();
});

test('prepara el enlace de WhatsApp y cambia a Enviado solo cuando se pulsa Marcar como enviado', async () => {
  screenWidth(1440);
  const estimate = draft({
    total: '1000.00',
    subtotal: '1000.00',
    items: [concept('i1', 'Filtro', '1000.00')],
  });
  const mock = mockApi({
    'GET /api/auth/me': session,
    ['GET ' + estimatePath]: () => json(200, estimate),
    ['POST ' + estimatePath + '/send']: () =>
      json(200, {
        ...estimate,
        status: 'SENT',
        version: 1,
        sentAt: '2026-12-10T13:00:00.000Z',
      }),
  });
  renderAt(estimateUrl);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Compartir por WhatsApp' }),
  );
  const whatsapp = await screen.findByRole('link', { name: 'Abrir WhatsApp' });
  expect(screen.getByLabelText('Teléfono')).toHaveValue('0351 15 555 0123');
  const link = new URL(whatsapp.getAttribute('href')!);
  expect(link.origin + link.pathname).toBe('https://wa.me/5493515550123');
  const message =
    'Hola, Ana. Te compartimos el presupuesto de Taller ficticio Norte por $ 1.000,00. Es válido hasta el 20/12/2099.';
  expect(link.searchParams.get('text')).toBe(message);
  expect(screen.getByText(message)).toBeVisible();
  const sharing = within(
    screen.getByRole('dialog', { name: 'Compartir por WhatsApp' }),
  );
  expect(sharing.getByRole('button', { name: 'Descargar PDF' })).toBeEnabled();
  fireEvent.click(sharing.getByRole('button', { name: 'Cancelar' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('link', { name: 'Ver PDF' })).toHaveAttribute(
    'href',
    estimateUrl + '/pdf',
  );
  await screen.findByRole('heading', { name: /PRE-0001/ });
  expect(calls(mock, 'POST ' + estimatePath + '/send')).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'Marcar como enviado' }));
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Marcar como enviado' }),
  );
  expect(
    dialog.getByText('Se guarda una copia con sus precios y condiciones.'),
  ).toBeVisible();
  expect(calls(mock, 'POST ' + estimatePath + '/send')).toHaveLength(0);
  fireEvent.click(dialog.getByRole('button', { name: 'Confirmar envío' }));
  expect(
    await screen.findByText('Presupuesto marcado como enviado.'),
  ).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Editar presupuesto' })).toBeNull();
  expect(calls(mock, 'POST ' + estimatePath + '/send')).toHaveLength(1);
});

test('en escritorio abre WhatsApp primero, informa cómo adjuntar el PDF y no ofrece compartir archivos', async () => {
  screenWidth(1440);
  const share = vi.fn();
  const canShare = vi.fn(() => true);
  vi.stubGlobal(
    'navigator',
    Object.create(navigator, {
      share: { value: share },
      canShare: { value: canShare },
    }),
  );
  const mock = mockApi({
    'GET /api/auth/me': session,
    ['GET ' + estimatePath]: () => json(200, draft()),
  });
  renderAt(estimateUrl);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Compartir por WhatsApp' }),
  );
  const dialog = within(
    screen.getByRole('dialog', { name: 'Compartir por WhatsApp' }),
  );
  const whatsapp = dialog.getByRole('link', { name: 'Abrir WhatsApp' });
  expect(Array.from(whatsapp.parentElement!.children)).toEqual([
    whatsapp,
    dialog.getByRole('button', { name: 'Cancelar' }),
  ]);
  expect(dialog.getByRole('button', { name: 'Descargar PDF' })).toBeEnabled();
  const note = dialog.getByText(
    /primero descargá el PDF y después adjuntalo manualmente/,
  );
  expect(note).toBeVisible();
  expect(
    within(note.closest('.alert-info')! as HTMLElement).getByTestId(
      'InfoOutlinedIcon',
    ),
  ).toBeVisible();
  expect(
    dialog.queryByRole('button', { name: 'Compartir PDF y mensaje' }),
  ).toBeNull();
  expect(dialog.queryByText('Preparando PDF…')).toBeNull();
  expect(calls(mock, 'GET ' + estimatePath + '/pdf')).toHaveLength(0);
  expect(canShare).not.toHaveBeenCalled();
});

test('en celular comparte la versión emitida con el mensaje desde el pie del modal y permite reintentar', async () => {
  screenWidth(375);
  const share = vi.fn<(data: ShareData) => Promise<void>>();
  share
    .mockRejectedValueOnce(new DOMException('No disponible', 'NotAllowedError'))
    .mockResolvedValueOnce(undefined);
  const canShare = vi.fn(() => true);
  // Keep Response.blob() and File in the same runtime to preserve PDF bytes.
  vi.stubGlobal('Blob', NodeBlob);
  vi.stubGlobal('File', NodeFile);
  vi.stubGlobal(
    'navigator',
    Object.create(navigator, {
      share: { value: share },
      canShare: { value: canShare },
    }),
  );
  const pdf = '%PDF-1.7';
  mockApi({
    'GET /api/auth/me': session,
    ['GET ' + estimatePath]: () =>
      json(200, draft({ status: 'SENT', version: 2 })),
    ['GET ' + estimatePath + '/versions/2/pdf']: () =>
      new Response(pdf, { headers: { 'Content-Type': 'application/pdf' } }),
  });
  renderAt(estimateUrl);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Compartir por WhatsApp' }),
  );
  const button = await screen.findByRole('button', {
    name: 'Compartir PDF y mensaje',
  });
  await waitFor(() => expect(button).toBeEnabled());
  expect(button).toHaveClass('quote-strong');
  const mobileDialog = within(screen.getByRole('dialog'));
  expect(Array.from(button.parentElement!.children)).toEqual([
    button,
    mobileDialog.getByRole('button', { name: 'Cancelar' }),
  ]);
  expect(
    mobileDialog.queryByRole('link', { name: 'Abrir WhatsApp' }),
  ).toBeNull();
  expect(
    mobileDialog.queryByRole('button', { name: 'Abrir WhatsApp' }),
  ).toBeNull();
  expect(mobileDialog.queryByLabelText('Teléfono')).toBeNull();
  expect(
    screen.queryByText(
      /primero descargá el PDF y después adjuntalo manualmente/,
    ),
  ).toBeNull();
  fireEvent.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'No pudimos compartir el PDF.',
  );
  expect(
    mobileDialog.queryByRole('link', { name: 'Abrir WhatsApp' }),
  ).toBeNull();
  expect(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: 'Descargar PDF',
    }),
  ).toBeEnabled();
  fireEvent.click(button);
  await waitFor(() => expect(button).toBeEnabled());
  expect(screen.queryByRole('alert')).toBeNull();
  expect(share).toHaveBeenCalledTimes(2);
  const [{ files, text }] = share.mock.calls[1];
  expect(text).toBe(
    'Hola, Ana. Te compartimos el presupuesto de Taller ficticio Norte por $ 0,00. Es válido hasta el 20/12/2099.',
  );
  expect(files).toHaveLength(1);
  const file = files?.[0];
  expect(file?.name).toBe('presupuesto-PRE-0001-v2.pdf');
  expect(file?.type).toBe('application/pdf');
  expect(await file?.text()).toBe(pdf);
});

test('en celular sin compartir archivos conserva la descarga manual', async () => {
  screenWidth(375);
  vi.stubGlobal(
    'navigator',
    Object.create(navigator, {
      share: { value: undefined },
      canShare: { value: undefined },
    }),
  );
  mockApi({
    'GET /api/auth/me': session,
    ['GET ' + estimatePath]: () => json(200, draft()),
  });
  renderAt(estimateUrl);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Compartir por WhatsApp' }),
  );
  const dialog = within(screen.getByRole('dialog'));
  expect(
    dialog.getByRole('button', { name: 'Compartir PDF y mensaje' }),
  ).toBeDisabled();
  expect(dialog.getByRole('button', { name: 'Descargar PDF' })).toBeEnabled();
  expect(
    dialog.getByText(/Descargá el PDF para enviarlo manualmente/),
  ).toBeVisible();
  expect(dialog.queryByRole('link', { name: 'Abrir WhatsApp' })).toBeNull();
});

test('indica cómo corregir un número inválido y ofrece el PDF', async () => {
  screenWidth(1440);
  mockApi({
    'GET /api/auth/me': session,
    ['GET ' + estimatePath]: () =>
      json(
        200,
        draft({ contact: { name: 'Ana Pérez', phone: '123', email: null } }),
      ),
  });
  renderAt(estimateUrl);
  expect(await screen.findByText('Contacto sin ficha · 123')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeEnabled();
  expect(screen.getByText('Revisá el número antes de enviar.')).toBeVisible();
  fireEvent.click(
    screen.getByRole('button', { name: 'Compartir por WhatsApp' }),
  );
  await screen.findByRole('heading', { name: 'Compartir por WhatsApp' });
  expect(screen.getByLabelText('Teléfono')).toHaveValue('123');
  expect(screen.queryByRole('link', { name: 'Abrir WhatsApp' })).toBeNull();
  fill(screen, 'Teléfono', '+54 9 351 555 0123');
  expect(screen.getByRole('link', { name: 'Abrir WhatsApp' })).toHaveAttribute(
    'href',
    expect.stringContaining('https://wa.me/5493515550123'),
  );
});

test('muestra y precarga el teléfono del cliente registrado y permite cambiarlo para el envío', async () => {
  screenWidth(1440);
  const data = draft({
    contact: null,
    customer: { id: 'c1', name: 'Ana Pérez', phone: '3515550123', email: null },
  });
  mockApi({
    'GET /api/auth/me': session,
    ['GET ' + estimatePath]: () => json(200, data),
  });
  renderAt(estimateUrl);
  expect(
    await screen.findByText('Cliente registrado · 3515550123'),
  ).toBeVisible();
  fireEvent.click(
    screen.getByRole('button', { name: 'Compartir por WhatsApp' }),
  );
  expect(await screen.findByLabelText('Teléfono')).toHaveValue('3515550123');
  fill(screen, 'Teléfono', '3515550124');
  expect(screen.getByRole('link', { name: 'Abrir WhatsApp' })).toHaveAttribute(
    'href',
    expect.stringContaining('https://wa.me/5493515550124?'),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(
    await screen.findByText('Cliente registrado · 3515550123'),
  ).toBeVisible();
});

test('permite ingresar un teléfono si el contacto no tiene uno', async () => {
  screenWidth(1440);
  const data = draft({
    contact: { name: 'Ana Pérez', phone: null, email: null },
  });
  mockApi({
    'GET /api/auth/me': session,
    ['GET ' + estimatePath]: () => json(200, data),
  });
  renderAt(estimateUrl);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Compartir por WhatsApp' }),
  );
  expect(await screen.findByLabelText('Teléfono')).toHaveValue('');
  expect(screen.queryByRole('link', { name: 'Abrir WhatsApp' })).toBeNull();
});

test('bloquea la ficha a usuarios sin el permiso de presupuestos', async () => {
  const mock = mockApi({
    'GET /api/auth/me': () =>
      json(200, { ...owner, role: 'MECHANIC', permissions: [] }),
  });
  renderAt(estimateUrl);
  expect(
    await screen.findByRole('heading', { name: 'Acceso denegado' }),
  ).toBeVisible();
  expect(calls(mock, 'GET ' + estimatePath)).toHaveLength(0);
});

test('acepta los formatos móviles argentinos y los números internacionales explícitos', () => {
  expect(whatsappNumber('011 15-5555-1234')).toBe('5491155551234');
  expect(whatsappNumber('+54 (351) 555-0123')).toBe('5493515550123');
  expect(whatsappNumber('+1 (415) 555-2671')).toBe('14155552671');
  expect(whatsappNumber('351-555-0123 interno 8')).toBeNull();
});

test('TS-72 · edita desde el listado con datos completos y vuelve con filtros', async () => {
  const data = draft({
    notes: 'Nota original',
    items: [concept('1', 'Cambio de aceite', '100.00')],
  });
  mockApi({
    'GET /api/auth/me': session,
    'GET /api/estimates?limit=10&page=2&status=DRAFT&validity=current&q=ana':
      () =>
        json(200, {
          items: [{ ...data, contactName: 'Ana Pérez' }],
          page: 2,
          total: 11,
          truncated: false,
        }),
    ['GET ' + estimatePath]: () => json(200, data),
    ['PUT ' + estimatePath]: () => json(200, data),
  });
  const filters = '?estado=DRAFT&q=ana&vigencia=vigentes&pagina=2';
  screenWidth(1440);
  const router = renderAt('/presupuestos' + filters);
  const table = within(await screen.findByRole('table'));
  fireEvent.click(
    table.getByRole('button', { name: 'Editar presupuesto PRE-0001' }),
  );
  await screen.findByRole('heading', { name: 'Editar presupuesto' });
  expect(screen.getByDisplayValue('Ana Pérez')).toBeVisible();
  expect(screen.getByDisplayValue('Nota original')).toBeInTheDocument();
  expect(screen.getByText('Cambio de aceite')).toBeVisible();
  expect(
    screen.getByRole('link', { name: 'Volver a presupuestos' }),
  ).toHaveAttribute('href', '/presupuestos' + filters);
  fireEvent.click(screen.getByRole('button', { name: 'Guardar presupuesto' }));
  await screen.findByRole('table');
  expect(router.state.location.search).toBe(filters);
  expect(screen.getByLabelText('Buscar presupuestos')).toHaveValue('ana');
});

test('TS-72 · solo los borradores tienen acciones y eliminar desde la tarjeta requiere confirmar', async () => {
  let removed = false;
  const data = { ...draft(), contactName: 'Ana Pérez' };
  const others = ['SENT', 'ACCEPTED', 'REJECTED', 'ACCEPTED'].map(
    (status, i) => ({
      ...data,
      status,
      id: String(i),
      number: 'OTRO-' + i,
      workOrderId: i === 3 ? 'ot' : null,
    }),
  );
  const api = mockApi({
    'GET /api/auth/me': session,
    'GET /api/estimates?limit=10&page=1': () =>
      json(200, {
        items: removed ? others : [data, ...others],
        page: 1,
        total: removed ? 4 : 5,
        truncated: false,
      }),
    ['DELETE ' + estimatePath]: () => {
      removed = true;
      return json(204);
    },
  });
  const router = renderAt('/presupuestos');
  await screen.findByRole('list', { name: 'Presupuestos' });
  const more = screen.getByRole('button', { name: /Más acciones/ });
  expect(more).toHaveAccessibleName('Más acciones de PRE-0001');
  const askToDelete = () => {
    fireEvent.click(more);
    const sheet = within(screen.getByRole('dialog', { name: 'PRE-0001' }));
    expect(sheet.getByText('Ana Pérez · Borrador')).toBeVisible();
    expect(
      sheet.getByRole('button', { name: /Editar presupuesto/ }),
    ).toBeVisible();
    fireEvent.click(sheet.getByRole('button', { name: /Eliminar borrador/ }));
    return screen.getByRole('dialog', { name: 'Eliminar borrador' });
  };
  let dialog = askToDelete();
  expect(dialog).toHaveTextContent('Esta acción no se puede deshacer.');
  expect(dialog).toHaveClass('workspace-modal-confirm');
  expect(dialog).toHaveTextContent('PRE-0001 · Ana Pérez');
  const destructive = within(dialog).getByRole('button', {
    name: 'Eliminar borrador',
  });
  expect(destructive).toHaveClass('danger-solid');
  expect(destructive.parentElement).toHaveClass(
    'workspace-modal-actions-primary-first',
  );
  expect(within(dialog).getAllByRole('button')).toEqual([
    destructive,
    within(dialog).getByRole('button', { name: 'Cancelar' }),
  ]);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
  expect(removed).toBe(false);
  dialog = askToDelete();
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Eliminar borrador' }),
  );
  await screen.findByText('4 presupuestos');
  expect(screen.getAllByText('Presupuesto eliminado.')).toHaveLength(1);
  expect(screen.queryByText('PRE-0001')).toBeNull();
  expect(calls(api, 'DELETE ' + estimatePath)).toHaveLength(1);
  expect(calls(api, 'GET ' + estimatePath)).toHaveLength(0);
  expect(router.state.location.pathname).toBe('/presupuestos');
});

test('TS-72 · avanza, conserva la página al consultar y reinicia al cambiar la cantidad', async () => {
  screenWidth(900);
  vi.stubGlobal('scrollTo', vi.fn());
  const items = Array.from({ length: 11 }, (_, i) =>
    draft({ id: 'est-' + i, number: 'PRE-' + i }),
  );
  mockApi({
    'GET /api/auth/me': session,
    'GET /api/estimates?limit=10&page=1': () =>
      json(200, {
        items: items.slice(0, 10),
        page: 1,
        total: 11,
        truncated: true,
      }),
    'GET /api/estimates?limit=10&page=2': () =>
      json(200, {
        items: items.slice(10),
        page: 2,
        total: 11,
        truncated: false,
      }),
    'GET /api/estimates/est-10': () => json(200, items[10]),
    'GET /api/estimates?limit=25&page=1': () =>
      json(200, { items, page: 1, total: 11, truncated: false }),
  });
  const router = renderAt('/presupuestos');
  await screen.findByText('Mostrando 1–10 de 11 presupuestos');
  expect(
    screen.getByRole('button', { name: 'Página anterior' }),
  ).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
  await screen.findByText('Mostrando 11–11 de 11 presupuestos');
  expect(screen.getByRole('button', { name: 'Página 2' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  fireEvent.click(screen.getByRole('link', { name: /PRE-10/ }));
  await screen.findByRole('heading', { name: /PRE-10/ });
  fireEvent.click(
    await screen.findByRole('link', { name: 'Volver a presupuestos' }),
  );
  await screen.findByText('Mostrando 11–11 de 11 presupuestos');
  fireEvent.change(screen.getByRole('combobox', { name: 'Por página' }), {
    target: { value: '25' },
  });
  await screen.findByText('Mostrando 1–11 de 11 presupuestos');
  expect(router.state.location.search).toBe('?cantidad=25');
});

test('TS-72 · al eliminar el único borrador de la última página vuelve a la anterior', async () => {
  let removed = false;
  const previous = {
    items: Array.from({ length: 10 }, (_, i) =>
      draft({ id: 'prev-' + i, number: 'PREV-' + i }),
    ),
    total: 10,
    page: 1,
    truncated: false,
  };
  mockApi({
    'GET /api/auth/me': session,
    'GET /api/estimates?limit=10&page=2&status=DRAFT': () =>
      json(
        200,
        removed
          ? previous
          : { items: [draft()], total: 11, page: 2, truncated: false },
      ),
    'GET /api/estimates?limit=10&page=1&status=DRAFT': () =>
      json(200, previous),
    ['DELETE ' + estimatePath]: () => {
      removed = true;
      return json(204);
    },
  });
  screenWidth(1440);
  const router = renderAt('/presupuestos?estado=DRAFT&pagina=2');
  const table = within(await screen.findByRole('table'));
  fireEvent.click(
    table.getByRole('button', { name: 'Eliminar presupuesto PRE-0001' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar borrador' }));
  await screen.findByText('Mostrando 1–10 de 10 presupuestos');
  expect(router.state.location.search).toBe('?estado=DRAFT');
  expect(screen.getAllByText('Presupuesto eliminado.')).toHaveLength(1);
});

test('la tabla de escritorio muestra la patente con el mismo componente que Vehículos', async () => {
  screenWidth(1440);
  mockApi({
    'GET /api/auth/me': session,
    'GET /api/estimates?limit=10&page=1': () =>
      json(200, {
        items: [
          draft({
            vehicleBrand: 'Fiat',
            vehicleModel: 'Cronos',
            vehiclePlate: 'AB123CD',
          }),
        ],
        page: 1,
        total: 1,
        truncated: false,
      }),
  });
  renderAt('/presupuestos');
  const table = await screen.findByRole('table');
  expect(within(table).getByText('AB 123 CD')).toHaveClass('vehicle-plate');
  expect(within(table).getByText('Fiat Cronos')).toBeVisible();
});

test('en la tabla de escritorio solo los borradores se pueden editar o eliminar', async () => {
  screenWidth(1440);
  mockApi({
    'GET /api/auth/me': session,
    'GET /api/estimates?limit=10&page=1': () =>
      json(200, {
        items: [draft(), draft({ id: 'est-2', status: 'SENT' })],
        page: 1,
        total: 2,
        truncated: false,
      }),
  });
  renderAt('/presupuestos');
  const table = within(await screen.findByRole('table'));
  expect(table.getAllByRole('row')).toHaveLength(3);
  expect(
    table.getAllByRole('button').map((b) => b.getAttribute('aria-label')),
  ).toEqual(['Editar presupuesto PRE-0001', 'Eliminar presupuesto PRE-0001']);
});

test('filtra por estado con los segmentos y vuelve a la primera página', async () => {
  const page = (number: number) => () =>
    json(200, { items: [draft()], page: number, total: 30, truncated: true });
  mockApi({
    'GET /api/auth/me': session,
    'GET /api/estimates?limit=10&page=2': page(2),
    'GET /api/estimates?limit=10&page=1&status=SENT': page(1),
  });
  const router = renderAt('/presupuestos?pagina=2');
  await screen.findByText('Página 2 de 3');
  fireEvent.click(screen.getByRole('button', { name: 'Enviados' }));
  await screen.findByText('Página 1 de 3');
  expect(router.state.location.search).toBe('?estado=SENT');
  expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
});

test('si el listado no carga muestra el motivo y permite reintentar', async () => {
  let fail = true;
  mockApi({
    'GET /api/auth/me': session,
    'GET /api/estimates?limit=10&page=1': () =>
      fail
        ? json(503, { message: 'Servicio no disponible.' })
        : json(200, { items: [], page: 1, total: 0, truncated: false }),
  });
  renderAt('/presupuestos');
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('No pudimos cargar los presupuestos.');
  expect(alert).toHaveTextContent('Servicio no disponible.');
  fail = false;
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText('Todavía no hay presupuestos.')).toBeVisible();
});

test('el enlace directo a WhatsApp abre el popup sobre el presupuesto y al cerrarlo queda en el detalle', async () => {
  const mock = mockApi({
    'GET /api/auth/me': session,
    ['GET ' + estimatePath]: () => json(200, draft()),
  });
  const router = renderAt(estimateUrl + '/whatsapp');
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Compartir por WhatsApp' }),
  );
  const loads = calls(mock, 'GET ' + estimatePath).length;
  fireEvent.click(dialog.getByRole('button', { name: 'Cerrar' }));
  await waitFor(() => expect(router.state.location.pathname).toBe(estimateUrl));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('heading', { name: /PRE-0001/ })).toBeVisible();
  expect(calls(mock, 'GET ' + estimatePath)).toHaveLength(loads);
});

test('un borrador sin conceptos o vencido explica por qué no se puede enviar', async () => {
  mockApi({
    'GET /api/auth/me': session,
    ['GET ' + estimatePath]: () =>
      json(200, draft({ validUntil: '2020-01-01' })),
  });
  renderAt(estimateUrl);
  expect(
    await screen.findByRole('button', { name: 'Marcar como enviado' }),
  ).toBeDisabled();
  expect(
    screen.getByText(
      'Agregá al menos un concepto para poder marcarlo como enviado.',
    ),
  ).toBeVisible();
  expect(
    screen.getByText('Actualizá la vigencia para poder emitir el presupuesto.'),
  ).toBeVisible();
});
