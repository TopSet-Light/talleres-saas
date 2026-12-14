import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import {
  SessionProvider,
  useSession,
} from '../../features/auth/providers/session';
import { GoogleFeedback } from '../../features/auth/components/GoogleAccess';
import { ROLE_LABELS } from '../../shared/lib/format';
import { MenuIcon } from './MenuIcon';

const modules = [
  ['▦', 'Agenda', 'appointments.manage'],
  ['▤', 'Órdenes de trabajo', 'workOrders.read'],
  ['person', 'Clientes', 'customers.read'],
  ['car', 'Vehículos', 'customers.read'],
  ['document', 'Presupuestos', 'estimates.manage'],
  ['$', 'Liquidaciones y cobros', 'pricing.manage'],
  ['box', 'Productos y stock', 'products.read'],
];

const modulePaths: Record<string, string> = {
  '▦': '/agenda',
  '▤': '/ordenes',
  person: '/clientes',
  car: '/vehiculos',
  document: '/presupuestos',
  box: '/productos',
  $: '/liquidaciones',
};

function Header({
  home,
  showAccount,
  customers,
}: Readonly<{
  home: boolean;
  showAccount: boolean;
  customers: boolean;
}>) {
  const { state } = useSession();
  const { pathname } = useLocation();
  const dashboard = pathname === '/';
  const showModuleIcons = customers || dashboard;
  const orders = /^\/ordenes(?:\/|$)|^\/vehiculos\/[^/]+\/ingreso\/?$/.test(
    pathname,
  );
  const searching = /^\/buscar\/?$/.test(pathname);
  const [accountOpen, setAccountOpen] = useState(false);
  const me = state.status === 'authenticated' ? state.me : null;

  const logoutButton = (
    <Link className="workspace-logout" to="/cerrar-sesion">
      Cerrar sesión
    </Link>
  );
  const accountActions = me && (
    <>
      <Link className="workspace-profile" to="/perfil">
        <strong>{me.user.name}</strong>
        <span className="visually-hidden"> · Mi perfil</span>
      </Link>
      <div>{ROLE_LABELS[me.role]}</div>
    </>
  );
  const settingsLink = me?.permissions.includes('settings.read') && (
    <NavLink to="/configuracion">
      <MenuIcon name="⚙" /> Configuración
    </NavLink>
  );

  if (home && me) {
    return (
      <>
        <header className="home-mobile-bar">
          <span className="taller-brand">
            <span className="taller-symbol" aria-hidden="true">
              T
            </span>
            {showAccount || showModuleIcons ? (
              <span className="mobile-account-brand">
                Tsgarage<small>{me.workshop.name}</small>
              </span>
            ) : (
              me.workshop.name
            )}
          </span>
          {showModuleIcons ? (
            <div className="customer-mobile-account">
              <Link className="home-role" to="/perfil">
                {ROLE_LABELS[me.role]}
              </Link>
              {logoutButton}
            </div>
          ) : (
            <details
              className="home-mobile-account"
              onToggle={(event) => setAccountOpen(event.currentTarget.open)}
            >
              <summary className="home-role">{ROLE_LABELS[me.role]}</summary>
              {accountOpen && (
                <div className="home-mobile-account-panel">
                  <div className="home-account-details">{accountActions}</div>
                  {logoutButton}
                </div>
              )}
            </details>
          )}
        </header>
        <aside className="home-sidebar">
          <NavLink to="/" className="taller-brand">
            <span className="taller-symbol" aria-hidden="true">
              T
            </span>
            <span className="home-brand-name">
              Tsgarage<small>Espacio de trabajo</small>
            </span>
          </NavLink>
          <div className="home-sidebar-box">
            <strong>{me.workshop.name}</strong>
            <div>Sucursal única</div>
          </div>
          <nav aria-label="Operación" className="home-desktop-nav">
            <small>Operación</small>
            <NavLink to="/" end>
              <MenuIcon name="⌂" /> Inicio
            </NavLink>
            {modules
              .filter(([, , permission]) => me.permissions.includes(permission))
              .map(([icon, label]) =>
                modulePaths[icon] ? (
                  <NavLink
                    to={modulePaths[icon]}
                    className={icon === '▤' && orders ? 'active' : undefined}
                    key={label}
                  >
                    <MenuIcon name={icon} customers={showModuleIcons} />
                    {label}
                  </NavLink>
                ) : (
                  <span
                    className="home-unavailable"
                    aria-disabled="true"
                    key={label}
                  >
                    <MenuIcon name={icon} customers={showModuleIcons} />
                    {label}
                  </span>
                ),
              )}
            {settingsLink}
          </nav>
          <div className="home-sidebar-account">
            <div className="home-sidebar-box">{accountActions}</div>
            {logoutButton}
          </div>
        </aside>
        <nav className="home-mobile-nav" aria-label="Principal">
          <NavLink to="/" end>
            <MenuIcon className="mobile-nav-icon" name="home" />
            Inicio
          </NavLink>
          {me.permissions.includes('workOrders.read') ? (
            <NavLink to="/ordenes" className={orders ? 'active' : undefined}>
              <MenuIcon className="mobile-nav-icon" name="orders" />
              Órdenes
            </NavLink>
          ) : (
            <button type="button" disabled>
              <MenuIcon className="mobile-nav-icon" name="orders" />
              Órdenes
            </button>
          )}
          {me.permissions.includes('workOrders.read') ? (
            <NavLink to="/buscar">
              <MenuIcon className="mobile-nav-icon" name="search" />
              Buscar
            </NavLink>
          ) : (
            <button type="button" disabled>
              <MenuIcon className="mobile-nav-icon" name="search" />
              Buscar
            </button>
          )}
          <NavLink
            to="/mas"
            end
            className={
              showAccount || (customers && !orders && !searching)
                ? 'account-nav-active'
                : undefined
            }
          >
            <MenuIcon className="mobile-nav-icon" name="menu" />
            Menú
          </NavLink>
        </nav>
      </>
    );
  }

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <NavLink to="/" className="taller-brand">
          <span className="taller-symbol" aria-hidden="true">
            T
          </span>
          {me?.workshop.name ?? 'Taller'}
        </NavLink>
        {me && (
          <>
            <nav aria-label="Principal">
              <NavLink to="/" end>
                Inicio
              </NavLink>
              {settingsLink}
            </nav>
            <div className="account">
              <Link className="workspace-profile" to="/perfil">
                Mi perfil
              </Link>
              {logoutButton}
            </div>
          </>
        )}
      </div>
    </header>
  );
}

