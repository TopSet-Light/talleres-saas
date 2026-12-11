BEGIN;

CREATE TYPE "PaymentAdjustmentType" AS ENUM ('REFUND', 'CORRECTION');

CREATE UNIQUE INDEX "cobro_ot_taller_id_orden_id_id_key" ON "cobro_ot" ("taller_id", "orden_id", "id");

CREATE TABLE "ajuste_cobro_ot" (
  "id" UUID NOT NULL,
  "taller_id" UUID NOT NULL,
  "orden_id" UUID NOT NULL,
  "cobro_id" UUID NOT NULL,
  "operacion_id" UUID NOT NULL,
  "creado_por_id" UUID NOT NULL,
  "tipo" "PaymentAdjustmentType" NOT NULL,
  "importe" DECIMAL(14, 2) NOT NULL CHECK (
    "importe" <> 'NaN'::numeric AND "importe" <> 0
    AND ("tipo" <> 'REFUND' OR "importe" < 0)
  ),
  "motivo" VARCHAR(500) NOT NULL CHECK (length(btrim("motivo")) > 0),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ajuste_cobro_ot_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ajuste_cobro_ot_taller_id_orden_id_cobro_id_fkey"
    FOREIGN KEY ("taller_id", "orden_id", "cobro_id")
    REFERENCES "cobro_ot" ("taller_id", "orden_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "ajuste_cobro_ot_taller_id_creado_por_id_fkey"
    FOREIGN KEY ("taller_id", "creado_por_id")
    REFERENCES "pertenencia" ("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "ajuste_cobro_ot_taller_id_orden_id_operacion_id_key"
  ON "ajuste_cobro_ot" ("taller_id", "orden_id", "operacion_id");
CREATE INDEX "ajuste_cobro_ot_taller_id_orden_id_cobro_id_idx"
  ON "ajuste_cobro_ot" ("taller_id", "orden_id", "cobro_id");

COMMIT;
