-- TS-76. Huella de la foto: permite avisar que ya se leyó, aunque la factura no tenga número.
-- Las lecturas anteriores quedan sin huella.
ALTER TABLE "lectura_compra"
    ADD COLUMN "huella" CHAR(64);

CREATE INDEX "lectura_compra_taller_id_huella_idx" ON "lectura_compra"("taller_id", "huella");
