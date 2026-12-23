import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useId, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import {
  DirectoryCount,
  DirectoryFilters,
  DirectoryMoreButton,
  DirectoryPages,
  RecordActionsSheet,
} from '../../../shared/ui/DirectoryControls';
import { useDirectory } from '../../../shared/ui/DirectoryPager';
import { useSearchDraft } from '../../../shared/lib/useSearchDraft';
import { Alert } from '../../../shared/ui/Alert';
import { ArchiveDialog } from '../../../shared/ui/ArchiveDialog';
import { DraftFormModal } from '../../../shared/ui/DraftFormModal';
import {
  RecordActions,
  type RecordAction,
} from '../../../shared/ui/RecordActions';
import { RecordIcon } from '../../../shared/ui/RecordIcon';
import { RecordStatus } from '../../../shared/ui/RecordStatus';
import { useMe } from '../../auth/providers/session';

import { customerName } from '../../customers/lib/format';
import { archiveVehicle, deleteVehicle, type Vehicle } from '../api/vehicles';
import { RecordHeading } from '../../../shared/ui/RecordHeading';
import { RecordLoadError } from '../../../shared/ui/RecordLoadError';
import { VehiclePlate } from '../components/VehiclePlate';
import { vehicleMileage, vehicleName, vehiclePlate } from '../lib/format';
import { VehicleEditor, VehicleForm } from './VehicleFormPage';

const emptyMessages = {
  activos: 'No hay vehículos activos.',
  archivados: 'No hay vehículos archivados.',
  todos: 'No hay vehículos registrados.',
};

export function VehiclesPage() {
  const me = useMe();
  const { search } = useLocation();
  // La tabla necesita más lugar que el resto del diseño de escritorio.
  const wide = useMediaQuery('(min-width: 1360px)');
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const stateFilter = params.get('estado');
  const filter =
    stateFilter === 'inactivos' || stateFilter === 'archivados'
      ? 'archivados'
      : stateFilter === 'todos'
        ? 'todos'
        : 'activos';
  const canWrite = me?.permissions.includes('customers.write') ?? false;
  const [dialog, setDialog] = useState<
    { kind: 'create' } | { kind: RecordAction | 'more'; vehicle: ListedVehicle }
  >();
  const formId = useId();
  const [saving, setSaving] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  const [notice, setNotice] = useState<{ message: string; detail?: string }>();
  const {
    result,
    retry,
    items: vehicles,
    pager,
    paging,
    desktop,
  } = useDirectory<ListedVehicle>('vehicles', query, filter);
  const searchText = useSearchDraft(query, (text) => setFilter('q', text));

  function setFilter(name: string, value: string) {
    const next = new URLSearchParams(params);
    next.delete('pagina');
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next, { replace: true });
  }

  const formModal = {
    formId,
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
    <main className="record-page">
      <RecordHeading
        title="Vehículos"
        eyebrow={desktop && 'Fichas e historial'}
        back={desktop ? undefined : { to: '/mas', label: 'Volver al menú' }}
      >
        {canWrite && (
          <button
            type="button"
            className="record-strong vehicle-new"
            aria-haspopup="dialog"
            aria-label="Nuevo vehículo"
            onClick={() => setDialog({ kind: 'create' })}
          >
            <RecordIcon name="add" />
            {desktop ? 'Nuevo vehículo' : 'Nuevo'}
          </button>
        )}
      </RecordHeading>
      <DirectoryFilters
        search={{
          label: 'Buscar patente, VIN o titular',
          placeholder: 'Buscar patente, VIN o titular',
          value: searchText.value,
          onChange: searchText.onChange,
        }}
        statusLabel="Estado del vehículo"
        status={filter}
        onStatusChange={(value) => setFilter('estado', value)}
      />
      {notice && (
        <Alert tone="success">
          {notice.message}{' '}
          {notice.detail && <Link to={notice.detail}>Ver ficha</Link>}
        </Alert>
      )}
      {result.status === 'loading' && (
        <RecordSkeleton
          label="Buscando vehículos…"
          variant={wide ? 'table' : 'cards'}
        />
      )}
      {result.status === 'error' && (
        <RecordLoadError
          card
          title="No pudimos buscar vehículos."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' && !vehicles.length && (
        <div className="record-card record-message">
          <output>
            <strong>
              {query.trim()
                ? 'No encontramos vehículos para esta búsqueda.'
                : emptyMessages[filter]}
            </strong>
          </output>
          {query.trim() ? (
            <button
              type="button"
              className="secondary"
              onClick={() => setFilter('q', '')}
            >
              Limpiar búsqueda
            </button>
          ) : (
            filter !== 'archivados' &&
            canWrite && (
              <button
                type="button"
                className="secondary"
                aria-haspopup="dialog"
                onClick={() => setDialog({ kind: 'create' })}
              >
                Nuevo vehículo
              </button>
            )
          )}
        </div>
      )}
      {!desktop && paging && (
        <DirectoryCount
          paging={paging}
          singular="vehículo"
          plural="vehículos"
        />
      )}
      {vehicles.length > 0 &&
        (wide ? (
          <VehicleTable
            vehicles={vehicles}
            search={search}
            onAction={
              canWrite
                ? (kind, vehicle) => setDialog({ kind, vehicle })
                : undefined
            }
          />
        ) : (
          <VehicleCards
            vehicles={vehicles}
            search={search}
            onMore={
              canWrite
                ? (vehicle) => setDialog({ kind: 'more', vehicle })
                : undefined
            }
          />
        ))}
      {desktop
        ? pager
        : paging && <DirectoryPages paging={paging} plural="vehículos" />}
      {dialog?.kind === 'more' && canWrite && (
        <RecordActionsSheet
          title={vehicleName(dialog.vehicle)}
          eyebrow="Vehículos"
          description={[
            vehiclePlate(dialog.vehicle.plate),
            customerName(dialog.vehicle.customer),
          ]
            .filter(Boolean)
            .join(' · ')}
          edit={{
            label: 'Editar vehículo',
            detail: 'Patente, modelo, VIN y kilometraje',
          }}
          active={dialog.vehicle.active}
          onAction={(kind) => setDialog({ kind, vehicle: dialog.vehicle })}
          onDismiss={() => setDialog(undefined)}
        />
      )}
      {(dialog?.kind === 'create' || dialog?.kind === 'edit') && canWrite && (
        <DraftFormModal
          formId={formId}
          title={dialog.kind === 'edit' ? 'Editar vehículo' : 'Nuevo vehículo'}
          eyebrow="Vehículos"
          description={
            dialog.kind === 'edit'
              ? vehicleLabel(dialog.vehicle)
              : 'Vinculalo con un cliente del taller.'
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
        </DraftFormModal>
      )}
      {(dialog?.kind === 'archive' || dialog?.kind === 'delete') &&
        canWrite && (
          <ArchiveDialog
            permanent={dialog.kind === 'delete'}
            record="vehículo"
            label={vehicleLabel(dialog.vehicle)}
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
              retry();
            }}
          />
        )}
    </main>
  );
}

