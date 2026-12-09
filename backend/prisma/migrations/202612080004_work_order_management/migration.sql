-- TS-36 (2/2). Gestión operativa de la OT: mecánico, diagnóstico, historial de estados (HIS-03)
-- y servicios/repuestos. Solo agrega columnas opcionales y tablas; las órdenes existentes
-- reciben su registro de creación en el historial sin modificar sus datos.
BEGIN;

-- AlterTable
ALTER TABLE "orden_trabajo" ADD COLUMN     "cancelada_at" TIMESTAMPTZ(3),
ADD COLUMN     "diagnostico" TEXT,
ADD COLUMN     "diagnostico_at" TIMESTAMPTZ(3),
ADD COLUMN     "diagnostico_por_id" UUID,
ADD COLUMN     "entregada_at" TIMESTAMPTZ(3),
ADD COLUMN     "estado_actualizado_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "finalizada_at" TIMESTAMPTZ(3),
ADD COLUMN     "mecanico_id" UUID,
ADD COLUMN     "observaciones_tecnicas" TEXT;

-- CreateTable
CREATE TABLE "historial_estado_ot" (
    "id" UUID NOT NULL,
    "taller_id" UUID NOT NULL,
    "orden_id" UUID NOT NULL,
    "estado_anterior" "WorkOrderStatus",
    "estado_nuevo" "WorkOrderStatus" NOT NULL,
    "usuario_id" UUID NOT NULL,
    "observacion" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "historial_estado_ot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_ot" (
    "id" UUID NOT NULL,
    "taller_id" UUID NOT NULL,
    "orden_id" UUID NOT NULL,
    "operacion_id" UUID NOT NULL,
    "tipo" "WorkOrderItemType" NOT NULL,
    "descripcion" VARCHAR(300) NOT NULL,
    "codigo" VARCHAR(60),
    "cantidad" DECIMAL(12,3) NOT NULL,
    "cargado_por_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "anulado_at" TIMESTAMPTZ(3),
    "anulado_por_id" UUID,
    "motivo_anulacion" VARCHAR(500),

    CONSTRAINT "item_ot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "historial_estado_ot_taller_id_orden_id_created_at_idx" ON "historial_estado_ot"("taller_id", "orden_id", "created_at");

-- CreateIndex
CREATE INDEX "item_ot_taller_id_orden_id_created_at_idx" ON "item_ot"("taller_id", "orden_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "item_ot_taller_id_operacion_id_key" ON "item_ot"("taller_id", "operacion_id");

-- CreateIndex
CREATE INDEX "orden_trabajo_taller_id_estado_estado_actualizado_at_idx" ON "orden_trabajo"("taller_id", "estado", "estado_actualizado_at");

-- CreateIndex
CREATE INDEX "orden_trabajo_taller_id_mecanico_id_idx" ON "orden_trabajo"("taller_id", "mecanico_id");

-- AddForeignKey
ALTER TABLE "orden_trabajo" ADD CONSTRAINT "orden_trabajo_taller_id_mecanico_id_fkey" FOREIGN KEY ("taller_id", "mecanico_id") REFERENCES "pertenencia"("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "orden_trabajo" ADD CONSTRAINT "orden_trabajo_taller_id_diagnostico_por_id_fkey" FOREIGN KEY ("taller_id", "diagnostico_por_id") REFERENCES "pertenencia"("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "historial_estado_ot" ADD CONSTRAINT "historial_estado_ot_taller_id_orden_id_fkey" FOREIGN KEY ("taller_id", "orden_id") REFERENCES "orden_trabajo"("taller_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "historial_estado_ot" ADD CONSTRAINT "historial_estado_ot_taller_id_usuario_id_fkey" FOREIGN KEY ("taller_id", "usuario_id") REFERENCES "pertenencia"("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "item_ot" ADD CONSTRAINT "item_ot_taller_id_orden_id_fkey" FOREIGN KEY ("taller_id", "orden_id") REFERENCES "orden_trabajo"("taller_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "item_ot" ADD CONSTRAINT "item_ot_taller_id_cargado_por_id_fkey" FOREIGN KEY ("taller_id", "cargado_por_id") REFERENCES "pertenencia"("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "item_ot" ADD CONSTRAINT "item_ot_taller_id_anulado_por_id_fkey" FOREIGN KEY ("taller_id", "anulado_por_id") REFERENCES "pertenencia"("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Órdenes existentes: el último cambio de estado es su creación.
UPDATE orden_trabajo SET estado_actualizado_at = created_at;

-- Historial inicial de las órdenes existentes (todas están en RECEIVED).
INSERT INTO historial_estado_ot (id, taller_id, orden_id, estado_anterior, estado_nuevo, usuario_id, created_at)
SELECT gen_random_uuid(), o.taller_id, o.id, NULL, o.estado, o.creada_por_id, o.created_at
FROM orden_trabajo o
WHERE NOT EXISTS (SELECT 1 FROM historial_estado_ot h WHERE h.taller_id = o.taller_id AND h.orden_id = o.id);

-- Diagnóstico y fechas coherentes con el estado.
ALTER TABLE orden_trabajo
  ADD CONSTRAINT orden_trabajo_diagnostico_valido
    CHECK (diagnostico IS NULL OR (diagnostico ~ '[^[:space:]]' AND char_length(diagnostico) <= 4000)),
  ADD CONSTRAINT orden_trabajo_observaciones_validas
    CHECK (observaciones_tecnicas IS NULL OR (observaciones_tecnicas ~ '[^[:space:]]' AND char_length(observaciones_tecnicas) <= 4000)),
  ADD CONSTRAINT orden_trabajo_diagnostico_autor
    CHECK ((diagnostico_at IS NULL) = (diagnostico_por_id IS NULL)),
  ADD CONSTRAINT orden_trabajo_entregada_coherente
    CHECK ((estado = 'DELIVERED') = (entregada_at IS NOT NULL)),
  ADD CONSTRAINT orden_trabajo_cancelada_coherente
    CHECK ((estado = 'CANCELLED') = (cancelada_at IS NOT NULL)),
  ADD CONSTRAINT orden_trabajo_finalizada_coherente
    CHECK (estado NOT IN ('READY_FOR_DELIVERY', 'DELIVERED') OR finalizada_at IS NOT NULL);

ALTER TABLE historial_estado_ot
  ADD CONSTRAINT historial_estado_cambia CHECK (estado_anterior IS DISTINCT FROM estado_nuevo),
  ADD CONSTRAINT historial_observacion_valida
    CHECK (observacion IS NULL OR (observacion ~ '[^[:space:]]' AND char_length(observacion) <= 1000));

ALTER TABLE item_ot
  ADD CONSTRAINT item_ot_cantidad_positiva CHECK (cantidad > 0),
  ADD CONSTRAINT item_ot_descripcion_requerida CHECK (descripcion ~ '[^[:space:]]'),
  ADD CONSTRAINT item_ot_codigo_valido CHECK (codigo IS NULL OR codigo ~ '[^[:space:]]'),
  ADD CONSTRAINT item_ot_anulacion_completa CHECK (
    (anulado_at IS NULL AND anulado_por_id IS NULL AND motivo_anulacion IS NULL) OR
    (anulado_at IS NOT NULL AND anulado_por_id IS NOT NULL AND motivo_anulacion ~ '[^[:space:]]'));

-- El historial de estados solo se agrega: no se reescribe ni se borra.
CREATE FUNCTION proteger_historial_estado_ot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'El historial de estados no se modifica ni se borra' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER historial_estado_ot_solo_agregar BEFORE UPDATE OR DELETE ON historial_estado_ot
  FOR EACH ROW EXECUTE FUNCTION proteger_historial_estado_ot();

-- Una línea de servicio o repuesto no se borra ni se edita: solo se anula una vez, con motivo.
CREATE FUNCTION proteger_item_ot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Las líneas de la orden no se borran: se anulan' USING ERRCODE = '23514';
  END IF;
  IF OLD.anulado_at IS NOT NULL
     OR NEW.taller_id IS DISTINCT FROM OLD.taller_id OR NEW.orden_id IS DISTINCT FROM OLD.orden_id
     OR NEW.operacion_id IS DISTINCT FROM OLD.operacion_id OR NEW.tipo IS DISTINCT FROM OLD.tipo
     OR NEW.descripcion IS DISTINCT FROM OLD.descripcion OR NEW.codigo IS DISTINCT FROM OLD.codigo
     OR NEW.cantidad IS DISTINCT FROM OLD.cantidad OR NEW.cargado_por_id IS DISTINCT FROM OLD.cargado_por_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Una línea de la orden solo admite anularse una vez' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER item_ot_solo_anular BEFORE UPDATE OR DELETE ON item_ot
  FOR EACH ROW EXECUTE FUNCTION proteger_item_ot();

-- Una orden no se transfiere a otro taller (función creada en 202611050002_data_integrity).
CREATE TRIGGER orden_trabajo_taller_inmutable BEFORE UPDATE ON orden_trabajo
  FOR EACH ROW EXECUTE FUNCTION impedir_cambio_taller();

COMMIT;
