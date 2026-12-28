import { Link } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert } from '../../../shared/ui/Alert';
import { statusLabels } from '../../work-orders/lib/status';
import { listProductWorkOrders } from '../api/products';
import { quantity } from '../lib/stock';

/** TS-76 · «Usado en órdenes» de la ficha: consumo neto por OT, la más reciente primero. */
export function ProductWorkOrders({
  productId,
}: Readonly<{ productId: string }>) {
  const { result, retry } = useQuery(listProductWorkOrders, productId);
  return (
    <section className="products-panel product-orders">
      <h2>Usado en órdenes</h2>
      {result.status === 'loading' && <output>Cargando órdenes…</output>}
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
          <ul className="product-order-list">
            {result.data.items.map((order) => {
              const vehicle = [
                order.vehicle.brand,
                order.vehicle.model,
                order.vehicle.year,
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <li key={order.id}>
                  <Link to={`/ordenes/${encodeURIComponent(order.id)}`}>
                    {order.vehicle.plate && (
                      <span className="product-plate">
                        {order.vehicle.plate}
                      </span>
                    )}
                    <span className="product-order-text">
                      <strong>{order.number}</strong>
                      <span className="product-sub">
                        {[vehicle, `${quantity(order.quantity)} usado`]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <span className="product-order-status">
                      {statusLabels[order.status]}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="product-muted">
            Todavía no se usó en órdenes de trabajo.
          </p>
        ))}
      {result.status === 'success' && result.data.truncated && (
        <p className="product-muted">
          Se muestran las 20 órdenes más recientes.
        </p>
      )}
    </section>
  );
}
