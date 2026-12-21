import type { ReactNode } from 'react';
import {
  BackButton,
  type BackDestination,
} from '../../../shared/ui/BackButton';
import '../styles/agenda.css';

/**
 * Encabezado de Agenda según los tableros «Agenda» y «Detalle del turno» del
 * artifact «Tu taller, a fondo»: línea de contexto, título en mayúsculas con
 * la palabra final en celeste y la acción principal a la derecha.
 */
export function AgendaLayout({
  title,
  eyebrow,
  back,
  mobileBack,
  action,
  children,
}: Readonly<{
  /** Las partes con «agenda-title-rest» solo se ven en la PC. */
  title: ReactNode;
  eyebrow?: ReactNode;
  back: BackDestination;
  /** Solo en el celular: en la PC la barra lateral ya lleva a la sección. */
  mobileBack?: boolean;
  action?: ReactNode;
  children: ReactNode;
}>) {
  return (
    <main className="agenda">
      <header className="agenda-heading">
        <BackButton
          {...back}
          className={mobileBack ? 'agenda-mobile-only' : undefined}
        />
        <div className="agenda-title">
          {eyebrow && <p className="agenda-eyebrow">{eyebrow}</p>}
          <h1>{title}</h1>
        </div>
        {action}
      </header>
      {children}
    </main>
  );
}
