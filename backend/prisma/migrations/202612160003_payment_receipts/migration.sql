BEGIN;
ALTER TABLE cobro_ot ADD COLUMN comprobante integer, ADD COLUMN control_version integer;
WITH history AS (
 SELECT id, row_number() OVER (PARTITION BY taller_id ORDER BY created_at,id) AS seq
 FROM cobro_ot
)
UPDATE cobro_ot AS p SET comprobante=h.seq,
 control_version=(SELECT max(i.version) FROM control_vehiculo i
 WHERE i.taller_id=p.taller_id AND i.orden_id=p.orden_id AND i.created_at<=p.created_at)
FROM history h WHERE h.id=p.id;
ALTER TABLE cobro_ot ALTER COLUMN comprobante SET NOT NULL,
 ADD CONSTRAINT cobro_ot_control_fkey FOREIGN KEY(taller_id,orden_id,control_version)
 REFERENCES control_vehiculo(taller_id,orden_id,version) ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE UNIQUE INDEX cobro_ot_taller_id_comprobante_key ON cobro_ot(taller_id,comprobante);
COMMIT;
