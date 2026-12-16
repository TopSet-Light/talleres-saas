-- TS-72 · Conservar número, conceptos y OT de origen.
BEGIN;

ALTER TABLE presupuesto
  ADD COLUMN eliminado_at TIMESTAMPTZ(3),
  ADD COLUMN eliminado_por_id UUID,
  ADD CONSTRAINT presupuesto_eliminacion_borrador CHECK (
    (eliminado_at IS NULL AND eliminado_por_id IS NULL) OR
    (estado = 'DRAFT' AND eliminado_at IS NOT NULL AND eliminado_por_id IS NOT NULL)
  ),
  ADD CONSTRAINT presupuesto_taller_id_eliminado_por_id_fkey
    FOREIGN KEY (taller_id, eliminado_por_id)
    REFERENCES pertenencia(taller_id, usuario_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

COMMIT;
