-- CreateEnum
CREATE TYPE "StockMovementType" AS ENUM ('ENTRY', 'CONSUMPTION', 'ADJUSTMENT', 'RETURN');

-- AlterTable
ALTER TABLE "item_ot" ADD COLUMN     "producto_id" UUID;

-- CreateTable
CREATE TABLE "movimiento_stock" (
    "id" UUID NOT NULL,
    "taller_id" UUID NOT NULL,
    "producto_id" UUID NOT NULL,
    "operacion_id" UUID NOT NULL,
    "tipo" "StockMovementType" NOT NULL,
    "cantidad" DECIMAL(12,3) NOT NULL,
    "saldo_resultante" DECIMAL(12,3) NOT NULL,
    "motivo" VARCHAR(500),
    "motivo_stock_negativo" VARCHAR(500),
    "orden_id" UUID,
    "item_ot_id" UUID,
    "movimiento_original_id" UUID,
    "usuario_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movimiento_stock_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "movimiento_stock_taller_id_producto_id_created_at_id_idx" ON "movimiento_stock"("taller_id", "producto_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "movimiento_stock_taller_id_orden_id_item_ot_id_idx" ON "movimiento_stock"("taller_id", "orden_id", "item_ot_id");

-- CreateIndex
CREATE INDEX "movimiento_stock_movimiento_original_id_idx" ON "movimiento_stock"("movimiento_original_id");

-- CreateIndex
CREATE UNIQUE INDEX "movimiento_stock_taller_id_operacion_id_key" ON "movimiento_stock"("taller_id", "operacion_id");

-- CreateIndex
CREATE UNIQUE INDEX "movimiento_stock_taller_id_producto_id_item_ot_id_id_key" ON "movimiento_stock"("taller_id", "producto_id", "item_ot_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "item_ot_taller_id_orden_id_id_producto_id_key" ON "item_ot"("taller_id", "orden_id", "id", "producto_id");

-- AddForeignKey
ALTER TABLE "item_ot" ADD CONSTRAINT "item_ot_taller_id_producto_id_fkey" FOREIGN KEY ("taller_id", "producto_id") REFERENCES "producto"("taller_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "movimiento_stock" ADD CONSTRAINT "movimiento_stock_taller_id_producto_id_fkey" FOREIGN KEY ("taller_id", "producto_id") REFERENCES "producto"("taller_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "movimiento_stock" ADD CONSTRAINT "movimiento_stock_taller_id_orden_id_item_ot_id_producto_id_fkey" FOREIGN KEY ("taller_id", "orden_id", "item_ot_id", "producto_id") REFERENCES "item_ot"("taller_id", "orden_id", "id", "producto_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "movimiento_stock" ADD CONSTRAINT "movimiento_stock_taller_id_producto_id_item_ot_id_movimien_fkey" FOREIGN KEY ("taller_id", "producto_id", "item_ot_id", "movimiento_original_id") REFERENCES "movimiento_stock"("taller_id", "producto_id", "item_ot_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "movimiento_stock" ADD CONSTRAINT "movimiento_stock_taller_id_usuario_id_fkey" FOREIGN KEY ("taller_id", "usuario_id") REFERENCES "pertenencia"("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "item_ot"
    ADD CONSTRAINT "item_ot_producto_solo_repuestos" CHECK ("producto_id" IS NULL OR "tipo" = 'PART');

CREATE FUNCTION proteger_producto_item_ot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.producto_id IS DISTINCT FROM OLD.producto_id THEN
        RAISE EXCEPTION 'El producto de una línea de OT es inmutable' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER item_ot_producto_inmutable BEFORE UPDATE ON "item_ot"
    FOR EACH ROW EXECUTE FUNCTION proteger_producto_item_ot();

ALTER TABLE "movimiento_stock"
    ADD CONSTRAINT "movimiento_stock_cantidades_validas" CHECK (
        "cantidad" <> 'NaN'::numeric AND "cantidad" <> 0 AND "saldo_resultante" <> 'NaN'::numeric
    ),
    ADD CONSTRAINT "movimiento_stock_signo_valido" CHECK (
        "tipo" = 'ADJUSTMENT' OR ("tipo" = 'CONSUMPTION' AND "cantidad" < 0)
        OR ("tipo" IN ('ENTRY', 'RETURN') AND "cantidad" > 0)
    ),
    ADD CONSTRAINT "movimiento_stock_referencias_validas" CHECK (
        ("tipo" IN ('CONSUMPTION', 'RETURN')) = ("orden_id" IS NOT NULL)
        AND ("orden_id" IS NULL) = ("item_ot_id" IS NULL)
        AND ("tipo" = 'RETURN') = ("movimiento_original_id" IS NOT NULL)
    ),
    ADD CONSTRAINT "movimiento_stock_motivo_valido" CHECK (
        ("tipo" <> 'ADJUSTMENT' OR "motivo" IS NOT NULL)
        AND ("motivo" IS NULL OR btrim("motivo") <> '')
    ),
    ADD CONSTRAINT "movimiento_stock_excepcion_valida" CHECK (
        ("motivo_stock_negativo" IS NULL OR ("cantidad" < 0 AND btrim("motivo_stock_negativo") <> ''))
        AND ("cantidad" > 0 OR "saldo_resultante" >= 0 OR "motivo_stock_negativo" IS NOT NULL)
    );

CREATE UNIQUE INDEX "movimiento_stock_consumo_por_item"
    ON "movimiento_stock"("taller_id", "orden_id", "item_ot_id") WHERE "tipo" = 'CONSUMPTION';

CREATE FUNCTION proteger_movimiento_stock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Los movimientos de stock no se modifican ni se borran' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER movimiento_stock_solo_agregar BEFORE UPDATE OR DELETE ON "movimiento_stock"
    FOR EACH ROW EXECUTE FUNCTION proteger_movimiento_stock();
