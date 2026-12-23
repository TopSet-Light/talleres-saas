import { useId } from 'react';
import { pesos } from '../../estimates/lib/format';
import {
  isBlank,
  lineNumbers,
  needsReview,
  packageHint,
  type DraftLine,
  type FieldErrors,
} from '../lib/draft';
import {
  formatMicros,
  formatNumber,
  parseNumber,
  stockMicros,
  subtotalCents,
  unitCostCents,
} from '../lib/numbers';
import { Pill } from './PurchaseHeading';
import { PurchaseIcon } from './PurchaseIcon';

export type LineActions = {
  change: (key: string, values: Partial<DraftLine>) => void;
  open: (key: string, mode: 'EXISTING' | 'NEW' | 'IGNORED') => void;
  remove: (key: string) => void;
};
type LineProps = Readonly<{
  line: DraftLine;
  errors: FieldErrors;
  actions: LineActions;
}>;

const own = (errors: FieldErrors, key: string) =>
  Object.fromEntries(
    Object.entries(errors).flatMap(([name, message]) =>
      name.startsWith(`${key}.`) ? [[name.slice(key.length + 1), message]] : [],
    ),
  );

function entering(line: DraftLine) {
  const numbers = lineNumbers(line);
  if (
    !numbers ||
    line.resolution === 'PENDING' ||
    line.resolution === 'IGNORED'
  )
    return '—';
  return `+${formatMicros(stockMicros(numbers.quantity, numbers.unitsPerPackage))}`;
}

const label = (line: DraftLine) =>
  line.description.trim() || line.product?.name || 'renglón sin descripción';

function LinePill({ line }: Readonly<{ line: DraftLine }>) {
  if (line.resolution === 'IGNORED') return <Pill tone="muted">Ignorado</Pill>;
  if (line.resolution === 'NEW') return <Pill tone="new">Nuevo</Pill>;
  return needsReview(line) ? (
    <Pill tone="warn">Para revisar</Pill>
  ) : (
    <Pill tone="ok">Vinculado</Pill>
  );
}

/** Pregunta que la persona tiene que contestar antes de confirmar. */
function LineQuestion({ line, actions }: Omit<LineProps, 'errors'>) {
  const { suggestion } = line;
  if (line.resolution === 'PENDING' && suggestion) {
    const units = suggestion.unitsPerPackage;
    return (
      <>
        <p className="purchase-note">
          ¿Es <strong>{suggestion.product.name}</strong> (
          {suggestion.product.code})?
          {units !== '1' && ` Suma ${formatNumber(units)} por envase.`}
        </p>
        <div className="purchase-answers">
          <button
            type="button"
            className="purchase-strong"
            onClick={() =>
              actions.change(line.key, {
                resolution: 'EXISTING',
                product: suggestion.product,
                unitsPerPackage: formatNumber(units),
                packageChecked: suggestion.source === 'SUPPLIER_CODE',
                suggestion: null,
              })
            }
          >
            Sí, es ese
          </button>
          <button
            type="button"
            className="purchase-button"
            onClick={() => actions.open(line.key, 'EXISTING')}
          >
            Es otro
          </button>
        </div>
      </>
    );
  }
  const units =
    line.resolution === 'EXISTING' || line.resolution === 'NEW'
      ? packageHint(line)
      : undefined;
  if (units === undefined) return null;
  const numbers = lineNumbers({ ...line, unitsPerPackage: String(units) });
  return (
    <>
      <p className="purchase-note">
        ¿Cada envase trae {units}?
        {numbers &&
          ` Entrarían ${formatMicros(stockMicros(numbers.quantity, numbers.unitsPerPackage))} a ${pesos(unitCostCents(numbers))} cada una.`}
      </p>
      <div className="purchase-answers">
        <button
          type="button"
          className="purchase-strong"
          onClick={() =>
            actions.change(line.key, {
              unitsPerPackage: String(units),
              packageChecked: true,
            })
          }
        >
          Sí, son {units}
        </button>
        <button
          type="button"
          className="purchase-button"
          onClick={() =>
            actions.open(line.key, line.resolution as 'EXISTING' | 'NEW')
          }
        >
          Otra cantidad
        </button>
        {line.resolution === 'EXISTING' && (
          <button
            type="button"
            className="purchase-button"
            onClick={() => actions.open(line.key, 'EXISTING')}
          >
            Es otro producto
          </button>
        )}
      </div>
    </>
  );
}

