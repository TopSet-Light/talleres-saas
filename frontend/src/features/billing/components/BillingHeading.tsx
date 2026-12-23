import type { ReactNode } from 'react';
import {
  BackButton,
  type BackDestination,
} from '../../../shared/ui/BackButton';

/** Encabezado de Cobros: contexto, título en mayúsculas y las acciones. */
export function BillingHeading({
  title,
  accent,
  detail,
  back,
  children,
}: Readonly<{
  title: string;
  /** Parte final del título, en celeste en la PC. */
  accent?: string;
  /** Sobre el título en la PC; debajo en el celular. */
  detail?: string;
  back?: BackDestination;
  children?: ReactNode;
}>) {
  return (
    <header className="billing-heading">
      {back && <BackButton {...back} />}
      <div className="billing-title">
        {detail && <p>{detail}</p>}
        <h1>
          {title}
          {accent && <span className="billing-title-accent">{accent}</span>}
          <span className="billing-title-accent billing-title-dot" aria-hidden>
            .
          </span>
        </h1>
      </div>
      {children && <div className="billing-heading-actions">{children}</div>}
    </header>
  );
}
