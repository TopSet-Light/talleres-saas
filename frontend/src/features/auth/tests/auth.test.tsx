import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  anonymous,
  calls,
  json,
  mockApi,
  owner,
  renderAt,
  TOKEN,
} from '../../../test-utils';
import { readWorkshopDetails } from '../components/WorkshopContactFields';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

const registration = {
  workshopName: 'Taller ficticio Norte',
  ownerName: 'Dueña Norte',
  email: 'duena@example.invalid',
  expiresAt: '2026-11-11T12:00:00.000Z',
};

it('abre Menú como pantalla y reserva el acceso a Configuración para el dueño', async () => {
  mockApi({
    'GET /api/auth/me': () =>
      json(200, {
        ...owner,
        role: 'RECEPTION',
        permissions: ['customers.read'],
      }),
  });
  const router = renderAt('/');
  fireEvent.click(await screen.findByRole('link', { name: 'Menú' }));
  expect(
    await screen.findByRole('heading', { name: 'Menú' }),
  ).toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/mas');
  expect(screen.getByRole('link', { name: 'Menú' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  const navigation = screen.getByRole('navigation', { name: 'Principal' });
  expect(
    navigation.querySelectorAll('.mobile-nav-icon[aria-hidden="true"] svg'),
  ).toHaveLength(4);
  const main = screen.getByRole('main');
  const rows = main.querySelectorAll('.more-module');
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    const icon = row.querySelector('.more-module-icon[aria-hidden="true"]');
    expect(icon).toBeInTheDocument();
    expect(icon?.firstChild).not.toBeNull();
  }
  const settings = within(
    screen.getByRole('list', { name: 'Taller' }),
  ).getByText('Configuración');
  expect(settings.closest('[aria-disabled]')).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  expect(settings.closest('li')).toHaveTextContent('Sin permiso');
  expect(
    screen.queryByRole('link', { name: /Configuración/ }),
  ).not.toBeInTheDocument();
  expect(
    within(screen.getByRole('list', { name: 'Operación' })).getByRole('link', {
      name: /Clientes/,
    }),
  ).toHaveAttribute('href', '/clientes');
});

it('en el celular se llega a todo lo que ofrece la barra lateral del escritorio', async () => {
  mockApi({
    'GET /api/auth/me': () =>
      json(200, {
        ...owner,
        permissions: [
          ...owner.permissions,
          'appointments.manage',
          'workOrders.read',
          'customers.read',
          'estimates.manage',
          'pricing.manage',
          'products.read',
        ],
      }),
  });
  renderAt('/mas');
  await screen.findByRole('heading', { name: 'Menú' });
  const desktop = new Set(
    within(screen.getByRole('complementary'))
      .getAllByRole('link')
      .map((link) => link.getAttribute('href')),
  );
  const mobile = new Set(
    [
      ...within(
        screen.getByRole('navigation', { name: 'Principal' }),
      ).getAllByRole('link'),
      ...within(screen.getByRole('main')).getAllByRole('link'),
      ...within(screen.getByRole('banner', { name: 'Taller' })).getAllByRole(
        'link',
      ),
    ].map((link) => link.getAttribute('href')),
  );
  expect([...desktop].sort()).toEqual([
    '/',
    '/agenda',
    '/cerrar-sesion',
    '/clientes',
    '/configuracion',
    '/liquidaciones',
    '/ordenes',
    '/perfil',
    '/presupuestos',
    '/productos',
    '/vehiculos',
  ]);
  for (const path of desktop) expect(mobile).toContain(path);
  // El recorrido guiado también está en la barra superior del celular.
  expect(
    within(screen.getByRole('banner', { name: 'Taller' })).getByRole('button', {
      name: 'Ver recorrido guiado',
    }),
  ).toBeInTheDocument();
  expect(screen.getByRole('main')).toHaveTextContent(
    'Taller ficticio Norte · Sucursal única',
  );
  expect(
    screen.getByRole('link', { name: /Dueña Norte.*Mi perfil y sesión/ }),
  ).toHaveAttribute('href', '/perfil');
});

it('Mi perfil y Cerrar sesión vuelven al menú con el mismo botón de volver', async () => {
  mockApi({ 'GET /api/auth/me': () => json(200, owner) });
  const router = renderAt('/perfil');
  const title = await screen.findByRole('heading', { name: 'Mi perfil' });
  const main = title.closest('main') as HTMLElement;
  const back = within(main).getByRole('link', { name: 'Volver al menú' });
  expect(back).toHaveClass('back-button');
  expect(back).toHaveAttribute('href', '/mas');
  expect(main).not.toHaveTextContent('‹');
  expect(
    within(main).getByRole('region', { name: 'Mi cuenta' }),
  ).toHaveTextContent('duena@example.invalid');
  fireEvent.click(within(main).getByRole('link', { name: 'Cerrar sesión' }));
  const confirm = await screen.findByRole('heading', { name: 'Cerrar sesión' });
  expect(router.state.location.pathname).toBe('/cerrar-sesion');
  const page = confirm.closest('main') as HTMLElement;
  expect(
    within(page).getByRole('link', { name: 'Volver al menú' }),
  ).toHaveClass('back-button');
  expect(page).not.toHaveTextContent('‹');
  expect(
    within(page).getByRole('button', { name: 'Cerrar sesión' }),
  ).toBeInTheDocument();
  expect(within(page).getByRole('link', { name: 'Cancelar' })).toHaveAttribute(
    'href',
    '/',
  );
});

it('sin sesión redirige al login', async () => {
  mockApi({ 'GET /api/auth/me': anonymous });
  const router = renderAt('/');
  expect(
    await screen.findByRole('heading', { name: 'Ingresá a tu taller' }),
  ).toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/login');
});

it('inicia sesión y muestra el taller y el menú del dueño', async () => {
  const fetchMock = mockApi({
    'GET /api/auth/me': anonymous,
    'POST /api/auth/login': () => json(200, owner),
  });
  renderAt('/login');
  await screen.findByRole('heading', { name: 'Ingresá a tu taller' });
  fill('Email', 'duena@example.invalid');
  fill('Contraseña', 'contraseña de prueba');
  fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
  expect(
    await screen.findByRole('heading', { name: 'Hoy en el taller.' }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(`${owner.workshop.name} / Inicio`),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('link', { name: 'Empleados' }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Configuración' }));
  expect(
    await screen.findByRole('link', { name: 'Equipo y accesos' }),
  ).toHaveAttribute('href', '/empleados');
  expect(calls(fetchMock, 'POST /api/auth/login')).toEqual([
    { email: 'duena@example.invalid', password: 'contraseña de prueba' },
  ]);
});

it('muestra el error genérico del login', async () => {
  mockApi({
    'GET /api/auth/me': anonymous,
    'POST /api/auth/login': () =>
      json(401, {
        code: 'INVALID_CREDENTIALS',
        message: 'Email o contraseña incorrectos.',
      }),
  });
  renderAt('/login');
  await screen.findByRole('heading', { name: 'Ingresá a tu taller' });
  fill('Email', 'duena@example.invalid');
  fill('Contraseña', 'x');
  fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
  expect(
    await screen.findByText('Email o contraseña incorrectos.'),
  ).toBeInTheDocument();
});

it('lee los datos del taller como texto y deja vacíos los archivos y campos ausentes', () => {
  const form = new FormData();
  form.set('workshopName', new File(['Taller ficticio'], 'taller.txt'));
  form.set('contactPhone', '+54 11 2345-6789');
  form.set('locality', 'Córdoba');

  expect(readWorkshopDetails(form)).toEqual({
    workshopName: '',
    contactPhone: '+54 11 2345-6789',
    locality: 'Córdoba',
    address: '',
  });
});

it('registro: pide solo los datos del taller, muestra errores de la API y luego pide revisar el email', async () => {
  let attempt = 0;
  const fetchMock = mockApi({
    'GET /api/auth/me': anonymous,
    'POST /api/auth/register': () =>
      ++attempt === 1
        ? json(400, {
            code: 'VALIDATION_ERROR',
            message: 'Revisá los datos ingresados.',
            fields: { email: 'Ingresá un email válido.' },
          })
        : json(202, { message: 'ok' }),
  });
  renderAt('/registro');
  await screen.findByRole('heading', { name: 'Registrá tu taller' });
  expect(screen.queryByLabelText(/Contraseña/)).not.toBeInTheDocument();
  fill('Nombre comercial', 'Taller ficticio');
  fill('Nombre del responsable', 'Persona');
  fill('Teléfono de contacto', '+54 11 5555-0123');
  fill('Localidad o ciudad del taller', 'Buenos Aires');
  fill('Dirección', 'Calle de prueba 123');
  fill('Email', 'persona');
  fireEvent.click(screen.getByRole('button', { name: 'Crear taller' }));
  expect(
    await screen.findByText('Ingresá un email válido.'),
  ).toBeInTheDocument();
  expect(screen.getByLabelText('Email')).toHaveAttribute(
    'aria-invalid',
    'true',
  );

  fill('Email', 'persona@example.invalid');
  fireEvent.click(screen.getByRole('button', { name: 'Crear taller' }));
  expect(
    await screen.findByRole('heading', { name: 'Revisá tu correo' }),
  ).toBeInTheDocument();
  expect(calls(fetchMock, 'POST /api/auth/register')[1]).toEqual({
    workshopName: 'Taller ficticio',
    ownerName: 'Persona',
    email: 'persona@example.invalid',
    contactPhone: '+54 11 5555-0123',
    locality: 'Buenos Aires',
    address: 'Calle de prueba 123',
  });
  fireEvent.click(screen.getByRole('button', { name: 'Reenviar email' }));
  expect(calls(fetchMock, 'POST /api/auth/register')[2]).toEqual(
    calls(fetchMock, 'POST /api/auth/register')[1],
  );
  expect(
    await screen.findByRole('button', { name: 'Reenviar email' }),
  ).toBeEnabled();
});

it('el enlace del email muestra el registro, permite elegir la contraseña y entra al taller', async () => {
  const fetchMock = mockApi({
    'GET /api/auth/me': anonymous,
    'POST /api/auth/registration/preview': () => json(200, registration),
    'POST /api/auth/registration/complete': () =>
      json(201, { ...owner, passwordConfigured: true }),
  });
  renderAt(`/verificar-email#token=${TOKEN}`);
  expect(await screen.findByText('Taller ficticio Norte')).toBeInTheDocument();
  expect(screen.getByText('duena@example.invalid')).toBeInTheDocument();
  fill('Elegí tu contraseña', 'contraseña de prueba');
  fill('Repetí la contraseña', 'otra contraseña');
  fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }));
  expect(
    await screen.findByText('Las contraseñas no coinciden.'),
  ).toBeInTheDocument();
  expect(calls(fetchMock, 'POST /api/auth/registration/complete')).toHaveLength(
    0,
  );

  fill('Repetí la contraseña', 'contraseña de prueba');
  fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }));
  // La API inicia la sesión: se entra al inicio sin volver a escribir la contraseña.
  expect(
    await screen.findByRole('heading', { name: 'Hoy en el taller.' }),
  ).toBeInTheDocument();
  expect(calls(fetchMock, 'POST /api/auth/login')).toHaveLength(0);
  expect(calls(fetchMock, 'POST /api/auth/registration/complete')).toEqual([
    { token: TOKEN, password: 'contraseña de prueba' },
  ]);
});

