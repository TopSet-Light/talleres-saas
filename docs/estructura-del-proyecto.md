# Estructura del proyecto

## Alcance de este documento

Organización sugerida para desarrollar el backlog de `requeriments/Requerimientos-SaaS-Talleres (1).pdf`, especialmente el mapa de épicas (p. 5), las funcionalidades (pp. 6–16), el backlog técnico (p. 17) y el modelo y navegación (p. 18). El [README](../README.md#migraciones-y-datos-de-prueba) documenta el esquema inicial implementado en el punto 07 y sus comandos de uso.

Se conserva el monorepo confirmado: frontend React + Vite + TypeScript, backend NestJS + Prisma y PostgreSQL. Esta propuesta define dónde guardar cada parte; **no implementa módulos, modelos, migraciones, rutas ni pantallas futuras**. Los nombres de carpetas son una convención propuesta en inglés, mientras la interfaz del producto usa español argentino.

## Raíz del repositorio

```text
/
├── README.md                         Producto, alcance y arranque local
├── AGENTS.md                         Instrucciones de trabajo para Codex
├── VERIFICATION.md                   Evidencia de verificaciones y pendientes
├── .github/
│   ├── workflows/ci.yml              Instalación, lint, formato, Prisma, compilación y pruebas
│   └── pull_request_template.md      Descripción y verificación del cambio
├── docs/
│   ├── estructura-del-proyecto.md    Este mapa de carpetas y responsabilidades
│   └── requeriments/
│       └── Requerimientos-SaaS-Talleres (1).pdf
├── frontend/                         Aplicación web
├── backend/                          API y esquema Prisma
├── docker-compose.yml               Frontend, API, PostgreSQL y volumen local
├── docker-compose.prod.yml          Despliegue en Coolify
├── .dockerignore                     Contexto raíz de ambos Dockerfiles
├── .env.example                      Variables de ejemplo sin secretos reales
├── .gitignore
├── package.json                      Scripts coordinados y versión de pnpm
├── pnpm-workspace.yaml               Paquetes frontend y backend
└── pnpm-lock.yaml                    Dependencias reproducibles
```

Se respeta el nombre real `docs/requeriments/` y el nombre del PDF agregado al repositorio. No crear otra copia en `docs/requisitos/`. La configuración de despliegue está en `docker-compose.prod.yml`, `frontend/Dockerfile` y `frontend/nginx.conf`. Los pasos para Coolify están en el [README](../README.md#despliegue-en-coolify). Extraer contratos compartidos cuando haya una necesidad real, sin exponer tipos de Prisma al navegador.

## Arquitectura de producción

![Arquitectura de TS Garage en DigitalOcean con Coolify, tráfico HTTPS, redes Docker, volúmenes y pendientes de operación](imagenes/arquitectura-produccion.png)

- **Dominio y tráfico.** NIC Argentina delega `tsgarage.com.ar` a Cloudflare. El registro `A` está en **Solo DNS** y el navegador se conecta por HTTPS al Droplet `topset-prod-01`. Traefik, gestionado por Coolify, termina HTTPS con Let’s Encrypt. El puerto `80` sirve para la validación HTTP del certificado y la redirección a HTTPS. La landing `topset-software.com.ar` se aloja en Vercel.
- **Aplicación y almacenamiento.** Nginx sirve React compilado y reenvía `/api` a NestJS en el puerto interno `3000`. Prisma aplica las migraciones al arrancar la API y se conecta a PostgreSQL 17 en una red privada. El volumen `postgres_data` conserva la base y `workshop_files` conserva los logos privados. Coolify publica el dominio del frontend a través de Traefik.
- **Entrega y administración.** La GitHub App da acceso al repositorio. Coolify toma `main` al iniciar un despliegue manual. El panel se administra por túnel SSH. **Deployment Logs** muestra los despliegues, **Runtime Logs** muestra los contenedores y **Proxy → Logs** muestra Traefik y la emisión de certificados.
- **Integraciones.** Google OAuth usa `https://tsgarage.com.ar/api/auth/google/callback`. Resend se usa para correos de acceso, invitación y recuperación. El 7 de diciembre de 2026 se verificaron el DNS público, el certificado HTTPS y la respuesta `200` de `/api/health` con PostgreSQL disponible.

El [seguimiento opcional de errores](../README.md#seguimiento-de-errores-con-better-stack) se configura en `frontend/src/app/observability/errorTracking.ts` y `backend/src/common/error-tracking.ts`. Cada aplicación filtra los eventos antes de enviarlos a su propio DSN. El Compose de producción separa el argumento público de compilación de la variable de ejecución de la API.

La [medición opcional de rendimiento](../README.md#rendimiento-de-usuarios-reales-con-better-stack) se inicia desde `frontend/src/main.tsx`. El módulo `frontend/src/app/observability/rum.ts` valida el entorno, carga el tag y filtra las métricas. El cliente de errores de React queda aislado del cliente global del tag.

TS-32 incorpora Cloudflare R2 como almacenamiento opcional para fotos de vehículos. Al habilitarlo, la API guarda las imágenes en un bucket privado y conserva sus metadatos en PostgreSQL. El Compose de producción admite las variables de R2 descritas en la [configuración de fotos](../README.md#fotos-de-vehículos-ts-32).

TS-66 (TEC-09) incorpora el servicio `backup` al Compose de producción y los comandos en `scripts/backups/`. Coolify programa una copia de PostgreSQL comprimida hacia un bucket privado e independiente de R2 y una revisión diaria de ocupación. La puesta en marcha y verificación de la restauración se describen en la [guía operativa](operacion/backups-produccion.md).

### Pendientes de configuración o verificación

| Prioridad                    | Pendiente                                                                                                                    | Cómo comprobarlo                                                                                        |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Antes de cargar datos reales | Copias externas de PostgreSQL, `workshop_files` y la configuración de Coolify. Guardar el `APP_KEY` de Coolify por separado. | Restaurar la base y los archivos en un entorno descartable y comprobar que la aplicación pueda leerlos. |
| Antes de abrir el piloto     | Verificar los correos de alta, invitación y recuperación con casillas controladas.                                           | Confirmar la entrega en Resend y completar cada recorrido desde `tsgarage.com.ar`.                      |
| Operación del VPS            | Monitoreo externo de `/api/health`, alertas de disco y memoria y revisión de la rotación de logs.                            | Comprobar la recepción de alertas y la retención de logs sin afectar el servidor de producción.         |
| Seguridad del acceso         | Confirmar 2FA del panel, SSH limitado a la IP de administración y actualizaciones de seguridad de Ubuntu.                    | Revisar la configuración efectiva en Coolify, el firewall de DigitalOcean y el Droplet.                 |
| Si se quiere automatizar     | Activar **Deploy on push** y configurar un webhook HTTPS accesible desde GitHub con el panel protegido.                      | Tras un merge a `main`, comprobar la entrega del evento y el commit en **Deployment Logs**.             |

El proxy y WAF de Cloudflare, un sistema de reporte de excepciones como Sentry y la publicación de imágenes en GHCR son ampliaciones opcionales del diagrama inicial. Coolify compila desde el repositorio y el tráfico web llega al VPS con TLS gestionado por Traefik. Si se activa el proxy de Cloudflare, revisar TLS y la cadena de IP que usa la API para limitar intentos de autenticación.

## Estado actual y crecimiento

Actualmente existen la pantalla de salud en `frontend/src/App.tsx`, su prueba y estilos, y los módulos `health/` y `database/` directamente en `backend/src/`. El punto 07 incorpora taller, usuario, pertenencia, cliente, vehículo y titularidad en `backend/prisma/schema.prisma`, migraciones SQL, seed explícito de demostración y pruebas de integración en `backend/test/integration/`, con lanzador en `backend/scripts/test-data.cjs`. Se conservan las ubicaciones de los módulos actuales.

El punto 08 (TS-19) incorpora en el frontend `src/app/` (rutas y layout), `src/features/auth/`, `src/features/users/` y `src/shared/`; la pantalla de salud se conserva en `App.tsx` y se muestra en la ruta `/estado`. En el backend agrega `src/config/`, `src/common/`, `src/mail/`, `src/modules/auth/` y `src/modules/users/`. Por ahora el alta del taller vive en `modules/auth/` porque se crea junto con su dueño; `modules/workshops/` se creará cuando haya operaciones propias del taller. Las decisiones están en `docs/decisiones/0001-acceso.md`. TS-20 agrega `src/modules/workshop-settings/` (configuración comercial, logo y numeración por taller) y `src/modules/files/` (almacenamiento privado en disco), y suma al módulo de acceso la recuperación de contraseña y el ingreso con Google (`docs/decisiones/0002-recuperacion-configuracion-google.md`).

TS-22 usa la API HTTPS de Resend dentro de `src/mail/` en desarrollo y producción. El mismo servicio envía registro, invitaciones y recuperación; la configuración está en [resend.md](resend.md).

TS-26 agrega `backend/src/modules/customers/` para el alta, la búsqueda, la ficha y la lectura de vehículos asociados (CLI-01 a CLI-04). La consulta usa la relación de titularidad actual de Prisma y devuelve identificadores y datos de ficha compatibles con EP-03. TS-28 agrega el archivado, las advertencias de duplicados y la disponibilidad del historial comercial por categoría en el mismo módulo. El contrato está en la [API de clientes](../README.md#api-de-clientes).

TS-27 agrega `frontend/src/features/customers/` con el listado, la ficha y el formulario de alta y edición. Las rutas `/clientes` usan el layout autenticado y los permisos de lectura y escritura de la sesión. Los pedidos a TS-26 usan el cliente HTTP compartido.

Clientes y Vehículos comparten los esqueletos de carga en `shared/ui/RecordSkeleton.tsx` y los estilos de transiciones en `shared/ui/record-page.css`. Las transiciones de vista nativas son progresivas y respetan la preferencia de movimiento reducido.

TS-29 suma el historial, el archivado y la revisión de duplicados al módulo de Clientes usando TS-28. El formulario conserva los datos al revisar coincidencias y continúa sobre el identificador devuelto por el guardado. Los componentes de historial y revisión viven en `components/` y usan `styles/customer-operations.css`.

El historial presenta los campos de cada movimiento cuando vienen informados. Usa el número o título como encabezado y el identificador como respaldo. El detalle admite descripción, fecha, estado e importe.

Acceso, Clientes, Empleados y Configuración del taller agrupan sus pantallas en `pages/`, sus operaciones HTTP en `api/`, sus estilos en `styles/` y sus pruebas en `tests/`. Acceso conserva el proveedor y los hooks de sesión en `providers/session.tsx`. Clientes reúne sus etiquetas y el formato en `lib/format.ts`.

En Acceso, `pages/local/` agrupa el ingreso por email y contraseña, el registro, la verificación del correo y la recuperación. `pages/google/` contiene el paso para completar el alta con Google. `pages/account/` reúne Mi perfil y la confirmación de cierre de sesión. `pages/invitations/` contiene la aceptación de invitaciones. El botón compartido de Google vive en `components/GoogleAccess.tsx` y aparece en el ingreso, el registro y la aceptación de invitaciones (TS-79).

Órdenes, Presupuestos y Liquidaciones integran sus lectores mediante `CUSTOMER_HISTORY_READERS`. Clientes verifica la ficha con el taller de la sesión antes de invocar a cada lector. El lector de pagos consulta los movimientos de las órdenes ingresadas a nombre del cliente y aplica el permiso `pricing.manage`.

TS-30 agrega `backend/src/modules/vehicles/` para el alta, la ficha, la búsqueda y el historial de vehículos. Comparte la proyección de ficha con la consulta de vehículos de Clientes y usa el esquema de patente y titularidad existente. EP-04 prevé conectar su lector mediante `VEHICLE_HISTORY_READER` en el módulo de Vehículos. El [contrato de la API](../README.md#api-de-vehículos) describe los estados del historial.

TS-32 mantiene las observaciones, los períodos de titularidad y las rutas de fotos en `backend/src/modules/vehicles/`. `backend/src/modules/files/` contiene el adaptador de R2 y el detector de formato compartido con los logos. La tabla `foto_vehiculo` guarda metadatos y vincula cada objeto al vehículo y al taller. [Contrato de fotos y configuración](../README.md#fotos-de-vehículos-ts-32)

TS-31 agrega `frontend/src/features/vehicles/` con las pantallas de listado, ficha, alta, edición y lectura de kilometraje de la visita. La ruta `/vehiculos` se integra con la navegación y la ficha de Clientes. El hook de consultas que usaba Clientes se comparte en `src/shared/api/useQuery.ts`.

La búsqueda de Clientes y la de Vehículos por titular comparten la condición de nombre de `backend/src/modules/customers/customer-name.ts`. Los listados de Clientes y Vehículos usan `shared/ui/DirectoryPager.tsx` para conectar `RecordPagination`, que también usa Presupuestos, con el contrato de paginación de `backend/src/common/record-page.ts`. La migración `202612160008_vehicle_delete` retira la titularidad inicial al eliminar un vehículo sin historial vinculado. Las fichas usan `shared/ui/ProfileFormModal.tsx` para editar y registrar vehículos sin perder el contexto. Los listados de Clientes y Vehículos reutilizan `shared/ui/Modal.tsx` para abrir los formularios de alta y edición y confirmar el archivado. Los formularios también se comparten con las rutas de alta y edición directa. La API archiva el vehículo con su campo `active`.

TS-33 incorpora las secciones de observaciones, fotos y titularidad en `frontend/src/features/vehicles/components/`. Vehículos y Clientes comparten en `frontend/src/shared/ui/` el encabezado (`RecordHeading.tsx`), el error de carga (`RecordLoadError.tsx`), el estado (`RecordStatus.tsx`), los filtros, la paginación móvil y la hoja de acciones (`DirectoryControls.tsx`), con los estilos de `record-page.css`. El alta y el cambio de titular comparten el selector de clientes. Las miniaturas se cargan desde la ruta privada de la API con la sesión del navegador.

La API valida la decodificación de las fotos con Sharp en `backend/src/modules/vehicles/vehicle-photo-image.ts`. El servicio de fotos registra los intentos de carga en `foto_vehiculo` antes de escribir en R2 y retira las cargas interrumpidas cuando se recuperan PostgreSQL y R2.

TS-34 incorpora `backend/src/modules/work-orders/` y la tabla `orden_trabajo`. El alta coordina los servicios de Clientes y Vehículos, `VehiclesService.recordIntake` y `NumberingService.allocate` dentro de una transacción. Las claves compuestas de PostgreSQL vinculan el cliente, el vehículo y el creador con el mismo taller de la orden. [Contrato de la API de órdenes de trabajo](../README.md#api-de-órdenes-de-trabajo)

TS-35 agrega `frontend/src/features/work-orders/` con el formulario de ingreso y la ficha de la OT. El formulario reutiliza las consultas de búsqueda y campos de Clientes y Vehículos. Inicio y la ficha de vehículo ofrecen accesos al mismo flujo.

TS-37 incorpora `/ordenes` al mismo módulo y conecta el tablero y la ficha con las operaciones de TS-36. Ambos usan el formulario de estado y las transiciones que devuelve la API para el rol de la sesión. La ficha agrega las secciones de diagnóstico, repuestos y servicios e historial.

TS-67 incorpora la selección de etapas y controles por taller en `work-orders/pages/OrderSettingsPage.tsx`. La API valida las transiciones en `work-orders/status.ts` y conserva los nombres de los controles en cada revisión. También separa el tablero y la lista en `work-orders/components/BoardOrders.tsx` y agrega `VehicleInspection.tsx` al resumen. El servidor consulta y guarda versiones del control general en `control_vehiculo`, con claves compuestas por taller, orden y autor. Las reglas de presentación del control en PDF y los recuentos se encuentran en `backend/src/modules/work-orders/inspection.ts`. [Uso y permisos](../README.md#tablero-lista-y-control-general-ts-67)

TS-73 separa Activas e Historial en `WorkOrdersBoardPage.tsx`. El componente `shared/ui/RecordPagination.tsx` comparte los tamaños y la navegación con Presupuestos. En `backend/src/modules/work-orders/order-page.ts`, PostgreSQL filtra por taller, rol, estado, fechas y búsqueda antes de seleccionar los identificadores de la página. El tablero usa `row_number()` por estado y el historial ordena por entrega o cancelación. El servicio consulta detalles e indicadores en la misma instantánea. Se conservan los índices existentes por taller y estado, mecánico y correlativo, sin tablas de archivo ni migraciones.

TS-39 agrega las secciones de Recepción y PDF a la ficha y la confirmación de cancelación al formulario de estado que comparten la ficha y el tablero. Las fotos de órdenes y de vehículos reutilizan los controles de carga y vista previa de `frontend/src/shared/ui/PhotoEvidence.tsx`.

TS-36 suma al mismo módulo del backend:

- `status.ts`: mapa de estados y transiciones por rol.
- `work-order-view.ts`: ficha de la OT y alcance del Mecánico.
- `work-order-edit.ts` aplica las restricciones de edición de TS-70, sincroniza kilometrajes y registra las correcciones en `edicion_orden`. El editor compartido `components/OrderEditor.tsx` se abre desde tablero, lista y ficha.
- `work-order-management.service.ts`: tablero, diagnóstico, mecánico, estados e ítems.

También agrega las tablas `historial_estado_ot` e `item_ot`. Las decisiones están en `docs/decisiones/0003-gestion-operativa-ot.md`.

TS-38 agrega al módulo:

- `work-order-photos.service.ts`: fotos de la OT, guardadas como fotos del vehículo ligadas a la orden.
- `work-order-pdf.ts` y `work-order-pdf.service.ts`: PDF de la orden con `pdfkit`.
- `work-order-lock.ts`: bloqueo de la orden compartido entre servicios.

La carga de fotos comparte con Vehículos `vehicles/vehicle-photo-upload.ts`. Las decisiones están en `docs/decisiones/0004-recepcion-cancelacion-pdf-ot.md`.

TS-41 incorpora `backend/src/modules/estimates/` y las tablas `presupuesto`, `item_presupuesto` y `version_presupuesto`:

- `estimates.service.ts`: alta, listado, edición, ítems, cálculo y envío.
- `estimate-money.ts`: importes decimales exactos y formato en pesos.
- `estimate-view.ts`: ficha del presupuesto y contenido de la copia emitida.
- `estimate-pdf.ts` y `estimate-pdf.service.ts`: PDF comercial con `pdfkit`.

`common/pdf-text.ts` reúne las ayudas de texto compartidas por los PDF de la OT y del presupuesto. `WorkshopSettingsService.readLogoForPdf` prepara el logo para ambos. Las decisiones están en `docs/decisiones/0005-presupuestos.md`.

TS-42 suma al mismo módulo la aceptación, el rechazo, la conversión en OT y el alta desde una OT. La conversión usa `WorkOrdersService.create` dentro de la transacción del presupuesto: `work-orders/` exporta ese servicio y no depende de `estimates/`. Las decisiones están en `docs/decisiones/0006-estados-presupuesto-ot.md`.

TS-43 agrega emisión y consulta de versiones en `estimates.service.ts`, y rediseña el PDF comercial en `estimate-pdf.ts`. La migración `202612100004_estimate_revisions` mantiene la protección de los ítems y de las copias emitidas durante la revisión. El contrato está en [Versiones y vencimiento](../README.md#versiones-y-vencimiento-ts-43).

TS-44 incorpora `frontend/src/features/estimates/` con el listado, la edición de borradores, la ficha, la vista previa de PDF y el mensaje de WhatsApp. Presupuestos y el ingreso de órdenes comparten el buscador `shared/ui/RecordLookup.tsx`. El flujo usa el [contrato de la API de presupuestos](../README.md#api-de-presupuestos-ts-41).

La migración `202612150001_estimate_vehicle_plate` de TS-69 incorpora la patente opcional para presupuestos sin vehículo registrado. La migración `202612150002_estimate_vehicle_fields` añade marca, modelo y año opcionales sin transformar las descripciones históricas. Las versiones conservan los datos comerciales al emitir.

En `frontend/src/features/estimates/components/EstimatePdfViewer.tsx`, la vista móvil carga PDF.js bajo demanda y dibuja la página actual y sus vecinas. El visor y su worker se sirven desde la aplicación. La vista previa, la apertura externa y la descarga reutilizan el PDF obtenido por la API autenticada.

El rediseño de Presupuestos concentra los estilos de la sección en `estimates/styles/estimate-pages.css`. `estimates.css` conserva solo lo que también usan Liquidaciones, los comprobantes y el PDF de la OT. `EstimateWhatsAppDialog.tsx` se abre sobre la ficha y `EstimatePdfPage.tsx` mantiene la vista previa en su propia página.

TS-69 comparte el botón de regreso de Órdenes y Presupuestos en `frontend/src/shared/ui/BackButton.tsx`. El listado conserva sus filtros durante la navegación interna mediante el estado de React Router.

TS-72 reutiliza `shared/ui/RecordActions.tsx` y el editor de borradores desde `EstimatesPage.tsx`. La migración `202612150003_estimate_soft_delete` agrega fecha y autor de eliminación a `presupuesto` con una referencia a la pertenencia del mismo taller. El módulo de presupuestos filtra las bajas en lecturas y escrituras. El listado calcula el total y consulta la página en una misma instantánea de PostgreSQL. La búsqueda por destinatario, número o vehículo y los filtros de estado y vigencia se aplican antes de paginar. El conteo de vínculos en `work-orders/work-order-view.ts` excluye esos borradores.

TS-45 conecta las decisiones de presupuestos con la ficha de OT. La conversión reutiliza `IntakeForm` para cargar los datos de ingreso y el alta desde una orden usa `estimates/pages/EstimateFromOrderPage.tsx`.

TS-46 agrega `estimates/pages/EstimateVersionsPage.tsx` para consultar las copias emitidas. Las revisiones reutilizan el editor de presupuestos y guardan cabecera e ítems con el endpoint de emisión de versiones.

TS-47 incorpora `backend/src/modules/settlements/` para liquidar órdenes y registrar o consultar sus cobros. Las tablas `liquidacion`, `item_liquidacion` y `cobro_ot` conservan el detalle definitivo y los movimientos. El saldo se deriva del total y de los cobros. El módulo usa el bloqueo de Órdenes para serializar escrituras sobre la misma orden y reutiliza la numeración transaccional de Configuración del taller. [Contrato de liquidaciones y cobros](../README.md#api-de-liquidaciones-y-cobros-ts-47)

TS-48 agrega `WorkOrderBilling.tsx` a la ficha de Órdenes. El componente consume el resumen y las operaciones de TS-47 desde `work-orders/api/work-orders.ts` y muestra el detalle definitivo, los anticipos, el saldo y el historial. Las mutaciones usan el mismo bloqueo de UI que las demás acciones de la ficha.

TS-49 amplía `backend/src/modules/settlements/` con el PDF privado del cobro y la tabla `ajuste_cobro_ot`. Cada ajuste referencia el cobro original por taller y orden. El mismo bloqueo de la OT serializa cobros y ajustes, y `AuditModule` registra los movimientos en la misma transacción.

TS-50 agrega `WorkOrderPaymentHistory.tsx` y `WorkOrderPaymentAdjustment.tsx` a la ficha para descargar comprobantes y revisar los ajustes antes de confirmarlos. La UI usa el permiso `payments.adjust` que devuelve la sesión. La API valida ese permiso y aplica los límites de cada movimiento.

TS-51 incorpora `backend/src/modules/products/` y la tabla `producto` con código único por taller. La consulta de stock bajo compara la existencia con el mínimo configurado. El módulo usa `AuditModule` para registrar los precios iniciales. [Contrato de la API de productos](../README.md#api-de-productos-y-stock-bajo-ts-51)

TS-52 incorpora `frontend/src/features/products/` con listado, búsqueda, filtro de stock bajo, ficha y un formulario compartido para alta y edición en modal. El backend registra los cambios de costo y precio en la auditoría. TS-52 también adapta `settlements/payment-receipt.ts` al modelo A4 de Figma.

La migración `202612160007_quick_settlement_breakdown` identifica las liquidaciones rápidas con `liquidacion.rapida`. Para las anteriores usa la descripción fija «Trabajo de la orden · importe global» sin conceptos ni descuento. El primer pago que incorpora conceptos guarda `cobro_ot.desglose` en la misma transacción. Un índice único parcial impide repetirlo por taller y OT. La ficha usa el desglose guardado y la reimpresión solo considera movimientos hasta el folio solicitado.

`billing/components/BillingDialogs.tsx` contiene el selector de OT, los filtros móviles, la liquidación por importe global y el restablecimiento. `BillingRowActions.tsx` arma el botón y el menú de cada fila según lo que permite la orden. En `work-orders/components/`, `WorkOrderBilling.tsx` coordina la cuenta de una orden y delega en `WorkOrderPaymentForm.tsx` (cobro), `WorkOrderSettlement.tsx` (precios, liquidación y complementarias), `WorkOrderPaymentHistory.tsx` y `WorkOrderPaymentAdjustment.tsx`. La ficha de la OT usa el mismo panel sin el encabezado de Cobros. Los comprobantes móviles comparten el visor de PDF de Presupuestos. La migración `202612160006_receipt_work_description` agrega `cobro_ot.descripcion_trabajo` para conservar el texto opcional de cada comprobante sin modificar la OT. La migración `202612160005_settlement_discounts` conserva el tipo, el valor y el importe aplicado del descuento por liquidación. TS-71 comparte `estimates/components/ConceptList.tsx`, `DiscountFields` y `EstimateItemDialog` entre Presupuestos y Cobros. La migración `202612160004_settlement_concepts` conserva los conceptos en cada liquidación inicial y complementaria. La API separa Por cobrar e Historial antes de paginar y mantiene globales los indicadores y el contador de pendientes.

TS-71 (EP-06) incorpora `backend/src/modules/settlements/billing-page.ts` para calcular los indicadores globales del taller y la página filtrada en una sola consulta. El panel `frontend/src/features/billing/` comparte `BackButton` y `RecordPagination` con Presupuestos. La migración `202612160001_manual_settlement` agrega `liquidacion.concepto_manual` para órdenes sin ítems activos. La migración `202612160002_settlement_supplements` agrega `liquidacion_complementaria` y el contador de complementarias de cada pago. `work-orders/components/FinancialStatus.tsx` muestra el estado financiero en la ficha y el listado, separado del estado de la OT. El panel usa el listado del módulo de Liquidaciones y reutiliza el formulario de cobros y el historial de la ficha de OT. En ambas vistas, Cobro parcial permite registrar un anticipo. Tanto Cobro parcial como Cobro total admiten enviar la liquidación inicial junto con el pago a `POST /api/work-orders/:id/payments` en una sola transacción.

La migración `202612160003_payment_receipts` vincula cada cobro con su versión de `control_vehiculo` y agrega un correlativo único por taller. `settlements/payment-receipt.ts` construye el comprobante privado. `work-orders/components/WorkOrderPdf.tsx` comparte la selección del checklist, descarga y envío con el resultado del cobro y el historial. La normalización del teléfono usa `estimates/lib/whatsapp.ts`.

TS-53 incorpora `backend/src/modules/inventory/` y el historial inmutable `movimiento_stock`. El módulo de OT delega la escritura del consumo y de las devoluciones a Inventario dentro de la transacción de la orden. Los cambios de saldo se serializan con un bloqueo de la fila del producto. [Contrato de la API de movimientos](../README.md#api-de-movimientos-de-stock-ts-53)

TS-76 incorpora `backend/src/modules/purchases/` para la mercadería recibida, con las tablas `proveedor`, `codigo_proveedor`, `compra` y `renglon_compra`. Delega el stock a Inventario y las altas y costos a Productos dentro de una sola transacción. La factura y el costo son opcionales desde `202612230002_purchase_optional_document`. `202612230003_purchase_readings` agrega `lectura_compra` para leer facturas con foto: `invoice-image.ts` prepara la imagen, `invoice-reader.service.ts` llama a Cloudflare Workers AI, `invoice-reading.ts` interpreta la respuesta y `purchase-readings.service.ts` aplica cupos, guarda la foto en el bucket privado de R2 y crea el borrador. `202612230004_purchase_photo_hash` guarda la huella de cada foto para no leerla dos veces. `202612280001_purchase_photo_retention` ajusta la retención de fotos a 30 días desde la carga original. `frontend/src/features/purchases/` contiene la carga a mano y con foto, la revisión, el listado de ingresos y su ficha, en rutas bajo `/productos`. Los proveedores viven en este módulo hasta que tengan pantallas propias. [Contrato de la API de compras](../README.md#api-de-compras-recibidas-ts-76)

TS-54 usa `products/api/movements.ts` para las entradas, ajustes y el historial de la ficha. `work-orders/components/WorkOrderItems.tsx` integra el selector del catálogo y reutiliza el formulario de movimientos para las devoluciones.

TS-76 rediseña `frontend/src/features/products/`: `components/StockBadge.tsx` reúne el estado de stock y el error de consulta, `components/ProductPicker.tsx` es el selector del catálogo que usa la OT y `components/ProductWorkOrders.tsx` lista las órdenes donde se usó el producto. `lib/stock.ts` suma los estados Sin stock, Bajo mínimo y Disponible y los cálculos exactos de faltante y saldo. En el backend, `ProductsService` agrega el uso de 30 días al listado y la consulta `GET /api/products/:id/work-orders`, ambos con `inventory.read`.

TS-55 incorpora `backend/src/modules/dashboard/` para los indicadores de Inicio y las consultas de pendientes de Recepción. El módulo consulta OT y presupuestos del taller y reutiliza las consultas de Liquidaciones y cobros y Productos y stock. [Contrato de la API del dashboard](../README.md#api-del-dashboard-ts-55)

`frontend/src/features/dashboard/` organiza Inicio en `pages/HomePage.tsx`, los indicadores y las listas en `components/`, las consultas en `api/`, y los estilos y las pruebas en `styles/` y `tests/`. Reutiliza las rutas de las fichas, los formatos de los módulos y el encabezado autenticado.

TS-59 conecta el historial de Vehículos con `work-orders/work-order-history.reader.ts`, que se registra como `VEHICLE_HISTORY_READER` sin importar `WorkOrdersModule`. El historial de Clientes usa `work-orders/work-order-customer-history.reader.ts` y `estimates/estimate-customer-history.reader.ts` del mismo modo. Agrega `backend/src/modules/search/`, que reutiliza las consultas de Clientes, Vehículos y OT, y `backend/src/modules/audit/` con la tabla `evento_auditoria`. Los módulos de cobros y catálogo importarán `AuditModule` para registrar sus cambios. Las decisiones están en `docs/decisiones/0007-historial-busqueda-auditoria.md`.

TS-60 agrega `frontend/src/features/search/` con **Buscar en el taller** y los filtros de fecha y mecánico en `work-orders/components/WorkOrderFilters.tsx`. La etiqueta de estado de la OT tiene sus estilos en `work-orders/styles/status-badge.css` porque también la usa la ficha de Vehículos.

Las carpetas que aparecen a continuación y no están en el repositorio son **propuestas**. Crear únicamente las necesarias para la historia en curso.

El restablecimiento de liquidaciones y cobros comparte el bloqueo de la OT en `SettlementsService`. El evento `billing.reset` conserva el autor y las cantidades eliminadas, y permite reconocer reintentos. La migración `202612160008_payment_receipt_counter` guarda el último folio en `correlativo_comprobante_cobro` por taller para conservar la secuencia aunque se borren cobros.

## Frontend

TS-68 comparte los módulos, permisos e íconos MUI entre el sidebar y Menú en `frontend/src/app/layouts/navigation.ts`. El indicador del menú lateral se desplaza hacia el módulo activo y respeta la preferencia de movimiento reducido. El proveedor de `shared/ui/Alert.tsx` se monta en `AppLayout`. Usá `Alert` para el resultado de la pantalla y `useSuccessNotice` para confirmaciones que deben continuar tras cerrar un modal o cambiar de ruta.

```text
frontend/
├── Dockerfile
├── nginx.conf                        Proxy /api y rutas React en producción
├── package.json
├── index.html
├── vite.config.ts                    Servidor local y proxy /api
├── tsconfig.json
├── public/                           Recursos públicos: iconos y futura PWA
└── src/
    ├── main.tsx                      Entrada de React (existente)
    ├── App.tsx                       Composición principal y salud actual
    ├── App.test.tsx                  Pruebas actuales de salud
    ├── style.css                     Estilos base actuales
    ├── test-setup.ts                 Configuración de pruebas existente
    ├── app/
    │   ├── routes/                   Rutas y composición de pantallas
    │   ├── layouts/                  Navegación de recepción y mecánica
    │   ├── observability/            Seguimiento de errores y rendimiento con sus pruebas
    │   └── providers/                Sesión y estado transversal si se necesitan
    ├── features/
    │   ├── auth/                     Inicio/cierre de sesión y recuperación
    │   ├── workshops/                Alta de taller y pertenencia del usuario
    │   ├── users/                    Invitaciones, roles y bajas
    │   ├── customers/                Clientes, búsqueda y ficha
    │   ├── vehicles/                 Ficha, propietarios e historial
    │   ├── work-orders/              Ingreso, diagnóstico, tablero y entrega
    │   ├── estimates/                Presupuestos, PDF, aceptación y conversión
    │   ├── settlements/              Liquidaciones y detalle definitivo
    │   ├── payments/                 Anticipos, cobros, saldo y comprobantes
    │   ├── products/                 Catálogo de repuestos
    │   ├── inventory/                Movimientos, consumos, ajustes y alertas
    │   ├── dashboard/                Indicadores del taller
    │   ├── workshop-settings/        Datos comerciales, logo y numeración
    │   ├── search/                   Búsqueda global dentro del taller
    │   ├── audit/                    Consulta autorizada de eventos sensibles
    │   ├── appointments/             TS-62: horarios, disponibilidad y turnos
    │   ├── suppliers/                Futuro: proveedores
    │   ├── purchases/                Mercadería recibida; órdenes de compra a futuro
    │   ├── fiscal-invoicing/         Futuro: facturación ARCA
    │   ├── subscriptions/            Lanzamiento comercial: suscripciones
    │   └── saas-admin/               Lanzamiento comercial: panel interno
    └── shared/
        ├── api/                      Cliente HTTP, errores y contratos públicos
        ├── ui/                       Componentes visuales reutilizables
        ├── hooks/                    Hooks sin reglas de un módulo concreto
        ├── lib/                      Formato de fechas, moneda y utilidades
        └── assets/                   Recursos estáticos importados por la app
```

Dentro de una funcionalidad, usar según necesidad `pages/`, `components/`, `api/`, `hooks/`, `lib/`, `styles/` y `tests/`. Las pruebas `*.test.tsx` o `*.test.ts` se agrupan por funcionalidad. Los contratos HTTP describen respuestas públicas, no entidades internas de la base. Las pantallas muestran carga, vacío, error y éxito reales.

El menú futuro se compone en `app/layouts/`: Inicio, Órdenes de trabajo, Clientes, Vehículos, Presupuestos, Liquidaciones y cobros, Productos y stock, Configuración. El historial de un vehículo vive en su ficha y el historial de estados en la OT; no requieren duplicar páginas o almacenamiento en un módulo genérico de historial. `audit/` corresponde a consultas transversales autorizadas. Ocultar un menú por rol no sustituye la autorización de la API.

`public/` contiene solo recursos públicos del producto. Logos privados, fotografías de vehículos y PDFs de clientes no se guardan ahí. La PWA y su estrategia de caché son trabajo futuro; no cachear datos privados de otros usuarios o talleres por defecto.

## Backend

Se propone un monolito modular NestJS. No se necesitan microservicios ni un servicio separado por épica.

```text
backend/
├── Dockerfile
├── package.json
├── tsconfig.json
├── prisma/                           Esquema y evolución de PostgreSQL
├── src/
│   ├── main.ts                       Bootstrap y prefijo /api (existente)
│   ├── app.module.ts                 Composición de módulos (existente)
│   ├── health/                       Salud HTTP y SELECT 1 (existente)
│   ├── database/                     PrismaService y DatabaseModule (existentes)
│   ├── config/                       Lectura y validación de configuración
│   ├── common/
│   │   ├── decorators/               Metadatos y acceso al contexto autenticado
│   │   ├── guards/                   Guardas realmente compartidas
│   │   ├── filters/                  Errores públicos consistentes
│   │   └── interceptors/             Comportamiento transversal HTTP
│   └── modules/
│       ├── auth/                     Sesión, credenciales y recuperación
│       ├── workshops/                Taller, pertenencias y contexto de acceso
│       ├── users/                    Usuarios, roles, invitaciones y bajas
│       ├── customers/
│       ├── vehicles/
│       ├── work-orders/
│       ├── estimates/
│       ├── settlements/
│       ├── payments/
│       ├── products/
│       ├── inventory/
│       ├── dashboard/                Consultas agregadas, no copia de datos
│       ├── workshop-settings/
│       ├── search/                   Consultas con alcance del taller
│       ├── audit/                    Eventos y consulta de operaciones sensibles
│       ├── files/                    Metadatos, permisos y almacenamiento privado
│       ├── documents/                Renderizado PDF y plantillas compartidas
│       ├── appointments/             Agenda, reservas y horarios del taller
│       ├── suppliers/                Futuro
│       ├── purchases/                Carga e ingresos de productos
│       ├── fiscal-invoicing/         Futuro, integración ARCA encapsulada
│       ├── subscriptions/            Lanzamiento comercial
│       └── saas-admin/               Administración de plataforma autorizada
└── test/
    ├── health.test.cjs               Contrato HTTP y timeout (existente)
    ├── unit/                        Reglas de negocio aisladas
    ├── integration/                 Prisma, transacciones y PostgreSQL real
    ├── e2e/                         Flujos HTTP completos y permisos
    └── fixtures/                    Datos ficticios y constructores de prueba
```

Patrón de un módulo, por ejemplo `modules/work-orders/`:

```text
work-orders/
├── work-orders.module.ts             Dependencias y servicios exportados
├── work-orders.controller.ts         Endpoints REST
├── work-orders.service.ts            Casos de uso y reglas de la OT
├── dto/                              Entradas y respuestas públicas
├── policies/                         Transiciones y permisos específicos
└── work-orders.repository.ts         Opcional, si simplifica consultas complejas
```

No crear repositorios genéricos que oculten filtros por taller ni una jerarquía de capas obligatoria para cada CRUD. Para casos simples un servicio puede usar PrismaService directamente. El contexto de taller se resuelve en acceso y se pasa a las operaciones de negocio, incluidas búsquedas y agregaciones. Los guards específicos de autenticación viven en `auth/`; `common/guards/` solo aloja comportamiento reutilizable.

`work-orders/` coordina el ingreso y la relación cliente/vehículo/OT. La API debe definir el límite transaccional del ingreso conjunto. El consumo de repuestos se coordina con `inventory/`, y el cierre económico con `settlements/` y `payments/`, sin que un controlador escriba directamente en otro dominio. Exportar servicios con interfaces claras y evitar dependencias circulares.

Los módulos funcionales determinan el contenido y autorización de sus documentos; `documents/` comparte el renderizado y las plantillas cuando haga falta. `files/` gestiona el almacenamiento privado; no es una carpeta pública de descargas. El proveedor de email, almacenamiento o ARCA se encapsula dentro del módulo que lo usa cuando se elija, sin añadir servicios de infraestructura anticipadamente.

## Base de datos y Prisma

PostgreSQL es un servicio de Compose, no un tercer paquete de pnpm. La definición versionada de datos pertenece al backend:

```text
backend/prisma/
├── schema.prisma                     Datasource, generador y modelos iniciales
├── migrations/                       Migraciones SQL versionadas del punto 07
│   ├── migration_lock.toml
│   └── <timestamp>_<descripcion>/
│       └── migration.sql
├── demo-data.cjs                     Datos ficticios compartidos con las pruebas
└── seed-demo.cjs                     Carga explícita de demostración
```

El punto 07 incorpora estos archivos. El seed usa CommonJS ejecutable por Node sin agregar dependencias. La carga es explícita con `pnpm --filter backend db:seed:demo`, no automática. Mantener un esquema único; el cliente generado no se edita ni versiona. Los índices parciales, checks y triggers se conservan en SQL versionado.

Las siguientes agrupaciones son un mapa conceptual del PDF, **no un esquema SQL/Prisma aprobado ni migraciones listas**:

| Área                                  | Entidades y relaciones a diseñar                                                                                                                                                                                          |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Taller y acceso                       | Taller, Usuario, Pertenencia con rol, Invitación y mecanismo de sesión/recuperación según la autenticación elegida. Configuración comercial vinculada al taller.                                                          |
| Clientes y vehículos                  | Cliente, Vehículo e historial de titularidad. Cliente con varios vehículos; preservar el propietario que figuraba en trabajos anteriores.                                                                                 |
| Órdenes                               | OrdenTrabajo, detalles de servicios/repuestos, historial de estados y asignación de mecánico. Cliente, vehículo, creador y responsables del mismo taller. Recepción, fotos y versiones del control general.               |
| Presupuestos                          | Presupuesto, detalles, versiones y aceptación; contacto sin cliente formal y vehículo opcional; vínculo con OT de origen o generada. Conservar precios y descripciones de cada cotización emitida.                        |
| Liquidaciones y cobros                | Liquidación y sus detalles, Pago/anticipo y correcciones; asociación con la OT y saldo calculado. Comprobante interno separado de la factura fiscal futura.                                                               |
| Productos y stock                     | Producto, MovimientoStock y vínculo del consumo con detalle de OT; cantidades, motivo, usuario e identificador de operación para idempotencia. Servicio frecuente es una idea posterior, no catálogo obligatorio del MVP. |
| Configuración, documentos y auditoría | Datos comerciales y numeración por taller, metadatos de archivos privados y eventos de auditoría. El mecanismo de correlativos se definirá con sus garantías de concurrencia.                                             |
| Turnos y compras                      | TS-62 incorpora agenda, turno y turno_evento. TS-76 incorpora proveedor y compra recibida, vinculada a movimientos de entrada. OrdenCompra queda para EP-12.                                                              |
| ARCA (P2)                             | Factura vinculada a liquidación, CAE y notas de crédito. Modelo e integración fiscal por definir.                                                                                                                         |
| SaaS comercial                        | Plan, Suscripción, límites y estado de activación/suspensión del taller. Separar permisos de administración de plataforma de los del dueño del taller.                                                                    |

Dashboard y búsqueda consultan datos existentes; no requieren duplicar tablas de negocio. Auditoría transversal no sustituye el historial propio de estados o titularidad.

Se confirmaron para el MVP la base compartida con aislamiento lógico, una sucursal por taller, ARS y una sola pertenencia por usuario. El 07 implementa UUID y relaciones e índices acotados por taller; la autorización de consultas corresponde al 08. Sucursales múltiples y usuarios en varios talleres requieren evolución posterior. Correlativos, importes exactos, transacciones en cobros/stock e idempotencia se abordarán con sus módulos. RLS sigue como posible segunda capa, sin implementar.

Las migraciones se aplican tanto sobre una base vacía como sobre la versión anterior. No modificar una migración ya aplicada para cambiar el pasado. Las pruebas de integración deben incluir dos talleres y rechazar relaciones y consultas cruzadas. Los datos físicos viven en el volumen nombrado `postgres_data`, fuera de Git. Archivos privados y copias de seguridad requieren almacenamiento y recuperación propios cuando se aborde infraestructura.

## Cobertura del backlog

| Épica del PDF                             | Prioridad                | Frontend `src/features/`                     | Backend `src/modules/`                       |
| ----------------------------------------- | ------------------------ | -------------------------------------------- | -------------------------------------------- |
| EP-01 Acceso, talleres y usuarios         | P0, con historias P1     | `auth`, `workshops`, `users`                 | `auth`, `workshops`, `users`                 |
| EP-02 Clientes                            | P0, con historias P1     | `customers`                                  | `customers`                                  |
| EP-03 Vehículos                           | P0, con historias P1     | `vehicles`                                   | `vehicles`                                   |
| EP-04 Ingreso y OT                        | P0, con historias P1     | `work-orders`                                | `work-orders`                                |
| EP-05 Presupuestos y PDF                  | P0, con historias P1     | `estimates`                                  | `estimates`, apoyo de `documents`/`files`    |
| EP-06 Liquidaciones y cobros              | P0, con historias P1     | `settlements`, `payments`                    | `settlements`, `payments`                    |
| EP-07 Productos y stock                   | P0, con historias P1     | `products`, `inventory`                      | `products`, `inventory`                      |
| EP-08 Dashboard                           | P1                       | `dashboard`                                  | `dashboard`                                  |
| EP-09 Configuración                       | P1                       | `workshop-settings`                          | `workshop-settings`                          |
| EP-10 Historial, búsqueda y auditoría     | P1; HIS-02/HIS-03 son P0 | `vehicles`, `work-orders`, `search`, `audit` | `vehicles`, `work-orders`, `search`, `audit` |
| EP-11 Turnos y agenda                     | P2                       | `appointments`                               | `appointments`                               |
| EP-12 Proveedores y compras               | P2                       | `suppliers`, `purchases`                     | `suppliers`, `purchases`                     |
| EP-13 Facturación ARCA                    | P2                       | `fiscal-invoicing`                           | `fiscal-invoicing`                           |
| EP-14 Suscripciones y administración SaaS | P1 comercial             | `subscriptions`, `saas-admin`                | `subscriptions`, `saas-admin`                |

AUTH-07 y CFG describen la misma configuración comercial desde distintos criterios: mantener una implementación en `workshop-settings/`. HIS-02 se desarrolla con VEH-04 y HIS-03 con OT-12. EP-11 a EP-14 aún no tienen IDs de historia asignados en el PDF. El árbol no convierte esas épicas en trabajo aprobado para la entrega actual.

TS-62 adelanta al MVP la [API de Agenda y turnos](../README.md#api-de-agenda-y-turnos-ts-62) de EP-11. El módulo `backend/src/modules/appointments/` comparte el cálculo de disponibilidad entre la consulta, la reserva y la reprogramación.

TS-64 integra [Agenda, Nuevo turno y Horarios y cupos](../README.md#agenda-y-turnos-en-el-frontend-ts-64) en `frontend/src/features/appointments/`. Las pantallas reutilizan el buscador de fichas, la consulta de vehículos del cliente y los permisos de sesión.

TS-65 incorpora [el detalle del turno y el ingreso](../README.md#detalle-del-turno-e-ingreso-ts-65) en `appointments/pages/AppointmentPage.tsx`. Reserva y reprogramación comparten `appointments/components/SlotFields.tsx`. El ingreso usa `IntakeForm` de Órdenes con el identificador del turno de origen.

## Pruebas y documentación futura

- Frontend: pruebas de componentes y hooks junto a su funcionalidad; conservar Vitest y Testing Library existentes.
- Backend: conservar `test/health.test.cjs` y organizar nuevas pruebas por unidad, integración y flujo HTTP con el runner existente. Las pruebas de aislamiento, transacciones, idempotencia y numeración requieren casos específicos.
- Flujo completo de navegador: cuando se incorpore un runner E2E, alojar escenarios en `frontend/e2e/`, contra frontend, API y PostgreSQL del entorno de pruebas. La herramienta todavía no está elegida ni configurada.
- Seeds y fixtures: datos ficticios con dos talleres separados; no datos reales de clientes. Los fixtures de pruebas no son configuración inicial obligatoria de producción.
- Decisiones de arquitectura: crear `docs/decisiones/` cuando se registren decisiones concretas. Guías operativas de despliegue, backups y restauración podrán ir en `docs/operacion/` al abordar esas tareas.
- CI (parte de TEC-08) está configurado en `.github/workflows/ci.yml` y sus controles se describen en la [sección de CI del README](../README.md#ci-y-pull-requests-en-github). El despliegue, los backups y el monitoreo (TEC-08 a TEC-10) siguen pendientes.

### TS-75 · Recordatorio manual de turnos

En Nuevo turno, Cliente y Vehículo usan el mismo desplegable de búsqueda (`frontend/src/shared/ui/RecordCombo.tsx`). Sin cliente seleccionado se consulta la primera página de vehículos activos. Al elegir un cliente se filtran sus vehículos y se limpia la selección anterior.

El detalle de Agenda incluye nombre, dirección y localidad del taller autenticado para Dueño y Recepción. `frontend/src/features/appointments/lib/reminder.ts` prepara el enlace usando el formato telefónico existente de WhatsApp. El envío queda a cargo del usuario.
