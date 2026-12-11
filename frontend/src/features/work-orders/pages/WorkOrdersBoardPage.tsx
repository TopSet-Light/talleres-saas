import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useMe } from '../../auth/providers/session';
import { vehicleName, vehiclePlate } from '../../vehicles/lib/format';
import { VehicleQueryError } from '../../vehicles/components/VehicleQueryError';
import { useQuery } from '../../../shared/api/useQuery';
import { formatDateTime } from '../../../shared/lib/format';
import { Alert } from '../../../shared/ui/Alert';
import {
  changeWorkOrderStatus,
  listWorkOrders,
  orderPath,
  type CreatedWorkOrder,
  type WorkOrderCard,
  type WorkOrderDetail,
  type WorkOrderStatus,
} from '../api/work-orders';
import {
  WorkOrderHeader,
  WorkOrderStatusBadge,
} from '../components/WorkOrderHeader';
import { WorkOrderStatusActions } from '../components/WorkOrderStatusForm';
import {
  filterParams,
  noFilters,
  WorkOrderFilters,
  type WorkOrderFilterValues,
} from '../components/WorkOrderFilters';
import { Modal } from '../../../shared/ui/Modal';
import { IntakeForm } from './IntakePage';
import { WorkOrderMutationError } from '../components/WorkOrderMutationError';
import { useBoardDrag } from '../hooks/useBoardDrag';
import { useWorkOrderMutation } from '../hooks/useWorkOrderMutation';
import {
  isClosed,
  statuses,
  statusConfirmation,
  statusLabels,
} from '../lib/status';
import '../styles/work-orders.css';

const filters = [
  { label: 'Todas', statuses },
  {
    label: 'En taller',
    statuses: statuses.filter(
      (status) => !isClosed(status) && status !== 'READY_FOR_DELIVERY',
    ),
  },
  { label: 'Listas', statuses: ['READY_FOR_DELIVERY'] },
  { label: 'Entregadas', statuses: ['DELIVERED'] },
] satisfies { label: string; statuses: WorkOrderStatus[] }[];

export function WorkOrdersBoardPage() {
  const me = useMe();
  const [filter, setFilter] = useState('Todas');
  const [mode, setMode] = useState<'board' | 'list'>('board');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<CreatedWorkOrder>();
  const [extra, setExtra] = useState<WorkOrderFilterValues>(noFilters);
  const filtered = filter !== 'Todas' || Object.values(extra).some(Boolean);
  const visible =
    filters.find((item) => item.label === filter)?.statuses ??
    statuses.filter((status) => status === filter);
  const query = new URLSearchParams({
    status: visible.join(','),
    ...filterParams(extra),
    limit: '500',
  }).toString();
  const { result, retry } = useQuery(listWorkOrders, query);

  return (
    <main className="work-order-page work-order-board-page">
      <WorkOrderHeader
        title={me?.role === 'MECHANIC' ? 'Mis órdenes' : 'Órdenes de trabajo'}
        section="Tablero"
      >
        <p>Seguí cada vehículo desde el ingreso hasta la entrega.</p>
        {me?.permissions.includes('workOrders.open') && (
          <button
            type="button"
            className="primary work-order-heading-action"
            aria-haspopup="dialog"
            disabled={busy}
            onClick={() => setCreating(true)}
          >
            + Nuevo ingreso
          </button>
        )}
      </WorkOrderHeader>
      <div className="work-order-content work-order-main">
        {created && (
          <Alert tone="success">
            {created.number} quedó en Ingresado.{' '}
            <Link to={orderPath(created.id)} state={{ createdOrder: created }}>
              Ver orden
            </Link>
          </Alert>
        )}
        <div className="work-order-board-tools">
          <div
            className="work-order-switch"
            role="group"
            aria-label="Vista de órdenes"
          >
            <button
              type="button"
              aria-pressed={mode === 'board'}
              onClick={() => setMode('board')}
            >
              Tablero
            </button>
            <button
              type="button"
              aria-pressed={mode === 'list'}
              onClick={() => setMode('list')}
            >
              Lista
            </button>
          </div>
          <label className="field work-order-board-search">
            <span className="visually-hidden">Buscar órdenes</span>
            <input
              type="search"
              autoComplete="off"
              placeholder="Buscar patente, cliente u OT"
              value={search}
              onChange={(event) => setSearch(event.currentTarget.value)}
            />
          </label>
          <label className="field work-order-board-status work-order-desktop">
            <span className="visually-hidden">Filtrar por estado</span>
            <select
              value={filter}
              disabled={busy}
              onChange={(event) => setFilter(event.currentTarget.value)}
            >
              {filters.map(({ label }) => (
                <option key={label}>{label}</option>
              ))}
              {statuses.map((status) => (
                <option key={status} value={status}>
                  {statusLabels[status]}
                </option>
              ))}
            </select>
          </label>
          <div
            className="work-order-switch work-order-mobile"
            aria-label="Filtrar órdenes"
          >
            {filters.map(({ label }) => (
              <button
                key={label}
                type="button"
                aria-pressed={filter === label}
                disabled={busy}
                onClick={() => setFilter(label)}
              >
                {label}
              </button>
            ))}
          </div>
          <WorkOrderFilters
            values={extra}
            onChange={setExtra}
            canFilterMechanic={
              me?.permissions.includes('workOrders.assign') ?? false
            }
            disabled={busy}
          />
          {filtered && (
            <button
              type="button"
              className="secondary work-order-clear-filters"
              disabled={busy}
              onClick={() => {
                setFilter('Todas');
                setExtra(noFilters);
              }}
            >
              Quitar filtros
            </button>
          )}
        </div>
        {result.status === 'loading' && <output>Cargando órdenes…</output>}
        {result.status === 'error' && (
          <VehicleQueryError
            title="No pudimos cargar el tablero."
            message={result.message}
            retry={retry}
          />
        )}
        {result.status === 'success' && (
          <BoardOrders
            initial={result.data.items}
            truncated={result.data.truncated}
            visible={visible}
            mode={mode}
            search={search}
            retry={retry}
            busy={busy}
            onPending={setBusy}
          />
        )}
      </div>
      {creating && (
        <Modal
          title="Nuevo ingreso"
          busy={busy}
          size="wide"
          onDismiss={() => setCreating(false)}
        >
          <IntakeForm
            modal={{
              onPending: setBusy,
              onCreated: (order) => {
                setCreated(order);
                setCreating(false);
                retry();
              },
            }}
          />
        </Modal>
      )}
    </main>
  );
}