it('si el email ya tiene cuenta, ofrece iniciar sesión', async () => {
  mockApi({
    'GET /api/auth/me': anonymous,
    'POST /api/auth/registration/preview': () => json(200, registration),
    'POST /api/auth/registration/complete': () =>
      json(409, {
        code: 'ALREADY_REGISTERED',
        message: 'Ese email ya tiene una cuenta. Iniciá sesión.',
      }),
  });
  renderAt(`/verificar-email#token=${TOKEN}`);
  await screen.findByText('Taller ficticio Norte');
  fill('Elegí tu contraseña', 'contraseña de prueba');
  fill('Repetí la contraseña', 'contraseña de prueba');
  fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }));
  expect(
    await screen.findByText('Ese email ya tiene una cuenta. Iniciá sesión.'),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: 'Ir a iniciar sesión' }),
  ).toBeInTheDocument();
});

it('un enlace sin token o vencido muestra el error sin formulario', async () => {
  const fetchMock = mockApi({
    'GET /api/auth/me': anonymous,
    'POST /api/auth/registration/preview': () =>
      json(400, {
        code: 'INVALID_TOKEN',
        message: 'El enlace no es válido, ya se usó o venció.',
      }),
  });
  renderAt('/verificar-email');
  expect(await screen.findByText(/El enlace no es válido/)).toBeInTheDocument();
  expect(calls(fetchMock, 'POST /api/auth/registration/preview')).toHaveLength(
    0,
  );
  cleanup();
  renderAt(`/verificar-email#token=${TOKEN}`);
  expect(
    await screen.findByText('El enlace no es válido, ya se usó o venció.'),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Crear cuenta' }),
  ).not.toBeInTheDocument();
});

