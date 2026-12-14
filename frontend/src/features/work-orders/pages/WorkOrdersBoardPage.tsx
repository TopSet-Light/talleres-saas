import { useState } from 'react';
import { Link, Navigate, useSearchParams, useLocation } from 'react-router';
import { useMe } from '../../auth/providers/session';
import { VehicleQueryError } from '../../vehicles/components/VehicleQueryError';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert } from '../../../shared/ui/Alert';
import {
  listWorkOrders,
  orderPath,
  type BoardData,
  type CreatedWorkOrder,
  type WorkOrderStatus,
} from '../api/work-orders';
import { WorkOrderHeader } from '../components/WorkOrderHeader';
import {
  filterParams,
  invalidRange,
  WorkOrderFilters,
  type WorkOrderFilterValues,
} from '../components/WorkOrderFilters';
import { Modal } from '../../../shared/ui/Modal';
import { IntakeForm } from './IntakePage';
import { isClosed, statuses, statusLabels } from '../lib/status';
import '../styles/work-orders.css';

import '../styles/board.css';

import { BoardOrders, sorts } from '../components/BoardOrders';
// Conserva los enlaces anteriores sin repetir los estados en el selector.
const noneDisabled: WorkOrderStatus[] = [];
const aliases = new Map<string, WorkOrderStatus>([
  ['Listas', 'READY_FOR_DELIVERY'],
  ['Entregadas', 'DELIVERED'],
  ['Canceladas', 'CANCELLED'],
]);

