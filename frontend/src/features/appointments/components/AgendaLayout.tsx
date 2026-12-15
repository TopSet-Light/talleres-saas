import { Link } from 'react-router';
import type { ReactNode } from 'react';
import { useMe } from '../../auth/providers/session';
import '../styles/agenda.css';

export function AgendaLayout({
  title,
  subtitle,
  back,
  action,
  children,
}: Readonly<{
  title: string;
  subtitle: string;
  back: string;
  action?: ReactNode;
  children: ReactNode;
}>) {
  const me = useMe();
  return (
    <>
      <div className="home-toolbar agenda-toolbar">
        <p>
          {me?.workshop.name} / Recepción
          {' / '}
          {title}
        </p>
        <Link className="home-search" to="/buscar">
          ⌕ Buscar patente, cliente u OT
        </Link>
      </div>
      <main className="agenda">
        <Link className="agenda-mobile" to={back}>
          ‹ {back === '/mas' ? 'Menú' : 'Agenda'}
        </Link>
        <div className="agenda-row">
          <div>
            <span className="agenda-desktop eyebrow">RECEPCIÓN</span>
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </div>
          <div className="agenda-desktop">
            {action ?? (
              <Link className="button-link" to={back}>
                ‹ Volver a Agenda
              </Link>
            )}
          </div>
        </div>
        {children}
      </main>
    </>
  );
}
