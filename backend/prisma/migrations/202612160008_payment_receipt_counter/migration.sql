CREATE TABLE "correlativo_comprobante_cobro" (
  "taller_id" UUID PRIMARY KEY REFERENCES "taller" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "ultimo_correlativo" INTEGER NOT NULL
);

INSERT INTO "correlativo_comprobante_cobro" ("taller_id", "ultimo_correlativo")
SELECT "taller_id", MAX("comprobante")
FROM "cobro_ot"
GROUP BY "taller_id";
