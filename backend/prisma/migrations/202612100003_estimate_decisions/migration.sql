-- TS-42 (2/2). Decisión sobre el presupuesto (PRE-06), conversión en OT (PRE-07) y
-- presupuesto creado desde una OT (PRE-08).
BEGIN;

-- AlterTable
ALTER TABLE "presupuesto" ADD COLUMN     "aceptado_at" TIMESTAMPTZ(3),
ADD COLUMN     "aceptado_por_id" UUID,
ADD COLUMN     "convertido_at" TIMESTAMPTZ(3),
ADD COLUMN     "convertido_por_id" UUID,
ADD COLUMN     "motivo_rechazo" VARCHAR(500),
ADD COLUMN     "orden_id" UUID,
ADD COLUMN     "orden_origen_id" UUID,
ADD COLUMN     "rechazado_at" TIMESTAMPTZ(3),
ADD COLUMN     "rechazado_por_id" UUID,
ADD COLUMN     "version_aceptada" INTEGER;

-- CreateIndex
CREATE INDEX "presupuesto_taller_id_orden_origen_id_idx" ON "presupuesto"("taller_id", "orden_origen_id");

-- CreateIndex
CREATE UNIQUE INDEX "presupuesto_taller_id_id_version_aceptada_key" ON "presupuesto"("taller_id", "id", "version_aceptada");

-- CreateIndex
CREATE UNIQUE INDEX "presupuesto_taller_id_orden_id_key" ON "presupuesto"("taller_id", "orden_id");

