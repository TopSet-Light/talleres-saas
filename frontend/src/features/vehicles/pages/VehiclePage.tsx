import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import useMediaQuery from '@mui/material/useMediaQuery';
import { deleteVehicle } from '../api/vehicles';
import { ProfileFormModal } from '../../../shared/ui/ProfileFormModal';
import { VehicleForm } from './VehicleFormPage';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert } from '../../../shared/ui/Alert';
import { ArchiveDialog } from '../../../shared/ui/ArchiveDialog';
import { ProfileActions } from '../../../shared/ui/ProfileActions';
import { useMe } from '../../auth/providers/session';
import { listCustomers } from '../../customers/api/customers';
import {
  BackButton,
  type BackDestination,
} from '../../../shared/ui/BackButton';
import { customerName } from '../../customers/lib/format';
import {
  archiveVehicle,
  getVehicle,
  getVehicleHistory,
  type Vehicle,
  type VehicleRepair,
} from '../api/vehicles';
import { RecordHeading } from '../../../shared/ui/RecordHeading';
import { RecordLoadError } from '../../../shared/ui/RecordLoadError';
import { VehicleNotes } from '../components/VehicleNotes';
import { VehicleOwnership } from '../components/VehicleOwnership';
import { VehiclePhotos } from '../components/VehiclePhotos';
import { VehiclePlate } from '../components/VehiclePlate';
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
  const back: BackDestination = sourceCustomerId
    ? {
        to: `/clientes/${encodeURIComponent(sourceCustomerId)}${state?.customerSearch ?? ''}#vehiculos`,
        label: 'Volver al cliente',
      }
    : { to: `/vehiculos${search}`, label: 'Volver a vehículos' };

  return (
    <main className="record-page">
      {result.status !== 'success' && (
        <div className="heading-with-back">
          <BackButton {...back} />
        </div>
      )}
      {result.status === 'loading' && (
        <RecordSkeleton label="Cargando ficha…" variant="profile" />
      )}
      {result.status === 'error' && (
        <RecordLoadError
          card
          title="No pudimos cargar la ficha."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' && (
        <VehicleDetail key={id} vehicle={result.data} back={back} />
      )}
    </main>
  );
}

