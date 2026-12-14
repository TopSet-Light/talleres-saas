import { useState } from 'react';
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
  finish: 'Confirmar finalización',
  deliver: 'Confirmar entrega',
  cancel: 'Confirmar cancelación',
};

export function WorkOrderStatusActions({
  order,
  initialTarget,
  onChanged,
  onReload,
  onPending,
}: Readonly<{
  order: StatusOrder;
  initialTarget?: WorkOrderStatus;
  onChanged: (updated: WorkOrderDetail) => void;
  onReload: () => void;
  onPending?: (pending: boolean) => void;
}>) {
  const [action, setAction] = useState<
    keyof typeof confirmationLabels | undefined
  >(initialTarget ? statusConfirmation(initialTarget) : undefined);
  const [target, setTarget] = useState(initialTarget);
  const [noteError, setNoteError] = useState(false);
  const { run, pending, error, clearError } = useWorkOrderMutation(onPending);
  const transitions = order.allowedTransitions ?? [];
  const canCancel = transitions.includes('CANCELLED');
  const statusOptions = transitions.filter((status) => status !== 'CANCELLED');
  const canFinish = transitions.includes('READY_FOR_DELIVERY');
  const canDeliver = transitions.includes('DELIVERED');
  if (!transitions.length) return null;

  function open(next: typeof action, status?: WorkOrderStatus) {
    clearError();
    setNoteError(false);
    setAction(next);
    setTarget(status);
  }

  if (!action) {
    return (
      <div className="work-order-actions">
        {statusOptions.length > 0 && (
          <button
            type="button"
            className="secondary"
            onClick={() => open('change')}
          >
            Cambiar estado
          </button>
        )}
        {canFinish && (
          <button
            type="button"
            onClick={() => open('finish', 'READY_FOR_DELIVERY')}
          >
            Finalizar orden
          </button>
        )}
        {canDeliver && (
          <button type="button" onClick={() => open('deliver', 'DELIVERED')}>
            Registrar entrega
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
      </div>
    );
  }

  const submitLabel = pending ? 'Guardando…' : confirmationLabels[action];
  const cancelling = action === 'cancel';

  return (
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
            <p>
              La orden {order.number} quedará cancelada. El motivo, la fecha y
              el responsable quedarán en el historial.
            </p>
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
            onClick={() => setAction(undefined)}
          >
            Volver
          </button>
        </div>
      </fieldset>
    </form>
  );
}
