import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { calls, json, mockApi, owner, renderAt } from '../../../test-utils';
import type { SettingsInput } from '../api/workshop-settings';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const settings = {
  workshopName: 'Taller Norte',
  taxId: null,
  address: 'Dirección ficticia',
  locality: 'Localidad de prueba',
  contactPhone: null,
  contactEmail: null,
  documentFooter: null,
  defaultTerms: null,
  quoteValidityDays: 7,
  numbering: {
    workOrder: { prefix: 'OT-', next: 43 },
    estimate: { prefix: 'PRE-', next: 19 },
  },
  logo: null,
  updatedAt: '2026-11-18T12:00:00Z',
};

it('guarda todos los campos comerciales y actualiza el taller activo', async () => {
  const api = mockApi({
    'GET /api/auth/me': () => json(200, owner),
    'GET /api/workshop-settings': () => json(200, settings),
    'PUT /api/workshop-settings': (body) =>
      json(200, { ...settings, ...(body as SettingsInput) }),
  });
  renderAt('/configuracion');
  await screen.findByLabelText('Nombre comercial');
  fill('Nombre comercial', 'Nuevo nombre');
  fill('Condiciones predeterminadas', 'Pago al retirar');
  fill('Próxima orden', '44');
  fireEvent.click(
    screen.getByRole('button', { name: 'Guardar configuración' }),
  );
  expect(
    await screen.findByText('Configuración guardada.'),
  ).toBeInTheDocument();
  expect(calls(api, 'PUT /api/workshop-settings')).toEqual([
    {
      ...settings,
      logo: undefined,
      updatedAt: undefined,
      workshopName: 'Nuevo nombre',
      defaultTerms: 'Pago al retirar',
      numbering: {
        workOrder: { prefix: 'OT-', next: 44 },
        estimate: { prefix: 'PRE-', next: 19 },
      },
    },
  ]);
  expect(screen.getAllByText('Nuevo nombre').length).toBeGreaterThan(0);
});

it('conserva cambios cuando la API rechaza retroceder la numeración', async () => {
  mockApi({
    'GET /api/auth/me': () => json(200, owner),
    'GET /api/workshop-settings': () => json(200, settings),
    'PUT /api/workshop-settings': () =>
      json(409, {
        message: 'Revisá la numeración.',
        fields: { 'numbering.workOrder.next': 'No puede retroceder.' },
      }),
  });
  renderAt('/configuracion');
  await screen.findByLabelText('Nombre comercial');
  fill('Nombre comercial', 'Nombre pendiente');
  fill('Próxima orden', '2');
  fireEvent.click(
    screen.getByRole('button', { name: 'Guardar configuración' }),
  );
  expect(await screen.findByText('No puede retroceder.')).toBeInTheDocument();
  expect(screen.getByLabelText('Nombre comercial')).toHaveValue(
    'Nombre pendiente',
  );
  expect(screen.getByLabelText('Próxima orden')).toHaveValue(2);
});

it('sin settings.read deniega la pantalla antes de consultar datos', async () => {
  const api = mockApi({
    'GET /api/auth/me': () => json(200, { ...owner, permissions: [] }),
  });
  renderAt('/configuracion');
  expect(
    await screen.findByRole('heading', { name: 'Acceso denegado' }),
  ).toBeInTheDocument();
  expect(calls(api, 'GET /api/workshop-settings')).toHaveLength(0);
});

it('con permiso de lectura muestra los datos sin permitir cambios', async () => {
  mockApi({
    'GET /api/auth/me': () =>
      json(200, {
        ...owner,
        role: 'RECEPTION',
        permissions: ['settings.read'],
      }),
    'GET /api/workshop-settings': () => json(200, settings),
  });
  renderAt('/configuracion');
  expect(await screen.findByLabelText('Nombre comercial')).toBeDisabled();
  expect(
    screen.queryByRole('button', { name: 'Guardar configuración' }),
  ).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Seleccionar logo')).not.toBeInTheDocument();
});

