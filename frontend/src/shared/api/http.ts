/** Error público de la API. Nunca contiene detalles internos: solo lo que la API decidió mostrar. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly fields: Record<string, string> = {},
    /** Datos extra del error, por ejemplo el id del registro que ya existe. */
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export const NETWORK_ERROR =
  'No pudimos conectar con el servidor. Revisá tu conexión y volvé a intentar.';
const SERVER_ERROR =
  'Ocurrió un error en el servidor. Volvé a intentar en unos minutos.';
const TIMEOUT_MS = 10_000;

let onUnauthorized: ((startedIn: number) => void) | undefined;
let sessionVersion = 0;

/** La sesión registra cómo reaccionar si la API informa que la sesión venció. */
export function setUnauthorizedHandler(
  handler: ((startedIn: number) => void) | undefined,
) {
  onUnauthorized = handler;
}

/**
 * Versión de la sesión del navegador: cambia con cada login, logout o recarga. Cada pedido
 * recuerda en qué versión empezó, para que un 401 de un pedido anterior no cierre una
 * sesión iniciada después.
 */
export function nextSessionVersion() {
  return ++sessionVersion;
}

export function currentSessionVersion() {
  return sessionVersion;
}

export function toApiError(error: unknown) {
  return error instanceof ApiError
    ? error
    : new ApiError(0, 'Ocurrió un error inesperado. Volvé a intentar.');
}

function readError(status: number, body: unknown) {
  const data =
    typeof body === 'object' && body !== null
      ? (body as Record<string, unknown>)
      : {};
  let message = 'No pudimos completar la operación.';
  if (typeof data.message === 'string') message = data.message;
  else if (status >= 500) message = SERVER_ERROR;
  const code = typeof data.code === 'string' ? data.code : undefined;
  const fields: Record<string, string> = {};
  if (typeof data.fields === 'object' && data.fields !== null) {
    for (const [key, value] of Object.entries(data.fields))
      if (typeof value === 'string') fields[key] = value;
  }
  return new ApiError(status, message, code, fields, data);
}

type RequestOptions = {
  method?: string;
  body?: unknown;
  /** Espera máxima en milisegundos, para subir archivos con mala señal. */
  timeout?: number;
};

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

/** Pedidos a rutas relativas /api; la cookie de sesión la envía el navegador. */
async function send<T>(
  path: string,
  options: RequestOptions,
  read: (response: Response) => Promise<T>,
): Promise<T> {
  const startedIn = sessionVersion;
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options.timeout ?? TIMEOUT_MS,
  );
  try {
    const payload = options.body;
    const isFormData = payload instanceof FormData;
    let body: BodyInit | undefined;
    if (isFormData) body = payload;
    else if (payload !== undefined) body = JSON.stringify(payload);

    const response = await fetch(`/api${path}`, {
      method: options.method ?? 'GET',
      headers:
        payload === undefined || isFormData
          ? undefined
          : { 'Content-Type': 'application/json' },
      body,
      credentials: 'same-origin',
      signal: controller.signal,
    });
    if (!response.ok) {
      const error = readError(response.status, await readJson(response));
      if (error.status === 401 && error.code === 'UNAUTHENTICATED')
        onUnauthorized?.(startedIn);
      throw error;
    }
    const result = await read(response);
    if (controller.signal.aborted) throw new ApiError(0, NETWORK_ERROR);
    return result;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(0, NETWORK_ERROR);
  } finally {
    clearTimeout(timer);
  }
}

export function request<T>(path: string, options: RequestOptions = {}) {
  return send(
    path,
    options,
    async (response) =>
      (response.status === 204 ? undefined : await readJson(response)) as T,
  );
}

export function requestPdf(path: string) {
  return send(path, {}, async (response) => {
    const pdf = await response.blob();
    if (pdf.type !== 'application/pdf' || !pdf.size) {
      throw new ApiError(
        response.status,
        'El servidor no devolvió un PDF válido.',
      );
    }
    return pdf;
  });
}