function VehicleDetail({
  vehicle: initialVehicle,
  back,
}: Readonly<{ vehicle: Vehicle; back: BackDestination }>) {
  const me = useMe();
  const desktop = useMediaQuery('(min-width: 900px)');
  const { search, state } = useLocation();
  const canWrite = me?.permissions.includes('customers.write') ?? false;
  const [updated, setUpdated] = useState<Vehicle>();
  const vehicle = updated ?? initialVehicle;
  const [editing, setEditing] = useState(false);
  const formId = useId();
  const navigate = useNavigate();
  const [removing, setRemoving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [archived, setArchived] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const active = vehicle.active && !archived;
  useEffect(() => {
    if (archived) heading.current?.focus();
  }, [archived]);
  const name = vehicleName(vehicle);
  const label = `${name} · ${vehiclePlate(vehicle.plate)}`;
  const canOpen =
    active && (me?.permissions.includes('workOrders.open') ?? false);
  const actions = (canWrite || canOpen) && (
    <>
      {canWrite && (
        <ProfileActions
          archive={
            active
              ? {
                  label: 'Archivar vehículo',
                  onClick: () => setConfirming(true),
                }
              : undefined
          }
          remove={{
            label: 'Eliminar vehículo',
            onClick: () => setRemoving(true),
          }}
        />
      )}
      {canWrite && (
        <button
          type="button"
          className="secondary vehicle-edit"
          aria-haspopup="dialog"
          onClick={() => setEditing(true)}
        >
          Editar vehículo
        </button>
      )}
      {canOpen && (
        <Link
          className="record-strong vehicle-intake"
          to={`/vehiculos/${vehicle.id}/ingreso${search}`}
        >
          Nuevo ingreso
        </Link>
      )}
    </>
  );

  return (
    <>
      {removing && canWrite && (
        <ArchiveDialog
          permanent
          record="vehículo"
          label={label}
          message="Esta acción es definitiva y no se puede deshacer."
          archive={() => deleteVehicle(vehicle.id)}
          onDismiss={() => setRemoving(false)}
          onArchived={() =>
            void navigate('/vehiculos' + search, { replace: true })
          }
        />
      )}
      {editing && canWrite && (
        <ProfileFormModal
          draftFormId={formId}
          title="Editar vehículo"
          eyebrow="Vehículos"
          description={label}
          onDismiss={() => setEditing(false)}
        >
          {(controls) => (
            <VehicleForm
              vehicle={vehicle}
              initialCustomerId={vehicle.customerId}
              modal={{
                ...controls,
                formId,
                onSaved: (saved) => {
                  setUpdated(saved);
                  setEditing(false);
                },
              }}
            />
          )}
        </ProfileFormModal>
      )}
      <RecordHeading
        title={vehicle.brand || (vehicle.model ? undefined : name)}
        accent={vehicle.model ?? undefined}
        eyebrow="Ficha del vehículo"
        back={back}
        headingRef={heading}
      >
        {desktop && actions}
      </RecordHeading>
      {archived && <Alert tone="success">Vehículo archivado.</Alert>}
      {(updated || state?.vehicleSaved) && (
        <output className="record-notice">
          {!updated && state?.vehicleSaved === 'created'
            ? 'Vehículo guardado correctamente.'
            : 'Cambios guardados correctamente.'}
        </output>
      )}
      {confirming && canWrite && active && (
        <ArchiveDialog
          record="vehículo"
          label={label}
          message="La ficha quedará disponible en Archivados, junto con sus órdenes e historial."
          archive={() => archiveVehicle(vehicle.id)}
          onDismiss={() => setConfirming(false)}
          onArchived={() => {
            setConfirming(false);
            setArchived(true);
          }}
        />
      )}
      <div className="record-detail">
        <div className="record-column">
          <section
            className="record-card vehicle-data"
            aria-label="Datos del vehículo"
          >
            <VehiclePlate plate={vehicle.plate} />
            <dl>
              <div>
                <dt>Año</dt>
                <dd>{vehicle.year ?? 'Sin dato'}</dd>
              </div>
              <div>
                <dt>Kilometraje</dt>
                <dd>{vehicleMileage(vehicle.mileage)}</dd>
              </div>
              <div className="vehicle-vin">
                <dt>VIN</dt>
                <dd>{vehicle.vin || 'Pendiente'}</dd>
              </div>
              {!active && (
                <div>
                  <dt>Estado</dt>
                  <dd>
                    <span className="record-status" data-archived>
                      Archivado
                    </span>
                  </dd>
                </div>
              )}
            </dl>
            {!desktop && actions && (
              <div className="vehicle-data-actions">{actions}</div>
            )}
          </section>
          <VehicleNotes
            vehicleId={vehicle.id}
            vehicleLabel={label}
            canWrite={canWrite}
          />
          <VehicleHistory id={vehicle.id} />
        </div>
        <div className="record-column">
          <VehicleOwnership
            vehicleId={vehicle.id}
            vehicleLabel={label}
            customerId={vehicle.customerId}
            canWrite={canWrite}
          />
          <VehiclePhotos vehicleId={vehicle.id} canWrite={canWrite} />
        </div>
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
      className="record-card vehicle-history"
      aria-labelledby="vehicle-history-title"
    >
      <div className="record-card-head">
        <h2 id="vehicle-history-title">Historial de reparaciones</h2>
        {orders?.status === 'available' && orders.items.length > 0 && (
          <span>
            {orders.items.length}{' '}
            {orders.items.length === 1 ? 'orden' : 'órdenes'}
          </span>
        )}
      </div>
      {result.status === 'loading' && (
        <RecordSkeleton label="Cargando historial…" variant="rows" />
      )}
      {result.status === 'error' && (
        <RecordLoadError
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
        <RecordLoadError
          title="No pudimos cargar los clientes del historial."
          message={result.message}
          retry={retry}
        />
      )}
      <ul className="vehicle-repairs">
        {items.map((repair) => (
          <li key={repair.id}>
            <Link to={orderPath(repair.id)}>{repair.number}</Link>
            <p className="vehicle-repair-date">
              <time dateTime={repair.receivedAt}>
                {repairDate.format(new Date(repair.receivedAt))}
              </time>
              <small>{vehicleMileage(repair.mileage)}</small>
            </p>
            <p className="vehicle-repair-customer">
              <span className="visually-hidden">Cliente registrado: </span>
              <span>
                {names.get(repair.customerId) ?? 'Cliente no disponible'}
              </span>
              {repair.inspectionSummary && (
                <small>
                  Control {repair.inspectionSummary.reviewed}/
                  {repair.inspectionSummary.total ?? 8} ·{' '}
                  {count(repair.inspectionSummary.observed, 'observado')} ·{' '}
                  {count(repair.inspectionSummary.critical, 'crítico')}
                </small>
              )}
            </p>
            <WorkOrderStatusBadge status={repair.status} />
          </li>
        ))}
      </ul>
    </>
  );
}

function count(total: number, singular: string) {
  return `${total} ${singular}${total === 1 ? '' : 's'}`;
}
