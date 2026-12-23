import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { useMe } from '../../auth/providers/session';
import { formatDateTime } from '../../../shared/lib/format';
import { customerName } from '../../customers/lib/format';
import { VehicleQueryError } from '../../vehicles/components/VehicleQueryError';
import { vehicleName, vehiclePlate } from '../../vehicles/lib/format';
import { orderPath } from '../../work-orders/api/work-orders';
import { statusLabels } from '../../work-orders/lib/status';
import {
  isSearchable,
  MIN_SEARCH_LENGTH,
  searchWorkshop,
  type SearchResults,
} from '../api/search';
import '../styles/search.css';

const kinds = [
  ['all', 'Todos'],
  ['vehicles', 'Vehículos'],
  ['customers', 'Clientes'],
  ['workOrders', 'Órdenes de trabajo'],
] as const;
type Kind = (typeof kinds)[number][0];

type Row = {
  key: string;
  kind: Exclude<Kind, 'all'>;
  type: string;
  to: string;
  title: string;
  reference: string;
};

const typeLabels = {
  vehicles: 'Vehículo',
  customers: 'Cliente',
  workOrders: 'OT',
} as const;

function toRows(results: SearchResults): Row[] {
  return [
    ...results.vehicles.items.map((vehicle) => ({
      key: `vehicle:${vehicle.id}`,
      kind: 'vehicles' as const,
      type: typeLabels.vehicles,
      to: `/vehiculos/${encodeURIComponent(vehicle.id)}`,
      title: `${vehicleName(vehicle)} · ${vehiclePlate(vehicle.plate)}`,
      reference: [
        vehicle.vin ? `VIN ${vehicle.vin}` : 'Sin VIN',
        !vehicle.active && 'Inactivo',
      ]
        .filter(Boolean)
        .join(' · '),
    })),
    ...results.workOrders.items.map((order) => ({
      key: `order:${order.id}`,
      kind: 'workOrders' as const,
      type: typeLabels.workOrders,
      to: orderPath(order.id),
      title: `${order.number} · ${vehicleName(order.vehicle)}`,
      reference: `${formatDateTime(order.receivedAt)} · ${statusLabels[order.status]}`,
    })),
    ...results.customers.items.map((customer) => ({
      key: `customer:${customer.id}`,
      kind: 'customers' as const,
      type: typeLabels.customers,
      to: `/clientes/${encodeURIComponent(customer.id)}`,
      title: customerName(customer),
      reference: [customer.phone, !customer.active && 'Archivado']
        .filter(Boolean)
        .join(' · '),
    })),
  ];
}

export function SearchPage() {
  const [params] = useSearchParams();
  const query = (params.get('q') ?? '').trim();
  // Una búsqueda nueva desde Inicio o el menú reinicia el formulario.
  return <SearchView key={query} query={query} />;
}

function SearchView({ query }: Readonly<{ query: string }>) {
  const [, setParams] = useSearchParams();
  const me = useMe();
  const [draft, setDraft] = useState(query);
  const [kind, setKind] = useState<Kind>('all');
  const [shortQuery, setShortQuery] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    setShortQuery(!isSearchable(text));
    if (isSearchable(text)) setParams({ q: text });
  }

  return (
    <>
      <div className="home-toolbar search-toolbar">
        <p>
          {me?.workshop.name} <span aria-hidden="true">/</span> Buscar
        </p>
      </div>
      <main className="search-page">
        <header className="search-heading">
          <p className="eyebrow">Búsqueda global</p>
          <h1>Buscar en el taller</h1>
          {query && <p className="muted">Resultados de {query}.</p>}
        </header>
        <form className="search-tools" role="search" onSubmit={submit}>
          <label className="field search-input">
            <span className="visually-hidden">Patente, cliente u OT</span>
            <input
              type="search"
              autoComplete="off"
              name="q"
              placeholder="Buscar patente, cliente u OT"
              value={draft}
              aria-invalid={shortQuery || undefined}
              aria-describedby={shortQuery ? 'search-short' : undefined}
              onChange={(event) => setDraft(event.currentTarget.value)}
            />
          </label>
          <button type="submit">Buscar</button>
          <label className="field search-kind">
            <span className="visually-hidden">Tipo de resultado</span>
            <select
              value={kind}
              onChange={(event) => setKind(event.currentTarget.value as Kind)}
            >
              {kinds.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {shortQuery && (
            <p id="search-short" className="field-error" role="alert">
              Ingresá al menos {MIN_SEARCH_LENGTH} caracteres.
            </p>
          )}
        </form>
        {isSearchable(query) ? (
          <Results query={query} kind={kind} />
        ) : (
          <p className="muted">
            Buscá por patente o VIN, nombre, teléfono o documento del cliente, o
            número de OT.
          </p>
        )}
      </main>
    </>
  );
}

function Results({ query, kind }: Readonly<{ query: string; kind: Kind }>) {
  const { result, retry } = useQuery(searchWorkshop, query);
  if (result.status === 'loading')
    return <RecordSkeleton label="Buscando…" variant="rows" />;
  if (result.status === 'error') {
    return (
      <VehicleQueryError
        title="No pudimos completar la búsqueda."
        message={result.message}
        retry={retry}
      />
    );
  }
  const rows = toRows(result.data).filter(
    (row) => kind === 'all' || row.kind === kind,
  );
  const truncated = (['vehicles', 'workOrders', 'customers'] as const).filter(
    (group) =>
      result.data[group].truncated && (kind === 'all' || kind === group),
  );
  if (rows.length === 0) {
    return (
      <output className="search-empty">
        No encontramos coincidencias para «{query}».
      </output>
    );
  }
  return (
    <>
      {truncated.length > 0 && (
        <p className="muted" role="status">
          Hay más coincidencias de{' '}
          {truncated.map((group) => typeLabels[group]).join(', ')}. Escribí una
          búsqueda más precisa para acotarlas.
        </p>
      )}
      <div className="search-table">
        <table aria-label={`Resultados de ${query}`}>
          <thead>
            <tr>
              <th scope="col">Tipo</th>
              <th scope="col">Resultado</th>
              <th scope="col">Referencia</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.type}</th>
                <td>
                  <Link to={row.to}>{row.title}</Link>
                </td>
                <td>{row.reference}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
