import { useId, useState } from 'react';
import type { Product } from '../../products/api/products';
import { matchesProduct } from '../../products/lib/search';
import { quantity } from '../../products/lib/stock';
import { PurchaseIcon } from './PurchaseIcon';

const MAX_RESULTS = 6;

/** Primer paso de la carga: buscar el producto que entró o crearlo. */
export function ProductSearch({
  catalog,
  full,
  onSelect,
  onCreate,
}: Readonly<{
  /** `undefined` mientras se consulta. */
  catalog?: Product[];
  full: boolean;
  onSelect: (product: Product) => void;
  onCreate: (name: string) => void;
}>) {
  const listId = useId();
  const [query, setQuery] = useState('');
  const text = query.trim();
  const found = text
    ? (catalog ?? [])
        .filter((product) => matchesProduct(product, text))
        .slice(0, MAX_RESULTS)
    : [];

  function select(product: Product) {
    setQuery('');
    onSelect(product);
  }

  return (
    <section className="purchase-card" aria-label="Agregar productos">
      <h2>¿Qué producto entró?</h2>
      <div className="purchase-search-row">
        <label className="purchase-search">
          <PurchaseIcon name="search" />
          <span className="visually-hidden">Buscar producto</span>
          <input
            type="search"
            placeholder="Código, nombre o marca"
            maxLength={160}
            autoComplete="off"
            aria-controls={listId}
            disabled={full}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              if (found.length) select(found[0]);
            }}
          />
        </label>
        <button
          type="button"
          className="purchase-button"
          aria-haspopup="dialog"
          disabled={full}
          onClick={() => {
            setQuery('');
            onCreate(found.length ? '' : text);
          }}
        >
          <PurchaseIcon name="plus" /> Crear producto
        </button>
      </div>
      <div id={listId} aria-live="polite">
        {found.length > 0 && (
          <ul className="purchase-results">
            {found.map((product) => (
              <li key={product.id}>
                <button type="button" onClick={() => select(product)}>
                  <span>
                    <strong>{product.name}</strong>
                    <small>
                      {[product.code, product.brand]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </span>
                  <small>{quantity(product.currentStock)} en stock</small>
                </button>
              </li>
            ))}
          </ul>
        )}
        {text && !found.length && (
          <p className="purchase-muted">
            {catalog
              ? 'No está en tu stock. Tocá «Crear producto» para darlo de alta.'
              : 'Cargando productos…'}
          </p>
        )}
      </div>
      {full && (
        <p className="purchase-muted">
          Llegaste al máximo de productos por carga. Confirmala y empezá otra.
        </p>
      )}
    </section>
  );
}
