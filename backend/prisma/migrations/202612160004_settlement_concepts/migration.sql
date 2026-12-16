BEGIN;
ALTER TABLE liquidacion ADD COLUMN conceptos jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(conceptos)='array');
ALTER TABLE liquidacion_complementaria ADD COLUMN conceptos jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(conceptos)='array');
COMMIT;
