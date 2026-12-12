import { useEffect, useReducer, useState } from 'react';
import { toApiError } from './http';

export type QueryResult<T> =
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; message: string };

export function useQuery<T>(
  read: (key: string) => Promise<T>,
  key: string | null,
  delay = 0,
) {
  const [attempt, retry] = useReducer((current: number) => current + 1, 0);
  const [completed, setCompleted] = useState<{
    key: string;
    attempt: number;
    result: QueryResult<T>;
  }>();

  useEffect(() => {
    if (key === null) return;
    let current = true;
    const timer = window.setTimeout(async () => {
      try {
        const data = await read(key);
        if (current)
          setCompleted({ key, attempt, result: { status: 'success', data } });
      } catch (error) {
        if (current)
          setCompleted({
            key,
            attempt,
            result: { status: 'error', message: toApiError(error).message },
          });
      }
    }, delay);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [read, key, delay, attempt]);

  const result: QueryResult<T> =
    completed?.key === key && completed.attempt === attempt
      ? completed.result
      : { status: 'loading' };
  return { result, retry };
}
