# 0004 · Datos de recepción, fotos, cancelación y PDF de la OT

- **Estado:** adoptada para TS-38. El equipo puede revisarla en el PR.
- **Fecha:** 9 de diciembre de 2026.
- **Historias:** OT-09, OT-10, OT-11, OT-14 y OT-15. Continúa [0003 · Gestión operativa de la OT](0003-gestion-operativa-ot.md).
- **Alcance:** solo backend. Las pantallas las hace otra persona con el [contrato de la API](../../README.md#recepción-fotos-cancelación-y-pdf-ts-38).

## 1. Entrega estimada y checklist (OT-09, OT-11)

- El checklist es **fijo**, según el diseño de Figma: combustible, daños y accesorios, y pertenencias. Las fotos se cargan aparte. Si el taller piloto pide más campos, se agregan con una migración. No se hizo configurable por taller porque exigía una pantalla de configuración y versionar las respuestas.
- **Combustible:** una de cinco opciones (`EMPTY`, `QUARTER`, `HALF`, `THREE_QUARTERS`, `FULL`), para que el dato sea comparable entre órdenes.
- **Daños y accesorios** y **pertenencias:** texto libre de hasta 1000 caracteres. Un texto vacío se guarda como `null`.
- **Entrega estimada:** fecha y hora con zona horaria. No puede ser anterior al ingreso; la API y un CHECK de PostgreSQL lo validan.
- Se guardan en columnas propias de la orden, con autor y fecha del último cambio (`receptionUpdatedBy`, `receptionUpdatedAt`).
- `PUT /reception` reemplaza los cuatro datos juntos, como la configuración del taller. Así el formulario siempre envía su estado completo.
- Los editan Dueño y Recepción (`workOrders.open`), los mismos roles que abren la orden. Una orden entregada o cancelada no admite cambios.

## 2. Fotos de la OT (OT-10)

- Una foto de la OT es una **foto del vehículo ligada a la orden**: la tabla `foto_vehiculo` suma `orden_trabajo_id`. La foto aparece en la ficha de la OT y en la galería del vehículo.
- Usa el mismo almacenamiento privado (R2), los mismos formatos (JPEG, PNG y WebP) y el mismo tope de 2 MB y 24 megapíxeles. El archivo también se valida por su contenido.
- Una FK compuesta `(taller_id, orden_trabajo_id, vehiculo_id)` garantiza que la foto sea del mismo taller y del mismo vehículo que la orden.
- La visibilidad de la orden se aplica también al listado y la lectura de sus fotos desde la galería del vehículo. Otro taller o un mecánico sin acceso a la orden recibe 404 al consultar la foto. La ruta de la orden sirve únicamente sus propias fotos.
- Puede cargar fotos cualquier rol con `workOrders.diagnose`, incluido el Mecánico, que suele tomarlas en el taller.
- El tope de 20 fotos incluye las confirmadas y las reservas vigentes. Una carga fallida libera su cupo y conserva la referencia del objeto para la limpieza diferida.
- La reserva y la confirmación se ejecutan con la orden bloqueada. Si se cierra la orden durante la subida, la carga se descarta y devuelve 409.

## 3. Cancelación (OT-14)

- Corrige la regla de 0003: **se puede cancelar desde cualquier estado no final**. Incluye En reparación, En pruebas y Listo para entregar, por ejemplo cuando el cliente retira el auto sin reparar.
- La cancelación sigue siendo una transición de gestión, que hacen solo Dueño y Recepción con `POST /status` y `status: "CANCELLED"`. No se agregó otra ruta.
- El motivo es obligatorio: un texto vacío o hecho solo de espacios se rechaza con 400.
- La orden **no se borra**. El historial guarda estado anterior, motivo, usuario y fecha en la misma transacción, y la orden registra `cancelledAt`.
- Una orden cancelada no vuelve a ningún estado.

## 4. PDF de la OT (OT-15)

- `GET /api/work-orders/:id/pdf` responde con el mismo alcance que la ficha: otro taller u otro mecánico recibe 404.
  - Se entrega `inline` con nombre `OT-0001.pdf`: el navegador lo puede mostrar, imprimir o descargar.
  - No se guarda: se genera en cada pedido y se responde con `Cache-Control: private, no-store`.
- **Contenido:**
  - Datos del taller: nombre, CUIT, domicilio, contacto y logo si hay.
  - Número y estado de la orden.
  - Fechas: ingreso, entrega estimada, finalización, entrega y cancelación con su motivo.
  - Cliente, vehículo y kilometraje.
  - Problema informado y checklist.
  - Diagnóstico y mecánico.
  - Servicios y repuestos vigentes, sin las líneas anuladas.
  - Espacio para las firmas del cliente y del taller.
  - Pie de documentos del taller.
  - La aclaración «Documento interno, no válido como factura».
- No lleva **precios** ni **fotos**. Las fotos quedan en la ficha, para que el PDF sea liviano y rápido de generar.
- **Librería:** `pdfkit`, en JavaScript puro. No necesita navegador ni binarios en la imagen Docker.
  - Usa las fuentes estándar del PDF.
  - Los caracteres que no existen en esas fuentes (emojis, flechas, otros alfabetos) se imprimen como `?` en lugar de símbolos rotos.
  - El logo se convierte a PNG con `sharp`, porque el PDF no admite WebP. Si el logo falta o no se puede leer, el PDF sale igual.
- **Zona horaria:** las fechas se muestran en hora de Argentina (`America/Argentina/Buenos_Aires`), según el supuesto de un taller argentino. Si en el futuro hay talleres en otras zonas, se guardará la zona en la configuración.
