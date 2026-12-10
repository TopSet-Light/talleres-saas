-- TS-43 · Una revisión no puede dejar un presupuesto emitido en Borrador.
BEGIN;

CREATE OR REPLACE FUNCTION proteger_estado_presupuesto() RETURNS trigger LANGUAGE plpgsql AS $$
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
  -- La revisión abre un borrador interno para reutilizar las protecciones de ítems.
  IF OLD."estado" = 'SENT' AND NEW."estado" = 'DRAFT' THEN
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
CREATE FUNCTION confirmar_revision_presupuesto() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM presupuesto p
    JOIN LATERAL (
      SELECT v.created_at FROM version_presupuesto v
      WHERE v.taller_id = p.taller_id AND v.presupuesto_id = p.id
      ORDER BY v.version DESC LIMIT 1
    ) vigente ON vigente.created_at = p.enviado_at
    WHERE p.taller_id = NEW.taller_id AND p.id = NEW.id
      AND p.estado = 'SENT' AND p.enviado_at > OLD.enviado_at
  ) THEN
    RAISE EXCEPTION 'La revisión debe emitir una nueva versión' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER presupuesto_revision_emitida
  AFTER UPDATE ON presupuesto DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (OLD.estado = 'SENT' AND NEW.estado = 'DRAFT')
  EXECUTE FUNCTION confirmar_revision_presupuesto();

COMMIT;