it('sube multipart y elimina el logo sin descartar el texto pendiente', async () => {
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: vi.fn(() => 'blob:preview'),
      revokeObjectURL: vi.fn(),
    }),
  );
  let received: unknown;
  const api = mockApi({
    'GET /api/auth/me': () => json(200, owner),
    'GET /api/workshop-settings': () => json(200, settings),
    'PUT /api/workshop-settings/logo': (body) => {
      received = body;
      return json(200, {
        ...settings,
        logo: { url: '/api/workshop-settings/logo', updatedAt: '2026-11-18' },
      });
    },
    'DELETE /api/workshop-settings/logo': () => json(204),
  });
  renderAt('/configuracion');
  await screen.findByLabelText('Nombre comercial');
  fill('Nombre comercial', 'Sin guardar');
  const file = new File(['png de prueba'], 'logo.png', { type: 'image/png' });
  fireEvent.change(screen.getByLabelText('Seleccionar logo'), {
    target: { files: [file] },
  });
  await screen.findByAltText('Vista previa del logo');
  fireEvent.click(screen.getByRole('button', { name: 'Guardar logo' }));
  expect(await screen.findByText('Logo guardado.')).toBeInTheDocument();
  expect(received).toBeInstanceOf(FormData);
  expect((received as FormData).get('logo')).toBe(file);
  const request = api.mock.calls.find(
    ([url]) => url === '/api/workshop-settings/logo',
  )![1]!;
  expect(request.headers).toBeUndefined();
  expect(screen.getByLabelText('Nombre comercial')).toHaveValue('Sin guardar');
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar logo' }));
  const dialog = screen.getByRole('dialog', {
    name: '¿Eliminar el logo del taller?',
  });
  expect(calls(api, 'DELETE /api/workshop-settings/logo')).toHaveLength(0);
  expect(
    within(dialog)
      .getAllByRole('button')
      .map((button) => button.textContent),
  ).toEqual(['Eliminar logo', 'Cancelar']);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
  expect(screen.getByAltText('Logo actual del taller')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar logo' }));
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: 'Eliminar logo',
    }),
  );
  await screen.findByText('Logo eliminado.');
  expect(calls(api, 'DELETE /api/workshop-settings/logo')).toHaveLength(1);
  expect(
    screen.queryByAltText('Logo actual del taller'),
  ).not.toBeInTheDocument();
  expect(screen.getByLabelText('Nombre comercial')).toHaveValue('Sin guardar');
  await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalled());
});

it('deja el guardado general después de las tarjetas y mantiene el logo como acción independiente', async () => {
  const api = mockApi({
    'GET /api/auth/me': () => json(200, owner),
    'GET /api/workshop-settings': () => json(200, settings),
    'PUT /api/workshop-settings': (body) =>
      json(200, { ...settings, ...(body as SettingsInput) }),
  });
  renderAt('/configuracion');
  const save = await screen.findByRole('button', {
    name: 'Guardar configuración',
  });
  const logo = screen.getByRole('region', { name: 'Logo del taller' });
  const next = screen.getByLabelText('Próximo presupuesto');
  expect(
    logo.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    next.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    within(logo).getByRole('button', { name: 'Guardar logo' }),
  ).toHaveAttribute('type', 'button');

  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: vi.fn(() => 'blob:pending-logo'),
      revokeObjectURL: vi.fn(),
    }),
  );
  fireEvent.change(screen.getByLabelText('Seleccionar logo'), {
    target: {
      files: [new File(['logo ficticio'], 'logo.png', { type: 'image/png' })],
    },
  });
  await screen.findByAltText('Vista previa del logo');
  fireEvent.click(save);
  await screen.findByText('Configuración guardada.');
  expect(screen.getByAltText('Vista previa del logo')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Guardar logo' })).toBeEnabled();
  expect(calls(api, 'PUT /api/workshop-settings/logo')).toHaveLength(0);
});

