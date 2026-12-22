import type { ReactNode, Ref } from 'react';
import {
  BackButton,
  type BackDestination,
} from '../../../shared/ui/BackButton';

/** Encabezado de los tableros de Vehículos: contexto, título y acciones. */
export function VehicleHeading({
  title,
  accent,
  eyebrow,
  back,
  headingRef,
  children,
}: Readonly<{
  title?: string;
  /** Parte final del título, en celeste en la PC. */
  accent?: string;
  eyebrow: ReactNode;
  back?: BackDestination;
  headingRef?: Ref<HTMLHeadingElement>;
  children?: ReactNode;
}>) {
  return (
    <header className="vehicle-heading">
      {back && <BackButton {...back} />}
      <div className="vehicle-title">
        <p className="vehicle-eyebrow">{eyebrow}</p>
        <h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
          {title}
          {title && accent && ' '}
          {accent && <span className="vehicle-title-accent">{accent}</span>}
          <span className="vehicle-title-accent vehicle-title-dot" aria-hidden>
            .
          </span>
        </h1>
      </div>
      {children && <div className="vehicle-heading-actions">{children}</div>}
    </header>
  );
}
