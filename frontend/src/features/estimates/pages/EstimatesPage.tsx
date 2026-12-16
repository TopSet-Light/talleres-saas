import SearchRounded from '@mui/icons-material/SearchRounded';
import useMediaQuery from '@mui/material/useMediaQuery';
import ChevronLeftRounded from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import { useState } from 'react';
import { RecordActions } from '../../../shared/ui/RecordActions';
import { Alert, useSuccessNotice } from '../../../shared/ui/Alert';
import { Modal } from '../../../shared/ui/Modal';
import { toApiError } from '../../../shared/api/http';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { useSearchDraft } from '../../../shared/lib/useSearchDraft';
import {
  deleteEstimate,
  listEstimates,
  type EstimateSummary,
} from '../api/estimates';
import {
  EstimateError,
  EstimateLayout,
  EstimateLink,
  EstimateStatusBadge,
  estimateUrl,
  useEstimateList,
} from '../components/EstimateLayout';
import { dateOnly, localDate, pesos, estimateVehicle } from '../lib/format';

const filters = [
  ['', 'Todos'],
  ['DRAFT', 'Borrador'],
  ['SENT', 'Enviados'],
  ['ACCEPTED', 'Aceptados'],
  ['REJECTED', 'Rechazados'],
] as const;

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
  const [target, setTarget] = useState<EstimateSummary>();
  const [params, setParams] = useSearchParams();
  const status =
    filters.find(([value]) => value === params.get('estado'))?.[0] ?? '';
  const requestedValidity = params.get('vigencia');
  const validity =
    requestedValidity === 'vigentes' || requestedValidity === 'vencidos'
      ? requestedValidity
      : '';
  const search = params.get('q') ?? '';
  const desktop = useMediaQuery('(min-width: 900px)');
  const size = params.get('cantidad');
  const limit = desktop && (size === '25' || size === '50') ? Number(size) : 10;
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
  const today = localDate();
  const rows = result.status === 'success' ? result.data.items : [];
  const total = result.status === 'success' ? result.data.total : 0;
  const pages = Math.ceil(total / limit);
  const visiblePages = Math.min(pages, desktop ? 5 : 3);
  const start = Math.max(
    1,
    Math.min(page - Math.floor(visiblePages / 2), pages - visiblePages + 1),
  );

  function actions(estimate: EstimateSummary) {
    if (estimate.status !== 'DRAFT') return null;
    return (
      <RecordActions
        label={'presupuesto ' + estimate.number}
        editOpensDialog={false}
        onEdit={() =>
          navigate(estimateUrl(estimate.id) + '/editar', {
            state: { ...list.state, editFromList: true },
          })
        }
        onDelete={() => setTarget(estimate)}
      />
    );
  }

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

  return (
    <EstimateLayout
      title="Presupuestos"
      section="Cotizaciones / Listado"
      subtitle="Consultá presupuestos, vigencias y respuestas."
      back={{ to: '/mas', label: 'Volver al menú' }}
      actions={
        <EstimateLink className="button-link primary" to="nuevo">
          + Nuevo presupuesto
        </EstimateLink>
      }
    >
      <div className="estimate-filters">
        <div className="estimate-search">
          <SearchRounded aria-hidden="true" />
          <input
            type="search"
            maxLength={160}
            aria-label="Buscar presupuestos"
            placeholder="Número, contacto o patente"
            value={searchText.value}
            autoComplete="off"
            onChange={(event) => searchText.onChange(event.target.value)}
          />
        </div>
        <div className="estimate-selects">
          <select
            aria-label="Estado"
            value={status}
            onChange={(event) => filter('estado', event.target.value)}
          >
            <option value="">Estado</option>
            {filters.slice(1).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Vigencia"
            value={validity}
            onChange={(event) => filter('vigencia', event.target.value)}
          >
            <option value="">Vigencia</option>
            <option value="vigentes">Vigentes</option>
            <option value="vencidos">Vencidos</option>
          </select>
        </div>
      </div>
      <div className="estimate-results">
        <span role="status">
          {result.status === 'success' &&
            (total === 1 ? '1 presupuesto' : total + ' presupuestos')}
        </span>
        {(search || status || validity) && (
          <button
            className="secondary"
            type="button"
            onClick={() =>
              setParams(size ? { cantidad: size } : {}, { replace: true })
            }
          >
            Limpiar filtros
          </button>
        )}
      </div>
      {result.status === 'loading' && <output>Cargando presupuestos…</output>}
      {result.status === 'error' && (
        <EstimateError
          title="No pudimos cargar los presupuestos."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' && !rows.length && (
        <div className="estimate-panel">
          <p>
            {search || status || validity
              ? 'No hay presupuestos que coincidan con los filtros.'
              : 'Todavía no hay presupuestos.'}
          </p>
        </div>
      )}
      {rows.length > 0 && (
        <>
          <table className="estimate-table estimate-desktop">
            <thead>
              <tr>
                <th>Presupuesto</th>
                <th>Contacto</th>
                <th>Vehículo</th>
                <th className="estimate-price">Total</th>
                <th>Estado</th>
                <th>Vencimiento</th>
                <th className="record-actions-heading">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((estimate) => (
                <tr key={estimate.id}>
                  <td>
                    <EstimateLink to={estimateUrl(estimate.id)}>
                      {estimate.number}
                    </EstimateLink>
                  </td>
                  <td>{nameOf(estimate)}</td>
                  <td>{estimateVehicle(estimate) || 'Sin vehículo'}</td>
                  <td className="estimate-price">{pesos(estimate.total)}</td>
                  <td>
                    <EstimateStatusBadge status={estimate.status} />
                  </td>
                  <td>
                    <Validity date={estimate.validUntil} today={today} />
                  </td>
                  <td>{actions(estimate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="estimate-cards estimate-mobile">
            {rows.map((estimate) => (
              <li key={estimate.id} className="estimate-panel">
                <EstimateLink
                  className="estimate-card"
                  to={estimateUrl(estimate.id)}
                >
                  <small>{estimate.number}</small>
                  <strong>{nameOf(estimate)}</strong>
                  <span className="estimate-muted">
                    {estimateVehicle(estimate) || 'Sin vehículo'}
                  </span>
                  <strong className="estimate-price">
                    {pesos(estimate.total)}
                  </strong>
                  <Validity date={estimate.validUntil} today={today} />
                  <EstimateStatusBadge status={estimate.status} />
                  <span className="estimate-card-chevron" aria-hidden="true">
                    ›
                  </span>
                </EstimateLink>
                {actions(estimate)}
              </li>
            ))}
          </ul>
        </>
      )}
      {total > 0 && (
        <footer className="estimate-pagination">
          <span>
            Mostrando {(page - 1) * limit + 1}–
            {(page - 1) * limit + rows.length} de {total}{' '}
            {total === 1 ? 'presupuesto' : 'presupuestos'}
          </span>
          {desktop && (
            <label>
              Por página
              <select
                value={limit}
                onChange={(event) =>
                  filter(
                    'cantidad',
                    event.target.value === '10' ? '' : event.target.value,
                  )
                }
              >
                {[10, 25, 50].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
          )}
          {pages > 1 && (
            <nav aria-label="Páginas de presupuestos">
              <button
                type="button"
                className="secondary"
                aria-label="Página anterior"
                disabled={page === 1}
                onClick={() => goToPage(page - 1)}
              >
                <ChevronLeftRounded />
              </button>
              {Array.from(
                { length: visiblePages },
                (_, index) => start + index,
              ).map((number) => (
                <button
                  key={number}
                  type="button"
                  className={number === page ? 'primary' : 'secondary'}
                  aria-label={'Página ' + number}
                  aria-current={number === page ? 'page' : undefined}
                  onClick={() => goToPage(number)}
                >
                  {number}
                </button>
              ))}
              <button
                type="button"
                className="secondary"
                aria-label="Página siguiente"
                disabled={page === pages}
                onClick={() => goToPage(page + 1)}
              >
                <ChevronRightRounded />
              </button>
            </nav>
          )}
        </footer>
      )}
      {target && (
        <DeleteDraft
          estimate={target}
          onCancel={() => setTarget(undefined)}
          onDeleted={() => {
            setTarget(undefined);
            retry();
            notify('Presupuesto eliminado.');
          }}
        />
      )}
    </EstimateLayout>
  );
}

function Validity({ date, today }: Readonly<{ date: string; today: string }>) {
  const expired = date < today;
  return (
    <time
      dateTime={date}
      className={expired ? 'estimate-expired' : 'estimate-muted'}
    >
      {expired ? (
        'Vencido · '
      ) : (
        <span className="estimate-mobile">Vence el </span>
      )}
      {dateOnly(date)}
    </time>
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await deleteEstimate(estimate.id);
      onDeleted();
    } catch (reason) {
      setError(toApiError(reason).message);
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Eliminar borrador"
      busy={busy}
      onDismiss={onCancel}
      size="form"
    >
      <div className="estimate-fields">
        <p>
          ¿Eliminar el presupuesto <strong>{estimate.number}</strong> de{' '}
          <strong>{nameOf(estimate)}</strong>?
        </p>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="estimate-actions">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={onCancel}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="danger"
            disabled={busy}
            onClick={() => void confirm()}
          >
            {busy ? 'Eliminando…' : 'Eliminar borrador'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
