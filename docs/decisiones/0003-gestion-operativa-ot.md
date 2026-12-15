# 0003 · Gestión operativa de la OT, tablero e historial de estados

- **Estado:** adoptada para TS-36. El equipo puede revisarla en el PR.
- **Fecha:** 8 de diciembre de 2026.
- **Historias:** OT-04 a OT-08, OT-12, OT-13 y HIS-03. Continúa el alta de TS-34.
- **Alcance:** solo backend. El tablero y las pantallas los implementa otra persona con el [contrato de la API](../../README.md#gestión-operativa-ts-36).

## 1. Estados

Son ocho, sin «Pasado a facturación». Facturación y cobros tienen su propio estado y saldo, y no cambian el estado operativo.

| Valor API            | Nombre visible       | Final |
| -------------------- | -------------------- | ----- |
| `RECEIVED`           | Ingresado            |       |
| `IN_DIAGNOSIS`       | En diagnóstico       |       |
| `AWAITING_APPROVAL`  | Esperando aprobación |       |
| `IN_REPAIR`          | En reparación        |       |
| `IN_TESTING`         | En pruebas           |       |
| `READY_FOR_DELIVERY` | Listo para entregar  |       |
| `DELIVERED`          | Entregado            | Sí    |
| `CANCELLED`          | Cancelado            | Sí    |

**Finalizada** (OT-13) equivale a `READY_FOR_DELIVERY`. Al pasar a ese estado se registra `finishedAt`, y al entregar, `deliveredAt`. Una orden entregada o cancelada no admite más cambios: ni de estado, ni de diagnóstico, ni de mecánico, ni de ítems.

## 2. Transiciones y roles

El mapa vive en `backend/src/modules/work-orders/status.ts`. Cada transición es **técnica**, que puede hacer cualquier rol incluido el Mecánico, o **de gestión**, reservada a Dueño y Recepción con `workOrders.manage`.

| Desde                | Técnicas (todos)                   | De gestión (Dueño, Recepción)                       |
| -------------------- | ---------------------------------- | --------------------------------------------------- |
| `RECEIVED`           | `IN_DIAGNOSIS`                     | `CANCELLED`                                         |
| `IN_DIAGNOSIS`       | `IN_REPAIR`                        | `AWAITING_APPROVAL`, `CANCELLED`                    |
| `AWAITING_APPROVAL`  | —                                  | `IN_REPAIR`, `IN_DIAGNOSIS`, `CANCELLED`            |
| `IN_REPAIR`          | `IN_TESTING`, `READY_FOR_DELIVERY` | `AWAITING_APPROVAL`, `CANCELLED`¹                   |
| `IN_TESTING`         | `IN_REPAIR`, `READY_FOR_DELIVERY`  | `CANCELLED`¹                                        |
| `READY_FOR_DELIVERY` | —                                  | `DELIVERED`, `IN_REPAIR` (reapertura), `CANCELLED`¹ |

¹ Agregadas en TS-38 ([0004](0004-recepcion-cancelacion-pdf-ot.md)): se puede cancelar desde cualquier estado no final.

- Solo se entrega desde `READY_FOR_DELIVERY`.
- **Cancelar exige un motivo** (`note`). En las demás transiciones la observación es opcional.
- Al reabrir de `READY_FOR_DELIVERY` a `IN_REPAIR`, `finishedAt` vuelve a `null`.
- La ficha devuelve `allowedTransitions`, la lista de próximos estados que puede elegir **quien consulta**. El frontend no necesita duplicar el mapa.

## 3. Historial (OT-12, HIS-03)

- Tabla `historial_estado_ot`: estado anterior, estado nuevo, usuario, fecha y observación. El alta escribe la primera fila (`null` → `RECEIVED`) con la misma fecha que la orden. La migración creó esa fila para las órdenes existentes.
- El cambio de estado y su fila de historial se guardan en **la misma transacción**. Si la transición se rechaza por estado esperado viejo, transición inválida, permiso o motivo faltante, no cambia nada.
- Un trigger impide modificar o borrar filas del historial.

## 4. Concurrencia

- Toda operación que modifica una OT la bloquea con `SELECT … FOR UPDATE` dentro de su transacción.
- El cambio de estado exige `expectedStatus` y `expectedStatusVersion` de la ficha o del tablero. La versión aumenta en cada transición, incluso si la orden vuelve a un estado anterior. Una vista desactualizada recibe 409 `STATUS_CHANGED` con `currentStatus` y `currentStatusVersion`.
- La asignación de mecánico bloquea la pertenencia elegida con `FOR SHARE`. Así una baja simultánea no deja asignado a un mecánico inactivo.

## 5. Visibilidad y mecánico responsable (OT-05, OT-07)

- Dueño y Recepción ven todas las órdenes del taller.
- **El Mecánico ve sus órdenes asignadas y las que no tienen mecánico.** Las asignadas a otro mecánico responden 404, igual que una orden de otro taller, tanto en el tablero como en la ficha, el historial y las acciones.
- Solo Dueño y Recepción asignan o quitan mecánico (`workOrders.assign`). Se acepta únicamente un usuario con rol Mecánico o Dueño/Administrador y estado activo en el mismo taller. Cualquier otro caso responde el mismo 400, sin revelar la causa.
- Cuando un Mecánico diagnostica, cambia el estado o carga un ítem de una orden sin asignar, **la toma**: queda como mecánico responsable.

## 6. Diagnóstico (OT-04)

`diagnosis` y `technicalNotes` son columnas propias. El diagnóstico conserva el problema informado al ingreso (`reportedIssue`). Desde TS-70 solo se corrige mediante la edición auditada de la OT, que guarda el texto anterior, el nuevo, el motivo, el autor y la fecha en la misma transacción. Cada guardado registra quién y cuándo (`diagnosisBy`, `diagnosisAt`). Editar el diagnóstico no agrega filas al historial de estados.

## 7. Servicios y repuestos (OT-08)

- Tabla `item_ot` con tipo `SERVICE` o `PART`, descripción, código opcional y cantidad decimal exacta (hasta 3 decimales, mayor que cero). La cantidad viaja como texto en las respuestas.
- **Sin precios** en esta etapa. Los importes se definirán con Presupuestos y Cobros.
- **Idempotencia:** el cliente genera un `operationId` (UUID) por carga, único por taller.
  - Un reintento con los mismos datos devuelve la línea existente con 200, en lugar del 201 del alta.
  - Si llegan reintentos simultáneos, uno crea la línea y los demás reciben la misma.
  - Reusar el id con otros datos o en otra orden responde 409 `OPERATION_ID_REUSED`.
- **No se borran:** una línea se anula una sola vez, con motivo, y queda visible en la ficha. Un trigger impide borrar líneas o cambiarlas después de cargadas.
- **Stock (TS-53):** una línea con producto de catálogo se guarda junto con su consumo, con el mismo `operationId`. La devolución explícita agrega un movimiento compensatorio vinculado a la salida original. La anulación conserva su propia operación en la OT.

## 8. Tablero (OT-07)

- `GET /api/work-orders` devuelve por defecto las órdenes activas, de la más recientemente movida a la más antigua, con un tope de 200.
- Si hay más órdenes que el tope, `truncated` vale `true`. El frontend puede filtrar por estado, mecánico (o `unassigned`) y rango de ingreso, o pedir un `limit` de hasta 500.
- Las columnas del tablero las arma el frontend agrupando por `status`.
