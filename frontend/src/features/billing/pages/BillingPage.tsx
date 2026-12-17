import {
  NewPaymentDialog,
  QuickSettlementDialog,
  ResetBillingDialog,
  resetBillingLabel,
} from '../components/BillingDialogs';
import { Alert } from '../../../shared/ui/Alert';
import Tooltip from '@mui/material/Tooltip';
import NoteAddRounded from '@mui/icons-material/NoteAddRounded';
import VisibilityRounded from '@mui/icons-material/VisibilityRounded';
import PlaylistAddRounded from '@mui/icons-material/PlaylistAddRounded';
import RequestQuoteIcon from '@mui/icons-material/RequestQuote';
import RestartAltRounded from '@mui/icons-material/RestartAltRounded';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import { lazy, Suspense, useRef, useState } from 'react';
import {
  Link,
  Navigate,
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
import {
  listBilling,
  type BillingRow,
  type BillingSummary,
} from '../api/billing';
import SearchRounded from '@mui/icons-material/SearchRounded';
import TuneRounded from '@mui/icons-material/TuneRounded';
import { BackButton } from '../../../shared/ui/BackButton';
import {
  RecordPagination,
  usePageSize,
} from '../../../shared/ui/RecordPagination';
import { WorkOrderStatusBadge } from '../../work-orders/components/WorkOrderHeader';
import { FinancialStatus } from '../../work-orders/components/FinancialStatus';
import { signedPesos } from '../../work-orders/lib/billing';
import '../styles/billing.css';

const BillingPanel = lazy(async () => ({
  default: (await import('../../work-orders/components/WorkOrderBilling'))
    .WorkOrderBillingPanel,
}));
const searchLabel = 'Liquidación, OT, cliente o patente';
const allBalances = {
  '': 'Todos los saldos',
  pending: 'Pendientes',
  paid: 'Saldadas',
  unsettled: 'Sin liquidar',
  today: 'Con movimientos hoy',
};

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
      </div>
      <Outlet />
    </>
  );
}

function Amount({ value }: Readonly<{ value: string | null }>) {
  return value === null ? '—' : pesos(value);
}

function Indicators({
  summary,
  active,
  filter,
}: Readonly<{
  summary?: BillingSummary;
  active: string;
  filter: (value: string) => void;
}>) {
  return (
    <dl className="billing-indicators" aria-label="Resumen del taller">
      <div>
        <dt>
          <button
            type="button"
            aria-pressed={active === 'pending'}
            onClick={() => filter(active === 'pending' ? '' : 'pending')}
          >
            Pendiente de cobro
          </button>
        </dt>
        <dd>{summary ? pesos(summary.pending) : '—'}</dd>
      </div>
      <div>
        <dt>
          <button
            type="button"
            aria-pressed={active === 'today'}
            onClick={() => filter(active === 'today' ? '' : 'today')}
          >
            Cobrado hoy
          </button>
        </dt>
        <dd>
          {summary
            ? summary.today.startsWith('-')
              ? signedPesos(summary.today)
              : pesos(summary.today)
            : '—'}
        </dd>
      </div>
      <div>
        <dt>
          <button
            type="button"
            aria-pressed={active === 'unsettled'}
            onClick={() => filter(active === 'unsettled' ? '' : 'unsettled')}
          >
            Órdenes sin liquidar
          </button>
        </dt>
        <dd>{summary?.ready ?? '—'}</dd>
      </div>
      <div>
        <dt>
          <button
            type="button"
            aria-pressed={active === 'paid'}
            onClick={() => filter(active === 'paid' ? '' : 'paid')}
          >
            Órdenes saldadas
          </button>
        </dt>
        <dd>{summary?.paid ?? '—'}</dd>
      </div>
    </dl>
  );
}

