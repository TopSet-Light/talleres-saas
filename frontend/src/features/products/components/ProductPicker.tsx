import { useId, useState } from 'react';
import { useQuery } from '../../../shared/api/useQuery';
import { searchProducts, type Product } from '../api/products';
import { quantity } from '../lib/stock';
import { StockBadge } from './StockBadge';
import '../styles/product-picker.css';

const available = (product: Product) =>
  `${quantity(product.currentStock)} ${
    Number(product.currentStock) === 1 ? 'disponible' : 'disponibles'
  }`;

/**
 * TS-76 · Elegir un repuesto del catálogo con el stock a la vista, como en
 * «OT · Agregar repuesto del catálogo» del artifact (F en escritorio, J en móvil).
 */
export function ProductPicker({
  selected,
  onSelect,
  error,
  disabled,
}: Readonly<{
  selected?: Product;
  onSelect: (product: Product) => void;
  error?: string;
  disabled?: boolean;
}>) {
  const id = useId();
  const [text, setText] = useState('');
  const term = text.trim();
  const { result, retry } = useQuery(searchProducts, term || null, 250);
  const options =
    result.status === 'success' && term ? result.data.slice(0, 8) : [];
  const shown =
    selected && !options.some(({ id }) => id === selected.id)
      ? [selected, ...options]
      : options;

  return (
    <div className="product-picker">
      <label htmlFor={`${id}-search`}>Repuesto del catálogo</label>
      <input
        id={`${id}-search`}
        type="search"
        placeholder="Buscá por código, nombre o marca"
        value={text}
        disabled={disabled}
        maxLength={160}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => setText(event.target.value)}
      />
      {term && result.status === 'loading' && (
        <output className="product-picker-note">Buscando repuestos…</output>
      )}
      {term && result.status === 'error' && (
        <p className="product-picker-note" role="alert">
          {result.message}{' '}
          <button type="button" className="link-button" onClick={retry}>
            Reintentar
          </button>
        </p>
      )}
      {term && result.status === 'success' && options.length === 0 && (
        <p className="product-picker-note">
          No encontramos repuestos con esa búsqueda.
        </p>
      )}
      {shown.length > 0 && (
        <ul
          className="product-picker-options"
          aria-label="Repuestos encontrados"
        >
          {shown.map((product) => (
            <li key={product.id}>
              <button
                type="button"
                aria-pressed={selected?.id === product.id}
                disabled={disabled}
                aria-label={`${product.code} · ${product.name} · ${available(product)}`}
                onClick={() => onSelect(product)}
              >
                <span className="product-code">{product.code}</span>
                <span className="product-picker-name">
                  <strong>{product.name}</strong>
                  <span>
                    {[product.brand, available(product)]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <StockBadge product={product} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p id={`${id}-error`} className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}
