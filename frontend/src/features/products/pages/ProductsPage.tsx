import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useMe } from '../../auth/providers/session';
import { useQuery } from '../../../shared/api/useQuery';
import { useSearchDraft } from '../../../shared/lib/useSearchDraft';
import { BackButton } from '../../../shared/ui/BackButton';
import { pesos } from '../../estimates/lib/format';
import { listProducts, type Product } from '../api/products';
import { ProductDialog } from '../components/ProductForm';
import { ProductQueryError, StockBadge } from '../components/StockBadge';
import { quantity, stockState, type StockState } from '../lib/stock';

const searchLabel = 'Buscar por código, nombre, marca o proveedor';
const stateFilters = { bajo: 'low', sin: 'out' } as const;
type StateFilter = keyof typeof stateFilters;
const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

// Búsqueda sin distinguir mayúsculas ni tildes, sobre el catálogo ya cargado.
const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

function matches(product: Product, query: string) {
  const text = normalize(query.trim());
  return (
    !text ||
    [
      product.code,
      product.name,
      product.category,
      product.brand,
      product.supplier,
      product.description,
    ].some((value) => value && normalize(value).includes(text))
  );
}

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

function Usage({ product }: Readonly<{ product: Product }>) {
  const usage = product.usage30Days;
  if (!usage || usage.workOrders === 0)
    return <span className="product-muted">Sin uso</span>;
  return (
    <>
      {quantity(usage.quantity)} en {plural(usage.workOrders, 'OT', 'OT')}
    </>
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
  const showUsage = catalog.some((product) => product.usage30Days);
  const products = catalog.filter(
    (product) =>
      matches(product, query) &&
      (!filter || stockState(product) === stateFilters[filter]) &&
      (!category || product.category === category),
  );
  const productPath = (product: Product) =>
    `/productos/${encodeURIComponent(product.id)}${search}`;
  const chips: ReadonlyArray<
    readonly [string, string, 'stock' | 'categoria', string]
  > = [
    ['todos', 'Todos', 'stock', ''],
    ['bajo', `Bajo mínimo · ${low.length}`, 'stock', 'bajo'],
    ['sin', `Sin stock · ${out.length}`, 'stock', 'sin'],
    ...categories
      .slice(0, 4)
      .map(
        (name) =>
          [`c:${name}`, name, 'categoria', name] as [
            string,
            string,
            'categoria',
            string,
          ],
      ),
  ];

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
            {result.status === 'success' && (
              <p className="products-eyebrow">
                {plural(catalog.length, 'producto', 'productos')} · {low.length}{' '}
                bajo mínimo · {out.length} sin stock
              </p>
            )}
            <h1>
              Productos <span className="products-accent">y stock</span>
              <span aria-hidden="true">.</span>
            </h1>
          </div>
        </div>
      </header>
      <div className="products-heading-actions">
        <label className="products-search">
          <span aria-hidden="true">⌕</span>
          <span className="visually-hidden">{searchLabel}</span>
          <input
            type="search"
            placeholder="Código, nombre o proveedor"
            value={searchText.value}
            onChange={(event) => searchText.onChange(event.target.value)}
            maxLength={160}
            autoComplete="off"
          />
        </label>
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
      </div>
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
              <strong>{pesos(stockValue(catalog))}</strong>
              <span>A último costo</span>
            </div>
          )}
        </section>
      )}
      <div
        className="products-chips"
        role="group"
        aria-label="Filtrar productos"
      >
        {chips.map(([key, label, name, value]) => (
          <button
            type="button"
            key={key}
            aria-pressed={
              key === 'todos'
                ? !filter && !category
                : name === 'stock'
                  ? filter === value
                  : category === value
            }
            onClick={() => {
              if (key === 'todos') update({ stock: '', categoria: '' });
              else
                update({
                  [name]:
                    name === 'categoria' && category === value ? '' : value,
                });
            }}
          >
            {label}
          </button>
        ))}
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
                      <th scope="col">Proveedor habitual</th>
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
                      {showUsage && <th scope="col">Uso 30 días</th>}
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
                          <strong>{quantity(product.currentStock)}</strong>
                        </td>
                        <td className="product-number">
                          {quantity(product.minimumStock)}
                        </td>
                        {priced && (
                          <td className="product-number">
                            {product.cost === undefined
                              ? '—'
                              : pesos(product.cost)}
                          </td>
                        )}
                        {showUsage && (
                          <td>
                            <Usage product={product} />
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
                    <Link to={productPath(product)}>
                      <span className="product-card-top">
                        <span className="product-code">{product.code}</span>
                        <StockBadge product={product} />
                      </span>
                      <strong>{product.name}</strong>
                      <span className="product-card-caption">
                        {[
                          product.brand,
                          `${quantity(product.currentStock)} ${
                            Number(product.currentStock) === 1
                              ? 'disponible'
                              : 'disponibles'
                          }`,
                          `mínimo ${quantity(product.minimumStock)}`,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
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