export function BillingPage() {
  const canPay = useMe()?.permissions.includes('payments.register');
  const [newPayment, setNewPayment] = useState(false);
  const [quick, setQuick] = useState<BillingRow>();
  const [reset, setReset] = useState<BillingRow>();
  const [notice, setNotice] = useState('');
  const [params, setParams] = useSearchParams();
  const { search } = useLocation();
  const q = params.get('q') ?? '';
  const requestedMethod = params.get('method');
  const method =
    requestedMethod === 'CASH' || requestedMethod === 'TRANSFER'
      ? requestedMethod
      : '';
  const requestedBalance = params.get('balance');
  const history =
    params.get('tab') === 'history' || requestedBalance === 'paid';
  const tab = history ? 'history' : 'active';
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
  const { limit, desktop } = usePageSize(params.get('cantidad'));
  const [expanded, setExpanded] = useState(false);
  const query = new URLSearchParams({ limit: String(limit), tab });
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
        if (key === 'tab') next.delete('balance');
        if (key === 'balance') {
          if (value === 'paid') next.set('tab', 'history');
          if (value === 'pending' || value === 'unsettled') next.delete('tab');
        }
        if (value && (key !== 'page' || value !== '1')) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: key !== 'page' },
    );
  }

  const data = result.status === 'success' ? result.data : undefined;
  const filters = [balance, method, sort].filter(Boolean).length;
  if (data && page > 1 && !data.items.length) {
    const next = new URLSearchParams(params);
    const last = Math.ceil(data.total / limit);
    if (last > 1) next.set('page', String(last));
    else next.delete('page');
    return <Navigate replace to={{ search: next.toString() }} />;
  }
  return (
    <main className="billing-page">
      <div className="billing-page-title">
        <header className="billing-heading">
          <div className="heading-with-back">
            {!desktop && <BackButton to="/mas" label="Volver al menú" />}
            <h1>Liquidaciones y cobros</h1>
          </div>
          <p>Resumen del taller · Importes en ARS</p>
        </header>
        {canPay && (
          <button type="button" onClick={() => setNewPayment(true)}>
            + Nuevo cobro
          </button>
        )}
      </div>
      {newPayment && (
        <NewPaymentDialog search={search} close={() => setNewPayment(false)} />
      )}
      {quick && (
        <QuickSettlementDialog
          item={quick}
          close={() => setQuick(undefined)}
          done={(message) => {
            setQuick(undefined);
            setNotice(message);
            retry();
          }}
        />
      )}
      {reset && (
        <ResetBillingDialog
          item={reset}
          close={() => setReset(undefined)}
          done={() => {
            setReset(undefined);
            setNotice(
              'Se restablecieron la liquidación y los cobros de ' +
                reset.number +
                '.',
            );
            setParams(
              {
                q: reset.number,
                ...(reset.cancelled ? { tab: 'history' } : {}),
                ...(limit === 10 ? {} : { cantidad: String(limit) }),
              },
              { replace: true },
            );
            retry();
          }}
        />
      )}
      {notice && <Alert tone="success">{notice}</Alert>}
      <Indicators
        summary={data?.summary}
        active={balance}
        filter={(value) => update('balance', value)}
      />
      <Tabs
        value={tab}
        aria-label="Liquidaciones y cobros"
        onChange={(_, value) => {
          setExpanded(false);
          update('tab', value === 'history' ? 'history' : '');
        }}
      >
        <Tab
          value="active"
          label={
            'Por cobrar' +
            (data?.activeCount === undefined
              ? ''
              : ' (' + data.activeCount + ')')
          }
        />
        <Tab value="history" label="Historial" />
      </Tabs>
      <div className="billing-filters">
        <label className="billing-search">
          <SearchRounded aria-hidden="true" />
          <input
            type="search"
            maxLength={160}
            autoComplete="off"
            aria-label={searchLabel}
            placeholder={searchLabel}
            value={searchDraft.value}
            onChange={(event) => searchDraft.onChange(event.target.value)}
          />
        </label>
        <button
          type="button"
          className="billing-mobile secondary"
          aria-expanded={expanded}
          aria-controls="billing-options"
          onClick={() => setExpanded(!expanded)}
        >
          <TuneRounded /> Filtros{filters ? ' (' + filters + ')' : ''}
        </button>
        <div
          id="billing-options"
          className="billing-selects"
          hidden={!desktop && !expanded}
        >
          <select
            aria-label="Saldo"
            value={balance}
            onChange={(e) => update('balance', e.target.value)}
          >
            {Object.entries(allBalances).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Medio de pago"
            value={method}
            onChange={(e) => update('method', e.target.value)}
          >
            <option value="">Todos los medios</option>
            <option value="CASH">Efectivo</option>
            <option value="TRANSFER">Transferencia</option>
          </select>
          <select
            aria-label="Ordenar por fecha"
            value={sort}
            onChange={(e) => update('sort', e.target.value)}
          >
            <option value="">Más recientes</option>
            <option value="oldest">Más antiguas</option>
          </select>
        </div>
      </div>
      {(q || filters > 0) && (
        <button
          className="secondary billing-clear"
          type="button"
          onClick={() =>
            setParams(
              {
                ...(history ? { tab: 'history' } : {}),
                ...(limit === 10 ? {} : { cantidad: String(limit) }),
              },
              {
                replace: true,
              },
            )
          }
        >
          Limpiar filtros
        </button>
      )}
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
            <BillingResults
              items={result.data.items}
              search={search}
              onQuick={(item) => {
                setNotice('');
                setQuick(item);
              }}
              onReset={(item) => {
                setNotice('');
                setReset(item);
              }}
            />
          ) : (
            <div className="billing-empty">
              <p>
                {q || method || balance || page > 1
                  ? 'No encontramos órdenes con esos filtros.'
                  : history
                    ? 'Todavía no hay órdenes en el historial.'
                    : 'Todavía no hay órdenes para registrar cobros.'}
              </p>
              {!history && !q && !method && !balance && page === 1 && (
                <Link to="/ordenes">Ir a órdenes de trabajo</Link>
              )}
            </div>
          )}
          {data && data.total > 0 && (
            <RecordPagination
              {...{ page, limit, desktop }}
              total={data.total}
              count={data.items.length}
              singular="orden"
              plural="órdenes"
              onSize={(size) => update('cantidad', size)}
              goToPage={(number) => {
                update('page', String(number));
                window.scrollTo?.(0, 0);
              }}
            />
          )}
        </>
      )}
    </main>
  );
}

