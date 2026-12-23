import type { ReactNode, Ref } from 'react';
import { BackButton, type BackDestination } from './BackButton';

/** Encabezado de los listados y las fichas: contexto, título y acciones. */
export function RecordHeading({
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
    <header className="record-heading">
      {back && <BackButton {...back} />}
      <div className="record-title">
        <p className="record-eyebrow">{eyebrow}</p>
        <h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
          {title}
          {title && accent && ' '}
          {accent && <span className="record-title-accent">{accent}</span>}
          <span className="record-title-accent record-title-dot" aria-hidden>
            .
          </span>
        </h1>
      </div>
      {children && <div className="record-heading-actions">{children}</div>}
    </header>
  );
}
