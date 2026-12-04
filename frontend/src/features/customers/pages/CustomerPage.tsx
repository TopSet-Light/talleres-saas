import { useEffect, useRef } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useMe } from '../../auth/providers/session';
import { Alert } from '../../../shared/ui/Alert';
import { getCustomer, listCustomerVehicles } from '../api/customers';
import { CustomerBack } from '../components/CustomerBack';
import { CustomerQueryError } from '../components/CustomerQueryError';
import { CustomerStatus } from '../components/CustomerStatus';
import { useCustomerQuery } from '../hooks/useCustomerQuery';
import { CUSTOMER_TYPE_LABEL, customerName } from '../lib/format';

const kilometers = new Intl.NumberFormat('es-AR');

export function CustomerPage() {
  const { id = '' } = useParams();
  const { search, state } = useLocation();
  const me = useMe();
  const { result, retry } = useCustomerQuery(getCustomer, id);
  const notice =
    state?.customerSaved === 'created'
      ? 'Cliente guardado correctamente.'
      : state?.customerSaved === 'updated'
        ? 'Cambios guardados correctamente.'
        : undefined;

  return (
    <main className="customers-page">
      <CustomerBack to={`/clientes${search}`}>Clientes</CustomerBack>
      {notice && <Alert tone="success">{notice}</Alert>}
      {result.status === 'loading' && <p role="status">Cargando ficha…</p>}
      {result.status === 'error' && (
        <CustomerQueryError
          title="No pudimos cargar la ficha."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' && (
        <div className="customer-detail">
          <header className="customer-heading">
            <div>
              <p className="customer-eyebrow">Clientes / Ficha</p>
              <h1>{customerName(result.data)}</h1>
              <p>
                {CUSTOMER_TYPE_LABEL[result.data.type]} ·{' '}
                <span className="customer-desktop">{result.data.phone}</span>
                <span className="customer-mobile">
                  {result.data.active ? 'Cliente activo' : 'Cliente archivado'}
                </span>
              </p>
            </div>
          </header>
          <div className="customer-detail-grid">
            <section
              className="customer-panel customer-contact"
              aria-labelledby="customer-contact-title"
            >
              <h2 id="customer-contact-title">Datos de contacto</h2>
              <CustomerStatus active={result.data.active} />
              <dl>
                <div className="customer-contact-phone">
                  <dt>Teléfono / WhatsApp</dt>
                  <dd>{result.data.phone}</dd>
                </div>
                <div
                  className={
                    result.data.taxId ? undefined : 'customer-empty-tax-id'
                  }
                >
                  <dt>DNI/CUIT</dt>
                  <dd>{result.data.taxId ?? 'Sin informar'}</dd>
                </div>
                {result.data.email && (
                  <div>
                    <dt>Email</dt>
                    <dd>{result.data.email}</dd>
                  </div>
                )}
                {result.data.address && (
                  <div>
                    <dt>Dirección</dt>
                    <dd>{result.data.address}</dd>
                  </div>
                )}
                {result.data.notes && (
                  <div className="customer-notes">
                    <dt>Notas</dt>
                    <dd>{result.data.notes}</dd>
                  </div>
                )}
              </dl>
              {me?.permissions.includes('customers.write') && (
                <Link
                  className="button-link customer-edit"
                  to={`/clientes/${id}/editar${search}`}
                >
                  Editar cliente
                </Link>
              )}
            </section>
            <CustomerVehicles id={id} />
          </div>
        </div>
      )}
    </main>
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
