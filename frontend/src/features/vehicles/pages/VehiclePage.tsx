import { Link, useLocation, useParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { useMe } from '../../auth/providers/session';
import { listCustomers } from '../../customers/api/customers';
import { CustomerBack } from '../../customers/components/CustomerBack';
import { customerName } from '../../customers/lib/format';
import {
  getVehicle,
  getVehicleHistory,
  type Vehicle,
  type VehicleRepair,
} from '../api/vehicles';
import { VehicleQueryError } from '../components/VehicleQueryError';
import { VehicleNotes } from '../components/VehicleNotes';
import { VehicleOwnership } from '../components/VehicleOwnership';
import { VehiclePhotos } from '../components/VehiclePhotos';
import { vehicleMileage, vehicleName, vehiclePlate } from '../lib/format';
import { orderPath } from '../../work-orders/api/work-orders';
import { WorkOrderStatusBadge } from '../../work-orders/components/WorkOrderHeader';

const repairDate = new Intl.DateTimeFormat('es-AR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'America/Argentina/Buenos_Aires',
});

export function VehiclePage() {
  const { id = '' } = useParams();
  const { search, state } = useLocation();
  const { result, retry } = useQuery(getVehicle, id);
  const sourceCustomerId = state?.sourceCustomerId as string | undefined;
  const back = sourceCustomerId
    ? `/clientes/${encodeURIComponent(sourceCustomerId)}${state?.customerSearch ?? ''}#vehiculos`
    : `/vehiculos${search}`;

  return (
    <main className="vehicle-page">
      <div className={sourceCustomerId ? undefined : 'vehicle-mobile'}>
        <CustomerBack to={back}>
          {sourceCustomerId ? 'Volver al cliente' : 'Vehículos'}
        </CustomerBack>
      </div>
      {result.status === 'loading' && <output>Cargando ficha…</output>}
      {result.status === 'error' && (
        <VehicleQueryError
          title="No pudimos cargar la ficha."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' && (
        <VehicleDetail key={id} vehicle={result.data} />
      )}
    </main>
  );
}

function VehicleDetail({ vehicle }: Readonly<{ vehicle: Vehicle }>) {
  const me = useMe();
  const { search, state } = useLocation();
  const canWrite = me?.permissions.includes('customers.write') ?? false;
  const name = vehicleName(vehicle);
  const plate = vehiclePlate(vehicle.plate);
  const facts = [
    vehicle.year,
    vehicleMileage(vehicle.mileage),
    vehicle.vin ? `VIN ${vehicle.vin}` : 'VIN pendiente',
    !vehicle.active && 'Archivado',
  ];
  const canOpen = me?.permissions.includes('workOrders.open');
  const edit = canWrite && (
    <Link
      to={`/vehiculos/${vehicle.id}/editar${search}`}
      state={state}
      className="button-link vehicle-edit"
    >
      Editar vehículo
    </Link>
  );

  return (
    <>
      {state?.vehicleSaved && (
        <output className="vehicle-panel">
          {state.vehicleSaved === 'created'
            ? 'Vehículo guardado correctamente.'
            : 'Cambios guardados correctamente.'}
        </output>
      )}
      <header className="vehicle-heading vehicle-detail-heading">
        <div>
          <p className="vehicle-eyebrow">Vehículos / Ficha</p>
          <h1>
            {name}
            <span className="vehicle-desktop"> · {plate}</span>
          </h1>
          <p>
            <span className="vehicle-mobile">{plate} · </span>
            {facts.filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="vehicle-actions">
          {edit}
          {canOpen && vehicle.active && (
            <Link
              className="button-link"
              to={`/vehiculos/${vehicle.id}/ingreso${search}`}
            >
              Nuevo ingreso
            </Link>
          )}
        </div>
      </header>
      <div className="vehicle-detail-grid">
        <div className="vehicle-detail-primary">
          <VehicleHistory id={vehicle.id} />
          <section
            className="vehicle-panel vehicle-evidence"
            aria-labelledby="vehicle-evidence-title"
          >
            <h2 id="vehicle-evidence-title">Fotos y observaciones</h2>
            <VehiclePhotos vehicleId={vehicle.id} canWrite={canWrite} />
            <VehicleNotes vehicleId={vehicle.id} canWrite={canWrite} />
          </section>
        </div>
        <VehicleOwnership
          vehicleId={vehicle.id}
          customerId={vehicle.customerId}
          canWrite={canWrite}
        />
      </div>
    </>
  );
}

function VehicleHistory({ id }: Readonly<{ id: string }>) {
  const { result, retry } = useQuery(getVehicleHistory, id);
  const orders =
    result.status === 'success' ? result.data.workOrders : undefined;

  return (
    <section
      className="vehicle-history"
      aria-labelledby="vehicle-history-title"
    >
      <h2 id="vehicle-history-title">Historial de reparaciones</h2>
      {result.status === 'loading' && <output>Cargando historial…</output>}
      {result.status === 'error' && (
        <VehicleQueryError
          title="No pudimos cargar el historial."
          message={result.message}
          retry={retry}
        />
      )}
      {orders?.status === 'unavailable' && (
        <output>
          El historial estará disponible cuando se integre el módulo de Órdenes
          de trabajo.
        </output>
      )}
      {orders?.status === 'available' &&
        (orders.items.length ? (
          <RepairList items={orders.items} />
        ) : (
          <output>
            Este vehículo todavía no tiene reparaciones registradas.
          </output>
        ))}
    </section>
  );
}

function RepairList({ items }: Readonly<{ items: VehicleRepair[] }>) {
  const { result, retry } = useQuery(listCustomers, '');
  const names = new Map(
    result.status === 'success'
      ? result.data.map((customer) => [customer.id, customerName(customer)])
      : [],
  );
  return (
    <>
      {result.status === 'error' && (
        <VehicleQueryError
          title="No pudimos cargar los clientes del historial."
          message={result.message}
          retry={retry}
        />
      )}
      <ul className="vehicle-repairs">
        {items.map((repair) => (
          <li key={repair.id}>
            <Link to={orderPath(repair.id)}>
              <strong>{repair.number}</strong>
            </Link>
            <WorkOrderStatusBadge status={repair.status} />
            <p className="vehicle-caption">
              <time dateTime={repair.receivedAt}>
                {repairDate.format(new Date(repair.receivedAt))}
              </time>
              {' · '}
              {vehicleMileage(repair.mileage)}
              {repair.inspectionSummary && (
                <span>
                  {' '}
                  · Control {repair.inspectionSummary.reviewed}/
                  {repair.inspectionSummary.total ?? 8} ·{' '}
                  {repair.inspectionSummary.observed} observados ·{' '}
                  {repair.inspectionSummary.critical} críticos
                </span>
              )}
              {' · Cliente registrado: '}
              {names.get(repair.customerId) ?? 'Cliente no disponible'}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
