const { test } = require('node:test');
const assert = require('node:assert/strict');
const testEnv = require('./test-env.cjs');
const { loadConfig } = require('../dist/config/app-config');
const { MailService, RESEND_TIMEOUT_MS } = require('../dist/mail/mail.service');

const resendEnv = { ...testEnv, APP_URL: 'https://taller.example.com' };
const message = {
  to: 'persona@example.invalid',
  subject: 'Invitación a Taller Ficticio',
  text: 'Abrí https://taller.example.com/invitacion#token=token-ficticio',
};

test('correo: Resend requiere clave, remitente válido y URL de la aplicación', () => {
  for (const name of ['RESEND_API_KEY', 'MAIL_FROM', 'APP_URL']) {
    assert.throws(
      () => loadConfig({ ...resendEnv, [name]: '' }),
      (error) =>
        error.message.includes(name) &&
        !error.message.includes(resendEnv.RESEND_API_KEY),
    );
  }
  for (const sender of [
    'inválido',
    'TopSet <mal>',
    'a@example.com\r\nBcc: b@example.com',
  ]) {
    assert.throws(
      () => loadConfig({ ...resendEnv, MAIL_FROM: sender }),
      /MAIL_FROM/,
    );
  }
  assert.equal(loadConfig(resendEnv).resendApiKey, resendEnv.RESEND_API_KEY);
  assert.equal(
    loadConfig({ ...resendEnv, MAIL_FROM: 'envios@example.com' }).mailFrom,
    'envios@example.com',
  );
  // En local se permiten enlaces locales para probar con una casilla controlada.
  assert.equal(
    loadConfig({ ...resendEnv, APP_URL: 'http://localhost:5173' }).cookieSecure,
    false,
  );
});

test('producción: rechaza enlaces HTTP y cookies inseguras', () => {
  const production = { ...resendEnv, NODE_ENV: 'production' };
  assert.equal(loadConfig(production).cookieSecure, true);
  assert.throws(
    () => loadConfig({ ...production, APP_URL: 'http://taller.example.com' }),
    /HTTPS/,
  );
  assert.throws(
    () => loadConfig({ ...production, COOKIE_SECURE: 'false' }),
    /COOKIE_SECURE/,
  );
});

test('Resend: envía el contrato HTTPS, conserva los enlaces y acota el tiempo de espera', async (t) => {
  const timeout = t.mock.method(AbortSignal, 'timeout');
  const request = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ id: 'email-ficticio' }),
  );
  const mail = new MailService(loadConfig(resendEnv));
  assert.equal(await mail.send(message), true);
  assert.equal(request.mock.callCount(), 1);
  const [url, options] = request.mock.calls[0].arguments;
  assert.equal(url, 'https://api.resend.com/emails');
  assert.equal(options.method, 'POST');
  assert.equal(options.redirect, 'error');
  assert.equal(
    options.headers.Authorization,
    `Bearer ${resendEnv.RESEND_API_KEY}`,
  );
  assert.equal(options.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(options.body), {
    from: resendEnv.MAIL_FROM,
    to: [message.to],
    subject: message.subject,
    text: message.text,
  });
  assert.ok(options.signal instanceof AbortSignal);
  assert.equal(timeout.mock.calls[0].arguments[0], RESEND_TIMEOUT_MS);
});

test('Resend: rechazos, límites, fallas de red, timeout y respuestas inválidas devuelven false sin filtrar datos', async (t) => {
  const mail = new MailService(loadConfig(resendEnv));
  const warnings = t.mock.method(mail.logger, 'warn', () => {});
  const request = t.mock.method(globalThis, 'fetch');
  const cases = [
    ...[401, 403, 422, 429, 500].map(
      (status) => async () =>
        Response.json({ message: message.text }, { status }),
    ),
    async () => {
      throw new Error(
        `${resendEnv.RESEND_API_KEY} ${message.to} ${message.text}`,
      );
    },
    async () => {
      throw new DOMException('timeout', 'TimeoutError');
    },
    async () => Response.json({ error: message.text }),
    async () => Response.json({ id: '' }),
    async () => new Response('respuesta no JSON'),
  ];
  for (const response of cases) {
    request.mock.mockImplementation(response);
    assert.equal(await mail.send(message), false);
  }
  assert.equal(
    request.mock.callCount(),
    cases.length,
    'una sola solicitud por intento de envío',
  );
  assert.equal(warnings.mock.callCount(), cases.length);
  for (const call of warnings.mock.calls) {
    assert.deepEqual(call.arguments, [
      'No se pudo enviar el email transaccional.',
    ]);
  }
});

test('plantilla: arma texto y HTML con el mismo enlace y escapa los datos del taller', () => {
  const { renderEmail, PRODUCT_NAME } = require('../dist/mail/templates');
  const url = 'https://taller.example.com/invitacion#token=token&ficticio';
  const { text, html } = renderEmail({
    title: 'Te invitaron a <Taller "Norte">',
    greeting: 'Hola:',
    intro: ['Ana <script>alert(1)</script> te invitó.'],
    action: { label: 'Aceptar invitación', url },
    notes: ['Vence en 72 horas.'],
  });
  assert.match(
    text,
    /Aceptar invitación: https:\/\/taller\.example\.com\/invitacion#token=token&ficticio/,
  );
  assert.match(text, /Vence en 72 horas\./);
  assert.ok(text.endsWith(`— ${PRODUCT_NAME}`));
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(!html.includes('<script>'), 'escapa etiquetas');
  assert.ok(html.includes('&lt;Taller &quot;Norte&quot;&gt;'));
  assert.ok(
    html.includes(
      'href="https://taller.example.com/invitacion#token=token&amp;ficticio"',
    ),
  );
});

test('Resend: envía la versión HTML junto con el texto cuando existe', async (t) => {
  const request = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ id: 'email-ficticio' }),
  );
  const mail = new MailService(loadConfig(resendEnv));
  assert.equal(await mail.send({ ...message, html: '<p>Hola</p>' }), true);
  const body = JSON.parse(request.mock.calls[0].arguments[1].body);
  assert.equal(body.text, message.text);
  assert.equal(body.html, '<p>Hola</p>');
});
