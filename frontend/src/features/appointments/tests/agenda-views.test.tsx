import { afterEach, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { mockApi, owner, json, renderAt, calls } from '../../../test-utils';

// jsdom no trae PointerEvent: sin esto los eventos llegan sin coordenadas.
if (!('PointerEvent' in window))
  Object.defineProperty(window, 'PointerEvent', { value: MouseEvent });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** jsdom no trae matchMedia: sin esto se ve la versión de celular. */
function desktop() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
  }));
}

const session = {
  ...owner,
  permissions: [...owner.permissions, 'appointments.manage'],
};
const schedule = {
  capacity: 1,
  windows: [1, 2, 3, 4, 5].map((weekday) => ({
    weekday,
    start: '08:00',
    end: '18:00',
  })),
};
const base = {
  'GET /api/auth/me': () => json(200, session),
  'GET /api/appointments/schedule': () => json(200, schedule),
};
const week = 'GET /api/appointments?from=2099-01-05&to=2099-01-11';
const customer = { id: 'cliente', active: true, name: 'Ana Ruiz', phone: '1' };
const vehicle = {
  id: 'auto',
  active: true,
  brand: 'Ford',
  model: 'Ka',
  plate: 'AB123CD',
};
const ana = {
  id: 'ana',
  date: '2099-01-07',
  start: '09:00',
  end: '10:00',
  status: 'SCHEDULED',
  reason: 'Service de 10.000 km',
  customer,
  vehicle,
};
const luis = {
  ...ana,
  id: 'luis',
  start: '09:30',
  end: '11:00',
  customer: { ...customer, id: 'luis', name: 'Luis Paz' },
};
const done = {
  ...ana,
  id: 'hecho',
  date: '2099-01-05',
  status: 'RECEIVED',
  customer: { ...customer, id: 'c3', name: 'Marta Gil' },
};

function events() {
  return Array.from(document.querySelectorAll<HTMLElement>('.agenda-event'));
}
function event(name: string) {
  const found = events().find((e) => e.textContent?.includes(name));
  if (!found) throw new Error('No está el turno de ' + name);
  return found;
}
/** Cada columna mide 100 px de ancho, una al lado de la otra. */
function measureColumns() {
  document.querySelectorAll('.agenda-column').forEach((column, i) => {
    column.getBoundingClientRect = () =>
      ({ left: i * 100, right: (i + 1) * 100, top: 0, bottom: 800 }) as DOMRect;
  });
}

