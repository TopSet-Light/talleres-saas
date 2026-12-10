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

const confirmations: Partial<
  Record<WorkOrderStatus, 'finish' | 'deliver' | 'cancel'>
> = {
  READY_FOR_DELIVERY: 'finish',
  DELIVERED: 'deliver',
  CANCELLED: 'cancel',
};

export const statusConfirmation = (status: WorkOrderStatus) =>
  confirmations[status];

export function isClosed(status: WorkOrderStatus) {
  return status === 'DELIVERED' || status === 'CANCELLED';
}
