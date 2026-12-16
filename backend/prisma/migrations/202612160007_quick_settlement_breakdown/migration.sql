BEGIN;
ALTER TABLE liquidacion ADD COLUMN rapida boolean NOT NULL DEFAULT false;
-- Las altas rápidas anteriores usaban este concepto fijo sin ítems ni descuento.
UPDATE liquidacion l SET rapida = true
WHERE l.concepto_manual = 'Trabajo de la orden · importe global'
  AND l.conceptos = '[]'::jsonb AND l.descuento IS NULL;

-- El primer cobro con desglose determina desde qué comprobante se muestra.
ALTER TABLE cobro_ot ADD COLUMN desglose jsonb,
  ADD CONSTRAINT cobro_ot_desglose_valido CHECK (desglose IS NULL OR (
    tipo = 'PAYMENT' AND jsonb_typeof(desglose) = 'object'
    AND desglose ? 'concepts' AND jsonb_typeof(desglose->'concepts') = 'array'
    AND jsonb_array_length(desglose->'concepts') BETWEEN 1 AND 200
  ));
CREATE UNIQUE INDEX cobro_ot_desglose_unico ON cobro_ot(taller_id, orden_id)
  WHERE desglose IS NOT NULL;
COMMIT;
