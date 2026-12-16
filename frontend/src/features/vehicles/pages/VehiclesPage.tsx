import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { useDirectory } from '../../../shared/ui/DirectoryPager';
import { useSearchDraft } from '../../../shared/lib/useSearchDraft';
import { Alert } from '../../../shared/ui/Alert';
import { ArchiveDialog } from '../../../shared/ui/ArchiveDialog';
import { Modal } from '../../../shared/ui/Modal';
import { RecordListControls } from '../../../shared/ui/RecordListControls';
import {
  RecordActions,
  type RecordAction,
} from '../../../shared/ui/RecordActions';
import { useMe } from '../../auth/providers/session';

import { CustomerBack } from '../../customers/components/CustomerBack';
import { customerName } from '../../customers/lib/format';
import { archiveVehicle, deleteVehicle, type Vehicle } from '../api/vehicles';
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
  const {
    result,
    retry,
    items: vehicles,
    pager,
    refresh,
  } = useDirectory<Vehicle & { customer: { name: string | null } }>(
    'vehicles',
    query,
    filter,
  );
  const searchText = useSearchDraft(query, (text) => setFilter('q', text));

  useEffect(() => {
    if (hash === '#buscar-vehiculos') input.current?.focus();
  }, [hash]);

  function setFilter(name: string, value: string) {
    const next = new URLSearchParams(params);
    next.delete('pagina');
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next, { replace: true });
  }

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
    <main className="vehicle-page">
      <div className="vehicle-mobile">
        <CustomerBack to="/mas">Menú</CustomerBack>
      </div>
      <header className="vehicle-heading">
        <div>
          <p className="vehicle-eyebrow">Fichas e historial</p>
          <h1>Vehículos</h1>
        </div>
      </header>
      <RecordListControls
        searchId="buscar-vehiculos"
        searchRef={input}
        searchLabel="Buscar patente o VIN"
        searchValue={searchText.value}
        onSearchChange={searchText.onChange}
        statusLabel="Estado del vehículo"
        status={filter}
        onStatusChange={(value) => setFilter('estado', value)}
        create={
          canWrite
            ? {
                label: 'Nuevo vehículo',
                onClick: () => setDialog({ kind: 'create' }),
              }
            : undefined
        }
      />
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
            <VehicleResults
              vehicles={vehicles}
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
                  : 'No hay vehículos activos.'}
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
      {pager}
      {dialog &&
        dialog.kind !== 'archive' &&
        dialog.kind !== 'delete' &&
        canWrite && (
          <Modal
            title={
              dialog.kind === 'edit' ? 'Editar vehículo' : 'Nuevo vehículo'
            }
            size="form"
            dockedForm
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
      {(dialog?.kind === 'archive' || dialog?.kind === 'delete') &&
        canWrite && (
          <ArchiveDialog
            permanent={dialog.kind === 'delete'}
            title={
              dialog.kind === 'delete'
                ? 'Eliminar vehículo'
                : 'Archivar vehículo'
            }
            label={`${vehicleName(dialog.vehicle)} · ${vehiclePlate(dialog.vehicle.plate)}`}
            message={
              dialog.kind === 'delete'
                ? 'Esta acción es definitiva y no se puede deshacer. Para conservar la ficha, elegí Archivar.'
                : 'La ficha quedará disponible en Archivados, junto con sus órdenes e historial.'
            }
            archive={() =>
              dialog.kind === 'delete'
                ? deleteVehicle(dialog.vehicle.id)
                : archiveVehicle(dialog.vehicle.id)
            }
            onDismiss={() => setDialog(undefined)}
            onArchived={() => {
              setDialog(undefined);
              setNotice({
                message:
                  dialog.kind === 'delete'
                    ? 'Vehículo eliminado.'
                    : 'Vehículo archivado.',
              });
              refresh();
            }}
          />
        )}
    </main>
  );
}

function VehicleResults({
  vehicles,

  search,
  onAction,
}: Readonly<{
  vehicles: (Vehicle & { customer: { name: string | null } })[];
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
            const owner = customerName(vehicle.customer);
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
                      onDelete={() => onAction('delete', vehicle)}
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
