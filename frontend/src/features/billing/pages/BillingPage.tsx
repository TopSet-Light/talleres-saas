import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import AddRounded from '@mui/icons-material/AddRounded';
import SearchRounded from '@mui/icons-material/SearchRounded';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import useMediaQuery from '@mui/material/useMediaQuery';
import { type CSSProperties, lazy, Suspense, useRef, useState } from 'react';
import {
  Link,
  Navigate,
  Outlet,
  useLocation,
  useParams,
  useSearchParams,
} from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { useSearchDraft } from '../../../shared/lib/useSearchDraft';
import { Alert } from '../../../shared/ui/Alert';
import {
  RecordPagination,
  usePageSize,
} from '../../../shared/ui/RecordPagination';
import { useMe } from '../../auth/providers/session';
import { getCustomer } from '../../customers/api/customers';
import { customerName } from '../../customers/lib/format';
import { pesos } from '../../estimates/lib/format';
import { getVehicle } from '../../vehicles/api/vehicles';
import { VehiclePlate } from '../../vehicles/components/VehiclePlate';
import { vehicleName } from '../../vehicles/lib/format';
import {
  getWorkOrder,
  orderPath,
  type WorkOrderDetail,
} from '../../work-orders/api/work-orders';
import { FinancialStatus } from '../../work-orders/components/FinancialStatus';
import { signedPesos } from '../../work-orders/lib/billing';
import { statusLabels } from '../../work-orders/lib/status';
import {
  listBilling,
  type BillingRow,
  type BillingSummary,
} from '../api/billing';
import {
  BillingFiltersDialog,
  NewPaymentDialog,
  paymentMethods,
  QuickSettlementDialog,
  ResetBillingDialog,
} from '../components/BillingDialogs';
import { BillingHeading } from '../components/BillingHeading';
import { BillingLoadError } from '../components/BillingLoadError';
import { BillingRowActions } from '../components/BillingRowActions';
import '../styles/billing.css';

const BillingPanel = lazy(async () => ({
  default: (await import('../../work-orders/components/WorkOrderBilling'))
    .WorkOrderBillingPanel,
}));
// El saldo se filtra desde las tarjetas; el parámetro de la URL se conserva.
const balances = ['pending', 'paid', 'unsettled', 'today'];

export function BillingLayout() {
  return <Outlet />;
}

const amount = (value: string | null) => (value === null ? '—' : pesos(value));

