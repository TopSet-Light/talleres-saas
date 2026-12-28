import { useId, useState, type ReactNode } from 'react';
import { completeAmount, typeAmount } from '../../../shared/lib/amount';
import { pesos } from '../../estimates/lib/format';
import type { Product } from '../../products/api/products';
import { quantity as stock, stockWith } from '../../products/lib/stock';
import {
  asksPackage,
  entering,
  errorsOf,
  lineCents,
  lineName,
  packageHint,
  printedGap,
  priceProblem,
  proposal,
  reviewOf,
  unitCostCents,
  type DraftLine,
  type FieldErrors,
  type Review,
} from '../lib/draft';
import { formatMicros, formatNumber, parseNumber } from '../lib/numbers';
import { Pill } from './PurchaseHeading';

type Actions = Readonly<{
  onChange: (key: string, values: Partial<DraftLine>) => void;
  /** Abre el buscador para elegir otro producto. */
  onChoose: (line: DraftLine) => void;
  /** Abre los datos del producto nuevo. */
  onCreate: (line: DraftLine) => void;
  /** Crea el producto con ese precio de venta. */
  onPrice: (line: DraftLine, salePrice: string) => void;
}>;
type LineProps = Actions &
  Readonly<{
    line: DraftLine;
    catalog: Product[];
    errors: FieldErrors;
    notes?: string[];
  }>;

/** Renglones de la factura leída con el producto del stock al que corresponden. */
export function ReadLines({
  title,
  lines,
  errors,
  notes,
  ...shared
}: Readonly<{
  title?: string;
  lines: DraftLine[];
  catalog: Product[];
  errors: FieldErrors;
  /** Avisos que no impiden cargar, por clave de renglón. */
  notes: Map<string, string[]>;
}> &
  Actions) {
  if (!lines.length) return null;
  return (
    <section
      className="purchase-lines purchase-read"
      aria-label={title ?? 'Productos leídos de la factura'}
    >
      {title && (
        <h2>
          {title} · {lines.length}
        </h2>
      )}
      <div className="purchase-lines-head" aria-hidden="true">
        <span>En la factura</span>
        <span>Cant.</span>
        <span>Costo unit.</span>
        <span>Subtotal</span>
        <span>En tu stock</span>
        <span>Entran</span>
      </div>
      <ul>
        {lines.map((line) => (
          <ReadLine
            key={line.key}
            line={line}
            errors={errorsOf(errors, line.key)}
            notes={notes.get(line.key)}
            {...shared}
          />
        ))}
      </ul>
    </section>
  );
}

/**
 * Campo que avisa al salir o con Enter. Si avisara en cada tecla, el renglón pasaría a «Listos»
 * a mitad de la escritura.
 */
function CommitInput({
  id,
  label,
  value,
  decimals,
  minimumDecimals,
  placeholder,
  isInvalid,
  onCommit,
}: Readonly<{
  id: string;
  label: ReactNode;
  value: string;
  decimals: number;
  minimumDecimals?: number;
  placeholder?: string;
  isInvalid?: boolean;
  onCommit: (value: string) => void;
}>) {
  const [draft, setDraft] = useState({ from: value, text: value });
  const text = draft.from === value ? draft.text : value;
  function commit() {
    const next = completeAmount(text, decimals, minimumDecimals);
    setDraft({ from: value, text: next });
    if (next !== value) onCommit(next);
  }
  return (
    <div className="purchase-line-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        inputMode="decimal"
        maxLength={20}
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        aria-invalid={isInvalid || undefined}
        onChange={(event) =>
          setDraft({ from: value, text: typeAmount(event, text, decimals) })
        }
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          commit();
        }}
      />
    </div>
  );
}

function LinePill({
  line,
  review,
}: Readonly<{ line: DraftLine; review?: Review }>) {
  if (line.resolution === 'IGNORED') return <Pill tone="muted">Ignorado</Pill>;
  if (line.resolution === 'NEW' && !review)
    return <Pill tone="new">Nuevo</Pill>;
  return review ? (
    <Pill tone="warn">Para revisar</Pill>
  ) : (
    <Pill tone="ok">Listo</Pill>
  );
}

