import { useState } from 'react';
import {
  changeWorkOrderStatus,
  type WorkOrderCard,
  type WorkOrderDetail,
  type WorkOrderStatus,
} from '../api/work-orders';
import { useWorkOrderMutation } from '../hooks/useWorkOrderMutation';
import { statusLabels } from '../lib/status';
import { WorkOrderMutationError } from './WorkOrderMutationError';

type StatusOrder = Pick<
  WorkOrderCard,
  'id' | 'number' | 'status' | 'statusVersion' | 'allowedTransitions'
>;

const confirmationLabels = {
  change: 'Confirmar estado',
  finish: 'Confirmar finalización',
  deliver: 'Confirmar entrega',
};

export function WorkOrderStatusActions({
  order,
  onChanged,
  onReload,
  onPending,
}: Readonly<{
  order: StatusOrder;
  onChanged: (updated: WorkOrderDetail) => void;
  onReload: () => void;
  onPending?: (pending: boolean) => void;
}>) {
  const [action, setAction] = useState<keyof typeof confirmationLabels>();
  const [target, setTarget] = useState<WorkOrderStatus>();
  const { run, pending, error } = useWorkOrderMutation(onPending);
  const transitions = order.allowedTransitions ?? [];
  const canFinish = transitions.includes('READY_FOR_DELIVERY');
  const canDeliver = transitions.includes('DELIVERED');
  if (!transitions.length) return null;

  function open(next: typeof action, status?: WorkOrderStatus) {
    setAction(next);
    setTarget(status);
  }

  if (!action) {
    return (
      <div className="work-order-actions">
        <button
          type="button"
          className="secondary"
          onClick={() => open('change')}
        >
          Cambiar estado
        </button>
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
      </div>
    );
  }

  const submitLabel = pending ? 'Guardando…' : confirmationLabels[action];

  return (
    <form
      className="work-order-status-form"
      aria-label={`Estado de ${order.number}`}
      onSubmit={(event) => {
        event.preventDefault();
        if (!target || !transitions.includes(target)) return;
        const values = new FormData(event.currentTarget);
        const noteValue = values.get('note');
        const note = typeof noteValue === 'string' ? noteValue.trim() : '';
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
              {transitions.map((status) => (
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
          {target === 'CANCELLED' ? 'Motivo de la cancelación' : 'Observación'}
          <textarea
            name="note"
            rows={2}
            maxLength={1000}
            required={target === 'CANCELLED'}
          />
        </label>
        <WorkOrderMutationError error={error} />
        <div className="work-order-actions">
          <button
            type="submit"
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
