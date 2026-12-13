import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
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
  expect(
    await screen.findByText('Sin turnos esta semana.'),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Semana anterior' }));
  await waitFor(() => expect(calls(http, week)).toHaveLength(2));
  fireEvent.click(screen.getByRole('button', { name: 'Hoy' }));
  expect(router.state.location.search).toBe('?fecha=' + today());
});
it('refresca horarios y conserva la reserva si otra persona toma el cupo', async () => {
  let count = 0;
  const http = mockApi({
    ...base,
    [week]: () => json(200, [item]),
    'GET /api/customers?q=prueba': () => json(200, [customer]),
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
  fireEvent.change(screen.getByLabelText('Duración (min)'), {
    target: { value: '30' },
  });
  await screen.findByText('11:30');
  fireEvent.change(screen.getByLabelText('Fecha'), {
    target: { value: '2026-12-16' },
  });
  fireEvent.change(screen.getByLabelText('Cliente'), {
    target: { value: 'prueba' },
  });
  fireEvent.click(
    await screen.findByRole('button', { name: /Cliente prueba/ }),
  );
  await screen.findByRole('option', { name: /Ford/ });
  expect(screen.queryByText(/Archivado/)).toBeNull();
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'auto' } });
  fireEvent.change(screen.getByLabelText('Motivo de la visita'), {
    target: { value: 'Service' },
  });
  fireEvent.click(screen.getByText('08:00'));
  fireEvent.click(screen.getByText('Reservar turno'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Cupo ocupado');
  await waitFor(() => expect(screen.queryByText('08:00')).toBeNull());
  expect(screen.getByLabelText('Motivo de la visita')).toHaveValue('Service');
  fireEvent.click(screen.getByText('09:00'));
  fireEvent.click(screen.getByText('Reservar turno'));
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
  fireEvent.change(screen.getByLabelText('Inicio Lunes 2'), {
    target: { value: '13:00' },
  });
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