it('acepta una invitación mostrando taller, rol y email de la invitación', async () => {
  const fetchMock = mockApi({
    'GET /api/auth/me': anonymous,
    'POST /api/invitations/preview': () =>
      json(200, {
        workshopName: 'Taller ficticio Norte',
        email: 'mecanico@example.invalid',
        role: 'MECHANIC',
        expiresAt: '2026-11-12T12:00:00.000Z',
      }),
    'POST /api/invitations/accept': () =>
      json(201, {
        ...owner,
        user: {
          id: 'u2',
          name: 'Mecánico Norte',
          email: 'mecanico@example.invalid',
        },
        role: 'MECHANIC',
        permissions: [],
      }),
  });
  renderAt(`/invitacion#token=${TOKEN}`);
  expect(await screen.findByText('Taller ficticio Norte')).toBeInTheDocument();
  expect(screen.getByText('Mecánico')).toBeInTheDocument();
  const google = screen.getByRole('button', { name: 'Continuar con Google' });
  const googleForm = google.closest('form')!;
  expect(googleForm).toHaveAttribute('method', 'post');
  expect(googleForm).toHaveAttribute(
    'action',
    '/api/auth/google/invitation/start',
  );
  expect(new FormData(googleForm).get('token')).toBe(TOKEN);

  fill('Tu nombre', 'Mecánico Norte');
  fill('Contraseña', 'contraseña de prueba');
  fill('Repetí la contraseña', 'contraseña de prueba');
  fireEvent.click(screen.getByRole('button', { name: 'Aceptar invitación' }));
  // Aceptar inicia la sesión y lleva al inicio del taller.
  expect(
    await screen.findByRole('heading', { name: 'Hoy en el taller.' }),
  ).toBeInTheDocument();
  expect(calls(fetchMock, 'POST /api/invitations/accept')).toEqual([
    { token: TOKEN, name: 'Mecánico Norte', password: 'contraseña de prueba' },
  ]);
});

