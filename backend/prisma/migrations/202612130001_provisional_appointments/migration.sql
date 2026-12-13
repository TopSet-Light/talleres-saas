BEGIN;

ALTER TABLE turno
    ALTER COLUMN cliente_id DROP NOT NULL,
    ALTER COLUMN vehiculo_id DROP NOT NULL,
    ADD COLUMN contacto VARCHAR(160),
    ADD COLUMN telefono VARCHAR(40),
    ADD COLUMN descripcion_vehiculo VARCHAR(200),
    ADD CONSTRAINT turno_vehiculo_con_cliente CHECK (vehiculo_id IS NULL OR cliente_id IS NOT NULL),
    ADD CONSTRAINT turno_orden_con_fichas CHECK (orden_id IS NULL OR (cliente_id IS NOT NULL AND vehiculo_id IS NOT NULL));

COMMIT;
