import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useMe } from '../../auth/providers/session';
import { useQuery } from '../../../shared/api/useQuery';
import { useSearchDraft } from '../../../shared/lib/useSearchDraft';
import { Alert } from '../../../shared/ui/Alert';
import { BackButton } from '../../../shared/ui/BackButton';
import { listProducts, type Product } from '../api/products';
import { ProductDialog } from '../components/ProductForm';
import { units } from '../lib/stock';

const searchLabel = 'Buscar por código, nombre o categoría';
const filters = {
  todos: 'Todos',
  bajo: 'Stock bajo',
  disponible: 'Disponible',
} as const;
type Filter = keyof typeof filters;

export function stockIsLow(product: Product) {
  // La API acota ambas cantidades a nueve enteros y tres decimales.
  return Number(product.currentStock) <= Number(product.minimumStock);
}

export function StockBadge({ product }: Readonly<{ product: Product }>) {
  const low = stockIsLow(product);
  return (
    <span
      className={`product-badge ${low ? 'product-badge-low' : 'product-badge-available'}`}
    >
      {low ? 'Stock bajo' : 'Disponible'}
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

export function ProductsPage() {
  const me = useMe();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const canCreate = me?.permissions.includes('pricing.manage');
  const { search } = useLocation();
  const [params, setParams] = useSearchParams();
  const raw = params.get('stock');
  const filter = raw === 'bajo' || raw === 'disponible' ? raw : 'todos';
  const query = params.get('q') ?? '';
  const searchText = useSearchDraft(query, (value) => update('q', value));
  const path = filter === 'bajo' ? '/products/low-stock' : '/products';
  const { result, retry } = useQuery(
    listProducts,
    query.trim() ? `${path}?q=${encodeURIComponent(query.trim())}` : path,
    250,
  );

  function update(key: 'stock' | 'q', value: string) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (!value || (key === 'stock' && value === 'todos')) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );
  }

  const products =
    result.status === 'success'
      ? result.data.filter(
          (product) => filter !== 'disponible' || !stockIsLow(product),
        )
      : [];

  return (
    <main className="products-page products-list">
      <header className="products-heading">
        <div className="heading-with-back">
          <BackButton
            className="products-mobile"
            to="/mas"
            label="Volver al menú"
          />
          <div>
            <span className="products-eyebrow">Inventario</span>
            <h1>Productos y stock</h1>
          </div>
        </div>
        <p className="products-desktop">
          Buscá por código, nombre o categoría.
        </p>
        <p className="products-mobile">Catálogo y disponibilidad del taller.</p>
      </header>
      {canCreate && (
        <button
          className="products-new primary"
          type="button"
          aria-haspopup="dialog"
          onClick={() => setCreating(true)}
        >
          + Nuevo producto
        </button>
      )}
      {canCreate && creating && (
        <ProductDialog
          onDismiss={() => setCreating(false)}
          onSaved={({ id }) =>
            navigate(`/productos/${encodeURIComponent(id)}${search}`)
          }
        />
      )}
      <div className="products-filters">
        <label className="products-search">
          <span aria-hidden="true">⌕</span>
          <span className="visually-hidden">{searchLabel}</span>
          <input
            type="search"
            placeholder={searchLabel}
            value={searchText.value}
            onChange={(event) => searchText.onChange(event.target.value)}
            maxLength={160}
            autoComplete="off"
          />
        </label>
        <label className="products-filter-select products-desktop">
          <span className="visually-hidden">Estado de stock</span>
          <select
            value={filter}
            onChange={(event) => update('stock', event.target.value)}
          >
            {Object.entries(filters).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div
          className="products-filter-buttons products-mobile"
          aria-label="Estado de stock"
        >
          {(Object.keys(filters) as Filter[]).map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={filter === value}
              onClick={() => update('stock', value)}
            >
              {filters[value]}
            </button>
          ))}
        </div>
      </div>
      <div className="products-results">
        {result.status === 'loading' && <output>Cargando productos…</output>}
        {result.status === 'error' && (
          <ProductQueryError
            message={`No pudimos consultar el catálogo. ${result.message}`}
            retry={retry}
          />
        )}
        {result.status === 'success' &&
          (products.length ? (
            <>
              <div className="products-table-panel products-desktop">
                <table aria-label="Catálogo de productos">
                  <thead>
                    <tr>
                      {[
                        'SKU',
                        'Producto',
                        'Categoría',
                        'Disponible',
                        'Estado',
                      ].map((heading) => (
                        <th key={heading} scope="col">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((product) => (
                      <tr key={product.id}>
                        <td>
                          <Link
                            to={`/productos/${encodeURIComponent(product.id)}${search}`}
                            aria-label={`Ver ${product.name}, ${product.code}`}
                          >
                            {product.code}
                          </Link>
                        </td>
                        <td>{product.name}</td>
                        <td>{product.category ?? '—'}</td>
                        <td>{units(product.currentStock)}</td>
                        <td>
                          <StockBadge product={product} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="products-cards products-mobile">
                {products.map((product) => (
                  <li key={product.id}>
                    <Link
                      to={`/productos/${encodeURIComponent(product.id)}${search}`}
                    >
                      <span className="product-card-code">{product.code}</span>
                      <strong>{product.name}</strong>
                      <span className="product-card-caption">
                        {product.category && `${product.category} · `}
                        {units(product.currentStock)}{' '}
                        {Number(product.currentStock) === 1
                          ? 'disponible'
                          : 'disponibles'}
                      </span>
                      {stockIsLow(product) && <StockBadge product={product} />}
                      <span className="product-card-chevron" aria-hidden="true">
                        ›
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <output className="products-empty">
              {query.trim()
                ? 'No encontramos productos que coincidan con la búsqueda.'
                : filter === 'bajo'
                  ? 'No hay productos con stock bajo.'
                  : filter === 'disponible'
                    ? 'No hay productos con stock disponible.'
                    : 'Todavía no hay productos registrados.'}
            </output>
          ))}
      </div>
    </main>
  );
}
