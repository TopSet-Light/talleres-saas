import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import LogoutRounded from '@mui/icons-material/LogoutRounded';
import PersonOutlineRounded from '@mui/icons-material/PersonOutlineRounded';
import useMediaQuery from '@mui/material/useMediaQuery';
import { Link, Navigate } from 'react-router';
import { useMe } from '../../features/auth/providers/session';
import { modules } from '../layouts/navigation';

export function MorePage() {
  const me = useMe();
  const desktop = useMediaQuery('(min-width: 900px)');
  if (desktop) return <Navigate to="/" replace />;
  const rows = [
    {
      path: '/perfil',
      icon: PersonOutlineRounded,
      label: 'Mi perfil',
      description: 'Cuenta e inicio de sesión',
      permission: '',
    },
    ...modules.filter(
      ({ path, permission }) =>
        path !== '/ordenes' &&
        (path !== '/agenda' || me?.permissions.includes(permission)),
    ),
    {
      path: '/cerrar-sesion',
      icon: LogoutRounded,
      label: 'Cerrar sesión',
      description: 'Salir de esta cuenta',
      permission: '',
    },
  ];
  return (
    <main className="more-page">
      <h1>Menú</h1>
      <p>Accedé a los módulos del taller.</p>
      <ul className="more-modules" aria-label="Módulos del taller">
        {rows.map(({ path, icon: Icon, label, description, permission }) => {
          const enabled = !permission || me?.permissions.includes(permission);
          const content = (
            <>
              <span className="more-module-icon" aria-hidden="true">
                <Icon />
              </span>
              <span className="more-module-label">
                <strong>{label}</strong>
                <small>{description}</small>
              </span>
              {enabled && <ChevronRightRounded className="more-chevron" />}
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
    </main>
  );
}
