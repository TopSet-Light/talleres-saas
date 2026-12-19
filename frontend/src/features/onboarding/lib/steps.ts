import type { Me } from '../../auth/api/auth';
import { modules } from '../../../app/layouts/navigation';

/**
 * Un paso señala el primer destino visible de `targets` (atributo `data-tour`).
 * Si ninguno está visible, la tarjeta se muestra centrada.
 */
export type TourStep = {
  id: string;
  title: string;
  body: string;
  targets: string[];
};

type StepDefinition = TourStep & { permission?: string };

// En móvil los módulos viven en Menú: se señala esa pestaña como respaldo.
const MENU = 'mobile-mas';

const intro: StepDefinition[] = [
  {
    id: 'intake',
    permission: 'workOrders.open',
    title: 'Registrá cada ingreso',
    body: 'Cuando llega un vehículo, abrí la orden de trabajo desde acá. Podés buscar al cliente y su vehículo o cargarlos en el mismo paso.',
    targets: ['intake', 'intake-mobile'],
  },
  // Primero lo que está arriba a la derecha y después la barra lateral, en orden,
  // para que el foco no vaya y venga entre ambos lados.
  {
    id: 'search',
    permission: 'workOrders.read',
    title: 'Encontrá todo desde un solo lugar',
    body: 'Buscá por patente, cliente o número de orden sin entrar a cada módulo.',
    targets: ['search', 'mobile-buscar'],
  },
  {
    id: 'orders',
    permission: 'workOrders.read',
    title: 'Seguí el trabajo en el tablero',
    body: 'Cada orden aparece según su estado: recibido, en diagnóstico, en reparación o listo para entregar. Abrí una tarjeta para ver el detalle y avanzar el trabajo.',
    targets: ['nav-ordenes', 'mobile-ordenes'],
  },
];

const desktopModules: StepDefinition[] = [
  {
    id: 'agenda',
    permission: 'appointments.manage',
    title: 'Agenda de turnos',
    body: 'Reservá turnos y controlá la disponibilidad del taller día por día.',
    targets: ['nav-agenda', MENU],
  },
  {
    id: 'customers',
    permission: 'customers.read',
    title: 'Clientes y vehículos',
    body: 'Cada cliente tiene su ficha con vehículos, titularidad e historial. Debajo encontrás Vehículos para buscar por patente o VIN.',
    targets: ['nav-clientes', MENU],
  },
  {
    id: 'estimates',
    permission: 'estimates.manage',
    title: 'Presupuestos',
    body: 'Armá la cotización, compartila en PDF o por WhatsApp y, cuando el cliente la acepta, convertila en orden de trabajo.',
    targets: ['nav-presupuestos', MENU],
  },
  {
    id: 'billing',
    permission: 'pricing.manage',
    title: 'Liquidaciones y cobros',
    body: 'Registrá anticipos y pagos y controlá los saldos pendientes de cada orden.',
    targets: ['nav-liquidaciones', MENU],
  },
  {
    id: 'products',
    permission: 'products.read',
    title: 'Productos y stock',
    body: 'Mantené el catálogo de repuestos y revisá cada movimiento de stock.',
    targets: ['nav-productos', MENU],
  },
  {
    id: 'settings',
    permission: 'settings.manage',
    title: 'Dejá listo tu taller',
    body: 'Cargá los datos comerciales, el logo, los horarios y la numeración. Desde Equipo y accesos invitás a tus empleados.',
    targets: ['nav-configuracion', MENU],
  },
];

export const helpStep: TourStep = {
  id: 'help',
  title: 'Volvé cuando quieras',
  body: 'Este botón abre de nuevo el recorrido guiado, desde cualquier pantalla.',
  targets: ['help', 'help-mobile'],
};

export const skippedHelpStep: TourStep = {
  ...helpStep,
  title: 'Lo dejamos para después',
  body: 'Cuando quieras ver el recorrido guiado, tocá este botón de ayuda.',
};

const allowed = (me: Me) => (step: StepDefinition) =>
  !step.permission || me.permissions.includes(step.permission);

const strip = ({ id, title, body, targets }: StepDefinition): TourStep => ({
  id,
  title,
  body,
  targets,
});

function joinLabels(labels: string[]) {
  if (labels.length <= 1) return labels.join('');
  return `${labels.slice(0, -1).join(', ')} y ${labels.at(-1)}`;
}

/** Arma el recorrido según los permisos de la sesión y el tamaño de pantalla. */
export function buildTour(me: Me, desktop: boolean): TourStep[] {
  const steps = intro.filter(allowed(me)).map(strip);
  if (desktop) {
    steps.push(...desktopModules.filter(allowed(me)).map(strip));
  } else {
    const labels = modules
      .filter(
        ({ path, permission }) =>
          path !== '/ordenes' && me.permissions.includes(permission),
      )
      .map(({ label }) => label);
    if (labels.length > 0)
      steps.push({
        id: 'menu',
        title: 'Todos los módulos, en Menú',
        body: `Desde acá entrás a ${joinLabels(labels)}, además de tu perfil.`,
        targets: [MENU],
      });
  }
  steps.push(helpStep);
  return steps;
}
