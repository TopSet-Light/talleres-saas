import { useState, type FormEvent } from 'react';
import { ApiError, toApiError } from '../../../shared/api/http';
import { formatArgentinaDateTime } from '../../../shared/lib/format';
import { Alert, useSuccessNotice } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
import { Modal } from '../../../shared/ui/Modal';
import { useMe } from '../../auth/providers/session';
import { voidPurchase, type Purchase } from '../api/purchases';

/** Anula un ingreso desde el listado o desde su detalle. */
export function VoidPurchaseDialog({
  purchase,
  units,
  onDismiss,
  onVoided,
}: Readonly<{
  purchase: Pick<Purchase, 'id' | 'supplierName' | 'confirmedAt'>;
  /** Unidades que sumó al stock. */
  units: string;
  onDismiss: () => void;
  onVoided: (purchase: Purchase) => void;
}>) {
  const notify = useSuccessNotice();
  const canAllowNegative = Boolean(
    useMe()?.permissions.includes('inventory.allowNegative'),
  );
  const [reason, setReason] = useState('');
  const [negativeReason, setNegativeReason] = useState('');
  const [error, setError] = useState<ApiError>();
  const [short, setShort] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const voided = await voidPurchase(purchase.id, {
        reason: reason.trim(),
        ...(negativeReason.trim()
          ? { negativeStockReason: negativeReason.trim() }
          : {}),
      });
      notify('Ingreso anulado. El stock ya se descontó.');
      onVoided(voided);
    } catch (cause) {
      const failure = toApiError(cause);
      if (failure.code === 'INSUFFICIENT_STOCK') setShort(failure.message);
      else setError(failure);
      setBusy(false);
    }
  }

  return (
    <Modal
      eyebrow={[
        purchase.supplierName,
        purchase.confirmedAt && formatArgentinaDateTime(purchase.confirmedAt),
      ]
        .filter(Boolean)
        .join(' · ')}
      title="Anular ingreso"
      busy={busy}
      hasDraft={Boolean(reason || negativeReason)}
      onDismiss={onDismiss}
    >
      {(requestDismiss) => (
        <form className="purchase-dialog-form" onSubmit={submit}>
          {error && !error.fields.reason && (
            <Alert tone="error">{error.message}</Alert>
          )}
          <p>
            Se descuentan las unidades que sumó ({units}). El historial queda
            guardado.
          </p>
          <Field
            label="Motivo"
            name="reason"
            maxLength={400}
            required
            value={reason}
            error={error?.fields.reason}
            onChange={(event) => setReason(event.target.value)}
          />
          {short && (
            <div className="purchase-note" role="alert">
              {short}{' '}
              {canAllowNegative
                ? 'Podés anular igual y dejar el stock en negativo.'
                : 'Pedile al Dueño que autorice el stock negativo.'}
            </div>
          )}
          {short && canAllowNegative && (
            <Field
              label="Por qué autorizás el stock negativo"
              name="negativeStockReason"
              maxLength={500}
              required
              value={negativeReason}
              onChange={(event) => setNegativeReason(event.target.value)}
            />
          )}
          <p className="purchase-note">
            Los costos no vuelven solos al valor anterior y los productos
            creados no se borran.
          </p>
          <div className="workspace-modal-actions">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={requestDismiss}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="danger-solid"
              disabled={busy || Boolean(short && !canAllowNegative)}
            >
              {busy ? 'Anulando…' : 'Anular ingreso'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
