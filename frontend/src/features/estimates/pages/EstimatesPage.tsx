import SearchRounded from '@mui/icons-material/SearchRounded';
import { useSearchParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { useSearchDraft } from '../../../shared/lib/useSearchDraft';
import { listEstimates, type EstimateSummary } from '../api/estimates';
import {
  EstimateError,
  EstimateLayout,
  EstimateLink,
  EstimateStatusBadge,
  estimateUrl,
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

function normalizeSearch(value: string) {
  return value
    .toLocaleLowerCase('es-AR')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');
}

export function EstimatesPage() {
  const [params, setParams] = useSearchParams();
  const status =
    filters.find(([value]) => value === params.get('estado'))?.[0] ?? '';
  const requestedValidity = params.get('vigencia');
  const validity =
    requestedValidity === 'vigentes' || requestedValidity === 'vencidos'
      ? requestedValidity
      : '';
  const search = params.get('q') ?? '';
  const query = new URLSearchParams({ limit: '500' });
  if (status) query.set('status', status);
  const { result, retry } = useQuery(listEstimates, query.toString());
  const today = localDate();
  const term = normalizeSearch(search.trim());
  const plateTerm = term.replace(/[\s-]/g, '');
  const rows =
    result.status === 'success'
      ? result.data.items.filter((estimate) => {
          const isExpired = estimate.validUntil < today;
          if (validity && (validity === 'vencidos') !== isExpired) return false;
          if (!term) return true;
          const searchable = normalizeSearch(
            [estimate.number, nameOf(estimate), estimateVehicle(estimate)]
              .filter(Boolean)
              .join(' '),
          );
          const plate = (estimate.vehicle?.plate ?? estimate.vehiclePlate)
            ?.toLowerCase()
            .replace(/[\s-]/g, '');
          return (
            searchable.includes(term) ||
            Boolean(plateTerm && plate?.includes(plateTerm))
          );
        })
      : [];

  function filter(name: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next, { replace: true });
  }

  const searchText = useSearchDraft(search, (text) => filter('q', text));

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
            (rows.length === 1
              ? '1 presupuesto'
              : rows.length + ' presupuestos')}
        </span>
        {(search || status || validity) && (
          <button
            className="secondary"
            type="button"
            onClick={() => setParams({}, { replace: true })}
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
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="estimate-cards estimate-mobile">
            {rows.map((estimate) => (
              <li key={estimate.id}>
                <EstimateLink
                  className="estimate-panel estimate-card"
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
              </li>
            ))}
          </ul>
        </>
      )}
      {result.status === 'success' && result.data.truncated && (
        <p className="estimate-muted">
          Se muestran hasta 500 presupuestos recientes para este estado.
        </p>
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
