import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useMe } from '../../auth/providers/session';
import { useQuery } from '../../../shared/api/useQuery';
import { useSearchDraft } from '../../../shared/lib/useSearchDraft';
import { BackButton } from '../../../shared/ui/BackButton';
import { listProducts, type Product } from '../api/products';
import { ProductDialog } from '../components/ProductForm';
import { ProductQueryError, StockBadge } from '../components/StockBadge';
import { matchesProduct } from '../lib/search';
import {
  quantity,
  shortPesos,
  stockState,
  type StockState,
} from '../lib/stock';
import { PurchaseIcon } from '../../purchases/components/PurchaseIcon';
import { PurchasesNotice } from '../../purchases/components/PurchasesNotice';

const searchLabel = 'Buscar por código, nombre, marca o proveedor';
const stateFilters = { bajo: 'low', sin: 'out' } as const;
type StateFilter = keyof typeof stateFilters;
const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** Valor a último costo de la existencia positiva, en centavos exactos. */
function stockValue(products: Product[]) {
  let total = 0n;
  for (const product of products) {
    if (product.cost === undefined || Number(product.currentStock) <= 0)
      continue;
    const [whole, fraction = ''] = product.cost.split('.');
    const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
    const [units, decimals = ''] = product.currentStock.split('.');
    const milli = BigInt(units) * 1000n + BigInt(decimals.padEnd(3, '0'));
    total += (cents * milli + 500n) / 1000n;
  }
  return total;
}

function topCategories(products: Product[]) {
  const counts = new Map<string, number>();
  for (const { category } of products)
    if (category) counts.set(category, (counts.get(category) ?? 0) + 1);
  return [...counts]
    .sort(([a, first], [b, second]) => second - first || a.localeCompare(b))
    .map(([category]) => category);
}

