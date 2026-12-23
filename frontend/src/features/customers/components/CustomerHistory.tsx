import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import { type KeyboardEvent, type ReactNode, useId, useState } from 'react';
import { useSegmentDirection } from '../../../shared/ui/useSegmentDirection';
import { Link } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { RecordLoadError } from '../../../shared/ui/RecordLoadError';
import { estimateStatuses } from '../../estimates/lib/format';
import { vehicleName, vehiclePlate } from '../../vehicles/lib/format';
import { orderPath } from '../../work-orders/api/work-orders';
import { statusLabels } from '../../work-orders/lib/status';
import {
  getCustomerHistory,
  type HistoryCategory,
  type HistoryOperation,
} from '../api/customers';

type Category = {
  key: 'workOrders' | 'estimates' | 'payments';
  label: string;
  Row: (props: Readonly<{ operation: HistoryOperation }>) => ReactNode;
};

const categories: readonly Category[] = [
  { key: 'workOrders', label: 'Órdenes', Row: OrderRow },
  { key: 'estimates', label: 'Presupuestos', Row: EstimateRow },
  { key: 'payments', label: 'Pagos', Row: PaymentRow },
];

const paymentTypes: Readonly<Record<string, string>> = {
  ADVANCE: 'Anticipo',
  PAYMENT: 'Cobro',
  REFUND: 'Devolución',
  CORRECTION: 'Corrección',
};

const dateFormat = new Intl.DateTimeFormat('es-AR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'America/Argentina/Buenos_Aires',
});
const amountFormat = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
});

function OperationDate({
  operation: { date, createdAt },
}: Readonly<{ operation: HistoryOperation }>) {
  const when = date ?? createdAt;
  const parsed =
    when &&
    new Date(/^\d{4}-\d{2}-\d{2}$/.test(when) ? `${when}T12:00:00Z` : when);
  return (
    <span className="customer-history-date">
      {parsed && Number.isFinite(parsed.getTime()) && (
        <time dateTime={when}>{dateFormat.format(parsed)}</time>
      )}
    </span>
  );
}

function OperationAmount({
  amount,
}: Readonly<{ amount: HistoryOperation['amount'] }>) {
  const value =
    amount != null && String(amount).trim() ? Number(amount) : Number.NaN;
  return (
    Number.isFinite(value) && <strong>{amountFormat.format(value)}</strong>
  );
}

function OperationSubject({
  operation: { vehicle, title, description },
}: Readonly<{ operation: HistoryOperation }>) {
  return (
    <span className="customer-history-subject">
      {vehicle ? (
        <>
          <strong>{vehicleName(vehicle)}</strong>
          <small>{vehiclePlate(vehicle.plate)}</small>
        </>
      ) : (
        title && <strong>{title}</strong>
      )}
      {description && <small>{description}</small>}
    </span>
  );
}

/** Número de la operación; el enlace cubre toda la fila. */
function OperationLink({
  to,
  children,
}: Readonly<{ to?: string; children: ReactNode }>) {
  return to ? <Link to={to}>{children}</Link> : children;
}

function OrderRow({ operation }: Readonly<{ operation: HistoryOperation }>) {
  const { id, number, status } = operation;
  return (
    <>
      <span className="customer-history-number">
        <OperationLink to={id && orderPath(id)}>
          {number ?? 'Orden de trabajo'}
        </OperationLink>
      </span>
      <OperationDate operation={operation} />
      <OperationSubject operation={operation} />
      <span className="customer-history-end">
        {status && (
          <span className="work-order-status" data-status={status}>
            {(statusLabels as Record<string, string>)[status] ?? status}
          </span>
        )}
      </span>
    </>
  );
}

function EstimateRow({ operation }: Readonly<{ operation: HistoryOperation }>) {
  const { id, number, status, amount } = operation;
  return (
    <>
      <span className="customer-history-number">
        <OperationLink to={id && `/presupuestos/${encodeURIComponent(id)}`}>
          {number ?? 'Presupuesto'}
        </OperationLink>
      </span>
      <OperationDate operation={operation} />
      <OperationSubject operation={operation} />
      <span className="customer-history-end">
        <OperationAmount amount={amount} />
        {status && (
          <span className="estimate-badge" data-status={status}>
            {(estimateStatuses as Record<string, string>)[status] ?? status}
          </span>
        )}
      </span>
    </>
  );
}

