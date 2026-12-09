-- TS-38 · Datos de recepción de la OT (OT-09, OT-11) y fotos vinculadas a la orden (OT-10).
BEGIN;

-- CreateEnum
CREATE TYPE "FuelLevel" AS ENUM ('EMPTY', 'QUARTER', 'HALF', 'THREE_QUARTERS', 'FULL');

-- AlterTable
ALTER TABLE "foto_vehiculo" ADD COLUMN     "orden_trabajo_id" UUID;

-- AlterTable
ALTER TABLE "orden_trabajo" ADD COLUMN     "combustible" "FuelLevel",
ADD COLUMN     "danios_accesorios" VARCHAR(1000),
ADD COLUMN     "entrega_estimada_at" TIMESTAMPTZ(3),
ADD COLUMN     "pertenencias" VARCHAR(1000),
ADD COLUMN     "recepcion_actualizada_at" TIMESTAMPTZ(3),
ADD COLUMN     "recepcion_por_id" UUID;

-- CreateIndex
CREATE INDEX "foto_vehiculo_taller_id_orden_trabajo_id_created_at_id_idx" ON "foto_vehiculo"("taller_id", "orden_trabajo_id", "created_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "orden_trabajo_taller_id_id_vehiculo_id_key" ON "orden_trabajo"("taller_id", "id", "vehiculo_id");

-- AddForeignKey
ALTER TABLE "orden_trabajo" ADD CONSTRAINT "orden_trabajo_taller_id_recepcion_por_id_fkey" FOREIGN KEY ("taller_id", "recepcion_por_id") REFERENCES "pertenencia"("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "foto_vehiculo" ADD CONSTRAINT "foto_vehiculo_taller_id_orden_trabajo_id_vehiculo_id_fkey" FOREIGN KEY ("taller_id", "orden_trabajo_id", "vehiculo_id") REFERENCES "orden_trabajo"("taller_id", "id", "vehiculo_id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Textos del checklist: sin cadenas vacías (la API guarda null si no hay dato).
ALTER TABLE "orden_trabajo"
  ADD CONSTRAINT "orden_trabajo_danios_no_vacio" CHECK ("danios_accesorios" IS NULL OR btrim("danios_accesorios") <> ''),
  ADD CONSTRAINT "orden_trabajo_pertenencias_no_vacio" CHECK ("pertenencias" IS NULL OR btrim("pertenencias") <> ''),
  -- La entrega estimada no puede ser anterior al ingreso.
  ADD CONSTRAINT "orden_trabajo_entrega_estimada_valida" CHECK ("entrega_estimada_at" IS NULL OR "entrega_estimada_at" >= "ingreso_at"),
  -- Autor y fecha de los datos de recepción se registran juntos.
  ADD CONSTRAINT "orden_trabajo_recepcion_autor" CHECK (("recepcion_por_id" IS NULL) = ("recepcion_actualizada_at" IS NULL));

COMMIT;
