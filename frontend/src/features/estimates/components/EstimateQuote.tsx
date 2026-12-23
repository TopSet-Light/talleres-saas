import type { EstimateItemInput } from '../api/estimates';
import {
  discountLabel,
  estimateItemTypes,
  itemQuantity,
  pesos,
} from '../lib/format';
import { EstimateTotals } from './EstimateLayout';

/** Conceptos, totales y condiciones de una cotización, en solo lectura. */
export function EstimateQuote({
  items,
  subtotal,
  discount,
  discountAmount,
  total,
  terms,
  notes,
}: Readonly<{
  items: (EstimateItemInput & { id?: string; amount: string })[];
  subtotal: string;
  discount: Parameters<typeof discountLabel>[0];
  discountAmount: string;
  total: string;
  terms: string | null;
  notes: string | null;
}>) {
  return (
    <>
      {items.length ? (
        <ul className="quote-items" aria-label="Conceptos">
          {items.map((item, index) => (
            <li key={item.id ?? index}>
              <span>
                <strong>{item.description}</strong>
                <small>
                  {[estimateItemTypes[item.type], item.code]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
                <small>{itemQuantity(item)}</small>
              </span>
              <strong>{pesos(item.amount)}</strong>
            </li>
          ))}
        </ul>
      ) : (
        <p className="quote-muted quote-no-items">Todavía no hay conceptos.</p>
      )}
      <EstimateTotals
        className="quote-totals"
        subtotal={subtotal}
        discount={discountAmount}
        discountLabel={discountLabel(discount)}
        total={total}
      />
      {(terms || notes) && (
        <div className="quote-texts">
          {terms && (
            <div>
              <h3>Condiciones</h3>
              <p>{terms}</p>
            </div>
          )}
          {notes && (
            <div>
              <h3>Observaciones</h3>
              <p>{notes}</p>
            </div>
          )}
        </div>
      )}
    </>
  );
}
