BEGIN;
-- AlterEnum
ALTER TYPE "AppointmentStatus" ADD VALUE 'RECEIVED';

-- AlterTable
ALTER TABLE "turno" ADD COLUMN     "orden_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "orden_trabajo_taller_id_id_cliente_id_vehiculo_id_key" ON "orden_trabajo"("taller_id", "id", "cliente_id", "vehiculo_id");

-- CreateIndex
CREATE UNIQUE INDEX "turno_taller_id_orden_id_cliente_id_vehiculo_id_key" ON "turno"("taller_id", "orden_id", "cliente_id", "vehiculo_id");

-- AddForeignKey
ALTER TABLE "turno" ADD CONSTRAINT "turno_taller_id_orden_id_cliente_id_vehiculo_id_fkey" FOREIGN KEY ("taller_id", "orden_id", "cliente_id", "vehiculo_id") REFERENCES "orden_trabajo"("taller_id", "id", "cliente_id", "vehiculo_id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- PostgreSQL permite usar el nuevo valor del enum después del commit.
ALTER TABLE turno ADD CONSTRAINT turno_ingreso_con_orden
    CHECK ((status::text = 'RECEIVED') = (orden_id IS NOT NULL));
COMMIT;