it('permite reintentar Google desde la invitación cuando el email no coincide', async () => {
  mockApi({
    'GET /api/auth/me': anonymous,
    'POST /api/invitations/preview': () =>
      json(200, {
        workshopName: 'Taller ficticio Norte',
        email: 'mecanico@example.invalid',
        role: 'MECHANIC',
        expiresAt: '2026-11-12T12:00:00.000Z',
      }),
  });
  renderAt(`/invitacion?google=invitation-email#token=${TOKEN}`);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Elegí la cuenta de Google que coincide con el email de la invitación.',
  );
  expect(
    screen.getByRole('button', { name: 'Continuar con Google' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Aceptar invitación' }),
  ).toBeInTheDocument();
});

it('una invitación vencida o usada muestra el motivo', async () => {
  mockApi({
    'GET /api/auth/me': anonymous,
    'POST /api/invitations/preview': () =>
      json(400, {
        code: 'INVALID_TOKEN',
        message: 'La invitación no es válida, ya se usó o venció.',
      }),
  });
  renderAt(`/invitacion#token=${'b'.repeat(43)}`);
  expect(
    await screen.findByRole('heading', { name: 'Invitación no disponible' }),
  ).toBeInTheDocument();
  expect(
    screen.getByText('La invitación no es válida, ya se usó o venció.'),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Aceptar invitación' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Continuar con Google' }),
  ).not.toBeInTheDocument();
});

