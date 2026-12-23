import type { ReactNode } from 'react';
import {
  BackButton,
  type BackDestination,
} from '../../../shared/ui/BackButton';

export function PurchaseHeading({
  back,
  caption,
  title,
  accent,
  children,
}: Readonly<{
  back: BackDestination;
  caption: ReactNode;
  title: string;
  accent?: string;
  children?: ReactNode;
}>) {
  return (
    <header className="purchase-heading">
      <BackButton {...back} />
      <div className="purchase-title">
        <p>{caption}</p>
        <h1>
          {title}
          {accent && (
            <>
              {' '}
              <span>{accent}</span>
            </>
          )}
          <span className="purchase-title-dot" aria-hidden="true">
            .
          </span>
        </h1>
      </div>
      {children && <div className="purchase-heading-actions">{children}</div>}
    </header>
  );
}

const statuses = {
  DRAFT: 'Para revisar',
  CONFIRMED: 'Ingresada',
  VOIDED: 'Anulada',
};
const tones = { DRAFT: 'warn', CONFIRMED: 'ok', VOIDED: 'muted' } as const;

export function PurchaseStatusPill({
  status,
}: Readonly<{ status: keyof typeof statuses }>) {
  return <Pill tone={tones[status]}>{statuses[status]}</Pill>;
}

export function Pill({
  tone,
  children,
}: Readonly<{ tone: 'ok' | 'warn' | 'new' | 'muted'; children: ReactNode }>) {
  return (
    <span className={`purchase-pill purchase-pill-${tone}`}>{children}</span>
  );
}

/** Fila «concepto … valor» de las tarjetas de importes y resúmenes. */
export function SummaryRow({
  label,
  children,
}: Readonly<{ label: ReactNode; children: ReactNode }>) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

const steps = ['Cargar', 'Revisar', 'Confirmar'];

export function PurchaseSteps({ current }: Readonly<{ current: number }>) {
  return (
    <ol className="purchase-steps" aria-label="Pasos">
      {steps.map((label, index) => (
        <li key={label} aria-current={index === current ? 'step' : undefined}>
          <b>{index + 1}</b> {label}
        </li>
      ))}
    </ol>
  );
}
