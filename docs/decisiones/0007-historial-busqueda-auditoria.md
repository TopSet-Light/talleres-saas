# 0007 · Historial, búsqueda y auditoría

- **Estado:** adoptada para TS-59 y TS-60. El equipo puede revisarla en el PR.
- **Fecha:** 10 de diciembre de 2026.
- **Historias:** HIS-01 a HIS-05 (EP-10). HIS-02 y HIS-03 son P0. TEC-13 pide auditar operaciones sensibles.
- **Fuentes:** página 15 del PDF de requerimientos (EP-10), página 17 (TEC-13) y la pantalla **Auditoría** de Figma (sección 07), que muestra eventos como «Anticipo registrado» y «Precio actualizado».

## 1. Historial de reparaciones del vehículo (HIS-02)

- El lector de `work-orders/work-order-history.reader.ts` se inyecta en Vehículos como `VEHICLE_HISTORY_READER`. Es una función con `PrismaService`, así Vehículos no importa `WorkOrdersModule`, que ya depende de Vehículos.
- Devuelve todas las OT del vehículo, también las de titulares anteriores. Cada OT conserva el cliente registrado al ingreso (`customerId`).
- Aplica el mismo alcance del Mecánico que el tablero: sus órdenes y las que no tienen mecánico.
- Cada elemento agrega `number` y `status` a los campos previstos en TS-30 para identificar la OT y abrir su ficha.

### Historial del cliente

- Los lectores `work-orders/work-order-customer-history.reader.ts` y `estimates/estimate-customer-history.reader.ts` se registran en Clientes como `CUSTOMER_HISTORY_READERS`, con el mismo patrón que Vehículos.
- Las OT del cliente son las que trajo como titular al ingreso (`customerId` de la OT), aunque después haya vendido el vehículo. Las del vehículo vendido figuran en el historial del nuevo titular solo desde su propio ingreso.
- Los presupuestos son los dirigidos a la ficha. Un contacto sin ficha no tiene historial de cliente.
- Una categoría que el rol no puede leer responde `{ "status": "restricted" }`, distinto de un módulo que todavía no existe (`unavailable`). Hoy el Mecánico no consulta presupuestos.
- Los pagos siguen `unavailable` hasta TS-47 y TS-49.

## 2. Historial de estados (HIS-03)

TS-36 ya guarda el estado anterior, el nuevo, la fecha y el autor en `historial_estado_ot`, y la ficha de TS-37 lo muestra. TS-59 lo verifica con pruebas y no cambia el modelo.

## 3. Búsqueda global (HIS-01)

- `GET /api/search?q=` reutiliza las consultas de Clientes (`list`) y Vehículos (`list`) con un límite, y agrega `WorkOrderManagementService.searchByNumber`.
- **Vehículos:** patente o VIN, y en la búsqueda global también marca y modelo. El listado de Vehículos sigue buscando solo patente o VIN.
- **Clientes:** el nombre se compara sin tildes ni mayúsculas, también en el listado de Clientes.
- **OT de lo encontrado:** además de las OT por número, aparecen las de los clientes y vehículos que coincidieron, así buscar un cliente o una patente muestra sus órdenes.
- Devuelve hasta 8 resultados por tipo, con `truncated` si hay más. Es una búsqueda para abrir una ficha, no un listado.
- **Número de OT:** coincide con el número visible completo o parcial (`OT-0042`, `0042`), con el correlativo (`42`) o con el prefijo y el correlativo sin ceros (`OT-42`). Una patente del formato anterior, como `ABC123`, no coincide con la OT 123 salvo que el prefijo del taller sea `ABC`.
- Clientes y vehículos siguen el permiso `customers.read`, que tienen los tres roles. Las OT aplican el alcance del Mecánico.
- La consulta exige al menos 2 caracteres, salvo un correlativo de OT de un dígito.

## 4. Filtros de OT (HIS-05)

- La fecha del filtro es la **fecha de ingreso** (`receivedAt`), que es la que ve Recepción en el tablero y la lista.
- Una fecha de calendario abarca el día completo en Argentina (UTC−3, sin horario de verano): `receivedFrom=2026-12-09` empieza a las 00:00 y `receivedTo=2026-12-09` termina a las 23:59:59.999 de ese día. Antes, `receivedTo` con fecha sola excluía el propio día y usaba medianoche UTC.
- Un rango invertido responde 400 con `fields.receivedTo`.
- Fecha, estado y mecánico se combinan. El filtro de mecánico nunca amplía lo que ve un Mecánico.

## 5. Auditoría (HIS-04)

- **Qué se audita:** el PDF no lo detalla. Se toma como referencia la pantalla de Figma: altas, correcciones y devoluciones de cobros, y cambios de precio de productos del catálogo. Los presupuestos no se auditan aparte porque cada emisión ya guarda una copia inmutable con precios y descripciones (TS-43).
- **Alcance de TS-59:** la tabla `evento_auditoria`, `AuditService` y la consulta. Los cobros (TS-47 y TS-49) y el catálogo (TS-51) todavía no existen. Cada uno registrará sus eventos al implementarse, importando `AuditModule`.
- **Transacción obligatoria:** `AuditService.record(tx, access, event)` solo acepta la transacción de la operación auditada. Si la operación se revierte, el evento también.
- **Solo agregar:** un trigger rechaza `UPDATE` y `DELETE`, igual que en el historial de estados.
- **Datos:** usuario (FK compuesta a la pertenencia del mismo taller), fecha, acción (`payment.registered`, `payment.corrected`, `payment.refunded` o `product.priceChanged`), entidad y su id, número visible del registro (`reference`), cambios `{ campo: { from, to } }` y detalles opcionales. Los importes se guardan como texto decimal, sin pasar por float.
- **Consulta:** `GET /api/audit-events`, solo para Dueño/Administrador (`audit.read`). Se pagina por cursor y se filtra por entidad.

## Pendiente

- Conectar los cobros (TS-47 y TS-49) y los precios del catálogo (TS-51) con `AuditService.record`.
- La pantalla de Auditoría del frontend no forma parte de TS-60.