type ListedVehicle = Vehicle & { customer: { name: string | null } };
type OnAction = (kind: RecordAction, vehicle: ListedVehicle) => void;

function VehicleTable({
  vehicles,
  search,
  onAction,
}: Readonly<{
  vehicles: ListedVehicle[];
  search: string;
  onAction?: OnAction;
}>) {
  return (
    <table
      className="record-table vehicle-table"
      aria-label="Resultados de vehículos"
    >
      <thead>
        <tr>
          <th scope="col">Patente</th>
          <th scope="col">Vehículo</th>
          <th scope="col">Titular</th>
          <th scope="col">Kilometraje</th>
          <th scope="col">Estado</th>
          {onAction && <th scope="col">Acciones</th>}
        </tr>
      </thead>
      <tbody>
        {vehicles.map((vehicle) => {
          const name = vehicleName(vehicle);
          const label = vehicleLabel(vehicle);
          return (
            <tr key={vehicle.id}>
              <th scope="row">
                <Link
                  viewTransition
                  to={`/vehiculos/${vehicle.id}${search}`}
                  aria-label={label}
                >
                  <VehiclePlate plate={vehicle.plate} />
                </Link>
              </th>
              <td>
                <strong>{name}</strong>
                <small>
                  {[vehicle.year, isVinPending(vehicle) && 'VIN pendiente']
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </td>
              <td>{customerName(vehicle.customer) || '—'}</td>
              <td data-empty={vehicle.mileage === null || undefined}>
                {vehicleMileage(vehicle.mileage)}
              </td>
              <td>
                <RecordStatus active={vehicle.active} />
              </td>
              {onAction && (
                <td>
                  <RecordActions
                    iconOnly
                    label={`vehículo ${label}`}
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
  );
}

function VehicleCards({
  vehicles,
  search,
  onMore,
}: Readonly<{
  vehicles: ListedVehicle[];
  search: string;
  onMore?: (vehicle: ListedVehicle) => void;
}>) {
  return (
    <ul className="record-cards" aria-label="Resultados de vehículos">
      {vehicles.map((vehicle) => (
        <li key={vehicle.id}>
          <Link
            viewTransition
            to={`/vehiculos/${vehicle.id}${search}`}
            aria-label={vehicleLabel(vehicle)}
          >
            <VehiclePlate plate={vehicle.plate} />
            <span>
              <strong>{vehicleName(vehicle)}</strong>
              <small>{customerName(vehicle.customer)}</small>
              <small>
                {[
                  vehicle.year,
                  isVinPending(vehicle)
                    ? 'VIN pendiente'
                    : vehicleMileage(vehicle.mileage),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
              {!vehicle.active && <RecordStatus active={false} />}
            </span>
          </Link>
          {onMore && (
            <DirectoryMoreButton
              label={vehicleLabel(vehicle)}
              onClick={() => onMore(vehicle)}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

function vehicleLabel(vehicle: Vehicle) {
  return `${vehicleName(vehicle)} · ${vehiclePlate(vehicle.plate)}`;
}

function isVinPending(vehicle: Vehicle) {
  return !vehicle.plate && !vehicle.vin;
}
