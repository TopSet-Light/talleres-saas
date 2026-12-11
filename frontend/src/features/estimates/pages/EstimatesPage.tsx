import { Link, useSearchParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { useSearchDraft } from '../../../shared/lib/useSearchDraft';
import { listEstimates, type EstimateSummary } from '../api/estimates';
import {
  EstimateError,
  EstimateLayout,
  EstimateStatusBadge,
  estimateUrl,
} from '../components/EstimateLayout';
import { dateOnly, localDate, pesos, vehicleLabel } from '../lib/format';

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

function vehicleOf(estimate: EstimateSummary) {
  return estimate.vehicle
    ? vehicleLabel(estimate.vehicle)
    : estimate.vehicleDescription;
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
            [estimate.number, nameOf(estimate), vehicleOf(estimate)]
              .filter(Boolean)
              .join(' '),
          );
          const plate = estimate.vehicle?.plate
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
      back={{ to: '/mas', label: 'Más' }}
      actions={
        <Link className="button-link primary" to="nuevo">
          + Nuevo presupuesto
        </Link>
      }
    >
      <div className="estimate-filters estimate-desktop">
        <div className="estimate-search">
          <span aria-hidden="true">⌕</span>
          <input
            type="search"
            aria-label="Buscar presupuestos"
            placeholder="Buscar número, contacto o patente"
            value={searchText.value}
            autoComplete="off"
            onChange={(event) => searchText.onChange(event.target.value)}
          />
        </div>
        <div className="estimate-actions">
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
      <div
        className="estimate-status-filters estimate-mobile"
        role="group"
        aria-label="Filtrar por estado"
      >
        {filters.map(([value, label]) => (
          <button
            key={value}
            type="button"
            hidden={value === 'REJECTED' && status !== value}
            aria-pressed={status === value}
            onClick={() => filter('estado', value)}
          >
            {label}
          </button>
        ))}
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
                <th>Total</th>
                <th>Estado</th>
                <th>Vencimiento</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((estimate) => (
                <tr key={estimate.id}>
                  <td>
                    <Link to={estimateUrl(estimate.id)}>{estimate.number}</Link>
                  </td>
                  <td>{nameOf(estimate)}</td>
                  <td>{pesos(estimate.total)}</td>
                  <td>
                    <EstimateStatusBadge status={estimate.status} />
                  </td>
                  <td>{dateOnly(estimate.validUntil)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="estimate-cards estimate-mobile">
            {rows.map((estimate) => (
              <li key={estimate.id}>
                <Link
                  className="estimate-panel estimate-card"
                  to={estimateUrl(estimate.id)}
                >
                  <small>{estimate.number}</small>
                  <strong>{nameOf(estimate)}</strong>
                  <span className="estimate-card-meta">
                    {[
                      vehicleOf(estimate),
                      pesos(estimate.total),
                      'Vence el ' + dateOnly(estimate.validUntil),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  <EstimateStatusBadge status={estimate.status} />
                  <span className="estimate-card-chevron" aria-hidden="true">
                    ›
                  </span>
                </Link>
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
