-- TS-71 · El concepto manual pertenece a la liquidación y no modifica la OT.
ALTER TABLE liquidacion ADD COLUMN concepto_manual VARCHAR(300),
  ADD CONSTRAINT liquidacion_concepto_manual_valido CHECK (
    concepto_manual IS NULL OR (length(btrim(concepto_manual)) > 0 AND total > 0)
  );