export function ProductsPage() {
  const me = useMe();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const canCreate = me?.permissions.includes('pricing.manage');
  const canReceive = me?.permissions.includes('inventory.receive');
  const { search } = useLocation();
  const [params, setParams] = useSearchParams();
  const raw = params.get('stock');
  const filter: StateFilter | '' = raw === 'bajo' || raw === 'sin' ? raw : '';
  const category = params.get('categoria') ?? '';
  const query = params.get('q') ?? '';
  const searchText = useSearchDraft(query, (value) => update({ q: value }));
  // El catálogo completo alimenta los indicadores; los filtros se aplican acá.
  const { result, retry } = useQuery(listProducts, '/products');

  function update(
    changes: Partial<Record<'stock' | 'q' | 'categoria', string>>,
  ) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace: true },
    );
  }

  const catalog = result.status === 'success' ? result.data : [];
  const count = (state: StockState) =>
    catalog.filter((product) => stockState(product) === state);
  const low = count('low');
  const out = count('out');
  const categories = topCategories(catalog);
  const priced = catalog.some((product) => product.cost !== undefined);
  const products = catalog.filter(
    (product) =>
      matchesProduct(product, query) &&
      (!filter || stockState(product) === stateFilters[filter]) &&
      (!category || product.category === category),
  );
  const productPath = (product: Product) =>
    `/productos/${encodeURIComponent(product.id)}${search}`;
  const stateOptions = [
    ['', 'Todos'],
    ['bajo', `Bajo mínimo · ${low.length}`],
    ['sin', `Sin stock · ${out.length}`],
  ] as const;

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
            <p className="products-eyebrow">Inventario del taller</p>
            <h1>
              Productos <span className="products-accent">y stock</span>
              <span className="products-accent" aria-hidden="true">
                .
              </span>
            </h1>
          </div>
        </div>
      </header>
      {(canCreate || canReceive) && (
        <div className="products-heading-actions">
          {canReceive && (
            <Link
              className="purchase-button products-invoices"
              to="/productos/facturas"
            >
              <PurchaseIcon name="document" /> Facturas
            </Link>
          )}
          {canCreate && (
            <button
              className="purchase-button products-new"
              type="button"
              aria-haspopup="dialog"
              onClick={() => setCreating(true)}
            >
              <PurchaseIcon name="plus" /> Nuevo producto
            </button>
          )}
          {canReceive && (
            <Link
              className="purchase-strong products-receive"
              to="/productos/facturas/nueva"
            >
              <PurchaseIcon name="upload" /> Cargar factura
            </Link>
          )}
        </div>
      )}
      {canCreate && creating && (
        <ProductDialog
          onDismiss={() => setCreating(false)}
          onSaved={({ id }) =>
            navigate(`/productos/${encodeURIComponent(id)}${search}`)
          }
        />
      )}
      {result.status === 'success' && catalog.length > 0 && (
        <section className="products-kpis" aria-label="Resumen del stock">
          <div className="products-kpi">
            <small>Productos</small>
            <strong>{catalog.length}</strong>
            <span>
              {categories.length
                ? plural(categories.length, 'categoría', 'categorías')
                : 'Sin categorías'}
            </span>
          </div>
          <div className="products-kpi products-kpi-low">
            <small>Bajo mínimo</small>
            <strong>{low.length}</strong>
            <span>
              {low.length
                ? low
                    .slice(0, 2)
                    .map((product) => product.name)
                    .join(', ')
                : 'Nada para reponer'}
            </span>
          </div>
          <div className="products-kpi products-kpi-out">
            <small>Sin stock</small>
            <strong>{out.length}</strong>
            <span>
              {out.length
                ? 'Consumir requiere autorización'
                : 'Todo con existencia'}
            </span>
          </div>
          {priced && (
            <div className="products-kpi products-kpi-dark">
              <small>Valor del stock</small>
              <strong>{shortPesos(stockValue(catalog))}</strong>
              <span>A último costo</span>
            </div>
          )}
        </section>
      )}
      {canReceive && <PurchasesNotice />}
      <div className="products-filters">
        <label className="products-search">
          <PurchaseIcon name="search" />
          <span className="visually-hidden">{searchLabel}</span>
          <input
            type="search"
            placeholder="Código, nombre, marca o proveedor"
            value={searchText.value}
            onChange={(event) => searchText.onChange(event.target.value)}
            maxLength={160}
            autoComplete="off"
          />
        </label>
        <div
          className="purchase-segments"
          role="group"
          aria-label="Filtrar por stock"
        >
          {stateOptions.map(([value, label]) => (
            <button
              type="button"
              key={value}
              aria-pressed={filter === value}
              onClick={() => update({ stock: value })}
            >
              {label}
            </button>
          ))}
        </div>
        {(categories.length > 0 || category) && (
          <label className="products-category">
            <span>Categoría</span>
            <select
              value={category}
              onChange={(event) => update({ categoria: event.target.value })}
            >
              <option value="">Todas</option>
              {category && !categories.includes(category) && (
                <option value={category}>{category}</option>
              )}
              {categories.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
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
                      <th scope="col">Código</th>
                      <th scope="col">Producto</th>
                      <th scope="col">Proveedor</th>
                      <th scope="col" className="product-number">
                        Stock
                      </th>
                      <th scope="col" className="product-number">
                        Mínimo
                      </th>
                      {priced && (
                        <th scope="col" className="product-number">
                          Último costo
                        </th>
                      )}
                      {priced && (
                        <th scope="col" className="product-number">
                          Venta
                        </th>
                      )}
                      <th scope="col">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((product) => (
                      <tr key={product.id}>
                        <td>
                          <Link
                            className="product-code"
                            to={productPath(product)}
                            aria-label={`Ver ${product.name}, ${product.code}`}
                          >
                            {product.code}
                          </Link>
                        </td>
                        <td>
                          <strong>{product.name}</strong>
                          {(product.brand || product.category) && (
                            <span className="product-sub">
                              {[product.category, product.brand]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          )}
                        </td>
                        <td>{product.supplier ?? '—'}</td>
                        <td className="product-number">
                          <strong
                            className={`product-stock-${stockState(product)}`}
                          >
                            {quantity(product.currentStock)}
                          </strong>
                        </td>
                        <td className="product-number">
                          {quantity(product.minimumStock)}
                        </td>
                        {priced && (
                          <td className="product-number">
                            {product.cost === undefined
                              ? '—'
                              : shortPesos(product.cost)}
                          </td>
                        )}
                        {priced && (
                          <td className="product-number">
                            {product.salePrice === undefined
                              ? '—'
                              : shortPesos(product.salePrice)}
                          </td>
                        )}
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
                      to={productPath(product)}
                      aria-label={`${product.name}, ${product.code}`}
                    >
                      <span className="product-card-text">
                        <strong>{product.name}</strong>
                        <span className="product-card-caption">
                          {[product.code, product.category]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                        {stockState(product) !== 'available' && (
                          <StockBadge product={product} />
                        )}
                      </span>
                      <span className="product-card-stock">
                        <strong
                          className={`product-stock-${stockState(product)}`}
                        >
                          {quantity(product.currentStock)}
                        </strong>
                        <span className="product-card-caption">
                          Mín. {quantity(product.minimumStock)}
                        </span>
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
                  ? 'No hay productos bajo el mínimo.'
                  : filter === 'sin'
                    ? 'No hay productos sin stock.'
                    : category
                      ? 'No hay productos en esa categoría.'
                      : 'Todavía no hay productos registrados.'}
            </output>
          ))}
      </div>
    </main>
  );
}
