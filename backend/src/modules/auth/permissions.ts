import type { Role } from '@prisma/client';

/**
 * Matriz de permisos de docs/decisiones/0001-acceso.md. Los roles no son
 * editables por el usuario: cambiar la matriz es un cambio de código revisado.
 * TS-19 aplica los permisos de empleados; los demás quedan definidos para los
 * módulos de negocio que los usen.
 */
export const PERMISSIONS = {
  'employees.read': ['OWNER'],
  'employees.invite': ['OWNER'],
  'employees.changeRole': ['OWNER'],
  'employees.deactivate': ['OWNER'],
  // AUTH-07 / CFG: datos comerciales, logo y numeración.
  'settings.read': ['OWNER'],
  'settings.manage': ['OWNER'],
  'appointments.manage': ['OWNER', 'RECEPTION'],
  'customers.read': ['OWNER', 'RECEPTION', 'MECHANIC'],
  'customers.write': ['OWNER', 'RECEPTION'],
  'workOrders.open': ['OWNER', 'RECEPTION'],
  'workOrders.read': ['OWNER', 'RECEPTION', 'MECHANIC'],
  'workOrders.diagnose': ['OWNER', 'RECEPTION', 'MECHANIC'],
  // TS-36: asignar mecánico, y aprobar, cancelar, entregar o reabrir una OT.
  'workOrders.assign': ['OWNER', 'RECEPTION'],
  'workOrders.manage': ['OWNER', 'RECEPTION'],
  'products.read': ['OWNER', 'RECEPTION', 'MECHANIC'],
  'inventory.read': ['OWNER', 'RECEPTION'],
  'inventory.receive': ['OWNER', 'RECEPTION'],
  'inventory.consume': ['OWNER', 'RECEPTION', 'MECHANIC'],
  'inventory.adjust': ['OWNER'],
  'inventory.allowNegative': ['OWNER'],
  'pricing.manage': ['OWNER', 'RECEPTION'],
  'estimates.manage': ['OWNER', 'RECEPTION'],
  'payments.register': ['OWNER', 'RECEPTION'],
  'payments.adjust': ['OWNER'],
  // HIS-04 · Consulta de cambios de precios y cobros (Administración → Auditoría).
  'audit.read': ['OWNER'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function hasPermission(role: Role, permission: Permission) {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export function permissionsFor(role: Role): Permission[] {
  return (Object.keys(PERMISSIONS) as Permission[]).filter((permission) =>
    hasPermission(role, permission),
  );
}
