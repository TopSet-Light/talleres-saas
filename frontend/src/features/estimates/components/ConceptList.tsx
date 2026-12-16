import { itemAmount, MAX_ESTIMATE_ITEMS, type DraftItem } from '../lib/editor';
import { estimateItemTypes, pesos } from '../lib/format';
export function ConceptList({
  rows,
  onEdit,
  onRemove,
  showQuantity = false,
}: Readonly<{
  rows: DraftItem[];
  onEdit: (item: DraftItem | 'new') => void;
  onRemove: (item: DraftItem) => void;
  showQuantity?: boolean;
}>) {
  return (
    <>
      {rows.length === 0 && (
        <p className="estimate-muted">Todavía no hay conceptos.</p>
      )}
      {rows.length > 0 && (
        <ul className="estimate-item-list">
          {rows.map((row) => (
            <li key={row.key} className="estimate-editor-item">
              <button
                className="estimate-text-button"
                type="button"
                aria-label={'Editar ' + row.input.description}
                onClick={() => onEdit(row)}
              >
                {row.input.description}{' '}
                <span className="estimate-muted">
                  · {estimateItemTypes[row.input.type]}
                  {showQuantity &&
                    ' · ' +
                      row.input.quantity.replace('.', ',') +
                      ' × ' +
                      pesos(row.input.unitPrice)}
                </span>
              </button>
              <strong>{pesos(itemAmount(row.input))}</strong>
              <button
                className="estimate-remove"
                type="button"
                aria-label={'Quitar ' + row.input.description}
                onClick={() => onRemove(row)}
              >
                <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className="secondary"
        disabled={rows.length >= MAX_ESTIMATE_ITEMS}
        onClick={() => onEdit('new')}
      >
        + Agregar concepto
      </button>
    </>
  );
}
