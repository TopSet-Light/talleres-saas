import { ArgumentsHost, Catch, HttpException, Logger } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { dirname } from 'node:path';
import type { HttpServer } from '@nestjs/common';
import type { Request } from 'express';
import * as Sentry from '@sentry/nestjs';

export function createReporter(dsn: string | undefined, production: boolean) {
  if (
    !production ||
    !dsn ||
    !/^https:\/\/[\w-]+@[\w.-]+\.betterstackdata\.com\/\d+$/.test(dsn)
  )
    return undefined;
  const dist = dirname(__dirname) + '/';
  let nextSend = 0;
  Sentry.init({
    dsn,
    environment: 'production',
    defaultIntegrations: false,
    skipOpenTelemetrySetup: true,
    sendDefaultPii: false,
    sendClientReports: false,
    beforeSend(event) {
      // Sólo ubicaciones de código compilado propio. Omitir mensajes, SQL,
      // contexto de solicitudes, rutas de usuario y líneas de código fuente.
      const exception = event.exception?.values?.at(-1);
      const frames = exception?.stacktrace?.frames?.flatMap((frame) => {
        const path = frame.filename?.slice(dist.length);
        if (
          !frame.filename?.startsWith(dist) ||
          !path ||
          !/^[\w./-]+\.js$/.test(path)
        )
          return [];
        return [
          {
            filename: 'dist/' + path,
            lineno: frame.lineno,
            colno: frame.colno,
            in_app: true,
          },
        ];
      });
      const type = [
        'TypeError',
        'ReferenceError',
        'RangeError',
        'PrismaClientKnownRequestError',
        'PrismaClientInitializationError',
      ].includes(exception?.type ?? '')
        ? exception?.type
        : 'Error';
      return {
        type: event.type,
        event_id: event.event_id,
        timestamp: event.timestamp,
        environment: 'production',
        platform: 'node',
        level: 'error',
        exception: {
          values: [
            { type, value: 'Error inesperado de API', stacktrace: { frames } },
          ],
        },
      };
    },
  });
  return (error: unknown) => {
    const now = Date.now();
    if (now < nextSend) return;
    nextSend = now + 60_000;
    Sentry.captureException(error);
  };
}

@Catch()
export class TrackingFilter extends BaseExceptionFilter {
  constructor(
    adapter: HttpServer,
    private readonly report: (error: unknown) => void,
  ) {
    super(adapter);
  }

  catch(error: unknown, host: ArgumentsHost) {
    const request = host.switchToHttp().getRequest<Request>();
    const status =
      error instanceof HttpException
        ? error.getStatus()
        : this.isHttpError(error)
          ? error.statusCode
          : 500;
    if (status >= 500 && request.path !== '/api/health') {
      try {
        this.report(error);
      } catch {
        // El monitoreo nunca debe impedir la respuesta HTTP.
      }
    }
    if (!(error instanceof HttpException) && !this.isHttpError(error)) {
      // BaseExceptionFilter imprimiría la excepción original, incluso si contiene SQL.
      Logger.error('Error interno en una solicitud HTTP', TrackingFilter.name);
      return super.catch(new HttpException('Internal server error', 500), host);
    }
    super.catch(error, host);
  }
}
