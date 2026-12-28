-- TS-76. Lectura de una factura desde su foto. La fila se conserva para contar el cupo diario
-- aunque se descarte la lectura; la foto se borra al vencer su plazo.
CREATE TYPE "PurchaseReadingStatus" AS ENUM ('PROCESSING', 'READY', 'FAILED', 'DISCARDED');

CREATE TABLE "lectura_compra" (
    "id" UUID NOT NULL,
    "taller_id" UUID NOT NULL,
    "creada_por_id" UUID NOT NULL,
    "compra_id" UUID,
    "estado" "PurchaseReadingStatus" NOT NULL DEFAULT 'PROCESSING',
    "falla" VARCHAR(40),
    "clave_objeto" VARCHAR(200),
    "foto_vence_at" TIMESTAMPTZ(3) NOT NULL,
    "intentos" INTEGER NOT NULL DEFAULT 1,
    "consumo" INTEGER NOT NULL,
    "iniciada_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "lectura_compra_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "lectura_compra_cupo_valido" CHECK ("intentos" > 0 AND "consumo" >= 0),
    CONSTRAINT "lectura_compra_falla_valida" CHECK (("estado" = 'FAILED') = ("falla" IS NOT NULL)),
    CONSTRAINT "lectura_compra_compra_valida" CHECK (("estado" = 'READY') = ("compra_id" IS NOT NULL)),
    CONSTRAINT "lectura_compra_taller_id_creada_por_id_fkey"
        FOREIGN KEY ("taller_id", "creada_por_id") REFERENCES "pertenencia"("taller_id", "usuario_id")
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "lectura_compra_taller_id_compra_id_fkey"
        FOREIGN KEY ("taller_id", "compra_id") REFERENCES "compra"("taller_id", "id")
        ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX "lectura_compra_clave_objeto_key" ON "lectura_compra"("clave_objeto");
CREATE UNIQUE INDEX "lectura_compra_taller_id_compra_id_key" ON "lectura_compra"("taller_id", "compra_id");
CREATE INDEX "lectura_compra_taller_id_iniciada_at_idx" ON "lectura_compra"("taller_id", "iniciada_at");
CREATE INDEX "lectura_compra_iniciada_at_idx" ON "lectura_compra"("iniciada_at");
CREATE INDEX "lectura_compra_foto_vence_at_idx" ON "lectura_compra"("foto_vence_at");

-- Subtotal que figura en la factura: si no cierra con cantidad por costo, algo se leyó mal.
ALTER TABLE "renglon_compra"
    ADD COLUMN "subtotal_impreso" DECIMAL(14,2),
    ADD CONSTRAINT "renglon_compra_subtotal_impreso_valido"
        CHECK ("subtotal_impreso" BETWEEN 0 AND 999999999999.99);

-- Un renglón sin resolver puede tener la cantidad ilegible.
ALTER TABLE "renglon_compra"
    DROP CONSTRAINT "renglon_compra_cantidades_validas",
    ADD CONSTRAINT "renglon_compra_cantidades_validas" CHECK (
        "cantidad" >= 0 AND "cantidad" <> 'NaN'::numeric
        AND ("cantidad" > 0 OR "destino" IN ('NEW', 'PENDING'))
        AND "unidades_por_envase" > 0 AND "unidades_por_envase" <> 'NaN'::numeric
        AND "costo_unitario" BETWEEN 0 AND 999999999999.9999
        AND "descuento_porcentaje" BETWEEN 0 AND 100
        AND "subtotal" BETWEEN 0 AND 999999999999.99
    );
