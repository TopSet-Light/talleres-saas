import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { useSearchDraft } from '../../../shared/lib/useSearchDraft';
import { Alert } from '../../../shared/ui/Alert';
import { ArchiveDialog } from '../../../shared/ui/ArchiveDialog';
import { Modal } from '../../../shared/ui/Modal';
import {
  RecordActions,
  type RecordAction,
} from '../../../shared/ui/RecordActions';
import { useMe } from '../../auth/providers/session';
import { listCustomers } from '../../customers/api/customers';
import { CustomerBack } from '../../customers/components/CustomerBack';
import { customerName } from '../../customers/lib/format';
import { archiveVehicle, listVehicles, type Vehicle } from '../api/vehicles';
import { VehicleQueryError } from '../components/VehicleQueryError';
import { vehicleMileage, vehicleName, vehiclePlate } from '../lib/format';
import { VehicleEditor, VehicleForm } from './VehicleFormPage';

export function VehiclesPage() {
  const me = useMe();
  const { hash, search } = useLocation();
  const [params, setParams] = useSearchParams();
  const input = useRef<HTMLInputElement>(null);
  const query = params.get('q') ?? '';
  const stateFilter = params.get('estado');
  const filter =
    stateFilter === 'inactivos' ? 'archivados' : stateFilter || 'activos';
  const canWrite = me?.permissions.includes('customers.write') ?? false;
  const [dialog, setDialog] = useState<
    { kind: 'create' } | { kind: RecordAction; vehicle: Vehicle }
  >();
  const [saving, setSaving] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  const [notice, setNotice] = useState<{ message: string; detail?: string }>();
  const { result, retry } = useQuery(listVehicles, query.trim(), 250);
  const { result: customers, retry: retryCustomers } = useQuery(
    listCustomers,
    '',
  );

  const searchText = useSearchDraft(query, (text) => setFilter('q', text));

  useEffect(() => {
    if (hash === '#buscar-vehiculos') input.current?.focus();
  }, [hash]);

  function setFilter(name: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next, { replace: true });
  }

  function isVehicleVisible(vehicle: Vehicle) {
    if (filter === 'activos') return vehicle.active;
    if (filter === 'archivados') return !vehicle.active;
    return true;
  }
  const vehicles =
    result.status === 'success' ? result.data.filter(isVehicleVisible) : [];
  const names = new Map(
    customers.status === 'success'
      ? customers.data.map((customer) => [customer.id, customerName(customer)])
      : [],
  );

  const formModal = {
    onPending: setSaving,
    onDraftChange: setHasDraft,
    onSaved: (saved: Vehicle) => {
      setHasDraft(false);
      setNotice({
        message:
          dialog?.kind === 'edit'
            ? 'Cambios guardados correctamente.'
            : 'Vehículo guardado correctamente.',
        detail: `/vehiculos/${encodeURIComponent(saved.id)}${search}`,
      });
      setDialog(undefined);
      retry();
    },
  };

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
            id="buscar-vehiculos"
            ref={input}
            type="search"
            placeholder="Buscar patente o VIN"
            maxLength={160}
            value={searchText.value}
            autoComplete="off"
            onChange={(event) => searchText.onChange(event.target.value)}
          />
        </label>
        <select
          aria-label="Estado del vehículo"
          className="vehicle-state-filter"
          value={filter}
          onChange={(event) => setFilter('estado', event.target.value)}
        >
          <option value="activos">Activos</option>
          <option value="archivados">Archivados</option>
          <option value="todos">Todos</option>
        </select>
      </div>
      {canWrite && (
        <button
          type="button"
          className="primary vehicle-create"
          aria-haspopup="dialog"
          onClick={() => setDialog({ kind: 'create' })}
        >
          + Nuevo vehículo
        </button>
      )}
      {notice && (
        <Alert tone="success">
          {notice.message}{' '}
          {notice.detail && <Link to={notice.detail}>Ver ficha</Link>}
        </Alert>
      )}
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
            <VehicleResults
              vehicles={vehicles}
              names={names}
              search={search}
              onAction={
                canWrite
                  ? (kind, vehicle) => setDialog({ kind, vehicle })
                  : undefined
              }
            />
          </>
        ) : (
          <div className="vehicle-panel">
            <output>
              {query.trim()
                ? 'No encontramos vehículos para esta búsqueda.'
                : filter === 'archivados'
                  ? 'No hay vehículos archivados.'
                  : result.data.length
                    ? 'No hay vehículos activos.'
                    : 'Todavía no hay vehículos registrados.'}
            </output>
            {query.trim() && (
              <button
                type="button"
                className="secondary"
                onClick={() => setFilter('q', '')}
              >
                Limpiar búsqueda
              </button>
            )}
            {!query.trim() && filter === 'archivados' && (
              <button
                type="button"
                className="secondary"
                onClick={() => setFilter('estado', 'activos')}
              >
                Ver activos
              </button>
            )}
          </div>
        ))}
      {dialog && dialog.kind !== 'archive' && canWrite && (
        <Modal
          title={dialog.kind === 'edit' ? 'Editar vehículo' : 'Nuevo vehículo'}
          size="form"
          busy={saving}
          hasDraft={hasDraft}
          onDismiss={() => {
            setHasDraft(false);
            setDialog(undefined);
          }}
        >
          {(onCancel) =>
            dialog.kind === 'edit' ? (
              <VehicleEditor
                id={dialog.vehicle.id}
                modal={{ ...formModal, onCancel }}
              />
            ) : (
              <VehicleForm modal={{ ...formModal, onCancel }} />
            )
          }
        </Modal>
      )}
      {dialog?.kind === 'archive' && canWrite && (
        <ArchiveDialog
          title="Archivar vehículo"
          label={`${vehicleName(dialog.vehicle)} · ${vehiclePlate(dialog.vehicle.plate)}`}
          message="La ficha quedará disponible en Archivados, junto con sus órdenes e historial."
          archive={() => archiveVehicle(dialog.vehicle.id)}
          onDismiss={() => setDialog(undefined)}
          onArchived={() => {
            setDialog(undefined);
            setNotice({ message: 'Vehículo archivado.' });
            retry();
          }}
        />
      )}
    </main>
  );
}

function VehicleResults({
  vehicles,
  names,
  search,
  onAction,
}: Readonly<{
  vehicles: Vehicle[];
  names: Map<string, string>;
  search: string;
  onAction?: (kind: RecordAction, vehicle: Vehicle) => void;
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
            {onAction && (
              <th className="record-actions-heading" scope="col">
                Acciones
              </th>
            )}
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
                    {vehicle.active ? 'Activo' : 'Archivado'}
                  </span>
                </td>
                {onAction && (
                  <td className="record-actions-cell">
                    <RecordActions
                      label={`vehículo ${name} · ${plate}`}
                      onEdit={() => onAction('edit', vehicle)}
                      onArchive={
                        vehicle.active
                          ? () => onAction('archive', vehicle)
                          : undefined
                      }
                    />
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