type BillingActions = {
  onQuick: (item: BillingRow) => void;
  onReset: (item: BillingRow) => void;
};
function Actions({
  item,
  url,
  onQuick,
  onReset,
}: Readonly<BillingActions & { item: BillingRow; url: string }>) {
  const permissions = useMe()?.permissions;
  const allowed =
    permissions?.includes('payments.register') && item.canRegisterPayment;
  function action(
    label: string,
    hash: string,
    Icon: typeof NoteAddRounded,
    primary = false,
  ) {
    return (
      <Tooltip title={label} describeChild arrow placement="top">
        <Link
          className={
            primary ? 'billing-icon billing-icon-primary' : 'billing-icon'
          }
          aria-label={label + ' en ' + item.number}
          to={url + hash}
        >
          <Icon aria-hidden="true" fontSize="small" />
        </Link>
      </Tooltip>
    );
  }
  return (
    <div className="billing-actions">
      {allowed &&
        action('Registrar cobro', '#registrar-cobro', RequestQuoteIcon, true)}
      {item.canSettle && !item.cancelled && (
        <Tooltip
          title="Agregar liquidación"
          describeChild
          arrow
          placement="top"
        >
          <button
            type="button"
            className="billing-icon"
            aria-label={'Agregar liquidación en ' + item.number}
            onClick={() => onQuick(item)}
          >
            <NoteAddRounded fontSize="small" />
          </button>
        </Tooltip>
      )}
      {(item.hasPayments || (!allowed && !item.canSettle)) &&
        action(
          'Ver detalle',
          item.hasPayments ? '#historial' : '',
          VisibilityRounded,
        )}
      {item.total !== null &&
        !item.cancelled &&
        action('Agregar adicional', '#complementaria', PlaylistAddRounded)}
      {permissions?.includes('payments.adjust') &&
        (item.settlementNumber !== null || item.hasPayments) && (
          <Tooltip
            title={resetBillingLabel}
            describeChild
            arrow
            placement="top"
          >
            <button
              type="button"
              className="billing-icon"
              aria-label={resetBillingLabel + ' en ' + item.number}
              onClick={() => onReset(item)}
            >
              <RestartAltRounded aria-hidden="true" fontSize="small" />
            </button>
          </Tooltip>
        )}
    </div>
  );
}

