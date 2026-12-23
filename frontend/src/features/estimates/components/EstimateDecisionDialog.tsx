import { useId, useRef, useState, type FormEvent } from 'react';
import { toApiError, type ApiError } from '../../../shared/api/http';
import { Modal } from '../../../shared/ui/Modal';
import {
  acceptEstimate,
  rejectEstimate,
  sendEstimate,
  type Estimate,
} from '../api/estimates';
import { dateOnly, estimateReference, pesos } from '../lib/format';
import { EstimateError, useDesktop } from './EstimateLayout';
import { EstimateRows } from './EstimateRows';

export type EstimateDecision = 'send' | 'accept' | 'reject';

const decisionLabels = {
  send: {
    title: 'Marcar como enviado',
    description: 'Se guarda una copia con sus precios y condiciones.',
    submit: 'Confirmar envío',
    error: 'No pudimos marcarlo como enviado.',
  },
  accept: {
    title: 'Registrar aceptación',
    description: 'Queda aceptado en la versión indicada.',
    submit: 'Confirmar aceptación',
    error: 'No pudimos registrar la aceptación.',
  },
  reject: {
    title: 'Registrar rechazo',
    description: 'La cotización sigue disponible en el historial.',
    submit: 'Confirmar rechazo',
    error: 'No pudimos registrar el rechazo.',
  },
} as const;

export function EstimateDecisionDialog({
  decision,
  estimate,
  onSaved,
  onDismiss,
  onRefresh,
}: Readonly<{
  decision: EstimateDecision;
  estimate: Estimate;
  onSaved: (estimate: Estimate) => void;
  onDismiss: () => void;
  onRefresh: () => void;
}>) {
  const desktop = useDesktop();
  const reasonId = useId();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<ApiError>();
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const labels = decisionLabels[decision];
  const version = estimate.version;
  const shouldRefresh =
    error?.status === 409 &&
    [
      'ESTIMATE_VERSION_MISMATCH',
      'INVALID_ESTIMATE_TRANSITION',
      'ESTIMATE_ALREADY_SENT',
    ].includes(error.code ?? '');

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (
      inFlight.current ||
      shouldRefresh ||
      (decision === 'accept' && version === null)
    )
      return;
    inFlight.current = true;
    setBusy(true);
    setError(undefined);
    try {
      let updated: Estimate;
      switch (decision) {
        case 'send':
          updated = await sendEstimate(estimate.id);
          break;
        case 'accept':
          updated = await acceptEstimate(estimate.id, version!);
          break;
        case 'reject':
          updated = await rejectEstimate(estimate.id, reason.trim());
          break;
      }
      onSaved(updated);
    } catch (cause) {
      setError(toApiError(cause));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal
      title={labels.title}
      eyebrow="Presupuestos"
      description={labels.description}
      busy={busy}
      onDismiss={onDismiss}
    >
      <form
        className="quote-dialog-form"
        onSubmit={(event) => void submit(event)}
        aria-busy={busy}
      >
        <EstimateRows
          rows={[
            ['Presupuesto', estimateReference(estimate)],
            ['Vigencia', dateOnly(estimate.validUntil)],
            ['Total', pesos(estimate.total)],
          ]}
        />
        {decision === 'reject' && (
          <div className="field">
            <label htmlFor={reasonId}>Motivo del rechazo (opcional)</label>
            <textarea
              id={reasonId}
              value={reason}
              maxLength={500}
              rows={3}
              disabled={busy}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
        )}
        {error && (
          <EstimateError title={labels.error} message={error.message} />
        )}
        <div className="workspace-modal-actions">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={onDismiss}
          >
            Cancelar
          </button>
          {shouldRefresh ? (
            <button type="button" onClick={onRefresh}>
              Actualizar ficha
            </button>
          ) : (
            <button
              type="submit"
              className={decision === 'reject' ? 'danger-solid' : undefined}
              aria-label={busy ? undefined : labels.submit}
              disabled={busy || (decision === 'accept' && version === null)}
            >
              {busy ? 'Registrando…' : desktop ? labels.submit : 'Confirmar'}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
