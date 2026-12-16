BEGIN;
ALTER TABLE liquidacion ADD COLUMN descuento jsonb CHECK (jsonb_typeof(descuento) = 'object');
ALTER TABLE liquidacion_complementaria ADD COLUMN descuento jsonb CHECK (jsonb_typeof(descuento) = 'object');
COMMIT;
