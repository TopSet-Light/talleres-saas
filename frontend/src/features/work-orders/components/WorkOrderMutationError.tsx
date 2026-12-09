import type { ApiError } from '../../../shared/api/http';
import { Alert } from '../../../shared/ui/Alert';

export function WorkOrderMutationError({
  error,
}: Readonly<{ error?: ApiError }>) {
  if (!error) return null;
  return (
    <Alert tone="error">
      {error.message}
      {Object.entries(error.fields).map(([field, message]) => (
        <div key={field}>{message}</div>
      ))}
    </Alert>
  );
}