it.each([
  ['INVITATION_EXPIRED', 'Invitación vencida'],
  ['INVITATION_USED', 'Invitación ya utilizada'],
])(
  'muestra la pantalla de invitación que corresponde a %s',
  async (code, title) => {
    mockApi({
      'GET /api/auth/me': anonymous,
      'POST /api/invitations/preview': () =>
        json(400, { code, message: 'Aviso de la invitación.' }),
    });
    renderAt(`/invitacion#token=${TOKEN}`);
    expect(
      await screen.findByRole('heading', { name: title }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Aceptar invitación' }),
    ).not.toBeInTheDocument();
  },
);

it('cierra sesión y vuelve al login', async () => {
  const fetchMock = mockApi({
    'GET /api/auth/me': () => json(200, owner),
    'POST /api/auth/logout': () => json(204),
  });
  renderAt('/');
  const sidebar = await screen.findByRole('complementary');
  fireEvent.click(within(sidebar).getByRole('link', { name: 'Cerrar sesión' }));
  expect(
    await screen.findByRole('heading', { name: 'Cerrar sesión' }),
  ).toBeInTheDocument();
  expect(calls(fetchMock, 'POST /api/auth/logout')).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
  expect(
    await screen.findByRole('heading', { name: 'Ingresá a tu taller' }),
  ).toBeInTheDocument();
  expect(calls(fetchMock, 'POST /api/auth/logout')).toHaveLength(1);
});

it('si el cierre de sesión falla, lo informa, mantiene la sesión y permite reintentar', async () => {
  let fail = true;
  const fetchMock = mockApi({
    'GET /api/auth/me': () => json(200, owner),
    'POST /api/auth/logout': () => {
      if (fail) throw new TypeError('Failed to fetch');
      return json(204);
    },
  });
  renderAt('/');
  const sidebar = await screen.findByRole('complementary');
  fireEvent.click(within(sidebar).getByRole('link', { name: 'Cerrar sesión' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));
  expect(await screen.findByText(/No se cerró la sesión/)).toBeInTheDocument();
  expect(
    screen.getByRole('heading', { name: 'Cerrar sesión' }),
  ).toBeInTheDocument();
  fail = false;
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
  expect(
    await screen.findByRole('heading', { name: 'Ingresá a tu taller' }),
  ).toBeInTheDocument();
  expect(calls(fetchMock, 'POST /api/auth/logout')).toHaveLength(2);
});

it.each([
  ['/login', '/api/auth/google/start'],
  ['/registro', '/api/auth/google/register/start'],
])('permite navegar a Google desde %s', async (url, href) => {
  mockApi({ 'GET /api/auth/me': anonymous });
  renderAt(url);
  expect(
    await screen.findByRole('link', { name: 'Continuar con Google' }),
  ).toHaveAttribute('href', href);
});

it('el ingreso ofrece Google primero, recuperar la contraseña junto al campo y registrar el taller', async () => {
  mockApi({ 'GET /api/auth/me': anonymous });
  renderAt('/login');
  const google = await screen.findByRole('link', {
    name: 'Continuar con Google',
  });
  const email = screen.getByLabelText('Email');
  const logo = screen.getByRole('img', { name: 'TS Garage' });
  expect(logo.closest('a')).toHaveAttribute('href', '/login');
  // La marca acompaña al titular; la tarjeta no repite la etiqueta «Acceso seguro».
  expect(screen.getByText('a fondo.')).toBeInTheDocument();
  expect(screen.queryByText('Acceso seguro')).not.toBeInTheDocument();
  // Google aparece antes que el formulario de email.
  expect(
    google.compareDocumentPosition(email) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    screen.getByRole('link', { name: '¿Olvidaste tu contraseña?' }),
  ).toHaveAttribute('href', '/recuperar-contrasena');
  expect(
    screen.getByRole('link', { name: 'Registrá tu taller' }),
  ).toHaveAttribute('href', '/registro');
  // El fondo no tiene carrusel ni controles que se muevan solos.
  expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
});

it('informa que faltan credenciales sin quitar la opción de Google', async () => {
  mockApi({ 'GET /api/auth/me': anonymous });
  renderAt('/login?google=unavailable');
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'todavía no está configurado',
  );
  expect(
    screen.getByRole('link', { name: 'Continuar con Google' }),
  ).toBeInTheDocument();
});

it('en Google completa los datos del taller, conserva el formulario si falla y entra al crearlo', async () => {
  let attempt = 0;
  const fetchMock = mockApi({
    'GET /api/auth/me': anonymous,
    'GET /api/auth/google/registration': () => json(204),
    'POST /api/auth/google/registration': () =>
      ++attempt === 1
        ? json(400, {
            code: 'VALIDATION_ERROR',
            message: 'Revisá los datos.',
            fields: { locality: 'Ingresá una localidad.' },
          })
        : json(201, { ...owner, googleLinked: true }),
  });
  const router = renderAt('/registro/google');
  await screen.findByRole('heading', {
    name: 'Completá los datos de tu taller',
  });
  await screen.findByLabelText('Nombre comercial');
  fill('Nombre comercial', 'Taller ficticio');
  fill('Teléfono de contacto', '+54 11 5555-0123');
  fill('Dirección', 'Dirección ficticia 123');
  fireEvent.click(screen.getByRole('button', { name: 'Crear taller' }));
  expect(await screen.findByText('Ingresá una localidad.')).toBeInTheDocument();
  expect(screen.getByLabelText('Nombre comercial')).toHaveValue(
    'Taller ficticio',
  );
  fill('Localidad o ciudad del taller', 'Córdoba');
  fireEvent.click(screen.getByRole('button', { name: 'Crear taller' }));
  expect(
    await screen.findByRole('heading', { name: 'Hoy en el taller.' }),
  ).toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/');
  expect(calls(fetchMock, 'POST /api/auth/google/registration')[1]).toEqual({
    workshopName: 'Taller ficticio',
    contactPhone: '+54 11 5555-0123',
    address: 'Dirección ficticia 123',
    locality: 'Córdoba',
  });
});

it('si la sesión de registro con Google ya no es válida, permite volver al registro', async () => {
  mockApi({
    'GET /api/auth/me': anonymous,
    'GET /api/auth/google/registration': () =>
      json(400, {
        code: 'INVALID_GOOGLE_REGISTRATION',
        message: 'Volvé a iniciar el registro.',
      }),
  });
  renderAt('/registro/google');
  expect(
    await screen.findByRole('link', { name: 'Volver al registro' }),
  ).toHaveAttribute('href', '/registro');
  expect(
    screen.queryByRole('button', { name: 'Crear taller' }),
  ).not.toBeInTheDocument();
});

it('un 401 tardío del /auth/me inicial no pisa un login exitoso', async () => {
  const pendingMe: Array<(response: Response) => void> = [];
  mockApi({
    'GET /api/auth/me': () =>
      new Promise<Response>((resolve) => {
        pendingMe.push(resolve);
      }),
    'POST /api/auth/login': () => json(200, owner),
  });
  renderAt('/login');
  await screen.findByRole('heading', { name: 'Ingresá a tu taller' });
  fill('Email', 'duena@example.invalid');
  fill('Contraseña', 'contraseña de prueba');
  fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
  expect(
    await screen.findByRole('heading', { name: 'Hoy en el taller.' }),
  ).toBeInTheDocument();
  // Recién ahora responden las consultas iniciales (StrictMode hace dos).
  for (const resolve of pendingMe) resolve(anonymous());
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(
    screen.getByRole('heading', { name: 'Hoy en el taller.' }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('heading', { name: 'Ingresá a tu taller' }),
  ).not.toBeInTheDocument();
});

it('TS-68 · mantiene la barra contraída al navegar y deja la salida en Menú', async () => {
  mockApi({ 'GET /api/auth/me': () => json(200, owner) });
  const router = renderAt('/');
  const sidebar = within(await screen.findByRole('complementary'));
  const header = screen.getByRole('banner', { name: 'Taller' });
  expect(header).not.toHaveTextContent('Cerrar sesión');
  expect(header).not.toHaveTextContent('Dueño');
  fireEvent.click(
    sidebar.getByRole('button', { name: 'Contraer barra lateral' }),
  );
  expect(sidebar.getByRole('link', { name: 'Configuración' })).toHaveAttribute(
    'href',
    '/configuracion',
  );
  fireEvent.click(screen.getByRole('link', { name: 'Menú' }));
  await screen.findByRole('heading', { name: 'Menú' });
  const menu = screen.getByRole('main');
  const expand = sidebar.getByRole('button', {
    name: 'Expandir barra lateral',
  });
  expect(expand).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(expand);
  expect(expand).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(within(menu).getByRole('link', { name: /Cerrar sesión/ }));
  await screen.findByRole('heading', { name: 'Cerrar sesión' });
  expect(router.state.location.pathname).toBe('/cerrar-sesion');
});

it('moves the sidebar selection indicator when navigating and hides it outside the menu', async () => {
  const height = vi
    .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
    .mockReturnValue(44);
  const top = vi
    .spyOn(HTMLElement.prototype, 'offsetTop', 'get')
    .mockImplementation(function (this: HTMLElement) {
      return this.getAttribute('aria-label') === 'Configuración' ? 200 : 24;
    });
  try {
    mockApi({
      'GET /api/auth/me': () =>
        json(200, {
          ...owner,
          permissions: [
            ...owner.permissions,
            'customers.read',
            'workOrders.read',
            'workOrders.open',
          ],
        }),
    });
    const router = renderAt('/');
    const nav = await screen.findByRole('navigation', { name: 'Operación' });
    expect(nav).toHaveAttribute('data-indicator-ready', 'true');
    expect(nav.style.getPropertyValue('--sidebar-indicator-y')).toBe('24px');
    fireEvent.click(within(nav).getByRole('link', { name: 'Configuración' }));
    await waitFor(() => {
      expect(nav.style.getPropertyValue('--sidebar-indicator-y')).toBe('200px');
      expect(nav.style.getPropertyValue('--sidebar-indicator-height')).toBe(
        '44px',
      );
    });
    await act(async () => router.navigate('/vehiculos/car/ingreso'));
    expect(
      within(nav).getByRole('link', { name: 'Órdenes de trabajo' }),
    ).toHaveClass('active');
    expect(
      within(nav).getByRole('link', { name: 'Vehículos' }),
    ).not.toHaveClass('active');
    fireEvent.click(screen.getByRole('link', { name: 'Menú' }));
    await waitFor(() =>
      expect(nav).toHaveAttribute('data-indicator-ready', 'false'),
    );
  } finally {
    height.mockRestore();
    top.mockRestore();
  }
});

it('animates navigation except in Products and respects reduced motion', async () => {
  let allowMotion = true;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: allowMotion && query === '(prefers-reduced-motion: no-preference)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const animate = vi.fn(() => ({ cancel: vi.fn() }));
  const original = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'animate',
  );
  Object.defineProperty(HTMLElement.prototype, 'animate', {
    configurable: true,
    value: animate,
  });
  try {
    mockApi({ 'GET /api/auth/me': () => json(200, owner) });
    const router = renderAt('/mas');
    await screen.findByRole('heading', { name: 'Menú' });
    animate.mockClear();

    await act(async () => router.navigate('/configuracion'));
    expect(animate).toHaveBeenCalledTimes(1);
    animate.mockClear();

    await act(async () => router.navigate('/productos'));
    expect(animate).not.toHaveBeenCalled();
    await act(async () => router.navigate('/productos/nuevo'));
    expect(animate).not.toHaveBeenCalled();

    allowMotion = false;
    await act(async () => router.navigate('/mas'));
    expect(animate).not.toHaveBeenCalled();
  } finally {
    if (original)
      Object.defineProperty(HTMLElement.prototype, 'animate', original);
    else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  }
});
