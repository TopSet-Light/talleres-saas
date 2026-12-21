import { useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { Alert } from '../../../shared/ui/Alert';
import { BackButton } from '../../../shared/ui/BackButton';
import { useQuery } from '../../../shared/api/useQuery';
import { useMe } from '../../auth/providers/session';
import { pesos } from '../../estimates/lib/format';
import { getProduct, type Product } from '../api/products';
import { ProductDialog } from '../components/ProductForm';
import { recordStockMovement, type StockMovement } from '../api/movements';
import { StockMovementDialog } from '../components/StockMovementDialog';
import { StockHistory } from '../components/StockHistory';
import { units } from '../lib/stock';
import { ProductQueryError, StockBadge } from './ProductsPage';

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

  return (
    <main className="products-page product-detail">
      {!product && (
        <BackButton
          className="products-mobile"
          to={`/productos${search}`}
          label="Volver a productos"
        />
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
                  className="products-mobile"
                  to={`/productos${search}`}
                  label="Volver a productos"
                />
                <div>
                  <span className="products-eyebrow">Inventario</span>
                  <h1>
                    <span className="products-desktop">{product.code} · </span>
                    {product.name}
                  </h1>
                </div>
              </div>
              <p className="products-desktop">
                {product.category && `${product.category} · `}Stock mínimo{' '}
                {units(product.minimumStock)}
              </p>
              <p className="products-mobile">
                {[product.code, product.category].filter(Boolean).join(' · ')}
              </p>
            </header>
            {canEdit && (
              <button
                type="button"
                className="primary product-edit"
                aria-haspopup="dialog"
                onClick={() => setEditing(id)}
              >
                Editar producto
              </button>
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
          <div className="product-detail-columns">
            <section className="products-panel product-data">
              <h2>Datos del producto</h2>
              <dl>
                <div>
                  <dt>Código</dt>
                  <dd>{product.code}</dd>
                </div>
                {(
                  [
                    ['Descripción', product.description],
                    ['Categoría', product.category],
                    ['Marca', product.brand],
                    ['Ubicación', product.location],
                    ['Proveedor', product.supplier],
                  ] as const
                )
                  .filter(([, value]) => value)
                  .map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
              </dl>
            </section>
            <section className="products-panel product-availability">
              <h2 className="products-desktop">Disponibilidad</h2>
              <StockBadge product={product} />
              <dl>
                <div>
                  <dt>Disponible</dt>
                  <dd>{units(product.currentStock)}</dd>
                </div>
                <div>
                  <dt>Stock mínimo</dt>
                  <dd>{units(product.minimumStock)}</dd>
                </div>
                {product.cost !== undefined && (
                  <div>
                    <dt>Costo</dt>
                    <dd>{pesos(product.cost)}</dd>
                  </div>
                )}
                {product.salePrice !== undefined && (
                  <div>
                    <dt>Precio de venta</dt>
                    <dd>{pesos(product.salePrice)}</dd>
                  </div>
                )}
              </dl>
              {(canReceive || canAdjust) && (
                <div className="product-actions">
                  {canReceive && (
                    <button
                      type="button"
                      className="primary"
                      aria-haspopup="dialog"
                      onClick={() =>
                        setMoving({ id: product.id, kind: 'entry' })
                      }
                    >
                      Registrar entrada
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
                </div>
              )}
            </section>
            {canReadHistory && (
              <StockHistory
                key={`${product.id}:${movement?.id ?? ''}`}
                productId={product.id}
              />
            )}
          </div>
        </>
      )}
    </main>
  );
}
