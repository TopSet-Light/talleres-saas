import useMediaQuery from '@mui/material/useMediaQuery';
import { useState, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { useDirectory } from '../../../shared/ui/DirectoryPager';
import { useSearchDraft } from '../../../shared/lib/useSearchDraft';
import { Alert } from '../../../shared/ui/Alert';
import { ArchiveDialog } from '../../../shared/ui/ArchiveDialog';
import { Modal } from '../../../shared/ui/Modal';
import {
  RecordActions,
  type RecordAction,
} from '../../../shared/ui/RecordActions';
import { useMe } from '../../auth/providers/session';

import { customerName } from '../../customers/lib/format';
import { archiveVehicle, deleteVehicle, type Vehicle } from '../api/vehicles';
import { VehicleHeading } from '../components/VehicleHeading';
import { VehicleLoadError } from '../components/VehicleLoadError';
import { VehiclePlate } from '../components/VehiclePlate';
import { vehicleMileage, vehicleName, vehiclePlate } from '../lib/format';
import { VehicleEditor, VehicleForm } from './VehicleFormPage';

const filters = [
  { value: 'activos', label: 'Activos' },
  { value: 'archivados', label: 'Archivados' },
  { value: 'todos', label: 'Todos' },
];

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
      <VehicleHeading
        title="Vehículos"
        eyebrow={desktop && 'Fichas e historial'}
        back={desktop ? undefined : { to: '/mas', label: 'Volver al menú' }}
      >
        {canWrite && (
          <button
            type="button"
            className="vehicle-strong"
            aria-haspopup="dialog"
            aria-label="Nuevo vehículo"
            onClick={() => setDialog({ kind: 'create' })}
          >
            <Icon>
              <path d="M12 5v14M5 12h14" />
            </Icon>
            {desktop ? 'Nuevo vehículo' : 'Nuevo'}
          </button>
        )}
      </VehicleHeading>
      <div className="vehicle-filters">
        <label className="vehicle-search">
          <Icon>
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
          </Icon>
          <input
            type="search"
            aria-label="Buscar patente, VIN o titular"
            placeholder="Buscar patente, VIN o titular"
            value={searchText.value}
            maxLength={160}
            autoComplete="off"
            onChange={(event) => searchText.onChange(event.target.value)}
          />
        </label>
        <div
          className="vehicle-segments"
          role="group"
          aria-label="Estado del vehículo"
        >
          {filters.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter('estado', value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {notice && (
        <Alert tone="success">
          {notice.message}{' '}
          {notice.detail && <Link to={notice.detail}>Ver ficha</Link>}
        </Alert>
      )}
      {result.status === 'loading' && <output>Buscando vehículos…</output>}
      {result.status === 'error' && (
        <VehicleLoadError
          card
          title="No pudimos buscar vehículos."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' && !vehicles.length && (
        <div className="vehicle-card vehicle-message">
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
          ) : filter === 'archivados' ? (
            <button
              type="button"
              className="secondary"
              onClick={() => setFilter('estado', 'activos')}
            >
              Ver activos
            </button>
          ) : (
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
        <p className="vehicle-count">
          Mostrando {paging.first}–{paging.last} de{' '}
          {paging.total.toLocaleString('es-AR')}{' '}
          {paging.total === 1 ? 'vehículo' : 'vehículos'}
        </p>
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
        : paging &&
          paging.pages > 1 && (
            <nav className="vehicle-pages" aria-label="Páginas de vehículos">
              <button
                type="button"
                className="secondary"
                disabled={paging.page === 1}
                onClick={() => paging.goToPage(paging.page - 1)}
              >
                Anterior
              </button>
              <span>
                Página {paging.page} de {paging.pages}
              </span>
              <button
                type="button"
                className="secondary"
                disabled={paging.page === paging.pages}
                onClick={() => paging.goToPage(paging.page + 1)}
              >
                Siguiente
              </button>
            </nav>
          )}
      {dialog?.kind === 'more' && canWrite && (
        <VehicleActionsSheet
          vehicle={dialog.vehicle}
          onAction={(kind, vehicle) => setDialog({ kind, vehicle })}
          onDismiss={() => setDialog(undefined)}
        />
      )}
      {(dialog?.kind === 'create' || dialog?.kind === 'edit') && canWrite && (
        <Modal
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
        </Modal>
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
    <table className="vehicle-table" aria-label="Resultados de vehículos">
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
                <VehicleStatus active={vehicle.active} />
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
    <ul className="vehicle-cards" aria-label="Resultados de vehículos">
      {vehicles.map((vehicle) => (
        <li key={vehicle.id}>
          <Link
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
              {!vehicle.active && <VehicleStatus active={false} />}
            </span>
          </Link>
          {onMore && (
            <button
              type="button"
              className="vehicle-more"
              aria-haspopup="dialog"
              aria-label={`Más acciones de ${vehicleLabel(vehicle)}`}
              onClick={() => onMore(vehicle)}
            >
              <Icon>
                <circle cx="5" cy="12" r="1.2" />
                <circle cx="12" cy="12" r="1.2" />
                <circle cx="19" cy="12" r="1.2" />
              </Icon>
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function VehicleActionsSheet({
  vehicle,
  onAction,
  onDismiss,
}: Readonly<{
  vehicle: ListedVehicle;
  onAction: OnAction;
  onDismiss: () => void;
}>) {
  return (
    <Modal
      title={vehicleName(vehicle)}
      eyebrow="Vehículos"
      description={[vehiclePlate(vehicle.plate), customerName(vehicle.customer)]
        .filter(Boolean)
        .join(' · ')}
      busy={false}
      onDismiss={onDismiss}
    >
      <div className="vehicle-sheet-actions">
        <button type="button" onClick={() => onAction('edit', vehicle)}>
          <Icon>
            <path d="M13.5 6.5l4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11z" />
          </Icon>
          <span>
            <strong>Editar vehículo</strong>
            <small>Patente, modelo, VIN y kilometraje</small>
          </span>
        </button>
        {vehicle.active && (
          <button type="button" onClick={() => onAction('archive', vehicle)}>
            <Icon>
              <rect x="3" y="4" width="18" height="5" rx="1" />
              <path d="M5 9v11h14V9M12 12v5m-2-2 2 2 2-2" />
            </Icon>
            <span>
              <strong>Archivar</strong>
              <small>Queda en Archivados, con su historial</small>
            </span>
          </button>
        )}
        <button
          type="button"
          data-danger
          onClick={() => onAction('delete', vehicle)}
        >
          <Icon>
            <path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" />
          </Icon>
          <span>
            <strong>Eliminar</strong>
            <small>Definitivo; pide confirmación</small>
          </span>
        </button>
      </div>
    </Modal>
  );
}

function VehicleStatus({ active }: Readonly<{ active: boolean }>) {
  return (
    <span className="vehicle-status" data-archived={!active || undefined}>
      {active ? 'Activo' : 'Archivado'}
    </span>
  );
}

function Icon({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

function vehicleLabel(vehicle: Vehicle) {
  return `${vehicleName(vehicle)} · ${vehiclePlate(vehicle.plate)}`;
}

function isVinPending(vehicle: Vehicle) {
  return !vehicle.plate && !vehicle.vin;
}
