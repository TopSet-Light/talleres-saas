import type { Prisma, WorkOrderStatus } from '@prisma/client';
import type { Access } from '../auth/access';
import { canAct, workOrderNotFound } from './work-order-view';

export type LockedOrder = {
  id: string;
  status: WorkOrderStatus;
  statusVersion: number;
  editVersion: number;
  mechanicId: string | null;
  vehicleId: string;
  receivedAt: Date;
};

/**
 * Bloquea la orden (FOR UPDATE) dentro de la transacción y la devuelve si el usuario puede
 * actuar sobre ella. Una orden de otro taller o de otro mecánico responde 404.
 */
export async function lockWorkOrder(
  tx: Prisma.TransactionClient,
  access: Access,
  id: string,
): Promise<LockedOrder> {
  const [order] = await tx.$queryRaw<LockedOrder[]>`
    SELECT id, estado::text AS status, version_estado AS "statusVersion", mecanico_id AS "mechanicId",
           version_edicion AS "editVersion", vehiculo_id AS "vehicleId", ingreso_at AS "receivedAt"
    FROM orden_trabajo
    WHERE taller_id = ${access.workshopId}::uuid AND id = ${id}::uuid FOR UPDATE`;
  if (!order || !canAct(access, order.mechanicId)) throw workOrderNotFound();
  return order;
}
