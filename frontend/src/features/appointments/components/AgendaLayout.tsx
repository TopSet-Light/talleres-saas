import { Link } from 'react-router';
import type { ReactNode } from 'react';
import { useMe } from '../../auth/providers/session';
import { BackButton } from '../../../shared/ui/BackButton';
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
        <div className="agenda-row">
          <div className="heading-with-back">
            <BackButton
              className="agenda-mobile"
              to={back}
              label={back === '/mas' ? 'Volver al menú' : 'Volver a Agenda'}
            />
            <div>
              <span className="agenda-desktop eyebrow">RECEPCIÓN</span>
              <h1>{title}</h1>
              <p>{subtitle}</p>
            </div>
          </div>
          <div className="agenda-desktop">
            {action ?? <BackButton to={back} label="Volver a Agenda" />}
          </div>
        </div>
        {children}
      </main>
    </>
  );
}
