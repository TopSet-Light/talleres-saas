import { lazy, Suspense, useRef } from 'react';
import {
  Link,
  Outlet,
  useLocation,
  useParams,
  useSearchParams,
} from 'react-router';
import { useMe } from '../../auth/providers/session';
import { getCustomer } from '../../customers/api/customers';
import { customerName } from '../../customers/lib/format';
import { useQuery } from '../../../shared/api/useQuery';
import { useSearchDraft } from '../../../shared/lib/useSearchDraft';
import { pesos } from '../../estimates/lib/format';
import { getVehicle } from '../../vehicles/api/vehicles';
import { vehicleName, vehiclePlate } from '../../vehicles/lib/format';
import { VehicleQueryError } from '../../vehicles/components/VehicleQueryError';
import {
  getWorkOrder,
  orderPath,
  type WorkOrderDetail,
} from '../../work-orders/api/work-orders';
import { listBilling, type BillingRow } from '../api/billing';
import '../styles/billing.css';

const BillingPanel = lazy(async () => ({
  default: (await import('../../work-orders/components/WorkOrderBilling'))
    .WorkOrderBillingPanel,
}));
const searchLabel = 'Buscar por liquidación, OT o cliente';
const allBalances = {
  '': 'Todos los saldos',
  pending: 'Pendientes',
  paid: 'Saldadas',
  unsettled: 'Sin liquidar',
};
const mobileBalances = { ...allBalances, '': 'Todas' };

export function BillingLayout() {
  const me = useMe();
  const { search } = useLocation();
  return (
    <>
      <div className="home-toolbar billing-toolbar">
        <p>
          {me?.workshop.name} <span aria-hidden="true">/</span>{' '}
          <Link to={`/liquidaciones${search}`}>Liquidaciones y cobros</Link>
        </p>
        <Link className="home-search" to="/buscar">
          <span aria-hidden="true">⌕</span> Buscar patente, cliente u OT
        </Link>
      </div>
      <Outlet />
    </>
  );
}

function Amount({ value }: Readonly<{ value: string | null }>) {
  return value === null ? '—' : pesos(value);
}

function Balance({
  value,
  mobile = false,
}: Readonly<{ value: string | null; mobile?: boolean }>) {
  if (value === null)
    return <span className="billing-badge">Sin liquidar</span>;
  if (value === '0.00')
    return <span className="billing-badge billing-paid">Saldada</span>;
  return (
    <span className="billing-badge billing-pending">
      {pesos(value)}
      {mobile ? ' pendientes' : ''}
    </span>
  );
}

