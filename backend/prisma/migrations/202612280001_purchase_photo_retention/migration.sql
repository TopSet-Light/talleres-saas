-- TS-76. El vencimiento se cuenta desde la carga original, incluso tras un reintento.
UPDATE "lectura_compra"
SET "foto_vence_at" = "created_at" + INTERVAL '720 hours'
WHERE "clave_objeto" IS NOT NULL
  AND "estado" <> 'DISCARDED'
  AND "foto_vence_at" <> "created_at" + INTERVAL '720 hours';
