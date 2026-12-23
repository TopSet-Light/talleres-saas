import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { calls, json, mockApi, owner, renderAt } from '../../../test-utils';
import type { Customer, DuplicateMatch } from '../api/customers';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** La PC y el celular dibujan el listado y las acciones de otra manera. */
function useDesktop() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: /^\(min-width: (900|1360)px\)$/.test(query),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

const editor = {
  ...owner,
  permissions: [...owner.permissions, 'customers.read', 'customers.write'],
};
const id = 'cliente-ts29';
const path = `/api/customers/${id}`;
const profile: Customer = {
  id,
  type: 'INDIVIDUAL',
  name: 'Cliente de prueba',
  phone: '1100000029',
  taxId: null,
  active: true,
  email: null,
  address: null,
  notes: null,
  createdAt: '2026-12-04T12:00:00Z',
};
const unavailable = {
  customerId: id,
  workOrders: { status: 'unavailable' },
  estimates: { status: 'unavailable' },
  payments: { status: 'unavailable' },
};
const history = {
  customerId: id,
  workOrders: {
    status: 'available',
    items: [
      {
        id: 'orden-a',
        number: 'OT-0042',
        title: 'Fiat Cronos',
        date: '2026-12-04',
      },
      {
        id: 'orden-b',
        number: 'OT-0043',
        title: 'Diagnóstico',
        status: 'En revisión',
      },
    ],
  },
  estimates: { status: 'available', items: [] },
  payments: { status: 'unavailable' },
};
const matches: DuplicateMatch[] = [
  {
    id: 'otro-a',
    name: 'Ficha existente',
    active: true,
    matchedFields: ['phone', 'email'],
  },
  {
    id: 'otro-b',
    name: 'Ficha archivada',
    active: false,
    matchedFields: ['taxId'],
  },
];
const warnings = [{ code: 'POSSIBLE_DUPLICATE', matches }];

function mockCustomer(overrides: Parameters<typeof mockApi>[0] = {}) {
  return mockApi({
    'GET /api/auth/me': () => json(200, editor),
    [`GET ${path}`]: () => json(200, profile),
    [`GET ${path}/history`]: () => json(200, unavailable),
    [`GET ${path}/vehicles`]: () => json(200, []),
    ...overrides,
  });
}

function historySection() {
  return within(screen.getByRole('region', { name: 'Historial' }));
}

function openTab(name: RegExp) {
  fireEvent.click(historySection().getByRole('tab', { name }));
  return within(historySection().getByRole('tabpanel'));
}

it('muestra movimientos, categoría vacía y módulo aún no disponible en una ficha archivada', async () => {
  mockCustomer({
    'GET /api/auth/me': () =>
      json(200, {
        ...editor,
        role: 'MECHANIC',
        permissions: ['customers.read'],
      }),
    [`GET ${path}`]: () => json(200, { ...profile, active: false }),
    [`GET ${path}/history`]: () => json(200, history),
  });
  renderAt(`/clientes/${id}`);
  expect(await screen.findByText('Archivado')).toBeVisible();
  expect(
    screen.queryByRole('button', { name: /Registrar vehículo/ }),
  ).not.toBeInTheDocument();
  expect(await historySection().findByText('OT-0042')).toBeVisible();
  expect(historySection().getByText('Diagnóstico')).toBeVisible();
  expect(
    openTab(/^Presupuestos 0$/).getByText('Sin movimientos.'),
  ).toBeVisible();
  expect(
    openTab(/^Pagos$/).getByText('Módulo aún no disponible.'),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Archivar cliente' }),
  ).not.toBeInTheDocument();
});

