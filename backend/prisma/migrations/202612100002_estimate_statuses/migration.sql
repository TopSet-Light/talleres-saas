-- TS-42 (1/2). Estados Aceptado y Rechazado del presupuesto. Va en una migración propia:
-- PostgreSQL no permite usar un valor nuevo de un enum en la misma transacción que lo crea,
-- y las restricciones que dependen de estos estados están en 202612100003_estimate_decisions.
BEGIN;

ALTER TYPE "EstimateStatus" ADD VALUE 'ACCEPTED';
ALTER TYPE "EstimateStatus" ADD VALUE 'REJECTED';

COMMIT;
