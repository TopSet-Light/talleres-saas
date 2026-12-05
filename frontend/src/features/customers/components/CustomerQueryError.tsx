import { Alert } from '../../../shared/ui/Alert';

export function CustomerQueryError({
  title,
  message,
  retry,
}: Readonly<{
  title: string;
  message: string;
  retry: () => void;
}>) {
  return (
    <div className="customer-query-error">
      <Alert tone="error">
        <strong>{title}</strong>
        <p>{message}</p>
      </Alert>
      <button className="secondary" type="button" onClick={retry}>
        Reintentar
      </button>
    </div>
  );
}
