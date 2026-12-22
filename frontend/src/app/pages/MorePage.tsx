import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import LogoutRounded from '@mui/icons-material/LogoutRounded';
import useMediaQuery from '@mui/material/useMediaQuery';
import type { ComponentType } from 'react';
import { Link, Navigate } from 'react-router';
import { useMe } from '../../features/auth/providers/session';
import { ROLE_LABELS, initials } from '../../shared/lib/format';
import { modules } from '../layouts/navigation';

type Row = Readonly<{
  path: string;
  icon: ComponentType;
  label: string;
  description: string;
  permission: string;
}>;

/** En el celular Configuración resume todo lo que agrupa en el escritorio. */
const descriptions: Record<string, string> = {
  '/configuracion': 'Taller, horarios, órdenes, equipo y accesos',
};

function ModuleList({
  label,
  rows,
  permissions,
}: Readonly<{ label: string; rows: Row[]; permissions: string[] }>) {
  const id = `menu-${label.toLowerCase()}`;
  return (
    <section className="more-group" aria-labelledby={id}>
      <h2 id={id}>{label}</h2>
      <ul className="more-modules" aria-labelledby={id}>
        {rows.map(({ path, icon: Icon, label, description, permission }) => {
          const enabled = permissions.includes(permission);
          const content = (
            <>
              <span className="more-module-icon" aria-hidden="true">
                <Icon />
              </span>
              <span className="more-module-label">
                <strong>{label}</strong>
                <small>{descriptions[path] ?? description}</small>
              </span>
              {enabled ? (
                <ChevronRightRounded
                  className="more-chevron"
                  aria-hidden="true"
                />
              ) : (
                <span className="more-locked">Sin permiso</span>
              )}
            </>
          );
          return (
            <li key={path}>
              {enabled ? (
                <Link className="more-module" to={path}>
                  {content}
                </Link>
              ) : (
                <div className="more-module" aria-disabled="true">
                  {content}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function MorePage() {
  const me = useMe();
  const desktop = useMediaQuery('(min-width: 900px)');
  if (desktop) return <Navigate to="/" replace />;
  if (!me) return null;
  // Inicio y Órdenes viven en la barra inferior; Agenda solo aparece con permiso.
  const visible = modules.filter(
    ({ path, permission }) =>
      path !== '/ordenes' &&
      (path !== '/agenda' || me.permissions.includes(permission)),
  );
  const operation = visible.filter(({ path }) => path !== '/configuracion');
  const workshop = visible.filter(({ path }) => path === '/configuracion');
  return (
    <main className="more-page">
      <h1>Menú</h1>
      <p>{me.workshop.name} · Sucursal única</p>
      <Link className="more-profile" to="/perfil">
        <span className="more-avatar" aria-hidden="true">
          {initials(me.user.name)}
        </span>
        <span className="more-module-label">
          <strong>{me.user.name}</strong>
          <small>{ROLE_LABELS[me.role]} · Mi perfil y sesión</small>
        </span>
        <ChevronRightRounded className="more-chevron" aria-hidden="true" />
      </Link>
      <ModuleList
        label="Operación"
        rows={operation}
        permissions={me.permissions}
      />
      <ModuleList label="Taller" rows={workshop} permissions={me.permissions} />
      <Link className="more-module more-logout" to="/cerrar-sesion">
        <span className="more-module-icon" aria-hidden="true">
          <LogoutRounded />
        </span>
        <span className="more-module-label">
          <strong>Cerrar sesión</strong>
          <small>Salir de esta cuenta</small>
        </span>
      </Link>
    </main>
  );
}
