import type { Role, WorkOrderStatus } from '@prisma/client';
import { hasPermission } from '../auth/permissions';

/**
 * TS-36 · Estados operativos de la OT y quién puede moverlos (decisión 0003).
 * El estado operativo es independiente del saldo y del estado de cobro.
 *
 * - `technical`: transiciones del trabajo en el taller. Las puede hacer cualquier rol con
 *   `workOrders.diagnose`, incluido el mecánico (sobre sus órdenes o las sin asignar).
 * - `management`: aprobación, cancelación, entrega y reapertura. Solo Dueño y Recepción
 *   (`workOrders.manage`).
 */
export type TransitionKind = 'technical' | 'management';

export const TRANSITIONS: Record<
  WorkOrderStatus,
  Partial<Record<WorkOrderStatus, TransitionKind>>
> = {
  RECEIVED: { IN_DIAGNOSIS: 'technical', CANCELLED: 'management' },
  IN_DIAGNOSIS: {
    IN_REPAIR: 'technical',
    AWAITING_APPROVAL: 'management',
    CANCELLED: 'management',
  },
  AWAITING_APPROVAL: {
    IN_REPAIR: 'management',
    IN_DIAGNOSIS: 'management',
    CANCELLED: 'management',
  },
  IN_REPAIR: {
    IN_TESTING: 'technical',
    READY_FOR_DELIVERY: 'technical',
    AWAITING_APPROVAL: 'management',
    CANCELLED: 'management',
  },
  IN_TESTING: {
    IN_REPAIR: 'technical',
    READY_FOR_DELIVERY: 'technical',
    CANCELLED: 'management',
  },
  // TS-38: se puede cancelar desde cualquier estado no final (p. ej., el cliente retira el auto).
  READY_FOR_DELIVERY: {
    DELIVERED: 'management',
    IN_REPAIR: 'management',
    CANCELLED: 'management',
  },
  DELIVERED: {},
  CANCELLED: {},
};

/** Estados finales: la orden ya no admite cambios operativos. */
export const CLOSED_STATUSES: readonly WorkOrderStatus[] = [
  'DELIVERED',
  'CANCELLED',
];

/** Estados que muestra el tablero por defecto (órdenes activas). */
export const ACTIVE_STATUSES: readonly WorkOrderStatus[] = (
  Object.keys(TRANSITIONS) as WorkOrderStatus[]
).filter((status) => !CLOSED_STATUSES.includes(status));

export function isClosed(status: WorkOrderStatus) {
  return CLOSED_STATUSES.includes(status);
}

/** Tipo de la transición, o `null` si desde ese estado no se puede pasar al otro. */
export function transitionKind(from: WorkOrderStatus, to: WorkOrderStatus) {
  return TRANSITIONS[from][to] ?? null;
}

export function canPerform(role: Role, kind: TransitionKind) {
  return kind === 'technical' || hasPermission(role, 'workOrders.manage');
}

/** Próximos estados que este rol puede elegir desde el estado actual (para el frontend). */
export function allowedTransitions(role: Role, from: WorkOrderStatus) {
  return (
    Object.entries(TRANSITIONS[from]) as [WorkOrderStatus, TransitionKind][]
  )
    .filter(([, kind]) => canPerform(role, kind))
    .map(([status]) => status);
}
