import { useAnimatedSelection } from '../../../shared/ui/useAnimatedSelection';
import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { toApiError } from '../../../shared/api/http';
import { useQuery } from '../../../shared/api/useQuery';
import { useSearchDraft } from '../../../shared/lib/useSearchDraft';
import { Alert, useSuccessNotice } from '../../../shared/ui/Alert';
import { Modal } from '../../../shared/ui/Modal';
import { RecordActions } from '../../../shared/ui/RecordActions';
import {
  RecordPagination,
  usePageSize,
} from '../../../shared/ui/RecordPagination';
import { VehiclePlate } from '../../vehicles/components/VehiclePlate';
import {
  deleteEstimate,
  listEstimates,
  type EstimateSummary,
} from '../api/estimates';
import { EstimateIcon } from '../components/EstimateIcons';
import {
  EstimateLayout,
  EstimateLink,
  EstimateLoadError,
  EstimateStatusBadge,
  estimateUrl,
  useEstimateList,
} from '../components/EstimateLayout';
import { dateOnly, estimateVehicle, localDate, pesos } from '../lib/format';

const filters = [
  ['', 'Todos'],
  ['DRAFT', 'Borrador'],
  ['SENT', 'Enviados'],
  ['ACCEPTED', 'Aceptados'],
  ['REJECTED', 'Rechazados'],
] as const;

type DraftAction = 'more' | 'edit' | 'delete';
type OnAction = (kind: DraftAction, estimate: EstimateSummary) => void;

function nameOf(estimate: EstimateSummary) {
  return (
    estimate.customer?.name ??
    estimate.contactName ??
    estimate.customer?.phone ??
    'Contacto sin nombre'
  );
}

