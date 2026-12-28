-- La factura es un dato opcional del ingreso: se puede cargar mercadería sin proveedor ni comprobante.
ALTER TABLE "compra" ALTER COLUMN "tipo_comprobante" DROP NOT NULL;

-- Sin costo informado, el producto conserva el último que tenía.
ALTER TABLE "renglon_compra" ALTER COLUMN "costo_unitario" DROP NOT NULL;

ALTER TABLE "compra"
    DROP CONSTRAINT "compra_confirmacion_valida",
    ADD CONSTRAINT "compra_confirmacion_valida" CHECK (
        ("estado" = 'DRAFT') = ("confirmada_at" IS NULL)
        AND ("confirmada_at" IS NULL) = ("confirmada_por_id" IS NULL)
        AND ("estado" <> 'DRAFT' OR "proveedor_id" IS NULL)
        AND ("estado" = 'DRAFT' OR "numero_comprobante" IS NULL
             OR ("proveedor_id" IS NOT NULL AND "tipo_comprobante" IS NOT NULL))
    );

-- Cantidad cero solo para dar de alta un producto que todavía no está en el taller.
ALTER TABLE "renglon_compra"
    DROP CONSTRAINT "renglon_compra_cantidades_validas",
    ADD CONSTRAINT "renglon_compra_cantidades_validas" CHECK (
        "cantidad" >= 0 AND "cantidad" <> 'NaN'::numeric
        AND ("cantidad" > 0 OR "destino" = 'NEW')
        AND "unidades_por_envase" > 0 AND "unidades_por_envase" <> 'NaN'::numeric
        AND "costo_unitario" BETWEEN 0 AND 999999999999.9999
        AND "descuento_porcentaje" BETWEEN 0 AND 100
        AND "subtotal" BETWEEN 0 AND 999999999999.99
    );
