import { Link, useLocation, useParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { useMe } from '../../auth/providers/session';
import { getCustomer, listCustomers } from '../../customers/api/customers';
import { CustomerBack } from '../../customers/components/CustomerBack';
import { customerName } from '../../customers/lib/format';
import {
  getVehicle,
  getVehicleHistory,
  type Vehicle,
  type VehicleRepair,
} from '../api/vehicles';
import { VehicleQueryError } from '../components/VehicleQueryError';
import { vehicleMileage, vehicleName, vehiclePlate } from '../lib/format';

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
      {result.status === 'success' && <VehicleDetail vehicle={result.data} />}
    </main>
  );
}

function VehicleDetail({ vehicle }: Readonly<{ vehicle: Vehicle }>) {
  const me = useMe();
  const { search, state } = useLocation();
  const { result: owner, retry } = useQuery(getCustomer, vehicle.customerId);
  const name = vehicleName(vehicle);
  const plate = vehiclePlate(vehicle.plate);
  const facts = [
    vehicle.year,
    vehicleMileage(vehicle.mileage),
    vehicle.vin ? `VIN ${vehicle.vin}` : 'VIN pendiente',
    !vehicle.active && 'Inactivo',
  ];
  const edit = me?.permissions.includes('customers.write') && (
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
      <header className="vehicle-heading">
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
      </header>
      <div className="vehicle-detail-grid">
        <section
          className="vehicle-panel vehicle-owner"
          aria-labelledby="vehicle-owner-title"
        >
          <h2 id="vehicle-owner-title">Titularidad</h2>
          {owner.status === 'loading' && <output>Cargando titular…</output>}
          {owner.status === 'error' && (
            <VehicleQueryError
              title="No pudimos cargar el titular."
              message={owner.message}
              retry={retry}
            />
          )}
          {owner.status === 'success' && (
            <>
              <Link
                className="vehicle-card-link"
                to={`/clientes/${vehicle.customerId}#vehiculos`}
              >
                {customerName(owner.data)}
                <span
                  className="vehicle-mobile vehicle-chevron"
                  aria-hidden="true"
                >
                  ›
                </span>
              </Link>
              <p className="vehicle-caption">Titular actual</p>
            </>
          )}
        </section>
        <VehicleHistory id={vehicle.id} />
      </div>
      {(edit || me?.permissions.includes('workOrders.open')) && (
        <div className="vehicle-actions">
          {edit}
          {me?.permissions.includes('workOrders.open') && (
            <Link
              className="button-link"
              to={`/vehiculos/${vehicle.id}/ingreso${search}`}
              state={state}
            >
              Nuevo ingreso
            </Link>
          )}
        </div>
      )}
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
            <strong>Orden {repair.id}</strong>
            <p className="vehicle-caption">
              <time dateTime={repair.receivedAt}>
                {repairDate.format(new Date(repair.receivedAt))}
              </time>
              {' · Cliente registrado: '}
              {names.get(repair.customerId) ?? repair.customerId}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
