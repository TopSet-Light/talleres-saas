BEGIN;

-- CreateEnum
CREATE TYPE "WorkOrderStatus" AS ENUM ('RECEIVED');

-- CreateTable
CREATE TABLE "orden_trabajo" (
    "id" UUID NOT NULL,
    "taller_id" UUID NOT NULL,
    "cliente_id" UUID NOT NULL,
    "vehiculo_id" UUID NOT NULL,
    "creada_por_id" UUID NOT NULL,
    "correlativo" INTEGER NOT NULL,
    "numero" VARCHAR(20) NOT NULL,
    "estado" "WorkOrderStatus" NOT NULL DEFAULT 'RECEIVED',
    "ingreso_at" TIMESTAMPTZ(3) NOT NULL,
    "mileage" INTEGER NOT NULL,
    "problema_informado" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orden_trabajo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "orden_trabajo_taller_id_vehiculo_id_idx" ON "orden_trabajo"("taller_id", "vehiculo_id");

-- CreateIndex
CREATE INDEX "orden_trabajo_taller_id_cliente_id_idx" ON "orden_trabajo"("taller_id", "cliente_id");

-- CreateIndex
CREATE INDEX "orden_trabajo_taller_id_creada_por_id_idx" ON "orden_trabajo"("taller_id", "creada_por_id");

-- CreateIndex
CREATE UNIQUE INDEX "orden_trabajo_taller_id_id_key" ON "orden_trabajo"("taller_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "orden_trabajo_taller_id_correlativo_key" ON "orden_trabajo"("taller_id", "correlativo");

-- CreateIndex
CREATE UNIQUE INDEX "orden_trabajo_taller_id_numero_key" ON "orden_trabajo"("taller_id", "numero");

-- AddForeignKey
ALTER TABLE "orden_trabajo" ADD CONSTRAINT "orden_trabajo_taller_id_fkey" FOREIGN KEY ("taller_id") REFERENCES "taller"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "orden_trabajo" ADD CONSTRAINT "orden_trabajo_taller_id_cliente_id_fkey" FOREIGN KEY ("taller_id", "cliente_id") REFERENCES "cliente"("taller_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "orden_trabajo" ADD CONSTRAINT "orden_trabajo_taller_id_vehiculo_id_fkey" FOREIGN KEY ("taller_id", "vehiculo_id") REFERENCES "vehiculo"("taller_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "orden_trabajo" ADD CONSTRAINT "orden_trabajo_taller_id_creada_por_id_fkey" FOREIGN KEY ("taller_id", "creada_por_id") REFERENCES "pertenencia"("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "orden_trabajo"
    ADD CONSTRAINT "orden_trabajo_correlativo_positivo" CHECK ("correlativo" > 0),
    ADD CONSTRAINT "orden_trabajo_mileage_no_negativo" CHECK ("mileage" >= 0),
    ADD CONSTRAINT "orden_trabajo_problema_requerido"
        CHECK ("problema_informado" ~ '[^[:space:]]' AND char_length("problema_informado") <= 2000);

COMMIT;
