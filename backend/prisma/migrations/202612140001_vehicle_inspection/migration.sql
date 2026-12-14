CREATE TABLE control_vehiculo (
    taller_id UUID NOT NULL,
    orden_id UUID NOT NULL,
    version INTEGER NOT NULL CHECK (version > 0),
    autor_id UUID NOT NULL,
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    checks JSONB NOT NULL CHECK (jsonb_typeof(checks) = 'array' AND jsonb_array_length(checks) = 8),
    notes VARCHAR(1000) NOT NULL,
    PRIMARY KEY (taller_id, orden_id, version),
    FOREIGN KEY (taller_id, orden_id) REFERENCES orden_trabajo(taller_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    FOREIGN KEY (taller_id, autor_id) REFERENCES pertenencia(taller_id, usuario_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
