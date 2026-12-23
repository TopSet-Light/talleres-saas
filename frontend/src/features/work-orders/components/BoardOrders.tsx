import { useEffect, useRef, useState } from 'react';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import DescriptionOutlined from '@mui/icons-material/DescriptionOutlined';
import { Link, useLocation, useNavigate } from 'react-router';
import { useMe } from '../../auth/providers/session';
import { vehicleName, vehiclePlate } from '../../vehicles/lib/format';
import { VehiclePlate } from '../../vehicles/components/VehiclePlate';
import { formatArgentinaDateTime as formatDateTime } from '../../../shared/lib/format';
import { Modal } from '../../../shared/ui/Modal';
import {
  changeWorkOrderStatus,
  orderPath,
  type BoardData,
  type WorkOrderCard,
  type WorkOrderDetail,
  type WorkOrderStatus,
} from '../api/work-orders';
import { WorkOrderStatusBadge } from './WorkOrderHeader';
import { WorkOrderStatusActions } from './WorkOrderStatusForm';
import { WorkOrderMutationError } from './WorkOrderMutationError';
import { OrderEditor } from './OrderEditor';
import { WorkOrderMechanic } from './WorkOrderMechanic';
import { WorkOrderPdf } from './WorkOrderPdf';
import { useBoardDrag } from '../hooks/useBoardDrag';
import { useWorkOrderMutation } from '../hooks/useWorkOrderMutation';
import {
  columnLabels,
  isClosed,
  statusConfirmation,
  statusLabels,
} from '../lib/status';
export const sorts = {
  recent: 'Último cambio',
  number: 'OT',
  plate: 'Patente',
  customer: 'Cliente',
  mechanic: 'Mecánico',
  status: 'Estado',
  received: 'Ingreso',
  delivery: 'Entrega',
};
// El botón Atrás del navegador recupera la entrada original, sin el state del enlace de la ficha.
let lastRow: { key: string; id: string } | undefined;