export function WorkOrdersBoardPage() {
  const me = useMe();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const read = (name: string) => params.get(name) ?? '';
  const requested = read('status');
  const selected =
    aliases.get(requested) ?? statuses.find((status) => status === requested);
  const group =
    requested === 'Activas' || requested === 'En taller' ? requested : '';
  const mode = read('view') === 'list' ? 'list' : 'board';
  const search = read('q');
  const page = Math.max(1, Number.parseInt(read('page'), 10) || 1);
  const [expanded, setExpanded] = useState(false);
  const [feedback, setFeedback] = useState('');
  function change(fields: Record<string, string>, reset = false) {
    const next = reset ? new URLSearchParams() : new URLSearchParams(params);
    next.delete('page');
    if (mode === 'list') next.set('view', 'list');
    for (const [key, value] of Object.entries(fields))
      if (value) next.set(key, value);
      else next.delete(key);
    setParams(next, { replace: true });
    setFeedback('');
    setCreated(undefined);
  }
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<CreatedWorkOrder>();
  const extra: WorkOrderFilterValues = {
    receivedFrom: read('receivedFrom'),
    receivedTo: read('receivedTo'),
    mechanicId: read('mechanicId'),
  };
  const visible = selected
    ? [selected]
    : group
      ? statuses.filter(
          (status) =>
            !isClosed(status) &&
            (group !== 'En taller' || status !== 'READY_FOR_DELIVERY'),
        )
      : statuses;
  const query = new URLSearchParams({
    status: visible.join(','),
    ...filterParams(extra),
    limit: '30',
    page: String(page),
  });
  for (const key of ['q', 'delivery', 'overdue', 'sort', 'direction'])
    if (read(key).trim()) query.set(key, read(key).trim());
  const invalid = invalidRange(extra);
  const { result, retry } = useQuery(
    listWorkOrders,
    invalid ? null : query.toString(),
    search ? 250 : 0,
  );
  const data = result.status === 'success' ? result.data : undefined;
  // No volver a mostrar etapas desactivadas mientras se actualiza el listado.
  const [lastConfig, setLastConfig] = useState<{
    workshop: string;
    disabled: WorkOrderStatus[];
  }>();
  const workshop = me?.workshop.id ?? '';
  const disabled = data
    ? (data.disabledStatuses ?? noneDisabled)
    : lastConfig?.workshop === workshop
      ? lastConfig.disabled
      : undefined;
  if (
    data &&
    disabled &&
    (lastConfig?.workshop !== workshop || lastConfig.disabled !== disabled)
  ) {
    setLastConfig({ workshop, disabled });
  }
  if (selected && data?.disabledStatuses?.includes(selected)) {
    const next = new URLSearchParams(params);
    next.delete('status');
    next.delete('page');
    return (
      <Navigate
        to={{ pathname: location.pathname, search: next.toString() }}
        replace
      />
    );
  }
  const enabled = (status: WorkOrderStatus) =>
    Boolean(disabled && !disabled.includes(status));
  const tags: Record<string, string> = {
    q: search,
    status: selected ? statusLabels[selected] : group,
    receivedFrom: extra.receivedFrom && 'Desde ' + extra.receivedFrom,
    receivedTo: extra.receivedTo && 'Hasta ' + extra.receivedTo,
    mechanicId:
      extra.mechanicId === 'unassigned'
        ? 'Sin asignar'
        : extra.mechanicId && 'Mecánico',
    delivery: read('delivery') && 'Entrega ' + read('delivery'),
    overdue: read('overdue') && 'Atrasadas',
  };
  const applied = Object.entries(tags).filter(([, value]) => value);
  const filtered = applied.length > 0;
  const indicators = [
    ['active', 'Activas', { status: 'Activas' }],
    [
      'unassigned',
      'Sin asignar',
      { status: 'Activas', mechanicId: 'unassigned' },
    ],
    ['approval', 'En aprobación', { status: 'AWAITING_APPROVAL' }],
    ['ready', 'Listas', { status: 'READY_FOR_DELIVERY' }],
    ['overdue', 'Atrasadas', { status: 'Activas', overdue: 'yes' }],
  ] satisfies [keyof BoardData['indicators'], string, Record<string, string>][];
  const sort = read('sort') || 'recent';
  const direction = read('direction') || (sort === 'recent' ? 'desc' : 'asc');
  function orderBy(key: string) {
    change({
      sort: key,
      direction: key === sort && direction === 'asc' ? 'desc' : 'asc',
    });
  }
  return (
    <main className="work-order-page work-order-board-page">
      <WorkOrderHeader
        title={me?.role === 'MECHANIC' ? 'Mis órdenes' : 'Órdenes de trabajo'}
      >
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
        <div className="ot-view-row">
          <div
            className="work-order-switch"
            role="group"
            aria-label="Vista de órdenes"
          >
            {(['board', 'list'] as const).map((view) => (
              <button
                type="button"
                key={view}
                aria-pressed={mode === view}
                disabled={busy}
                onClick={() =>
                  change({
                    view: view === 'board' ? '' : view,
                    page: read('page'),
                  })
                }
              >
                {view === 'board' ? 'Tablero' : 'Lista'}
              </button>
            ))}
          </div>
          {me?.permissions.includes('settings.manage') && (
            <Link
              className="button-link"
              to="/configuracion/ordenes"
              state={{ board: location.search }}
            >
              Ir a configuración de órdenes <span aria-hidden="true">→</span>
            </Link>
          )}
        </div>
        {created && (
          <Alert tone="success">
            {created.number} quedó en Ingresado.{' '}
            <Link
              to={orderPath(created.id)}
              state={{ createdOrder: created, board: location.search }}
            >
              Ver orden
            </Link>
          </Alert>
        )}
        {feedback && <Alert tone="success">{feedback}</Alert>}
        <div
          className="ot-indicators"
          role="group"
          aria-label="Indicadores de órdenes activas"
        >
          {indicators
            .filter(
              ([key]) =>
                !(
                  (key === 'approval' && !enabled('AWAITING_APPROVAL')) ||
                  (key === 'ready' && !enabled('READY_FOR_DELIVERY'))
                ),
            )
            .map(([key, label, fields]) => (
              <button
                key={key}
                type="button"
                disabled={busy}
                data-id={key}
                onClick={() => change(fields, true)}
              >
                <strong>{data?.indicators?.[key] ?? '–'}</strong>
                {label}
              </button>
            ))}
        </div>
        <div className="work-order-board-tools">
          <label className="field work-order-board-search">
            <span className="visually-hidden">Buscar órdenes</span>
            <input
              type="search"
              autoComplete="off"
              maxLength={100}
              disabled={busy}
              placeholder="Buscar OT"
              title="Patente, vehículo, cliente, teléfono, OT o mecánico"
              value={search}
              onChange={(e) => change({ q: e.target.value })}
            />
          </label>
          <button
            type="button"
            className="secondary"
            aria-expanded={expanded || invalid}
            onClick={() => setExpanded(!expanded)}
          >
            Filtros
          </button>
          <button
            type="button"
            className="secondary ot-refresh"
            aria-label="Actualizar órdenes"
            disabled={busy || invalid}
            onClick={() => {
              setFeedback('');
              retry();
            }}
          >
            ↻
          </button>
          <label className="field ot-status">
            <span className="visually-hidden">Filtrar por estado</span>
            <select
              disabled={busy || !disabled}
              value={selected ?? 'Todas'}
              onChange={(e) =>
                change({
                  status: e.target.value === 'Todas' ? '' : e.target.value,
                })
              }
            >
              <option value="Todas">Todas</option>
              {statuses.filter(enabled).map((status) => (
                <option key={status} value={status}>
                  {statusLabels[status]}
                </option>
              ))}
            </select>
          </label>
          <div className="ot-more" hidden={!expanded && !invalid}>
            <WorkOrderFilters
              values={extra}
              onChange={(values) => change(values)}
              canFilterMechanic={
                me?.permissions.includes('workOrders.assign') ?? false
              }
              disabled={busy}
            />
            <label className="field">
              Entrega estimada
              <input
                type="date"
                disabled={busy}
                value={read('delivery')}
                onChange={(e) => change({ delivery: e.target.value })}
              />
            </label>
            <label className="field">
              Ordenar por
              <select
                value={sort}
                disabled={busy}
                onChange={(e) =>
                  change({ sort: e.target.value, direction: '' })
                }
              >
                {Object.entries(sorts).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => orderBy(sort)}
            >
              {direction === 'asc' ? '↑ Ascendente' : '↓ Descendente'}
            </button>
            <label>
              <input
                type="checkbox"
                checked={!!read('overdue')}
                disabled={busy}
                onChange={(e) =>
                  change({ overdue: e.target.checked ? 'yes' : '' })
                }
              />{' '}
              Solo atrasadas
            </label>
          </div>
        </div>
        {(filtered || read('sort')) && (
          <div className="work-order-switch ot-tags">
            {applied.map(([key, label]) => (
              <button
                key={key}
                disabled={busy}
                onClick={() => change({ [key]: '' })}
              >
                {label} ×
              </button>
            ))}
            <button disabled={busy} onClick={() => change({}, true)}>
              Quitar filtros
            </button>
          </div>
        )}
        {!invalid && result.status === 'loading' && (
          <output>Cargando órdenes…</output>
        )}
        {result.status === 'error' && (
          <VehicleQueryError
            title="No pudimos cargar las órdenes."
            message={result.message}
            retry={retry}
          />
        )}
        {data && (
          <>
            <div className="ot-meta">
              <span>
                {data.total ?? data.items.length} órdenes · Actualizado{' '}
                {data.updatedAt.toLocaleTimeString('es-AR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
              {(page > 1 || data.truncated) && (
                <div className="work-order-switch">
                  <button
                    disabled={busy || page <= 1}
                    onClick={() => change({ page: String(page - 1) })}
                  >
                    Anterior
                  </button>{' '}
                  Página {page} de {Math.max(1, Math.ceil(data.total / 30))}
                  <button
                    disabled={busy || !data.truncated}
                    onClick={() => change({ page: String(page + 1) })}
                  >
                    Siguiente
                  </button>
                </div>
              )}
            </div>
            {!data.items.length ? (
              <div className="work-order-panel">
                <strong>Sin órdenes</strong>
                <p>
                  {page > 1
                    ? 'Volvé a la página anterior.'
                    : search
                      ? 'No hay coincidencias para esta búsqueda.'
                      : filtered
                        ? 'No hay órdenes con estos filtros.'
                        : 'Todavía no hay órdenes registradas.'}
                </p>
              </div>
            ) : (
              <BoardOrders
                initial={data.items}
                counts={data.counts}
                visible={visible.filter(enabled)}
                mode={mode}
                retry={retry}
                busy={busy}
                onPending={setBusy}
                setFeedback={setFeedback}
                sort={sort}
                direction={direction}
                orderBy={orderBy}
              />
            )}
          </>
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
