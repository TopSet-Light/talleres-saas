import { useEffect, useRef } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { useMe } from '../../auth/providers/session';
import { listCustomers, type CustomerSummary } from '../api/customers';
import { CustomerBack } from '../components/CustomerBack';
import { CustomerQueryError } from '../components/CustomerQueryError';
import { CustomerStatus } from '../components/CustomerStatus';
import { useCustomerQuery } from '../hooks/useCustomerQuery';
import { CUSTOMER_TYPE_LABEL, customerName } from '../lib/format';

const SEARCH_LABEL = 'Buscar por nombre, teléfono, DNI o CUIT';

export function CustomersPage() {
  const me = useMe();
  const { hash, search } = useLocation();
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const status = params.get('estado') ?? '';
  const { result, retry } = useCustomerQuery(listCustomers, query.trim(), 250);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (hash === '#buscar-clientes') input.current?.focus();
  }, [hash]);

  function setFilter(key: 'q' | 'estado', value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  const customers =
    result.status === 'success'
      ? result.data.filter(({ active }) => {
          if (status === 'activos') return active;
          if (status === 'archivados') return !active;
          return true;
        })
      : [];

  return (
    <main className="customers-page customer-list-page">
      <CustomerBack to="/mas">Menú</CustomerBack>
      <header className="customer-heading">
        <div>
          <p className="customer-eyebrow">Contactos</p>
          <h1>Clientes</h1>
          <p>Buscá por nombre, teléfono, DNI o CUIT.</p>
        </div>
      </header>
      <div className="customer-filters">
        <label className="customer-search">
          <span aria-hidden="true">⌕</span>
          <span className="visually-hidden">{SEARCH_LABEL}</span>
          <input
            id="buscar-clientes"
            ref={input}
            type="search"
            value={query}
            maxLength={160}
            placeholder={SEARCH_LABEL}
            onChange={(event) => setFilter('q', event.target.value)}
          />
        </label>
        <label
          className={`customer-filter${status ? ' customer-filter-active' : ''}`}
        >
          <span className="visually-hidden">Estado del cliente</span>
          <select
            value={status}
            onChange={(event) => setFilter('estado', event.target.value)}
          >
            <option value="">Todos</option>
            <option value="activos">Activos</option>
            <option value="archivados">Archivados</option>
          </select>
        </label>
      </div>
      {me?.permissions.includes('customers.write') && (
        <Link
          className="button-link primary customer-new"
          to={`/clientes/nuevo${search}`}
        >
          + Nuevo cliente
        </Link>
      )}
      {result.status === 'loading' && <p role="status">Cargando clientes…</p>}
      {result.status === 'error' && (
        <CustomerQueryError
          title="No pudimos cargar los clientes."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' &&
        (customers.length ? (
          <CustomerResults customers={customers} search={search} />
        ) : (
          <p className="customer-empty" role="status">
            {query.trim() || status
              ? 'No encontramos clientes que coincidan con la búsqueda.'
              : 'Todavía no hay clientes registrados.'}
          </p>
        ))}
    </main>
  );
}

function CustomerResults({
  customers,
  search,
}: {
  customers: CustomerSummary[];
  search: string;
}) {
  return (
    <div className="customer-results">
      <table aria-label="Clientes">
        <thead>
          <tr>
            <th scope="col">Cliente</th>
            <th scope="col">Tipo</th>
            <th scope="col">Teléfono</th>
            <th scope="col">Vehículos</th>
            <th scope="col">Estado</th>
          </tr>
        </thead>
        <tbody>
          {customers.map((customer) => {
            const to = `/clientes/${customer.id}${search}`;
            return (
              <tr key={customer.id}>
                <td className="customer-result-name">
                  <Link to={to}>
                    {customerName(customer)}
                    <span className="customer-chevron" aria-hidden="true">
                      ›
                    </span>
                  </Link>
                </td>
                <td className="customer-result-type">
                  {CUSTOMER_TYPE_LABEL[customer.type]}
                </td>
                <td className="customer-result-phone">{customer.phone}</td>
                <td className="customer-result-vehicles">
                  <Link to={`${to}#vehiculos`}>Ver vehículos</Link>
                </td>
                <td className="customer-result-status">
                  <CustomerStatus active={customer.active} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