function Problems({ errors }: Readonly<{ errors: FieldErrors }>) {
  const messages = [...new Set(Object.values(errors))];
  return messages.length ? (
    <p className="field-error">{messages.join(' ')}</p>
  ) : null;
}

/** Lo único que suele faltar en un producto nuevo es el precio de venta. */
function NewProductPrice({ line, actions }: Omit<LineProps, 'errors'>) {
  const id = useId();
  const salePrice = (value: string) =>
    actions.change(line.key, {
      newProduct: { ...line.newProduct, salePrice: value },
    });
  return (
    <div className="purchase-price">
      <label htmlFor={id}>Precio de venta</label>
      <input
        id={id}
        placeholder="Falta completar"
        inputMode="decimal"
        maxLength={20}
        value={line.newProduct.salePrice}
        onChange={(event) => salePrice(event.target.value)}
        onBlur={() => {
          const parsed = parseNumber(line.newProduct.salePrice, 2);
          if (parsed !== undefined) salePrice(formatNumber(parsed, 2));
        }}
      />
      <button
        type="button"
        className="purchase-button"
        onClick={() => actions.open(line.key, 'NEW')}
      >
        Más datos
      </button>
      <button
        type="button"
        className="purchase-button"
        onClick={() => actions.open(line.key, 'EXISTING')}
      >
        Ya existe
      </button>
    </div>
  );
}

function DesktopLine({ line, errors, actions }: LineProps) {
  const numbers = lineNumbers(line);
  const name = label(line);
  const pending = line.resolution === 'PENDING';
  const asksPackage = !pending && packageHint(line) !== undefined;
  const change = (values: Partial<DraftLine>) =>
    actions.change(line.key, values);
  return (
    <tr data-review={(needsReview(line) && !isBlank(line)) || undefined}>
      <td>
        {pending && !line.suggestion ? (
          <div className="purchase-describe">
            <input
              aria-label="Descripción"
              placeholder="Descripción"
              maxLength={300}
              value={line.description}
              aria-invalid={errors.description ? true : undefined}
              onChange={(event) => change({ description: event.target.value })}
            />
            <input
              aria-label="Código del proveedor"
              placeholder="Código (opcional)"
              maxLength={60}
              value={line.code}
              onChange={(event) => change({ code: event.target.value })}
            />
          </div>
        ) : (
          <>
            <strong>{line.description}</strong>
            <small>{line.code ? `Cód. ${line.code}` : 'Sin código'}</small>
          </>
        )}
        <Problems errors={errors} />
      </td>
      <td>
        <input
          className="purchase-number"
          aria-label={`Cantidad de ${name}`}
          inputMode="decimal"
          maxLength={14}
          value={line.quantity}
          aria-invalid={errors.quantity ? true : undefined}
          onChange={(event) => change({ quantity: event.target.value })}
        />
      </td>
      <td>
        <input
          className="purchase-number"
          aria-label={`Costo unitario de ${name}`}
          placeholder="0,00"
          inputMode="decimal"
          maxLength={20}
          value={line.unitCost}
          aria-invalid={errors.unitCost ? true : undefined}
          onChange={(event) => change({ unitCost: event.target.value })}
          onBlur={() => {
            const parsed = parseNumber(line.unitCost, 4);
            if (parsed !== undefined)
              change({ unitCost: formatNumber(parsed, 2) });
          }}
        />
      </td>
      <td className="purchase-figure">
        {numbers ? pesos(subtotalCents(numbers)) : '—'}
        {numbers && numbers.discountPercent !== '0' && (
          <small>−{formatNumber(numbers.discountPercent)} %</small>
        )}
      </td>
      <td>
        <div className="purchase-destination">
          {pending ? (
            <>
              <LineQuestion line={line} actions={actions} />
              {!line.suggestion && (
                <button
                  type="button"
                  className="purchase-find"
                  aria-label={`Buscar ${name} en tu catálogo`}
                  onClick={() => actions.open(line.key, 'EXISTING')}
                >
                  <PurchaseIcon name="search" /> Buscar en tu catálogo
                </button>
              )}
              <div className="purchase-answers">
                <button
                  type="button"
                  className="purchase-button"
                  onClick={() => actions.open(line.key, 'NEW')}
                >
                  Crear producto
                </button>
                <button
                  type="button"
                  className="purchase-button"
                  onClick={() => actions.open(line.key, 'IGNORED')}
                >
                  No suma stock
                </button>
                <button
                  type="button"
                  className="purchase-button"
                  aria-label={`Quitar ${name}`}
                  onClick={() => actions.remove(line.key)}
                >
                  Quitar
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="purchase-linked">
                <span>
                  <strong>
                    {line.resolution === 'EXISTING' && line.product?.name}
                    {line.resolution === 'NEW' &&
                      `Se crea «${line.newProduct.name}»`}
                    {line.resolution === 'IGNORED' && 'No suma stock'}
                  </strong>
                  <small>
                    {line.resolution === 'EXISTING' && line.product?.code}
                    {line.resolution === 'NEW' &&
                      `Código ${line.newProduct.code || 'sin completar'}`}
                    {line.resolution === 'IGNORED' &&
                      'Solo cuenta para el total'}
                    {line.resolution !== 'IGNORED' &&
                      numbers &&
                      numbers.unitsPerPackage !== '1' &&
                      ` · ${formatNumber(numbers.unitsPerPackage)} por envase`}
                  </small>
                </span>
                <LinePill line={line} />
                {line.resolution !== 'NEW' && !asksPackage && (
                  <button
                    type="button"
                    className="purchase-button"
                    aria-label={`Cambiar ${name}`}
                    onClick={() =>
                      actions.open(
                        line.key,
                        line.resolution as 'EXISTING' | 'NEW' | 'IGNORED',
                      )
                    }
                  >
                    Cambiar
                  </button>
                )}
              </div>
              {line.resolution === 'NEW' && (
                <NewProductPrice line={line} actions={actions} />
              )}
              <LineQuestion line={line} actions={actions} />
            </>
          )}
        </div>
      </td>
      <td className="purchase-entry">{entering(line)}</td>
    </tr>
  );
}