function BillingResults({
  items,
  search,
  onQuick,
  onReset,
}: Readonly<BillingActions & { items: BillingRow[]; search: string }>) {
  const detail = (item: BillingRow) =>
    '/liquidaciones/' + encodeURIComponent(item.id) + search;
  const money = (item: BillingRow) =>
    [
      ['Total', item.total],
      ['Cobrado', item.totalPaid],
      item.credit !== '0.00'
        ? ['A favor', item.credit]
        : ['Saldo', item.balance],
    ] as const;
  return (
    <>
      <div className="billing-table billing-desktop">
        <table aria-label="Liquidaciones y cobros">
          <thead>
            <tr>
              {[
                'Liquidación / OT',
                'Cliente y vehículo',
                'Total',
                'Cobrado',
                'Saldo',
                'Acciones',
              ].map((label) => (
                <th scope="col" key={label}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td>
                  <Link to={detail(item)}>
                    {item.settlementNumber ?? item.number}
                  </Link>
                  {item.settlementNumber && <small>{item.number}</small>}
                  <FinancialStatus item={item} />
                  {item.needsBreakdown && (
                    <small className="muted">Sin desglose</small>
                  )}
                </td>
                <td>
                  {item.customerName || 'Sin cliente'}
                  <small>{item.vehicle}</small>
                  <WorkOrderStatusBadge status={item.status} />
                </td>
                {money(item).map(([label, amount]) => (
                  <td key={label}>
                    {label === 'A favor' && <small>A favor</small>}
                    <Amount value={amount} />
                  </td>
                ))}
                <td>
                  <Actions
                    item={item}
                    url={detail(item)}
                    onQuick={onQuick}
                    onReset={onReset}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="billing-cards billing-mobile">
        {items.map((item) => (
          <li key={item.id}>
            <Link className="billing-card-link" to={detail(item)}>
              <div>
                <b>{item.settlementNumber ?? item.number}</b>
                <FinancialStatus item={item} />
                {item.needsBreakdown && (
                  <small className="muted">Sin desglose</small>
                )}
              </div>
              <WorkOrderStatusBadge status={item.status} />
              <strong>{item.customerName || 'Sin cliente'}</strong>
              <span>
                {[item.settlementNumber && item.number, item.vehicle]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              <dl>
                {money(item).map(([label, amount]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>
                      <Amount value={amount} />
                    </dd>
                  </div>
                ))}
              </dl>
            </Link>
            <Actions
              item={item}
              url={detail(item)}
              onQuick={onQuick}
              onReset={onReset}
            />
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
      {result.status !== 'success' && (
        <div className="heading-with-back">
          <BackButton
            to={'/liquidaciones' + search}
            label="Volver a liquidaciones y cobros"
          />
        </div>
      )}
      {result.status === 'loading' && <output>Cargando orden…</output>}
      {result.status === 'error' && (
        <VehicleQueryError
          title="No pudimos cargar la orden."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' && (
        <BillingOrder key={id} order={result.data} intent={hash} />
      )}
    </main>
  );
}

function BillingOrder({
  order,
  intent,
}: Readonly<{ order: WorkOrderDetail; intent: string }>) {
  const me = useMe();
  const { search } = useLocation();
  const operations = useRef(new Map<string, string>());
  const customer = useQuery(getCustomer, order.customerId).result;
  const vehicle = useQuery(getVehicle, order.vehicleId).result;
  const car = vehicle.status === 'success' ? vehicle.data : null;
  return (
    <>
      <BackButton
        to={'/liquidaciones' + search}
        label="Volver a liquidaciones y cobros"
      />
      <Suspense fallback={<output>Cargando liquidación y cobros…</output>}>
        <BillingPanel
          order={order}
          identity={{
            customer:
              customer.status === 'success'
                ? customerName(customer.data)
                : undefined,
            vehicle: car
              ? [vehicleName(car), car.year].filter(Boolean).join(' ') +
                ' · ' +
                vehiclePlate(car.plate)
              : undefined,
            orderLink: (
              <Link
                className="charge-order-link"
                state={{ billingSearch: search }}
                to={orderPath(order.id)}
              >
                Ver orden de trabajo
              </Link>
            ),
          }}
          canRegisterPayment={
            me?.permissions.includes('payments.register') ?? false
          }
          canAdjustPayment={
            me?.permissions.includes('payments.adjust') ?? false
          }
          paymentOperations={operations}
          intent={intent}
          listUrl={'/liquidaciones' + search}
        />
      </Suspense>
    </>
  );
}
