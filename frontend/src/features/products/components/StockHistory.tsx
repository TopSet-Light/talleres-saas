import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { formatArgentinaDateTime } from '../../../shared/lib/format';
import { Alert } from '../../../shared/ui/Alert';
import { listStockMovements, type StockMovement } from '../api/movements';
import { quantity } from '../lib/stock';

const labels: Record<StockMovement['type'], string> = {
  ENTRY: 'Entrada de stock',
  CONSUMPTION: 'Consumo en orden',
  ADJUSTMENT: 'Ajuste de stock',
  RETURN: 'Devolución de consumo',
};

function signed(value: string) {
  return `${value.startsWith('-') ? '−' : '+'}${quantity(value.replace(/^-/, ''))}`;
}

/** Origen del movimiento: la OT que lo generó o el motivo informado. */
function Origin({ movement }: Readonly<{ movement: StockMovement }>) {
  return (
    <>
      {movement.workOrder && (
        <Link to={`/ordenes/${encodeURIComponent(movement.workOrder.id)}`}>
          {movement.workOrder.number}
        </Link>
      )}
      {movement.reason && (
        <span className="product-sub">
          {movement.type === 'ADJUSTMENT' ? 'Motivo: ' : ''}«{movement.reason}»
        </span>
      )}
      {movement.negativeOverride && (
        <span className="product-sub product-override">
          Sin stock autorizado · {movement.negativeStockReason}
        </span>
      )}
      {!movement.workOrder &&
        !movement.reason &&
        !movement.negativeOverride && <span className="product-muted">—</span>}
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
          <table
            className="product-movements"
            aria-label="Movimientos de stock"
          >
            <thead>
              <tr>
                <th scope="col" className="product-number">
                  Cant.
                </th>
                <th scope="col">Movimiento</th>
                <th scope="col">Origen</th>
                <th scope="col">Fecha y usuario</th>
              </tr>
            </thead>
            <tbody>
              {result.data.items.map((movement) => (
                <tr key={movement.id}>
                  <td
                    className={`product-number product-delta ${
                      movement.quantity.startsWith('-')
                        ? 'product-delta-out'
                        : 'product-delta-in'
                    }`}
                  >
                    {signed(movement.quantity)}
                  </td>
                  <td>
                    <strong>{labels[movement.type]}</strong>
                    <span className="product-sub">
                      Saldo {quantity(movement.balanceAfter)}
                    </span>
                  </td>
                  <td>
                    <Origin movement={movement} />
                  </td>
                  <td>
                    <time dateTime={movement.createdAt}>
                      {formatArgentinaDateTime(movement.createdAt)}
                    </time>
                    <span className="product-sub">{movement.user.name}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
