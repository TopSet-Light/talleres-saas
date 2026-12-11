import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { useMe } from '../../auth/providers/session';
import { pesos } from '../../estimates/lib/format';
import { getProduct, type Product } from '../api/products';
import { ProductDialog } from '../components/ProductForm';
import { ProductQueryError, StockBadge, units } from './ProductsPage';

export function ProductPage() {
  const { id = '' } = useParams();
  const { search } = useLocation();
  const me = useMe();
  const canEdit = me?.permissions.includes('pricing.manage');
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
      <Link className="products-back" to={`/productos${search}`}>
        ‹ Productos
      </Link>
      {result.status === 'loading' && <output>Cargando producto…</output>}
      {result.status === 'error' && (
        <ProductQueryError message={result.message} retry={retry} />
      )}
      {product && (
        <>
          <div className="product-detail-heading">
            <header className="products-heading">
              <span className="products-eyebrow">Inventario</span>
              <h1>
                <span className="products-desktop">{product.code} · </span>
                {product.name}
              </h1>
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
            </section>
          </div>
        </>
      )}
    </main>
  );
}
