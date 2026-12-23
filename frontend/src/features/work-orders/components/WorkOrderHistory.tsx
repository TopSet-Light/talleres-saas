import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import { useQuery } from '../../../shared/api/useQuery';
import {
  formatDateTime,
  formatArgentinaDateTime,
} from '../../../shared/lib/format';
import { VehicleQueryError } from '../../vehicles/components/VehicleQueryError';
import { getWorkOrderHistory, type OrderEdit } from '../api/work-orders';
import { statusLabels } from '../lib/status';

const labels: Record<keyof OrderEdit, string> = {
  customerId: 'Cliente',
  vehicleId: 'Vehículo',
  mileage: 'Kilometraje',
  receivedAt: 'Ingreso',
  estimatedDeliveryAt: 'Entrega estimada',
  reportedIssue: 'Problema informado',
  mechanicId: 'Mecánico',
};
function display(
  field: keyof OrderEdit,
  value: string | number | null,
  label: string | null,
) {
  if (label) return label;
  if (value === null) return 'Sin informar';
  if (field === 'receivedAt' || field === 'estimatedDeliveryAt')
    return formatArgentinaDateTime(String(value));
  return typeof value === 'number'
    ? value.toLocaleString('es-AR') + ' km'
    : value;
}
export function WorkOrderHistory({ id }: Readonly<{ id: string }>) {
  const { result, retry } = useQuery(getWorkOrderHistory, id);
  return (
    <section className="work-order-panel work-order-edit-panel">
      <h2>Historial de la orden</h2>
      {result.status === 'loading' && (
        <RecordSkeleton label="Cargando historial…" variant="rows" />
      )}
      {result.status === 'error' && (
        <VehicleQueryError
          title="No pudimos cargar el historial."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' &&
        (result.data.length === 0 ? (
          <p>Todavía no hay cambios de estado registrados.</p>
        ) : (
          <ol className="work-order-records">
            {result.data.map((event) => (
              <li key={event.id}>
                {'changes' in event ? (
                  <strong>Orden editada</strong>
                ) : (
                  <strong>
                    {event.fromStatus && `${statusLabels[event.fromStatus]} → `}
                    {statusLabels[event.toStatus]}
                  </strong>
                )}
                <p>
                  <time dateTime={event.createdAt}>
                    {formatDateTime(event.createdAt)}
                  </time>
                  {' · '}
                  {event.user?.name ?? 'Usuario no disponible'}
                </p>
                {'changes' in event ? (
                  <>
                    <p>{event.reason}</p>
                    <ul>
                      {event.changes.map((c) => (
                        <li key={c.field}>
                          <strong>{labels[c.field]}</strong> ·{' '}
                          {display(c.field, c.before, c.beforeLabel)} →{' '}
                          {display(c.field, c.after, c.afterLabel)}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  event.note && <p>{event.note}</p>
                )}
              </li>
            ))}
          </ol>
        ))}
    </section>
  );
}
