ALTER TABLE inicio_google ADD COLUMN invitacion_token_hash CHAR(64);

ALTER TABLE inicio_google ADD CONSTRAINT inicio_google_invitacion_exclusiva
  CHECK (invitacion_token_hash IS NULL OR (
    invitacion_token_hash ~ '^[0-9a-f]{64}$'
    AND NOT es_registro AND usuario_id IS NULL AND sesion_id IS NULL
  ));
