import { request } from '../../../shared/api/http';

export type StockMovement = {
  id: string;
  productId: string;
  type: 'ENTRY' | 'CONSUMPTION' | 'ADJUSTMENT' | 'RETURN';
  quantity: string;
  balanceAfter: string;
  reason: string | null;
  negativeStockReason: string | null;
  negativeOverride: boolean;
  workOrder: { id: string; number: string } | null;
  workOrderItemId: string | null;
  /** TS-76 · Factura o remito que originó la entrada o su anulación. */
  purchase?: {
    id: string;
    supplierName: string | null;
    documentNumber: string | null;
  } | null;
  originalMovementId: string | null;
  createdAt: string;
  user: { id: string; name: string };
};

export type MovementInput = {
  quantity: string;
  reason?: string;
  negativeStockReason?: string;
};

export type MovementPage = {
  items: StockMovement[];
  nextCursor: string | null;
};

export function listStockMovements(productId: string, before?: string) {
  const query = before ? `?before=${encodeURIComponent(before)}` : '';
  return request<MovementPage>(
    `/products/${encodeURIComponent(productId)}/movements${query}`,
  );
}

export function recordStockMovement(
  id: string,
  kind: 'entry' | 'adjustment',
  body: MovementInput & { operationId: string },
) {
  return request<StockMovement>(
    `/products/${encodeURIComponent(id)}/${kind === 'entry' ? 'stock-entries' : 'stock-adjustments'}`,
    { method: 'POST', body },
  );
}
