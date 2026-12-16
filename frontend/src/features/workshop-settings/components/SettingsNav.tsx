import { NavLink } from 'react-router';
import { useMe } from '../../auth/providers/session';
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
      show: can('settings.read'),
    },
    {
      to: '/configuracion/ordenes',
      label: 'Órdenes',
      show: can('settings.manage'),
    },
    {
      to: '/configuracion/horarios',
      label: 'Horarios y cupos',
      show: can('settings.manage'),
    },
    {
      to: '/empleados',
      label: 'Equipo y accesos',
      show: can('employees.read'),
    },
  ].filter((section) => section.show);
  if (sections.length < 2) return null;
  return (
    <nav className="settings-nav" aria-label="Secciones de configuración">
      {sections.map((section) => (
        <NavLink key={section.to} to={section.to} end>
          {section.label}
        </NavLink>
      ))}
    </nav>
  );
}
