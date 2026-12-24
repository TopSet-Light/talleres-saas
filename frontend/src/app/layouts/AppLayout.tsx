import { ProductLogo } from '../../shared/ui/ProductLogo';
import { useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import {
  SessionProvider,
  useSession,
} from '../../features/auth/providers/session';
import { GoogleFeedback } from '../../features/auth/components/GoogleAccess';
import { ROLE_LABELS, initials } from '../../shared/lib/format';
import HomeFilledIcon from '@mui/icons-material/HomeFilled';
import AssignmentOutlined from '@mui/icons-material/AssignmentOutlined';
import SearchRounded from '@mui/icons-material/SearchRounded';
import GridViewRounded from '@mui/icons-material/GridViewRounded';
import MenuOpenRounded from '@mui/icons-material/MenuOpenRounded';
import MenuRounded from '@mui/icons-material/MenuRounded';
import LogoutRounded from '@mui/icons-material/LogoutRounded';
import { NoticeProvider } from '../../shared/ui/Alert';
import { modules } from './navigation';
import { OnboardingProvider } from '../../features/onboarding/components/OnboardingProvider';
import { TourButton } from '../../features/onboarding/components/TourButton';
import '../../shared/ui/record-select.css';

const mobileLinks = [
  { path: '/', label: 'Inicio', icon: HomeFilledIcon },
  { path: '/ordenes', label: 'Órdenes', icon: AssignmentOutlined },
  { path: '/buscar', label: 'Buscar', icon: SearchRounded },
  { path: '/mas', label: 'Menú', icon: GridViewRounded },
];

function Header({
  collapsed,
  onToggle,
}: Readonly<{ collapsed: boolean; onToggle: () => void }>) {
  const { state } = useSession();
  const { pathname } = useLocation();
  const sidebarNav = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const nav = sidebarNav.current;
    if (!nav) return;

    function updateIndicator() {
      if (!nav) return;
      const active = nav.querySelector<HTMLAnchorElement>('a.active');
      if (!active || !active.offsetHeight) {
        nav.dataset.indicatorReady = 'false';
        return;
      }
      nav.style.setProperty('--sidebar-indicator-y', `${active.offsetTop}px`);
      nav.style.setProperty(
        '--sidebar-indicator-height',
        `${active.offsetHeight}px`,
      );
      nav.dataset.indicatorReady = 'true';
    }

    updateIndicator();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateIndicator);
    observer.observe(nav);
    const active = nav.querySelector('a.active');
    if (active) observer.observe(active);
    return () => observer.disconnect();
  }, [pathname, state, collapsed]);

  if (state.status !== 'authenticated') return null;
  const { me } = state;
  const orders = /^\/ordenes(?:\/|$)|^\/vehiculos\/[^/]+\/ingreso\/?$/.test(
    pathname,
  );
  const menu = pathname !== '/' && !orders && !/^\/buscar\/?$/.test(pathname);
  const toggleLabel = collapsed
    ? 'Expandir barra lateral'
    : 'Contraer barra lateral';
  return (
    <>
      <header className="home-mobile-bar" aria-label="Taller">
        <Link className="taller-brand" to="/">
          <ProductLogo />
          <span className="mobile-account-brand">{me.workshop.name}</span>
        </Link>
        <TourButton variant="mobile" />
      </header>
      <aside className="home-sidebar">
        <div className="sidebar-heading">
          <Link className="taller-brand" to="/">
            <ProductLogo />
          </Link>
          <button
            type="button"
            aria-label={toggleLabel}
            title={toggleLabel}
            aria-expanded={!collapsed}
            aria-controls="sidebar-nav"
            onClick={onToggle}
          >
            {collapsed ? <MenuRounded /> : <MenuOpenRounded />}
          </button>
        </div>
        <div className="home-sidebar-box">
          <strong>{me.workshop.name}</strong>
          <div>Sucursal única</div>
        </div>
        <nav
          ref={sidebarNav}
          id="sidebar-nav"
          aria-label="Operación"
          className="home-desktop-nav"
        >
          <small>Operación</small>
          <NavLink to="/" end aria-label="Inicio" title="Inicio">
            <HomeFilledIcon />
            <span>Inicio</span>
          </NavLink>
          {modules
            .filter(({ permission }) => me.permissions.includes(permission))
            .map(({ path, label, icon: Icon }) => (
              <NavLink
                key={path}
                to={path}
                data-tour={`nav${path.replaceAll('/', '-')}`}
                aria-label={label}
                title={label}
                className={({ isActive }) =>
                  (path === '/ordenes' && orders) ||
                  // Equipo y accesos es una sección de Configuración.
                  (path === '/configuracion' &&
                    /^\/empleados(?:\/|$)/.test(pathname)) ||
                  (isActive && !(path === '/vehiculos' && orders))
                    ? 'active'
                    : ''
                }
              >
                <Icon />
                <span>{label}</span>
              </NavLink>
            ))}
        </nav>
        <div className="home-sidebar-account">
          <TourButton variant="sidebar" />
          <Link
            className="workspace-profile"
            to="/perfil"
            title="Mi perfil"
            aria-label={me.user.name + ' · Mi perfil'}
          >
            <span className="workspace-avatar" aria-hidden="true">
              {initials(me.user.name)}
            </span>
            <span>
              <strong>{me.user.name}</strong>
              <small>{ROLE_LABELS[me.role]}</small>
            </span>
          </Link>
          <Link
            className="workspace-logout"
            to="/cerrar-sesion"
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
          >
            <LogoutRounded />
            <span>Cerrar sesión</span>
          </Link>
        </div>
      </aside>
      <nav className="home-mobile-nav" aria-label="Principal">
        {mobileLinks.map(({ path, label, icon: Icon }) => {
          const content = (
            <>
              <span className="mobile-nav-icon" aria-hidden="true">
                <Icon />
              </span>
              {label}
            </>
          );
          if (
            (path === '/ordenes' || path === '/buscar') &&
            !me.permissions.includes('workOrders.read')
          )
            return (
              <button
                key={path}
                type="button"
                data-tour={`mobile${path.replaceAll('/', '-')}`}
                disabled
              >
                {content}
              </button>
            );
          const selected =
            (path === '/ordenes' && orders) || (path === '/mas' && menu);
          return (
            <NavLink
              key={path}
              to={path}
              data-tour={`mobile${path.replaceAll('/', '-')}`}
              className={selected ? 'active' : undefined}
            >
              {content}
            </NavLink>
          );
        })}
      </nav>
    </>
  );
}

