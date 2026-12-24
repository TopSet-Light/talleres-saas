import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  calls,
  json,
  mockApi as mockHttp,
  owner,
  renderAt,
} from '../../../test-utils';
import type { Customer } from '../api/customers';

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

const me = {
  ...owner,
  permissions: [...owner.permissions, 'customers.read', 'customers.write'],
};
const path = '/api/customers/cliente-a';

function mockApi(handlers: Parameters<typeof mockHttp>[0]) {
  return mockHttp({
    [`GET ${path}/history`]: () =>
      json(200, {
        customerId: 'cliente-a',
        workOrders: { status: 'unavailable' },
        estimates: { status: 'unavailable' },
        payments: { status: 'unavailable' },
      }),
    ...handlers,
  });
}
const profile: Customer = {
  id: 'cliente-a',
  name: 'Persona de prueba',
  type: 'INDIVIDUAL',
  phone: '1100000027',
  taxId: null,
  email: null,
  address: null,
  notes: null,
  active: true,
  createdAt: '2026-12-04T12:00:00Z',
};

describe('Clientes · TS-27', () => {
  it('crea un contacto desde el modal y ofrece abrir la ficha al confirmar', async () => {
    const saved = { ...profile, name: null };
    let created = false;
    const fetchMock = mockApi({
      'GET /api/auth/me': () => json(200, me),
      'GET /api/customers?page=1&status=active': () =>
        json(200, { items: created ? [saved] : [], hasNext: false }),
      'POST /api/customers': () => {
        created = true;
        return json(201, saved);
      },
      [`GET ${path}`]: () => json(200, saved),
      [`GET ${path}/vehicles`]: () => json(200, []),
    });

    const router = renderAt('/mas');
    fireEvent.click(
      await screen.findByRole('link', { name: 'Clientes Personas y empresas' }),
    );
    fireEvent.click(
      await screen.findByRole('button', { name: /nuevo cliente/i }),
    );
    const dialog = within(
      screen.getByRole('dialog', { name: 'Nuevo cliente' }),
    );
    expect(router.state.location.pathname).toBe('/clientes');
    expect(
      dialog
        .getByRole('button', { name: 'Guardar cliente' })
        .compareDocumentPosition(
          dialog.getByRole('button', { name: 'Cancelar' }),
        ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.change(dialog.getByLabelText('Teléfono / WhatsApp'), {
      target: { value: saved.phone },
    });
    fireEvent.click(dialog.getByRole('button', { name: 'Cerrar' }));
    expect(
      dialog.getByRole('button', { name: 'Seguir editando' }),
    ).toHaveFocus();
    fireEvent.click(dialog.getByRole('button', { name: 'Seguir editando' }));
    expect(dialog.getByLabelText('Teléfono / WhatsApp')).toHaveValue(
      saved.phone,
    );
    const saveButton = dialog.getByRole('button', { name: 'Guardar cliente' });
    expect(saveButton.nextElementSibling).toBe(
      dialog.getByRole('button', { name: 'Cancelar' }),
    );
    fireEvent.click(saveButton);

    expect(
      await screen.findByText('Cliente guardado correctamente.'),
    ).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Ver ficha' }));
    expect(
      await screen.findByRole('heading', { name: 'Contacto sin nombre' }),
    ).toBeVisible();
    expect(
      await screen.findByText(
        'Este cliente todavía no tiene vehículos asociados.',
      ),
    ).toBeVisible();
    expect(calls(fetchMock, 'POST /api/customers')).toEqual([
      { phone: saved.phone },
    ]);
  });

  it('consulta por los campos admitidos, distingue los estados y reintenta', async () => {
    const queries = [
      'Flota de prueba',
      '0000-0027',
      '12.345.678',
      '20-12345678-6',
    ];
    let attempts = 0;
    const routes: Parameters<typeof mockApi>[0] = {
      'GET /api/auth/me': () => json(200, me),
      'GET /api/customers?page=1&status=active': () =>
        json(200, { items: [], hasNext: false }),
      'GET /api/customers?page=1&status=active&q=ausente': () =>
        json(200, { items: [], hasNext: false }),
      'GET /api/customers?page=1&status=active&q=fallo': () =>
        attempts++ === 0
          ? json(503, { message: 'No disponible.' })
          : json(200, { items: [], hasNext: false }),
      [`GET ${path}`]: () => json(200, profile),
      [`GET ${path}/vehicles`]: () => json(200, []),
    };
    for (const q of queries) {
      const query = new URLSearchParams({ q });
      routes[`GET /api/customers?page=1&status=active&${query}`] = () =>
        json(200, { items: [profile], hasNext: false });
    }
    const fetchMock = mockApi(routes);
    renderAt('/clientes');
    const search = await screen.findByRole('searchbox');
    for (const q of queries) {
      fireEvent.change(search, { target: { value: q } });
      expect(screen.getByText('Cargando clientes…')).toBeVisible();
      expect(
        await screen.findByRole('link', { name: profile.name! }),
      ).toBeVisible();
      expect(
        calls(
          fetchMock,
          `GET /api/customers?page=1&status=active&${new URLSearchParams({ q })}`,
        ),
      ).toHaveLength(1);
    }
    fireEvent.click(screen.getByRole('link', { name: profile.name! }));
    expect(
      await screen.findByRole('heading', { name: profile.name! }),
    ).toBeVisible();
    const back = within(screen.getByRole('main')).getByRole('link', {
      name: 'Volver a clientes',
    });
    expect(back).toHaveClass('back-button');
    fireEvent.click(back);
    expect(await screen.findByRole('searchbox')).toHaveValue(queries.at(-1));

    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'ausente' },
    });
    const empty = 'No encontramos clientes que coincidan con la búsqueda.';
    expect(await screen.findByText(empty)).toBeVisible();
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'fallo' },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No pudimos cargar los clientes.',
    );
    expect(screen.queryByText(empty)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText(empty)).toBeVisible();
  });

  it('edita en un modal y actualiza la grilla conservando la búsqueda y el filtro', async () => {
    useDesktop();
    let current = profile;
    let reads = 0;
    const fetchMock = mockApi({
      'GET /api/auth/me': () => json(200, me),
      'GET /api/customers?page=1&status=active&q=Persona': () =>
        json(200, { items: [current], hasNext: false }),
      [`GET ${path}`]: () =>
        ++reads === 1
          ? json(503, { message: 'Volvé a intentar.' })
          : json(200, current),
      [`PATCH ${path}`]: (body) => {
        current = { ...current, ...(body as Partial<Customer>) };
        return json(200, current);
      },
    });
    const router = renderAt('/clientes?q=Persona&estado=activos');
    fireEvent.click(
      await screen.findByRole('button', { name: /nuevo cliente/i }),
    );
    expect(await screen.findByLabelText('Teléfono / WhatsApp')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(await screen.findByRole('searchbox')).toHaveValue('Persona');
    expect(screen.getByRole('button', { name: 'Activos' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(
      await screen.findByRole('button', {
        name: `Editar cliente ${profile.name}`,
      }),
    );
    const editor = within(
      screen.getByRole('dialog', { name: 'Editar cliente' }),
    );
    expect(await editor.findByRole('alert')).toHaveTextContent(
      'Volvé a intentar.',
    );
    fireEvent.click(editor.getByRole('button', { name: 'Reintentar' }));
    expect(await editor.findByLabelText('Teléfono / WhatsApp')).toHaveValue(
      profile.phone,
    );
    fireEvent.change(editor.getByLabelText('Nombre o razón social'), {
      target: { value: 'Persona actualizada' },
    });
    expect(
      editor
        .getByRole('button', { name: 'Guardar cambios' })
        .compareDocumentPosition(
          editor.getByRole('button', { name: 'Cancelar' }),
        ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(editor.getByRole('button', { name: 'Guardar cambios' }));
    expect(
      await screen.findByRole('link', { name: 'Persona actualizada' }),
    ).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/clientes');
    expect(await screen.findByRole('searchbox')).toHaveValue('Persona');
    expect(screen.getByRole('button', { name: 'Activos' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(calls(fetchMock, 'POST /api/customers')).toHaveLength(0);
    expect(calls(fetchMock, `PATCH ${path}`)).toEqual([
      { name: 'Persona actualizada' },
    ]);
  });

  it('conserva el formulario y muestra el error de campo hasta corregirlo y guardar', async () => {
    useDesktop();
    let stored = profile;
    const fetchMock = mockApi({
      'GET /api/auth/me': () => json(200, me),
      [`GET ${path}`]: () => json(200, stored),
      [`GET ${path}/vehicles`]: () => json(200, []),
      [`PATCH ${path}`]: (body) => {
        const changes = body as Partial<Customer>;
        if (changes.email === 'inválido') {
          return json(400, {
            code: 'VALIDATION_ERROR',
            message: 'Revisá los datos ingresados.',
            fields: { email: 'Ingresá un email válido.' },
          });
        }
        stored = { ...stored, ...changes };
        return json(200, stored);
      },
    });

    const router = renderAt('/clientes/cliente-a');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Editar cliente' }),
    );
    expect(
      screen.getByRole('dialog', { name: 'Editar cliente' }),
    ).toBeVisible();
    expect(router.state.location.pathname).toBe('/clientes/cliente-a');
    const name = await screen.findByLabelText('Nombre o razón social');
    const phone = screen.getByLabelText('Teléfono / WhatsApp');
    expect(
      name.compareDocumentPosition(phone) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const email = screen.getByLabelText('Email (opcional)');
    const type = within(
      screen.getByRole('radiogroup', { name: 'Tipo de cliente' }),
    ).getByRole('radio', { name: 'Empresa' });
    const address = screen.getByLabelText('Dirección (opcional)');
    expect(type).not.toBeChecked();
    fireEvent.click(type);
    expect(type).toBeChecked();
    expect(type.closest('.record-rubber')).toHaveAttribute(
      'data-direction',
      'forward',
    );
    fireEvent.change(name, { target: { value: 'Flota de prueba SRL' } });
    fireEvent.change(email, { target: { value: 'inválido' } });
    fireEvent.change(address, { target: { value: 'Dirección de prueba' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Ingresá un email válido.')).toBeVisible();
    expect(email).toHaveAccessibleDescription('Ingresá un email válido.');
    expect(email).toHaveValue('inválido');
    expect(type).toBeChecked();
    expect(name).toHaveValue('Flota de prueba SRL');
    expect(address).toHaveValue('Dirección de prueba');
    expect(stored).toEqual(profile);

    fireEvent.change(email, { target: { value: 'flota@example.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(
      await screen.findByText('Cambios guardados correctamente.'),
    ).toBeVisible();
    expect(
      await screen.findByRole('heading', { name: 'Flota de prueba SRL' }),
    ).toBeVisible();
    expect(screen.getByText('flota@example.test')).toBeVisible();
    expect(screen.getByText('Dirección de prueba')).toBeVisible();
    expect(calls(fetchMock, `PATCH ${path}`).at(-1)).toEqual({
      type: 'COMPANY',
      name: 'Flota de prueba SRL',
      email: 'flota@example.test',
      address: 'Dirección de prueba',
    });
    await router.navigate('/clientes/cliente-a/editar');
    expect(await screen.findByLabelText('Email (opcional)')).toHaveValue(
      'flota@example.test',
    );
  });

  it('reintenta la consulta de vehículos sin perder la ficha y muestra todos los resultados', async () => {
    let resolveVehicles: ((response: Response) => void) | undefined;
    let attempts = 0;
    mockApi({
      'GET /api/auth/me': () => json(200, me),
      [`GET ${path}`]: () => json(200, profile),
      [`GET ${path}/vehicles`]: () => {
        if (attempts++ === 0)
          return new Promise((resolve) => {
            resolveVehicles = resolve;
          });
        return json(200, [
          {
            id: 'v1',
            brand: 'Fiat',
            model: 'Cronos',
            plate: 'AB123CD',
            mileage: 68420,
            active: true,
          },
          {
            id: 'v2',
            brand: 'VW',
            model: 'Gol',
            plate: null,
            mileage: null,
            active: false,
          },
        ]);
      },
    });
    renderAt('/clientes/cliente-a');
    expect(await screen.findByText('Cargando vehículos…')).toBeVisible();
    await waitFor(() => expect(resolveVehicles).toBeDefined());
    resolveVehicles?.(json(503, { message: 'No disponible.' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No pudimos cargar los vehículos.',
    );
    expect(
      screen.queryByText('Este cliente todavía no tiene vehículos asociados.'),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: profile.name! })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(
      await screen.findByText('Fiat Cronos', { exact: false }),
    ).toBeVisible();
    expect(screen.getByText('VW Gol', { exact: false })).toBeVisible();
    expect(
      within(screen.getByRole('region', { name: 'Vehículos' })).getAllByRole(
        'listitem',
      ),
    ).toHaveLength(2);
  });

  it('permite al mecánico consultar y bloquea las rutas de escritura', async () => {
    mockApi({
      'GET /api/auth/me': () =>
        json(200, { ...me, role: 'MECHANIC', permissions: ['customers.read'] }),
      [`GET ${path}`]: () => json(200, profile),
      [`GET ${path}/vehicles`]: () => json(200, []),
    });
    const router = renderAt('/clientes/cliente-a');
    expect(
      await screen.findByRole('heading', { name: profile.name! }),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Editar cliente' }),
    ).not.toBeInTheDocument();
    await router.navigate('/clientes/cliente-a/editar');
    expect(
      await screen.findByRole('heading', { name: 'Acceso denegado' }),
    ).toBeVisible();
  });
});

it('confirma el archivo desde la grilla y conserva la ficha en Archivados', async () => {
  useDesktop();
  let current = profile;
  let attempts = 0;
  const fetchMock = mockApi({
    'GET /api/auth/me': () => json(200, me),
    'GET /api/customers?page=1&status=active': () =>
      json(200, { items: current.active ? [current] : [], hasNext: false }),
    'GET /api/customers?page=1&status=archived': () =>
      json(200, { items: [current], hasNext: false }),
    [`PATCH ${path}/archive`]: () => {
      if (++attempts === 1) return json(503, { message: 'Volvé a intentar.' });
      current = { ...current, active: false };
      return json(200, current);
    },
  });
  renderAt('/clientes');
  const archive = await screen.findByRole('button', {
    name: `Archivar cliente ${profile.name}`,
  });
  fireEvent.click(archive);
  const dialog = within(
    screen.getByRole('dialog', {
      name: '¿Archivar este cliente?',
    }),
  );
  expect(calls(fetchMock, `PATCH ${path}/archive`)).toEqual([]);
  expect(dialog.getAllByRole('button')).toEqual([
    dialog.getByRole('button', { name: 'Cancelar' }),
    dialog.getByRole('button', { name: 'Archivar cliente' }),
  ]);
  fireEvent.click(dialog.getByRole('button', { name: 'Archivar cliente' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent(
    'Volvé a intentar.',
  );
  expect(current.active).toBe(true);
  fireEvent.click(dialog.getByRole('button', { name: 'Archivar cliente' }));
  expect(await screen.findByText('Cliente archivado.')).toBeVisible();
  expect(
    screen.queryByRole('link', { name: profile.name! }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Archivados' }));
  expect(
    await screen.findByRole('link', { name: profile.name! }),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: /Archivar cliente/ }),
  ).not.toBeInTheDocument();
});

it('pages customers and deletes only after explicit confirmation', async () => {
  useDesktop();
  const item = { ...profile };
  const firstPage = Array.from({ length: 10 }, (_, index) => ({
    ...item,
    id: String(index),
  }));
  let removed = false;
  const requests = mockApi({
    'GET /api/auth/me': () => json(200, me),
    'GET /api/customers?page=1&status=active': () =>
      json(200, { items: firstPage, total: removed ? 10 : 11, page: 1 }),
    'GET /api/customers?page=2&status=active': () =>
      json(
        200,
        removed
          ? { items: firstPage, total: 10, page: 1 }
          : { items: [{ ...item, id: 'second' }], total: 11, page: 2 },
      ),
    'GET /api/customers?page=1&status=active&limit=25': () =>
      json(200, { items: firstPage, total: 10, page: 1 }),
    'DELETE /api/customers/second': () => {
      removed = true;
      return json(204);
    },
  });
  const router = renderAt('/clientes');
  expect(
    await screen.findByRole('combobox', { name: 'Por página' }),
  ).toHaveValue('10');
  expect(
    screen.queryByRole('link', { name: /Volver a(l menú| inicio)/ }),
  ).not.toBeInTheDocument();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Página siguiente' }),
  );
  expect(
    await screen.findByRole('button', { name: 'Página 2' }),
  ).toHaveAttribute('aria-current', 'page');
  expect(screen.getByText('Mostrando 11–11 de 11 clientes')).toBeVisible();
  expect(
    screen.getByRole('button', { name: /Archivar cliente/ }),
  ).toBeVisible();
  const remove = screen.getByRole('button', { name: /Eliminar cliente/ });
  fireEvent.mouseOver(remove);
  expect(
    await screen.findByRole('tooltip', { name: 'Eliminar' }),
  ).toBeVisible();
  fireEvent.click(remove);
  const dialog = within(
    screen.getByRole('dialog', {
      name: '¿Eliminar este cliente?',
    }),
  );
  expect(dialog.getByRole('status')).toHaveTextContent(
    'Esta acción es definitiva',
  );
  expect(dialog.getAllByRole('button')).toEqual([
    dialog.getByRole('button', { name: 'Eliminar definitivamente' }),
    dialog.getByRole('button', { name: 'Cancelar' }),
  ]);
  fireEvent.click(dialog.getByRole('button', { name: 'Cancelar' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.click(remove);
  expect(calls(requests, 'DELETE /api/customers/second')).toHaveLength(0);
  fireEvent.click(
    screen.getByRole('button', { name: 'Eliminar definitivamente' }),
  );
  await screen.findByText('Cliente eliminado.');
  expect(calls(requests, 'DELETE /api/customers/second')).toHaveLength(1);
  await waitFor(() => {
    expect(router.state.location.search).toBe('');
    expect(
      calls(requests, 'GET /api/customers?page=1&status=active'),
    ).toHaveLength(2);
    expect(screen.getByText('Mostrando 1–10 de 10 clientes')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Página siguiente' }),
    ).not.toBeInTheDocument();
  });
  fireEvent.change(screen.getByRole('combobox', { name: 'Por página' }), {
    target: { value: '25' },
  });
  expect(
    await screen.findByRole('combobox', { name: 'Por página' }),
  ).toHaveValue('25');
  expect(
    calls(requests, 'GET /api/customers?page=1&status=active&limit=25'),
  ).toHaveLength(1);
});

const listed: Customer[] = [
  { ...profile, taxId: '32458117' },
  {
    ...profile,
    id: 'cliente-b',
    name: 'Flota de prueba SRL',
    type: 'COMPANY',
    taxId: '30714589632',
  },
  { ...profile, id: 'cliente-c', name: null, active: false },
];
const listing = {
  'GET /api/auth/me': () => json(200, me),
  'GET /api/customers?page=1&status=active': () =>
    json(200, { items: listed, total: 11, page: 1 }),
  'GET /api/customers?page=2&status=active': () =>
    json(200, { items: listed.slice(0, 1), total: 11, page: 2 }),
};

it('dibuja la tabla en PC con iniciales, documento y acceso a los vehículos', async () => {
  useDesktop();
  mockApi(listing);
  renderAt('/clientes#buscar-clientes');
  const table = within(await screen.findByRole('table', { name: 'Clientes' }));
  expect(screen.getByRole('searchbox')).toHaveFocus();
  expect(
    table.getAllByRole('columnheader').map((cell) => cell.textContent),
  ).toEqual(['Cliente', 'Tipo', 'Teléfono', 'Vehículos', 'Estado', 'Acciones']);
  const [, person, company, unnamed] = table.getAllByRole('row');
  expect(person).toHaveTextContent('PDPersona de pruebaDNI 32.458.117');
  expect(company).toHaveTextContent('CUIT 30-71458963-2');
  expect(company).toHaveTextContent('Empresa');
  expect(unnamed).toHaveTextContent('?Contacto sin nombreSin DNI/CUIT');
  expect(within(unnamed).getByText('Archivado')).toBeVisible();
  expect(
    within(unnamed).queryByRole('button', { name: /Archivar cliente/ }),
  ).not.toBeInTheDocument();
  expect(
    within(company).getByRole('link', {
      name: 'Ver vehículos de Flota de prueba SRL',
    }),
  ).toHaveAttribute('href', '/clientes/cliente-b#vehiculos');
});

it('en el celular usa tarjetas, una hoja de acciones y Anterior o Siguiente', async () => {
  mockApi(listing);
  renderAt('/clientes');
  const cards = within(await screen.findByRole('list', { name: 'Clientes' }));
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(cards.getByText('Particular · DNI 32.458.117')).toBeVisible();
  expect(screen.getByText('Mostrando 1–3 de 11 clientes')).toBeVisible();

  fireEvent.click(
    cards.getByRole('button', { name: 'Más acciones de Contacto sin nombre' }),
  );
  let sheet = within(
    screen.getByRole('dialog', { name: 'Contacto sin nombre' }),
  );
  expect(sheet.getByRole('button', { name: /^Editar cliente/ })).toBeVisible();
  expect(
    sheet.queryByRole('button', { name: /^Archivar/ }),
  ).not.toBeInTheDocument();
  fireEvent.click(sheet.getByRole('button', { name: 'Cerrar' }));

  fireEvent.click(
    cards.getByRole('button', { name: 'Más acciones de Persona de prueba' }),
  );
  sheet = within(screen.getByRole('dialog', { name: 'Persona de prueba' }));
  fireEvent.click(sheet.getByRole('button', { name: /^Archivar/ }));
  const confirm = within(
    screen.getByRole('dialog', { name: '¿Archivar este cliente?' }),
  );
  fireEvent.click(confirm.getByRole('button', { name: 'Cancelar' }));

  expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
  expect(await screen.findByText('Página 2 de 2')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled();
});

it('sin permiso de escritura consulta el listado sin alta ni acciones', async () => {
  mockApi({
    ...listing,
    'GET /api/auth/me': () =>
      json(200, { ...me, role: 'MECHANIC', permissions: ['customers.read'] }),
  });
  renderAt('/clientes');
  expect(
    await screen.findByRole('link', { name: 'Persona de prueba' }),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: /Nuevo cliente|Más acciones/ }),
  ).not.toBeInTheDocument();
});

it('en el celular pide lo mínimo y despliega «Más datos» también ante un error', async () => {
  const requests = mockApi({
    ...listing,
    'POST /api/customers': () =>
      json(400, {
        code: 'VALIDATION_ERROR',
        message: 'Revisá los datos ingresados.',
        fields: { taxId: 'Ingresá un DNI o CUIT válido.' },
      }),
  });
  renderAt('/clientes/nuevo');
  const more = await screen.findByRole('button', { name: /^Más datos/ });
  const taxId = screen.getByLabelText('DNI / CUIT (opcional)');
  expect(more).toHaveAttribute('aria-expanded', 'false');
  expect(taxId).not.toBeVisible();
  fireEvent.click(more);
  expect(taxId).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /^Menos datos/ }));
  expect(taxId).not.toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: 'Guardar cliente' }));
  const phone = screen.getByLabelText('Teléfono / WhatsApp');
  expect(phone).toHaveAccessibleDescription('Ingresá un teléfono.');
  expect(phone).toHaveFocus();
  expect(calls(requests, 'POST /api/customers')).toHaveLength(0);

  fireEvent.change(phone, { target: { value: '1100000027' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cliente' }));
  expect(
    await screen.findByText('Ingresá un DNI o CUIT válido.'),
  ).toBeVisible();
  expect(taxId).toBeVisible();
});
it('keeps the archived empty state free of redundant actions', async () => {
  mockApi({
    'GET /api/auth/me': () => json(200, me),
    'GET /api/customers?page=1&status=archived': () =>
      json(200, { items: [], hasNext: false }),
  });
  renderAt('/clientes?estado=archivados');
  expect(await screen.findByText('No hay clientes archivados.')).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Ver activos' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Activos' })).toBeEnabled();
});

it('keeps the rubber indicator aligned when switching filters in both directions', async () => {
  mockApi({
    'GET /api/auth/me': () => json(200, me),
    'GET /api/customers?page=1&status=active': () =>
      json(200, { items: [], hasNext: false }),
    'GET /api/customers?page=1&status=archived': () =>
      json(200, { items: [], hasNext: false }),
    'GET /api/customers?page=1&status=all': () =>
      json(200, { items: [], hasNext: false }),
  });
  renderAt('/clientes');
  const filters = await screen.findByRole('group', {
    name: 'Estado del cliente',
  });
  const active = within(filters).getByRole('button', { name: 'Activos' });
  const all = within(filters).getByRole('button', { name: 'Todos' });
  const archived = within(filters).getByRole('button', { name: 'Archivados' });
  fireEvent.click(all);
  expect(all).toHaveAttribute('aria-pressed', 'true');
  expect(filters).toHaveAttribute('data-direction', 'forward');
  fireEvent.click(archived);
  expect(archived).toHaveAttribute('aria-pressed', 'true');
  expect(filters).toHaveAttribute('data-direction', 'backward');
  fireEvent.click(active);
  expect(active).toHaveAttribute('aria-pressed', 'true');
  await screen.findByText('No hay clientes activos.');
});
