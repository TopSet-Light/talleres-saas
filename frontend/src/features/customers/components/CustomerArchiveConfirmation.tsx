import { useEffect, useRef, useState } from 'react';
import { toApiError } from '../../../shared/api/http';
import { Alert } from '../../../shared/ui/Alert';
import { archiveCustomer, type Customer } from '../api/customers';
import { CUSTOMER_TYPE_LABEL, customerName } from '../lib/format';

export function CustomerArchiveConfirmation({
  customer,
  onCancel,
  onArchived,
}: {
  readonly customer: Customer;
  readonly onCancel: () => void;
  readonly onArchived: (customer: Customer) => void;
}) {
  const [archiving, setArchiving] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  async function confirmArchive() {
    if (archiving) return;
    setArchiving(true);
    setError('');
    try {
      onArchived(await archiveCustomer(customer.id));
    } catch (error_) {
      setError(toApiError(error_).message);
      setArchiving(false);
    }
  }

  return (
    <>
      <header className="customer-heading">
        <div>
          <p className="customer-eyebrow">Clientes / Archivo</p>
          <h1 ref={heading} tabIndex={-1}>
            Archivar cliente
          </h1>
          <p>
            {customerName(customer)} · {CUSTOMER_TYPE_LABEL[customer.type]}
          </p>
        </div>
      </header>
      <section
        className="customer-panel customer-review"
        aria-labelledby="customer-archive-title"
      >
        <h2 id="customer-archive-title">
          Se conservarán los registros vinculados
        </h2>
        <div className="customer-review-warning">
          <p>
            La ficha quedará archivada y seguirá disponible para consulta, junto
            con sus vehículos e historial.
          </p>
        </div>
        {error && (
          <Alert tone="error">No se pudo archivar el cliente. {error}</Alert>
        )}
        <div className="customer-review-actions">
          <button
            className="customer-danger"
            type="button"
            disabled={archiving}
            onClick={() => void confirmArchive()}
          >
            {archiving ? 'Archivando…' : 'Confirmar archivo'}
          </button>
          <button
            className="secondary"
            type="button"
            disabled={archiving}
            onClick={onCancel}
          >
            Volver a la ficha
          </button>
        </div>
      </section>
    </>
  );
}
