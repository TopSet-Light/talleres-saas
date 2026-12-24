import { useAnimatedSelection } from '../../../shared/ui/useAnimatedSelection';
import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import {
  RecordPagination,
  usePageSize,
} from '../../../shared/ui/RecordPagination';
import { useState } from 'react';
import { Link, Navigate, useSearchParams, useLocation } from 'react-router';
import { useMe } from '../../auth/providers/session';
import { VehicleQueryError } from '../../vehicles/components/VehicleQueryError';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert } from '../../../shared/ui/Alert';
import { Modal } from '../../../shared/ui/Modal';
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
import { IntakeModal } from './IntakePage';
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
  const requestedStatus =
    aliases.get(requested) ?? statuses.find((status) => status === requested);
  const history =
    read('tab') === 'history' ||
    (!read('tab') && !!requestedStatus && isClosed(requestedStatus));
  const available = statuses.filter((s) => isClosed(s) === history);
  const selected =
    requestedStatus && available.includes(requestedStatus)
      ? requestedStatus
      : undefined;
  const group =
    !history && (requested === 'Activas' || requested === 'En taller')
      ? requested
      : '';
  const selection = useAnimatedSelection<HTMLDivElement>();
  const mode = history || read('view') === 'list' ? 'list' : 'board';
  const search = read('q');
  const { desktop, limit: size } = usePageSize(read('size'));
  const limit = mode === 'board' ? 30 : size;
  const period = ['7', '30', '90', 'custom', 'all'].includes(read('period'))
    ? read('period')
    : search.trim()
      ? 'all'
      : '30';
  const custom = history && period === 'custom';
  const from = history ? 'closedFrom' : 'receivedFrom';
  const to = history ? 'closedTo' : 'receivedTo';
  const requestedPage = Number(read('page'));
  const page =
    Number.isInteger(requestedPage) &&
    requestedPage > 0 &&
    requestedPage <= 1000000
      ? requestedPage
      : 1;
  const [expanded, setExpanded] = useState(custom);
  const canFilterMechanic =
    me?.permissions.includes('workOrders.assign') ?? false;
  const [feedback, setFeedback] = useState('');
  function change(fields: Record<string, string>, reset = false) {
    const next = reset ? new URLSearchParams() : new URLSearchParams(params);
    next.delete('page');
    if (read('view') === 'list') next.set('view', 'list');
    if (history) next.set('tab', 'history');
    if (read('size')) next.set('size', read('size'));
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
    receivedFrom: !history || custom ? read(from) : '',
    receivedTo: !history || custom ? read(to) : '',
    mechanicId: read('mechanicId'),
  };
  const visible = selected
    ? [selected]
    : available.filter(
        (status) => group !== 'En taller' || status !== 'READY_FOR_DELIVERY',
      );
  const query = new URLSearchParams({
    view: history ? 'history' : mode,
    status: visible.join(','),
  });
  if (history) {
    query.set('period', custom ? 'all' : period);
    if (extra.receivedFrom) query.set(from, extra.receivedFrom);
    if (extra.receivedTo) query.set(to, extra.receivedTo);
    if (extra.mechanicId) query.set('mechanicId', extra.mechanicId);
  } else
    for (const [key, value] of Object.entries(filterParams(extra)))
      query.set(key, value);
  query.set('limit', String(limit));
  query.set('page', String(page));
  for (const key of history
    ? ['q']
    : ['q', 'delivery', 'overdue', 'sort', 'direction'])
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
  if (data?.page && data.page !== page) {
    const next = new URLSearchParams(params);
    if (data.page === 1) next.delete('page');
    else next.set('page', String(data.page));
    return (
      <Navigate
        replace
        to={{ pathname: location.pathname, search: next.toString() }}
      />
    );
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
    [from]: extra.receivedFrom && 'Desde ' + extra.receivedFrom,
    [to]: extra.receivedTo && 'Hasta ' + extra.receivedTo,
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
  // En PC los filtros quedan a la vista; en el celular van en un popup, como
  // el tablero «Órdenes · filtros» del artifact.
  const statusFields = (
    <>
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
          {available.filter(enabled).map((status) => (
            <option key={status} value={status}>
              {history
                ? status === 'DELIVERED'
                  ? 'Entregadas'
                  : 'Canceladas'
                : statusLabels[status]}
            </option>
          ))}
        </select>
      </label>
      {history && (
        <label className="field ot-status">
          <span className="visually-hidden">Fecha de cierre</span>
          <select
            disabled={busy}
            value={period}
            onChange={(e) => {
              const value = e.target.value;
              change({ period: value, closedFrom: '', closedTo: '' });
              if (value === 'custom' || !canFilterMechanic)
                setExpanded(value === 'custom');
            }}
          >
            {['7', '30', '90'].map((days) => (
              <option key={days} value={days}>
                Últimos {days} días
              </option>
            ))}
            <option value="custom">Período personalizado</option>
            <option value="all">Todo el historial</option>
          </select>
        </label>
      )}
    </>
  );
  const moreFields = (
    <>
      <WorkOrderFilters
        values={extra}
        history={history}
        custom={!history || custom}
        onChange={({ receivedFrom, receivedTo, mechanicId }) =>
          change({ [from]: receivedFrom, [to]: receivedTo, mechanicId })
        }
        canFilterMechanic={canFilterMechanic}
        disabled={busy}
      />
      {!history && (
        <>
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
              onChange={(e) => change({ sort: e.target.value, direction: '' })}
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
        </>
      )}
    </>
  );
  const filterCount = applied.filter(
    ([key]) => key !== 'q' && key !== 'status',
  ).length;
  const filtersOpen = !desktop && (expanded || invalid);
  return (
    <main className="work-order-page work-order-board-page">
      <WorkOrderHeader
        title={
          me?.role === 'MECHANIC' ? (
            'Mis órdenes'
          ) : (
            <>
              Órdenes
              <span className="ot-title-rest">
                {' '}
                de <span className="ot-title-accent">trabajo</span>
                <span aria-hidden="true">.</span>
              </span>
            </>
          )
        }
      >
        {!history && data?.indicators && (
          <p className="ot-heading-eyebrow">
            {data.indicators.active}{' '}
            {data.indicators.active === 1 ? 'orden activa' : 'órdenes activas'}{' '}
            · {data.indicators.ready}{' '}
            {data.indicators.ready === 1
              ? 'lista para entregar'
              : 'listas para entregar'}
          </p>
        )}
        {me?.permissions.includes('workOrders.open') && (
          <button
            type="button"
            className="primary work-order-heading-action"
            aria-haspopup="dialog"
            disabled={busy}
            onClick={() => setCreating(true)}
          >
            + NUEVO INGRESO
          </button>
        )}
      </WorkOrderHeader>
      <div className="work-order-content work-order-main">
        <Tabs
          value={history ? 'history' : 'active'}
          aria-label="Órdenes de trabajo"
          onChange={(_, tab) => {
            setExpanded(false);
            change({ tab: tab === 'history' ? 'history' : '' }, true);
          }}
        >
          <Tab
            disabled={busy}
            value="active"
            label={
              'Activas' +
              (data?.indicators ? ' (' + data.indicators.active + ')' : '')
            }
          />
          <Tab disabled={busy} value="history" label="Historial" />
        </Tabs>
        {!history && (
          <div className="ot-view-row">
            <div
              ref={selection}
              className="work-order-switch animated-selection"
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
        )}
        {created && (
          <Alert tone="success" persistent={false}>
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
        {!history && (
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
                  aria-pressed={
                    (key === 'active' && applied.length === 0) ||
                    (applied.length === Object.keys(fields).length &&
                      Object.entries(fields).every(
                        ([name, value]) => read(name) === value,
                      ))
                  }
                  onClick={() => change(fields, true)}
                >
                  <strong>{data?.indicators?.[key] ?? '–'}</strong>
                  {label}
                </button>
              ))}
          </div>
        )}
        <div className="work-order-board-tools">
          <label className="field work-order-board-search">
            <span className="visually-hidden">Buscar órdenes</span>
            <input
              type="search"
              autoComplete="off"
              maxLength={100}
              disabled={busy}
              placeholder={
                desktop
                  ? 'Buscar OT, cliente o patente'
                  : 'OT, patente o cliente'
              }
              title="Patente, vehículo, cliente, teléfono, OT o mecánico"
              value={search}
              onChange={(e) => change({ q: e.target.value })}
            />
          </label>
          {(!history || custom || canFilterMechanic) && (
            <button
              type="button"
              className="secondary ot-filter-button"
              aria-haspopup={desktop ? undefined : 'dialog'}
              aria-expanded={expanded || invalid}
              onClick={() => setExpanded(!expanded)}
            >
              <svg
                aria-hidden="true"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path d="M4 6h16M7 12h10M10 18h4" />
              </svg>
              <span className="ot-filter-label">Filtros</span>
              {filterCount > 0 && (
                <span className="ot-filter-count" aria-hidden="true">
                  {filterCount}
                </span>
              )}
            </button>
          )}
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
            <svg
              aria-hidden="true"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5" />
            </svg>
          </button>
          {desktop && (
            <>
              {statusFields}
              <div className="ot-more" hidden={!expanded && !invalid}>
                {moreFields}
              </div>
            </>
          )}
        </div>
        {((history && read('period')) || filtered || read('sort')) && (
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
            <button
              disabled={busy}
              onClick={() => {
                setExpanded(false);
                change({}, true);
              }}
            >
              Quitar filtros
            </button>
          </div>
        )}
        {!invalid && result.status === 'loading' && (
          <RecordSkeleton
            label="Cargando órdenes…"
            variant={mode === 'list' && desktop ? 'table' : 'cards'}
          />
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
            {mode === 'board' && (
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
                    Página {page} de{' '}
                    {Math.max(1, Math.ceil(data.total / limit))}
                    <button
                      disabled={busy || !data.truncated}
                      onClick={() => change({ page: String(page + 1) })}
                    >
                      Siguiente
                    </button>
                  </div>
                )}
              </div>
            )}
            {!data.items.length ? (
              <div className="work-order-panel">
                <strong>Sin órdenes</strong>
                <p>
                  {page > 1
                    ? 'Volvé a la página anterior.'
                    : search
                      ? 'No hay coincidencias para esta búsqueda.'
                      : history || filtered
                        ? 'No hay órdenes con estos filtros.'
                        : 'Todavía no hay órdenes registradas.'}
                </p>
              </div>
            ) : (
              <BoardOrders
                history={history}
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
            {mode === 'list' && data.total > 0 && (
              <RecordPagination
                {...{ page, limit, desktop, busy }}
                total={data.total}
                count={data.items.length}
                singular="orden de trabajo"
                plural="órdenes de trabajo"
                onSize={(size) => change({ size })}
                goToPage={(number) => {
                  change({ page: number === 1 ? '' : String(number) });
                  window.scrollTo?.(0, 0);
                }}
              />
            )}
          </>
        )}
      </div>
      {filtersOpen && (
        <Modal
          title="Filtros"
          eyebrow={history ? 'Historial' : 'Órdenes activas'}
          busy={false}
          dockedForm
          onDismiss={() => {
            if (invalid) change({ [from]: '', [to]: '' });
            setExpanded(false);
          }}
        >
          {(requestDismiss) => (
            <>
              <div className="ot-filter-sheet">
                {statusFields}
                {moreFields}
                {!history && me?.permissions.includes('settings.manage') && (
                  <Link
                    className="ot-filter-settings"
                    to="/configuracion/ordenes"
                    state={{ board: location.search }}
                  >
                    Configuración de órdenes <span aria-hidden="true">→</span>
                  </Link>
                )}
              </div>
              <div className="workspace-modal-actions workspace-modal-actions-primary-first">
                <button
                  type="button"
                  className="primary"
                  disabled={busy || invalid}
                  onClick={requestDismiss}
                >
                  {data
                    ? `Ver ${data.total ?? data.items.length} órdenes`
                    : 'Ver órdenes'}
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => {
                    setExpanded(false);
                    change({}, true);
                  }}
                >
                  Limpiar
                </button>
              </div>
            </>
          )}
        </Modal>
      )}
      {creating && (
        <IntakeModal
          busy={busy}
          onDismiss={() => setCreating(false)}
          onPending={setBusy}
          onCreated={(order) => {
            setCreated(order);
            setCreating(false);
            retry();
          }}
        />
      )}
    </main>
  );
}
