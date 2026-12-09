import { useQuery } from '../../../shared/api/useQuery';
import { formatDateTime } from '../../../shared/lib/format';
import { VehicleQueryError } from '../../vehicles/components/VehicleQueryError';
import { getWorkOrderHistory } from '../api/work-orders';
import { statusLabels } from '../lib/status';

export function WorkOrderHistory({ id }: Readonly<{ id: string }>) {
  const { result, retry } = useQuery(getWorkOrderHistory, id);
  return (
    <section className="work-order-panel work-order-edit-panel">
      <h2>Historial de la orden</h2>
      {result.status === 'loading' && <output>Cargando historial…</output>}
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
                <strong>
                  {event.fromStatus && `${statusLabels[event.fromStatus]} → `}
                  {statusLabels[event.toStatus]}
                </strong>
                <p>
                  <time dateTime={event.createdAt}>
                    {formatDateTime(event.createdAt)}
                  </time>
                  {' · '}
                  {event.user?.name ?? 'Usuario no disponible'}
                </p>
                {event.note && <p>{event.note}</p>}
              </li>
            ))}
          </ol>
        ))}
    </section>
  );
}
