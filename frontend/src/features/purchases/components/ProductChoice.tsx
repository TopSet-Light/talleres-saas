import { useState } from 'react';
import { useQuery } from '../../../shared/api/useQuery';
import { Field } from '../../../shared/ui/Field';
import { listProducts } from '../../products/api/products';
import { matchesProduct, similarProducts } from '../../products/lib/search';
import { quantity as stock } from '../../products/lib/stock';
import type { ProductRef } from '../api/purchases';

/** Buscador del catálogo completo, con los productos parecidos al renglón primero. */
export function ProductChoice({
  description,
  selected,
  error,
  onSelect,
}: Readonly<{
  description: string;
  selected: ProductRef | null;
  error?: string;
  onSelect: (product: ProductRef) => void;
}>) {
  const [query, setQuery] = useState('');
  const { result, retry } = useQuery(listProducts, '/products');
  const catalog = result.status === 'success' ? result.data : [];
  const found = query.trim()
    ? catalog.filter((product) => matchesProduct(product, query)).slice(0, 8)
    : similarProducts(catalog, description);
  const current = catalog.find(({ id }) => id === selected?.id);
  const options =
    current && !found.includes(current) ? [current, ...found] : found;
  return (
    <div className="purchase-choice">
      <Field
        label="Buscar en tu catálogo"
        name="search"
        type="search"
        placeholder="Código, nombre, marca o proveedor"
        maxLength={160}
        autoComplete="off"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          // Enter busca; el renglón se guarda con su botón.
          if (event.key === 'Enter') event.preventDefault();
        }}
      />
      {result.status === 'loading' && <output>Cargando productos…</output>}
      {result.status === 'error' && (
        <p role="alert">
          {result.message}{' '}
          <button type="button" className="link-button" onClick={retry}>
            Reintentar
          </button>
        </p>
      )}
      {result.status === 'success' &&
        (query.trim() || selected || description.trim()) && (
          <fieldset className="purchase-options">
            <legend>{query.trim() ? 'Resultados' : 'Parecidos'}</legend>
            {options.map((product) => (
              <label key={product.id}>
                <input
                  type="radio"
                  name="product"
                  checked={selected?.id === product.id}
                  onChange={() =>
                    onSelect({
                      id: product.id,
                      code: product.code,
                      name: product.name,
                    })
                  }
                />
                <span>
                  <strong>{product.name}</strong>
                  <small>
                    {product.code} · {stock(product.currentStock)} en stock
                  </small>
                </span>
              </label>
            ))}
            {!options.length && (
              <p>
                {query.trim()
                  ? 'No encontramos productos con esa búsqueda.'
                  : 'Buscá el producto o elegí «Crear nuevo».'}
              </p>
            )}
          </fieldset>
        )}
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}
