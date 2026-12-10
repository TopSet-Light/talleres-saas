import { useRef, useState } from 'react';
import { type ApiError, toApiError } from '../../../shared/api/http';

export function useWorkOrderMutation(onPending?: (pending: boolean) => void) {
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError>();

  async function run(operation: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setPending(true);
    onPending?.(true);
    setError(undefined);
    try {
      await operation();
    } catch (cause) {
      setError(toApiError(cause));
    } finally {
      running.current = false;
      setPending(false);
      onPending?.(false);
    }
  }

  return { run, pending, error, clearError: () => setError(undefined) };
}