it('en el celular muestra la tira de días, la lista del día y todas las acciones de la PC', async () => {
  mockApi({ ...base, [week]: () => json(200, [ana, luis, done]) });
  const router = renderAt('/agenda?fecha=2099-01-07');
  expect(await screen.findByText('Ana Ruiz')).toBeVisible();
  expect(screen.getByText('Luis Paz')).toBeVisible();
  expect(screen.queryByText('Marta Gil')).toBeNull();
  expect(screen.getByRole('heading', { name: 'Miércoles 7' })).toBeVisible();
  expect(screen.getByText('2 turnos')).toBeVisible();
  // La tira avisa cuántos turnos tiene cada día y apaga el domingo cerrado.
  expect(
    screen.getByRole('button', { name: 'Lunes 5, 1 turno' }),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: 'Domingo 11' })).toHaveAttribute(
    'data-closed',
  );
  expect(
    screen.getByRole('link', { name: 'Horarios y cupos' }),
  ).toHaveAttribute('href', '/configuracion/horarios');
  expect(screen.getByRole('link', { name: /Ana Ruiz/ })).toHaveAttribute(
    'href',
    '/agenda/ana',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Lunes 5, 1 turno' }));
  expect(await screen.findByText('Marta Gil')).toBeVisible();
  expect(screen.getByText('Ingresado')).toBeVisible();
  // «Nuevo turno» abre el popup sobre la Agenda con el día elegido.
  fireEvent.click(screen.getByRole('link', { name: 'Nuevo turno' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByLabelText('Fecha')).toHaveValue('2099-01-05');
  fireEvent.click(dialog.getByRole('button', { name: 'Cancelar' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(router.state.location.search).toBe('?fecha=2099-01-05');
});

it('oculta Horarios y cupos a quien no administra la configuración', async () => {
  mockApi({
    ...base,
    'GET /api/auth/me': () =>
      json(200, {
        ...owner,
        role: 'RECEPTION',
        permissions: ['appointments.manage'],
      }),
    [week]: () => json(200, []),
  });
  renderAt('/agenda?fecha=2099-01-07');
  expect(await screen.findByText('Sin turnos este día.')).toBeVisible();
  expect(screen.queryByRole('link', { name: /Horarios y cupos/ })).toBeNull();
});

it('en la PC muestra la semana con estados, leyenda y turnos superpuestos lado a lado', async () => {
  desktop();
  mockApi({
    ...base,
    [week]: () => json(200, [ana, luis, done]),
    'GET /api/appointments?from=2099-01-12&to=2099-01-18': () => json(200, []),
  });
  renderAt('/agenda?fecha=2099-01-07');
  await screen.findByText('Ana Ruiz');
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'Agenda de turnos.',
  );
  expect(
    screen.getByText(/5 – 11 ene 2099 · 3 turnos · 2 por atender/),
  ).toBeVisible();
  expect(screen.getByText('enero de 2099')).toBeVisible();
  const actions = within(
    screen.getByRole('group', { name: 'Acciones de agenda' }),
  );
  const hours = actions.getByRole('link', { name: 'Horarios y cupos' });
  expect(hours).toHaveAttribute('href', '/configuracion/horarios');
  expect(actions.getAllByRole('link')).toEqual([
    actions.getByRole('link', { name: 'Nuevo turno' }),
    hours,
  ]);
  const legend = within(
    screen.getByRole('list', { name: 'Estados del turno' }),
  );
  for (const label of ['Agendado', 'Ingresado', 'No asistió', 'Cancelado'])
    expect(legend.getByText(label)).toBeVisible();
  // Ana (9 a 10) y Luis (9:30 a 11) se pisan: van en dos carriles.
  expect(event('Ana Ruiz').style.width).toBe('calc(50% - 8px)');
  expect(event('Luis Paz').style.left).toBe('calc(50% + 4px)');
  expect(event('Luis Paz').style.height).toBe(68 * 1.5 - 4 + 'px');
  expect(event('Marta Gil').style.width).toBe('calc(100% - 8px)');
  // Solo los agendados se mueven; el ingresado queda fijo.
  expect(event('Ana Ruiz')).toHaveAttribute('data-movable');
  expect(event('Marta Gil')).not.toHaveAttribute('data-movable');
  fireEvent.click(screen.getByRole('button', { name: 'Semana siguiente' }));
  expect(await screen.findByText('Sin turnos esta semana.')).toBeVisible();
});

it('arrastra un turno a otro día y hora y lo reprograma', async () => {
  desktop();
  let moved = false;
  const http = mockApi({
    ...base,
    [week]: () =>
      json(200, [
        moved
          ? { ...ana, date: '2099-01-08', start: '10:00', end: '11:00' }
          : ana,
      ]),
    'PATCH /api/appointments/ana/reschedule': () => {
      moved = true;
      return json(200, ana);
    },
  });
  const router = renderAt('/agenda?fecha=2099-01-07');
  await screen.findByText('Ana Ruiz');
  measureColumns();
  const card = event('Ana Ruiz');
  fireEvent.pointerDown(card, { button: 0, clientX: 250, clientY: 100 });
  // Una hora abajo (68 px) y una columna a la derecha: jueves de 10 a 11.
  fireEvent.pointerMove(card, { clientX: 350, clientY: 168 });
  expect(screen.getByText('Mover a Jue 8 · 10:00 a 11:00')).toBeVisible();
  expect(document.querySelector('.agenda-ghost')).not.toBeNull();
  // La tarjeta ya se dibuja en la columna del jueves: se suelta sobre ella.
  fireEvent.pointerUp(window, { clientX: 350, clientY: 168 });
  fireEvent.click(event('Ana Ruiz'));
  await screen.findByText('Turno reprogramado.');
  expect(calls(http, 'PATCH /api/appointments/ana/reschedule')).toEqual([
    { date: '2099-01-08', start: '10:00', duration: 60 },
  ]);
  // Soltar no abre el detalle.
  expect(router.state.location.pathname).toBe('/agenda');
  await waitFor(() => expect(calls(http, week)).toHaveLength(2));
});

it('estira un turno desde el borde de abajo para cambiar la duración', async () => {
  desktop();
  const http = mockApi({
    ...base,
    [week]: () => json(200, [ana]),
    'PATCH /api/appointments/ana/reschedule': () => json(200, ana),
  });
  renderAt('/agenda?fecha=2099-01-07');
  await screen.findByText('Ana Ruiz');
  const card = event('Ana Ruiz');
  const handle = card.querySelector('.agenda-resize')!;
  fireEvent.pointerDown(handle, { button: 0, clientX: 250, clientY: 100 });
  fireEvent.pointerMove(card, { clientX: 250, clientY: 134 });
  expect(screen.getByText('Estirando: 09:00 a 10:30 · 1,5 h')).toBeVisible();
  fireEvent.pointerUp(card, { clientX: 250, clientY: 134 });
  await screen.findByText('Turno reprogramado.');
  expect(calls(http, 'PATCH /api/appointments/ana/reschedule')).toEqual([
    { date: '2099-01-07', start: '09:00', duration: 90 },
  ]);
});

it('si no se puede mover, avisa y deja el turno donde estaba', async () => {
  desktop();
  mockApi({
    ...base,
    [week]: () => json(200, [ana]),
    'PATCH /api/appointments/ana/reschedule': () =>
      json(409, {
        code: 'SLOT_UNAVAILABLE',
        message: 'Ese horario ya no está disponible.',
      }),
  });
  renderAt('/agenda?fecha=2099-01-07');
  await screen.findByText('Ana Ruiz');
  measureColumns();
  const card = event('Ana Ruiz');
  const top = card.style.top;
  fireEvent.pointerDown(card, { button: 0, clientX: 250, clientY: 100 });
  fireEvent.pointerMove(card, { clientX: 250, clientY: 236 });
  fireEvent.pointerUp(card, { clientX: 250, clientY: 236 });
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('No se pudo mover el turno');
  expect(alert).toHaveTextContent(
    'Ese horario ya no está disponible. Ana Ruiz volvió a las 09:00 del miércoles.',
  );
  expect(event('Ana Ruiz').style.top).toBe(top);
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
  expect(screen.queryByText('No se pudo mover el turno')).toBeNull();
});

const detail = { ...ana, history: [], workOrderId: null };

it('en el celular reprograma eligiendo el día en la tira y un horario libre', async () => {
  const http = mockApi({
    ...base,
    'GET /api/appointments/ana': () => json(200, detail),
    'GET /api/appointments/availability?date=2099-01-07&duration=60&excludeId=ana':
      () => json(200, [{ start: '09:00', end: '12:00' }]),
    'GET /api/appointments/availability?date=2099-01-08&duration=60&excludeId=ana':
      () => json(200, [{ start: '14:00', end: '16:00' }]),
    'PATCH /api/appointments/ana/reschedule': () => json(200, detail),
  });
  renderAt('/agenda/ana');
  fireEvent.click(await screen.findByRole('button', { name: 'Reprogramar' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByText('Semana del 5 al 11 ene')).toBeVisible();
  expect(dialog.getByRole('button', { name: 'Miércoles 7' })).toHaveAttribute(
    'data-current',
  );
  await waitFor(() =>
    expect(dialog.getByRole('button', { name: 'Sábado 10' })).toBeDisabled(),
  );
  fireEvent.click(dialog.getByRole('button', { name: 'Jueves 8' }));
  expect(dialog.getByText('Horarios libres del jueves 8')).toBeInTheDocument();
  fireEvent.click(await dialog.findByRole('button', { name: '14:00' }));
  expect(dialog.getByText(/Pasa a/)).toHaveTextContent(
    'Pasa a Jue 8 ene · 14:00 a 15:00',
  );
  fireEvent.click(dialog.getByRole('button', { name: 'Confirmar cambio' }));
  await screen.findByText('Turno reprogramado.');
  expect(calls(http, 'PATCH /api/appointments/ana/reschedule')).toEqual([
    { date: '2099-01-08', start: '14:00', duration: 60 },
  ]);
});

it('conserva el motivo escrito si no se pudo guardar', async () => {
  const http = mockApi({
    ...base,
    'GET /api/appointments/ana': () => json(200, detail),
    'PATCH /api/appointments/ana/reason': () =>
      json(500, { message: 'No se pudo guardar.' }),
  });
  renderAt('/agenda/ana');
  fireEvent.click(await screen.findByRole('button', { name: 'Editar motivo' }));
  const dialog = within(await screen.findByRole('dialog'));
  const field = dialog.getByLabelText('Motivo de la visita');
  expect(field).toHaveValue('Service de 10.000 km');
  fireEvent.change(field, { target: { value: 'Ruido en el tren delantero' } });
  const saveReason = dialog.getByRole('button', { name: 'Guardar motivo' });
  expect(Array.from(saveReason.parentElement!.children)).toEqual([
    saveReason,
    dialog.getByRole('button', { name: 'Cancelar' }),
  ]);
  fireEvent.click(dialog.getByRole('button', { name: 'Cancelar' }));
  const unsaved = within(
    screen.getByRole('dialog', { name: 'Cambios sin guardar' }),
  );
  fireEvent.click(unsaved.getByRole('button', { name: 'Guardar' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent(
    'No se pudo guardar.',
  );
  expect(field).toHaveValue('Ruido en el tren delantero');
  expect(calls(http, 'PATCH /api/appointments/ana/reason')).toEqual([
    { reason: 'Ruido en el tren delantero' },
  ]);
});

it('en la PC el detalle muestra el contacto completo y las acciones en la tarjeta', async () => {
  desktop();
  mockApi({ ...base, 'GET /api/appointments/ana': () => json(200, detail) });
  renderAt('/agenda/ana');
  expect(
    await screen.findByRole('heading', { name: 'Ana Ruiz', level: 2 }),
  ).toBeVisible();
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'Detalle del turno.',
  );
  expect(screen.getByRole('link', { name: '1' })).toHaveAttribute(
    'href',
    'tel:1',
  );
  for (const name of ['Reprogramar', 'Editar motivo', 'Cancelar turno'])
    expect(screen.getByRole('button', { name })).toBeVisible();
  expect(screen.getAllByRole('button', { name: 'Nuevo ingreso' })).toHaveLength(
    1,
  );
  expect(screen.getByRole('link', { name: 'Ver cliente' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Volver a Agenda' })).toHaveAttribute(
    'href',
    '/agenda?fecha=2099-01-07',
  );
});