export function EstimatesPage() {
  const navigate = useNavigate();
  const list = useEstimateList();
  const notify = useSuccessNotice();
  // La tabla necesita más lugar que el resto del diseño de escritorio.
  const wide = useMediaQuery('(min-width: 1360px)');
  const [dialog, setDialog] = useState<{
    kind: 'more' | 'delete';
    estimate: EstimateSummary;
  }>();
  const [params, setParams] = useSearchParams();
  const selection = useAnimatedSelection<HTMLDivElement>();
  const status =
    filters.find(([value]) => value === params.get('estado'))?.[0] ?? '';
  const requestedValidity = params.get('vigencia');
  const validity =
    requestedValidity === 'vigentes' || requestedValidity === 'vencidos'
      ? requestedValidity
      : '';
  const search = params.get('q') ?? '';
  const filtered = Boolean(search || status || validity);
  const size = params.get('cantidad');
  const { desktop, limit } = usePageSize(size);
  const requestedPage = Number(params.get('pagina'));
  const page =
    Number.isInteger(requestedPage) &&
    requestedPage > 0 &&
    requestedPage <= 2147483647
      ? requestedPage
      : 1;
  const query = new URLSearchParams({
    limit: String(limit),
    page: String(page),
  });
  if (status) query.set('status', status);
  if (validity)
    query.set('validity', validity === 'vigentes' ? 'current' : 'expired');
  if (search.trim()) query.set('q', search.trim());
  const { result, retry } = useQuery(
    listEstimates,
    query.toString(),
    search ? 180 : 0,
  );
  const rows = result.status === 'success' ? result.data.items : [];
  const total = result.status === 'success' ? result.data.total : 0;
  const pages = Math.ceil(total / limit);

  const act: OnAction = (kind, estimate) => {
    if (kind === 'edit')
      navigate(estimateUrl(estimate.id) + '/editar', {
        state: { ...list.state, editFromList: true },
      });
    else setDialog({ kind, estimate });
  };

  function updatedParams(name: string, value: string) {
    const next = new URLSearchParams(params);
    if (name !== 'pagina') next.delete('pagina');
    if (value) next.set(name, value);
    else next.delete(name);
    return next;
  }

  function filter(name: string, value: string) {
    setParams(updatedParams(name, value), { replace: true });
  }

  function goToPage(number: number) {
    filter('pagina', number === 1 ? '' : String(number));
    window.scrollTo?.(0, 0);
  }

  const searchText = useSearchDraft(search, (text) => filter('q', text));

  if (result.status === 'success' && result.data.page !== page) {
    const current = result.data.page;
    return (
      <Navigate
        replace
        to={{
          search: updatedParams(
            'pagina',
            current === 1 ? '' : String(current),
          ).toString(),
        }}
      />
    );
  }

  const clear = (
    <button
      className={rows.length ? 'quote-link' : 'secondary'}
      type="button"
      onClick={() =>
        setParams(size ? { cantidad: size } : {}, { replace: true })
      }
    >
      Limpiar filtros
    </button>
  );

  return (
    <EstimateLayout
      title="Presupuestos"
      long
      eyebrow={desktop && 'Cotizaciones'}
      back={desktop ? null : { to: '/mas', label: 'Volver al menú' }}
      actions={
        <EstimateLink
          className="quote-strong quote-new-estimate"
          to="nuevo"
          aria-label="Nuevo presupuesto"
        >
          <EstimateIcon name="add" />
          {desktop ? 'Nuevo presupuesto' : 'Nuevo'}
        </EstimateLink>
      }
    >
      <div className="quote-filters">
        <label className="quote-search">
          <EstimateIcon name="search" />
          <input
            type="search"
            maxLength={160}
            aria-label="Buscar presupuestos"
            placeholder={
              desktop
                ? 'Buscar número, contacto o patente'
                : 'Número, contacto o patente'
            }
            value={searchText.value}
            autoComplete="off"
            onChange={(event) => searchText.onChange(event.target.value)}
          />
        </label>
        <div className="quote-segments-scroll">
          <div
            ref={selection}
            className="quote-segments animated-selection"
            role="group"
            aria-label="Estado"
          >
            {filters.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={status === value}
                onClick={() => filter('estado', value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <select
          aria-label="Vigencia"
          value={validity}
          onChange={(event) => filter('vigencia', event.target.value)}
        >
          <option value="">Toda vigencia</option>
          <option value="vigentes">Vigentes</option>
          <option value="vencidos">Vencidos</option>
        </select>
        <div className="quote-count">
          <span role="status">
            {result.status === 'success' &&
              (total === 1
                ? '1 presupuesto'
                : total.toLocaleString('es-AR') + ' presupuestos')}
          </span>
          {filtered && rows.length > 0 && clear}
        </div>
      </div>
      {result.status === 'loading' && (
        <RecordSkeleton
          label="Cargando presupuestos…"
          variant={wide ? 'table' : 'cards'}
        />
      )}
      {result.status === 'error' && (
        <EstimateLoadError
          title="No pudimos cargar los presupuestos."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' && !rows.length && (
        <div className="quote-card quote-message">
          <strong>
            {filtered
              ? 'No hay presupuestos que coincidan con los filtros.'
              : 'Todavía no hay presupuestos.'}
          </strong>
          {filtered ? (
            clear
          ) : (
            <EstimateLink className="quote-button" to="nuevo">
              Nuevo presupuesto
            </EstimateLink>
          )}
        </div>
      )}
      {rows.length > 0 &&
        (wide ? (
          <EstimateTable estimates={rows} onAction={act} />
        ) : (
          <EstimateCards estimates={rows} onAction={act} />
        ))}
      {total > 0 && desktop && (
        <RecordPagination
          {...{ page, limit, total, desktop, goToPage }}
          count={rows.length}
          singular="presupuesto"
          plural="presupuestos"
          onSize={(value) => filter('cantidad', value)}
        />
      )}
      {!desktop && pages > 1 && (
        <nav className="quote-pages" aria-label="Páginas de presupuestos">
          <button
            type="button"
            className="secondary"
            disabled={page === 1}
            onClick={() => goToPage(page - 1)}
          >
            Anterior
          </button>
          <span>
            Página {page} de {pages}
          </span>
          <button
            type="button"
            className="secondary"
            disabled={page === pages}
            onClick={() => goToPage(page + 1)}
          >
            Siguiente
          </button>
        </nav>
      )}
      {dialog?.kind === 'more' && (
        <DraftActionsSheet
          estimate={dialog.estimate}
          onAction={act}
          onDismiss={() => setDialog(undefined)}
        />
      )}
      {dialog?.kind === 'delete' && (
        <DeleteDraft
          estimate={dialog.estimate}
          onCancel={() => setDialog(undefined)}
          onDeleted={() => {
            setDialog(undefined);
            retry();
            notify('Presupuesto eliminado.');
          }}
        />
      )}
    </EstimateLayout>
  );
}

type RowsProps = Readonly<{ estimates: EstimateSummary[]; onAction: OnAction }>;

function EstimateTable({ estimates, onAction }: RowsProps) {
  return (
    <table className="quote-table" aria-label="Presupuestos">
      <thead>
        <tr>
          <th scope="col">Presupuesto</th>
          <th scope="col">Contacto</th>
          <th scope="col">Vehículo</th>
          <th scope="col">Total</th>
          <th scope="col">Estado</th>
          <th scope="col">Vencimiento</th>
          <th scope="col">Acciones</th>
        </tr>
      </thead>
      <tbody>
        {estimates.map((estimate) => {
          const vehicle = estimateVehicle(estimate);
          return (
            <tr key={estimate.id}>
              <th scope="row">
                <EstimateLink to={estimateUrl(estimate.id)}>
                  {estimate.number}
                </EstimateLink>
              </th>
              <td>
                <strong>{nameOf(estimate)}</strong>
              </td>
              <td data-empty={vehicle ? undefined : true}>
                <span className="quote-vehicle-name">
                  {vehicle?.title ?? 'Sin vehículo'}
                </span>
                {vehicle?.plate && (
                  <VehiclePlate plate={vehicle.plate} className="quote-plate" />
                )}
              </td>
              <td>{pesos(estimate.total)}</td>
              <td>
                <EstimateStatusBadge status={estimate.status} />
              </td>
              <td>
                <Validity date={estimate.validUntil} />
              </td>
              <td>
                {estimate.status === 'DRAFT' && (
                  <RecordActions
                    iconOnly
                    label={'presupuesto ' + estimate.number}
                    editOpensDialog={false}
                    onEdit={() => onAction('edit', estimate)}
                    onDelete={() => onAction('delete', estimate)}
                  />
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function EstimateCards({ estimates, onAction }: RowsProps) {
  return (
    <ul className="quote-cards" aria-label="Presupuestos">
      {estimates.map((estimate) => {
        const vehicle = estimateVehicle(estimate);
        return (
          <li key={estimate.id}>
            <EstimateLink to={estimateUrl(estimate.id)}>
              <span className="quote-card-line">
                <b>{estimate.number}</b>{' '}
                <EstimateStatusBadge status={estimate.status} />
              </span>{' '}
              <strong>{nameOf(estimate)}</strong>{' '}
              <small>{vehicle?.title ?? 'Sin vehículo'}</small>{' '}
              {vehicle?.plate && (
                <VehiclePlate plate={vehicle.plate} className="quote-plate" />
              )}{' '}
              <span className="quote-card-line">
                <strong>{pesos(estimate.total)}</strong>{' '}
                <Validity date={estimate.validUntil} prefix="Vence el " />
              </span>
            </EstimateLink>
            {estimate.status === 'DRAFT' && (
              <button
                type="button"
                className="quote-more"
                aria-haspopup="dialog"
                aria-label={'Más acciones de ' + estimate.number}
                onClick={() => onAction('more', estimate)}
              >
                <EstimateIcon name="more" />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Validity({
  date,
  prefix = '',
}: Readonly<{ date: string; prefix?: string }>) {
  const expired = date < localDate();
  return (
    <time
      dateTime={date}
      className="quote-validity"
      data-expired={expired || undefined}
    >
      {expired ? 'Vencido · ' : prefix}
      {dateOnly(date)}
    </time>
  );
}

function DraftActionsSheet({
  estimate,
  onAction,
  onDismiss,
}: Readonly<{
  estimate: EstimateSummary;
  onAction: OnAction;
  onDismiss: () => void;
}>) {
  return (
    <Modal
      title={estimate.number}
      eyebrow="Presupuestos"
      description={nameOf(estimate) + ' · Borrador'}
      busy={false}
      onDismiss={onDismiss}
    >
      <div className="quote-sheet-actions">
        <button type="button" onClick={() => onAction('edit', estimate)}>
          <EstimateIcon name="edit" />
          <span>
            <strong>Editar presupuesto</strong>{' '}
            <small>Contacto, conceptos y vigencia</small>
          </span>
        </button>
        <button
          type="button"
          data-danger
          onClick={() => onAction('delete', estimate)}
        >
          <EstimateIcon name="remove" />
          <span>
            <strong>Eliminar borrador</strong>{' '}
            <small>Definitivo; pide confirmación</small>
          </span>
        </button>
      </div>
    </Modal>
  );
}

function DeleteDraft({
  estimate,
  onCancel,
  onDeleted,
}: Readonly<{
  estimate: EstimateSummary;
  onCancel: () => void;
  onDeleted: () => void;
}>) {
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function confirm() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      await deleteEstimate(estimate.id);
      onDeleted();
    } catch (reason) {
      setError(toApiError(reason).message);
      setBusy(false);
      inFlight.current = false;
    }
  }
  return (
    <Modal
      title="Eliminar borrador"
      confirm={{
        tone: 'danger',
        subject: `${estimate.number} · ${nameOf(estimate)}`,
      }}
      busy={busy}
      hideCloseButton
      onDismiss={onCancel}
    >
      <p className="workspace-modal-message" data-tone="danger">
        Esta acción no se puede deshacer.
      </p>
      {error && (
        <Alert tone="error" persistent>
          {error}
        </Alert>
      )}
      <div className="workspace-modal-actions workspace-modal-actions-primary-first">
        <button
          type="button"
          className="danger-solid"
          disabled={busy}
          onClick={() => void confirm()}
        >
          {busy ? 'Eliminando…' : 'Eliminar borrador'}
        </button>
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={onCancel}
        >
          Cancelar
        </button>
      </div>
    </Modal>
  );
}
