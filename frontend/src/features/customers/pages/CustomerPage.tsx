import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { ArchiveDialog } from '../../../shared/ui/ArchiveDialog';
import {
  BackButton,
  type BackDestination,
} from '../../../shared/ui/BackButton';
import { ProfileActions } from '../../../shared/ui/ProfileActions';
import { ProfileFormModal } from '../../../shared/ui/ProfileFormModal';
import { RecordHeading } from '../../../shared/ui/RecordHeading';
import { RecordIcon } from '../../../shared/ui/RecordIcon';
import { RecordLoadError } from '../../../shared/ui/RecordLoadError';
import { RecordStatus } from '../../../shared/ui/RecordStatus';
import { useMe } from '../../auth/providers/session';
import { VehiclePlate } from '../../vehicles/components/VehiclePlate';
import { vehicleMileage, vehicleName } from '../../vehicles/lib/format';
import { VehicleForm } from '../../vehicles/pages/VehicleFormPage';
import {
  archiveCustomer,
  deleteCustomer,
  getCustomer,
  listCustomerVehicles,
  type Customer,
} from '../api/customers';
import { CustomerAvatar } from '../components/CustomerAvatar';
import { CustomerHistory } from '../components/CustomerHistory';
import {
  CUSTOMER_TYPE_LABEL,
  customerName,
  customerTaxId,
} from '../lib/format';
import { CustomerForm } from './CustomerFormPage';

export function CustomerPage() {
  const { id = '' } = useParams();
  const { search, state } = useLocation();
  const { result, retry } = useQuery(getCustomer, id);
  const back = { to: `/clientes${search}`, label: 'Volver a clientes' };
  let notice: string | undefined;
  if (state?.customerSaved === 'created') {
    notice = 'Cliente guardado correctamente.';
  } else if (state?.customerSaved === 'updated') {
    notice = 'Cambios guardados correctamente.';
  }

  return (
    <main className="record-page customer-page customer-profile">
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
        <CustomerDetail
          key={id}
          profile={result.data}
          notice={notice}
          back={back}
        />
      )}
    </main>
  );
}