function MobileLine({ line, errors, actions }: LineProps) {
  const pending = line.resolution === 'PENDING';
  const review = needsReview(line);
  const question = <LineQuestion line={line} actions={actions} />;
  const asked =
    (pending && line.suggestion) ||
    (!pending && packageHint(line) !== undefined);
  return (
    <li className="purchase-line-card">
      <div className="purchase-line-top">
        <span>
          <strong>{label(line)}</strong>
          <small>
            {line.quantity} × $ {line.unitCost || '—'}
          </small>
        </span>
        <LinePill line={line} />
      </div>
      {!pending && (
        <p className="purchase-line-result">
          <span>
            {line.resolution === 'EXISTING' && line.product?.name}
            {line.resolution === 'NEW' && `Se crea ${line.newProduct.name}`}
            {line.resolution === 'IGNORED' && 'No suma stock'}
          </span>
          <strong>{entering(line)}</strong>
        </p>
      )}
      {question}
      <Problems errors={errors} />
      {!asked && line.resolution === 'NEW' && review && (
        <p className="purchase-note">Falta completar el producto nuevo.</p>
      )}
      {!asked && (
        <button
          type="button"
          className={review ? 'purchase-strong' : 'purchase-button'}
          aria-label={`${review ? 'Completar' : 'Cambiar'} ${label(line)}`}
          onClick={() =>
            actions.open(
              line.key,
              pending ? 'EXISTING' : (line.resolution as 'NEW'),
            )
          }
        >
          {review ? 'Completar' : 'Cambiar'}
        </button>
      )}
    </li>
  );
}

export function PurchaseTable({
  lines,
  errors,
  actions,
}: Readonly<{
  lines: DraftLine[];
  errors: FieldErrors;
  actions: LineActions;
}>) {
  return (
    <div className="purchase-table-panel">
      <table
        className="purchase-table purchase-lines-table"
        aria-label="Renglones"
      >
        <thead>
          <tr>
            <th scope="col">Renglón</th>
            <th scope="col">Cant.</th>
            <th scope="col">Costo unit.</th>
            <th scope="col">Subtotal</th>
            <th scope="col">Producto de tu catálogo</th>
            <th scope="col">Stock</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <DesktopLine
              key={line.key}
              line={line}
              errors={own(errors, line.key)}
              actions={actions}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PurchaseCards({
  title,
  lines,
  errors,
  actions,
}: Readonly<{
  title: string;
  lines: DraftLine[];
  errors: FieldErrors;
  actions: LineActions;
}>) {
  if (!lines.length) return null;
  return (
    <section className="purchase-group">
      <h2>
        {title} · {lines.length}
      </h2>
      <ul>
        {lines.map((line) => (
          <MobileLine
            key={line.key}
            line={line}
            errors={own(errors, line.key)}
            actions={actions}
          />
        ))}
      </ul>
    </section>
  );
}