export function AppLayout() {
  return (
    <SessionProvider>
      <NoticeProvider>
        <LayoutContent />
      </NoticeProvider>
    </SessionProvider>
  );
}

function LayoutContent() {
  const { state } = useSession();
  const { pathname, search } = useLocation();
  const [navigation, setNavigation] = useState({
    pathname,
    previousPathname: '',
  });
  if (navigation.pathname !== pathname) {
    setNavigation({ pathname, previousPathname: navigation.pathname });
  }
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // Customers and vehicles already use the original view transitions.
    // The products module is being developed independently.
    const existingDirectory = /^\/(clientes|vehiculos)(?:\/|$)/i.test(pathname);
    const intake = /^\/vehiculos\/[^/]+\/ingreso\/?$/i.test(pathname);
    if (
      /^\/productos(?:\/|$)/i.test(pathname) ||
      (existingDirectory && !intake)
    )
      return;
    if (!window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches)
      return;
    const animation = content.current?.animate?.(
      [{ opacity: 0.75 }, { opacity: 1 }],
      { duration: 180, easing: 'ease-out' },
    );
    return () => animation?.cancel();
  }, [pathname]);
  const authenticated = state.status === 'authenticated';
  const [collapsed, setCollapsed] = useState(false);
  const customers =
    /^\/(agenda|configuracion(?:\/(?:horarios|ordenes))?|empleados|clientes|vehiculos|ordenes|presupuestos|productos|liquidaciones|buscar)(?:\/|$)/i.test(
      pathname,
    );
  return (
    <OnboardingProvider>
      <div
        className={
          authenticated
            ? `workspace-layout workspace-home${collapsed ? ' sidebar-collapsed' : ''}${customers ? ' workspace-customers' : ''}${pathname === '/' ? ' workspace-dashboard' : ''}`
            : undefined
        }
      >
        {authenticated && (
          <Header
            collapsed={collapsed}
            onToggle={() => setCollapsed((value) => !value)}
          />
        )}
        <div className="workspace-content" ref={content}>
          {authenticated &&
            pathname === '/' &&
            new URLSearchParams(search).has('google') && (
              <div className="account-feedback">
                <GoogleFeedback search={search} />
              </div>
            )}
          <Outlet context={navigation.previousPathname} />
        </div>
      </div>
    </OnboardingProvider>
  );
}
