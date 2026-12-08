BEGIN;

CREATE TYPE "VehiclePhotoStatus" AS ENUM ('PENDING', 'READY', 'DELETING');

ALTER TABLE "foto_vehiculo"
  ADD COLUMN "estado" "VehiclePhotoStatus" NOT NULL DEFAULT 'READY',
  ADD COLUMN "limpieza_desde" TIMESTAMPTZ(3),
  ADD CONSTRAINT "foto_vehiculo_limpieza_pendiente"
    CHECK (("estado" = 'READY') = ("limpieza_desde" IS NULL));

CREATE INDEX "foto_vehiculo_limpieza_desde_idx" ON "foto_vehiculo"("limpieza_desde");

COMMIT;
