# 0005 · Presupuestos: alta, cálculo y PDF comercial

- **Estado:** adoptada para TS-41. El equipo puede revisarla en el PR.
- **Fecha:** 9 de diciembre de 2026.
- **Historias:** PRE-01, PRE-02, PRE-03 y PRE-04.
- **Alcance:** solo backend. Las pantallas las hace otra persona con el [contrato de la API](../../README.md#api-de-presupuestos-ts-41).

## 1. Destinatario y vehículo (PRE-01)

- Un presupuesto va a un **cliente registrado** o a un **contacto no registrado** (nombre, y opcionalmente teléfono y email), nunca a los dos. Presupuestar no da de alta un cliente.
- El vehículo es opcional: uno registrado del taller o una descripción libre, no ambos.
- Las FK compuestas `(taller_id, …)` impiden vincular clientes, vehículos o usuarios de otro taller. La API responde 404 a referencias ajenas, igual que a las inexistentes.
- La vigencia es una fecha sin hora (`validUntil`). Si se omite, vale hoy en Argentina más `quoteValidityDays` de la configuración del taller. No se admite una fecha pasada.
- Las condiciones por defecto (`defaultTerms`) se copian al crear. Cambiar la configuración después no altera presupuestos existentes.

## 2. Ítems (PRE-02)

- Texto libre con **código opcional**, sin catálogo: el inventario todavía no existe. Cuando exista, un ítem podrá referenciar un artículo sin cambiar el cálculo.
- Tres tipos: repuesto (`PART`), mano de obra (`LABOR`) y concepto libre (`OTHER`). Solo cambian la etiqueta del PDF y los futuros reportes.
- Aceptar o cotizar no consume stock.
- Hasta 200 líneas por presupuesto, para acotar el tamaño del PDF y de la ficha.

## 3. Cálculo (PRE-03)

- **Precios finales sin desglose de IVA.** Los comprobantes fiscales (ARCA) quedan fuera de alcance.
- Importes en `Decimal(14,2)` y cantidades en `Decimal(12,3)`. La API los recibe y devuelve como texto para no perder precisión en JavaScript.
- `importe = round(cantidad × precio_unitario, 2)`, con redondeo half-up.
- Un único **descuento global**, por porcentaje (hasta 100) o por importe (hasta el subtotal). El porcentaje se redondea a centavos. Si el subtotal baja por debajo de un descuento por importe, el descuento se limita al subtotal.
- Subtotal, descuento y total se recalculan en la misma transacción que cada cambio, con el presupuesto bloqueado (`SELECT … FOR UPDATE`). Una edición rechazada no deja cambios parciales.
- PostgreSQL vuelve a verificar las reglas con CHECK: importe de cada línea, `total = subtotal − descuento`, `0 ≤ descuento ≤ subtotal` y tope del porcentaje.

## 4. Estados y copia emitida

- Esta historia implementa solo **Borrador** (`DRAFT`) y **Enviado** (`SENT`). Aceptación, rechazo y conversión a OT se agregaron en TS-42: ver [0006](0006-estados-presupuesto-ot.md).
- `POST /send` exige al menos un ítem y una vigencia no vencida. Guarda en `version_presupuesto` el contenido completo del PDF como versión 1: datos del taller, destinatario, vehículo, ítems, importes, condiciones y observaciones.
- Un trigger impide modificar o borrar esas versiones, y otro impide tocar ítems de un presupuesto que no esté en Borrador.
- El PDF de un Enviado se arma con esa copia, aunque luego cambien el cliente, el vehículo o los datos del taller. **Excepción:** el logo se lee al generar el PDF, porque guardarlo por versión duplicaría archivos. Si hace falta conservarlo, se puede guardar una referencia al objeto cuando exista el historial de logos.
- Descargar el PDF no cambia el estado.

## 5. Numeración

- `NumberingService.allocate(tx, taller, 'ESTIMATE')` asigna el correlativo dentro de la transacción del alta, con el formato configurado por el taller (`PRE-0001` por omisión). Las altas simultáneas no repiten número porque la fila del contador se bloquea.
- Si el alta falla, la transacción revierte también el número.
- Un borrador no se borra: el número no se reutiliza.

## 6. PDF comercial (PRE-04)

- `GET /api/estimates/:id/pdf` se genera en la misma respuesta con `pdfkit`. No se guarda.
  - `Content-Type: application/pdf`, `Content-Disposition: inline; filename="presupuesto-PRE-0001.pdf"`, `Cache-Control: private, no-store` y `X-Content-Type-Options: nosniff`.
  - El nombre usa el número completo del presupuesto, con su prefijo.
- Contenido: título «Presupuesto comercial», identidad del taller (nombre, CUIT, dirección, contacto, logo), número y versión o marca de Borrador, fechas, destinatario, vehículo, tabla de ítems, subtotal, descuento, total en ARS, condiciones, observaciones y pie con número y página.
- La tabla continúa en varias páginas y repite su encabezado en cada página que se abre mientras se dibuja, incluso en mitad de una fila más alta que una página. Cada página lleva «Página x de y».
- El estado, la copia emitida y los datos actuales se leen en una misma transacción `REPEATABLE READ`: un envío simultáneo no puede producir un PDF de Enviado con datos actuales.
- Los caracteres fuera del repertorio admitido se reemplazan, igual que en el PDF de la OT. Desde TS-43 el PDF comercial usa Inter. `formatTaxId` y `printable` se movieron a `common/pdf-text.ts` para compartirlos.

## 7. Permisos

- `estimates.manage` lo tienen Dueño y Recepción. El Mecánico no ve precios, así que no accede a presupuestos.
- El taller sale siempre de la sesión. Toda consulta y escritura se filtra por `taller_id`.
