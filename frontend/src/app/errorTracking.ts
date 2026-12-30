import { ApiError } from '../shared/api/http';

type ReactSdk = Pick<
  typeof import('@sentry/react'),
  'init' | 'captureException'
>;

export function createReporter(
  dsn: string | undefined,
  production: boolean,
  load: () => Promise<ReactSdk> = async () => {
    const { init, captureException } = await import('@sentry/react');
    return { init, captureException };
  },
) {
  if (
    !production ||
    !dsn ||
    !/^https:\/\/[\w-]+@[\w.-]+\.betterstackdata\.com\/\d+$/.test(dsn)
  )
    return undefined;

  // Cargar el SDK sólo al primer fallo. Un bloqueo de red no debe romper la app.
  let sdk: Promise<ReactSdk> | undefined;
  const seen = new WeakSet<Error>();
  let remaining = 3;
  function initialize(sentry: ReactSdk) {
    sentry.init({
      dsn,
      environment: 'production',
      defaultIntegrations: false,
      sendDefaultPii: false,
      sendClientReports: false,
      beforeSend(event) {
        // Reconstruir el evento en lugar de intentar redactar texto arbitrario.
        const exception = event.exception?.values?.at(-1);
        const frames = exception?.stacktrace?.frames?.flatMap((frame) => {
          const file = frame.filename;
          if (!file?.startsWith(location.origin + '/assets/')) return [];
          const path = file.slice(location.origin.length);
          if (!/^\/assets\/[\w.-]+\.js$/.test(path)) return [];
          return [
            {
              filename: file,
              lineno: frame.lineno,
              colno: frame.colno,
              in_app: true,
            },
          ];
        });
        if (!frames?.length) return null;
        const type = [
          'TypeError',
          'ReferenceError',
          'RangeError',
          'SyntaxError',
        ].includes(exception?.type ?? '')
          ? exception?.type
          : 'Error';
        return {
          type: event.type,
          event_id: event.event_id,
          timestamp: event.timestamp,
          platform: 'javascript',
          environment: 'production',
          level: 'error',
          exception: {
            values: [
              {
                type,
                value: 'Error inesperado de interfaz',
                stacktrace: { frames },
              },
            ],
          },
        };
      },
    });
    return sentry;
  }
  return (error: unknown) => {
    if (
      !remaining ||
      !(error instanceof Error) ||
      error instanceof ApiError ||
      error.name === 'AbortError' ||
      seen.has(error)
    )
      return;
    seen.add(error);
    remaining--;
    sdk ??= load().then(initialize);
    void sdk
      .then((sentry) => sentry.captureException(error))
      .catch(() => {
        // Sin reintentos ni recursión si el SDK está bloqueado.
      });
  };
}
