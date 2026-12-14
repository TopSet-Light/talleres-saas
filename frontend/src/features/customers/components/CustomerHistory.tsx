import { Link } from 'react-router';
import { Alert } from '../../../shared/ui/Alert';
import { estimateStatuses } from '../../estimates/lib/format';
import { statusLabels } from '../../work-orders/lib/status';
import { orderPath } from '../../work-orders/api/work-orders';
import { vehicleName, vehiclePlate } from '../../vehicles/lib/format';
import { getCustomerHistory, type HistoryOperation } from '../api/customers';
import { useQuery } from '../../../shared/api/useQuery';

type Category = {
  key: 'workOrders' | 'estimates' | 'payments';
  label: string;
  itemLabel: string;
  /** Ruta de la ficha de cada operación, cuando el módulo la tiene. */
  path?: (operation: HistoryOperation) => string | undefined;
  statuses?: Readonly<Record<string, string>>;
};

const categories: readonly Category[] = [
  {
    key: 'workOrders',
    label: 'Órdenes de trabajo',
    itemLabel: 'Orden de trabajo',
    path: ({ id }) => (id ? orderPath(id) : undefined),
    statuses: statusLabels,
  },
  {
    key: 'estimates',
    label: 'Presupuestos',
    itemLabel: 'Presupuesto',
    path: ({ id }) =>
      id ? `/presupuestos/${encodeURIComponent(id)}` : undefined,
    statuses: estimateStatuses,
  },
  {
    key: 'payments',
    label: 'Pagos',
    itemLabel: 'Pago',
    path: ({ workOrderId }) =>
      workOrderId ? orderPath(workOrderId) : undefined,
    statuses: {
      ADVANCE: 'Anticipo',
      PAYMENT: 'Cobro',
      REFUND: 'Devolución',
      CORRECTION: 'Corrección',
    },
  },
];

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

function HistoryRow({
  operation,
  category: { itemLabel, path, statuses },
}: Readonly<{
  operation: HistoryOperation;
  category: Category;
}>) {
  const { number, description, status, amount, date, createdAt, id, vehicle } =
    operation;
  const title =
    operation.title ??
    (vehicle && `${vehicleName(vehicle)} · ${vehiclePlate(vehicle.plate)}`);
  const when = date ?? createdAt;
  const parsedDate =
    when &&
    new Date(/^\d{4}-\d{2}-\d{2}$/.test(when) ? `${when}T12:00:00Z` : when);
  const validDate = parsedDate && Number.isFinite(parsedDate.getTime());
  const amountValue =
    amount != null && String(amount).trim() ? Number(amount) : Number.NaN;
  const name =
    [number, title].filter(Boolean).join(' · ') ||
    [itemLabel, id].filter(Boolean).join(' · ');
  const statusLabel = (status && statuses?.[status]) ?? status;
  const href = path?.(operation);
  return (
    <li>
      <strong>{href ? <Link to={href}>{name}</Link> : name}</strong>
      {description && <p>{description}</p>}
      {(validDate || status || Number.isFinite(amountValue)) && (
        <p>
          {[
            validDate && dateFormat.format(parsedDate),
            statusLabel,
            Number.isFinite(amountValue) && amountFormat.format(amountValue),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
    </li>
  );
}

export function CustomerHistory({ id }: Readonly<{ id: string }>) {
  const { result, retry } = useQuery(getCustomerHistory, id);
  return (
    <section
      className="customer-panel customer-history"
      aria-labelledby="customer-history-title"
    >
      <h2 id="customer-history-title">Historial</h2>
      {result.status === 'loading' && <output>Cargando historial…</output>}
      {result.status === 'error' && (
        <div className="customer-review-actions">
          <Alert tone="error">
            No pudimos cargar el historial. {result.message}
          </Alert>
          <button className="secondary" type="button" onClick={retry}>
            Reintentar historial
          </button>
        </div>
      )}
      {result.status !== 'loading' &&
        categories.map((categoryInfo) => {
          const { key, label } = categoryInfo;
          const category =
            result.status === 'success' ? result.data?.[key] : undefined;
          let content;
          if (category?.status === 'unavailable') {
            content = <p>Módulo aún no disponible.</p>;
          } else if (category?.status === 'restricted') {
            content = <p>Tu rol no tiene acceso a esta categoría.</p>;
          } else if (
            category?.status !== 'available' ||
            !Array.isArray(category.items)
          ) {
            content = <p>No se pudo cargar esta categoría.</p>;
          } else if (category.items.length === 0) {
            content = <p>Sin movimientos.</p>;
          } else {
            content = (
              <ul>
                {category.items.map((operation, index) => (
                  <HistoryRow
                    key={operation.id ?? index}
                    operation={operation}
                    category={categoryInfo}
                  />
                ))}
              </ul>
            );
          }

          return (
            <div className="customer-history-category" key={key}>
              <h3>{label}</h3>
              {content}
            </div>
          );
        })}
    </section>
  );
}
