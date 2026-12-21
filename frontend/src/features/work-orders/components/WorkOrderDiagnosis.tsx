import { useState } from 'react';
import { formatDateTime } from '../../../shared/lib/format';
import { Modal } from '../../../shared/ui/Modal';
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
  const { run, pending, error, clearError } = useWorkOrderMutation(onPending);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(false);
  const loaded = Boolean(order.diagnosis);

  function open() {
    clearError();
    setDraft(false);
    setEditing(true);
  }

  return (
    <section
      className="work-order-panel work-order-edit-panel"
      aria-labelledby="ot-diagnosis-title"
    >
      <h2 id="ot-diagnosis-title">Diagnóstico</h2>
      {order.diagnosisAt && (
        <p className="muted">
          {[order.diagnosisBy?.name, formatDateTime(order.diagnosisAt)]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      {loaded ? (
        <dl className="work-order-diagnosis">
          <div>
            <dt>Diagnóstico</dt>
            <dd>{order.diagnosis}</dd>
          </div>
          {order.technicalNotes && (
            <div>
              <dt>Observaciones técnicas</dt>
              <dd>{order.technicalNotes}</dd>
            </div>
          )}
        </dl>
      ) : (
        <p className="muted">Todavía no hay diagnóstico cargado.</p>
      )}
      {canEdit && (
        <button
          type="button"
          className={loaded ? 'secondary work-order-next' : 'work-order-next'}
          aria-haspopup="dialog"
          disabled={pending}
          onClick={open}
        >
          {loaded ? 'Editar diagnóstico' : 'Cargar diagnóstico'}
        </button>
      )}
      {canEdit && editing && (
        <Modal
          title={loaded ? 'Editar diagnóstico' : 'Cargar diagnóstico'}
          eyebrow="Orden de trabajo"
          dockedForm
          busy={pending}
          hasDraft={draft}
          onDismiss={() => setEditing(false)}
        >
          {(requestDismiss) => (
            <form
              onChange={() => setDraft(true)}
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                const diagnosis = data.get('diagnosis');
                const notes = data.get('notes');
                void run(async () => {
                  const updated = await saveDiagnosis(order.id, {
                    diagnosis:
                      typeof diagnosis === 'string' ? diagnosis.trim() : '',
                    technicalNotes:
                      typeof notes === 'string' ? notes.trim() || null : null,
                  });
                  setEditing(false);
                  onSaved(updated);
                });
              }}
            >
              <fieldset className="work-order-main" disabled={pending}>
                <label className="field">
                  Diagnóstico{' '}
                  <textarea
                    name="diagnosis"
                    required
                    maxLength={4000}
                    rows={4}
                    defaultValue={order.diagnosis ?? ''}
                  />
                </label>
                <label className="field">
                  Observaciones técnicas{' '}
                  <textarea
                    name="notes"
                    maxLength={4000}
                    rows={3}
                    defaultValue={order.technicalNotes ?? ''}
                  />
                </label>
                <WorkOrderMutationError error={error} />
              </fieldset>
              <div className="workspace-modal-actions">
                <button
                  type="button"
                  className="secondary"
                  disabled={pending}
                  onClick={requestDismiss}
                >
                  Cancelar
                </button>
                <button type="submit" disabled={pending}>
                  {pending ? 'Guardando…' : 'Guardar diagnóstico'}
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </section>
  );
}
