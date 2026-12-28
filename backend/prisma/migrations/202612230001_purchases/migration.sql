-- CreateEnum
CREATE TYPE "PurchaseStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'VOIDED');

-- CreateEnum
CREATE TYPE "PurchaseDocumentType" AS ENUM ('INVOICE_A', 'INVOICE_B', 'INVOICE_C', 'INVOICE_M', 'DELIVERY_NOTE', 'OTHER');

-- CreateEnum
CREATE TYPE "PurchaseLineResolution" AS ENUM ('PENDING', 'EXISTING', 'NEW', 'IGNORED');

-- AlterTable
ALTER TABLE "movimiento_stock" ADD COLUMN     "compra_id" UUID,
ADD COLUMN     "renglon_compra_id" UUID;

-- CreateTable
CREATE TABLE "proveedor" (
    "id" UUID NOT NULL,
    "taller_id" UUID NOT NULL,
    "nombre" VARCHAR(160) NOT NULL,
    "cuit" VARCHAR(11),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "proveedor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "codigo_proveedor" (
    "taller_id" UUID NOT NULL,
    "proveedor_id" UUID NOT NULL,
    "codigo" VARCHAR(60) NOT NULL,
    "producto_id" UUID NOT NULL,
    "unidades_por_envase" DECIMAL(12,3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "codigo_proveedor_pkey" PRIMARY KEY ("taller_id","proveedor_id","codigo")
);

-- CreateTable
CREATE TABLE "compra" (
    "id" UUID NOT NULL,
    "taller_id" UUID NOT NULL,
    "estado" "PurchaseStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "proveedor_id" UUID,
    "proveedor_nombre" VARCHAR(160),
    "proveedor_cuit" VARCHAR(11),
    "tipo_comprobante" "PurchaseDocumentType" NOT NULL,
    "numero_comprobante" VARCHAR(30),
    "fecha_comprobante" DATE,
    "neto" DECIMAL(14,2),
    "iva" DECIMAL(14,2),
    "percepciones" DECIMAL(14,2),
    "total" DECIMAL(14,2),
    "actualiza_costos" BOOLEAN NOT NULL DEFAULT true,
    "creada_por_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmada_por_id" UUID,
    "confirmada_at" TIMESTAMPTZ(3),
    "anulada_por_id" UUID,
    "anulada_at" TIMESTAMPTZ(3),
    "motivo_anulacion" VARCHAR(400),

    CONSTRAINT "compra_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "renglon_compra" (
    "id" UUID NOT NULL,
    "taller_id" UUID NOT NULL,
    "compra_id" UUID NOT NULL,
    "posicion" INTEGER NOT NULL,
    "codigo" VARCHAR(60),
    "descripcion" VARCHAR(300) NOT NULL,
    "cantidad" DECIMAL(12,3) NOT NULL,
    "costo_unitario" DECIMAL(16,4) NOT NULL,
    "descuento_porcentaje" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "subtotal" DECIMAL(14,2) NOT NULL,
    "destino" "PurchaseLineResolution" NOT NULL DEFAULT 'PENDING',
    "producto_id" UUID,
    "unidades_por_envase" DECIMAL(12,3) NOT NULL DEFAULT 1,
    "nuevo_codigo" VARCHAR(60),
    "nuevo_nombre" VARCHAR(160),
    "nuevo_categoria" VARCHAR(120),
    "nuevo_marca" VARCHAR(120),
    "nuevo_precio_venta" DECIMAL(14,2),
    "nuevo_stock_minimo" DECIMAL(12,3),

    CONSTRAINT "renglon_compra_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "proveedor_taller_id_id_key" ON "proveedor"("taller_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "proveedor_taller_id_cuit_key" ON "proveedor"("taller_id", "cuit");

-- CreateIndex
CREATE INDEX "codigo_proveedor_taller_id_producto_id_idx" ON "codigo_proveedor"("taller_id", "producto_id");

-- CreateIndex
CREATE INDEX "compra_taller_id_estado_created_at_id_idx" ON "compra"("taller_id", "estado", "created_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "compra_taller_id_id_key" ON "compra"("taller_id", "id");

-- CreateIndex
CREATE INDEX "renglon_compra_taller_id_producto_id_idx" ON "renglon_compra"("taller_id", "producto_id");

-- CreateIndex
CREATE UNIQUE INDEX "renglon_compra_taller_id_compra_id_posicion_key" ON "renglon_compra"("taller_id", "compra_id", "posicion");

-- CreateIndex
CREATE UNIQUE INDEX "renglon_compra_taller_id_compra_id_id_producto_id_key" ON "renglon_compra"("taller_id", "compra_id", "id", "producto_id");

-- CreateIndex
CREATE INDEX "movimiento_stock_taller_id_compra_id_idx" ON "movimiento_stock"("taller_id", "compra_id");

-- AddForeignKey
ALTER TABLE "movimiento_stock" ADD CONSTRAINT "movimiento_stock_taller_id_compra_id_renglon_compra_id_pro_fkey" FOREIGN KEY ("taller_id", "compra_id", "renglon_compra_id", "producto_id") REFERENCES "renglon_compra"("taller_id", "compra_id", "id", "producto_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "proveedor" ADD CONSTRAINT "proveedor_taller_id_fkey" FOREIGN KEY ("taller_id") REFERENCES "taller"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "codigo_proveedor" ADD CONSTRAINT "codigo_proveedor_taller_id_proveedor_id_fkey" FOREIGN KEY ("taller_id", "proveedor_id") REFERENCES "proveedor"("taller_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "codigo_proveedor" ADD CONSTRAINT "codigo_proveedor_taller_id_producto_id_fkey" FOREIGN KEY ("taller_id", "producto_id") REFERENCES "producto"("taller_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "compra" ADD CONSTRAINT "compra_taller_id_fkey" FOREIGN KEY ("taller_id") REFERENCES "taller"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "compra" ADD CONSTRAINT "compra_taller_id_proveedor_id_fkey" FOREIGN KEY ("taller_id", "proveedor_id") REFERENCES "proveedor"("taller_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "compra" ADD CONSTRAINT "compra_taller_id_creada_por_id_fkey" FOREIGN KEY ("taller_id", "creada_por_id") REFERENCES "pertenencia"("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "compra" ADD CONSTRAINT "compra_taller_id_confirmada_por_id_fkey" FOREIGN KEY ("taller_id", "confirmada_por_id") REFERENCES "pertenencia"("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "compra" ADD CONSTRAINT "compra_taller_id_anulada_por_id_fkey" FOREIGN KEY ("taller_id", "anulada_por_id") REFERENCES "pertenencia"("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "renglon_compra" ADD CONSTRAINT "renglon_compra_taller_id_compra_id_fkey" FOREIGN KEY ("taller_id", "compra_id") REFERENCES "compra"("taller_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "renglon_compra" ADD CONSTRAINT "renglon_compra_taller_id_producto_id_fkey" FOREIGN KEY ("taller_id", "producto_id") REFERENCES "producto"("taller_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE "proveedor"
    ADD CONSTRAINT "proveedor_nombre_valido" CHECK (btrim("nombre") <> ''),
    ADD CONSTRAINT "proveedor_cuit_valido" CHECK ("cuit" IS NULL OR "cuit" ~ '^[0-9]{11}$');

-- Sin CUIT, el nombre identifica al proveedor dentro del taller.
CREATE UNIQUE INDEX "proveedor_nombre_sin_cuit"
    ON "proveedor"("taller_id", lower("nombre")) WHERE "cuit" IS NULL;

ALTER TABLE "codigo_proveedor"
    ADD CONSTRAINT "codigo_proveedor_codigo_valido" CHECK ("codigo" <> '' AND "codigo" = btrim("codigo")),
    ADD CONSTRAINT "codigo_proveedor_unidades_validas" CHECK ("unidades_por_envase" > 0 AND "unidades_por_envase" <> 'NaN'::numeric);

ALTER TABLE "compra"
    ADD CONSTRAINT "compra_importes_validos" CHECK (
        COALESCE("neto", 0) BETWEEN 0 AND 999999999999.99
        AND COALESCE("iva", 0) BETWEEN 0 AND 999999999999.99
        AND COALESCE("percepciones", 0) BETWEEN 0 AND 999999999999.99
        AND COALESCE("total", 0) BETWEEN 0 AND 999999999999.99
    ),
    ADD CONSTRAINT "compra_confirmacion_valida" CHECK (
        ("estado" = 'DRAFT') = ("confirmada_at" IS NULL)
        AND ("confirmada_at" IS NULL) = ("confirmada_por_id" IS NULL)
        AND ("confirmada_at" IS NULL) = ("proveedor_id" IS NULL)
    ),
    ADD CONSTRAINT "compra_anulacion_valida" CHECK (
        ("estado" = 'VOIDED') = ("anulada_at" IS NOT NULL)
        AND ("anulada_at" IS NULL) = ("anulada_por_id" IS NULL)
        AND ("anulada_at" IS NULL) = ("motivo_anulacion" IS NULL)
        AND ("motivo_anulacion" IS NULL OR btrim("motivo_anulacion") <> '')
    );

-- El mismo comprobante no entra dos veces. Una compra anulada libera el número.
CREATE UNIQUE INDEX "compra_comprobante_confirmado"
    ON "compra"("taller_id", "proveedor_id", "tipo_comprobante", "numero_comprobante")
    WHERE "estado" = 'CONFIRMED' AND "numero_comprobante" IS NOT NULL;

ALTER TABLE "renglon_compra"
    ADD CONSTRAINT "renglon_compra_descripcion_valida" CHECK (btrim("descripcion") <> ''),
    ADD CONSTRAINT "renglon_compra_cantidades_validas" CHECK (
        "cantidad" > 0 AND "cantidad" <> 'NaN'::numeric
        AND "unidades_por_envase" > 0 AND "unidades_por_envase" <> 'NaN'::numeric
        AND "costo_unitario" BETWEEN 0 AND 999999999999.9999
        AND "descuento_porcentaje" BETWEEN 0 AND 100
        AND "subtotal" BETWEEN 0 AND 999999999999.99
    ),
    ADD CONSTRAINT "renglon_compra_producto_valido" CHECK (
        ("destino" <> 'EXISTING' OR "producto_id" IS NOT NULL)
        AND ("destino" NOT IN ('PENDING', 'IGNORED') OR "producto_id" IS NULL)
    );

ALTER TABLE "movimiento_stock"
    ADD CONSTRAINT "movimiento_stock_compra_valida" CHECK (
        ("compra_id" IS NULL) = ("renglon_compra_id" IS NULL)
        AND ("compra_id" IS NULL OR "tipo" = 'ENTRY' OR ("tipo" = 'ADJUSTMENT' AND "cantidad" < 0))
    );

-- Cada renglón suma una sola vez y se compensa una sola vez.
CREATE UNIQUE INDEX "movimiento_stock_unico_por_renglon"
    ON "movimiento_stock"("taller_id", "renglon_compra_id", "tipo") WHERE "renglon_compra_id" IS NOT NULL;

CREATE FUNCTION proteger_compra() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.estado <> 'DRAFT' THEN
            RAISE EXCEPTION 'Una compra confirmada no se borra' USING ERRCODE = '23514';
        END IF;
        RETURN OLD;
    END IF;
    IF OLD.estado = 'VOIDED' OR (OLD.estado = 'CONFIRMED' AND (
        NEW.estado <> 'VOIDED'
        OR (NEW.proveedor_id, NEW.tipo_comprobante, NEW.numero_comprobante, NEW.fecha_comprobante, NEW.total, NEW.confirmada_at)
           IS DISTINCT FROM
           (OLD.proveedor_id, OLD.tipo_comprobante, OLD.numero_comprobante, OLD.fecha_comprobante, OLD.total, OLD.confirmada_at)
    )) THEN
        RAISE EXCEPTION 'Una compra confirmada solo se puede anular' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER compra_protegida BEFORE UPDATE OR DELETE ON "compra"
    FOR EACH ROW EXECUTE FUNCTION proteger_compra();

CREATE FUNCTION proteger_renglon_compra() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    fila renglon_compra;
BEGIN
    IF TG_OP = 'DELETE' THEN fila := OLD; ELSE fila := NEW; END IF;
    IF EXISTS (
        SELECT 1 FROM compra WHERE taller_id = fila.taller_id AND id = fila.compra_id AND estado <> 'DRAFT'
    ) THEN
        RAISE EXCEPTION 'Los renglones de una compra confirmada no cambian' USING ERRCODE = '23514';
    END IF;
    RETURN fila;
END;
$$;

CREATE TRIGGER renglon_compra_protegido BEFORE INSERT OR UPDATE OR DELETE ON "renglon_compra"
    FOR EACH ROW EXECUTE FUNCTION proteger_renglon_compra();
