import { Alert } from '../../../shared/ui/Alert';
import { stockState, stockStateLabels } from '../lib/stock';

export function StockBadge({
  product,
}: Readonly<{ product: { currentStock: string; minimumStock: string } }>) {
  const state = stockState(product);
  return (
    <span className={`product-badge product-badge-${state}`}>
      {stockStateLabels[state]}
    </span>
  );
}

export function ProductQueryError({
  message,
  retry,
}: Readonly<{ message: string; retry: () => void }>) {
  return (
    <Alert tone="error">
      <p>{message}</p>
      <button type="button" className="secondary" onClick={retry}>
        Reintentar
      </button>
    </Alert>
  );
}
