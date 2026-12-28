import { useEffect, useReducer, useState } from 'react';
import { toApiError, type ApiError } from '../../../shared/api/http';

const INTERVAL_MS = 3_000;

/** Consulta de nuevo mientras `isActive` lo pida, sin perder lo último que se mostró. */
export function usePolling<T>(
  read: (key: string) => Promise<T>,
  key: string,
  isActive: (data: T) => boolean,
) {
  const [attempt, refresh] = useReducer((current: number) => current + 1, 0);
  const [state, setState] = useState<{ data?: T; error?: ApiError }>({});

  useEffect(() => {
    let current = true;
    let timer: number | undefined;
    async function check() {
      try {
        const data = await read(key);
        if (!current) return;
        setState({ data });
        if (isActive(data)) timer = window.setTimeout(check, INTERVAL_MS);
      } catch (cause) {
        if (!current) return;
        const error = toApiError(cause);
        setState(({ data }) => ({ data, error }));
        // Un corte de señal no detiene la espera; un rechazo de la API, sí.
        if (error.status === 0 || error.status >= 500)
          timer = window.setTimeout(check, INTERVAL_MS);
      }
    }
    void check();
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [read, key, isActive, attempt]);

  return { ...state, refresh };
}