export function BillingPage() {
  const [params, setParams] = useSearchParams();
  const { search } = useLocation();
  const q = params.get('q') ?? '';
  const requestedMethod = params.get('method');
  const method =
    requestedMethod === 'CASH' || requestedMethod === 'TRANSFER'
      ? requestedMethod
      : '';
  const requestedBalance = params.get('balance');
  const balance =
    requestedBalance && Object.hasOwn(allBalances, requestedBalance)
      ? requestedBalance
      : '';
  const sort = params.get('sort') === 'oldest' ? 'oldest' : '';
  const requestedPage = Number(params.get('page') ?? '1');
  const page =
    Number.isInteger(requestedPage) &&
    requestedPage >= 1 &&
    requestedPage <= 10000
      ? requestedPage
      : 1;
  const searchDraft = useSearchDraft(q, (value) => update('q', value));
  const query = new URLSearchParams();
  if (q.trim()) query.set('q', q.trim());
  if (method) query.set('method', method);
  if (balance) query.set('balance', balance);
  if (sort) query.set('sort', sort);
  if (page > 1) query.set('page', String(page));
  const { result, retry } = useQuery(
    listBilling,
    query.toString(),
    q ? 250 : 0,
  );

  function update(key: string, value: string) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (key !== 'page') next.delete('page');
        if (value && (key !== 'page' || value !== '1')) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: key !== 'page' },
    );
  }

  return (
    <main className="billing-page">
      <Link className="billing-back billing-mobile" to="/mas">
        ‹ Más
      </Link>
      <header className="billing-heading">
        <span className="billing-eyebrow">Administración / Cobros</span>
        <h1>Liquidaciones y cobros</h1>
        <p className="billing-desktop">
          Consultá importes liquidados, anticipos y saldos.
        </p>
        <p className="billing-mobile">
          Consultá saldos y anticipos del taller.
        </p>
      </header>
      <div className="billing-filters">
        <label className="billing-search">
          <span aria-hidden="true">⌕</span>
          <span className="visually-hidden">{searchLabel}</span>
          <input
            type="search"
            maxLength={160}
            autoComplete="off"
            placeholder={searchLabel}
            value={searchDraft.value}
            onChange={(event) => searchDraft.onChange(event.target.value)}
          />
        </label>
        <div className="billing-desktop billing-filter-selects">
          <label>
            <span className="visually-hidden">Medio de pago</span>
            <select
              value={method}
              onChange={(event) => update('method', event.target.value)}
            >
              <option value="">Medio</option>
              <option value="CASH">Efectivo</option>
              <option value="TRANSFER">Transferencia</option>
            </select>
          </label>
          <label>
            <span className="visually-hidden">Saldo</span>
            <select
              value={balance}
              onChange={(event) => update('balance', event.target.value)}
            >
              {Object.entries(allBalances).map(([value, label]) => (
                <option key={value} value={value}>
                  {value ? label : 'Saldo'}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="visually-hidden">Ordenar por fecha</span>
            <select
              value={sort}
              onChange={(event) => update('sort', event.target.value)}
            >
              <option value="">Fecha</option>
              <option value="oldest">Más antiguas primero</option>
            </select>
          </label>
        </div>
        <div
          className="billing-mobile billing-filter-buttons"
          aria-label="Saldo"
        >
          {Object.entries(mobileBalances)
            .filter(([value]) => value !== 'unsettled' || balance === value)
            .map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={value === balance}
                onClick={() => update('balance', value)}
              >
                {label}
              </button>
            ))}
        </div>
      </div>
      {result.status === 'loading' && (
        <output>Cargando liquidaciones y cobros…</output>
      )}
      {result.status === 'error' && (
        <VehicleQueryError
          title="No pudimos consultar las liquidaciones y los cobros."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' && (
        <>
          {result.data.items.length > 0 ? (
            <BillingResults items={result.data.items} search={search} />
          ) : (
            <div className="billing-empty">
              <p>
                {q || method || balance || page > 1
                  ? 'No encontramos órdenes con esos filtros.'
                  : 'Todavía no hay órdenes para registrar cobros.'}
              </p>
              {!q && !method && !balance && page === 1 && (
                <Link to="/ordenes">Ir a órdenes de trabajo</Link>
              )}
            </div>
          )}
          {(page > 1 || result.data.hasMore) && (
            <nav
              className="billing-pagination"
              aria-label="Paginación de liquidaciones"
            >
              <button
                type="button"
                className="secondary"
                disabled={page <= 1}
                onClick={() => update('page', String(page - 1))}
              >
                Anterior
              </button>
              <span>Página {page}</span>
              <button
                type="button"
                className="secondary"
                disabled={!result.data.hasMore}
                onClick={() => update('page', String(page + 1))}
              >
                Siguiente
              </button>
            </nav>
          )}
        </>
      )}
    </main>
  );
}

