import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Modal } from '../../../shared/ui/Modal';
import { acceptedFiles } from '../lib/photo';
import { useInvoicePhoto } from '../lib/useInvoicePhoto';
import { PhotoError } from './PhotoError';
import { PurchaseIcon } from './PurchaseIcon';

/** Botón «Cargar productos»: pregunta si se cargan a mano o con la foto de la factura. */
export function LoadProducts({
  className,
  children,
}: Readonly<{ className: string; children: ReactNode }>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {children}
      </button>
      {open && <LoadDialog onDismiss={() => setOpen(false)} />}
    </>
  );
}

function LoadDialog({ onDismiss }: Readonly<{ onDismiss: () => void }>) {
  const { busy, error, choose } = useInvoicePhoto();
  return (
    <Modal
      eyebrow="Productos y stock"
      title="¿Cómo los cargás?"
      busy={busy}
      onDismiss={onDismiss}
    >
      <div className="purchase-ways">
        <Link
          to="/productos/cargar"
          aria-disabled={busy || undefined}
          onClick={(event) => {
            if (busy) event.preventDefault();
          }}
        >
          <PurchaseIcon name="pencil" size={26} />
          <span>
            <strong>A mano</strong>
            <small>Buscás cada producto y ponés la cantidad.</small>
          </span>
          <PurchaseIcon name="next" />
        </Link>
        <label data-busy={busy || undefined}>
          <input
            type="file"
            className="visually-hidden"
            aria-label="Con foto de la factura"
            accept={acceptedFiles}
            disabled={busy}
            onChange={choose}
          />
          <PurchaseIcon name="camera" size={26} />
          <span>
            <strong>
              {busy ? 'Subiendo la foto…' : 'Con foto de la factura'}
            </strong>
            <small>
              Sacá la foto o elegí el PDF y completamos los productos por vos.
            </small>
          </span>
          {busy ? (
            <span className="purchase-spinner" aria-hidden="true" />
          ) : (
            <PurchaseIcon name="next" />
          )}
        </label>
        {error ? (
          <p className="purchase-note" role="alert">
            <PhotoError error={error} />
            {(error.status === 429 || error.status === 503) &&
              ' La carga a mano funciona igual.'}
          </p>
        ) : (
          <p className="purchase-muted">
            De las dos formas revisás todo antes de que cambie el stock.
          </p>
        )}
      </div>
      <div className="workspace-modal-actions">
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={onDismiss}
        >
          Cancelar
        </button>
      </div>
    </Modal>
  );
}
