BEGIN;
ALTER TABLE orden_trabajo ADD COLUMN version_edicion INTEGER NOT NULL DEFAULT 0;
-- Incluye escrituras desde asignación, recepción, diagnóstico y cambios de estado.
CREATE FUNCTION actualizar_version_edicion_ot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.version_edicion := OLD.version_edicion + 1;
  RETURN NEW;
END;
$$;
CREATE TRIGGER version_edicion_ot BEFORE UPDATE ON orden_trabajo
FOR EACH ROW EXECUTE FUNCTION actualizar_version_edicion_ot();

CREATE TABLE edicion_orden (
  taller_id UUID NOT NULL,
  orden_id UUID NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  autor_id UUID NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  motivo VARCHAR(500) NOT NULL CHECK (btrim(motivo) <> ''),
  cambios JSONB NOT NULL CHECK (jsonb_typeof(cambios) = 'array' AND jsonb_array_length(cambios) > 0),
  PRIMARY KEY (taller_id, orden_id, version),
  FOREIGN KEY (taller_id, orden_id) REFERENCES orden_trabajo(taller_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (taller_id, autor_id) REFERENCES pertenencia(taller_id,usuario_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

ALTER TABLE vehiculo ADD COLUMN kilometraje_manual INTEGER,
  ADD COLUMN kilometraje_manual_at TIMESTAMPTZ(3);
-- Si la lectura existente difiere del último ingreso registrado, protegerla como manual.
UPDATE vehiculo v SET kilometraje_manual = mileage,
  kilometraje_manual_at = CASE WHEN EXISTS (
    SELECT 1 FROM orden_trabajo o WHERE o.taller_id=v.taller_id AND o.vehiculo_id=v.id
  ) THEN CURRENT_TIMESTAMP ELSE v.created_at END
WHERE v.mileage IS DISTINCT FROM (
  SELECT o.mileage FROM orden_trabajo o WHERE o.taller_id=v.taller_id AND o.vehiculo_id=v.id
  ORDER BY o.correlativo DESC LIMIT 1
);
COMMIT;