/** Los pagos no tienen ficha propia: abren la orden a la que pertenecen. */
function PaymentRow({ operation }: Readonly<{ operation: HistoryOperation }>) {
  const { workOrderId, number, status, amount, description } = operation;
  return (
    <>
      <span className="customer-history-number">
        {(status && paymentTypes[status]) ?? status ?? 'Pago'}
      </span>
      <OperationDate operation={operation} />
      <span className="customer-history-subject">
        <strong>
          <OperationLink to={workOrderId && orderPath(workOrderId)}>
            {number ?? 'Orden de trabajo'}
          </OperationLink>
        </strong>
        {description && <small>{description}</small>}
      </span>
      <span className="customer-history-end">
        <OperationAmount amount={amount} />
      </span>
    </>
  );
}

function CategoryPanel({
  category,
  Row,
}: Readonly<{ category?: HistoryCategory; Row: Category['Row'] }>) {
  if (category?.status === 'unavailable')
    return <p className="record-caption">Módulo aún no disponible.</p>;
  if (category?.status === 'restricted')
    return (
      <p className="record-caption">Tu rol no tiene acceso a esta categoría.</p>
    );
  if (category?.status !== 'available' || !Array.isArray(category.items))
    return <p className="record-caption">No se pudo cargar esta categoría.</p>;
  if (!category.items.length)
    return <p className="record-caption">Sin movimientos.</p>;
  return (
    <ul>
      {category.items.map((operation, index) => (
        <li key={operation.id ?? index}>
          <Row operation={operation} />
        </li>
      ))}
    </ul>
  );
}

/** HIS-02 · Órdenes, presupuestos y pagos del cliente, en pestañas. */
export function CustomerHistory({ id }: Readonly<{ id: string }>) {
  const { result, retry } = useQuery(getCustomerHistory, id);
  const [selected, setSelected] = useState<Category['key']>('workOrders');
  const direction = useSegmentDirection(
    categories.findIndex(({ key }) => key === selected),
  );
  const tabId = useId();
  const history = result.status === 'success' ? result.data : undefined;

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    const current = categories.findIndex(({ key }) => key === selected);
    const last = categories.length - 1;
    const target = {
      ArrowRight: current === last ? 0 : current + 1,
      ArrowLeft: current === 0 ? last : current - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    setSelected(categories[target].key);
    const tabs =
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    tabs[target].focus();
  }

  return (
    <section
      className="record-card customer-history"
      aria-labelledby="customer-history-title"
    >
      <h2 id="customer-history-title">Historial</h2>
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
      {result.status === 'success' && (
        <>
          <div
            className="record-segments record-rubber"
            data-direction={direction}
            role="tablist"
            aria-labelledby="customer-history-title"
            onKeyDown={moveFocus}
          >
            {categories.map(({ key, label }) => {
              const category = history?.[key];
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  id={`${tabId}-${key}`}
                  aria-selected={selected === key}
                  aria-controls={`${tabId}-${key}-panel`}
                  tabIndex={selected === key ? 0 : -1}
                  onClick={() => setSelected(key)}
                >
                  {label}
                  {category?.status === 'available' &&
                    Array.isArray(category.items) && (
                      <>
                        {' '}
                        <span>{category.items.length}</span>
                      </>
                    )}
                </button>
              );
            })}
          </div>
          <div className="customer-history-panels">
            {categories.map(({ key, Row }) => (
              <div
                key={key}
                role="tabpanel"
                id={`${tabId}-${key}-panel`}
                aria-labelledby={`${tabId}-${key}`}
                hidden={selected !== key}
                aria-hidden={selected !== key}
                inert={selected !== key}
              >
                <CategoryPanel category={history?.[key]} Row={Row} />
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