it('muestra las mismas secciones de configuración en datos, órdenes y horarios', async () => {
  mockApi({
    'GET /api/auth/me': () => json(200, owner),
    'GET /api/workshop-settings': () => json(200, settings),
    'GET /api/appointments/schedule': () =>
      json(200, { capacity: 1, windows: [] }),
  });
  renderAt('/configuracion');
  const nav = await screen.findByRole('navigation', {
    name: 'Secciones de configuración',
  });
  expect(
    within(nav)
      .getAllByRole('link')
      .map((link) => link.getAttribute('aria-label')),
  ).toEqual([
    'Datos del taller',
    'Órdenes',
    'Horarios y cupos',
    'Equipo y accesos',
  ]);
  expect(
    within(nav).getByRole('link', { name: 'Datos del taller' }),
  ).toHaveAttribute('aria-current', 'page');
  // Un solo título por sección, igual en celular y escritorio.
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'Datos del taller',
  );
  // Los límites del formulario coinciden con los que valida la API.
  expect(await screen.findByLabelText('Domicilio')).toHaveAttribute(
    'maxLength',
    '300',
  );
  expect(screen.getByLabelText('Pie de los documentos')).toHaveAttribute(
    'maxLength',
    '1000',
  );
  expect(
    screen.getByText('Todavía no hay un logo cargado.'),
  ).toBeInTheDocument();

  fireEvent.click(within(nav).getByRole('link', { name: 'Horarios y cupos' }));
  const agendaLink = await screen.findByRole('link', { name: 'Ver agenda' });
  const scheduleNav = await screen.findByRole('navigation', {
    name: 'Secciones de configuración',
  });
  expect(
    within(scheduleNav).getByRole('link', { name: 'Horarios y cupos' }),
  ).toHaveAttribute('aria-current', 'page');
  // «Datos del taller» (/configuracion) no queda marcada como actual en una subsección.
  expect(
    within(scheduleNav)
      .getAllByRole('link')
      .filter((link) => link.getAttribute('aria-current') === 'page'),
  ).toHaveLength(1);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'Horarios y cupos',
  );
  // Desde Configuración no se ofrece «volver» a una agenda de la que no se vino.
  expect(screen.queryByText('‹ Volver a Agenda')).not.toBeInTheDocument();
  expect(agendaLink).toHaveAttribute('href', '/agenda');
});

it('avisa antes de salir de los datos del taller y deja navegar si se restaura o guarda la edición', async () => {
  const api = mockApi({
    'GET /api/auth/me': () => json(200, owner),
    'GET /api/workshop-settings': () => json(200, settings),
    'PUT /api/workshop-settings': (body) =>
      json(200, { ...settings, ...(body as SettingsInput) }),
    'GET /api/appointments/schedule': () =>
      json(200, { capacity: 1, windows: [] }),
  });
  const router = renderAt('/configuracion');
  await screen.findByLabelText('Nombre comercial');
  const leave = () =>
    fireEvent.click(
      within(
        screen.getByRole('navigation', {
          name: 'Secciones de configuración',
        }),
      ).getByRole('link', { name: 'Horarios y cupos' }),
    );
  fill('Nombre comercial', 'Nombre pendiente');
  const beforeUnload = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(beforeUnload);
  expect(beforeUnload.defaultPrevented).toBe(true);
  leave();
  const dialog = within(
    screen.getByRole('dialog', { name: '¿Descartar los cambios?' }),
  );
  expect(
    dialog.getAllByRole('button').map((button) => button.textContent),
  ).toEqual(['Descartar cambios', 'Seguir editando']);
  fireEvent.click(dialog.getByRole('button', { name: 'Seguir editando' }));
  expect(router.state.location.pathname).toBe('/configuracion');
  expect(screen.getByLabelText('Nombre comercial')).toHaveValue(
    'Nombre pendiente',
  );

  fill('Nombre comercial', settings.workshopName);
  leave();
  await screen.findByLabelText('Turnos simultáneos');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  fireEvent.click(
    within(
      screen.getByRole('navigation', { name: 'Secciones de configuración' }),
    ).getByRole('link', { name: 'Datos del taller' }),
  );
  await screen.findByLabelText('Nombre comercial');
  fill('Nombre comercial', 'Nombre guardado');
  fireEvent.click(
    screen.getByRole('button', { name: 'Guardar configuración' }),
  );
  await screen.findByText('Configuración guardada.');
  const afterSave = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(afterSave);
  expect(afterSave.defaultPrevented).toBe(false);
  leave();
  await screen.findByLabelText('Turnos simultáneos');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(calls(api, 'PUT /api/workshop-settings')).toHaveLength(1);
});

