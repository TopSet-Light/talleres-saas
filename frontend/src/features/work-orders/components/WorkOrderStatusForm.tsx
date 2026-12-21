import { useState } from 'react';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import { Alert } from '../../../shared/ui/Alert';
import { Modal } from '../../../shared/ui/Modal';
import {
  changeWorkOrderStatus,
  type WorkOrderCard,
  type WorkOrderDetail,
  type WorkOrderStatus,
} from '../api/work-orders';
import { useWorkOrderMutation } from '../hooks/useWorkOrderMutation';
import { statusConfirmation, statusLabels } from '../lib/status';
import { WorkOrderMutationError } from './WorkOrderMutationError';

type StatusOrder = Pick<
  WorkOrderCard,
  | 'inspectionSummary'
  | 'id'
  | 'number'
  | 'status'
  | 'statusVersion'
  | 'allowedTransitions'
> &
  Pick<WorkOrderDetail, 'inspection' | 'inspectionPoints'>;

const confirmationLabels = {
  change: 'Confirmar estado',
  finish: 'Confirmar listo para entregar',
  deliver: 'Confirmar finalización',
  cancel: 'Confirmar cancelación',
};

export function WorkOrderStatusActions({
  order,
  initialTarget,
  summary = false,
  onAssign,
  onDismiss,
  onChanged,
  onReload,
  onPending,
}: Readonly<{
  order: StatusOrder;
  initialTarget?: WorkOrderStatus;
  summary?: boolean;
  onAssign?: () => void;
  onDismiss?: () => void;
  onChanged: (updated: WorkOrderDetail) => void;
  onReload: () => void;
  onPending?: (pending: boolean) => void;
}>) {
  const [action, setAction] = useState<
    keyof typeof confirmationLabels | undefined
  >(
    initialTarget
      ? statusConfirmation(initialTarget)
      : summary
        ? undefined
        : 'change',
  );
  const [more, setMore] = useState(false);
  const [target, setTarget] = useState(initialTarget);
  const [noteError, setNoteError] = useState(false);
  const { run, pending, error, clearError } = useWorkOrderMutation(onPending);
  const transitions = order.allowedTransitions ?? [];
  const canCancel = transitions.includes('CANCELLED');
  const statusOptions = transitions.filter((status) => status !== 'CANCELLED');
  const canDeliver = transitions.includes('DELIVERED');
  if (!transitions.length && !onAssign) return null;

  function open(next: typeof action, status?: WorkOrderStatus) {
    clearError();
    setNoteError(false);
    setMore(false);
    setAction(next);
    setTarget(status);
  }

  if (!action) {
    const extraActions = (
      <>
        {statusOptions.length > 0 && (
          <button
            type="button"
            className="secondary"
            onClick={() => open('change')}
          >
            Cambiar estado
          </button>
        )}
        {onAssign && (
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setMore(false);
              onAssign();
            }}
          >
            Asignar mecánico
          </button>
        )}
      </>
    );
    return (
      <div className="work-order-actions ot-status-row">
        {canDeliver && (
          <button type="button" onClick={() => open('deliver', 'DELIVERED')}>
            Finalizar orden
          </button>
        )}
        {canCancel && (
          <button
            type="button"
            className="danger"
            onClick={() => open('cancel', 'CANCELLED')}
          >
            Cancelar orden
          </button>
        )}
        {summary && (statusOptions.length > 0 || onAssign) && (
          <button
            type="button"
            className="secondary"
            aria-haspopup="dialog"
            aria-label="Más acciones"
            onClick={() => setMore(true)}
          >
            •••
          </button>
        )}
        {more && (
          <Modal
            title="Más acciones"
            dockedForm
            busy={false}
            onDismiss={() => setMore(false)}
          >
            <div className="work-order-action-menu">{extraActions}</div>
          </Modal>
        )}
      </div>
    );
  }

  const submitLabel = pending ? 'Guardando…' : confirmationLabels[action];
  const cancelling = action === 'cancel';

  const form = (
    <form
      className="work-order-status-form"
      aria-label={`${cancelling ? 'Cancelar orden' : 'Estado de'} ${order.number}`}
      onSubmit={(event) => {
        event.preventDefault();
        if (!target || !transitions.includes(target)) return;
        const values = new FormData(event.currentTarget);
        const noteValue = values.get('note');
        const note = typeof noteValue === 'string' ? noteValue.trim() : '';
        if (cancelling && !note) {
          setNoteError(true);
          return;
        }
        void run(async () => {
          const updated = await changeWorkOrderStatus(
            order,
            target,
            note || null,
          );
          setAction(undefined);
          onChanged(updated);
        });
      }}
    >
      <fieldset disabled={pending} className="work-order-main">
        {(target === 'READY_FOR_DELIVERY' ||
          (target === 'DELIVERED' && order.status !== 'READY_FOR_DELIVERY')) &&
          (order.inspectionSummary?.reviewed ??
            order.inspection?.checks.filter((c) => c.result !== 'pending')
              .length ??
            0) <
            (order.inspectionSummary?.total ??
              order.inspection?.checks.length ??
              order.inspectionPoints?.length ??
              8) && (
            <p role="status">
              Quedan puntos sin revisar en el control general. Podés finalizar
              igualmente.
            </p>
          )}
        {cancelling && (
          <>
            <h3>Cancelar orden de trabajo</h3>
            <Alert tone="info">
              <div className="workspace-modal-info">
                <InfoOutlined fontSize="small" aria-hidden="true" />
                <span>
                  La orden {order.number} quedará cancelada. El motivo, la fecha
                  y el responsable quedarán en el historial.
                </span>
              </div>
            </Alert>
          </>
        )}
        <p>
          Estado actual <strong>{statusLabels[order.status]}</strong>
        </p>
        {action === 'change' ? (
          <label className="field">
            Próximo estado{' '}
            <select
              value={target ?? ''}
              required
              onChange={(event) =>
                setTarget(event.currentTarget.value as WorkOrderStatus)
              }
            >
              <option value="">Elegí un estado</option>
              {statusOptions.map((status) => (
                <option key={status} value={status}>
                  {statusLabels[status]}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p>
            Nuevo estado <strong>{target && statusLabels[target]}</strong>
          </p>
        )}
        <label className="field">
          {cancelling ? 'Motivo de la cancelación' : 'Observación'}
          <textarea
            name="note"
            rows={2}
            maxLength={1000}
            required={cancelling}
            aria-invalid={noteError || Boolean(error?.fields.note) || undefined}
            onChange={() => setNoteError(false)}
          />
        </label>
        {noteError && (
          <p className="field-error" role="alert">
            Ingresá el motivo de la cancelación.
          </p>
        )}
        <WorkOrderMutationError error={error} />
        <div className="work-order-actions">
          <button
            type="submit"
            className={cancelling ? 'danger' : undefined}
            disabled={!target || error?.code === 'STATUS_CHANGED'}
          >
            {submitLabel}
          </button>
          {error?.code === 'STATUS_CHANGED' && (
            <button type="button" className="secondary" onClick={onReload}>
              Recargar estado
            </button>
          )}
          <button
            type="button"
            className="secondary"
            onClick={() => {
              if (onDismiss) onDismiss();
              else setAction(undefined);
            }}
          >
            Volver
          </button>
        </div>
      </fieldset>
    </form>
  );
  return summary ? (
    <Modal
      title={cancelling ? 'Cancelar orden' : confirmationLabels[action]}
      dockedForm
      busy={pending}
      onDismiss={() => setAction(undefined)}
    >
      {form}
    </Modal>
  ) : (
    form
  );
}
