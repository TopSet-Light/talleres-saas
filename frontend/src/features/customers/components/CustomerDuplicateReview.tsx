import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import type { DuplicateMatch } from '../api/customers';
import { customerName } from '../lib/format';
import { CustomerStatus } from './CustomerStatus';

const fieldLabels = {
  phone: 'Teléfono',
  taxId: 'DNI/CUIT',
  email: 'Email',
};

export function CustomerDuplicateReview({
  matches,
  savedTo,
  onReturn,
}: {
  matches: DuplicateMatch[];
  savedTo: string;
  onReturn: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <>
      <header className="customer-heading">
        <div>
          <p className="customer-eyebrow">Clientes / Validación</p>
          <h1 ref={heading} tabIndex={-1}>
            Posible cliente duplicado
          </h1>
          <p>
            La ficha se guardó. Hay datos que coinciden con otras fichas del
            taller.
          </p>
        </div>
      </header>
      <section
        className="customer-panel customer-review"
        aria-labelledby="customer-duplicates-title"
      >
        <h2 id="customer-duplicates-title">Coincidencias</h2>
        <ul className="customer-duplicate-list">
          {matches.map((match) => (
            <li key={match.id} className="customer-review-warning">
              <div className="customer-match-heading">
                <strong>{customerName(match)}</strong>
                <CustomerStatus active={match.active} />
              </div>
              <p>
                Coincide en{' '}
                {match.matchedFields
                  .map((field) => fieldLabels[field])
                  .join(', ')}
                .
              </p>
              <Link
                to={`/clientes/${encodeURIComponent(match.id)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Ver ficha existente
                <span className="visually-hidden">
                  {' '}
                  de {customerName(match)} (nueva pestaña)
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="customer-review-actions">
          <Link className="button-link primary" to={savedTo} replace>
            Ver ficha guardada
          </Link>
          <button className="secondary" type="button" onClick={onReturn}>
            Volver a editar
          </button>
        </div>
      </section>
    </>
  );
}
