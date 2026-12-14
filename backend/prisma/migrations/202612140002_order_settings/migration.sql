BEGIN;
ALTER TABLE taller ADD COLUMN config_ordenes JSONB;
ALTER TABLE control_vehiculo DROP CONSTRAINT control_vehiculo_checks_check,
  ADD CONSTRAINT control_vehiculo_checks_check CHECK (
    jsonb_typeof(checks) = 'array' AND jsonb_array_length(checks) BETWEEN 1 AND 60
  );
COMMIT;
