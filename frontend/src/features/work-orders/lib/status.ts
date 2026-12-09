import type { WorkOrderStatus } from '../api/work-orders';

export const statusLabels = {
  RECEIVED: 'Ingresado',
  IN_DIAGNOSIS: 'En diagnóstico',
  AWAITING_APPROVAL: 'Esperando aprobación',
  IN_REPAIR: 'En reparación',
  IN_TESTING: 'En pruebas',
  READY_FOR_DELIVERY: 'Listo para entregar',
  DELIVERED: 'Entregado',
  CANCELLED: 'Cancelado',
} satisfies Record<WorkOrderStatus, string>;

export const statuses = Object.keys(statusLabels) as WorkOrderStatus[];

export function isClosed(status: WorkOrderStatus) {
  return status === 'DELIVERED' || status === 'CANCELLED';
}
