BEGIN;
CREATE TABLE liquidacion_complementaria (
  id UUID PRIMARY KEY,
  taller_id UUID NOT NULL,
  orden_id UUID NOT NULL,
  creada_por_id UUID NOT NULL,
  operacion_id UUID NOT NULL,
  numero VARCHAR(20) NOT NULL,
  correlativo INTEGER NOT NULL CHECK (correlativo > 0),
  concepto VARCHAR(300) NOT NULL CHECK (length(btrim(concepto)) > 0),
  importe DECIMAL(14,2) NOT NULL CHECK (importe > 0 AND importe <> 'NaN'::numeric),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (taller_id, orden_id) REFERENCES liquidacion(taller_id, orden_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY (taller_id, creada_por_id) REFERENCES pertenencia(taller_id, usuario_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  UNIQUE (taller_id, orden_id, operacion_id),
  UNIQUE (taller_id, correlativo),
  UNIQUE (taller_id, numero)
);
-- Los pagos existentes corresponden exclusivamente a la liquidación original.
ALTER TABLE cobro_ot ADD COLUMN complementarias INTEGER NOT NULL DEFAULT 0 CHECK (complementarias >= 0);
COMMIT;