function Indicators({
  summary,
  active,
  filter,
}: Readonly<{
  summary?: BillingSummary;
  active: string;
  filter: (value: string) => void;
}>) {
  const cards = [
    ['pending', 'Pendiente de cobro', summary && pesos(summary.pending)],
    [
      'today',
      'Cobrado hoy',
      summary &&
        (summary.today.startsWith('-')
          ? signedPesos(summary.today)
          : pesos(summary.today)),
    ],
    [
      'unsettled',
      'Órdenes sin liquidar',
      summary?.ready.toLocaleString('es-AR'),
    ],
    ['paid', 'Órdenes saldadas', summary?.paid.toLocaleString('es-AR')],
  ] as const;
  return (
    <div
      className="billing-indicators"
      role="group"
      aria-label="Resumen del taller"
    >
      {cards.map(([value, label, text = '—']) => (
        <button
          key={value}
          type="button"
          aria-pressed={active === value}
          onClick={() => filter(active === value ? '' : value)}
        >
          <span>{label}</span>{' '}
          {/* El largo ajusta el tamaño para que el importe no se parta. */}
          <strong style={{ '--length': text.length } as CSSProperties}>
            {text}
          </strong>
        </button>
      ))}
    </div>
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
    requestedBalance && balances.includes(requestedBalance)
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
  const [filtering, setFiltering] = useState(false);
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
  const filters = [method, sort].filter(Boolean).length;
  const filtered = !!(q || method || balance);
  if (data && page > 1 && !data.items.length) {
    const next = new URLSearchParams(params);
    const last = Math.ceil(data.total / limit);
    if (last > 1) next.set('page', String(last));
    else next.delete('page');
    return <Navigate replace to={{ search: next.toString() }} />;
  }
  return (
    <main className="billing-page">
      <BillingHeading
        title={desktop ? 'Liquidaciones ' : 'Cobros'}
        accent={desktop ? 'y cobros' : undefined}
        detail={desktop ? 'Resumen del taller · Importes en ARS' : undefined}
        back={desktop ? undefined : { to: '/mas', label: 'Volver al menú' }}
      >
        {canPay && (
          <button
            type="button"
            className="billing-strong"
            onClick={() => setNewPayment(true)}
          >
            <AddRounded aria-hidden="true" fontSize="small" />
            Nuevo cobro
          </button>
        )}
      </BillingHeading>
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
            aria-label="Buscar liquidación, OT, cliente o patente"
            placeholder={
              desktop
                ? 'Buscar liquidación, OT, cliente o patente'
                : 'OT, cliente o patente'
            }
            value={searchDraft.value}
            onChange={(event) => searchDraft.onChange(event.target.value)}
          />
        </label>
        {desktop ? (
          <>
            <select
              aria-label="Medio de pago"
              value={method}
              onChange={(e) => update('method', e.target.value)}
            >
              <option value="">Todos los medios</option>
              {paymentMethods.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <select
              aria-label="Ordenar por fecha"
              value={sort}
              onChange={(e) => update('sort', e.target.value)}
            >
              <option value="">Más recientes</option>
              <option value="oldest">Más antiguas</option>
            </select>
          </>
        ) : (
          <button
            type="button"
            className="billing-button"
            aria-haspopup="dialog"
            onClick={() => setFiltering(true)}
          >
            Filtros{filters ? ' (' + filters + ')' : ''}
          </button>
        )}
      </div>
      {filtering && !desktop && (
        <BillingFiltersDialog
          method={method}
          sort={sort}
          total={data?.total}
          update={update}
          clear={() =>
            setParams(
              (current) => {
                const next = new URLSearchParams(current);
                for (const key of ['method', 'sort', 'page']) next.delete(key);
                return next;
              },
              { replace: true },
            )
          }
          close={() => setFiltering(false)}
        />
      )}
      {result.status === 'loading' && (
        <RecordSkeleton
          label="Cargando liquidaciones y cobros…"
          variant={desktop ? 'table' : 'cards'}
        />
      )}
      {result.status === 'error' && (
        <BillingLoadError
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
              desktop={desktop}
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
            <section className="charge-card billing-message">
              <strong>
                {filtered
                  ? 'No encontramos órdenes con esos filtros.'
                  : history
                    ? 'Todavía no hay órdenes en el historial.'
                    : 'Todavía no hay órdenes para registrar cobros.'}
              </strong>
              {filtered ? (
                <button
                  type="button"
                  className="billing-button"
                  onClick={() =>
                    setParams(
                      {
                        ...(history ? { tab: 'history' } : {}),
                        ...(limit === 10 ? {} : { cantidad: String(limit) }),
                      },
                      { replace: true },
                    )
                  }
                >
                  Limpiar filtros
                </button>
              ) : (
                !history && (
                  <Link className="billing-button" to="/ordenes">
                    Ir a órdenes de trabajo
                  </Link>
                )
              )}
            </section>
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

function BillingResults({
  items,
  search,
  desktop,
  onQuick,
  onReset,
}: Readonly<{
  items: BillingRow[];
  search: string;
  desktop: boolean;
  onQuick: (item: BillingRow) => void;
  onReset: (item: BillingRow) => void;
}>) {
  // Con menos ancho, siete columnas parten los importes: se usan tarjetas.
  const wide = useMediaQuery('(min-width: 1360px)');
  const detail = (item: BillingRow) =>
    '/liquidaciones/' + encodeURIComponent(item.id) + search;
  const actions = (item: BillingRow) => (
    <BillingRowActions
      item={item}
      url={detail(item)}
      desktop={desktop}
      onQuick={onQuick}
      onReset={onReset}
    />
  );
  if (!wide)
    return (
      <ul className="billing-cards" aria-label="Liquidaciones y cobros">
        {items.map((item) => (
          <li key={item.id}>
            <Link to={detail(item)}>
              <span className="billing-card-heading">
                <b>
                  {[item.settlementNumber, item.number]
                    .filter(Boolean)
                    .join(' · ')}
                </b>
                <FinancialStatus item={item} />
              </span>
              <strong>{item.customerName || 'Sin cliente'}</strong>
              <small>{(item.vehicleName ?? item.vehicle) || 'Vehículo'}</small>
              {item.vehiclePlate !== undefined && (
                <VehiclePlate
                  plate={item.vehiclePlate}
                  className="billing-plate"
                />
              )}
              <small>
                Orden: {statusLabels[item.status]}
                {item.needsBreakdown && ' · Sin desglose'}
              </small>
            </Link>
            <div className="billing-card-footer">
              <span>
                <strong>
                  {item.credit !== '0.00'
                    ? pesos(item.credit)
                    : item.balance === null
                      ? 'Por definir'
                      : pesos(item.balance)}
                </strong>
                <small>
                  {item.credit !== '0.00'
                    ? 'A favor'
                    : item.total === null
                      ? 'Cobrado ' + pesos(item.totalPaid)
                      : 'Saldo de ' + pesos(item.total)}
                </small>
              </span>
              {actions(item)}
            </div>
          </li>
        ))}
      </ul>
    );
  return (
    <table className="billing-table" aria-label="Liquidaciones y cobros">
      <thead>
        <tr>
          {[
            'Liquidación',
            'Cliente y vehículo',
            'Estado',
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
            <th scope="row">
              <Link to={detail(item)}>
                {item.settlementNumber ?? item.number}
              </Link>
              {item.settlementNumber && <small>{item.number}</small>}
              {item.needsBreakdown && <small>Sin desglose</small>}
            </th>
            <td>
              <strong>{item.customerName || 'Sin cliente'}</strong>
              <small>{(item.vehicleName ?? item.vehicle) || 'Vehículo'}</small>
              {item.vehiclePlate !== undefined && (
                <VehiclePlate
                  plate={item.vehiclePlate}
                  className="billing-plate"
                />
              )}
            </td>
            <td>
              <FinancialStatus item={item} />
              <small>Orden: {statusLabels[item.status]}</small>
            </td>
            <td>{amount(item.total)}</td>
            <td>{pesos(item.totalPaid)}</td>
            <td>
              {item.credit !== '0.00' ? (
                <>
                  {pesos(item.credit)}
                  <small>A favor</small>
                </>
              ) : (
                amount(item.balance)
              )}
            </td>
            <td>{actions(item)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function BillingOrderPage() {
  const { id = '' } = useParams();
  const { search, hash } = useLocation();
  const { result, retry } = useQuery(getWorkOrder, id);

  return (
    <main className="billing-page">
      {result.status !== 'success' && (
        <BillingHeading
          title="Liquidación "
          accent="y cobros"
          back={{
            to: '/liquidaciones' + search,
            label: 'Volver a liquidaciones y cobros',
          }}
        />
      )}
      {result.status === 'loading' && (
        <RecordSkeleton label="Cargando orden…" variant="profile" />
      )}
      {result.status === 'error' && (
        <BillingLoadError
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
  const [resetting, setResetting] = useState(false);
  // Cada restablecimiento vuelve a consultar la cuenta y muestra el detalle.
  const [resets, setResets] = useState(0);
  const customer = useQuery(getCustomer, order.customerId).result;
  const vehicle = useQuery(getVehicle, order.vehicleId).result;
  const car = vehicle.status === 'success' ? vehicle.data : null;
  const client =
    customer.status === 'success' ? customerName(customer.data) : undefined;
  return (
    <>
      {resets > 0 && (
        <Alert key={resets} tone="success">
          Se restablecieron la liquidación y los cobros de {order.number}.
        </Alert>
      )}
      <Suspense
        fallback={
          <RecordSkeleton
            label="Cargando liquidación y cobros…"
            variant="form"
          />
        }
      >
        <BillingPanel
          key={resets}
          order={order}
          identity={{
            customer: client,
            vehicle: car
              ? {
                  name: [vehicleName(car), car.year].filter(Boolean).join(' '),
                  plate: car.plate,
                }
              : undefined,
            orderLink: (
              <Link
                className="charge-link"
                state={{ billingSearch: search }}
                to={orderPath(order.id)}
              >
                Ver orden<span> de trabajo</span>
              </Link>
            ),
            listUrl: '/liquidaciones' + search,
            onReset: () => setResetting(true),
          }}
          canRegisterPayment={
            me?.permissions.includes('payments.register') ?? false
          }
          canAdjustPayment={
            me?.permissions.includes('payments.adjust') ?? false
          }
          paymentOperations={operations}
          intent={resets ? '#historial' : intent}
        />
      </Suspense>
      {resetting && (
        <ResetBillingDialog
          item={{
            id: order.id,
            number: order.number,
            customerName: client ?? null,
          }}
          close={() => setResetting(false)}
          done={() => {
            setResetting(false);
            setResets(resets + 1);
          }}
        />
      )}
    </>
  );
}
