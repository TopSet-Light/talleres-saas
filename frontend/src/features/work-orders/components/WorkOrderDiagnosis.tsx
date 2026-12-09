import { formatDateTime } from '../../../shared/lib/format';
import { saveDiagnosis, type WorkOrderDetail } from '../api/work-orders';
import { useWorkOrderMutation } from '../hooks/useWorkOrderMutation';
import { WorkOrderMutationError } from './WorkOrderMutationError';

export function WorkOrderDiagnosis({
  order,
  canEdit,
  onSaved,
  onPending,
}: Readonly<{
  order: WorkOrderDetail;
  canEdit: boolean;
  onSaved: (order: WorkOrderDetail) => void;
  onPending: (pending: boolean) => void;
}>) {
  const { run, pending, error } = useWorkOrderMutation(onPending);
  return (
    <section className="work-order-panel work-order-edit-panel">
      <h2>Diagnóstico</h2>
      {order.diagnosisAt && (
        <p className="muted">
          {[order.diagnosisBy?.name, formatDateTime(order.diagnosisAt)]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const diagnosis = data.get('diagnosis');
          const notes = data.get('notes');
          void run(async () => {
            const updated = await saveDiagnosis(order.id, {
              diagnosis: typeof diagnosis === 'string' ? diagnosis.trim() : '',
              technicalNotes:
                typeof notes === 'string' ? notes.trim() || null : null,
            });
            onSaved(updated);
          });
        }}
      >
        <fieldset
          key={order.diagnosisAt}
          className="work-order-main"
          disabled={pending}
        >
          <label className="field">
            Diagnóstico{' '}
            <textarea
              name="diagnosis"
              readOnly={!canEdit}
              required
              maxLength={4000}
              rows={3}
              defaultValue={order.diagnosis ?? ''}
            />
          </label>
          <label className="field">
            Observaciones técnicas{' '}
            <textarea
              name="notes"
              readOnly={!canEdit}
              maxLength={4000}
              rows={3}
              defaultValue={order.technicalNotes ?? ''}
            />
          </label>
          <WorkOrderMutationError error={error} />
          {canEdit && (
            <button className="work-order-next" type="submit">
              {pending ? 'Guardando…' : 'Guardar diagnóstico'}
            </button>
          )}
        </fieldset>
      </form>
    </section>
  );
}
