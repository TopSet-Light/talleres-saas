import type { ReactNode } from 'react';
import { itemAmount, MAX_ESTIMATE_ITEMS, type DraftItem } from '../lib/editor';
import { estimateItemTypes, itemQuantity, pesos } from '../lib/format';
import { EstimateIcon } from './EstimateIcons';
import { useDesktop } from './EstimateLayout';

/** Conceptos del editor: en el celular se edita tocando toda la fila. */
export function EstimateItemsEditor({
  rows,
  onEdit,
  onRemove,
  children,
}: Readonly<{
  rows: DraftItem[];
  children?: ReactNode;
  onEdit: (item: DraftItem | 'new') => void;
  onRemove: (item: DraftItem) => void;
}>) {
  const desktop = useDesktop();
  const add = (
    <button
      type="button"
      className="secondary quote-add"
      aria-haspopup="dialog"
      disabled={rows.length >= MAX_ESTIMATE_ITEMS}
      onClick={() => onEdit('new')}
    >
      <EstimateIcon name="add" />
      Agregar concepto
    </button>
  );
  return (
    <section className="quote-card">
      <div className="quote-card-head">
        <h2>Conceptos</h2>
        {desktop && add}
      </div>
      {rows.length > 0 ? (
        <ul className="quote-items quote-items-editor" aria-label="Conceptos">
          {rows.map((row) => {
            const { input } = row;
            const kind = [estimateItemTypes[input.type], input.code]
              .filter(Boolean)
              .join(' · ');
            const amount = <strong>{pesos(itemAmount(input))}</strong>;
            const edit = {
              type: 'button' as const,
              'aria-haspopup': 'dialog' as const,
              'aria-label': 'Editar ' + input.description,
              onClick: () => onEdit(row),
            };
            return (
              <li key={row.key}>
                {desktop ? (
                  <>
                    <span>
                      <strong>{input.description}</strong>
                      <small>{kind + ' · ' + itemQuantity(input)}</small>
                    </span>
                    {amount}
                    <button {...edit} className="quote-icon" title="Editar">
                      <EstimateIcon name="edit" />
                    </button>
                  </>
                ) : (
                  <button {...edit} className="quote-item-row">
                    <strong>{input.description}</strong>
                    <small>{kind}</small>
                    <small>{itemQuantity(input)}</small>
                    {amount}
                  </button>
                )}
                <button
                  type="button"
                  className="quote-icon"
                  data-danger
                  title="Quitar"
                  aria-label={'Quitar ' + input.description}
                  onClick={() => onRemove(row)}
                >
                  <EstimateIcon name="remove" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="quote-muted quote-no-items">Todavía no hay conceptos.</p>
      )}
      {!desktop && add}
      {children}
    </section>
  );
}