it('HIS-02 links customer orders, estimates and payments and shows restricted categories', async () => {
  mockCustomer({
    [`GET ${path}/history`]: () =>
      json(200, {
        customerId: id,
        workOrders: {
          status: 'available',
          items: [
            {
              id: 'orden-a',
              number: 'OT-0042',
              status: 'IN_REPAIR',
              date: '2026-12-04T13:00:00.000Z',
              vehicle: { brand: 'Fiat', model: 'Cronos', plate: 'AB123CD' },
            },
          ],
        },
        estimates: {
          status: 'available',
          items: [
            {
              id: 'presupuesto-a',
              number: 'PRE-0007',
              status: 'SENT',
              date: '2026-12-01T13:00:00.000Z',
              amount: '150000.50',
            },
          ],
        },
        payments: {
          status: 'available',
          items: [
            {
              id: 'ajuste-a',
              workOrderId: 'orden-a',
              number: 'OT-0042',
              status: 'REFUND',
              date: '2026-12-05T13:00:00.000Z',
              amount: '-20.25',
              description: 'Devolución parcial',
            },
          ],
        },
      }),
  });
  renderAt(`/clientes/${id}`);
  await screen.findByRole('region', { name: 'Historial' });
  expect(
    await historySection().findByRole('link', {
      name: 'OT-0042',
    }),
  ).toHaveAttribute('href', '/ordenes/orden-a');
  expect(historySection().getByText('Fiat Cronos')).toBeVisible();
  expect(historySection().getByText('AB 123 CD')).toBeVisible();
  expect(historySection().getByText('04/12/2026')).toBeVisible();
  expect(historySection().getByText('En reparación')).toBeVisible();
  const estimates = openTab(/^Presupuestos 1$/);
  expect(estimates.getByRole('link', { name: 'PRE-0007' })).toHaveAttribute(
    'href',
    '/presupuestos/presupuesto-a',
  );
  expect(estimates.getByText('Enviado')).toBeVisible();
  expect(estimates.getByText(/\$\s?150\.000,50/)).toBeVisible();
  const payments = openTab(/^Pagos 1$/);
  expect(payments.getByRole('link', { name: 'OT-0042' })).toHaveAttribute(
    'href',
    '/ordenes/orden-a',
  );
  expect(payments.getByText('Devolución parcial')).toBeVisible();
  expect(payments.getByText('Devolución')).toBeVisible();
  expect(payments.getByText(/-\$\s?20,25/)).toBeVisible();
  cleanup();

  mockCustomer({
    [`GET ${path}/history`]: () =>
      json(200, { ...unavailable, estimates: { status: 'restricted' } }),
  });
  renderAt(`/clientes/${id}`);
  await screen.findByRole('tab', { name: 'Presupuestos' });
  expect(
    openTab(/^Presupuestos$/).getByText(
      'Tu rol no tiene acceso a esta categoría.',
    ),
  ).toBeVisible();
});

it('distingue la falla del historial y reintenta sin perder la ficha ni los vehículos', async () => {
  let attempts = 0;
  mockCustomer({
    [`GET ${path}/history`]: () =>
      attempts++ === 0
        ? json(503, { message: 'Servicio no disponible.' })
        : json(200, history),
  });
  renderAt(`/clientes/${id}`);
  expect(await historySectionAfterLoad()).toHaveTextContent(
    'No pudimos cargar el historial.',
  );
  expect(historySection().queryByRole('tablist')).not.toBeInTheDocument();
  expect(
    historySection().queryByText('Sin movimientos.'),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: profile.name! })).toBeVisible();
  await screen.findByText('Este cliente todavía no tiene vehículos asociados.');
  fireEvent.click(historySection().getByRole('button', { name: 'Reintentar' }));
  expect(await historySection().findByText('OT-0042')).toBeVisible();
});

async function historySectionAfterLoad() {
  const section = await screen.findByRole('region', { name: 'Historial' });
  return within(section).findByRole('alert');
}

