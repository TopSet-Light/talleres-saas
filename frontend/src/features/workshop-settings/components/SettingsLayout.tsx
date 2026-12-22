import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useMe } from '../../auth/providers/session';
import { BackButton } from '../../../shared/ui/BackButton';
import { SettingsNav } from './SettingsNav';
import '../styles/settings-layout.css';

type Back = { to: string; label: string; state?: unknown };

/**
 * Estructura común de las pantallas de Configuración: barra superior con la ruta y el buscador
 * (escritorio), regreso al menú (celular), título de la sección y pestañas. Así datos del
 * taller, órdenes y horarios se ven y se recorren igual.
 */
export function SettingsLayout({
  section,
  description,
  back,
  action,
  className,
  children,
}: Readonly<{
  section: string;
  description: string;
  /** Regreso explícito (por ejemplo, al tablero de órdenes). Sin él, en celular se vuelve al menú. */
  back?: Back;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}>) {
  const me = useMe();
  return (
    <>
      <div className="home-toolbar settings-toolbar">
        <p>
          {me?.workshop.name} <span aria-hidden="true">/</span>{' '}
          <Link to="/configuracion">Configuración</Link>{' '}
          <span aria-hidden="true">/</span> {section}
        </p>
        <Link className="home-search" to="/buscar">
          <span aria-hidden="true">⌕</span> Buscar patente, cliente u OT
        </Link>
      </div>
      <main className={`settings-page${className ? ` ${className}` : ''}`}>
        <header className="settings-heading">
          <div className="heading-with-back">
            {back ? (
              <BackButton to={back.to} state={back.state} label={back.label} />
            ) : (
              <BackButton
                className="settings-mobile-only"
                to="/mas"
                label="Volver al menú"
              />
            )}
            <div>
              <span className="settings-eyebrow">Configuración</span>
              <h1>{section}</h1>
              <p>{description}</p>
            </div>
          </div>
          {action && <div className="settings-heading-action">{action}</div>}
        </header>
        <SettingsNav />
        {children}
      </main>
    </>
  );
}
