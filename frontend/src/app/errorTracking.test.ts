import { expect, it, vi } from 'vitest';
import * as Sentry from '@sentry/react';
import { ApiError } from '../shared/api/http';
import { createReporter } from './errorTracking';

const dsn = 'https://test@s1.example.betterstackdata.com/1';

it('no carga el SDK sin DSN, en desarrollo, al cancelar o ante un error de la API', () => {
  const load = vi.fn();
  expect(createReporter('', true, load)).toBeUndefined();
  expect(
    createReporter('https://test@example.invalid/1', true, load),
  ).toBeUndefined();
  expect(createReporter(dsn, false, load)).toBeUndefined();
  const report = createReporter(dsn, true, load)!;
  report(new ApiError(403, 'privado'));
  report(new DOMException('cancelado', 'AbortError'));
  expect(load).not.toHaveBeenCalled();
});

it('filtra los datos antes del transporte, evita duplicados y limita las excepciones por página', async () => {
  const sent: unknown[] = [];
  const report = createReporter(dsn, true, async () => ({
    ...Sentry,
    init(options) {
      const client = Sentry.init({
        ...options,
        transport: () => ({
          send: async (envelope) => {
            sent.push(envelope);
            return { statusCode: 200 };
          },
          flush: async () => true,
        }),
      });
      Sentry.setUser({ email: 'privado@example.invalid' });
      Sentry.addBreadcrumb({ message: 'privado' });
      return client;
    },
  }))!;
  for (let i = 1; i <= 4; i++) {
    const error = new TypeError('privado');
    error.stack =
      'TypeError: privado\n    at privado (' +
      location.origin +
      '/assets/index-test.js:' +
      i +
      ':2)\n    at ' +
      location.origin +
      '/invitacion#token=privado:5:2';
    report(error);
    report(error);
  }
  await vi.waitFor(() => expect(sent).toHaveLength(3));
  await Sentry.close();
  expect(JSON.stringify(sent)).not.toContain('privado');
  expect(JSON.stringify(sent)).toContain('index-test.js');
  expect(JSON.stringify(sent)).toContain('TypeError');
});
