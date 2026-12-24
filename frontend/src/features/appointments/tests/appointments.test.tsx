import { afterEach, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { mockApi, owner, json, renderAt, calls } from '../../../test-utils';
import { today } from '../lib/calendar';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const session = {
  ...owner,
  permissions: [...owner.permissions, 'appointments.manage'],
};
const base = {
  'GET /api/auth/me': () => json(200, session),
  'GET /api/appointments/schedule': () =>
    json(200, {
      capacity: 1,
      windows: [{ weekday: 1, start: '08:00', end: '12:00' }],
    }),
};
const week = 'GET /api/appointments?from=2026-12-14&to=2026-12-20';
const day = '/agenda?fecha=2026-12-16';
const customer = {
  id: 'cliente',
  active: true,
  name: 'Cliente prueba',
  phone: '000',
};
const vehicle = {
  id: 'auto',
  active: true,
  brand: 'Ford',
  model: 'Ka',
  plate: 'ABC123',
};
const item = {
  date: '2026-12-16',
  customer,
  vehicle,
  id: 'turno',
  reason: 'Service',
  status: 'SCHEDULED',
  start: '09:00',
  end: '10:00',
};

it('usa el día del taller al cambiar de fecha UTC', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-17T02:59:00Z'));
  expect(today()).toBe('2026-12-16');
});
it('navega por semana y por día y vuelve a hoy', async () => {
  const http = mockApi({
    ...base,
    [week]: () => json(200, [item]),
    'GET /api/appointments?from=2026-12-21&to=2026-12-27': () => json(200, []),
  });
  const router = renderAt(day);
  expect(await screen.findByText('Miércoles 16')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Jue.*17/ }));
  expect(await screen.findByText('Jueves 17')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Semana siguiente' }));
  expect(await screen.findByText('Sin turnos este día.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Semana anterior' }));
  await waitFor(() => expect(calls(http, week)).toHaveLength(2));
  fireEvent.click(screen.getByRole('button', { name: 'Hoy' }));
  expect(router.state.location.search).toBe('?fecha=' + today());
  expect(screen.queryByRole('button', { name: 'Mañana' })).toBeNull();
});
it('refresca horarios y conserva la reserva si otra persona toma el cupo', async () => {
  let count = 0;
  const http = mockApi({
    ...base,
    [week]: () => json(200, [item]),
    'GET /api/vehicles?page=1&status=active': () =>
      json(200, { items: [vehicle], hasNext: false }),
    'GET /api/customers?page=1&status=active': () =>
      json(200, {
        items: [
          customer,
          { ...customer, id: 'a', name: 'Alex', phone: '11111' },
          { ...customer, id: 'b', name: 'Alex', phone: '22222' },
        ],
        hasNext: false,
      }),
    'GET /api/customers?page=1&status=active&q=prueba': () =>
      json(200, { items: [customer], hasNext: false }),
    'GET /api/customers/cliente/vehicles': () =>
      json(200, [
        vehicle,
        { ...vehicle, id: '2', model: 'Archivado', active: false },
      ]),
    'GET /api/appointments/availability?date=2026-12-15&duration=60': () =>
      json(200, [{ start: '11:00', end: '12:00' }]),
    'GET /api/appointments/availability?date=2026-12-15&duration=30': () =>
      json(200, [{ start: '11:30', end: '12:00' }]),
    'GET /api/appointments/availability?date=2026-12-16&duration=30': () =>
      json(200, [{ start: count ? '09:00' : '08:00', end: '09:30' }]),
    'POST /api/appointments': () =>
      count++
        ? json(201, item)
        : json(409, { code: 'SLOT_UNAVAILABLE', message: 'Cupo ocupado' }),
  });
  renderAt('/agenda/nuevo?fecha=2026-12-15');
  await screen.findByText('11:00');
  const bookingDialog = within(
    screen.getByRole('dialog', { name: 'Nuevo turno' }),
  );
  const reserve = bookingDialog.getByRole('button', { name: 'Reservar turno' });
  expect(reserve.parentElement).toHaveClass(
    'workspace-modal-actions-primary-first',
  );
  expect(Array.from(reserve.parentElement!.children)).toEqual([
    reserve,
    bookingDialog.getByRole('button', { name: 'Cancelar' }),
  ]);
  fireEvent.change(screen.getByLabelText('Duración (horas)'), {
    target: { value: '0,5' },
  });
  await screen.findByText('11:30');
  fireEvent.change(screen.getByLabelText('Fecha'), {
    target: { value: '2026-12-16' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Cliente registrado' }));
  const picker = screen.getByRole('combobox', { name: 'Cliente' });
  expect(picker).toHaveAttribute('aria-expanded', 'false');
  fireEvent.focus(picker);
  expect(
    await screen.findByRole('option', { name: 'Cliente prueba · 000' }),
  ).toBeVisible();
  expect(screen.getByRole('option', { name: 'Alex · 11111' })).toBeVisible();
  expect(screen.getByRole('option', { name: 'Alex · 22222' })).toBeVisible();
  fireEvent.change(picker, {
    target: { value: 'prueba' },
  });
  fireEvent.click(
    await screen.findByRole('option', { name: 'Cliente prueba · 000' }),
  );
  expect(picker).toHaveValue('Cliente prueba · 000');
  const vehiclePicker = screen.getByRole('combobox', { name: 'Vehículo' });
  fireEvent.focus(vehiclePicker);
  const car = await screen.findByRole('option', { name: /Ford/ });
  expect(screen.queryByText(/Archivado/)).toBeNull();
  fireEvent.click(car);
  fireEvent.change(screen.getByLabelText('Motivo de la visita'), {
    target: { value: 'Service' },
  });
  fireEvent.click(screen.getByText('08:00'));
  fireEvent.click(screen.getByText('Reservar turno'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Cupo ocupado');
  await waitFor(() => expect(screen.queryByText('08:00')).toBeNull());
  expect(screen.getByLabelText('Motivo de la visita')).toHaveValue('Service');
  fireEvent.click(screen.getByText('09:00'));
  fireEvent.click(bookingDialog.getByRole('button', { name: 'Cancelar' }));
  const unsaved = within(
    screen.getByRole('dialog', { name: 'Cambios sin guardar' }),
  );
  expect(unsaved.getAllByRole('button')).toEqual([
    unsaved.getByRole('button', { name: 'Seguir editando' }),
    unsaved.getByRole('button', { name: 'Guardar' }),
    unsaved.getByRole('button', { name: 'Descartar cambios' }),
  ]);
  fireEvent.click(unsaved.getByRole('button', { name: 'Guardar' }));
  expect((await screen.findAllByText('Agendado')).length).toBeGreaterThan(0);
  const booking = {
    customerId: 'cliente',
    vehicleId: 'auto',
    date: '2026-12-16',
    duration: 30,
    reason: 'Service',
  };
  expect(calls(http, 'POST /api/appointments')).toEqual([
    { ...booking, start: '08:00' },
    { ...booking, start: '09:00' },
  ]);
});
it('valida franjas y guarda el cupo del dueño', async () => {
  const http = mockApi({
    ...base,
    'PUT /api/appointments/schedule': (body) => json(200, body),
  });
  renderAt('/configuracion/horarios');
  fireEvent.click(await screen.findByLabelText('Agregar franja Lunes'));
  fireEvent.click(screen.getByText('Guardar horarios'));
  expect(screen.getByRole('alert')).toHaveTextContent(/superponen/);
  const start = screen.getByLabelText('Inicio Lunes 2');
  fireEvent.change(start, { target: { value: '' } });
  fireEvent.change(start, { target: { value: '13' } });
  expect(start).toHaveValue('13');
  fireEvent.change(start, { target: { value: '130' } });
  expect(start).toHaveValue('13:0');
  fireEvent.change(start, { target: { value: '13:00' } });
  expect(start).toHaveValue('13:00');
  const end = screen.getByLabelText('Fin Lunes 2');
  fireEvent.change(end, { target: { value: '1700' } });
  expect(end).toHaveValue('17:00');
  expect(start).toHaveAttribute('inputmode', 'numeric');
  expect(
    screen
      .getByText('Guardar horarios')
      .compareDocumentPosition(
        screen.getByRole('link', { name: 'Ver agenda' }),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Turnos simultáneos'), {
    target: { value: '2' },
  });
  fireEvent.click(screen.getByText('Guardar horarios'));
  await screen.findByText('Horarios guardados.');
  expect(calls(http, 'PUT /api/appointments/schedule')).toEqual([
    {
      capacity: 2,
      windows: [
        { weekday: 1, start: '08:00', end: '12:00' },
        { weekday: 1, start: '13:00', end: '17:00' },
      ],
    },
  ]);
});
it('impide a Recepción editar la configuración', async () => {
  mockApi({
    'GET /api/auth/me': () =>
      json(200, {
        ...owner,
        role: 'RECEPTION',
        permissions: ['appointments.manage'],
      }),
  });
  renderAt('/configuracion/horarios');
  expect(await screen.findByText('Acceso denegado')).toBeInTheDocument();
});

const detailPath = '/agenda/turno';
const detailRequest = 'GET /api/appointments/turno';
const detail = { ...item, date: '2099-01-05', history: [], workOrderId: null };

it('reprograma excluyendo el propio turno y recupera el detalle tras un conflicto de cupo', async () => {
  let moved = false;
  let conflict = false;
  const availability =
    'GET /api/appointments/availability?date=2099-01-05&duration=60&excludeId=turno';
  const http = mockApi({
    ...base,
    [detailRequest]: () =>
      json(200, moved ? { ...detail, start: '11:00', end: '12:00' } : detail),
    [availability]: () =>
      json(200, [{ start: conflict ? '11:00' : '10:00', end: '12:00' }]),
    'PATCH /api/appointments/turno/reschedule': () => {
      if (!conflict) {
        conflict = true;
        return json(409, {
          code: 'SLOT_UNAVAILABLE',
          message: 'Se ocupó el horario.',
        });
      }
      moved = true;
      return json(200, { ...detail, start: '11:00', end: '12:00' });
    },
  });
  renderAt(detailPath);
  fireEvent.click(await screen.findByRole('button', { name: 'Reprogramar' }));
  fireEvent.click(await screen.findByRole('button', { name: '10:00' }));
  fireEvent.click(screen.getByText('Confirmar cambio'));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Se ocupó el horario.',
  );
  fireEvent.click(await screen.findByRole('button', { name: '11:00' }));
  fireEvent.click(screen.getByText('Confirmar cambio'));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(await screen.findByText('a 12:00 · 1 h')).toBeVisible();
  expect(calls(http, availability)).toHaveLength(2);
  expect(
    calls(http, 'PATCH /api/appointments/turno/reschedule').at(-1),
  ).toEqual({ date: detail.date, start: '11:00', duration: 60 });
});

it('exige un motivo al cancelar y muestra el historial actualizado', async () => {
  let cancelled = false;
  const http = mockApi({
    ...base,
    [detailRequest]: () =>
      json(
        200,
        cancelled
          ? {
              ...detail,
              status: 'CANCELLED',
              history: [
                {
                  action: 'CANCELLED',
                  createdAt: '2026-12-16T10:30:00Z',
                  userName: 'Recepción',
                  snapshot: detail,
                  cancellationReason: 'Cambio de planes',
                },
              ],
            }
          : detail,
      ),
    'PATCH /api/appointments/turno/cancel': () => {
      cancelled = true;
      return json(200, { ...detail, status: 'CANCELLED' });
    },
  });
  renderAt(detailPath);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Cancelar turno' }),
  );
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByText('Cliente prueba · Lun 5 ene, 09:00')).toBeVisible();
  const cancelTurn = dialog.getByRole('button', { name: 'Cancelar turno' });
  expect(cancelTurn).toHaveClass('danger-solid');
  expect(cancelTurn.parentElement).toHaveClass(
    'workspace-modal-actions-primary-first',
  );
  expect(dialog.getAllByRole('button')).toEqual([
    cancelTurn,
    dialog.getByRole('button', { name: 'Cancelar' }),
  ]);
  const reason = dialog.getByLabelText('Motivo de cancelación');
  fireEvent.change(reason, { target: { value: '  ' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Cancelar turno' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Ingresá un motivo');
  expect(calls(http, 'PATCH /api/appointments/turno/cancel')).toHaveLength(0);
  fireEvent.change(reason, { target: { value: 'Cambio de planes' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Cancelar' }));
  const unsaved = within(
    screen.getByRole('dialog', { name: 'Cambios sin guardar' }),
  );
  expect(unsaved.getByRole('button', { name: 'Cancelar turno' })).toBeEnabled();
  fireEvent.click(unsaved.getByRole('button', { name: 'Seguir editando' }));
  expect(reason).toHaveValue('Cambio de planes');
  fireEvent.click(dialog.getByRole('button', { name: 'Cancelar turno' }));
  expect(await screen.findByText('Cancelado')).toBeVisible();
  expect(screen.getByText('Cambio de planes')).toBeVisible();
  expect(screen.queryByText('Nuevo ingreso')).toBeNull();
});

it('habilita la ausencia al finalizar la franja en Argentina y la oculta al cerrarse el turno', async () => {
  let absent = false;
  const now = vi
    .spyOn(Date, 'now')
    .mockReturnValue(Date.parse('2099-01-05T12:59:59.900Z'));
  try {
    mockApi({
      ...base,
      [detailRequest]: () =>
        json(200, absent ? { ...detail, status: 'NO_SHOW' } : detail),
      'PATCH /api/appointments/turno/no-show': () => {
        absent = true;
        return json(200, { ...detail, status: 'NO_SHOW' });
      },
    });
    renderAt(detailPath);
    await screen.findByText('Nuevo ingreso');
    expect(screen.queryByText('Marcar como no asistió')).toBeNull();
    now.mockReturnValue(Date.parse('2099-01-05T13:00:00Z'));
    fireEvent.click(await screen.findByText('Marcar como no asistió'));
    fireEvent.click(screen.getByText('Confirmar ausencia'));
    expect(await screen.findByText('No asistió')).toBeVisible();
    expect(screen.queryByText('Marcar como no asistió')).toBeNull();
  } finally {
    now.mockRestore();
  }
});

it('precarga el ingreso, permite cerrarlo y muestra la OT solo al confirmar', async () => {
  let received = false;
  const http = mockApi({
    ...base,
    [detailRequest]: () =>
      json(
        200,
        received
          ? { ...detail, status: 'RECEIVED', workOrderId: 'ot' }
          : detail,
      ),
    'POST /api/work-orders': () => {
      received = true;
      return json(201, { id: 'ot', number: 'OT-0001' });
    },
  });
  renderAt(detailPath);
  fireEvent.click(await screen.findByText('Nuevo ingreso'));
  expect(screen.getByLabelText('Cliente vinculado')).toHaveValue(
    'Cliente prueba · 000',
  );
  expect(screen.getByLabelText('Vehículo vinculado')).toHaveValue(
    'Ford Ka · ABC 123',
  );
  expect(screen.getByLabelText('Motivo del ingreso')).toHaveValue('Service');
  const intake = within(screen.getByRole('dialog', { name: 'Nuevo ingreso' }));
  const confirmIntake = intake.getByRole('button', {
    name: 'Confirmar ingreso',
  });
  expect(Array.from(confirmIntake.parentElement!.children)).toEqual([
    confirmIntake,
    intake.getByRole('button', { name: 'Cancelar' }),
  ]);
  fireEvent.click(intake.getByRole('button', { name: 'Cancelar' }));
  expect(calls(http, 'POST /api/work-orders')).toHaveLength(0);
  expect(screen.getByText('Agendado')).toBeVisible();
  fireEvent.click(screen.getByText('Nuevo ingreso'));
  fireEvent.change(screen.getByLabelText('Kilometraje de la visita'), {
    target: { value: '15400' },
  });
  fireEvent.change(screen.getByLabelText('Motivo del ingreso'), {
    target: { value: 'Service anual' },
  });
  fireEvent.click(screen.getByText('Confirmar ingreso'));
  expect(
    await screen.findByRole('link', { name: 'Ver orden de trabajo' }),
  ).toHaveAttribute('href', '/ordenes/ot');
  expect(calls(http, 'POST /api/work-orders')).toEqual([
    expect.objectContaining({
      appointmentId: 'turno',
      customerId: 'cliente',
      vehicleId: 'auto',
      reportedIssue: 'Service anual',
      mileage: 15400,
    }),
  ]);
  expect(screen.getByText('Ingresado')).toBeVisible();
});

it('reserva con contacto provisorio y vincula después las fichas sin cambiar de turno', async () => {
  const provisional = {
    ...item,
    customer: null,
    vehicle: null,
    contactName: 'Lucía',
    contactPhone: '0000',
    vehicleDescription: 'Ford Ka · ABC123',
    vehicleBrand: 'Ford',
    vehicleModel: 'Ka',
    vehiclePlate: 'ABC123',
    workOrderId: null,
    history: [],
  };
  let linked = false;
  const http = mockApi({
    ...base,
    'GET /api/appointments/availability?date=2026-12-16&duration=60': () =>
      json(200, [{ start: '09:00', end: '10:00' }]),
    'POST /api/appointments': () => json(201, provisional),
    [week]: () => json(200, [provisional]),
    [detailRequest]: () =>
      json(200, linked ? { ...provisional, customer, vehicle } : provisional),
    'GET /api/customers?q=prueba': () => json(200, [customer]),
    'GET /api/customers/cliente/vehicles': () => json(200, [vehicle]),
    'PATCH /api/appointments/turno/records': () => {
      linked = true;
      return json(200, item);
    },
  });
  renderAt('/agenda/nuevo?fecha=2026-12-16');
  await screen.findByLabelText('Nombre');
  expect(screen.queryByLabelText('Nombre de contacto')).toBeNull();
  expect(screen.queryByLabelText('Marca')).toBeNull();
  expect(screen.queryByLabelText('Modelo')).toBeNull();
  fireEvent.change(screen.getByLabelText('Nombre'), {
    target: { value: 'Lucía' },
  });
  fireEvent.change(screen.getByLabelText('Teléfono'), {
    target: { value: '0000' },
  });
  expect(screen.queryByRole('combobox', { name: 'Cliente' })).toBeNull();
  for (const [label, value] of Object.entries({
    Vehículo: 'Ford Ka',
    Patente: 'abc123',
  })) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  fireEvent.change(screen.getByLabelText('Motivo de la visita'), {
    target: { value: 'Service' },
  });
  fireEvent.click(await screen.findByRole('button', { name: '09:00' }));
  fireEvent.click(screen.getByText('Reservar turno'));
  fireEvent.click((await screen.findAllByRole('link', { name: /Lucía/ }))[0]);
  expect(calls(http, 'POST /api/appointments')).toEqual([
    {
      date: item.date,
      start: item.start,
      duration: 60,
      contactName: 'Lucía',
      contactPhone: '0000',
      vehicleBrand: 'Ford',
      vehicleModel: 'Ka',
      vehiclePlate: 'ABC123',
      reason: 'Service',
    },
  ]);
  fireEvent.click(await screen.findByText('Nuevo ingreso'));
  expect(screen.getByLabelText('Patente')).toHaveValue('ABC123');
  expect(screen.getByLabelText('Marca')).toHaveValue('Ford');
  expect(screen.getByLabelText('Modelo')).toHaveValue('Ka');
  expect(screen.getByDisplayValue('Lucía')).toBeVisible();
  expect(screen.getByDisplayValue('0000')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Vincular fichas' }),
  );
  fireEvent.change(screen.getByLabelText('Cliente'), {
    target: { value: 'prueba' },
  });
  fireEvent.click(
    await screen.findByRole('button', { name: /Cliente prueba/ }),
  );
  await screen.findByRole('option', { name: /Ford/ });
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'auto' } });
  fireEvent.click(screen.getByText('Guardar vínculo'));
  expect(
    await screen.findByRole('link', { name: 'Ver vehículo' }),
  ).toHaveAttribute('href', '/vehiculos/auto');
  expect(screen.getByRole('link', { name: 'Ver cliente' })).toHaveAttribute(
    'href',
    '/clientes/cliente',
  );
  expect(calls(http, 'PATCH /api/appointments/turno/records')).toEqual([
    { customerId: 'cliente', vehicleId: 'auto' },
  ]);
});

it('separa la patente de la descripción de un turno anterior al ingresar', async () => {
  mockApi({
    ...base,
    [detailRequest]: () =>
      json(200, {
        ...detail,
        vehicle: null,
        vehicleDescription: 'Etios AB 123 CD',
      }),
  });
  renderAt(detailPath);
  fireEvent.click(await screen.findByText('Nuevo ingreso'));
  expect(screen.getByLabelText('Modelo')).toHaveValue('Etios');
  expect(screen.getByLabelText('Patente')).toHaveValue('AB 123 CD');
});

const reminderDetail = {
  ...detail,
  workshop: {
    name: 'Taller A & B',
    address: 'San Martín 123',
    locality: 'Rosario',
  },
  customer: { ...customer, phone: '11 1234 5678' },
};
it.each([
  {
    customer: reminderDetail.customer,
    contactName: null,
    contactPhone: null,
    expected: 'Cliente prueba',
    number: '5491112345678',
  },
  {
    customer: null,
    contactName: 'María',
    contactPhone: '+54 9 11 8765 4321',
    expected: 'María',
    number: '5491187654321',
  },
])(
  'prepares a manual WhatsApp reminder for $expected',
  async ({ customer, contactName, contactPhone, number, expected }) => {
    mockApi({
      ...base,
      [detailRequest]: () =>
        json(200, { ...reminderDetail, customer, contactName, contactPhone }),
    });
    renderAt(detailPath);
    const link = await screen.findByRole('link', {
      name: 'Recordar por WhatsApp',
    });
    const url = new URL(link.getAttribute('href')!);
    expect(url.origin + url.pathname).toBe('https://wa.me/' + number);
    const message = url.searchParams.get('text');
    for (const part of [
      '¡Hola, ' + expected + '!\n',
      'Taller A & B',
      '5 de enero de 2099',
      '09:00',
      'Dirección: San Martín 123, Rosario',
      'Ford Ka',
    ])
      expect(message).toContain(part);
    expect(message).not.toMatch(/[\uFFFD\p{Extended_Pictographic}]/u);
    expect(message).not.toContain(item.reason);
    expect(link).toHaveAttribute('target', '_blank');
  },
);
it.each([
  { status: 'CANCELLED' },
  { status: 'NO_SHOW' },
  { status: 'RECEIVED' },
  { date: '2000-01-01' },
  { customer },
  { workshop: { ...reminderDetail.workshop, address: null } },
])('does not offer an invalid reminder %j', async (change) => {
  mockApi({
    ...base,
    [detailRequest]: () => json(200, { ...reminderDetail, ...change }),
  });
  renderAt(detailPath);
  await screen.findByRole('heading', { name: 'Contacto' });
  expect(
    screen.queryByRole('link', { name: 'Recordar por WhatsApp' }),
  ).toBeNull();
});

it('keeps the contact draft separate and requires an explicit record selection', async () => {
  const http = mockApi({
    ...base,
    [week]: () => json(200, []),
    'GET /api/appointments/availability?date=2026-12-16&duration=60': () =>
      json(200, []),
    'GET /api/vehicles?page=1&status=active': () =>
      json(200, { items: [vehicle], hasNext: false }),
    'GET /api/customers?page=1&status=active': () =>
      json(200, { items: [], hasNext: false }),
  });
  renderAt('/agenda/nuevo?fecha=2026-12-16');
  const name = await screen.findByLabelText('Nombre');
  fireEvent.change(name, { target: { value: 'Ana' } });
  fireEvent.change(screen.getByLabelText('Patente'), {
    target: { value: 'abc123' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Cliente registrado' }));
  expect(screen.queryByLabelText('Nombre')).toBeNull();
  expect(screen.getByLabelText('Patente')).toHaveValue('');
  fireEvent.click(screen.getByRole('button', { name: 'Reservar turno' }));
  expect(
    await screen.findByText('Seleccioná un cliente registrado o su vehículo.'),
  ).toBeVisible();
  expect(calls(http, 'POST /api/appointments')).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'Contacto sin ficha' }));
  expect(screen.getByLabelText('Nombre')).toHaveValue('Ana');
  expect(screen.getByLabelText('Patente')).toHaveValue('ABC123');
});

it('filters the vehicle combo by plate and clears the selection on customer change', async () => {
  mockApi({
    ...base,
    [week]: () => json(200, []),
    'GET /api/appointments/availability?date=2026-12-16&duration=60': () =>
      json(200, []),
    'GET /api/customers?page=1&status=active': () =>
      json(200, {
        items: [customer, { ...customer, id: 'other', name: 'Ana' }],
        hasNext: false,
      }),
    'GET /api/vehicles?page=1&status=active': () =>
      json(200, { items: [vehicle], hasNext: false }),
    'GET /api/vehicles?page=1&status=active&q=ABC': () =>
      json(200, { items: [vehicle], hasNext: false }),
    'GET /api/customers/cliente/vehicles': () => json(200, [vehicle]),
    'GET /api/customers/other/vehicles': () => json(200, []),
  });
  renderAt('/agenda/nuevo?fecha=2026-12-16');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Cliente registrado' }),
  );
  const car = screen.getByRole('combobox', { name: 'Vehículo' });
  fireEvent.focus(car);
  fireEvent.change(car, { target: { value: 'ABC' } });
  await screen.findByRole('option', { name: /Ford/ });
  fireEvent.keyDown(car, { key: 'ArrowDown' });
  fireEvent.keyDown(car, { key: 'Enter' });
  expect(car).toHaveValue('Ford Ka · ABC 123');
  expect(screen.getByText(/Se vinculará también/)).toBeVisible();
  fireEvent.change(car, { target: { value: '' } });
  fireEvent.blur(car);
  const client = screen.getByRole('combobox', { name: 'Cliente' });
  fireEvent.focus(client);
  fireEvent.click(
    await screen.findByRole('option', { name: /Cliente prueba/ }),
  );
  fireEvent.focus(car);
  fireEvent.click(await screen.findByRole('option', { name: /Ford/ }));
  expect(car).toHaveValue('Ford Ka · ABC 123');
  fireEvent.focus(client);
  fireEvent.click(await screen.findByRole('option', { name: /Ana/ }));
  expect(car).toHaveValue('');
  fireEvent.focus(car);
  expect(
    await screen.findByText('No hay vehículos activos que coincidan.'),
  ).toBeVisible();
  expect(screen.queryByRole('option', { name: /Ford/ })).toBeNull();
});
