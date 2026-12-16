import { ArchiveDialog } from '../../../shared/ui/ArchiveDialog';
import { useNavigate } from 'react-router';
import { deleteCustomer } from '../api/customers';
import { ProfileFormModal } from '../../../shared/ui/ProfileFormModal';
import { CustomerForm } from './CustomerFormPage';
import { VehicleForm } from '../../vehicles/pages/VehicleFormPage';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useMe } from '../../auth/providers/session';
import { Alert } from '../../../shared/ui/Alert';
import { ProfileActions } from '../../../shared/ui/ProfileActions';
import {
  getCustomer,
  listCustomerVehicles,
  type Customer,
} from '../api/customers';
import { CustomerArchiveConfirmation } from '../components/CustomerArchiveConfirmation';
import { CustomerBack } from '../components/CustomerBack';
import { CustomerHistory } from '../components/CustomerHistory';
import { CustomerQueryError } from '../components/CustomerQueryError';
import { CustomerStatus } from '../components/CustomerStatus';
import { useQuery } from '../../../shared/api/useQuery';
import { CUSTOMER_TYPE_LABEL, customerName } from '../lib/format';

const kilometers = new Intl.NumberFormat('es-AR');

export function CustomerPage() {
  const { id = '' } = useParams();
  const { search, state } = useLocation();
  const { result, retry } = useQuery(getCustomer, id);
  let notice: string | undefined;
  if (state?.customerSaved === 'created') {
    notice = 'Cliente guardado correctamente.';
  } else if (state?.customerSaved === 'updated') {
    notice = 'Cambios guardados correctamente.';
  }

  return (
    <main className="customers-page">
      <CustomerBack to={`/clientes${search}`}>Volver a clientes</CustomerBack>
      {result.status === 'loading' && <output>Cargando ficha…</output>}
      {result.status === 'error' && (
        <CustomerQueryError
          title="No pudimos cargar la ficha."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' && (
        <CustomerDetail key={id} profile={result.data} notice={notice} />
      )}
    </main>
  );
}

