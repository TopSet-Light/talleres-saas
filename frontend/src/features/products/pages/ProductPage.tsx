import { useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { Alert } from '../../../shared/ui/Alert';
import { BackButton } from '../../../shared/ui/BackButton';
import { useQuery } from '../../../shared/api/useQuery';
import { useMe } from '../../auth/providers/session';
import { getProduct, type Product } from '../api/products';
import { ProductDialog } from '../components/ProductForm';
import { recordStockMovement, type StockMovement } from '../api/movements';
import { StockMovementDialog } from '../components/StockMovementDialog';
import { StockHistory } from '../components/StockHistory';
import { ProductWorkOrders } from '../components/ProductWorkOrders';
import { ProductQueryError } from '../components/StockBadge';
import {
  missingStock,
  quantity,
  shortPesos,
  splitTitle,
  stockState,
  stockStateLabels,
  units,
} from '../lib/stock';

/** Recargo sobre el costo, como lo calcula el taller: (venta − costo) / costo. */
function markup(cost: string, salePrice: string) {
  const base = Number(cost);
  if (!(base > 0)) return undefined;
  return Math.round(((Number(salePrice) - base) / base) * 100);
}
export function ProductPage() {
  const { id = '' } = useParams();
  const { search } = useLocation();
  const me = useMe();
  const canEdit = me?.permissions.includes('pricing.manage');
  const canReceive = me?.permissions.includes('inventory.receive');
  const canAdjust = me?.permissions.includes('inventory.adjust');
  const canReadHistory = me?.permissions.includes('inventory.read');
  const canAllowNegative = me?.permissions.includes('inventory.allowNegative');
  const operations = useRef(new Map<string, string>());
  const [moving, setMoving] = useState<{
    id: string;
    kind: 'entry' | 'adjustment';
  }>();
  const [movement, setMovement] = useState<StockMovement>();
  const [editing, setEditing] = useState<string>();
  const [saved, setSaved] = useState<{ id: string; product: Product }>();
  const { result, retry } = useQuery(getProduct, id);
  const product =
    saved?.id === id
      ? saved.product
      : result.status === 'success'
        ? result.data
        : null;

  const [title, accent] = splitTitle(product?.name ?? '');

  return (
    <main className="products-page product-detail">
      {!product && (
        <BackButton to={`/productos${search}`} label="Volver a productos" />
      )}
      {result.status === 'loading' && <output>Cargando producto…</output>}
      {result.status === 'error' && (
        <ProductQueryError message={result.message} retry={retry} />
      )}
      {product && (
        <>
          <div className="product-detail-heading">
            <header className="products-heading">
              <div className="heading-with-back">
                <BackButton
                  to={`/productos${search}`}
                  label="Volver a productos"
                />
                <div>
                  <p className="products-eyebrow">
                    {[product.code, product.category]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <h1>
                    {title}
                    {accent && (
                      <>
                        {' '}
                        <span className="products-accent">{accent}</span>
                      </>
                    )}
                    <span className="products-accent" aria-hidden="true">
                      .
                    </span>
                  </h1>
                </div>
              </div>
            </header>
            {(canAdjust || canEdit || canReceive) && (
              <div className="product-heading-actions">
                {canEdit && (
                  <button
                    type="button"
                    className="secondary product-edit"
                    aria-haspopup="dialog"
                    onClick={() => setEditing(id)}
                  >
                    Editar producto
                  </button>
                )}
                {canAdjust && (
                  <button
                    type="button"
                    className="secondary"
                    aria-haspopup="dialog"
                    onClick={() =>
                      setMoving({ id: product.id, kind: 'adjustment' })
                    }
                  >
                    Ajustar stock
                  </button>
                )}
                {canReceive && (
                  <button
                    type="button"
                    className="primary"
                    aria-haspopup="dialog"
                    onClick={() => setMoving({ id: product.id, kind: 'entry' })}
                  >
                    Registrar entrada
                  </button>
                )}
              </div>
            )}
          </div>
          {canEdit && editing === id && (
            <ProductDialog
              initial={product}
              onDismiss={() => setEditing(undefined)}
              onSaved={(updated) => {
                setSaved({ id, product: updated });
                setEditing(undefined);
              }}
            />
          )}
          {movement?.productId === product.id && (
            <Alert tone="success">
              {movement.type === 'ENTRY'
                ? 'Entrada registrada.'
                : 'Ajuste registrado.'}{' '}
              Existencia confirmada: {units(movement.balanceAfter)}.
            </Alert>
          )}
          {moving?.id === product.id &&
            (moving.kind === 'entry' ? canReceive : canAdjust) && (
              <StockMovementDialog
                kind={moving.kind}
                scope={`${product.id}:${moving.kind}`}
                operations={operations}
                canAllowNegative={canAllowNegative}
                onDismiss={() => setMoving(undefined)}
                submit={(body) =>
                  recordStockMovement(product.id, moving.kind, body)
                }
                onSaved={(updated) => {
                  setSaved({
                    id,
                    product: { ...product, currentStock: updated.balanceAfter },
                  });
                  setMovement(updated);
                  setMoving(undefined);
                }}
              >
                <p>Existencia actual: {units(product.currentStock)}.</p>
              </StockMovementDialog>
            )}
          <ProductIndicators product={product} />
          <div className="product-detail-columns">
            {canReadHistory && (
              <StockHistory
                key={`${product.id}:${movement?.id ?? ''}`}
                productId={product.id}
              />
            )}
            <div className="product-detail-side">
              <ProductData product={product} />
              {canReadHistory && <ProductWorkOrders productId={product.id} />}
            </div>
          </div>
        </>
      )}
    </main>
  );
}

function ProductIndicators({ product }: Readonly<{ product: Product }>) {
  const missing = missingStock(product);
  const margin =
    product.cost !== undefined && product.salePrice !== undefined
      ? markup(product.cost, product.salePrice)
      : undefined;
  return (
    <section className="products-kpis product-kpis" aria-label="Disponibilidad">
      <div className="products-kpi products-kpi-dark">
        <small>Stock disponible</small>
        <strong>{units(product.currentStock)}</strong>
        <span>{stockStateLabels[stockState(product)]}</span>
      </div>
      <div className={`products-kpi ${missing ? 'products-kpi-low' : ''}`}>
        <small>Mínimo</small>
        <strong>{quantity(product.minimumStock)}</strong>
        <span>
          {missing
            ? `Comprá al menos ${quantity(missing)}`
            : 'Stock suficiente'}
        </span>
      </div>
      {product.cost !== undefined && (
        <div className="products-kpi">
          <small>Último costo</small>
          <strong>{shortPesos(product.cost)}</strong>
          <span>{product.supplier ?? 'Sin proveedor habitual'}</span>
        </div>
      )}
      {product.salePrice !== undefined && (
        <div className="products-kpi">
          <small>Precio de venta</small>
          <strong>{shortPesos(product.salePrice)}</strong>
          <span>
            {margin === undefined
              ? 'Sin costo cargado'
              : `${margin} % sobre el costo`}
          </span>
        </div>
      )}
    </section>
  );
}

function ProductData({ product }: Readonly<{ product: Product }>) {
  const rows = (
    [
      ['Código', product.code],
      ['Categoría', product.category],
      ['Marca', product.brand],
      ['Ubicación', product.location],
      ['Proveedor', product.supplier],
      ['Descripción', product.description],
    ] as const
  ).filter(([, value]) => value);
  return (
    <section className="products-panel product-data">
      <h2>Datos del producto</h2>
      <dl>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
