import type { ReactNode } from 'react';

/** Filas «dato: valor» de los popups y de las tarjetas de seguimiento. */
export function EstimateRows({
  rows,
}: Readonly<{ rows: readonly (readonly [string, ReactNode])[] }>) {
  return (
    <dl className="quote-rows">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
