-- CreateTable
CREATE TABLE "evento_auditoria" (
    "id" UUID NOT NULL,
    "taller_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "accion" VARCHAR(60) NOT NULL,
    "entidad" VARCHAR(40) NOT NULL,
    "entidad_id" UUID NOT NULL,
    "referencia" VARCHAR(60),
    "cambios" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evento_auditoria_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "evento_auditoria_taller_id_created_at_id_idx" ON "evento_auditoria"("taller_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "evento_auditoria_taller_id_entidad_entidad_id_created_at_idx" ON "evento_auditoria"("taller_id", "entidad", "entidad_id", "created_at");

-- AddForeignKey
ALTER TABLE "evento_auditoria" ADD CONSTRAINT "evento_auditoria_taller_id_usuario_id_fkey" FOREIGN KEY ("taller_id", "usuario_id") REFERENCES "pertenencia"("taller_id", "usuario_id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- HIS-04. Datos mínimos de cada evento: acción, entidad y detalle del cambio como objeto JSON.
ALTER TABLE "evento_auditoria"
  ADD CONSTRAINT evento_auditoria_accion_valida CHECK ("accion" ~ '^[a-z][a-zA-Z]*(\.[a-z][a-zA-Z]*)+$'),
  ADD CONSTRAINT evento_auditoria_entidad_valida CHECK ("entidad" ~ '^[a-z][a-zA-Z]*$'),
  ADD CONSTRAINT evento_auditoria_cambios_objeto CHECK (jsonb_typeof("cambios") = 'object');

-- La auditoría solo se agrega: no se reescribe ni se borra.
CREATE FUNCTION proteger_evento_auditoria() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Los eventos de auditoría no se modifican ni se borran' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER evento_auditoria_solo_agregar BEFORE UPDATE OR DELETE ON evento_auditoria
  FOR EACH ROW EXECUTE FUNCTION proteger_evento_auditoria();