export function AppLayout() {
  return (
    <SessionProvider>
      <LayoutContent />
    </SessionProvider>
  );
}

function LayoutContent() {
  const { state } = useSession();
  const { pathname, search } = useLocation();
  const authenticated = state.status === 'authenticated';
  const showAccount = /^\/(perfil|cerrar-sesion)\/?$/i.test(pathname);
  const customers =
    /^\/(agenda|configuracion\/(?:horarios|ordenes)|clientes|vehiculos|ordenes|presupuestos|productos|liquidaciones|buscar)(?:\/|$)/i.test(
      pathname,
    );
  const home =
    customers ||
    showAccount ||
    pathname === '/' ||
    /^\/(mas|configuracion)\/?$/i.test(pathname);
  return (
    <div
      className={
        authenticated
          ? `workspace-layout${home ? ' workspace-home' : ''}${customers ? ' workspace-customers' : ''}${pathname === '/' ? ' workspace-dashboard' : ''}`
          : undefined
      }
    >
      {authenticated && (
        <Header home={home} showAccount={showAccount} customers={customers} />
      )}
      <div className="workspace-content">
        {authenticated &&
          pathname === '/' &&
          new URLSearchParams(search).has('google') && (
            <div className="account-feedback">
              <GoogleFeedback search={search} />
            </div>
          )}
        <Outlet />
      </div>
    </div>
  );
}
