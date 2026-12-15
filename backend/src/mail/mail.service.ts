import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config/app-config';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  /** Versión HTML opcional; `text` se envía siempre como alternativa. */
  html?: string;
}
export const RESEND_TIMEOUT_MS = 10_000;

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  /** Devuelve `false` si no se pudo enviar; nunca registra el contenido ni los enlaces. */
  async send(message: MailMessage): Promise<boolean> {
    try {
      // Node 22 ya incluye fetch; no hace falta otro SDK para este endpoint.
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.config.resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: this.config.mailFrom,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          ...(message.html ? { html: message.html } : {}),
        }),
        signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
        redirect: 'error',
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error('Resend rechazó el envío');
      }
      const result: unknown = await response.json();
      if (
        !result ||
        typeof result !== 'object' ||
        !('id' in result) ||
        typeof result.id !== 'string' ||
        !result.id
      ) {
        throw new Error('Respuesta inválida de Resend');
      }
      // Aceptado por el proveedor; la entrega final se consulta en Resend.
      return true;
    } catch {
      // El asunto de una invitación puede contener datos del taller. No registrar datos
      // del mensaje ni errores del proveedor (pueden incluir destinatarios o credenciales).
      this.logger.warn('No se pudo enviar el email transaccional.');
      return false;
    }
  }
}
