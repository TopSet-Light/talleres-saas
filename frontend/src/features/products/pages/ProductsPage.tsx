import { Link, useLocation, useSearchParams } from 'react-router';
import { useMe } from '../../auth/providers/session';
import { useQuery } from '../../../shared/api/useQuery';
import { useSearchDraft } from '../../../shared/lib/useSearchDraft';
import { BackButton } from '../../../shared/ui/BackButton';
import {
  RecordPagination,
  usePageSize,
} from '../../../shared/ui/RecordPagination';
import { listProducts, type Product } from '../api/products';
import { ProductQueryError, StockBadge } from '../components/StockBadge';
import { matchesProduct } from '../lib/search';
import {
  quantity,
  shortPesos,
  stockState,
  type StockState,
} from '../lib/stock';
import { LoadProducts } from '../../purchases/components/LoadProducts';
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
  const canReceive = me?.permissions.includes('inventory.receive');
  const { search } = useLocation();
  const [params, setParams] = useSearchParams();
  const { desktop, limit } = usePageSize(params.get('size'));
  const requestedPage = Number(params.get('page'));
  const raw = params.get('stock');
  const filter: StateFilter | '' = raw === 'bajo' || raw === 'sin' ? raw : '';
  const category = params.get('categoria') ?? '';
  const query = params.get('q') ?? '';
  const searchText = useSearchDraft(query, (value) => update({ q: value }));
  // El catálogo completo alimenta los indicadores; los filtros se aplican acá.
  const { result, retry } = useQuery(listProducts, '/products');

  function update(
    changes: Partial<
      Record<'stock' | 'q' | 'categoria' | 'page' | 'size', string>
    >,
  ) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('page');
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
  const page =
    Number.isSafeInteger(requestedPage) && requestedPage > 1
      ? Math.min(requestedPage, Math.max(1, Math.ceil(products.length / limit)))
      : 1;
  const start = (page - 1) * limit;
  const visible = products.slice(start, start + limit);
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
            <p className="products-eyebrow products-desktop-inline">
              Inventario del taller
            </p>
            <h1>
              Productos
              <span className="products-accent products-desktop-inline">
                {' '}
                y stock
              </span>
              <span
                className="products-accent products-desktop-inline"
                aria-hidden="true"
              >
                .
              </span>
            </h1>
          </div>
        </div>
        {canReceive && (
          <Link
            className="purchase-button products-receipts"
            to="/productos/ingresos"
          >
            <PurchaseIcon name="document" /> Ingresos
          </Link>
        )}
      </header>
      {canReceive && (
        <LoadProducts className="purchase-strong products-receive">
          <PurchaseIcon name="plus" /> Cargar productos
        </LoadProducts>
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
                    {visible.map((product) => (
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
                {visible.map((product) => (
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
              <RecordPagination
                page={page}
                limit={limit}
                total={products.length}
                desktop={desktop}
                count={visible.length}
                singular="producto"
                plural="productos"
                goToPage={(number) =>
                  update({ page: number === 1 ? '' : String(number) })
                }
                onSize={(size) => update({ size })}
              />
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