function CustomerDetail({
  profile,
  notice,
  back,
}: Readonly<{
  profile: Customer;
  back: BackDestination;
  notice?: string;
}>) {
  const me = useMe();
  const desktop = useMediaQuery('(min-width: 900px)');
  const navigate = useNavigate();
  const { search } = useLocation();
  const [customer, setCustomer] = useState(profile);
  const [message, setMessage] = useState(notice);
  const [archived, setArchived] = useState(false);
  const [dialog, setDialog] = useState<'edit' | 'archive' | 'delete'>();
  const heading = useRef<HTMLHeadingElement>(null);
  const canWrite = me?.permissions.includes('customers.write') ?? false;
  const name = customerName(customer);
  // La primera palabra va en noche y el resto en celeste, como en el tablero.
  const [title, ...accent] = name.split(' ');

  useEffect(() => {
    if (archived) heading.current?.focus();
  }, [archived]);

  const more = (
    <ProfileActions
      archive={
        customer.active
          ? { label: 'Archivar cliente', onClick: () => setDialog('archive') }
          : undefined
      }
      remove={{ label: 'Eliminar cliente', onClick: () => setDialog('delete') }}
    />
  );
  const edit = (
    <button
      type="button"
      className="record-strong"
      aria-haspopup="dialog"
      onClick={() => setDialog('edit')}
    >
      Editar cliente
    </button>
  );

  return (
    <>
      {dialog === 'archive' && canWrite && customer.active && (
        <ArchiveDialog
          record="cliente"
          label={name}
          message="La ficha quedará archivada y seguirá disponible para consulta, junto con sus vehículos e historial."
          errorPrefix="No se pudo archivar el cliente. "
          archive={async () => setCustomer(await archiveCustomer(customer.id))}
          onDismiss={() => setDialog(undefined)}
          onArchived={() => {
            setDialog(undefined);
            setArchived(true);
            setMessage(
              'Cliente archivado. Podés seguir consultando su ficha, vehículos e historial.',
            );
          }}
        />
      )}
      {dialog === 'delete' && canWrite && (
        <ArchiveDialog
          permanent
          record="cliente"
          label={name}
          message="Esta acción es definitiva y no se puede deshacer."
          archive={() => deleteCustomer(customer.id)}
          onDismiss={() => setDialog(undefined)}
          onArchived={() =>
            void navigate('/clientes' + search, { replace: true })
          }
        />
      )}
      {dialog === 'edit' && canWrite && (
        <ProfileFormModal
          title="Editar cliente"
          eyebrow="Clientes"
          description={`${name} · ${customer.phone}`}
          onDismiss={() => setDialog(undefined)}
        >
          {(controls) => (
            <CustomerForm
              customer={customer}
              cancelTo={`/clientes/${customer.id}${search}`}
              modal={{
                ...controls,
                onSaved: (saved, reviewing) => {
                  setCustomer(saved);
                  setMessage('Cambios guardados correctamente.');
                  controls.onDraftChange(false);
                  if (!reviewing) setDialog(undefined);
                },
              }}
            />
          )}
        </ProfileFormModal>
      )}
      <RecordHeading
        title={title}
        accent={accent.join(' ')}
        eyebrow="Ficha del cliente"
        back={back}
        headingRef={heading}
      >
        {desktop && canWrite && (
          <>
            {more}
            {edit}
          </>
        )}
      </RecordHeading>
      {message && <output className="record-notice">{message}</output>}
      <div className="record-detail">
        <div className="record-column">
          <CustomerVehicles
            id={customer.id}
            name={name}
            active={customer.active}
          />
          <CustomerHistory id={customer.id} />
        </div>
        <section
          className="record-card customer-contact"
          aria-labelledby="customer-contact-title"
        >
          <div className="record-card-head">
            <h2 id="customer-contact-title">Datos de contacto</h2>
            <RecordStatus active={customer.active} />
          </div>
          <div className="customer-identity">
            <CustomerAvatar name={customer.name} />
            <div>
              <strong>{name}</strong>
              <small>{CUSTOMER_TYPE_LABEL[customer.type]}</small>
            </div>
          </div>
          <dl>
            <div>
              <dt>Teléfono / WhatsApp</dt>
              <dd>{customer.phone}</dd>
            </div>
            <div>
              <dt>DNI/CUIT</dt>
              <dd>
                {customer.taxId
                  ? customerTaxId(customer.taxId)
                  : 'Sin informar'}
              </dd>
            </div>
            {customer.email && (
              <div>
                <dt>Email</dt>
                <dd>{customer.email}</dd>
              </div>
            )}
            {customer.address && (
              <div>
                <dt>Dirección</dt>
                <dd>{customer.address}</dd>
              </div>
            )}
            {customer.notes && (
              <div className="customer-notes">
                <dt>Notas</dt>
                <dd>{customer.notes}</dd>
              </div>
            )}
          </dl>
          {!desktop && canWrite && (
            <div className="customer-contact-actions">
              {edit}
              {more}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function CustomerVehicles({
  id,
  name,
  active,
}: Readonly<{ id: string; name: string; active: boolean }>) {
  const me = useMe();
  const { result, retry } = useQuery(listCustomerVehicles, id);
  const { hash, search } = useLocation();
  const [registering, setRegistering] = useState(false);
  const source = { sourceCustomerId: id, customerSearch: search };
  const heading = useRef<HTMLHeadingElement>(null);
  const canRegister = active && me?.permissions.includes('customers.write');
  const empty = result.status === 'success' && !result.data.length;

  useEffect(() => {
    if (hash === '#vehiculos') heading.current?.focus();
  }, [hash]);

  return (
    <section
      className="record-card customer-vehicles"
      aria-labelledby="vehiculos"
    >
      <h2 id="vehiculos" ref={heading} tabIndex={-1}>
        Vehículos
      </h2>
      {result.status === 'loading' && (
        <RecordSkeleton label="Cargando vehículos…" variant="rows" />
      )}
      {result.status === 'error' && (
        <RecordLoadError
          title="No pudimos cargar los vehículos."
          message={result.message}
          retry={retry}
        />
      )}
      {empty && (
        <output className="record-caption">
          Este cliente todavía no tiene vehículos asociados.
        </output>
      )}
      {result.status === 'success' && !empty && (
        <ul>
          {result.data.map((vehicle) => (
            <li key={vehicle.id}>
              <Link to={`/vehiculos/${vehicle.id}`} state={source}>
                <VehiclePlate plate={vehicle.plate} />
                <span>
                  <strong>{vehicleName(vehicle)}</strong>
                  <small>
                    {[
                      vehicleMileage(vehicle.mileage),
                      !vehicle.active && 'Archivado',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
                <RecordIcon name="next" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {canRegister && (
        <button
          type="button"
          className="secondary"
          data-empty={empty || undefined}
          aria-haspopup="dialog"
          onClick={() => setRegistering(true)}
        >
          {!empty && <RecordIcon name="add" />}
          Registrar vehículo
        </button>
      )}
      {registering && canRegister && (
        <ProfileFormModal
          title="Nuevo vehículo"
          eyebrow="Vehículos"
          description={name}
          onDismiss={() => setRegistering(false)}
        >
          {(controls) => (
            <VehicleForm
              initialCustomerId={id}
              modal={{
                ...controls,
                onSaved: () => {
                  setRegistering(false);
                  retry();
                },
              }}
            />
          )}
        </ProfileFormModal>
      )}
    </section>
  );
}
