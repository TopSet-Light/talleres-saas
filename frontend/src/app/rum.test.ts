import { afterEach, expect, it, vi } from 'vitest';
import { startRum } from './rum';

const token = 'public-test-token';
const script = () =>
  document.querySelector<HTMLScriptElement>('#better-stack-rum');
function page(path = '/') {
  vi.stubGlobal('location', new URL(path, 'https://tsgarage.com.ar'));
}

afterEach(() => {
  script()?.remove();
  vi.unstubAllGlobals();
});

it('omite desarrollo, configuraciones inválidas, otros hosts y URLs con datos', () => {
  page();
  startRum(token, false);
  startRum(undefined, true);
  startRum('', true);
  startRum(token + '&otro', true);
  expect(script()).toBeNull();
  for (const path of [
    'https://otro.invalid/',
    '/invitacion',
    '/#token=privado',
    '/clientes?q=privado',
    '/vehiculos/123',
    '/registro/google?code=privado',
  ]) {
    page(path);
    startRum(token, true);
    expect(script()).toBeNull();
  }
});

function load(overrides = {}) {
  page('/agenda');
  startRum(token, true);
  startRum(token, true);
  const tag = Object.assign(vi.fn(), {
    _config: {
      tracing_enabled: true,
      memory_enabled: true,
      collect_anonymous: false,
      collect_identified: false,
      collect_analytics: false,
      errors_enabled: false,
      replays_enabled: false,
      console_enabled: false,
      fingerprint_enabled: false,
      autocapture_enabled: false,
      cross_domain_enabled: false,
      rage_clicks_enabled: false,
      ...overrides,
    },
  });
  vi.stubGlobal('betterstack', tag);
  script()!.dispatchEvent(new Event('load'));
  return tag;
}

it('carga una sola vez y limita los datos de rendimiento aunque cambie la URL', () => {
  const tag = load();
  expect(document.querySelectorAll('#better-stack-rum')).toHaveLength(1);
  expect(script()!.src).toBe('https://betterstack.net/b.js?t=' + token);
  expect(script()!.async).toBe(true);
  expect(script()!.referrerPolicy).toBe('no-referrer');
  expect(tag.mock.calls[1]).toEqual(['init', { environment: 'production' }]);
  const [command, options] = tag.mock.calls[0];
  expect(command).toBe('config');
  expect(options.sentry.tracesSampleRate).toBe(0.1);
  expect(options.sentry.beforeSend({})).toBeNull();
  page('/clientes?q=privado');
  expect(options.redactUrl(location.href)).toBe('https://tsgarage.com.ar/');
  vi.stubGlobal('performance', { memory: { usedJSHeapSize: 123 } });
  const filter = options.sentry.beforeSendTransaction;
  const event = {
    type: 'transaction',
    transaction: 'privado',
    contexts: { trace: { op: 'pageload', data: 'privado' } },
    request: { url: location.href },
    user: { email: 'privado' },
    spans: [{ description: 'privado' }],
    measurements: {
      lcp: { value: 12, unit: 'privado' },
      privado: { value: 1 },
    },
  };
  expect(filter({ ...event, measurements: {} })).toBeNull();
  const result = filter(event);
  expect(JSON.stringify(result)).not.toContain('privado');
  expect(result.measurements).toEqual({
    lcp: { value: 12, unit: 'millisecond' },
    js_heap_used: { value: 123, unit: 'byte' },
  });
  filter(event);
  filter(event);
  expect(filter(event)).toBeNull();
});

it('no inicia si la configuración remota habilita grabaciones o cambia de formato', () => {
  expect(load({ replays_enabled: true })).not.toHaveBeenCalled();
  expect(load({ collect_anonymous: undefined })).not.toHaveBeenCalled();
});

it('respeta la desactivación de memoria y tolera bloqueos del script', () => {
  const tag = load({ memory_enabled: false });
  vi.stubGlobal('performance', { memory: { usedJSHeapSize: 123 } });
  const filter = tag.mock.calls[0][1].sentry.beforeSendTransaction;
  expect(
    filter({
      contexts: { trace: { op: 'browser.web_vitals' } },
      measurements: { cls: { value: 0 } },
    }).measurements,
  ).toEqual({ cls: { value: 0, unit: 'none' } });
  tag.mockImplementation(() => {
    throw new Error('blocked');
  });
  expect(() => script()!.onload!(new Event('load'))).not.toThrow();
});
