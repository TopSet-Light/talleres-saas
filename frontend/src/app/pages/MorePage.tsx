import { Link } from 'react-router';
import { useMe } from '../../features/auth/providers/session';
import { MenuIcon } from '../layouts/MenuIcon';

const modules = [
  ['car', 'Vehículos', 'Patentes, titularidad e historial'],
  ['document', 'Presupuestos', 'Cotizaciones y conversiones a OT'],
  ['$', 'Liquidaciones y cobros', 'Anticipos, pagos y saldos'],
  ['box', 'Productos y stock', 'Catálogo y movimientos'],
];

function ModuleLabel({
  icon,
  title,
  description,
}: Readonly<{
  icon: string;
  title: string;
  description: string;
}>) {
  return (
    <>
      <MenuIcon name={icon} className="more-module-icon" />
      <span className="more-module-label">
        <strong>{title}</strong>
        <small>{description}</small>
      </span>
      <span className="more-chevron" aria-hidden="true">
        ›
      </span>
    </>
  );
}

export function MorePage() {
  const me = useMe();
  const canReadCustomers = me?.permissions.includes('customers.read');
  const estimates = me?.permissions.includes('estimates.manage');
  const modulePaths: Record<string, string | undefined> = {
    car: canReadCustomers ? '/vehiculos' : undefined,
    document: estimates ? '/presupuestos' : undefined,
    box: me?.permissions.includes('products.read') ? '/productos' : undefined,
    $: me?.permissions.includes('pricing.manage')
      ? '/liquidaciones'
      : undefined,
  };
  const settings = (
    <ModuleLabel
      icon="⚙"
      title="Configuración"
      description="Solo Dueño / Administrador"
    />
  );

  return (
    <main className="more-page">
      <h1>Menú</h1>
      <p>Accedé a los módulos del taller.</p>
      <ul className="more-modules" aria-label="Módulos del taller">
        <li>
          <Link className="more-module" to="/perfil">
            <ModuleLabel
              icon="person"
              title="Mi perfil"
              description="Cuenta e inicio de sesión"
            />
          </Link>
        </li>
        <li>
          {canReadCustomers ? (
            <Link className="more-module" to="/clientes">
              <ModuleLabel
                icon="person"
                title="Clientes"
                description="Personas y empresas"
              />
            </Link>
          ) : (
            <div className="more-module" aria-disabled="true">
              <ModuleLabel
                icon="person"
                title="Clientes"
                description="Personas y empresas"
              />
            </div>
          )}
        </li>
        {me?.permissions.includes('appointments.manage') && (
          <li>
            <Link className="more-module" to="/agenda">
              <ModuleLabel
                icon="▦"
                title="Agenda"
                description="Turnos y disponibilidad"
              />
            </Link>
          </li>
        )}
        {modules.map(([icon, title, description]) => {
          const path = modulePaths[icon];
          const label = (
            <ModuleLabel icon={icon} title={title} description={description} />
          );
          return (
            <li key={title}>
              {path ? (
                <Link className="more-module" to={path}>
                  {label}
                </Link>
              ) : (
                <div className="more-module" aria-disabled="true">
                  {label}
                </div>
              )}
            </li>
          );
        })}
        <li>
          {me?.permissions.includes('settings.read') ? (
            <Link className="more-module" to="/configuracion">
              {settings}
            </Link>
          ) : (
            <div className="more-module" aria-disabled="true">
              {settings}
            </div>
          )}
        </li>
      </ul>
    </main>
  );
}
