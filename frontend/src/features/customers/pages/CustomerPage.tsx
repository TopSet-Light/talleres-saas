import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useMe } from '../../auth/providers/session';
import { Alert } from '../../../shared/ui/Alert';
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
import { useCustomerQuery } from '../hooks/useCustomerQuery';
import { CUSTOMER_TYPE_LABEL, customerName } from '../lib/format';

const kilometers = new Intl.NumberFormat('es-AR');

export function CustomerPage() {
  const { id = '' } = useParams();
  const { search, state } = useLocation();
  const { result, retry } = useCustomerQuery(getCustomer, id);
  const notice =
    state?.customerSaved === 'created'
      ? 'Cliente guardado correctamente.'
      : state?.customerSaved === 'updated'
        ? 'Cambios guardados correctamente.'
        : undefined;

  return (
    <main className="customers-page">
      <CustomerBack to={`/clientes${search}`}>Volver a clientes</CustomerBack>
      {result.status === 'loading' && <p role="status">Cargando ficha…</p>}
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
}: {
  profile: Customer;
  notice?: string;
}) {
  const me = useMe();
  const { search } = useLocation();
  const [customer, setCustomer] = useState(profile);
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
      {notice && !archiveSuccess && <Alert tone="success">{notice}</Alert>}
      <div className="customer-detail">
        <header className="customer-heading">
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
            {canWrite && (
              <Link
                className="button-link customer-edit"
                to={`/clientes/${customer.id}/editar${search}`}
              >
                Editar cliente
              </Link>
            )}
            {canWrite && customer.active && (
              <button
                className="customer-danger customer-archive"
                type="button"
                onClick={() => {
                  restoreFocus.current = true;
                  setConfirming(true);
                }}
              >
                Archivar cliente
              </button>
            )}
          </section>
          <div className="customer-detail-operations">
            <CustomerVehicles id={customer.id} />
            <CustomerHistory id={customer.id} />
          </div>
        </div>
      </div>
    </>
  );
}

function CustomerVehicles({ id }: { id: string }) {
  const { result, retry } = useCustomerQuery(listCustomerVehicles, id);
  const { hash } = useLocation();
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
      {result.status === 'loading' && <p role="status">Cargando vehículos…</p>}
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
                  <strong>
                    {name || 'Vehículo'}
                    <span className="customer-desktop"> · {plate}</span>
                  </strong>
                  <p>
                    <span className="customer-mobile">{plate} · </span>
                    {[mileage, vehicle.active ? 'Activo' : 'Inactivo']
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </li>
              );
            })}
          </ul>
        ) : (
          <p role="status">
            Este cliente todavía no tiene vehículos asociados.
          </p>
        ))}
    </section>
  );
}
