# 0006 · Estados del presupuesto y órdenes de trabajo

- **Estado:** adoptada para TS-42. El equipo puede revisarla en el PR.
- **Fecha:** 9 de diciembre de 2026.
- **Historias:** PRE-06, PRE-07 y PRE-08. Continúa [0005 · Presupuestos](0005-presupuestos.md).
- **Alcance:** solo backend. Las pantallas las hace otra persona con el [contrato de la API](../../README.md#estados-y-órdenes-de-trabajo-ts-42).

## 1. Estados (PRE-06)

- Cuatro estados: **Borrador**, **Enviado**, **Aceptado** y **Rechazado**.
- Transiciones: Borrador → Enviado (TS-41), y Enviado → Aceptado o Rechazado. Aceptado y Rechazado son **finales**.
  - TS-43 permite emitir una nueva versión de un Enviado. Tras un rechazo se crea otro presupuesto. El [contrato de versiones](../../README.md#versiones-y-vencimiento-ts-43) describe la revisión.
  - No hay estado Vencido: el vencimiento se calcula con `validUntil`.
- Solo Dueño y Recepción (`estimates.manage`) registran decisiones.
- Cada decisión guarda usuario y fecha en el presupuesto. Las transiciones son lineales y finales, así que alcanza con esas columnas para conservar el historial sin una tabla aparte.
- El rechazo admite un motivo opcional de hasta 500 caracteres.
- **Aceptación ligada a la copia emitida:** el pedido indica la `version` que aceptó el cliente y debe coincidir con la vigente. Se guarda en `version_aceptada`, con una FK compuesta a `version_presupuesto`. `version` tiene que ser un entero JSON: `true` o `"1"` se rechazan con 400, sin conversión.
- **No se acepta un presupuesto vencido** (409). El taller puede emitir una nueva versión con vigencia actualizada (TS-43). Sí se puede rechazar.
- Si un cambio se rechaza, el presupuesto queda como estaba: cada decisión bloquea el presupuesto (`SELECT … FOR UPDATE`) y valida dentro de la misma transacción.
- La copia emitida se guarda al marcar como Enviado (TS-41), en la misma transacción que el cambio de estado. El PDF de un Aceptado o un Rechazado sigue saliendo de esa copia.

## 2. Conversión en OT (PRE-07)

- Solo un presupuesto **Aceptado** se convierte. Además de `estimates.manage` exige `workOrders.open`; hoy ambos permisos corresponden a Dueño y Recepción.
- **Datos obligatorios de la OT:** se piden al convertir, con el mismo cuerpo que `POST /api/work-orders`. El alta reutiliza `WorkOrdersService.create` dentro de la transacción del presupuesto, con la misma numeración, el mismo historial inicial y la misma titularidad del vehículo.
  - Se usan el cliente y el vehículo registrados de la versión aceptada. En las copias emitidas antes de TS-43, esas referencias se leen de la cabecera del presupuesto.
  - Si es de un contacto o tiene el vehículo descripto a mano, se elige uno existente o se da de alta en la misma transacción.
  - El presupuesto conserva el contacto original: la cotización aceptada no se modifica.
- **Qué se copia:** solo el vínculo. La OT no recibe ítems ni precios, porque sus ítems representan el consumo real y el stock se descuenta recién al registrarlo. La ficha de la OT muestra número e id del presupuesto, sin importes, porque el Mecánico también la ve.
- **Una sola OT por presupuesto:**
  - El vínculo es `presupuesto.orden_id`, con UNIQUE `(taller_id, orden_id)` y FK compuesta a la OT del mismo taller.
  - La conversión bloquea el presupuesto. Una solicitud simultánea espera, encuentra el vínculo y devuelve la misma OT con 200.
  - Un reintento posterior también devuelve la OT existente, aunque el cuerpo sea distinto: se interpreta como reintento, no como un pedido nuevo.
- Si el alta falla (por ejemplo, una patente repetida), la transacción revierte la OT, el cliente o vehículo nuevo, el número de OT y el vínculo.

## 3. Presupuesto desde una OT (PRE-08)

- `POST /api/estimates/from-work-order` crea un Borrador con el cliente y el vehículo registrados de la OT.
  - Las observaciones toman el diagnóstico o, si falta, el problema informado, recortados a 2000 caracteres, salvo que se envíe `notes`.
  - No copia ítems: se cotizan a mano.
- El vínculo `orden_origen_id` no cambia nunca. Al editar el Borrador, el cliente y el vehículo deben seguir siendo los de la OT.
- La OT tiene que ser del taller (404 si no) y no estar entregada ni cancelada (409). El alta la bloquea con el mismo `FOR UPDATE` que sus cambios de estado: una cancelación simultánea se serializa con el alta.
- Los UUID de cliente y vehículo se comparan en minúsculas, al convertir y al editar.
- Se pueden crear varios presupuestos desde una OT, por ejemplo un adicional encontrado durante la reparación.
- Un presupuesto creado desde una OT ya está ligado a ella, así que **no se convierte** en otra OT (409). Aceptarlo no cambia el estado de la OT: Recepción la mueve con el flujo de estados de TS-36, por ejemplo desde Esperando aprobación.
- `GET /api/estimates?workOrderId=…` lista los presupuestos ligados a una OT por cualquiera de los dos vínculos.

## 4. Protección en PostgreSQL

- Los valores nuevos del enum van en una migración propia (`202612100002_estimate_statuses`), porque PostgreSQL no permite usarlos en la misma transacción que los crea.
- CHECK en `202612100003_estimate_decisions`:
  - autor, fecha y versión de la aceptación juntos y solo en Aceptado;
  - autor y fecha del rechazo juntos y solo en Rechazado; el motivo, únicamente con el rechazo;
  - OT generada solo en Aceptado, con autor y fecha;
  - nunca los dos vínculos a la vez;
  - un presupuesto desde OT siempre tiene cliente y vehículo registrados.
- El trigger `presupuesto_transiciones`:
  - admite solo las transiciones permitidas;
  - impide cambiar datos comerciales fuera del Borrador;
  - impide modificar una decisión ya registrada;
  - impide cambiar el vínculo con la OT de origen o con la OT generada.

## Pendiente

- Cambiar automáticamente el estado de la OT de origen al aceptar el presupuesto.
- Avisos o tareas por presupuestos próximos a vencer.
