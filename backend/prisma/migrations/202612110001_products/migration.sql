-- CreateTable
CREATE TABLE "producto" (
    "id" UUID NOT NULL,
    "taller_id" UUID NOT NULL,
    "codigo" VARCHAR(60) NOT NULL,
    "nombre" VARCHAR(160) NOT NULL,
    "descripcion" VARCHAR(500),
    "categoria" VARCHAR(120),
    "marca" VARCHAR(120),
    "ubicacion" VARCHAR(120),
    "proveedor" VARCHAR(160),
    "costo" DECIMAL(14,2) NOT NULL,
    "precio_venta" DECIMAL(14,2) NOT NULL,
    "stock_minimo" DECIMAL(12,3) NOT NULL,
    "existencia" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "producto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "producto_taller_id_codigo_key" ON "producto"("taller_id", "codigo");

-- CreateIndex
CREATE UNIQUE INDEX "producto_taller_id_id_key" ON "producto"("taller_id", "id");

-- AddForeignKey
ALTER TABLE "producto" ADD CONSTRAINT "producto_taller_id_fkey" FOREIGN KEY ("taller_id") REFERENCES "taller"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "producto"
    ADD CONSTRAINT "producto_codigo_valido" CHECK ("codigo" <> '' AND "codigo" = btrim("codigo")),
    ADD CONSTRAINT "producto_nombre_valido" CHECK (btrim("nombre") <> ''),
    ADD CONSTRAINT "producto_costo_valido" CHECK ("costo" BETWEEN 0 AND 999999999999.99),
    ADD CONSTRAINT "producto_precio_valido" CHECK ("precio_venta" BETWEEN 0 AND 999999999999.99),
    ADD CONSTRAINT "producto_stock_minimo_valido" CHECK ("stock_minimo" BETWEEN 0 AND 999999999.999),
    ADD CONSTRAINT "producto_existencia_valida" CHECK ("existencia" <> 'NaN'::numeric);