function ReadLine({
  line,
  catalog,
  errors,
  notes,
  onChange,
  onChoose,
  onCreate,
  onPrice,
}: LineProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const review = reviewOf(line);
  const name = lineName(line);
  const change = (values: Partial<DraftLine>) => onChange(line.key, values);
  const subtotal = lineCents(line);
  const messages = [...new Set(Object.values(errors))];
  const product = catalog.find(({ id }) => id === line.product?.id);
  const added = entering(line);
  const suma = line.resolution === 'EXISTING' || line.resolution === 'NEW';
  const units = parseNumber(line.unitsPerPackage, 3) ?? '1';
  const salePrice = parseNumber(line.newProduct.salePrice, 2);
  const isMissing = review === 'product' && !proposal(line, catalog);
  const code =
    line.resolution === 'NEW' ? line.newProduct.code : line.product?.code;

  return (
    <li
      className="purchase-line purchase-read-line"
      data-review={review}
      data-open={open || review === 'amounts' || undefined}
    >
      <div className="purchase-read-source">
        <span>
          <strong>{line.description || name}</strong>
          <small className="purchase-desktop">
            {line.code ? `Cód. ${line.code}` : 'Sin código'}
          </small>
          <small className="purchase-mobile-inline">
            {line.quantity || '—'} ×{' '}
            {line.unitCost ? `$ ${line.unitCost}` : '—'}
          </small>
        </span>
      </div>
      <div className="purchase-read-amounts">
        <CommitInput
          id={`${id}-quantity`}
          label={
            <>
              Cantidad<span className="visually-hidden"> de {name}</span>
            </>
          }
          value={line.quantity === '0' && !suma ? '' : line.quantity}
          decimals={3}
          isInvalid={Boolean(errors.quantity)}
          onCommit={(quantity) => change({ quantity })}
        />
        <CommitInput
          id={`${id}-cost`}
          label={
            <>
              Costo unitario<span className="visually-hidden"> de {name}</span>
            </>
          }
          value={line.unitCost}
          decimals={4}
          minimumDecimals={2}
          isInvalid={Boolean(errors.unitCost)}
          onCommit={(unitCost) => change({ unitCost })}
        />
        <div className="purchase-read-subtotal">
          <span className="purchase-mobile-inline">Subtotal </span>
          <b>{subtotal === undefined ? '—' : pesos(subtotal)}</b>
          {line.discountPercent !== '0' && line.discountPercent && (
            <small>−{line.discountPercent} %</small>
          )}
        </div>
      </div>
      <div className="purchase-read-target">
        <div className="purchase-linked">
          <span>
            <strong>
              {line.resolution === 'PENDING' &&
                (review === 'amounts'
                  ? 'Revisá la cantidad y el costo'
                  : isMissing
                    ? 'No está en tu stock'
                    : 'Falta elegir el producto')}
              {line.resolution === 'IGNORED' && 'No suma stock'}
              {line.resolution === 'EXISTING' && line.product?.name}
              {line.resolution === 'NEW' && `Se crea «${name}»`}
            </strong>
            <small>
              {line.resolution === 'IGNORED' && 'Solo cuenta para el total'}
              {isMissing && 'Se crea cuando le pongas el precio de venta'}
              {suma &&
                [
                  code || 'Sin código',
                  units !== '1' && `${formatNumber(units)} por caja`,
                  line.resolution === 'NEW' &&
                    salePrice &&
                    `Venta ${pesos(salePrice)}`,
                  product &&
                    added !== undefined &&
                    `Stock ${stock(product.currentStock)} → ${stock(stockWith(product, added))}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
            </small>
          </span>
          <LinePill line={line} review={review} />
        </div>
        <Question
          line={line}
          catalog={catalog}
          review={review}
          onChange={onChange}
          onChoose={onChoose}
          onCreate={onCreate}
          onPrice={onPrice}
        />
        {notes?.map((note) => (
          <p key={note} className="purchase-note">
            {note}
          </p>
        ))}
        {messages.length > 0 && (
          <p className="field-error">{messages.join(' ')}</p>
        )}
        {!review && (
          <div className="purchase-read-more">
            <button
              type="button"
              className="link-button purchase-mobile-inline"
              aria-expanded={open}
              aria-label={`Corregir importes de ${name}`}
              onClick={() => setOpen(!open)}
            >
              Corregir importes
            </button>
            {line.resolution === 'NEW' && (
              <button
                type="button"
                className="link-button"
                aria-haspopup="dialog"
                aria-label={`Editar ${name}`}
                onClick={() => onCreate(line)}
              >
                Editar
              </button>
            )}
            <button
              type="button"
              className="link-button"
              aria-haspopup="dialog"
              aria-label={`Cambiar ${name}`}
              onClick={() => onChoose(line)}
            >
              Cambiar
            </button>
          </div>
        )}
      </div>
      <strong className="purchase-read-entry">
        {suma && added !== undefined ? `+${formatMicros(added * 1000n)}` : '—'}
      </strong>
    </li>
  );
}

/** Lo que falta responder de un renglón, de a una pregunta por vez. */
function Question({
  line,
  catalog,
  review,
  onChange,
  onChoose,
  onCreate,
  onPrice,
}: Omit<LineProps, 'errors' | 'notes'> & Readonly<{ review?: Review }>) {
  const id = useId();
  const [otherUnits, setOtherUnits] = useState(false);
  const change = (values: Partial<DraftLine>) => onChange(line.key, values);
  const name = lineName(line);
  const choose = (label: string) => (
    <button
      type="button"
      className="purchase-button"
      aria-haspopup="dialog"
      aria-label={`${label}: ${name}`}
      onClick={() => onChoose(line)}
    >
      {label}
    </button>
  );

  if (review === 'amounts') {
    const printed = printedGap(line);
    return (
      <>
        <p className="purchase-note">
          {printed === undefined
            ? 'No se lee la cantidad. Completala mirando la factura.'
            : `En la factura el subtotal es ${pesos(printed)} y no coincide.`}
        </p>
        {printed !== undefined && (
          <div className="purchase-answers">
            <button
              type="button"
              className="purchase-button"
              aria-label={`Está bien así: ${name}`}
              onClick={() => change({ printedSubtotal: '' })}
            >
              Está bien así
            </button>
          </div>
        )}
      </>
    );
  }

  const found = review === 'product' ? proposal(line, catalog) : undefined;
  if (found) {
    const { product, unitsPerPackage } = found;
    return (
      <>
        <p className="purchase-note">
          ¿Es <strong>{product.name}</strong> ({product.code})?
          {unitsPerPackage !== '1' &&
            ` Suma ${formatNumber(unitsPerPackage)} por caja.`}
        </p>
        <div className="purchase-answers">
          <button
            type="button"
            className="purchase-strong"
            aria-label={`Sí, es ese: ${name}`}
            onClick={() =>
              change({
                resolution: 'EXISTING',
                product,
                unitsPerPackage: formatNumber(unitsPerPackage),
                packageChecked: unitsPerPackage !== '1',
              })
            }
          >
            Sí, es ese
          </button>
          {choose('Es otro o es nuevo')}
        </div>
      </>
    );
  }

  const units = packageHint(line.description);
  // De un producto nuevo se pregunta antes que el precio, que es por unidad.
  if (
    units &&
    asksPackage(line) &&
    (review === 'package' || review === 'product')
  ) {
    const withUnits = { ...line, unitsPerPackage: String(units) };
    const total = entering(withUnits);
    const subtotal = lineCents(line);
    if (otherUnits)
      return (
        <CommitInput
          id={`${id}-units`}
          label="¿Cuántas unidades trae cada una?"
          value=""
          decimals={3}
          onCommit={(value) => {
            const parsed = parseNumber(value, 3);
            if (parsed === undefined || Number(parsed) === 0) return;
            change({ unitsPerPackage: value, packageChecked: true });
          }}
        />
      );
    return (
      <>
        <p className="purchase-note">
          ¿Cada caja trae {units}?
          {total !== undefined &&
            total > 0n &&
            ` Entrarían ${formatMicros(total * 1000n)}${subtotal === undefined ? '' : ` a ${pesos((subtotal * 1000n) / total)} cada una`}.`}
        </p>
        <div className="purchase-answers">
          <button
            type="button"
            className="purchase-strong"
            aria-label={`Sí, son ${units}: ${name}`}
            onClick={() =>
              change({ unitsPerPackage: String(units), packageChecked: true })
            }
          >
            Sí, son {units}
          </button>
          <button
            type="button"
            className="purchase-button"
            aria-label={`Otra cantidad: ${name}`}
            onClick={() => setOtherUnits(true)}
          >
            Otra cantidad
          </button>
          {line.resolution === 'EXISTING' && choose('Es otro producto')}
        </div>
      </>
    );
  }

  if (review !== 'product' && review !== 'complete' && review !== 'price')
    return null;
  // No está en el stock: alcanza con el precio de venta para crearlo.
  const cost = unitCostCents(line);
  const subtotal = lineCents(line);
  return (
    <>
      {review === 'complete' && (
        <p className="purchase-note">
          Falta completar el producto nuevo. Los demás datos están en «Más
          datos».
        </p>
      )}
      {review === 'price' && (
        <p className="purchase-note">
          {priceProblem(line) === 'subtotal' && subtotal !== undefined
            ? `${pesos(subtotal)} es el subtotal de todo el renglón. Poné el precio de una sola unidad.`
            : 'Con ese precio no queda ganancia.'}
        </p>
      )}
      <div className="purchase-price">
        <CommitInput
          id={`${id}-price`}
          label={
            <>
              Precio de venta por unidad
              <span className="visually-hidden"> de {name}</span>
              {cost !== undefined && <small>Cuesta {pesos(cost)}</small>}
            </>
          }
          placeholder="Falta completar"
          value={line.newProduct.salePrice}
          decimals={2}
          minimumDecimals={2}
          onCommit={(salePrice) => onPrice(line, salePrice)}
        />
        <div className="purchase-answers">
          {review === 'price' && (
            <button
              type="button"
              className="purchase-button"
              aria-label={`Está bien así: ${name}`}
              onClick={() => change({ priceChecked: true })}
            >
              Está bien así
            </button>
          )}
          <button
            type="button"
            className="purchase-button"
            aria-haspopup="dialog"
            aria-label={`Más datos: ${name}`}
            onClick={() => onCreate(line)}
          >
            Más datos
          </button>
          {review !== 'price' && choose('Ya lo tengo')}
        </div>
      </div>
    </>
  );
}
