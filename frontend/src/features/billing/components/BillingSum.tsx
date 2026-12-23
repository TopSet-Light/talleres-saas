import type { ReactNode } from 'react';

export type SumRow = {
  label: string;
  value: ReactNode;
  /** El importe que importa: separado del resto y en grande. */
  due?: boolean;
};

export function BillingSum({
  rows,
  live = false,
}: Readonly<{ rows: (SumRow | false)[]; live?: boolean }>) {
  return (
    <dl className="billing-sum" aria-live={live ? 'polite' : undefined}>
      {rows
        .filter((row) => row !== false)
        .map((row) => (
          <div key={row.label} data-due={row.due || undefined}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
    </dl>
  );
}