function BillingResults({
  items,
  search,
}: Readonly<{ items: BillingRow[]; search: string }>) {
  const detailUrl = (item: BillingRow) =>
    `/liquidaciones/${encodeURIComponent(item.id)}${search}`;
  function paymentLink(item: BillingRow) {
    if (!item.canRegisterPayment) return null;
    const action =
      item.total === null ? 'Registrar anticipo' : 'Registrar cobro';
    return (
      <Link
        className="billing-pay"
        to={`${detailUrl(item)}#registrar-cobro`}
        aria-label={`${action} en ${item.number}`}
      >
        {action}
      </Link>
    );
  }
  return (
    <>
      <div className="billing-table billing-desktop">
        <table aria-label="Liquidaciones y cobros">
          <thead>
            <tr>
              {['Liquidación', 'OT y cliente', 'Total', 'Pagado', 'Saldo'].map(
                (label) => (
                  <th scope="col" key={label}>
                    {label}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td>
                  <Link className="billing-folio" to={detailUrl(item)}>
                    {item.settlementNumber ?? item.number}
                  </Link>
                </td>
                <td>
                  {[item.number, item.customerName].filter(Boolean).join(' · ')}
                </td>
                <td>
                  <Amount value={item.total} />
                </td>
                <td>
                  <Amount value={item.totalPaid} />
                </td>
                <td>
                  <div className="billing-row-actions">
                    <Balance value={item.balance} />
                    {paymentLink(item)}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="billing-cards billing-mobile">
        {items.map((item) => (
          <li key={item.id}>
            <Link className="billing-card-link" to={detailUrl(item)}>
              <span className="billing-card-folio">
                {item.settlementNumber ?? item.number}
              </span>
              <strong>{item.customerName ?? item.number}</strong>
              <span className="billing-card-description">
                {item.number} ·{' '}
                {item.total === null
                  ? `Cobrado ${pesos(item.totalPaid)}`
                  : `Total ${pesos(item.total)}`}
              </span>
              <Balance value={item.balance} mobile />
              <span className="billing-chevron" aria-hidden="true">
                ›
              </span>
            </Link>
            {paymentLink(item)}
          </li>
        ))}
      </ul>
    </>
  );
}

export function BillingOrderPage() {
  const { id = '' } = useParams();
  const { search, hash } = useLocation();
  const { result, retry } = useQuery(getWorkOrder, id);

  return (
    <main className="billing-page billing-order-page">
      <Link className="billing-back" to={`/liquidaciones${search}`}>
        ‹ Liquidaciones y cobros
      </Link>
      {result.status === 'loading' && <output>Cargando orden…</output>}
      {result.status === 'error' && (
        <VehicleQueryError
          title="No pudimos cargar la orden."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' && (
        <BillingOrder
          key={id}
          order={result.data}
          paymentFirst={hash === '#registrar-cobro'}
        />
      )}
    </main>
  );
}

function BillingOrder({
  order,
  paymentFirst,
}: Readonly<{ order: WorkOrderDetail; paymentFirst: boolean }>) {
  const me = useMe();
  const operations = useRef(new Map<string, string>());
  const customer = useQuery(getCustomer, order.customerId).result;
  const vehicle = useQuery(getVehicle, order.vehicleId).result;
  const client =
    customer.status === 'success' ? customerName(customer.data) : null;
  const car = vehicle.status === 'success' ? vehicle.data : null;
  return (
    <>
      <header className="billing-heading">
        <span className="billing-eyebrow">Administración / Liquidación</span>
        <h1>{[order.number, client].filter(Boolean).join(' · ')}</h1>
        {car && (
          <p>
            {vehicleName(car)} · {vehiclePlate(car.plate)}
          </p>
        )}
        <Link to={orderPath(order.id)}>Ver orden de trabajo</Link>
      </header>
      <Suspense fallback={<output>Cargando liquidación y cobros…</output>}>
        <BillingPanel
          order={order}
          canRegisterPayment={
            me?.permissions.includes('payments.register') ?? false
          }
          canAdjustPayment={
            me?.permissions.includes('payments.adjust') ?? false
          }
          paymentOperations={operations}
          paymentFirst={paymentFirst}
        />
      </Suspense>
    </>
  );
}
