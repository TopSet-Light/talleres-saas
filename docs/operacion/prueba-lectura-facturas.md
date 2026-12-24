# Prueba de lectura de facturas con IA

Compara modelos que leen los renglones de una factura de compra a partir de una imagen. Sirve para elegir proveedor antes de integrar la lectura en Productos y stock (TS-76). No forma parte de la API ni modifica la base. La API usa el modelo elegido, `@cf/mistralai/mistral-small-3.1-24b-instruct`: [lectura con foto](../../README.md#lectura-con-foto). Las dos comparten el cupo gratuito diario de Cloudflare.

## Credenciales

Cargar en el `.env` privado al menos una:

- **Cloudflare Workers AI:** `CLOUDFLARE_AI_TOKEN`, un token con acceso a Workers AI, y `CLOUDFLARE_ACCOUNT_ID`. Si la cuenta es la misma de R2, se usa `R2_ACCOUNT_ID`.
- **OpenRouter:** `OPENROUTER_API_KEY`. Los modelos pagos necesitan crédito.

## Uso

Desde la raíz, con las dependencias instaladas:

```bash
# Genera las muestras y muestra qué se enviaría, sin llamar a ningún servicio
node backend/scripts/invoice-benchmark/run.cjs --dry-run

# Primera prueba corta: una factura por modelo
node backend/scripts/invoice-benchmark/run.cjs --limit 1

# Las 8 imágenes ficticias con los modelos que tengan credenciales
node backend/scripts/invoice-benchmark/run.cjs

# Solo las imágenes cuyo nombre contiene «foto»
node backend/scripts/invoice-benchmark/run.cjs --only foto

# Solo algunos modelos
node backend/scripts/invoice-benchmark/run.cjs --models cf-mistral,or-mistral
```

Modelos: `cf-mistral`, `or-mistral`, `or-gemma` y `or-gemma-gratis`. Avanzan en paralelo, con cuatro lecturas a la vez por modelo. Antes de enviar cada imagen se corrige su inclinación, hasta 12° para cada lado. Las muestras y los resultados quedan en `tmp/lectura-facturas/`, que Git ignora.

## Facturas reales

```bash
node backend/scripts/invoice-benchmark/run.cjs --dir "/c/ruta/fuera-del-repo/facturas"
```

- La carpeta debe estar fuera del repositorio. Acepta JPG, PNG y WebP. Los PDF y HEIC se omiten: hay que pasarlos a imagen.
- **Las imágenes se envían al servicio elegido.** `or-gemma-gratis` queda bloqueado y en OpenRouter se piden solo proveedores que declaran no recolectar datos.
- Los resultados se guardan en `resultados/`, dentro de esa misma carpeta. Contienen datos de las facturas.
- Para medir aciertos, agregar junto a `factura1.jpg` un `factura1.json` revisado a mano. Se puede partir del campo `reading` de `resultados.json` y corregirlo contra la factura:

```json
{
  "cuit": "30-11111111-1",
  "number": "0003-00012345",
  "date": "2026-12-18",
  "total": "121.00",
  "lines": [
    {
      "code": "PF-123",
      "description": "PASTILLAS",
      "quantity": "1",
      "unitCost": "100.00",
      "discountPercent": "0",
      "subtotal": "100.00"
    }
  ]
}
```

Sin ese archivo, solo se informa cuántos renglones se leyeron y en cuántos no cierra cantidad × costo.

## Cómo leer el resultado

- **Renglones correctos:** código, cantidad, costo y subtotal coinciden. Es la métrica principal. Una lectura fallida cuenta como cero.
- **Errores sin aviso:** el renglón está mal, pero sus importes cierran. Son los más riesgosos, porque la app no podría marcarlos.
- **La suma no cierra:** facturas en las que la suma de los renglones no da el neto (o el total, si no figura el neto). Suele indicar renglones corridos, repetidos u omitidos.
- **Omitidos e inventados:** renglones que faltan o que no existen en la factura.
- **USD c/1000:** estimación con los tokens informados y los precios de `providers.cjs`, consultados el 23/12/2026. No descuenta el cupo gratis de Cloudflare.

## Resultados del 23/12/2026

Facturas ficticias en Cloudflare Workers AI, 36 renglones por fila:

| Modelo            | Imágenes             | Renglones correctos |
| ----------------- | -------------------- | ------------------- |
| Mistral Small 3.1 | Limpias              | 33 (92 %)           |
| Mistral Small 3.1 | Fotos, sin enderezar | 10 (28 %)           |
| Mistral Small 3.1 | Fotos, enderezadas   | 36 (100 %)          |

Las limpias se leyeron antes de agregar el enderezado. Los tres errores fueron el código `0B8I` leído como `0B81`. Sin enderezar, el modelo asignó cantidades y costos al renglón vecino. Llama 4 Scout se descartó: 6 de 8 lecturas fallaron por tiempo de espera y las otras dos tardaron casi dos minutos. Es una sola corrida por imagen, así que los valores pueden variar.

Las muestras ficticias sirven para descartar modelos. Son más prolijas que una foto real, así que la elección final necesita facturas reales.
