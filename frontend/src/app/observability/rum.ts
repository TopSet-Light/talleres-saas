import type { Event } from '@sentry/react';

type Tag = {
  (command: string, options: object): void;
  _config?: Record<string, unknown>;
};

const site = 'https://tsgarage.com.ar/';

function performanceFilter(memoryEnabled: boolean) {
  let remaining = 3;
  return (event: Event) => {
    const trace = event.contexts?.trace;
    if (
      !remaining ||
      !trace ||
      !['pageload', 'navigation', 'browser.web_vitals'].includes(trace.op ?? '')
    )
      return null;
    const measurements: NonNullable<Event['measurements']> = {};
    for (const key of ['fcp', 'lcp', 'ttfb', 'inp', 'cls', 'fid']) {
      const value = event.measurements?.[key]?.value;
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0)
        measurements[key] = {
          value,
          unit: key === 'cls' ? 'none' : 'millisecond',
        };
    }
    if (!Object.keys(measurements).length) return null;
    // El tag puede descartar eventos pasivos si la autocaptura está apagada.
    if (memoryEnabled) {
      const { memory } = performance as Performance & {
        memory?: { usedJSHeapSize: number };
      };
      if (
        memory &&
        Number.isSafeInteger(memory.usedJSHeapSize) &&
        memory.usedJSHeapSize >= 0
      )
        measurements.js_heap_used = {
          value: memory.usedJSHeapSize,
          unit: 'byte',
        };
    }
    remaining--;
    // No reenviar spans de red, rutas, selectores, encabezados ni contexto de usuario.
    return {
      type: event.type,
      event_id: event.event_id,
      transaction: '/',
      start_timestamp: event.start_timestamp,
      timestamp: event.timestamp,
      environment: 'production',
      platform: 'javascript',
      contexts: {
        trace: {
          trace_id: trace.trace_id,
          span_id: trace.span_id,
          op: trace.op,
        },
      },
      request: { url: site },
      measurements,
      spans: [],
    };
  };
}

export function startRum(token: string | undefined, production: boolean) {
  const browser = window as Window & { betterstack?: Tag };
  if (
    !production ||
    !token ||
    !/^[a-zA-Z0-9_-]{16,64}$/.test(token) ||
    browser.betterstack ||
    document.getElementById('better-stack-rum') ||
    location.origin + '/' !== site ||
    location.search ||
    location.hash ||
    !/^\/(clientes|vehiculos|agenda|productos|ordenes|presupuestos|liquidaciones)?$/.test(
      location.pathname,
    )
  )
    return;

  try {
    const script = document.createElement('script');
    script.id = 'better-stack-rum';
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.referrerPolicy = 'no-referrer';
    script.src = 'https://betterstack.net/b.js?t=' + token;
    script.onload = () => {
      const tag = browser.betterstack;
      const config = tag?._config;
      // El tag beta recibe ajustes remotos. Si cambian los permisos, no iniciar.
      if (
        !tag ||
        !config ||
        config.tracing_enabled !== true ||
        ![
          'collect_anonymous',
          'collect_identified',
          'collect_analytics',
          'errors_enabled',
          'replays_enabled',
          'console_enabled',
          'fingerprint_enabled',
          'autocapture_enabled',
          'cross_domain_enabled',
          'rage_clicks_enabled',
        ].every((key) => config[key] === false)
      )
        return;
      try {
        tag('config', {
          redactUrl: () => site,
          sentry: {
            tracesSampleRate: 0.1,
            sampleRate: 0,
            tracePropagationTargets: [],
            sendDefaultPii: false,
            sendClientReports: false,
            defaultIntegrations: false,
            beforeSend: () => null,
            beforeSendTransaction: performanceFilter(
              config.memory_enabled === true,
            ),
          },
        });
        tag('init', { environment: 'production' });
      } catch {
        // Un bloqueo del proveedor no debe interrumpir la interfaz.
      }
    };
    document.head.append(script);
  } catch {
    // Una política del navegador puede impedir la carga del script.
  }
}
