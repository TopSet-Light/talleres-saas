import { useId, useState, type FormEvent } from 'react';
import { countOf } from '../lib/draft';
import { parseNumber } from '../lib/numbers';

/** Atajos para resolver varios renglones leídos de una sola vez. */
export function BulkReview({
  sureCount,
  priceCount,
  withoutVat,
  onAccept,
  onMarkup,
}: Readonly<{
  /** Renglones cuyo producto del stock no deja dudas. */
  sureCount: number;
  /** Productos nuevos a los que falta ponerles precio. */
  priceCount: number;
  /** Los costos de la factura no incluyen IVA. */
  withoutVat: boolean;
  onAccept: () => void;
  onMarkup: (percent: string) => void;
}>) {
  const id = useId();
  const [text, setText] = useState('');
  const [isInvalid, setIsInvalid] = useState(false);

  function apply(event: FormEvent) {
    event.preventDefault();
    const percent = parseNumber(text.replace('%', ''), 2);
    const isValid =
      percent !== undefined && Number(percent) > 0 && Number(percent) <= 1000;
    setIsInvalid(!isValid);
    if (isValid) onMarkup(percent);
  }

  return (
    <section
      className="purchase-card purchase-bulk"
      aria-label="Varios a la vez"
    >
      {sureCount > 1 && (
        <div>
          <p>
            <strong>{sureCount} coinciden con tu stock.</strong> Los dudosos
            quedan para que los mires.
          </p>
          <button type="button" className="purchase-strong" onClick={onAccept}>
            Confirmar los {sureCount} que coinciden
          </button>
        </div>
      )}
      {priceCount > 1 && (
        <form onSubmit={apply} noValidate>
          <div>
            <label htmlFor={id}>Recargo sobre el costo</label>
            <small id={`${id}-hint`}>
              {withoutVat ? 'El costo de esta factura no incluye IVA. ' : ''}
              Después podés cambiar cualquier precio.
            </small>
            {isInvalid && (
              <small id={`${id}-error`} className="field-error" role="alert">
                Ingresá un porcentaje entre 1 y 1.000.
              </small>
            )}
          </div>
          <span className="purchase-percent">
            <input
              id={id}
              inputMode="decimal"
              maxLength={7}
              autoComplete="off"
              placeholder="40"
              value={text}
              aria-invalid={isInvalid || undefined}
              aria-describedby={`${id}-hint${isInvalid ? ` ${id}-error` : ''}`}
              onChange={(event) => setText(event.target.value)}
            />
            <span aria-hidden="true">%</span>
          </span>
          <button type="submit" className="purchase-button">
            Poner precio a {countOf(priceCount, 'nuevo', 'nuevos')}
          </button>
        </form>
      )}
    </section>
  );
}
