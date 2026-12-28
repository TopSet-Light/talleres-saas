import { useId } from 'react';
import { completeAmount, typeAmount } from '../../../shared/lib/amount';
import type { Product } from '../../products/api/products';
import { quantity, shortPesos, stockWith } from '../../products/lib/stock';
import {
  entering,
  errorsOf,
  lineName,
  type DraftLine,
  type FieldErrors,
} from '../lib/draft';
import { formatMicros, parseNumber } from '../lib/numbers';
import { Pill } from './PurchaseHeading';

export const quantityId = (key: string) => `cantidad-${key}`;

type Actions = Readonly<{
  onChange: (key: string, values: Partial<DraftLine>) => void;
  onEdit: (line: DraftLine) => void;
  onRemove: (key: string) => void;
}>;

/** Productos de la carga: tabla en escritorio y tarjetas en el celular. */
export function ProductLines({
  lines,
  catalog,
  errors,
  notes,
  ...actions
}: Readonly<{
  lines: DraftLine[];
  catalog: Product[];
  errors: FieldErrors;
  /** Avisos que no impiden cargar, por clave de renglón. */
  notes: Map<string, string[]>;
}> &
  Actions) {
  return (
    <section className="purchase-lines" aria-label="Productos a cargar">
      <div className="purchase-lines-head" aria-hidden="true">
        <span>Producto</span>
        <span>Cantidad</span>
        <span>Costo unit.</span>
        <span>Stock</span>
      </div>
      <ul>
        {lines.map((line) => (
          <Line
            key={line.key}
            line={line}
            product={catalog.find(({ id }) => id === line.product?.id)}
            errors={errorsOf(errors, line.key)}
            notes={notes.get(line.key)}
            {...actions}
          />
        ))}
      </ul>
    </section>
  );
}

function StockChange({
  line,
  product,
}: Readonly<{ line: DraftLine; product?: Product }>) {
  const added = entering(line);
  if (line.resolution === 'IGNORED' || added === undefined) return <>—</>;
  const before =
    product ??
    (line.resolution === 'NEW'
      ? { currentStock: '0', minimumStock: '0' }
      : undefined);
  if (!before) return <b>+{formatMicros(added * 1000n)}</b>;
  return (
    <>
      <span className="visually-hidden">Stock: de </span>
      {quantity(before.currentStock)} <span aria-hidden="true">→</span>
      <span className="visually-hidden"> a </span>{' '}
      <b>{quantity(stockWith(before, added))}</b>
    </>
  );
}

function Line({
  line,
  product,
  errors,
  notes,
  onChange,
  onEdit,
  onRemove,
}: Readonly<{
  line: DraftLine;
  product?: Product;
  errors: FieldErrors;
  notes?: string[];
}> &
  Actions) {
  const id = useId();
  const name = lineName(line);
  const isNew = line.resolution === 'NEW';
  const salePrice = parseNumber(line.newProduct.salePrice, 2);
  const messages = Object.values(errors);
  const describedBy = messages.length ? `${id}-error` : undefined;
  return (
    <li className="purchase-line">
      <div className="purchase-line-name">
        <span>
          <strong>{name}</strong>
          <small>
            {isNew
              ? [
                  line.newProduct.code.toUpperCase(),
                  salePrice && `venta ${shortPesos(salePrice)}`,
                ]
                  .filter(Boolean)
                  .join(' · ')
              : (line.product?.code ?? line.code)}
            {isNew && (
              <button
                type="button"
                className="link-button"
                aria-haspopup="dialog"
                aria-label={`Editar ${name}`}
                onClick={() => onEdit(line)}
              >
                Editar
              </button>
            )}
          </small>
        </span>
        {isNew && <Pill tone="new">Nuevo</Pill>}
        {line.resolution === 'IGNORED' && (
          <Pill tone="muted">No suma stock</Pill>
        )}
        {line.resolution === 'PENDING' && <Pill tone="warn">Para revisar</Pill>}
      </div>
      <div className="purchase-line-field">
        <label htmlFor={quantityId(line.key)}>
          Cantidad<span className="visually-hidden"> de {name}</span>
        </label>
        <input
          id={quantityId(line.key)}
          inputMode="decimal"
          maxLength={14}
          autoComplete="off"
          value={line.quantity}
          aria-invalid={errors.quantity ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) =>
            onChange(line.key, {
              quantity: typeAmount(event, line.quantity, 3),
            })
          }
        />
      </div>
      <div className="purchase-line-field">
        <label htmlFor={`${id}-cost`}>
          Costo{!isNew && <i> (opcional)</i>}
          <span className="visually-hidden"> de {name}</span>
        </label>
        <input
          id={`${id}-cost`}
          inputMode="decimal"
          maxLength={20}
          autoComplete="off"
          placeholder={isNew ? undefined : 'Opcional'}
          value={line.unitCost}
          aria-invalid={errors.unitCost ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) =>
            onChange(line.key, {
              unitCost: typeAmount(event, line.unitCost, 4),
            })
          }
          onBlur={() => {
            const unitCost = completeAmount(line.unitCost, 4, 2);
            if (unitCost !== line.unitCost) onChange(line.key, { unitCost });
          }}
        />
      </div>
      <div className="purchase-line-stock">
        <StockChange line={line} product={product} />
      </div>
      <button
        type="button"
        className="purchase-button purchase-line-remove"
        aria-label={`Quitar ${name}`}
        onClick={() => onRemove(line.key)}
      >
        <span aria-hidden="true">×</span>
      </button>
      {notes?.map((note) => (
        <p key={note} className="purchase-note purchase-line-error">
          {note}
        </p>
      ))}
      {messages.length > 0 && (
        <p id={`${id}-error`} className="field-error purchase-line-error">
          {messages.join(' ')}
        </p>
      )}
    </li>
  );
}
