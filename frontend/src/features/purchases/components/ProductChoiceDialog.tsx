import { useState, type FormEvent } from 'react';
import { Field } from '../../../shared/ui/Field';
import { Modal } from '../../../shared/ui/Modal';
import type { Product } from '../../products/api/products';
import { matchesProduct, similarProducts } from '../../products/lib/search';
import { quantity } from '../../products/lib/stock';
import type { ProductRef } from '../api/purchases';
import { lineName, type DraftLine } from '../lib/draft';

/** Qué producto del stock es un renglón de la factura, o si no suma. */
export function ProductChoiceDialog({
  line,
  catalog,
  onSelect,
  onCreate,
  onIgnore,
  onRemove,
  onDismiss,
}: Readonly<{
  line: DraftLine;
  catalog: Product[];
  onSelect: (product: ProductRef) => void;
  onCreate: () => void;
  onIgnore: () => void;
  onRemove: () => void;
  onDismiss: () => void;
}>) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ProductRef | null>(line.product);
  const text = query.trim();
  const found = text
    ? catalog.filter((product) => matchesProduct(product, text)).slice(0, 8)
    : similarProducts(catalog, line.description).map(({ product }) => product);
  const current = catalog.find(({ id }) => id === selected?.id);
  const options =
    current && !found.includes(current) ? [current, ...found] : found;

  function save(event: FormEvent) {
    event.preventDefault();
    if (selected) onSelect(selected);
  }

  return (
    <Modal
      eyebrow={lineName(line)}
      title="Elegir producto"
      busy={false}
      onDismiss={onDismiss}
    >
      <form className="purchase-dialog-form" onSubmit={save} noValidate>
        <Field
          label="Buscar en tu stock"
          name="search"
          type="search"
          placeholder="Código, nombre o marca"
          maxLength={160}
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            // Enter busca; el producto se elige con su botón.
            if (event.key === 'Enter') event.preventDefault();
          }}
        />
        <fieldset className="purchase-options">
          <legend>{text ? 'Resultados' : 'Parecidos'}</legend>
          {options.map(({ id, code, name, currentStock }) => (
            <label key={id}>
              <input
                type="radio"
                name="product"
                checked={selected?.id === id}
                onChange={() => setSelected({ id, code, name })}
              />
              <span>
                <strong>{name}</strong>
                <small>
                  {code} · {quantity(currentStock)} en stock
                </small>
              </span>
            </label>
          ))}
          {!options.length && (
            <p className="purchase-muted">
              {text
                ? 'No encontramos productos con esa búsqueda.'
                : 'No hay productos parecidos. Buscalo o crealo.'}
            </p>
          )}
        </fieldset>
        {line.code && (
          <p className="purchase-muted">
            La próxima vez te sugerimos este producto para el código {line.code}
            .
          </p>
        )}
        <div className="purchase-answers">
          <button type="button" className="link-button" onClick={onIgnore}>
            No suma stock
          </button>
          <button
            type="button"
            className="link-button purchase-remove"
            onClick={onRemove}
          >
            Quitar de la carga
          </button>
        </div>
        <div className="workspace-modal-actions">
          <button type="button" className="secondary" onClick={onCreate}>
            Crear producto
          </button>
          <button type="submit" disabled={!selected}>
            Usar este
          </button>
        </div>
      </form>
    </Modal>
  );
}