function CustomerDetail({
  profile,
  notice,
}: Readonly<{
  profile: Customer;
  notice?: string;
}>) {
  const me = useMe();
  const { search } = useLocation();
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState(notice);
  const [customer, setCustomer] = useState(profile);
  const navigate = useNavigate();
  const [removing, setRemoving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [archiveSuccess, setArchiveSuccess] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const restoreFocus = useRef(false);
  const canWrite = me?.permissions.includes('customers.write');

  useEffect(() => {
    if (confirming || !restoreFocus.current) return;
    restoreFocus.current = false;
    heading.current?.focus();
  }, [confirming]);

  if (confirming && canWrite) {
    return (
      <CustomerArchiveConfirmation
        customer={customer}
        onCancel={() => setConfirming(false)}
        onArchived={(archived) => {
          setCustomer(archived);
          setConfirming(false);
          setArchiveSuccess(true);
        }}
      />
    );
  }

  return (
    <>
      {message && !archiveSuccess && <Alert tone="success">{message}</Alert>}
      {removing && canWrite && (
        <ArchiveDialog
          permanent
          title="Eliminar cliente"
          label={customerName(customer)}
          message="Esta acción es definitiva y no se puede deshacer."
          archive={() => deleteCustomer(customer.id)}
          onDismiss={() => setRemoving(false)}
          onArchived={() =>
            void navigate('/clientes' + search, { replace: true })
          }
        />
      )}
      {editing && canWrite && (
        <ProfileFormModal
          title="Editar cliente"
          onDismiss={() => setEditing(false)}
        >
          {(controls) => (
            <CustomerForm
              customer={customer}
              cancelTo={`/clientes/${customer.id}`}
              modal={{
                ...controls,
                onSaved: (saved, reviewing) => {
                  setCustomer(saved);
                  setMessage('Cambios guardados correctamente.');
                  controls.onDraftChange(false);
                  if (!reviewing) setEditing(false);
                },
              }}
            />
          )}
        </ProfileFormModal>
      )}
      <div className="customer-detail">
        <header className="customer-heading profile-heading">
          <div>
            <p className="customer-eyebrow">Clientes / Ficha</p>
            <h1 ref={heading} tabIndex={-1}>
              {customerName(customer)}
            </h1>
            <p>
              {CUSTOMER_TYPE_LABEL[customer.type]} ·{' '}
              <span className="customer-desktop">{customer.phone}</span>
              <span className="customer-mobile">
                {customer.active ? 'Cliente activo' : 'Cliente archivado'}
              </span>
            </p>
          </div>
          {canWrite && (
            <ProfileActions
              remove={
                canWrite
                  ? {
                      label: 'Eliminar cliente',
                      onClick: () => setRemoving(true),
                    }
                  : undefined
              }
              edit={{
                onClick: () => setEditing(true),
                label: 'Editar cliente',
              }}
              archive={
                customer.active
                  ? {
                      label: 'Archivar cliente',
                      onClick: () => {
                        restoreFocus.current = true;
                        setConfirming(true);
                      },
                    }
                  : undefined
              }
            />
          )}
        </header>
        {archiveSuccess && (
          <div className="customer-archive-success">
            <Alert tone="success">
              <strong>Cliente archivado</strong>
              <p>Podés seguir consultando su ficha, vehículos e historial.</p>
            </Alert>
          </div>
        )}
        <div className="customer-detail-grid">
          <section
            className="customer-panel customer-contact"
            aria-labelledby="customer-contact-title"
          >
            <h2 id="customer-contact-title">Datos de contacto</h2>
            <CustomerStatus active={customer.active} />
            <dl>
              <div className="customer-contact-phone">
                <dt>Teléfono / WhatsApp</dt>
                <dd>{customer.phone}</dd>
              </div>
              <div
                className={customer.taxId ? undefined : 'customer-empty-tax-id'}
              >
                <dt>DNI/CUIT</dt>
                <dd>{customer.taxId ?? 'Sin informar'}</dd>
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
          </section>
          <div className="customer-detail-operations">
            <CustomerVehicles id={customer.id} active={customer.active} />
            <CustomerHistory id={customer.id} />
          </div>
        </div>
      </div>
    </>
  );
}

function CustomerVehicles({
  id,
  active,
}: Readonly<{ id: string; active: boolean }>) {
  const me = useMe();
  const { result, retry } = useQuery(listCustomerVehicles, id);
  const { hash, search } = useLocation();
  const [registering, setRegistering] = useState(false);
  const source = { sourceCustomerId: id, customerSearch: search };
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (hash === '#vehiculos') heading.current?.focus();
  }, [hash]);

  return (
    <section
      className="customer-panel customer-vehicles"
      aria-labelledby="vehiculos"
    >
      <h2 id="vehiculos" ref={heading} tabIndex={-1}>
        Vehículos
      </h2>
      {result.status === 'loading' && <output>Cargando vehículos…</output>}
      {result.status === 'error' && (
        <CustomerQueryError
          title="No pudimos cargar los vehículos."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' &&
        (result.data.length ? (
          <ul>
            {result.data.map((vehicle) => {
              const name = [vehicle.brand, vehicle.model]
                .filter(Boolean)
                .join(' ');
              const plate = vehicle.plate ?? 'Sin patente';
              const mileage =
                vehicle.mileage === null
                  ? null
                  : `${kilometers.format(vehicle.mileage)} km`;
              return (
                <li key={vehicle.id}>
                  <Link
                    className="customer-vehicle-link"
                    to={`/vehiculos/${vehicle.id}`}
                    state={source}
                  >
                    {name || 'Vehículo'}
                    <span className="customer-desktop"> · {plate}</span>
                  </Link>
                  <p>
                    <span className="customer-mobile">{plate} · </span>
                    {[mileage, vehicle.active ? 'Activo' : 'Archivado']
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </li>
              );
            })}
          </ul>
        ) : (
          <output>Este cliente todavía no tiene vehículos asociados.</output>
        ))}
      {active && me?.permissions.includes('customers.write') && (
        <div>
          <button
            type="button"
            className="secondary"
            aria-haspopup="dialog"
            onClick={() => setRegistering(true)}
          >
            + Registrar vehículo
          </button>
          {registering && (
            <ProfileFormModal
              title="Nuevo vehículo"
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
        </div>
      )}
    </section>
  );
}
