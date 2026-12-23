import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { formatArgentinaDateTime } from '../../../shared/lib/format';
import { Alert } from '../../../shared/ui/Alert';
import { listStockMovements, type StockMovement } from '../api/movements';
import { quantity } from '../lib/stock';

const labels: Record<StockMovement['type'], string> = {
  ENTRY: 'Entrada',
  CONSUMPTION: 'Consumo',
  ADJUSTMENT: 'Ajuste',
  RETURN: 'Devolución',
};

function signed(value: string) {
  return `${value.startsWith('-') ? '−' : '+'}${quantity(value.replace(/^-/, ''))}`;
}

function title({ type, purchase }: StockMovement) {
  if (!purchase) return labels[type];
  return type === 'ENTRY' ? 'Entrada por factura' : 'Anulación de factura';
}

/** Motivo del movimiento o la factura que lo generó. */
function Origin({ movement }: Readonly<{ movement: StockMovement }>) {
  const { purchase } = movement;
  return (
    <>
      {purchase && (
        <span className="product-sub">
          <Link to={`/productos/facturas/${encodeURIComponent(purchase.id)}`}>
            {[purchase.supplierName, purchase.documentNumber]
              .filter(Boolean)
              .join(' · ') || 'Ver factura'}
          </Link>
        </span>
      )}
      {movement.reason && !(purchase && movement.type === 'ENTRY') && (
        <span className="product-sub">{movement.reason}</span>
      )}
      {movement.negativeOverride && (
        <span className="product-sub product-override">
          Stock negativo autorizado: {movement.negativeStockReason}
        </span>
      )}
    </>
  );
}

export function StockHistory({ productId }: Readonly<{ productId: string }>) {
  const [pages, setPages] = useState(['']);
  const read = useCallback(
    (cursor: string) => listStockMovements(productId, cursor),
    [productId],
  );
  const { result, retry } = useQuery(read, pages[pages.length - 1]);
  const next = result.status === 'success' ? result.data.nextCursor : null;
  return (
    <section className="products-panel product-history">
      <h2>Movimientos</h2>
      {result.status === 'loading' && <output>Cargando movimientos…</output>}
      {result.status === 'error' && (
        <Alert tone="error">
          <p>{result.message}</p>
          <button type="button" className="secondary" onClick={retry}>
            Reintentar
          </button>
        </Alert>
      )}
      {result.status === 'success' &&
        (result.data.items.length ? (
          <ul className="product-movements" aria-label="Movimientos de stock">
            {result.data.items.map((movement) => (
              <li key={movement.id}>
                <b
                  className={
                    movement.quantity.startsWith('-')
                      ? 'product-delta'
                      : 'product-delta product-delta-in'
                  }
                >
                  {signed(movement.quantity)}
                </b>
                <span>
                  <strong>{title(movement)}</strong>
                  <span className="product-sub">
                    <time dateTime={movement.createdAt}>
                      {formatArgentinaDateTime(movement.createdAt)}
                    </time>{' '}
                    · {movement.user.name}
                    {movement.workOrder && (
                      <>
                        {' · '}
                        <Link
                          to={`/ordenes/${encodeURIComponent(movement.workOrder.id)}`}
                        >
                          {movement.workOrder.number}
                        </Link>
                      </>
                    )}
                  </span>
                  <Origin movement={movement} />
                </span>
                <span className="product-balance">
                  Saldo {quantity(movement.balanceAfter)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="product-muted">
            Todavía no hay movimientos registrados.
          </p>
        ))}
      {(pages.length > 1 || next) && (
        <div className="product-actions">
          <button
            className="secondary"
            type="button"
            disabled={pages.length === 1}
            onClick={() => setPages((previous) => previous.slice(0, -1))}
          >
            Anteriores
          </button>
          <button
            className="secondary"
            type="button"
            disabled={!next}
            onClick={() => {
              if (next) setPages((previous) => [...previous, next]);
            }}
          >
            Siguientes
          </button>
        </div>
      )}
    </section>
  );
}
