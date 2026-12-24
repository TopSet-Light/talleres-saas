import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { QueryResult } from '../../../shared/api/useQuery';
import { Alert } from '../../../shared/ui/Alert';
import { VehiclePlate } from '../../vehicles/components/VehiclePlate';

export function DashboardSection<T>({
  id,
  title,
  subtitle,
  link,
  result,
  retry,
  children,
}: Readonly<{
  id: string;
  title: string;
  subtitle?: string;
  link?: { to: string; label: string };
  result: QueryResult<T>;
  retry: () => void;
  children: (data: T) => ReactNode;
}>) {
  return (
    <section
      id={id}
      className="dashboard-section"
      aria-labelledby={`${id}-heading`}
      tabIndex={-1}
    >
      <header className="dashboard-section-heading">
        <div>
          <h2 id={`${id}-heading`}>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {link && (
          <Link className="button-link secondary" to={link.to}>
            {link.label}
          </Link>
        )}
      </header>
      {result.status === 'loading' && (
        <RecordSkeleton label="Cargando…" variant="rows" />
      )}
      {result.status === 'error' && (
        <Alert tone="error">
          <p>{result.message}</p>
          <button className="secondary" type="button" onClick={retry}>
            Reintentar
          </button>
        </Alert>
      )}
      {result.status === 'success' && children(result.data)}
    </section>
  );
}

export function DashboardList<T extends { id: string }>({
  items,
  total = items.length,
  empty,
  children,
}: Readonly<{
  items: T[];
  /** Total de registros cuando la API devuelve solo una parte. */
  total?: number;
  empty: string;
  children: (item: T) => ReactNode;
}>) {
  if (items.length === 0) return <p className="dashboard-message">{empty}</p>;

  function list(rows: T[]) {
    return (
      <ul className="dashboard-list">
        {rows.map((item) => (
          <li key={item.id}>{children(item)}</li>
        ))}
      </ul>
    );
  }
  return (
    <>
      {list(items.slice(0, 5))}
      {items.length > 5 && (
        <details className="dashboard-more">
          <summary>Ver {items.length - 5} más</summary>
          {list(items.slice(5))}
        </details>
      )}
      {total > items.length && (
        <p className="dashboard-list-note">
          Se muestran {items.length} de {total}.
        </p>
      )}
    </>
  );
}

export function DashboardRow({
  to,
  reference,
  title,
  description,
  plate,
  detail,
}: Readonly<{
  to: string;
  reference?: string;
  title: string;
  description?: string | null;
  /** Con vehículo identificado, la fila muestra su patente a la izquierda. */
  plate?: string | null;
  detail?: ReactNode;
}>) {
  // Orden en el documento: referencia (hora o número), título y después la patente,
  // así el nombre del enlace empieza por la hora y el título. La grilla ubica cada
  // pieza: en PC la hora y la patente son columnas; en celular la hora va en la línea
  // del título.
  return (
    <Link
      className="dashboard-row"
      data-plate={plate === undefined ? undefined : true}
      to={to}
    >
      {reference && (
        <span className="dashboard-row-reference">
          {reference}
          <span className="dashboard-row-separator"> · </span>
        </span>
      )}
      <div className="dashboard-row-heading">
        <strong>{title}</strong>
        {description && (
          <span className="dashboard-row-description">{description}</span>
        )}
      </div>
      {plate !== undefined && (
        <VehiclePlate plate={plate} className="dashboard-row-plate" />
      )}
      {detail && <div className="dashboard-row-detail">{detail}</div>}
    </Link>
  );
}
