import { useNavigate } from 'react-router';
import { deleteVehicle } from '../api/vehicles';
import { ProfileFormModal } from '../../../shared/ui/ProfileFormModal';
import { VehicleForm } from './VehicleFormPage';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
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
  const back: BackDestination = sourceCustomerId
    ? {
        to: `/clientes/${encodeURIComponent(sourceCustomerId)}${state?.customerSearch ?? ''}#vehiculos`,
        label: 'Volver al cliente',
      }
    : { to: `/vehiculos${search}`, label: 'Volver a vehículos' };

  return (
    <main className="vehicle-page">
      {result.status !== 'success' && (
        <div className="heading-with-back">
          <BackButton {...back} />
        </div>
      )}
      {result.status === 'loading' && <output>Cargando ficha…</output>}
      {result.status === 'error' && (
        <VehicleQueryError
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
  const { search, state } = useLocation();
  const canWrite = me?.permissions.includes('customers.write') ?? false;
  const [updated, setUpdated] = useState<Vehicle>();
  const vehicle = updated ?? initialVehicle;
  const [editing, setEditing] = useState(false);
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
  const plate = vehiclePlate(vehicle.plate);
  const facts = [
    vehicle.year,
    vehicleMileage(vehicle.mileage),
    vehicle.vin ? `VIN ${vehicle.vin}` : 'VIN pendiente',
    !active && 'Archivado',
  ];
  const canOpen = me?.permissions.includes('workOrders.open');

  return (
    <>
      {removing && canWrite && (
        <ArchiveDialog
          permanent
          record="vehículo"
          label={name + ' · ' + plate}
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
          title="Editar vehículo"
          onDismiss={() => setEditing(false)}
        >
          {(controls) => (
            <VehicleForm
              vehicle={vehicle}
              initialCustomerId={vehicle.customerId}
              modal={{
                ...controls,
                onSaved: (saved) => {
                  setUpdated(saved);
                  setEditing(false);
                },
              }}
            />
          )}
        </ProfileFormModal>
      )}
      {(updated || state?.vehicleSaved) && (
        <output className="vehicle-panel">
          {!updated && state?.vehicleSaved === 'created'
            ? 'Vehículo guardado correctamente.'
            : 'Cambios guardados correctamente.'}
        </output>
      )}
      <header className="vehicle-heading profile-heading">
        <div>
          <div className="heading-with-back">
            <BackButton {...back} />
            <div>
              <p className="vehicle-eyebrow">Vehículos / Ficha</p>
              <h1 ref={heading} tabIndex={-1}>
                {name}
                <span className="vehicle-desktop"> · {plate}</span>
              </h1>
            </div>
          </div>
          <p>
            <span className="vehicle-mobile">{plate} · </span>
            {facts.filter(Boolean).join(' · ')}
          </p>
        </div>
        <ProfileActions
          remove={
            canWrite
              ? { label: 'Eliminar vehículo', onClick: () => setRemoving(true) }
              : undefined
          }
          edit={
            canWrite
              ? {
                  onClick: () => setEditing(true),
                  label: 'Editar vehículo',
                }
              : undefined
          }
          archive={
            canWrite && active
              ? {
                  label: 'Archivar vehículo',
                  onClick: () => setConfirming(true),
                }
              : undefined
          }
        >
          {canOpen && active && (
            <Link
              className="button-link"
              to={`/vehiculos/${vehicle.id}/ingreso${search}`}
            >
              Nuevo ingreso
            </Link>
          )}
        </ProfileActions>
      </header>
      {archived && <Alert tone="success">Vehículo archivado.</Alert>}
      {confirming && canWrite && active && (
        <ArchiveDialog
          record="vehículo"
          label={`${name} · ${plate}`}
          message="La ficha quedará disponible en Archivados, junto con sus órdenes e historial."
          archive={() => archiveVehicle(vehicle.id)}
          onDismiss={() => setConfirming(false)}
          onArchived={() => {
            setConfirming(false);
            setArchived(true);
          }}
        />
      )}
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