it.each([
  {
    section: 'Órdenes',
    path: '/configuracion/ordenes',
    label: 'Nuevo control',
    value: 'Batería',
  },
  {
    section: 'Horarios y cupos',
    path: '/configuracion/horarios',
    label: 'Turnos simultáneos',
    value: '3',
  },
  {
    section: 'Equipo y accesos',
    path: '/empleados',
    label: 'Email',
    value: 'persona@example.invalid',
  },
])(
  'protege los cambios pendientes de $section al navegar a otra sección',
  async ({ path, label, value }) => {
    const api = mockApi({
      'GET /api/auth/me': () => json(200, owner),
      'GET /api/workshop-settings': () => json(200, settings),
      'GET /api/work-orders/settings': () =>
        json(200, { version: 1, disabled: [], points: [], counts: {} }),
      'GET /api/appointments/schedule': () =>
        json(200, { capacity: 1, windows: [] }),
      'GET /api/employees': () => json(200, []),
      'GET /api/invitations': () => json(200, []),
    });
    const router = renderAt(path);
    const field = await screen.findByLabelText(label);
    fireEvent.change(field, { target: { value } });
    const leave = () =>
      fireEvent.click(
        within(
          screen.getByRole('navigation', {
            name: 'Secciones de configuración',
          }),
        ).getByRole('link', { name: 'Datos del taller' }),
      );
    leave();
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Seguir editando',
      }),
    );
    expect(router.state.location.pathname).toBe(path);
    expect(field).toHaveValue(
      label === 'Turnos simultáneos' ? Number(value) : value,
    );
    leave();
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Descartar cambios',
      }),
    );
    await screen.findByLabelText('Nombre comercial');
    expect(router.state.location.pathname).toBe('/configuracion');
    expect(
      api.mock.calls.every(
        ([, init]) => !init?.method || init.method === 'GET',
      ),
    ).toBe(true);
  },
);

it('anima el indicador desde la sección anterior al cambiar de pantalla', async () => {
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(
    function (this: HTMLElement) {
      return this.getAttribute('href') === '/configuracion/horarios' ? 200 : 4;
    },
  );
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(40);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600);
  try {
    mockApi({
      'GET /api/auth/me': () => json(200, owner),
      'GET /api/workshop-settings': () => json(200, settings),
      'GET /api/appointments/schedule': () =>
        json(200, { capacity: 1, windows: [] }),
    });
    renderAt('/configuracion');
    const label = { name: 'Secciones de configuración' };
    const firstNav = await screen.findByRole('navigation', label);
    expect(firstNav.style.getPropertyValue('--selection-left')).toBe('4px');
    fireEvent.click(
      within(firstNav).getByRole('link', { name: 'Horarios y cupos' }),
    );

    await screen.findByRole('heading', { name: /Horarios y cupos/ });
    const scheduleNav = screen.getByRole('navigation', label);
    expect(scheduleNav).toHaveAttribute('data-selection-from-previous', 'true');
    expect(scheduleNav).toHaveAttribute('data-direction', 'forward');
    expect(scheduleNav.style.getPropertyValue('--selection-from-left')).toBe(
      '4px',
    );
    expect(scheduleNav.style.getPropertyValue('--selection-left')).toBe(
      '200px',
    );

    fireEvent.click(
      within(scheduleNav).getByRole('link', { name: 'Datos del taller' }),
    );
    await screen.findByRole('heading', { name: /Datos del taller/ });
    const returned = screen.getByRole('navigation', label);
    expect(returned).toHaveAttribute('data-direction', 'backward');
    expect(returned.style.getPropertyValue('--selection-from-left')).toBe(
      '200px',
    );
    expect(returned.style.getPropertyValue('--selection-left')).toBe('4px');
  } finally {
    vi.restoreAllMocks();
  }
});