export function BoardOrders({
  initial,
  counts,
  setFeedback,
  sort,
  direction,
  orderBy,
  visible,
  mode,
  history,

  retry,
  busy,
  onPending,
}: Readonly<{
  initial: WorkOrderCard[];
  counts: BoardData['counts'];
  setFeedback: (message: string) => void;
  sort: string;
  direction: string;
  orderBy: (key: string) => void;
  visible: WorkOrderStatus[];
  mode: 'board' | 'list';
  history: boolean;

  retry: () => void;
  busy: boolean;
  onPending: (pending: boolean) => void;
}>) {
  const [orders, setOrders] = useState(initial);
  const me = useMe();
  const location = useLocation();
  const navigate = useNavigate();
  const linkState = { board: location.search };
  const table = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const id =
      location.state?.returnOrder ??
      (lastRow?.key === location.key ? lastRow.id : undefined);
    if (id)
      table.current?.querySelectorAll('tbody tr').forEach((row) => {
        if (row.getAttribute('data-order-id') === id)
          row.scrollIntoView?.({ block: 'center' });
      });
  }, [location.state, location.key]);
  const [quick, setQuick] = useState<{
    order: WorkOrderCard;
    action: 'edit' | 'menu' | 'mechanic' | 'pdf';
  }>();
  const [selection, setSelection] = useState<{
    id: string;
    target?: WorkOrderStatus;
  }>();
  const moveError = useRef<HTMLDivElement>(null);
  const { run, pending, error, clearError } = useWorkOrderMutation(onPending);
  const { drag, preview, start, move, end, cancel, ignoreClick } =
    useBoardDrag(drop);
  useEffect(() => {
    if (error) moveError.current?.focus();
  }, [error]);
  const selected = orders.find((order) => order.id === selection?.id);

  function update(updated: WorkOrderDetail) {
    setOrders((current) =>
      current
        .map((order) =>
          order.id === updated.id ? { ...order, ...updated } : order,
        )
        .sort(
          (a, b) =>
            Date.parse(b.statusChangedAt) - Date.parse(a.statusChangedAt),
        ),
    );
    // Al paginar, los totales y el orden de todas las páginas dependen del servidor.
    if (counts) retry();
    setFeedback(`${updated.number} pasó a ${statusLabels[updated.status]}.`);
    setSelection(undefined);
  }

  function openStatus(order: WorkOrderCard, target?: WorkOrderStatus) {
    clearError();
    setFeedback('');
    setSelection({ id: order.id, target });
  }

  function drop(order: WorkOrderCard, status: WorkOrderStatus) {
    if (busy) return;
    if (statusConfirmation(status)) {
      openStatus(order, status);
    } else {
      setFeedback('');
      setSelection(undefined);
      void run(async () =>
        update(await changeWorkOrderStatus(order, status, null)),
      );
    }
  }

  function actions(order: WorkOrderCard) {
    if (history)
      return (
        <div className="ot-actions ot-history-actions">
          <button
            type="button"
            className="secondary ot-history-action"
            aria-label={`Ver orden ${order.number}`}
            title="Ver orden"
            disabled={busy}
            onClick={() =>
              void navigate(orderPath(order.id), {
                state: { ...linkState, returnOrder: order.id },
              })
            }
          >
            <VisibilityOutlined aria-hidden="true" fontSize="small" />
          </button>
          {(me?.permissions.includes('estimates.manage') ||
            me?.permissions.includes('pricing.manage')) && (
            <button
              type="button"
              className="secondary ot-history-action"
              aria-label={`Ver y descargar PDF ${order.number}`}
              title="Ver y descargar PDF"
              aria-haspopup="dialog"
              disabled={busy}
              onClick={() => setQuick({ order, action: 'pdf' })}
            >
              <DescriptionOutlined aria-hidden="true" fontSize="small" />
            </button>
          )}
        </div>
      );

    return (
      <div className="ot-actions">
        {manageStatus(order)}
        <button
          type="button"
          className="secondary ot-quick"
          disabled={busy}
          aria-haspopup="dialog"
          aria-label={'Más acciones de ' + order.number}
          onClick={() => setQuick({ order, action: 'menu' })}
        >
          •••
        </button>
      </div>
    );
  }
  function manageStatus(order: WorkOrderCard) {
    return (
      order.allowedTransitions.some((status) => status !== 'CANCELLED') && (
        <button
          type="button"
          className="secondary"
          disabled={busy}
          aria-haspopup="dialog"
          aria-label={`Gestionar estado de ${order.number}`}
          onClick={() => openStatus(order)}
        >
          Cambiar estado
        </button>
      )
    );
  }

  function columns(group: WorkOrderStatus[]) {
    return group.map((status) => (
      <section
        className="work-order-column"
        key={status}
        aria-labelledby={`column-${status}`}
        data-board-status={status}
        data-drop-allowed={
          drag?.order.allowedTransitions.includes(status) || undefined
        }
        data-drop-over={drag?.over === status || undefined}
      >
        <h2 id={`column-${status}`} title={statusLabels[status]}>
          <WorkOrderStatusBadge status={status} />
          <span className="ot-column-name" aria-hidden="true">
            {columnLabels[status]}
          </span>
          <span aria-hidden="true">
            {counts?.[status] ??
              orders.filter((o) => o.status === status).length}
          </span>
        </h2>
        {orders
          .filter((order) => order.status === status)
          .map((order) => (
            <article
              className="work-order-card"
              key={order.id}
              data-dragging={drag?.order.id === order.id || undefined}
            >
              {order.allowedTransitions.some(
                (target) => isClosed(target) || visible.includes(target),
              ) && (
                <button
                  type="button"
                  className="secondary work-order-drag-handle"
                  aria-label={`Mover ${order.number}`}
                  title="Arrastrá a otra columna"
                  aria-haspopup="dialog"
                  disabled={busy}
                  onPointerDown={(event) => start(event, order)}
                  onPointerMove={move}
                  onPointerUp={end}
                  onPointerCancel={cancel}
                  onLostPointerCapture={cancel}
                  onClick={(event) => {
                    if (!ignoreClick(event.detail)) openStatus(order);
                  }}
                >
                  <span aria-hidden="true">⠿</span>
                </button>
              )}
              <Link
                to={orderPath(order.id)}
                state={{ ...linkState, returnOrder: order.id }}
              >
                <strong>{order.number}</strong>
                <h3>{vehiclePlate(order.vehicle.plate)}</h3>
                <b>{vehicleName(order.vehicle)}</b>
                <OrderPerson
                  role="Cliente"
                  name={order.customer.name || order.customer.phone}
                />
                <OrderPerson role="Mecánico" name={order.mechanic?.name} />
                <p className="work-order-card-issue">{order.reportedIssue}</p>
                <span className="ot-card-meta">
                  <Timing order={order} />
                  <Summary order={order} />
                </span>
              </Link>
              {actions(order)}
            </article>
          ))}
        {!orders.some((order) => order.status === status) && (
          <p className="work-order-column-empty">
            {counts?.[status] ? 'Sin órdenes en esta página' : 'Sin órdenes'}
          </p>
        )}
      </section>
    ));
  }

  const active = visible.filter((status) => !isClosed(status));

  const listed = orders.filter(({ status }) => visible.includes(status));
  return (
    <>
      {quick?.action === 'edit' && (
        <OrderEditor
          id={quick.order.id}
          number={quick.order.number}
          onClose={() => setQuick(undefined)}
          onSaved={() => {
            setQuick(undefined);
            setFeedback('Orden actualizada.');
            retry();
          }}
        />
      )}
      {quick && quick.action !== 'edit' && (
        <Modal
          title={
            quick.action === 'pdf'
              ? 'Documentos PDF · ' + quick.order.number
              : 'Acciones de ' + quick.order.number
          }
          dockedForm
          busy={busy}
          onDismiss={() => setQuick(undefined)}
        >
          {quick.action === 'menu' ? (
            <div className="work-order-main">
              {quick.order.allowedTransitions.some(
                (status) => status !== 'CANCELLED',
              ) && (
                <button
                  onClick={() => {
                    setQuick(undefined);
                    openStatus(quick.order);
                  }}
                >
                  Cambiar estado
                </button>
              )}
              {!isClosed(quick.order.status) &&
                me?.permissions.includes('workOrders.assign') && (
                  <button
                    className="secondary"
                    onClick={() => setQuick({ ...quick, action: 'mechanic' })}
                  >
                    Asignar mecánico
                  </button>
                )}
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  void navigate(orderPath(quick.order.id), {
                    state: { ...linkState, returnOrder: quick.order.id },
                  })
                }
              >
                Ver orden
              </button>
              {!isClosed(quick.order.status) &&
                me?.permissions.includes('workOrders.open') && (
                  <button
                    className="secondary"
                    onClick={() => setQuick({ ...quick, action: 'edit' })}
                  >
                    Editar orden
                  </button>
                )}
              {quick.order.allowedTransitions.includes('DELIVERED') && (
                <button
                  className="secondary"
                  onClick={() => {
                    setQuick(undefined);
                    openStatus(quick.order, 'DELIVERED');
                  }}
                >
                  Finalizar orden
                </button>
              )}
              {quick.order.allowedTransitions.includes('CANCELLED') && (
                <button
                  className="danger"
                  onClick={() => {
                    setQuick(undefined);
                    openStatus(quick.order, 'CANCELLED');
                  }}
                >
                  Cancelar orden
                </button>
              )}
            </div>
          ) : quick.action === 'mechanic' ? (
            <WorkOrderMechanic
              order={quick.order}
              onSaved={() => {
                setFeedback('Asignación guardada.');
                setQuick(undefined);
                retry();
              }}
              onPending={onPending}
              onCancel={() => setQuick(undefined)}
            />
          ) : (
            <WorkOrderPdf id={quick.order.id} />
          )}
        </Modal>
      )}
      {pending && <output>Actualizando el estado de la orden…</output>}
      {error && (
        <div ref={moveError} tabIndex={-1} className="work-order-actions">
          <WorkOrderMutationError error={error} />
          {error.code === 'STATUS_CHANGED' && (
            <button type="button" className="secondary" onClick={retry}>
              Recargar tablero
            </button>
          )}
        </div>
      )}
      {drag && (
        <div
          ref={preview}
          className="work-order-drag-preview"
          aria-hidden="true"
        >
          <strong>{drag.order.number}</strong>
          <span>
            {drag.over
              ? statusLabels[drag.over]
              : vehicleName(drag.order.vehicle)}
          </span>
        </div>
      )}
      {selected && (
        <Modal
          key={`${selected.id}:${selection?.target ?? ''}`}
          title={`Estado de ${selected.number}`}
          dockedForm
          busy={busy}
          onDismiss={() => setSelection(undefined)}
        >
          <WorkOrderStatusActions
            order={selected}
            initialTarget={selection?.target}
            onDismiss={() => setSelection(undefined)}
            onChanged={update}
            onReload={retry}
            onPending={onPending}
          />
        </Modal>
      )}
      {mode === 'board' ? (
        <div className="work-order-main">
          {drag && (
            <div className="ot-drop-final">
              {drag.order.allowedTransitions.filter(isClosed).map((status) => (
                <div
                  key={status}
                  data-board-status={status}
                  data-over={drag.over === status}
                >
                  {statusLabels[status]}
                </div>
              ))}
            </div>
          )}
          {active.length > 0 && (
            <div
              className="work-order-columns work-order-columns-board"
              aria-label="Órdenes activas"
              role="group"
            >
              {columns(active)}
            </div>
          )}
        </div>
      ) : (
        <div className="work-order-table" data-history={history} ref={table}>
          <table role="table" aria-label="Lista de órdenes de trabajo">
            <thead>
              <tr>
                {history ? (
                  <>
                    {[
                      'OT',
                      'Cliente',
                      'Vehículo y patente',
                      'Mecánico',
                      'Ingreso',
                      'Cierre',
                      'Estado',
                    ].map((label) => (
                      <th key={label} scope="col">
                        {label}
                      </th>
                    ))}
                  </>
                ) : (
                  Object.entries(sorts)
                    .slice(1)
                    .map(([key, label]) => (
                      <th
                        scope="col"
                        key={key}
                        aria-sort={
                          key !== sort
                            ? 'none'
                            : direction === 'asc'
                              ? 'ascending'
                              : 'descending'
                        }
                      >
                        <button
                          className="link-button"
                          disabled={busy}
                          onClick={() => orderBy(key)}
                        >
                          {label}
                          {key === sort
                            ? direction === 'asc'
                              ? ' ↑'
                              : ' ↓'
                            : ''}
                        </button>
                      </th>
                    ))
                )}
                <th scope="col">Acciones</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {listed.map((order) => {
                const customer = (
                  <td role="cell">
                    <OrderPerson
                      role="Cliente"
                      name={order.customer.name || order.customer.phone}
                    />
                  </td>
                );
                const status = (
                  <td role="cell">
                    <WorkOrderStatusBadge status={order.status} />
                  </td>
                );
                return (
                  <tr
                    key={order.id}
                    data-order-id={order.id}
                    onClickCapture={(event) => {
                      if ((event.target as Element).closest('button')) return;
                      lastRow = { key: location.key, id: order.id };
                    }}
                    role="row"
                    onClick={(event) => {
                      if (
                        !busy &&
                        !(event.target as Element).closest('a,button') &&
                        !window.getSelection()?.toString()
                      )
                        void navigate(orderPath(order.id), {
                          state: { ...linkState, returnOrder: order.id },
                        });
                    }}
                  >
                    <th scope="row" role="rowheader">
                      <Link
                        to={orderPath(order.id)}
                        state={{ ...linkState, returnOrder: order.id }}
                      >
                        {order.number}
                      </Link>
                      {!history && <Summary order={order} />}
                    </th>
                    {history && customer}
                    <td role="cell">
                      <div className="ot-list-vehicle">
                        <VehiclePlate plate={order.vehicle.plate} />
                        <span>{vehicleName(order.vehicle)}</span>
                      </div>
                    </td>
                    {!history && customer}
                    <td role="cell">
                      <OrderPerson
                        role="Mecánico"
                        name={order.mechanic?.name}
                      />
                    </td>
                    {!history && status}
                    <td role="cell">
                      <span className="work-order-mobile" aria-hidden="true">
                        Ingreso:{' '}
                      </span>
                      {formatDateTime(order.receivedAt)}
                    </td>
                    <td role="cell">
                      {history ? (
                        <>
                          <span className="work-order-mobile">Cierre: </span>
                          {order.closedAt
                            ? formatDateTime(order.closedAt)
                            : '—'}
                        </>
                      ) : (
                        <Timing order={order} deliveryOnly />
                      )}
                    </td>
                    {history && status}
                    <td role="cell">{actions(order)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function OrderPerson({
  role,
  name,
}: {
  role: 'Cliente' | 'Mecánico';
  name?: string;
}) {
  return (
    <span className="ot-person">
      <span className="ot-person-label">
        <svg
          aria-hidden="true"
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {role === 'Cliente' ? (
            <>
              <circle cx="12" cy="7" r="4" />
              <path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2" />
            </>
          ) : (
            <path d="M14 3a6 6 0 0 0-4 8L3 18a2.12 2.12 0 0 0 3 3l7-7a6 6 0 0 0 8-7l-4 4-4-4 4-4a6 6 0 0 0-3 0Z" />
          )}
        </svg>
        {role}
        <span aria-hidden="true">:</span>
      </span>
      <span className={name ? undefined : 'ot-unassigned'}>
        {name ?? 'Sin asignar'}
      </span>
    </span>
  );
}

function Timing({
  order,
  deliveryOnly = false,
}: {
  order: WorkOrderCard;
  deliveryOnly?: boolean;
}) {
  const due = order.estimatedDeliveryAt;
  const elapsed = Math.max(
    0,
    Math.floor((Date.now() - Date.parse(order.receivedAt)) / 3600000),
  );
  const late = due && !isClosed(order.status) && Date.parse(due) < Date.now();
  return (
    <span className="ot-time">
      {!deliveryOnly && (
        <span title={formatDateTime(order.receivedAt)}>
          Ingreso{' '}
          {isClosed(order.status)
            ? formatDateTime(order.receivedAt)
            : elapsed < 1
              ? 'reciente'
              : elapsed < 24
                ? 'hace ' + elapsed + ' h'
                : 'hace ' + Math.floor(elapsed / 24) + ' d'}
        </span>
      )}
      <span className={late ? 'ot-late' : ''}>
        {late ? 'Atrasada · ' : due ? 'Entrega · ' : ''}
        {due ? formatDateTime(due) : 'Sin entrega estimada'}
      </span>
    </span>
  );
}
function Summary({ order }: { order: WorkOrderCard }) {
  const info = order.inspectionSummary;
  if (info?.total === 0) return null;
  return (
    <small className={info?.critical ? 'ot-late' : ''}>
      Control {info?.reviewed ?? 0}/{info?.total ?? 8}
      {info?.observed ? ' · ' + info.observed + ' obs.' : ''}
      {info?.critical ? ' · ' + info.critical + ' crít.' : ''}
    </small>
  );
}
