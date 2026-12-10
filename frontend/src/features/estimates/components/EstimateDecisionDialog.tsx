import { useId, useRef, useState, type FormEvent } from 'react';
import { toApiError, type ApiError } from '../../../shared/api/http';
import { Modal } from '../../../shared/ui/Modal';
import {
  acceptEstimate,
  rejectEstimate,
  sendEstimate,
  type Estimate,
} from '../api/estimates';
import { dateOnly, pesos } from '../lib/format';
import { EstimateError } from './EstimateLayout';

export type EstimateDecision = 'send' | 'accept' | 'reject';

const decisionLabels = {
  send: {
    title: 'Marcar como enviado',
    description:
      'Se guardará una copia de la cotización emitida con sus conceptos, precios y condiciones.',
    submit: 'Confirmar envío',
    error: 'No pudimos marcarlo como enviado.',
  },
  accept: {
    title: 'Registrar aceptación',
    description: 'El presupuesto quedará aceptado en la versión indicada.',
    submit: 'Confirmar aceptación',
    error: 'No pudimos registrar la aceptación.',
  },
  reject: {
    title: 'Registrar rechazo',
    description: 'La cotización seguirá disponible en el historial del taller.',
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
    <Modal title={labels.title} busy={busy} size="form" onDismiss={onDismiss}>
      <form
        className="estimate-fields"
        onSubmit={(event) => void submit(event)}
        aria-busy={busy}
      >
        <p>{labels.description}</p>
        <dl className="estimate-amounts">
          <div>
            <dt>Presupuesto</dt>
            <dd>{estimate.number}</dd>
          </div>
          {version !== null && (
            <div>
              <dt>Versión emitida</dt>
              <dd>{version}</dd>
            </div>
          )}
          <div>
            <dt>Vigencia</dt>
            <dd>{dateOnly(estimate.validUntil)}</dd>
          </div>
          <div className="estimate-total">
            <dt>Total</dt>
            <dd>{pesos(estimate.total)}</dd>
          </div>
        </dl>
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
        <div className="estimate-actions">
          {shouldRefresh ? (
            <button type="button" onClick={onRefresh}>
              Actualizar ficha
            </button>
          ) : (
            <button
              type="submit"
              disabled={busy || (decision === 'accept' && version === null)}
            >
              {busy ? 'Registrando…' : labels.submit}
            </button>
          )}
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={onDismiss}
          >
            Cancelar
          </button>
        </div>
      </form>
    </Modal>
  );
}
