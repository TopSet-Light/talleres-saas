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

export const optionalStatuses: WorkOrderStatus[] = ACTIVE_STATUSES.filter(
  (s) => s !== 'RECEIVED',
);

// Solo se saltan etapas desactivadas. Aprobación sigue siendo una decisión de gestión.
function destinations(
  from: WorkOrderStatus,
  disabled: readonly WorkOrderStatus[],
) {
  const targets = { ...TRANSITIONS[from] };
  if (!disabled.length || isClosed(from)) return targets;
  for (const status of disabled) delete targets[status];
  const next = (...steps: WorkOrderStatus[]) =>
    steps.find((s) => !disabled.includes(s))!;
  const finish = next('READY_FOR_DELIVERY', 'DELIVERED');
  const repair = next('IN_REPAIR', 'IN_TESTING', finish);
  if (from === 'RECEIVED' && disabled.includes('IN_DIAGNOSIS')) {
    targets[repair] = 'technical';
    if (!disabled.includes('AWAITING_APPROVAL'))
      targets.AWAITING_APPROVAL = 'management';
  }
  if (from === 'IN_DIAGNOSIS' || from === 'AWAITING_APPROVAL') {
    targets[repair] = from === 'AWAITING_APPROVAL' ? 'management' : 'technical';
  }
  if (from === 'IN_REPAIR' || from === 'IN_TESTING')
    targets[finish] = 'technical';
  if (from === 'READY_FOR_DELIVERY' && disabled.includes('IN_REPAIR')) {
    targets[next('IN_TESTING', 'IN_DIAGNOSIS', 'RECEIVED')] = 'management';
  }
  if (targets.DELIVERED) targets.DELIVERED = 'management';
  return targets;
}

/** Tipo de la transición, o `null` si desde ese estado no se puede pasar al otro. */
export function transitionKind(
  from: WorkOrderStatus,
  to: WorkOrderStatus,
  disabled: readonly WorkOrderStatus[] = [],
) {
  return destinations(from, disabled)[to] ?? null;
}

export function canPerform(role: Role, kind: TransitionKind) {
  return kind === 'technical' || hasPermission(role, 'workOrders.manage');
}

/** Próximos estados que este rol puede elegir desde el estado actual (para el frontend). */
export function allowedTransitions(
  role: Role,
  from: WorkOrderStatus,
  disabled: readonly WorkOrderStatus[] = [],
) {
  return (
    Object.entries(destinations(from, disabled)) as [
      WorkOrderStatus,
      TransitionKind,
    ][]
  )
    .filter(([, kind]) => canPerform(role, kind))
    .map(([status]) => status);
}
