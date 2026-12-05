import { Alert } from '../../../shared/ui/Alert';

export function VehicleQueryError({
  title,
  message,
  retry,
}: Readonly<{
  title: string;
  message: string;
  retry: () => void;
}>) {
  return (
    <div className="vehicle-query-error">
      <Alert tone="error">
        <strong>{title}</strong>
        <p>{message}</p>
      </Alert>
      <button type="button" className="secondary" onClick={retry}>
        Reintentar
      </button>
    </div>
  );
}
