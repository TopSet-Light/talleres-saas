const { test } = require('node:test');
const assert = require('node:assert/strict');
const Sentry = require('@sentry/nestjs');
const {
  BadRequestException,
  ServiceUnavailableException,
} = require('@nestjs/common');
const {
  createReporter,
  TrackingFilter,
} = require('../dist/common/error-tracking');

test('API sólo en producción y con DSN, envía datos técnicos y limita ráfagas', async (t) => {
  const dsn = 'https://test@s1.example.betterstackdata.com/1';
  assert.equal(createReporter('', true), undefined);
  assert.equal(
    createReporter('https://test@example.invalid/1', true),
    undefined,
  );
  assert.equal(createReporter(dsn, false), undefined);
  const report = createReporter(dsn, true);
  const sent = [];
  const transport = Sentry.getClient().getTransport();
  t.mock.method(transport, 'send', async (envelope) => {
    sent.push(envelope);
    return { statusCode: 200 };
  });
  t.after(() => Sentry.close());
  Sentry.setUser({ email: 'privado@example.invalid' });
  Sentry.addBreadcrumb({ message: 'privado' });
  const error = new TypeError('privado');
  error.stack =
    'TypeError: privado\n    at privado (' +
    require('node:path').dirname(__dirname) +
    '/dist/main.js:8:4)\n    at /tmp/privado.js:1:2';
  report(error);
  report(new Error('otro'));
  await Sentry.flush(1000);
  assert.equal(sent.length, 1);
  assert.doesNotMatch(JSON.stringify(sent), /privado/);
  const exception = sent[0][1][0][1].exception.values[0];
  assert.equal(exception.type, 'TypeError');
  assert.equal(exception.stacktrace.frames[0].filename, 'dist/main.js');
});

test('el filtro preserva respuestas HTTP, omite validación y salud y captura fallos', () => {
  const reports = [];
  const replies = [];
  const filter = new TrackingFilter(
    {
      isHeadersSent: () => false,
      reply: (_, body, status) => replies.push({ body, status }),
    },
    (error) => reports.push(error),
  );
  const host = (path) => ({
    switchToHttp: () => ({ getRequest: () => ({ path }) }),
    getArgByIndex: () => ({}),
  });
  filter.catch(new BadRequestException('inválido'), host('/api/orders'));
  const unavailable = { status: 'unavailable', database: 'unavailable' };
  filter.catch(
    new ServiceUnavailableException(unavailable),
    host('/api/health'),
  );
  const failure = new ServiceUnavailableException('Fallo temporal');
  filter.catch(failure, host('/api/orders'));
  assert.deepEqual(reports, [failure]);
  assert.deepEqual(
    replies.map((r) => r.status),
    [400, 503, 503],
  );
  assert.deepEqual(replies[1].body, unavailable);
});

test('una falla del SDK no expone la excepción ni cambia el 500 de Nest', (t) => {
  const { Logger } = require('@nestjs/common');
  const log = t.mock.method(Logger, 'error', () => {});
  const filter = new TrackingFilter(
    {
      isHeadersSent: () => false,
      reply: (_, body, status) => {
        assert.equal(status, 500);
        assert.deepEqual(body, {
          statusCode: 500,
          message: 'Internal server error',
        });
      },
    },
    () => {
      throw new Error('SDK bloqueado');
    },
  );
  filter.catch(new Error('privado'), {
    switchToHttp: () => ({ getRequest: () => ({ path: '/api/orders' }) }),
    getArgByIndex: () => ({}),
  });
  assert.equal(log.mock.callCount(), 1);
  assert.doesNotMatch(JSON.stringify(log.mock.calls[0].arguments), /privado/);
});
