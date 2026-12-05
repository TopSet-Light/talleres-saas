import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  anonymous,
  calls,
  json,
  mockApi,
  renderAt,
  TOKEN,
} from '../../../test-utils';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

it('solicita recuperación y muestra la respuesta pública sin revelar si existe el email', async () => {
  const api = mockApi({
    'GET /api/auth/me': anonymous,
    'POST /api/auth/password/forgot': () =>
      json(202, { message: 'Si la cuenta existe, recibirás un enlace.' }),
  });
  renderAt('/recuperar-contrasena');
  fill('Email', 'desconocida@example.invalid');
  fireEvent.click(screen.getByRole('button', { name: 'Enviar enlace' }));
  expect(
    await screen.findByRole('heading', { name: 'Revisá tu correo' }),
  ).toBeInTheDocument();
  expect(calls(api, 'POST /api/auth/password/forgot')).toEqual([
    { email: 'desconocida@example.invalid' },
  ]);
});

it('permite reintentar una solicitud fallida conservando el email', async () => {
  mockApi({
    'GET /api/auth/me': anonymous,
    'POST /api/auth/password/forgot': () =>
      json(429, { message: 'Esperá antes de reintentar.' }),
  });
  renderAt('/recuperar-contrasena');
  fill('Email', 'prueba@example.invalid');
  fireEvent.click(screen.getByRole('button', { name: 'Enviar enlace' }));
  expect(
    await screen.findByText('Esperá antes de reintentar.'),
  ).toBeInTheDocument();
  expect(screen.getByLabelText('Email')).toHaveValue('prueba@example.invalid');
  expect(screen.getByRole('button', { name: 'Enviar enlace' })).toBeEnabled();
});

it('valida la confirmación antes de enviar y restablece mediante el token del fragmento', async () => {
  const api = mockApi({
    'GET /api/auth/me': anonymous,
    'POST /api/auth/password/reset/preview': () =>
      json(200, { email: 'prueba@example.invalid', expiresAt: '2026-11-18' }),
    'POST /api/auth/password/reset': () =>
      json(200, { message: 'Contraseña actualizada.' }),
  });
  renderAt('/restablecer-contrasena#token=' + TOKEN);
  await screen.findByLabelText('Nueva contraseña');
  fill('Nueva contraseña', 'contraseña nueva de prueba');
  fill('Repetí la contraseña', 'otra');
  fireEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
  expect(
    await screen.findByText('Las contraseñas no coinciden.'),
  ).toBeInTheDocument();
  expect(calls(api, 'POST /api/auth/password/reset')).toHaveLength(0);
  fill('Repetí la contraseña', 'contraseña nueva de prueba');
  fireEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
  expect(
    await screen.findByRole('heading', { name: 'Contraseña actualizada' }),
  ).toBeInTheDocument();
  expect(calls(api, 'POST /api/auth/password/reset')).toEqual([
    { token: TOKEN, password: 'contraseña nueva de prueba' },
  ]);
});

it('rechaza enlaces vencidos o usados sin ofrecer el formulario', async () => {
  mockApi({
    'GET /api/auth/me': anonymous,
    'POST /api/auth/password/reset/preview': () =>
      json(400, { code: 'INVALID_TOKEN', message: 'Enlace inválido.' }),
  });
  renderAt('/restablecer-contrasena#token=' + TOKEN);
  expect(
    await screen.findByRole('heading', { name: 'El enlace no es válido' }),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText('Nueva contraseña')).not.toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: 'Solicitar otro enlace' }),
  ).toHaveAttribute('href', '/recuperar-contrasena');
});

it('permite reintentar la revisión del enlace tras un error temporal', async () => {
  const preview = vi
    .fn()
    .mockImplementation(() =>
      json(429, { message: 'Esperá antes de reintentar.' }),
    );
  mockApi({
    'GET /api/auth/me': anonymous,
    'POST /api/auth/password/reset/preview': preview,
  });
  renderAt('/restablecer-contrasena#token=' + TOKEN);
  expect(
    await screen.findByText('Esperá antes de reintentar.'),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText('Nueva contraseña')).not.toBeInTheDocument();

  preview.mockImplementation(() =>
    json(200, { email: 'prueba@example.invalid' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByLabelText('Nueva contraseña')).toBeInTheDocument();
});

it('un enlace que vence al guardar deja de ofrecer el formulario', async () => {
  mockApi({
    'GET /api/auth/me': anonymous,
    'POST /api/auth/password/reset/preview': () =>
      json(200, { email: 'prueba@example.invalid' }),
    'POST /api/auth/password/reset': () => json(400, { code: 'INVALID_TOKEN' }),
  });
  renderAt('/restablecer-contrasena#token=' + TOKEN);
  await screen.findByLabelText('Nueva contraseña');
  fill('Nueva contraseña', 'contraseña nueva de prueba');
  fill('Repetí la contraseña', 'contraseña nueva de prueba');
  fireEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
  expect(
    await screen.findByRole('heading', { name: 'El enlace no es válido' }),
  ).toBeInTheDocument();
});
