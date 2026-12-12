import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { formatArgentinaDateTime } from '../../../shared/lib/format';
import { Alert } from '../../../shared/ui/Alert';
import { listStockMovements } from '../api/movements';
import { units } from '../lib/stock';

const labels = {
  ENTRY: 'Entrada',
  CONSUMPTION: 'Consumo',
  ADJUSTMENT: 'Ajuste',
  RETURN: 'Devolución',
};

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
          <ul className="product-movements">
            {result.data.items.map((movement) => (
              <li key={movement.id}>
                <strong>
                  {movement.quantity.startsWith('-') ? '' : '+'}
                  {units(movement.quantity)} · {labels[movement.type]}
                </strong>
                <p>
                  <time dateTime={movement.createdAt}>
                    {formatArgentinaDateTime(movement.createdAt)}
                  </time>
                  {' · '}
                  {movement.user.name}
                  {movement.workOrder && (
                    <>
                      {' '}
                      ·{' '}
                      <Link
                        to={`/ordenes/${encodeURIComponent(movement.workOrder.id)}`}
                      >
                        {movement.workOrder.number}
                      </Link>
                    </>
                  )}
                </p>
                {movement.reason && <p>{movement.reason}</p>}
                {movement.negativeOverride && (
                  <p>
                    Stock negativo autorizado · {movement.negativeStockReason}
                  </p>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p>Todavía no hay movimientos registrados.</p>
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
