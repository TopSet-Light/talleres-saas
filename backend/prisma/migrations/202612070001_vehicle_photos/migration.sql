BEGIN;

CREATE TABLE "foto_vehiculo" (
  "id" UUID NOT NULL,
  "taller_id" UUID NOT NULL,
  "vehiculo_id" UUID NOT NULL,
  "clave_objeto" VARCHAR(200) NOT NULL,
  "tipo_contenido" VARCHAR(20) NOT NULL,
  "bytes" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "foto_vehiculo_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "foto_vehiculo_bytes_validos" CHECK ("bytes" BETWEEN 1 AND 2097152),
  CONSTRAINT "foto_vehiculo_tipo_valido" CHECK ("tipo_contenido" IN ('image/jpeg', 'image/png', 'image/webp')),
  CONSTRAINT "foto_vehiculo_taller_id_vehiculo_id_fkey"
    FOREIGN KEY ("taller_id", "vehiculo_id") REFERENCES "vehiculo"("taller_id", "id")
    ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX "foto_vehiculo_clave_objeto_key" ON "foto_vehiculo"("clave_objeto");
CREATE INDEX "foto_vehiculo_taller_id_vehiculo_id_created_at_id_idx"
  ON "foto_vehiculo"("taller_id", "vehiculo_id", "created_at", "id");

COMMIT;
