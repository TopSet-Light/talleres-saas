BEGIN;

INSERT INTO "numeracion_taller" ("taller_id", "tipo", "prefijo", "proximo")
SELECT "id", 'SETTLEMENT'::"DocumentKind", 'LIQ-', 1 FROM "taller"
ON CONFLICT ("taller_id", "tipo") DO NOTHING;

CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'TRANSFER');
CREATE TYPE "PaymentType" AS ENUM ('ADVANCE', 'PAYMENT');

CREATE UNIQUE INDEX "item_ot_taller_id_orden_id_id_key" ON "item_ot" ("taller_id", "orden_id", "id");

CREATE TABLE "liquidacion" (
  "id" UUID NOT NULL,
  "taller_id" UUID NOT NULL,
  "orden_id" UUID NOT NULL,
  "creada_por_id" UUID NOT NULL,
  "correlativo" INTEGER NOT NULL CHECK ("correlativo" > 0),
  "numero" VARCHAR(20) NOT NULL,
  "total" DECIMAL(14, 2) NOT NULL CHECK ("total" >= 0 AND "total" <> 'NaN'::numeric),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "liquidacion_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "liquidacion_taller_id_orden_id_fkey" FOREIGN KEY ("taller_id", "orden_id")
    REFERENCES "orden_trabajo" ("taller_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "liquidacion_taller_id_creada_por_id_fkey" FOREIGN KEY ("taller_id", "creada_por_id")
    REFERENCES "pertenencia" ("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "liquidacion_taller_id_orden_id_key" ON "liquidacion" ("taller_id", "orden_id");
CREATE UNIQUE INDEX "liquidacion_taller_id_correlativo_key" ON "liquidacion" ("taller_id", "correlativo");
CREATE UNIQUE INDEX "liquidacion_taller_id_numero_key" ON "liquidacion" ("taller_id", "numero");

CREATE TABLE "item_liquidacion" (
  "taller_id" UUID NOT NULL,
  "orden_id" UUID NOT NULL,
  "item_ot_id" UUID NOT NULL,
  "posicion" INTEGER NOT NULL CHECK ("posicion" >= 0),
  "tipo" "WorkOrderItemType" NOT NULL,
  "descripcion" VARCHAR(300) NOT NULL,
  "codigo" VARCHAR(60),
  "cantidad" DECIMAL(12, 3) NOT NULL CHECK ("cantidad" > 0 AND "cantidad" <> 'NaN'::numeric),
  "precio_unitario" DECIMAL(14, 2) NOT NULL CHECK ("precio_unitario" >= 0 AND "precio_unitario" <> 'NaN'::numeric),
  "importe" DECIMAL(14, 2) NOT NULL CHECK ("importe" = round("cantidad" * "precio_unitario", 2)),
  CONSTRAINT "item_liquidacion_pkey" PRIMARY KEY ("taller_id", "orden_id", "item_ot_id"),
  CONSTRAINT "item_liquidacion_taller_id_orden_id_fkey" FOREIGN KEY ("taller_id", "orden_id")
    REFERENCES "liquidacion" ("taller_id", "orden_id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "item_liquidacion_taller_id_orden_id_item_ot_id_fkey" FOREIGN KEY ("taller_id", "orden_id", "item_ot_id")
    REFERENCES "item_ot" ("taller_id", "orden_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "item_liquidacion_taller_id_orden_id_posicion_key" ON "item_liquidacion" ("taller_id", "orden_id", "posicion");

CREATE TABLE "cobro_ot" (
  "id" UUID NOT NULL,
  "taller_id" UUID NOT NULL,
  "orden_id" UUID NOT NULL,
  "operacion_id" UUID NOT NULL,
  "creado_por_id" UUID NOT NULL,
  "tipo" "PaymentType" NOT NULL,
  "medio" "PaymentMethod" NOT NULL,
  "importe" DECIMAL(14, 2) NOT NULL CHECK ("importe" > 0 AND "importe" <> 'NaN'::numeric),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cobro_ot_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "cobro_ot_taller_id_orden_id_fkey" FOREIGN KEY ("taller_id", "orden_id")
    REFERENCES "orden_trabajo" ("taller_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "cobro_ot_taller_id_creado_por_id_fkey" FOREIGN KEY ("taller_id", "creado_por_id")
    REFERENCES "pertenencia" ("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "cobro_ot_taller_id_orden_id_operacion_id_key" ON "cobro_ot" ("taller_id", "orden_id", "operacion_id");
CREATE INDEX "cobro_ot_taller_id_orden_id_created_at_id_idx" ON "cobro_ot" ("taller_id", "orden_id", "created_at", "id");

COMMIT;
