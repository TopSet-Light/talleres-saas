import { NavLink, useOutletContext } from 'react-router';
import { useMe } from '../../auth/providers/session';
import { useAnimatedSelection } from '../../../shared/ui/useAnimatedSelection';
import '../styles/settings-nav.css';

/**
 * Secciones de Configuración. Las mismas pestañas aparecen en datos del taller, órdenes y
 * horarios para moverse entre ellas sin volver al inicio. Cada destino exige su permiso.
 */
export function SettingsNav() {
  const me = useMe();
  const can = (permission: string) => !!me?.permissions.includes(permission);
  const sections = [
    {
      to: '/configuracion',
      label: 'Datos del taller',
      mobileLabel: 'Taller',
      show: can('settings.read'),
    },
    {
      to: '/configuracion/ordenes',
      label: 'Órdenes',
      mobileLabel: 'Órdenes',
      show: can('settings.manage'),
    },
    {
      to: '/configuracion/horarios',
      label: 'Horarios y cupos',
      mobileLabel: 'Horarios',
      show: can('settings.manage'),
    },
    {
      to: '/empleados',
      label: 'Equipo y accesos',
      mobileLabel: 'Equipo',
      show: can('employees.read'),
    },
  ].filter((section) => section.show);
  const previousPathname = useOutletContext<string>();
  const previousSection = sections.find(({ to }) => to === previousPathname);
  const selection = useAnimatedSelection<HTMLElement>(
    previousSection ? `a[href="${previousSection.to}"]` : undefined,
  );
  if (sections.length < 2) return null;
  return (
    <nav
      ref={selection}
      className="settings-nav animated-selection"
      aria-label="Secciones de configuración"
    >
      {sections.map((section) => (
        <NavLink
          key={section.to}
          to={section.to}
          end
          aria-label={section.label}
        >
          <span className="settings-nav-full">{section.label}</span>
          <span className="settings-nav-short" aria-hidden="true">
            {section.mobileLabel}
          </span>
        </NavLink>
      ))}
    </nav>
  );
}
