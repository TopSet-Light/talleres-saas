import { useEffect, useRef } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { useMe } from '../../auth/providers/session';
import { listCustomers } from '../../customers/api/customers';
import { CustomerBack } from '../../customers/components/CustomerBack';
import { customerName } from '../../customers/lib/format';
import { listVehicles, type Vehicle } from '../api/vehicles';
import { VehicleQueryError } from '../components/VehicleQueryError';
import { vehicleMileage, vehicleName, vehiclePlate } from '../lib/format';

export function VehiclesPage() {
  const me = useMe();
  const { hash, search } = useLocation();
  const [params, setParams] = useSearchParams();
  const input = useRef<HTMLInputElement>(null);
  const query = params.get('q') ?? '';
  const filter = params.get('estado') ?? '';
  const { result, retry } = useQuery(listVehicles, query.trim(), 250);
  const { result: customers, retry: retryCustomers } = useQuery(
    listCustomers,
    '',
  );

  useEffect(() => {
    if (hash === '#buscar-vehiculos') input.current?.focus();
  }, [hash]);

  function setFilter(name: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next, { replace: true });
  }

  const newVehicle = me?.permissions.includes('customers.write') && (
    <Link
      className="button-link primary vehicle-create"
      to={`/vehiculos/nuevo${search}`}
    >
      + Nuevo vehículo
    </Link>
  );
  function isVehicleVisible(vehicle: Vehicle) {
    if (filter === 'activos') return vehicle.active;
    if (filter === 'inactivos') return !vehicle.active;
    return true;
  }
  const vehicles =
    result.status === 'success' ? result.data.filter(isVehicleVisible) : [];
  const names = new Map(
    customers.status === 'success'
      ? customers.data.map((customer) => [customer.id, customerName(customer)])
      : [],
  );

  return (
    <main className="vehicle-page vehicle-list">
      <div className="vehicle-mobile">
        <CustomerBack to="/mas">Más</CustomerBack>
      </div>
      <header className="vehicle-heading">
        <div>
          <p className="vehicle-eyebrow">Fichas e historial</p>
          <h1>Vehículos</h1>
          <p>Buscá por patente o VIN.</p>
        </div>
      </header>
      <div className="vehicle-filters">
        <label className="customer-search">
          <span aria-hidden="true">⌕</span>
          <span className="visually-hidden">Buscar patente o VIN</span>
          <input
            ref={input}
            type="search"
            placeholder="Buscar patente o VIN"
            maxLength={160}
            value={query}
            onChange={(event) => setFilter('q', event.target.value)}
          />
        </label>
        <select
          aria-label="Estado del vehículo"
          className="vehicle-state-filter"
          value={filter}
          onChange={(event) => setFilter('estado', event.target.value)}
        >
          <option value="">Todos</option>
          <option value="activos">Activos</option>
          <option value="inactivos">Inactivos</option>
        </select>
      </div>
      {newVehicle}
      {result.status === 'loading' && <output>Buscando vehículos…</output>}
      {result.status === 'error' && (
        <VehicleQueryError
          title="No pudimos buscar vehículos."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' &&
        (vehicles.length ? (
          <>
            {customers.status === 'error' && (
              <VehicleQueryError
                title="No pudimos cargar los titulares."
                message={customers.message}
                retry={retryCustomers}
              />
            )}
            <VehicleResults vehicles={vehicles} names={names} search={search} />
          </>
        ) : (
          <output className="vehicle-panel">
            {query.trim() || filter
              ? 'No encontramos vehículos para esta búsqueda.'
              : 'Todavía no hay vehículos registrados.'}
          </output>
        ))}
    </main>
  );
}

function VehicleResults({
  vehicles,
  names,
  search,
}: Readonly<{
  vehicles: Vehicle[];
  names: Map<string, string>;
  search: string;
}>) {
  return (
    <div className="vehicle-results">
      <table aria-label="Resultados de vehículos">
        <thead>
          <tr>
            <th scope="col">Patente</th>
            <th scope="col">Vehículo</th>
            <th scope="col">Titular</th>
            <th scope="col">Kilometraje</th>
            <th scope="col">Estado</th>
          </tr>
        </thead>
        <tbody>
          {vehicles.map((vehicle) => {
            const name = vehicleName(vehicle);
            const plate = vehiclePlate(vehicle.plate);
            const owner = names.get(vehicle.customerId);
            return (
              <tr key={vehicle.id}>
                <td className="vehicle-result-link">
                  <Link
                    to={`/vehiculos/${vehicle.id}${search}`}
                    aria-label={`${name} · ${plate}`}
                  >
                    <span className="vehicle-desktop">{plate}</span>
                    <span className="vehicle-mobile">{name}</span>
                    <span
                      className="vehicle-mobile vehicle-chevron"
                      aria-hidden="true"
                    >
                      ›
                    </span>
                  </Link>
                </td>
                <td className="vehicle-desktop">
                  {[
                    name,
                    vehicle.year,
                    !vehicle.plate && !vehicle.vin && 'VIN pendiente',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </td>
                <td className="vehicle-desktop">{owner ?? '—'}</td>
                <td className="vehicle-desktop">
                  {vehicleMileage(vehicle.mileage)}
                </td>
                <td>
                  <p className="vehicle-mobile vehicle-result-description">
                    {[
                      plate,
                      owner,
                      vehicle.mileage !== null &&
                        vehicleMileage(vehicle.mileage),
                      !vehicle.vin && !vehicle.plate && 'VIN pendiente',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <span
                    className={`vehicle-badge${vehicle.active ? '' : ' vehicle-inactive'}`}
                  >
                    {vehicle.active ? 'Activo' : 'Inactivo'}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