it('cancela sin enviar el archivo, muestra el error y confirma el archivo al reintentar', async () => {
  useDesktop();
  let attempts = 0;
  const fetchMock = mockCustomer({
    [`PATCH ${path}/archive`]: () =>
      attempts++ === 0
        ? json(503, { message: 'Volvé a intentar.' })
        : json(200, { ...profile, active: false }),
    [`GET ${path}/history`]: () => json(200, history),
  });
  renderAt(`/clientes/${id}`);
  const more = await screen.findByRole('button', { name: 'Más acciones' });
  expect(more.closest('header')).toContainElement(
    screen.getByRole('button', { name: 'Editar cliente' }),
  );
  expect(
    screen.queryByRole('button', { name: 'Archivar cliente' }),
  ).not.toBeInTheDocument();
  function openArchive() {
    fireEvent.click(screen.getByRole('button', { name: 'Más acciones' }));
    fireEvent.click(screen.getByRole('button', { name: 'Archivar cliente' }));
  }
  openArchive();
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(calls(fetchMock, `PATCH ${path}/archive`)).toHaveLength(0);
  expect(screen.getByText('Activo')).toBeVisible();

  openArchive();
  fireEvent.click(screen.getByRole('button', { name: 'Archivar cliente' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'No se pudo archivar el cliente.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(screen.getByText('Activo')).toBeVisible();
  openArchive();
  fireEvent.click(screen.getByRole('button', { name: 'Archivar cliente' }));
  expect(
    await screen.findByText(
      'Cliente archivado. Podés seguir consultando su ficha, vehículos e historial.',
    ),
  ).toBeVisible();
  expect(screen.getByText('Archivado')).toBeVisible();
  expect(screen.getByRole('heading', { name: profile.name! })).toHaveFocus();
  expect(
    screen.queryByRole('button', { name: 'Más acciones' }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Archivar cliente' }),
  ).not.toBeInTheDocument();
  expect(await historySection().findByText('OT-0042')).toBeVisible();
  expect(calls(fetchMock, `PATCH ${path}/archive`)).toEqual([
    undefined,
    undefined,
  ]);
});

it('revisa coincidencias del alta y retoma el formulario sin crear otra ficha', async () => {
  useDesktop();
  let saved: Customer = {
    ...profile,
    email: 'cliente@example.test',
    notes: 'Nota ingresada',
  };
  const fetchMock = mockCustomer({
    'POST /api/customers': () => json(201, { ...saved, warnings }),
    [`GET ${path}`]: () => json(200, saved),
    [`PATCH ${path}`]: (body) => {
      saved = { ...saved, ...(body as Partial<Customer>) };
      return json(200, saved);
    },
  });
  renderAt('/clientes/nuevo');
  const fields = [
    ['Nombre o razón social', 'Cliente de prueba'],
    ['Teléfono / WhatsApp', ' 1100000029 '],
    ['Email (opcional)', 'cliente@example.test'],
    ['Notas (opcional)', 'Nota ingresada'],
  ];
  await screen.findByLabelText('Teléfono / WhatsApp');
  for (const [label, value] of fields)
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cliente' }));
  expect(
    await screen.findByRole('heading', { name: 'Posible cliente duplicado' }),
  ).toBeVisible();
  expect(screen.getByText('Coincide en Teléfono, Email')).toBeVisible();
  expect(screen.getByText('Coincide en DNI/CUIT')).toBeVisible();
  const other = screen.getByRole('link', {
    name: 'Ver ficha de Ficha archivada (nueva pestaña)',
  });
  expect(other).toHaveAttribute('href', '/clientes/otro-b');
  expect(other).toHaveAttribute('target', '_blank');
  fireEvent.click(screen.getByRole('button', { name: 'Volver a editar' }));
  for (const [label, value] of fields)
    expect(screen.getByLabelText(label)).toHaveValue(value);
  expect(
    screen.getByRole('button', { name: 'Guardar cambios' }),
  ).toBeDisabled();
  fireEvent.click(
    screen.getByRole('button', { name: 'Revisar coincidencias' }),
  );
  expect(
    await screen.findByRole('heading', { name: 'Posible cliente duplicado' }),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Volver a editar' }));
  fireEvent.change(screen.getByLabelText('Notas (opcional)'), {
    target: { value: 'Nota corregida' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect(
    await screen.findByText('Cambios guardados correctamente.'),
  ).toBeVisible();
  expect(await screen.findByText('Nota corregida')).toBeVisible();
  expect(calls(fetchMock, 'POST /api/customers')).toHaveLength(1);
  expect(calls(fetchMock, `PATCH ${path}`)).toEqual([
    { notes: 'Nota corregida' },
  ]);
});

it('revisa las coincidencias devueltas al editar y conserva lo escrito', async () => {
  const fetchMock = mockCustomer({
    [`PATCH ${path}`]: () =>
      json(200, { ...profile, name: 'Nombre corregido', warnings }),
  });
  renderAt(`/clientes/${id}/editar`);
  fireEvent.change(await screen.findByLabelText('Nombre o razón social'), {
    target: { value: 'Nombre corregido' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect(
    await screen.findByRole('heading', { name: 'Posible cliente duplicado' }),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Volver a editar' }));
  expect(screen.getByLabelText('Nombre o razón social')).toHaveValue(
    'Nombre corregido',
  );
  expect(calls(fetchMock, `PATCH ${path}`)).toEqual([
    { name: 'Nombre corregido' },
  ]);
});

it('recorre las pestañas del historial con el teclado', async () => {
  mockCustomer({ [`GET ${path}/history`]: () => json(200, history) });
  renderAt(`/clientes/${id}#vehiculos`);
  const orders = await screen.findByRole('tab', { name: 'Órdenes 2' });
  expect(screen.getByRole('heading', { name: 'Vehículos' })).toHaveFocus();
  const tabs = historySection().getAllByRole('tab');
  const tablist = historySection().getByRole('tablist');
  expect(orders).toHaveAttribute('aria-selected', 'true');
  expect(tabs.map((tab) => tab.tabIndex)).toEqual([0, -1, -1]);
  orders.focus();
  for (const [key, index, direction] of [
    ['ArrowRight', 1, 'forward'],
    ['End', 2, 'forward'],
    ['ArrowRight', 0, 'backward'],
    ['ArrowLeft', 2, 'forward'],
    ['Home', 0, 'backward'],
  ] as const) {
    fireEvent.keyDown(document.activeElement!, { key });
    expect(tabs[index]).toHaveFocus();
    expect(tabs[index]).toHaveAttribute('aria-selected', 'true');
    expect(tablist).toHaveAttribute('data-direction', direction);
    expect(historySection().getByRole('tabpanel')).toHaveAttribute(
      'aria-labelledby',
      tabs[index].id,
    );
  }
});

it('avisa el duplicado sobre el alta del listado y abre la ficha guardada', async () => {
  const fetchMock = mockCustomer({
    'GET /api/customers?page=1&status=active': () =>
      json(200, { items: [profile], total: 1, page: 1 }),
    'POST /api/customers': () => json(201, { ...profile, warnings }),
  });
  const router = renderAt('/clientes');
  async function saveDuplicate() {
    fireEvent.click(
      await screen.findByRole('button', { name: 'Nuevo cliente' }),
    );
    fireEvent.change(screen.getByLabelText('Teléfono / WhatsApp'), {
      target: { value: profile.phone },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cliente' }));
    return within(
      await screen.findByRole('dialog', { name: 'Posible cliente duplicado' }),
    );
  }

  // La ficha ya está guardada: cerrar el aviso cierra también el formulario.
  let review = await saveDuplicate();
  fireEvent.click(review.getByRole('button', { name: 'Cerrar' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/clientes');

  review = await saveDuplicate();
  fireEvent.click(review.getByRole('button', { name: 'Volver a editar' }));
  expect(
    screen.queryByRole('dialog', { name: 'Posible cliente duplicado' }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByText('La ficha ya está guardada con posibles coincidencias.')
      .parentElement,
  ).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Ver ficha guardada' }));
  expect(
    await screen.findByRole('heading', { name: profile.name! }),
  ).toBeVisible();
  expect(router.state.location.pathname).toBe(`/clientes/${id}`);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(calls(fetchMock, 'POST /api/customers')).toHaveLength(2);
});
