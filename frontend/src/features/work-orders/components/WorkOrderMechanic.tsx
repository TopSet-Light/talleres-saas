import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import { useQuery } from '../../../shared/api/useQuery';
import { VehicleQueryError } from '../../vehicles/components/VehicleQueryError';
import {
  assignMechanic,
  listMechanics,
  type WorkOrderDetail,
} from '../api/work-orders';
import { useWorkOrderMutation } from '../hooks/useWorkOrderMutation';
import { WorkOrderMutationError } from './WorkOrderMutationError';

export function WorkOrderMechanic({
  order,
  onSaved,
  onPending,
  onCancel,
}: Readonly<{
  order: Pick<WorkOrderDetail, 'id' | 'mechanic' | 'editVersion'>;
  onSaved: (order: WorkOrderDetail) => void;
  onPending: (pending: boolean) => void;
  onCancel?: () => void;
}>) {
  const { result, retry } = useQuery(listMechanics, order.id);
  const { run, pending, error } = useWorkOrderMutation(onPending);
  if (result.status === 'loading')
    return <RecordSkeleton label="Cargando mecánicos…" variant="compact" />;
  if (result.status === 'error')
    return (
      <VehicleQueryError
        title="No pudimos cargar los mecánicos."
        message={result.message}
        retry={retry}
      />
    );
  const mechanic = order.mechanic;
  const assigned = mechanic?.id ?? '';
  const inactive =
    mechanic && !result.data.some(({ id }) => id === mechanic.id);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const mechanicValue = new FormData(event.currentTarget).get('mechanic');
        const mechanicId =
          typeof mechanicValue === 'string' ? mechanicValue : '';
        if (mechanicId === assigned) return;
        void run(async () =>
          onSaved(
            await assignMechanic(
              order.id,
              mechanicId || null,
              order.editVersion,
            ),
          ),
        );
      }}
    >
      <fieldset className="work-order-main" disabled={pending} key={assigned}>
        <label className="field">
          <span>Mecánico responsable</span>
          <select name="mechanic" defaultValue={assigned}>
            <option value="">Sin asignar</option>
            {inactive && (
              <option value={mechanic.id} disabled>
                {mechanic.name} (inactivo)
              </option>
            )}
            {result.data.map(({ id, name }) => (
              <option value={id} key={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <WorkOrderMutationError error={error} />
      </fieldset>
      <div className="workspace-modal-actions workspace-modal-actions-primary-first">
        <button type="submit" disabled={pending}>
          {pending ? 'Guardando…' : 'Guardar asignación'}
        </button>
        {onCancel && (
          <button
            type="button"
            className="secondary"
            disabled={pending}
            onClick={onCancel}
          >
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