function normalize(text: string) {
  return text
    .toLocaleLowerCase('es-AR')
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

function BoardOrders({
  initial,
  truncated,
  visible,
  mode,
  search,
  retry,
  busy,
  onPending,
}: Readonly<{
  initial: WorkOrderCard[];
  truncated: boolean;
  visible: WorkOrderStatus[];
  mode: 'board' | 'list';
  search: string;
  retry: () => void;
  busy: boolean;
  onPending: (pending: boolean) => void;
}>) {
  const [orders, setOrders] = useState(initial);
  const [feedback, setFeedback] = useState('');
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
  const needle = normalize(search.trim());
  const matches = orders.filter(({ number, vehicle, customer, mechanic }) => {
    const label = [
      number,
      vehicle.plate,
      vehiclePlate(vehicle.plate),
      vehicleName(vehicle),
      customer.name,
      mechanic?.name,
    ].join(' ');
    return normalize(label).includes(needle);
  });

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

  function manageStatus(order: WorkOrderCard) {
    return (
      order.allowedTransitions.length > 0 && (
        <button
          type="button"
          className="secondary"
          disabled={busy}
          aria-haspopup="dialog"
          aria-label={`Gestionar estado de ${order.number}`}
          onClick={() => openStatus(order)}
        >
          Gestionar estado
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
        <h2 id={`column-${status}`}>
          <WorkOrderStatusBadge status={status} />
        </h2>
        {matches
          .filter((order) => order.status === status)
          .map((order) => (
            <article
              className="work-order-card"
              key={order.id}
              data-dragging={drag?.order.id === order.id || undefined}
            >
              {order.allowedTransitions.some((target) =>
                visible.includes(target),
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
              <Link to={orderPath(order.id)}>
                <strong>{order.number}</strong>
                <h3>{vehicleName(order.vehicle)}</h3>
                <p>
                  {[
                    vehiclePlate(order.vehicle.plate),
                    order.customer.name,
                    order.mechanic?.name,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <p className="work-order-card-issue">{order.reportedIssue}</p>
              </Link>
              {manageStatus(order)}
            </article>
          ))}
        {!matches.some((order) => order.status === status) && (
          <p className="work-order-column-empty">Sin órdenes</p>
        )}
      </section>
    ));
  }

  const active = visible.filter((status) => !isClosed(status));
  const closed = visible.filter(isClosed);
  const listed = matches.filter(({ status }) => visible.includes(status));
  return (
    <>
      {truncated && (
        <Alert tone="info">
          Se muestran las 500 órdenes con cambios más recientes. Filtrá por
          estado para acotar la consulta.
        </Alert>
      )}
      {feedback && <Alert tone="success">{feedback}</Alert>}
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
          busy={busy}
          onDismiss={() => setSelection(undefined)}
        >
          <WorkOrderStatusActions
            order={selected}
            initialTarget={selection?.target}
            onChanged={update}
            onReload={retry}
            onPending={onPending}
          />
        </Modal>
      )}
      {mode === 'board' ? (
        <div className="work-order-main">
          {active.length > 0 && (
            <div className="work-order-columns work-order-columns-board">
              {columns(active)}
            </div>
          )}
          {closed.length > 0 && (
            <div className="work-order-columns work-order-columns-board work-order-columns-closed">
              {columns(closed)}
            </div>
          )}
        </div>
      ) : (
        <div className="work-order-table">
          <table role="table" aria-label="Lista de órdenes de trabajo">
            <thead>
              <tr>
                <th scope="col">OT</th>
                <th scope="col">Vehículo</th>
                <th scope="col">Mecánico</th>
                <th scope="col">Estado</th>
                <th scope="col">Ingreso</th>
                <th scope="col">Acciones</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {listed.map((order) => (
                <tr key={order.id} role="row">
                  <th scope="row" role="rowheader">
                    <Link to={orderPath(order.id)}>{order.number}</Link>
                  </th>
                  <td role="cell">
                    {vehicleName(order.vehicle)} ·{' '}
                    {vehiclePlate(order.vehicle.plate)}
                  </td>
                  <td role="cell">
                    <span className="work-order-mobile" aria-hidden="true">
                      Mecánico:{' '}
                    </span>
                    {order.mechanic?.name ?? 'Sin asignar'}
                  </td>
                  <td role="cell">
                    <WorkOrderStatusBadge status={order.status} />
                  </td>
                  <td role="cell">
                    <span className="work-order-mobile" aria-hidden="true">
                      Ingreso:{' '}
                    </span>
                    {formatDateTime(order.receivedAt)}
                  </td>
                  <td role="cell">{manageStatus(order)}</td>
                </tr>
              ))}
              {listed.length === 0 && (
                <tr role="row">
                  <td role="cell" colSpan={6}>
                    Sin órdenes
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