-- AddForeignKey
ALTER TABLE "presupuesto" ADD CONSTRAINT "presupuesto_taller_id_aceptado_por_id_fkey" FOREIGN KEY ("taller_id", "aceptado_por_id") REFERENCES "pertenencia"("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "presupuesto" ADD CONSTRAINT "presupuesto_taller_id_rechazado_por_id_fkey" FOREIGN KEY ("taller_id", "rechazado_por_id") REFERENCES "pertenencia"("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "presupuesto" ADD CONSTRAINT "presupuesto_taller_id_convertido_por_id_fkey" FOREIGN KEY ("taller_id", "convertido_por_id") REFERENCES "pertenencia"("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "presupuesto" ADD CONSTRAINT "presupuesto_taller_id_id_version_aceptada_fkey" FOREIGN KEY ("taller_id", "id", "version_aceptada") REFERENCES "version_presupuesto"("taller_id", "presupuesto_id", "version") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "presupuesto" ADD CONSTRAINT "presupuesto_taller_id_orden_origen_id_fkey" FOREIGN KEY ("taller_id", "orden_origen_id") REFERENCES "orden_trabajo"("taller_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "presupuesto" ADD CONSTRAINT "presupuesto_taller_id_orden_id_fkey" FOREIGN KEY ("taller_id", "orden_id") REFERENCES "orden_trabajo"("taller_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Aceptado y Rechazado: autor y fecha juntos, solo en su estado. La aceptación apunta a la
-- copia emitida (FK compuesta a version_presupuesto).
ALTER TABLE "presupuesto"
  ADD CONSTRAINT "presupuesto_aceptado" CHECK (
    ("estado" = 'ACCEPTED') = ("aceptado_at" IS NOT NULL)
    AND ("aceptado_at" IS NULL) = ("aceptado_por_id" IS NULL)
    AND ("aceptado_at" IS NULL) = ("version_aceptada" IS NULL)
  ),
  ADD CONSTRAINT "presupuesto_rechazado" CHECK (
    ("estado" = 'REJECTED') = ("rechazado_at" IS NOT NULL)
    AND ("rechazado_at" IS NULL) = ("rechazado_por_id" IS NULL)
    AND ("motivo_rechazo" IS NULL OR ("rechazado_at" IS NOT NULL AND btrim("motivo_rechazo") <> ''))
  ),
  -- Solo un presupuesto aceptado se convierte, y el vínculo guarda autor y fecha.
  ADD CONSTRAINT "presupuesto_convertido" CHECK (
    ("orden_id" IS NULL) = ("convertido_at" IS NULL)
    AND ("convertido_at" IS NULL) = ("convertido_por_id" IS NULL)
    AND ("orden_id" IS NULL OR "estado" = 'ACCEPTED')
  ),
  -- Un presupuesto creado desde una OT ya está ligado a ella: no genera otra.
  ADD CONSTRAINT "presupuesto_un_vinculo_ot" CHECK ("orden_id" IS NULL OR "orden_origen_id" IS NULL),
  ADD CONSTRAINT "presupuesto_origen_registrado" CHECK (
    "orden_origen_id" IS NULL OR ("cliente_id" IS NOT NULL AND "vehiculo_id" IS NOT NULL)
  );

-- Transiciones permitidas: Borrador → Enviado → Aceptado o Rechazado. Fuera del Borrador
-- los datos comerciales no cambian; una decisión y una conversión tampoco se deshacen.
CREATE FUNCTION proteger_estado_presupuesto() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."orden_origen_id" IS DISTINCT FROM OLD."orden_origen_id" THEN
    RAISE EXCEPTION 'La OT de origen del presupuesto no cambia' USING ERRCODE = '23514';
  END IF;
  IF OLD."estado" = 'DRAFT' THEN
    IF NEW."estado" NOT IN ('DRAFT', 'SENT') THEN
      RAISE EXCEPTION 'Transición de presupuesto no permitida' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF NOT (NEW."estado" = OLD."estado"
          OR (OLD."estado" = 'SENT' AND NEW."estado" IN ('ACCEPTED', 'REJECTED'))) THEN
    RAISE EXCEPTION 'Transición de presupuesto no permitida' USING ERRCODE = '23514';
  END IF;
  IF (NEW."cliente_id", NEW."contacto_nombre", NEW."contacto_telefono", NEW."contacto_email",
      NEW."vehiculo_id", NEW."vehiculo_descripcion", NEW."valido_hasta", NEW."condiciones",
      NEW."observaciones", NEW."descuento_tipo", NEW."descuento_valor", NEW."subtotal",
      NEW."descuento_importe", NEW."total", NEW."enviado_at", NEW."enviado_por_id")
     IS DISTINCT FROM
     (OLD."cliente_id", OLD."contacto_nombre", OLD."contacto_telefono", OLD."contacto_email",
      OLD."vehiculo_id", OLD."vehiculo_descripcion", OLD."valido_hasta", OLD."condiciones",
      OLD."observaciones", OLD."descuento_tipo", OLD."descuento_valor", OLD."subtotal",
      OLD."descuento_importe", OLD."total", OLD."enviado_at", OLD."enviado_por_id") THEN
    RAISE EXCEPTION 'Un presupuesto enviado no se modifica' USING ERRCODE = '23514';
  END IF;
  IF OLD."estado" IN ('ACCEPTED', 'REJECTED')
     AND (NEW."version_aceptada", NEW."aceptado_at", NEW."aceptado_por_id", NEW."rechazado_at",
          NEW."rechazado_por_id", NEW."motivo_rechazo")
         IS DISTINCT FROM
         (OLD."version_aceptada", OLD."aceptado_at", OLD."aceptado_por_id", OLD."rechazado_at",
          OLD."rechazado_por_id", OLD."motivo_rechazo") THEN
    RAISE EXCEPTION 'La decisión sobre el presupuesto no se modifica' USING ERRCODE = '23514';
  END IF;
  IF OLD."orden_id" IS NOT NULL
     AND (NEW."orden_id", NEW."convertido_at", NEW."convertido_por_id")
         IS DISTINCT FROM (OLD."orden_id", OLD."convertido_at", OLD."convertido_por_id") THEN
    RAISE EXCEPTION 'La OT generada por el presupuesto no cambia' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER presupuesto_transiciones BEFORE UPDATE ON presupuesto
  FOR EACH ROW EXECUTE FUNCTION proteger_estado_presupuesto();

COMMIT;
