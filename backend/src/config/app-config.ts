import { resolve } from 'node:path';
import { isEmail } from 'class-validator';

export const APP_CONFIG = Symbol('APP_CONFIG');

type R2Config = {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
};

type InvoiceReaderConfig = { accountId: string; token: string };

export interface AppConfig {
  /** URL pública desde la que el navegador usa la aplicación, sin barra final. */
  appUrl: string;
  /** Origen de `appUrl`; las operaciones de cambio deben llegar desde aquí. */
  appOrigin: string;
  /** `Secure` en la cookie de sesión. Debe ser `true` fuera de desarrollo local. */
  cookieSecure: boolean;
  /** Clave de envío privada de la API de Resend. */
  resendApiKey: string;
  /** Cliente OAuth de Google. Sin ambos valores, el ingreso con Google queda deshabilitado. */
  googleClientId?: string;
  googleClientSecret?: string;
  mailFrom: string;
  /** Peticiones por minuto y por IP en registro, login, invitaciones y verificación. */
  authRateLimit: number;
  /**
   * Cantidad de proxies delante de la API que reemplazan X-Forwarded-For (Vite en local,
   * el proxy del VPS en producción). Con 0 se usa la dirección de la conexión.
   */
  trustProxyHops: number;
  /** Carpeta privada de archivos subidos (logos). Nunca se sirve de forma estática. */
  filesDir: string;
  vehiclePhotosR2?: R2Config;
  /** Cloudflare Workers AI. Sin configurar, los productos se cargan a mano. */
  invoiceReader?: InvoiceReaderConfig;
}

function loadVehiclePhotosR2(env: NodeJS.ProcessEnv): R2Config | undefined {
  const accountId = env.R2_ACCOUNT_ID?.trim();
  const bucket = env.R2_VEHICLE_PHOTOS_BUCKET?.trim();
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
  if (!accountId && !bucket && !accessKeyId && !secretAccessKey)
    return undefined;
  if (!accountId || !bucket || !accessKeyId || !secretAccessKey) {
    throw new Error('Completá las cuatro variables R2 para fotos de vehículos');
  }
  if (!/^[a-f0-9]{32}$/.test(accountId)) {
    throw new Error(
      'R2_ACCOUNT_ID debe ser un identificador válido de Cloudflare',
    );
  }
  return { accountId, bucket, accessKeyId, secretAccessKey };
}

function loadInvoiceReader(
  env: NodeJS.ProcessEnv,
): InvoiceReaderConfig | undefined {
  const token = env.CLOUDFLARE_AI_TOKEN?.trim();
  if (!token) return undefined;
  const accountId =
    env.CLOUDFLARE_ACCOUNT_ID?.trim() || env.R2_ACCOUNT_ID?.trim();
  if (!accountId || !/^[a-f0-9]{32}$/.test(accountId)) {
    throw new Error(
      'CLOUDFLARE_AI_TOKEN necesita CLOUDFLARE_ACCOUNT_ID o R2_ACCOUNT_ID',
    );
  }
  return { accountId, token };
}

function integer(
  value: string | undefined,
  fallback: number,
  name: string,
  min: number,
) {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min)
    throw new Error(`${name} debe ser un entero mayor o igual a ${min}`);
  return parsed;
}
const positiveInteger = (
  value: string | undefined,
  fallback: number,
  name: string,
) => integer(value, fallback, name, 1);

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const appUrl = env.APP_URL?.trim().replace(/\/+$/, '');
  if (!appUrl)
    throw new Error('APP_URL es obligatoria para enviar correos reales');
  let appOrigin: string;
  try {
    const url = new URL(appUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:')
      throw new Error();
    appOrigin = url.origin;
  } catch {
    throw new Error('APP_URL debe ser una URL http o https');
  }
  const cookieSecure =
    env.COOKIE_SECURE === undefined || env.COOKIE_SECURE === ''
      ? appOrigin.startsWith('https:')
      : env.COOKIE_SECURE === 'true';
  const resendApiKey = env.RESEND_API_KEY?.trim();
  if (!resendApiKey) throw new Error('RESEND_API_KEY es obligatoria');

  const mailFrom = env.MAIL_FROM?.trim();
  const sender = mailFrom?.match(/^[^<>\r\n]+<([^<>\r\n]+)>$/)?.[1] ?? mailFrom;
  if (!mailFrom || !sender || /[\r\n]/.test(mailFrom) || !isEmail(sender)) {
    throw new Error(
      'MAIL_FROM debe ser un remitente válido de un dominio verificado',
    );
  }
  if (
    env.NODE_ENV === 'production' &&
    (!appOrigin.startsWith('https:') || !cookieSecure)
  ) {
    throw new Error(
      'En producción APP_URL debe usar HTTPS y COOKIE_SECURE no puede ser false',
    );
  }
  const googleClientId = env.GOOGLE_CLIENT_ID || undefined;
  const googleClientSecret = env.GOOGLE_CLIENT_SECRET || undefined;
  if (Boolean(googleClientId) !== Boolean(googleClientSecret)) {
    throw new Error(
      'GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET deben configurarse juntos',
    );
  }
  return {
    appUrl,
    appOrigin,
    cookieSecure,
    resendApiKey,
    googleClientId,
    googleClientSecret,
    mailFrom,
    authRateLimit: positiveInteger(env.AUTH_RATE_LIMIT, 10, 'AUTH_RATE_LIMIT'),
    trustProxyHops: integer(env.TRUST_PROXY_HOPS, 1, 'TRUST_PROXY_HOPS', 0),
    filesDir: resolve(env.FILES_DIR || 'data/files'),
    vehiclePhotosR2: loadVehiclePhotosR2(env),
    invoiceReader: loadInvoiceReader(env),
  };
}
