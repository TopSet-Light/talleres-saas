-- TS-41 · Presupuestos: alta, ítems, importes y copia emitida (PRE-01 a PRE-04).
BEGIN;

-- CreateEnum
CREATE TYPE "EstimateStatus" AS ENUM ('DRAFT', 'SENT');

-- CreateEnum
CREATE TYPE "EstimateItemType" AS ENUM ('PART', 'LABOR', 'OTHER');

-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('PERCENT', 'AMOUNT');

-- CreateTable
CREATE TABLE "presupuesto" (
    "id" UUID NOT NULL,
    "taller_id" UUID NOT NULL,
    "correlativo" INTEGER NOT NULL,
    "numero" VARCHAR(20) NOT NULL,
    "estado" "EstimateStatus" NOT NULL DEFAULT 'DRAFT',
    "cliente_id" UUID,
    "contacto_nombre" VARCHAR(160),
    "contacto_telefono" VARCHAR(40),
    "contacto_email" VARCHAR(254),
    "vehiculo_id" UUID,
    "vehiculo_descripcion" VARCHAR(160),
    "valido_hasta" DATE NOT NULL,
    "condiciones" VARCHAR(2000),
    "observaciones" VARCHAR(2000),
    "descuento_tipo" "DiscountType",
    "descuento_valor" DECIMAL(14,2),
    "subtotal" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "descuento_importe" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "creado_por_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "enviado_at" TIMESTAMPTZ(3),
    "enviado_por_id" UUID,

    CONSTRAINT "presupuesto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_presupuesto" (
    "id" UUID NOT NULL,
    "taller_id" UUID NOT NULL,
    "presupuesto_id" UUID NOT NULL,
    "tipo" "EstimateItemType" NOT NULL,
    "descripcion" VARCHAR(500) NOT NULL,
    "codigo" VARCHAR(60),
    "cantidad" DECIMAL(12,3) NOT NULL,
    "precio_unitario" DECIMAL(14,2) NOT NULL,
    "importe" DECIMAL(14,2) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "item_presupuesto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "version_presupuesto" (
    "id" UUID NOT NULL,
    "taller_id" UUID NOT NULL,
    "presupuesto_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "contenido" JSONB NOT NULL,
    "creado_por_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "version_presupuesto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "presupuesto_taller_id_estado_updated_at_idx" ON "presupuesto"("taller_id", "estado", "updated_at");

-- CreateIndex
CREATE INDEX "presupuesto_taller_id_cliente_id_idx" ON "presupuesto"("taller_id", "cliente_id");

-- CreateIndex
CREATE INDEX "presupuesto_taller_id_vehiculo_id_idx" ON "presupuesto"("taller_id", "vehiculo_id");

-- CreateIndex
CREATE UNIQUE INDEX "presupuesto_taller_id_id_key" ON "presupuesto"("taller_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "presupuesto_taller_id_correlativo_key" ON "presupuesto"("taller_id", "correlativo");

-- CreateIndex
CREATE UNIQUE INDEX "presupuesto_taller_id_numero_key" ON "presupuesto"("taller_id", "numero");

-- CreateIndex
CREATE INDEX "item_presupuesto_taller_id_presupuesto_id_created_at_id_idx" ON "item_presupuesto"("taller_id", "presupuesto_id", "created_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "version_presupuesto_taller_id_presupuesto_id_version_key" ON "version_presupuesto"("taller_id", "presupuesto_id", "version");

-- AddForeignKey
ALTER TABLE "presupuesto" ADD CONSTRAINT "presupuesto_taller_id_fkey" FOREIGN KEY ("taller_id") REFERENCES "taller"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "presupuesto" ADD CONSTRAINT "presupuesto_taller_id_cliente_id_fkey" FOREIGN KEY ("taller_id", "cliente_id") REFERENCES "cliente"("taller_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "presupuesto" ADD CONSTRAINT "presupuesto_taller_id_vehiculo_id_fkey" FOREIGN KEY ("taller_id", "vehiculo_id") REFERENCES "vehiculo"("taller_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "presupuesto" ADD CONSTRAINT "presupuesto_taller_id_creado_por_id_fkey" FOREIGN KEY ("taller_id", "creado_por_id") REFERENCES "pertenencia"("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "presupuesto" ADD CONSTRAINT "presupuesto_taller_id_enviado_por_id_fkey" FOREIGN KEY ("taller_id", "enviado_por_id") REFERENCES "pertenencia"("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "item_presupuesto" ADD CONSTRAINT "item_presupuesto_taller_id_presupuesto_id_fkey" FOREIGN KEY ("taller_id", "presupuesto_id") REFERENCES "presupuesto"("taller_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "version_presupuesto" ADD CONSTRAINT "version_presupuesto_taller_id_presupuesto_id_fkey" FOREIGN KEY ("taller_id", "presupuesto_id") REFERENCES "presupuesto"("taller_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "version_presupuesto" ADD CONSTRAINT "version_presupuesto_taller_id_creado_por_id_fkey" FOREIGN KEY ("taller_id", "creado_por_id") REFERENCES "pertenencia"("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Destinatario: un cliente registrado o un contacto no registrado con nombre (nunca ambos).
ALTER TABLE "presupuesto"
  ADD CONSTRAINT "presupuesto_destinatario" CHECK (("cliente_id" IS NULL) <> ("contacto_nombre" IS NULL)),
  ADD CONSTRAINT "presupuesto_contacto_solo_sin_cliente" CHECK ("cliente_id" IS NULL OR ("contacto_telefono" IS NULL AND "contacto_email" IS NULL)),
  ADD CONSTRAINT "presupuesto_contacto_no_vacio" CHECK (
    ("contacto_nombre" IS NULL OR btrim("contacto_nombre") <> '')
    AND ("contacto_telefono" IS NULL OR btrim("contacto_telefono") <> '')
    AND ("contacto_email" IS NULL OR btrim("contacto_email") <> '')
  ),
  ADD CONSTRAINT "presupuesto_un_vehiculo" CHECK ("vehiculo_id" IS NULL OR "vehiculo_descripcion" IS NULL),
  ADD CONSTRAINT "presupuesto_vehiculo_no_vacio" CHECK ("vehiculo_descripcion" IS NULL OR btrim("vehiculo_descripcion") <> ''),
  ADD CONSTRAINT "presupuesto_textos_no_vacios" CHECK (
    ("condiciones" IS NULL OR btrim("condiciones") <> '') AND ("observaciones" IS NULL OR btrim("observaciones") <> '')
  ),
  -- Descuento: tipo y valor juntos; porcentaje hasta 100.
  ADD CONSTRAINT "presupuesto_descuento" CHECK (
    ("descuento_tipo" IS NULL) = ("descuento_valor" IS NULL)
    AND ("descuento_valor" IS NULL OR "descuento_valor" >= 0)
    AND ("descuento_tipo" IS DISTINCT FROM 'PERCENT' OR "descuento_valor" <= 100)
  ),
  -- Importes coherentes: el descuento nunca supera el subtotal ni deja el total negativo.
  ADD CONSTRAINT "presupuesto_importes" CHECK (
    "subtotal" >= 0 AND "descuento_importe" >= 0 AND "descuento_importe" <= "subtotal"
    AND "total" = "subtotal" - "descuento_importe"
  ),
  ADD CONSTRAINT "presupuesto_enviado" CHECK (
    ("estado" = 'DRAFT') = ("enviado_at" IS NULL) AND ("enviado_at" IS NULL) = ("enviado_por_id" IS NULL)
  );

ALTER TABLE "item_presupuesto"
  ADD CONSTRAINT "item_presupuesto_descripcion" CHECK (btrim("descripcion") <> ''),
  ADD CONSTRAINT "item_presupuesto_codigo" CHECK ("codigo" IS NULL OR btrim("codigo") <> ''),
  ADD CONSTRAINT "item_presupuesto_cantidad" CHECK ("cantidad" > 0),
  ADD CONSTRAINT "item_presupuesto_precio" CHECK ("precio_unitario" >= 0),
  ADD CONSTRAINT "item_presupuesto_importe" CHECK ("importe" = round("cantidad" * "precio_unitario", 2));

ALTER TABLE "version_presupuesto"
  ADD CONSTRAINT "version_presupuesto_numero" CHECK ("version" > 0);

-- La copia emitida no se modifica ni se borra.
CREATE FUNCTION proteger_version_presupuesto() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'La copia emitida del presupuesto no se modifica ni se borra' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER version_presupuesto_solo_agregar BEFORE UPDATE OR DELETE ON version_presupuesto
  FOR EACH ROW EXECUTE FUNCTION proteger_version_presupuesto();

-- Los ítems de un presupuesto enviado no cambian: la edición es solo en Borrador.
CREATE FUNCTION proteger_item_presupuesto() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  estado_actual "EstimateStatus";
BEGIN
  SELECT "estado" INTO estado_actual FROM "presupuesto"
    WHERE "taller_id" = COALESCE(NEW."taller_id", OLD."taller_id")
      AND "id" = COALESCE(NEW."presupuesto_id", OLD."presupuesto_id");
  IF estado_actual IS DISTINCT FROM 'DRAFT' THEN
    RAISE EXCEPTION 'Solo se editan los ítems de un presupuesto en Borrador' USING ERRCODE = '23514';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;
CREATE TRIGGER item_presupuesto_solo_borrador BEFORE INSERT OR UPDATE OR DELETE ON item_presupuesto
  FOR EACH ROW EXECUTE FUNCTION proteger_item_presupuesto();

CREATE TRIGGER presupuesto_taller_inmutable BEFORE UPDATE ON presupuesto
  FOR EACH ROW EXECUTE FUNCTION impedir_cambio_taller();
CREATE TRIGGER item_presupuesto_taller_inmutable BEFORE UPDATE ON item_presupuesto
  FOR EACH ROW EXECUTE FUNCTION impedir_cambio_taller();

COMMIT;
