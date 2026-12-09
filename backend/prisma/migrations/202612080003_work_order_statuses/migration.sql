-- TS-36 (1/2). Estados operativos de la OT y tipos de línea. Va en una migración propia:
-- PostgreSQL no permite usar un valor nuevo de un enum en la misma transacción que lo crea,
-- y las restricciones que dependen de estos estados están en 202612080004_work_order_management.
BEGIN;

ALTER TYPE "WorkOrderStatus" ADD VALUE 'IN_DIAGNOSIS';
ALTER TYPE "WorkOrderStatus" ADD VALUE 'AWAITING_APPROVAL';
ALTER TYPE "WorkOrderStatus" ADD VALUE 'IN_REPAIR';
ALTER TYPE "WorkOrderStatus" ADD VALUE 'IN_TESTING';
ALTER TYPE "WorkOrderStatus" ADD VALUE 'READY_FOR_DELIVERY';
ALTER TYPE "WorkOrderStatus" ADD VALUE 'DELIVERED';
ALTER TYPE "WorkOrderStatus" ADD VALUE 'CANCELLED';

CREATE TYPE "WorkOrderItemType" AS ENUM ('SERVICE', 'PART');

COMMIT;
