import type { QueryResult } from '../../../shared/api/useQuery';
import { labels, today } from '../../appointments/lib/calendar';
import type { Appointment } from '../../appointments/api/appointments';
import { vehicleName } from '../../vehicles/lib/format';
import type { PendingDelivery, PendingEstimate } from '../api/dashboard';
import {
  DashboardList,
  DashboardRow,
  DashboardSection,
} from './DashboardSection';

type Source<T> = { result: QueryResult<T>; retry: () => void } | null;
type Tone = 'info' | 'success' | 'danger' | 'neutral';
type TodayItem = {
  id: string;
  /** Hora `HH:MM` para ordenar; los ítems sin hora van al final. */
  sortKey: string;
  /** Hora o fecha a mostrar; sin dato, la fila no lleva referencia. */
  time?: string;
  to: string;
  title: string;
  description?: string | null;
  /** Patente del vehículo; `null` si el ítem no tiene uno identificado. */
  plate: string | null;
  badge: { label: string; tone: Tone };
};

const appointmentTone: Record<Appointment['status'], Tone> = {
  SCHEDULED: 'neutral',
  RECEIVED: 'info',
  CANCELLED: 'neutral',
  NO_SHOW: 'danger',
};

const argentina = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Argentina/Buenos_Aires',
    ...options,
  });
const dayOf = argentina({ year: 'numeric', month: '2-digit', day: '2-digit' });
const hourOf = argentina({ hour: '2-digit', minute: '2-digit', hour12: false });
const shortDay = new Intl.DateTimeFormat('es-AR', {
  timeZone: 'America/Argentina/Buenos_Aires',
  day: 'numeric',
  month: 'short',
});

function appointmentItem(item: Appointment): TodayItem {
  return {
    id: 'turno-' + item.id,
    sortKey: item.start,
    time: item.start,
    to: '/agenda/' + encodeURIComponent(item.id),
    title:
      'Turno · ' +
      (item.customer?.name ||
        item.contactName ||
        item.customer?.phone ||
        item.contactPhone ||
        'Sin cliente'),
    description: [
      item.vehicle ? vehicleName(item.vehicle) : item.vehicleDescription,
      item.reason,
    ]
      .filter(Boolean)
      .join(' · '),
    plate: item.vehicle?.plate ?? item.vehiclePlate ?? null,
    badge: { label: labels[item.status], tone: appointmentTone[item.status] },
  };
}

function deliveryItem(order: PendingDelivery, day: string): TodayItem {
  const due = order.estimatedDeliveryAt
    ? new Date(order.estimatedDeliveryAt)
    : null;
  const dueToday = due !== null && dayOf.format(due) === day;
  const late = due !== null && due.getTime() < Date.now();
  return {
    id: 'entrega-' + order.id,
    // Las atrasadas encabezan la lista; las de hoy, por hora; el resto al final.
    sortKey: late && !dueToday ? '00:00' : dueToday ? hourOf.format(due) : '~',
    time: dueToday
      ? hourOf.format(due)
      : due
        ? shortDay.format(due)
        : undefined,
    to: `/ordenes/${order.id}`,
    title: `Entregar ${order.number} · ${vehicleName(order.vehicle)}`,
    plate: order.vehicle.plate,
    badge: late
      ? { label: 'Entrega atrasada', tone: 'danger' }
      : { label: 'Listo para entregar', tone: 'success' },
  };
}

function estimateItem(estimate: PendingEstimate): TodayItem {
  return {
    id: 'presupuesto-' + estimate.id,
    sortKey: '~',
    to: `/presupuestos/${estimate.id}`,
    title: `${estimate.number} · ${
      estimate.customer?.name ?? estimate.contactName ?? 'Contacto sin nombre'
    }`,
    description: 'Presupuesto sin respuesta',
    plate: estimate.vehicle?.plate ?? null,
    badge: { label: 'Vence hoy', tone: 'danger' },
  };
}

// Junta las consultas habilitadas: si alguna falla, el reintento repite solo esa.
function combine(sources: Source<TodayItem[]>[]) {
  const active = sources.filter((source) => source !== null);
  const failed = active.filter(({ result }) => result.status === 'error');
  let result: QueryResult<TodayItem[]>;
  if (failed[0]?.result.status === 'error') {
    result = failed[0].result;
  } else if (active.some(({ result }) => result.status === 'loading')) {
    result = { status: 'loading' };
  } else {
    result = {
      status: 'success',
      data: active
        .flatMap(({ result }) =>
          result.status === 'success' ? result.data : [],
        )
        // Comparación por código: «~» (sin hora) queda después de cualquier «HH:MM».
        .sort((a, b) =>
          a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0,
        ),
    };
  }
  return { result, retry: () => failed.forEach(({ retry }) => retry()) };
}

function mapSource<T>(
  source: Source<T>,
  toItems: (data: T) => TodayItem[],
): Source<TodayItem[]> {
  if (!source) return null;
  const { result, retry } = source;
  return {
    retry,
    result:
      result.status === 'success'
        ? { status: 'success', data: toItems(result.data) }
        : result,
  };
}

export function TodaySection({
  appointments,
  deliveries,
  estimates,
}: Readonly<{
  appointments: Source<Appointment[]>;
  deliveries: Source<{ items: PendingDelivery[] }>;
  estimates: Source<{ items: PendingEstimate[] }>;
}>) {
  const day = today();
  const combined = combine([
    mapSource(appointments, (items) =>
      items
        .filter(({ date, status }) => date === day && status !== 'CANCELLED')
        .map(appointmentItem),
    ),
    mapSource(deliveries, ({ items }) =>
      items.map((order) => deliveryItem(order, day)),
    ),
    mapSource(estimates, ({ items }) =>
      items.filter(({ validUntil }) => validUntil === day).map(estimateItem),
    ),
  ]);
  return (
    <DashboardSection
      {...combined}
      id="para-atender-hoy"
      title="Para atender hoy"
      subtitle="Turnos, entregas y presupuestos que vencen"
      link={
        appointments
          ? { to: '/agenda', label: 'Ver agenda' }
          : { to: '/ordenes', label: 'Ver órdenes' }
      }
    >
      {(items) => (
        <DashboardList
          items={items}
          empty="No hay turnos, entregas ni presupuestos que venzan hoy."
        >
          {(item) => (
            <DashboardRow
              to={item.to}
              reference={item.time}
              title={item.title}
              description={item.description}
              plate={item.plate}
              detail={
                <span className="dashboard-badge" data-tone={item.badge.tone}>
                  {item.badge.label}
                </span>
              }
            />
          )}
        </DashboardList>
      )}
    </DashboardSection>
  );
}
