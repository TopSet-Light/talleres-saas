# SaaS de gestión de talleres mecánicos

Aplicación web para talleres mecánicos argentinos. La orden de trabajo reúne el problema informado por el cliente, el diagnóstico, los repuestos utilizados y el estado del vehículo hasta su entrega. Cada taller trabaja con sus propios usuarios y datos.

## Estado del proyecto

Etapa inicial de desarrollo. Están implementados los puntos 04, 05 y 06 (estructura, aplicaciones base y entorno local), el 07 (modelos, migraciones e integridad de datos) y el 08 (acceso: registro de talleres, sesiones, invitaciones, roles y bajas; TS-19). TS-26 y TS-27 incorporan la API y las pantallas de alta, búsqueda, ficha de clientes y consulta de sus vehículos (CLI-01 a CLI-04). TS-28 agrega archivado, advertencias de duplicados y el endpoint de historial con disponibilidad por módulo (CLI-05 a CLI-07).

Decisiones confirmadas: base compartida con aislamiento por taller, una sucursal por taller y ARS en el MVP; cada usuario tiene una sola pertenencia y cada taller puede tener varios usuarios. Las instrucciones de datos están en [Migraciones y datos de prueba](#migraciones-y-datos-de-prueba).

TS-30 incorpora la API de vehículos (VEH-01 a VEH-05 y HIS-02). El registro de ingresos y la lectura de órdenes reales se conectan con EP-04.

TS-31 incorpora las pantallas de Vehículos en escritorio y móvil, con búsqueda por patente, VIN o titular, ficha, edición, alta con titular y acceso desde Clientes.

TS-33 incorpora la edición de observaciones, las fotos y el cambio de titular desde la ficha de Vehículos.

Los listados, fichas y formularios de Clientes y Vehículos muestran esqueletos de carga. Los filtros permiten volver a Activos desde cualquier estado; el historial y la navegación a fichas incorporan transiciones suaves que respetan la preferencia de movimiento reducido. La búsqueda local permanece en cada listado. Las demás vistas incorporan transiciones de navegación, esqueletos de carga e indicadores deslizantes en los selectores de opciones cuando corresponde. Productos y stock conserva sus animaciones actuales.

TS-34 incorpora el alta y la consulta de órdenes de trabajo en la API (EP-04, OT-01 a OT-03).

TS-35 incorpora **Nuevo ingreso** y la ficha de la orden en escritorio y móvil (OT-01 a OT-03). El kilometraje de la visita se muestra con separadores de miles y se guarda como número entero.

TS-37 conecta el tablero Kanban con la ficha operativa en escritorio y móvil (OT-04 a OT-08, OT-12, OT-13 e HIS-03).

TS-39 incorpora en la ficha de la OT el checklist, la entrega estimada, las fotos, la confirmación de cancelación y las acciones del PDF (OT-09 a OT-11 y OT-14 a OT-15).

TS-51 incorpora la [API del catálogo de productos y stock bajo](#api-de-productos-y-stock-bajo-ts-51) (EP-07, INV-01, INV-02, INV-07 e INV-08).

TS-52 incorpora el catálogo de Productos y stock en escritorio y móvil, y adapta el comprobante de liquidación y cobro al modelo A4 de Figma.

TS-53 incorpora la [API de movimientos de stock](#api-de-movimientos-de-stock-ts-53) (EP-07, INV-03 a INV-06 e INV-09).

TS-54 conecta los [movimientos de stock en el frontend](#movimientos-de-stock-en-el-frontend-ts-54) con las fichas de producto y de OT.

TS-55 incorpora la [API del dashboard](#api-del-dashboard-ts-55) para los indicadores de Inicio y los pendientes de Recepción (EP-08, DASH-01 a DASH-06).

TS-59 y TS-60 conectan el historial de reparaciones del vehículo con sus OT reales, agregan la búsqueda global por patente, cliente o número de OT, y los filtros del tablero por fecha de ingreso, estado y mecánico. También incorporan la base de auditoría de precios y cobros (EP-10, HIS-01 a HIS-05). Ver [Historial, búsqueda y auditoría](#historial-búsqueda-y-auditoría-ts-59-y-ts-60).

## Alcance del MVP

- Registrar clientes y sus vehículos. Un cliente puede tener varios autos.
- Registrar el ingreso de un vehículo, abrir una orden de trabajo y seguir su estado en un tablero.
- Preparar presupuestos en PDF, compartirlos por WhatsApp y convertir un presupuesto aceptado en una orden de trabajo.
- Liquidar el trabajo realizado, registrar anticipos y cobros, y consultar el saldo pendiente.
- Controlar repuestos mediante entradas, consumos vinculados a órdenes y ajustes de stock.
- Gestionar la agenda interna de turnos mediante la [API de TS-62](#api-de-agenda-y-turnos-ts-62). El [backlog de EP-11](docs/decisiones/agenda-turnos-mvp.md) describe el flujo completo.

La facturación electrónica con ARCA queda para una versión posterior. TS-47 incorpora la API de liquidaciones, anticipos y cobros, TS-48 agrega el flujo en la ficha de la orden, y TS-49 incorpora la API de comprobantes internos y ajustes de cobros.

## Tecnologías y decisiones

| Componente              | Definición                                              |
| ----------------------- | ------------------------------------------------------- |
| Organización            | Monorepo, confirmado por el equipo                      |
| Gestor                  | pnpm 10.26.2, lockfile único en la raíz                 |
| Runtime de contenedores | Node.js 22.23.4, imagen `node:22.23.4-bookworm-slim`    |
| Frontend                | React 19.3.1 + Vite 7.3.7 + TypeScript 5.9              |
| Backend                 | NestJS 11.2.8 + Prisma 6.19.3, confirmado por el equipo |
| Base de datos           | Imagen oficial `postgres:17.11-bookworm`                |
| Entorno local           | Docker Engine + Docker Compose v2                       |
| Despliegue previsto     | DigitalOcean con Coolify autohospedado                  |

Las versiones resueltas de todas las dependencias están en `pnpm-lock.yaml`. Las imágenes fijan versión y distribución. La instalación usa `pnpm install --frozen-lockfile`. Prisma 6 mantiene su configuración de conexión en `schema.prisma`; una actualización mayor requiere revisar su configuración.

## Estructura

El [mapa de estructura actual y propuesta](docs/estructura-del-proyecto.md) detalla dónde incorporar cada módulo de frontend, backend y base de datos. Las [instrucciones para Codex](AGENTS.md) describen las convenciones de trabajo y [docs/decisiones/](docs/decisiones/) registra las decisiones de arquitectura. El backlog completo y sus criterios de aceptación están en el [PDF de requerimientos](<docs/requeriments/Requerimientos-SaaS-Talleres (1).pdf>).

```text
frontend/
  src/                    # React y pruebas de pantalla (*.test.tsx)
    app/                  # Rutas y layout con la sesión
    features/auth/        # Registro, login, verificación e invitación
    features/customers/   # Listado, ficha, vehículos asociados y formulario
    features/vehicles/    # Búsqueda, ficha, historial y formularios de vehículos
    features/search/      # Buscar en el taller
    features/users/       # Gestión de empleados e invitaciones
    features/appointments/ # Agenda, reservas, horarios e ingreso desde un turno
    features/workshop-settings/ # Configuración comercial, logo y numeración
    shared/               # Cliente HTTP, formato y componentes sin reglas de negocio
  Dockerfile              # Vite en desarrollo y Nginx en producción
  nginx.conf              # React compilado y proxy /api en producción
  vite.config.ts          # Proxy /api y recarga por polling
backend/
  src/
    config/               # Configuración validada al iniciar
    common/               # Validación, control de Origin, cookie y tokens
    database/             # Módulo Prisma
    health/               # Módulo, controlador y servicio de salud
    mail/                 # Emails por la API HTTPS de Resend
    modules/auth/         # Registro, verificación, sesiones, guardia y permisos
    modules/users/        # Empleados e invitaciones
    modules/customers/    # Clientes y consulta de vehículos asociados
    modules/vehicles/     # Alta, edición, búsqueda e historial de vehículos
    modules/work-orders/  # Ingreso de vehículos y consulta de órdenes de trabajo
    modules/products/     # Catálogo, búsqueda y consulta de stock bajo
    modules/inventory/    # Existencia e historial de movimientos de stock
    modules/purchases/    # Facturas y remitos de mercadería recibida, y proveedores
    modules/dashboard/    # Indicadores de Inicio y pendientes de Recepción
    modules/appointments/ # Horarios, disponibilidad, turnos e historial
    modules/search/       # Búsqueda global de vehículos, clientes y OT
    modules/audit/        # Eventos de auditoría de precios y cobros
  test/                   # Pruebas HTTP, de timeout y unitarias (node:test)
  test/integration/       # Datos y acceso HTTP contra PostgreSQL real
  prisma/schema.prisma    # Taller, usuarios, acceso, cliente, vehículo y titularidad
  prisma/migrations/      # Migraciones SQL versionadas y restricciones de integridad
  prisma/seed-demo.cjs     # Carga explícita de datos ficticios de dos talleres
  scripts/test-data.cjs    # PostgreSQL descartable para pruebas de integración
  scripts/invoice-benchmark/ # Comparación de modelos que leen facturas (docs/operacion/prueba-lectura-facturas.md)
  Dockerfile
.dockerignore             # Ambos Dockerfiles compilan desde la raíz del monorepo
docker-compose.yml
docker-compose.prod.yml
.env.example
pnpm-workspace.yaml
pnpm-lock.yaml
package.json
README.md
```

El código de las aplicaciones va en su `src/`; las migraciones están en `backend/prisma/migrations/`. El punto 07 impide relaciones cruzadas en la base; desde el 08, la API resuelve taller y rol desde la sesión y cada módulo de negocio debe filtrar por ese taller. No se ejecuta ninguna migración para comprobar `SELECT 1`. No se crea `infra/` sin archivos que lo justifiquen.

## Formularios en dispositivos móviles

Los campos de edición y búsqueda usan un tamaño de fuente mínimo de 16 px en móviles para evitar el zoom automático de iOS al recibir foco. Los modales centrados e inferiores se ajustan al área visible cuando se abre el teclado virtual, y los formularios de clientes y vehículos de pantalla completa también usan esa medida. Al reducirse el área visible o cambiar de campo con el teclado abierto, se desplaza el campo seleccionado hasta que quede visible antes de escribir. El usuario puede ampliar manualmente la página.

## Agenda y turnos en el frontend (TS-64)

Dueño y Recepción acceden a **Agenda** desde el menú lateral o desde **Menú** en móvil. `/agenda` muestra la semana en escritorio y los turnos del día seleccionado en móvil. Las flechas cambian de semana y **Hoy** vuelve a la fecha de Argentina. El parámetro `fecha` usa el formato AAAA-MM-DD.

Desde Agenda, quienes administran la configuración pueden abrir **Horarios y cupos** debajo de **Nuevo turno**. En **Configuración → Horarios y cupos** (`/configuracion/horarios`), el Dueño indica cuántos vehículos se pueden recibir en paralelo. Usá **+** para agregar una franja y **×** para quitarla. Un día sin franjas queda cerrado. Guardá los horarios antes de reservar por primera vez.

En **Nuevo turno** (`/agenda/nuevo`), alcanza con indicar motivo, fecha, duración en horas y hora de inicio. Para media hora usá `0,5` y para una hora y media, `1,5`. En **Contacto sin ficha** podés escribir el nombre, teléfono, vehículo y patente sin crear fichas. En **Cliente registrado**, hacé foco en **Cliente** para ver los primeros clientes activos y filtrá por nombre o teléfono. El desplegable **Vehículo** muestra los vehículos activos del cliente elegido. También podés buscar primero por patente o VIN para vincular al titular actual. Teléfono y patente son opcionales. En Nuevo ingreso, si escribiste «Toyota Etios», se precargan «Toyota» como marca y «Etios» como modelo. Revisá la separación para marcas compuestas. Estos datos quedan en el turno sin crear fichas. Podés elegir una hora sugerida o ingresar otra dentro de la disponibilidad. Si se ocupa el último cupo, la pantalla actualiza los horarios y conserva el resto del formulario. Al confirmar vuelve a la fecha reservada. Si cerrás una reserva, edición de motivo, reprogramación, vinculación o cancelación con cambios sin guardar, podés seguir editando, confirmar la operación o descartar los cambios.

### Detalle del turno e ingreso (TS-65)

**TS-75 · Recordatorio manual.** Abrí un turno agendado que todavía no empezó y elegí **Recordar por WhatsApp**. Se abre el chat con la fecha, hora, taller, dirección y vehículo si está disponible. Revisá el mensaje y pulsá **Enviar** en WhatsApp. Si falta la dirección del taller o el teléfono es inválido, el detalle indica qué corregir. Abrir el enlace no registra un envío.

Desde la semana o la lista diaria, seleccioná un turno para abrir `/agenda/:id`. El detalle muestra el estado, el cliente, el vehículo, la franja y el historial con fecha y responsable. Al volver a Agenda se consulta la semana de la fecha vigente del turno.

En un turno agendado podés editar el motivo, reprogramar o confirmar la cancelación indicando el motivo. Al reprogramar, la disponibilidad excluye la reserva que estás moviendo. Si se ocupa el último cupo, se actualizan las opciones y se conserva la reserva anterior. **Marcar como no asistió** se habilita al terminar la franja en hora argentina y requiere confirmación.

Usá **Vincular fichas** para asociar un cliente o un vehículo existente. Si ya elegiste un cliente, **Vincular vehículo** permite completar el turno con un vehículo de ese titular.

**Nuevo ingreso** permite elegir o crear las fichas faltantes, precarga el cliente y el vehículo vinculados y permite ajustar el motivo del ingreso. Completá el kilometraje y confirmá para crear la OT. Cerrar el formulario antes de confirmar conserva el turno agendado. Una vez ingresado, el detalle ofrece **Ver orden de trabajo**.

## API de agenda y turnos (TS-62)

EP-11. Dueño y Recepción usan `/api/appointments` con el permiso `appointments.manage`. El taller surge de la sesión. Solo el Dueño puede modificar la configuración mediante `settings.manage`. La migración `202612120001_appointments` agrega la agenda, los turnos y su historial.

- `GET /schedule` y `PUT /schedule` consultan y reemplazan la semana completa. Ejemplo de un lunes con dos cupos simultáneos en hora argentina (UTC−3) `{"capacity":2,"windows":[{"weekday":1,"start":"08:00","end":"12:00"}]}`. Lunes es 1 y domingo 7. Se admiten varias franjas sin superposición por día. La agenda inicia con un cupo y sin franjas abiertas. Cambiar los horarios conserva las reservas existentes.
- `GET /availability?date=2026-12-16&duration=60` devuelve los intervalos libres de ese día donde cabe la duración solicitada en minutos. Al reprogramar se puede enviar `excludeId` con el turno propio que se mueve. El servidor verifica de nuevo el cupo al guardar.
- `GET /api/appointments?from=2026-12-14&to=2026-12-20` devuelve hasta 31 días inclusive, con datos del cliente y vehículo. `GET /:id` incluye el historial cronológico con usuario, fecha, acción y datos del turno después de cada cambio.
- `POST /api/appointments` recibe `reason`, `date` (AAAA-MM-DD), `start` (HH:mm) y `duration` en minutos. Admite `customerId`, `vehicleId`, `contactName`, `contactPhone`, `vehicleBrand`, `vehicleModel` y `vehiclePlate` opcionales. Se mantiene `vehicleDescription` para turnos anteriores. Devuelve el turno en estado `SCHEDULED`.
- `PATCH /:id/records` completa `customerId` o `vehicleId` sin reemplazar vínculos existentes y registra el evento `LINKED`. El vehículo determina su titular. Las fichas deben estar activas, corresponderse y pertenecer al taller.
- `PATCH /:id/reason` y `PATCH /:id/cancel` requieren `reason`. Cancelar pasa a `CANCELLED` y libera el horario. `PATCH /:id/reschedule` recibe `date`, `start` y `duration`. `PATCH /:id/no-show` permite marcar `NO_SHOW` desde el final del turno.

Los cambios requieren un turno agendado. La API devuelve 409 con `SLOT_UNAVAILABLE`, `TOO_EARLY` o `APPOINTMENT_CLOSED` según el conflicto. Las reservas y reprogramaciones se serializan por taller. El [ingreso desde un turno](#api-de-órdenes-de-trabajo) agrega el estado `RECEIVED` y devuelve el vínculo `workOrderId` en agenda, detalle e historial. El turno ingresado ocupa su franja hasta el final previsto.

## Despliegue en Coolify

El [diagrama de arquitectura de producción](docs/estructura-del-proyecto.md#arquitectura-de-producción) muestra la infraestructura activa, las integraciones y los pendientes de operación.

En el proyecto **TS Garage**, crear una aplicación desde el repositorio Git, con build pack **Docker Compose**, directorio base `/` y archivo `/docker-compose.prod.yml`. Seleccionar una rama aprobada que incluya el archivo. Asignar `https://tsgarage.com.ar` al servicio `frontend` en su puerto interno `80`. Traefik termina HTTPS. Nginx sirve React y conserva `/api` al reenviar a NestJS. PostgreSQL usa una red privada y el stack no publica puertos directamente en el anfitrión.

Agregar `tsgarage.com.ar` como zona en Cloudflare (plan Free). En NIC Argentina, delegar el dominio a los dos nameservers asignados por Cloudflare. En **DNS → Records**, agregar `A` con nombre `@`, la IPv4 pública del Droplet, TTL `Auto` y proxy **DNS only**. Esperar a que la zona figure activa y que el dominio resuelva a la IPv4 del Droplet antes de verificar el certificado público que obtiene Coolify. La landing corporativa tiene su propia zona DNS.

Omitir la importación de `.env.example`. Cargar estos valores en **Environment Variables** de la aplicación de Coolify como variables de ejecución:

| Variable                                        | Valor                                                                                                                                                       |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POSTGRES_USER` y `POSTGRES_DB`                 | `talleres` en ambas para una base nueva                                                                                                                     |
| `POSTGRES_PASSWORD`                             | Valor exclusivo de producción generado con `openssl rand -hex 32`, guardado en el gestor de contraseñas                                                     |
| `APP_URL`                                       | `https://tsgarage.com.ar`                                                                                                                                   |
| `RESEND_API_KEY`                                | Clave privada de envío del dominio verificado                                                                                                               |
| `MAIL_FROM`                                     | Remitente de un dominio verificado en Resend. Si elegís `notificaciones.tsgarage.com.ar`, copiar en Cloudflare los DNS que indique [Resend](docs/resend.md) |
| `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`     | Opcionales, completar ambos si se usa Google. El callback es `{APP_URL}/api/auth/google/callback`                                                           |
| `CLOUDFLARE_AI_TOKEN` y `CLOUDFLARE_ACCOUNT_ID` | Opcionales, para cargar productos con foto. Token con acceso a Workers AI. Sin `CLOUDFLARE_ACCOUNT_ID` se usa `R2_ACCOUNT_ID`. Requiere el bucket de fotos  |

El Compose arma `DATABASE_URL` y fija `NODE_ENV=production`, `FILES_DIR` y `TRUST_PROXY_HOPS=2`. Los dos saltos corresponden a Traefik y Nginx. Traefik debe validar las cabeceras reenviadas y agregar la IP del cliente. Mantener el registro DNS en **DNS only** si se administra en Cloudflare. Antes de agregar otro proxy externo, revisar la cadena de IPs y volver a comprobar los límites de autenticación. La publicación directa del puerto de Nginx cambiaría esta cadena.

Al arrancar una única instancia de la API, Prisma aplica las migraciones versionadas con `migrate deploy` antes de aceptar solicitudes. Una migración fallida impide el arranque y queda registrada en los logs de la API. Antes de desplegar una actualización con migraciones, respaldar PostgreSQL y `workshop_files` fuera del servidor y probar su restauración. Mantener el mismo recurso de Coolify entre despliegues para conservar sus volúmenes.

TS-66 (TEC-09) incorpora el servicio `backup` al Compose de producción para programar desde Coolify una copia diaria de PostgreSQL comprimida en un bucket privado de Cloudflare R2. La [guía de backups de producción](docs/operacion/backups-produccion.md) detalla la configuración, la retención de siete días, las alertas de fallo y de almacenamiento a partir de 8 GB, y la restauración en un PostgreSQL descartable. Las tareas y el bucket requieren configuración en los paneles antes de funcionar.

Después de desplegar, comprobar `curl -fsS https://tsgarage.com.ar/api/health`, abrir `/estado` y probar el recorrido de registro con una casilla controlada. Para verificar localmente el stack de producción con PostgreSQL real, ejecutar `bash scripts/test-production.sh`. La prueba crea y limpia su propio proyecto Compose con datos ficticios y usa un puerto temporal ligado a loopback.

### Seguimiento de errores con Better Stack

Es opcional. Sin DSN o fuera de producción cada integración queda apagada. En **Error tracking → Applications → Ingest**, copiar el DSN de cada aplicación por separado. En Coolify usar **Environment Variables** del Compose de producción.

| Variable                | Aplicación                   | Momento de uso                                                        |
| ----------------------- | ---------------------------- | --------------------------------------------------------------------- |
| `VITE_BETTER_STACK_DSN` | `ts-garage-frontend` (React) | Argumento de compilación del frontend. Queda visible en el navegador. |
| `BETTER_STACK_DSN`      | `ts-garage-backend` (NestJS) | Variable de ejecución del servicio `api`.                             |

Usar la URL HTTPS de ingesta de `betterstackdata.com`. Mantener las claves de administración fuera de los dos campos. Al cambiar el DSN del frontend, reconstruir la imagen. Para desactivar los reportes, vaciar el valor correspondiente y volver a desplegar. Los navegadores con una versión anterior abierta seguirán usando su configuración hasta recargar.

- React carga el SDK al primer fallo. Captura errores de React Router, excepciones globales y rechazos de promesas con una traza de los archivos propios en `/assets/`. Omite cancelaciones y errores normalizados de la API. Intenta enviar hasta tres excepciones distintas por carga de página.
- NestJS captura excepciones HTTP que llegan al filtro global con estado 5xx, salvo `/api/health`. Envía como máximo una cada 60 segundos por proceso. Quedan fuera los fallos de arranque, las tareas externas y los errores resueltos internamente.
- Los eventos incluyen el tipo de error, una descripción fija y posiciones en el JavaScript compilado. Se descartan el mensaje original, los datos de usuario, los encabezados, los parámetros y el cuerpo HTTP. El navegador se conecta directamente al proveedor, que puede observar la IP de origen. Esta integración no habilita grabaciones, trazas, envío de logs ni subida de código fuente.

Los límites locales reducen ráfagas y pueden omitir errores distintos. La cuota mensual se comparte entre clientes e instancias. Revisar **Settings → Usage** y las [condiciones del plan](https://betterstack.com/pricing) antes de habilitar el envío comercial. Para mantener el plan gratuito, dejar las variables vacías si requiere una actualización de pago.

Las pruebas locales sustituyen el transporte de los SDK. Para comprobar la recepción después de configurar los DSN, usar un entorno de prueba aislado con compilación de producción y datos ficticios. Provocar una excepción de interfaz desde un componente de prueba y una excepción en un controlador de prueba. Verificar en **Errors** que cada evento aparece en su aplicación sin el texto original ni datos del pedido. Evitar endpoints de prueba en producción.

### Rendimiento de usuarios reales con Better Stack

RUM está apagado por defecto y es independiente del DSN de errores. Antes de activarlo, revisar [el alcance del plan gratuito](https://betterstack.com/pricing) para uso comercial y las cuotas compartidas en **Settings → Usage**. Si se requiere pago o no se confirmó la elegibilidad, mantener vacío el token. El muestreo reduce el consumo, pero no fija un tope de facturación.

1. En **Error tracking → Applications → ts-garage-frontend → Frontend**, activar solo **Record web vitals** y **Record JS heap memory (Chrome)**. Dejar eventos web al 10 %, grabaciones al 0 % y retención de eventos web en 3 días. Mantener apagados la identificación, los clics, la analítica, los errores del tag, la consola y las grabaciones.
2. Para habilitarlo en Coolify, definir `VITE_BETTER_STACK_RUM_TOKEN` como argumento de compilación del frontend. Copiar únicamente el identificador público del JavaScript tag que sigue a `'betterstack'` en la llamada con `window,document`. Nunca usar una clave de administración. Reconstruir el frontend. Para apagarlo, vaciar la variable y reconstruir. Las pestañas abiertas conservan su versión hasta recargar.
3. En un navegador normal, abrir directamente la portada de producción o un listado sin parámetros. Revisar **Frontend → Data collection** y **Real user monitoring → Web vitals**. Puede requerir varias visitas por el muestreo. Si faltan datos, revisar bloqueadores y los ajustes del tag antes de subir el muestreo.

La carga inicial del script se limita a `https://tsgarage.com.ar` en la raíz y listados principales sin consulta ni fragmento. Una vez iniciado permanece durante la navegación interna. El tag beta se configura antes de iniciarlo y se omite la inicialización si faltan las señales esperadas de privacidad en su configuración remota. Revisar esta compatibilidad al cambiar el tag.

El frontend pide un muestreo de trazas del 10 % y admite hasta tres transacciones con métricas por carga de documento. Agrupa las rutas bajo `/` y descarta los detalles de las solicitudes, los selectores y los datos de usuario de esas transacciones. Incluye `js_heap_used` en bytes si está habilitado y el navegador lo ofrece. Es una lectura puntual que puede no aparecer en el gráfico nativo de memoria. El script de terceros se ejecuta en la página y puede usar almacenamiento del navegador e identificadores de sesión. El proveedor puede observar la IP y el navegador. El límite local de transacciones no cubre envíos propios del tag ni el resto de la cuenta.

## Arranque desde un clon limpio

Requisitos: Git, Docker con contenedores Linux y Docker Compose **v2.24 o superior**. En Windows, iniciar Docker Desktop con su motor Linux y habilitar el acceso al directorio del clon. No hace falta Node ni pnpm en la máquina anfitriona.

```sh
git clone <URL-de-este-repositorio> talleres-saas
cd talleres-saas
```

Copiar la configuración, en PowerShell:

```powershell
Copy-Item .env.example .env
```

En macOS/Linux:

```sh
cp .env.example .env
```

Editar `.env` y reemplazar `POSTGRES_PASSWORD` por una contraseña local. Para esta URL interpolada usar letras, números, guiones y guiones bajos. Para iniciar la API, completar también `RESEND_API_KEY` con una clave de desarrollo y `MAIL_FROM` con un remitente del dominio verificado. Ver la [guía de Resend](docs/resend.md).

```sh
docker compose up --build
```

Si ya ejecutaste una versión anterior del entorno local, usá `docker compose up --build -d --remove-orphans` para retirar contenedores de servicios eliminados.

En un clon nuevo o después de incorporar migraciones, aplicarlas antes de usar la aplicación: ver [Migraciones y datos de prueba](#migraciones-y-datos-de-prueba). Sin ellas, la salud responde, pero el registro y el login fallan.

Abrir **http://localhost:5173**. Si se cambió `FRONTEND_PORT`, usar ese puerto. La primera construcción descarga las imágenes y dependencias. Para ejecutar en segundo plano usar `docker compose up --build -d`. Sin sesión, la aplicación muestra el login; el uso está en [Acceso y usuarios](#acceso-y-usuarios). Resend entrega los emails de registro, invitación y recuperación de contraseña en las casillas indicadas. Usá direcciones que controle el equipo para probar.

La pantalla de salud está en **http://localhost:5173/estado**: pasa de «Consultando…» a «Conexión correcta» y muestra la respuesta real. El navegador llama a `/api/health`; Vite reenvía a `http://api:3000`. `api` y `postgres` se resuelven dentro de Compose, no desde el navegador. El frontend y PostgreSQL publican sus puertos ligados a `127.0.0.1`, solo para acceso desde la máquina local; la API solo es accesible desde la red de Compose.

Para conectar Database Client de VS Code u otro cliente local a PostgreSQL, usar host `127.0.0.1`, puerto `5432`, SSL desactivado y los valores `POSTGRES_USER`, `POSTGRES_PASSWORD` y `POSTGRES_DB` del `.env` como usuario, contraseña y base. El ejemplo usa `talleres` para usuario y base. La API conserva su conexión interna a `postgres:5432`. Después de agregar o cambiar la publicación del puerto, aplicar con `docker compose up -d postgres`; se conserva el volumen de datos. El puerto local `5432` debe estar libre. Si la máquina ya tiene otro PostgreSQL en ese puerto, crear un `docker-compose.override.yml` local (Compose lo aplica solo) y excluirlo de Git con `.git/info/exclude`:

```yaml
services:
  postgres:
    ports: !override
      - '127.0.0.1:5433:5432'
```

En ese caso el cliente usa el puerto `5433`; la API sigue usando `postgres:5432`.

Consulta de salud, válida en PowerShell y macOS/Linux:

```sh
curl -i http://localhost:5173/api/health
```

En Windows PowerShell clásico, usar `curl.exe` en lugar del alias `curl`.

```json
{ "status": "ok", "database": "ok" }
```

Responde HTTP 200 después de ejecutar `SELECT 1` con Prisma. Si la consulta falla o supera 3 segundos, devuelve HTTP 503 y exactamente `{"status":"unavailable","database":"unavailable"}`. La URL de conexión acota conexión, espera del pool y socket a 2 segundos. Las consultas de salud simultáneas comparten una consulta pendiente para evitar acumulación. El frontend cancela la consulta a los 7 segundos, muestra el error ante HTTP 503, error de red o respuesta inválida y permite reintentar recargando. No se devuelven errores internos al navegador.

## Desarrollo, logs y pruebas

Con Node y pnpm en el anfitrión, ejecutá desde la raíz:

```bash
pnpm install --frozen-lockfile
pnpm --filter backend generate
pnpm lint
pnpm format:check
```

Volvé a ejecutar `pnpm --filter backend generate` después de cambiar de rama o actualizar el código si cambió `backend/prisma/schema.prisma`. Esto sincroniza los tipos de `@prisma/client` que lee el editor. El comando solo genera archivos locales y funciona sin conexión a PostgreSQL. `pnpm build` ya incluye este paso.

ESLint revisa JavaScript y TypeScript en ambos paquetes, incluidas las reglas
de Hooks en React. `pnpm format:check` comprueba el formato de los archivos que
Prettier admite y que no están excluidos en `.prettierignore`. Ejecutá
`pnpm format .` para aplicar el formato a todo el repositorio o
`pnpm format frontend/src/main.tsx` para formatear un archivo concreto.

```sh
docker compose ps
docker compose logs -f frontend api postgres
docker compose exec frontend pnpm typecheck
docker compose exec frontend pnpm build
docker compose exec frontend pnpm test
docker compose exec api pnpm build
docker compose exec api pnpm test
```

Las pruebas del frontend se ejecutan en `frontend/` con Vitest y Testing Library; las del backend en `backend/` con `node:test`, incluyendo un servidor HTTP real con la consulta de base sustituida para simular fallas y recuperación. La integración con PostgreSQL real se verifica con el procedimiento siguiente.

Editar `frontend/src/` o `frontend/index.html` activa recarga en Vite mediante polling, también con Docker Desktop. Se montan solo esos archivos: `node_modules` y los enlaces de pnpm quedan dentro de la imagen, sin montajes que los oculten. Si se cambian dependencias, configuración de Vite o código del backend, reconstruir con `docker compose up --build -d`.

Opcional, con Node 22.23.4 y pnpm 10.26.2 instalados en el anfitrión:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
```

## Migraciones y datos de prueba

El esquema inicial contiene taller, usuario, pertenencia con rol y estado, cliente, vehículo e historial de titularidad (base de TEC-01, TEC-03, TEC-04 y TEC-06). Los roles almacenados son Dueño/Administrador, Recepción y Mecánico. El punto 08 agrega credenciales, sesiones, solicitudes de registro e invitaciones; ver [Acceso y usuarios](#acceso-y-usuarios). TS-20 agrega recuperación de contraseña, identidad de Google, configuración comercial y numeración por taller; ver [Configuración del taller](#configuración-del-taller).

Las relaciones compuestas por taller impiden asociar un vehículo con un cliente ajeno. La patente se normaliza quitando espacios y guiones y pasando a mayúsculas; es única entre vehículos activos del mismo taller. Se permiten vehículos sin patente y clientes con solo teléfono. Cambiar el cliente de un vehículo conserva automáticamente el propietario anterior en una operación atómica; el historial no se edita ni borra directamente. Los registros relacionados se archivan en lugar de eliminarlos. El aislamiento de lecturas se aplica en la API desde el punto 08; no hay RLS implementado.

Las migraciones versionadas están en `backend/prisma/migrations/`. Las primeras crean la estructura, las restricciones y el historial. Las de acceso agregan credenciales, sesiones, invitaciones y solicitudes de registro. TS-20 incorpora recuperación de contraseña, configuración comercial, numeración e identidad de Google, y ata cada vinculación a la sesión que la inició. `202611180003_google_registration` agrega los registros pendientes que permiten completar el alta desde Google en TS-21. `202611220001_review_ts21_integrity` agrega su fecha de creación y restricciones SQL; para registros anteriores reconstruye la fecha desde su vigencia de 30 minutos. Las migraciones conservan los datos existentes y son transaccionales. No modificar migraciones ya aplicadas. Para los índices parciales, checks y triggers, usar migraciones SQL y conservar las reglas al generar cambios futuros.

La revisión de TS-21 elimina de la rama las migraciones `202611130001_registration_contact`, `202611130002_registration_address` y `202611180002_merge_registration_contact`, que duplicaban datos de TS-20 y no llegaron a `main`. El contacto definitivo vive solo en `configuracion_taller`; `registro_pendiente` lo conserva temporalmente hasta el alta. Una base local que ya aplicó las migraciones retiradas necesita una reconciliación específica antes de continuar: no aplicar estos cambios sobre ella ni resetearla automáticamente. Si contiene datos que deben conservarse, respaldarlos y preparar una reconciliación; recrearla solo si es descartable y se autorizó expresamente.

Desde la raíz, con la configuración local preparada:

```bash
docker compose up -d --wait postgres
docker compose build api
docker compose run --rm --no-deps api pnpm db:migrate
docker compose run --rm --no-deps api pnpm db:status
docker compose up -d api
```

La migración no se ejecuta automáticamente al iniciar ni al consultar salud. Opcionalmente, para cargar datos ficticios en la base configurada para la API:

```bash
docker compose run --rm --no-deps api pnpm db:seed:demo
```

El seed crea dos talleres, cuatro usuarios con los tres roles representados, pertenencias, un cliente y un vehículo por taller. No contiene contraseñas: esos usuarios no pueden iniciar sesión. Para probar el acceso, registrar un taller desde la aplicación. Es repetible y no restablece datos existentes. Usarlo únicamente en desarrollo o demostración; no se ejecuta automáticamente.

Con herramientas locales, configurar `DATABASE_URL` en el entorno del backend y usar `pnpm --filter backend generate`, `pnpm --filter backend db:migrate`, `pnpm --filter backend db:status` y, opcionalmente, `pnpm --filter backend db:seed:demo`. Estos comandos no cargan automáticamente el `.env` de Compose desde la raíz. No imprimir ni compartir la URL.

Para probar datos, migraciones y acceso HTTP con dependencias locales instaladas y Docker disponible:

```bash
pnpm --filter backend test:data
```

El lanzador usa un PostgreSQL propio con puerto aleatorio en loopback, contraseña efímera y almacenamiento `tmpfs`, sin leer `.env` ni montar el volumen de desarrollo. Compila el backend y ejecuta los archivos de `backend/test/integration/`, cada uno en su propio esquema. Los datos prueban instalación vacía, actualización con datos, relaciones cruzadas, patentes, concurrencia, historial y rollback. El acceso levanta la API real contra esa base, con los emails capturados en memoria: registro en dos pasos (incluido el intento de apropiarse de un email ajeno), sesiones, invitaciones, permisos, accesos cruzados entre dos talleres, bajas y límites de intentos, también con `X-Forwarded-For` falso. Al finalizar elimina el contenedor. Si se interrumpe abruptamente, identificar cualquier contenedor `talleres-point07-*` con `docker ps` antes de detenerlo. Esta integración es independiente de `pnpm test` y no está incorporada al workflow de CI.

## Navegación y avisos (TS-68)

El menú de módulos (`/mas`) está reservado para móviles. En escritorio, a partir de 900 px, la ruta redirige a Inicio y los módulos se abren desde la barra lateral.

El logo de TS Garage (`frontend/src/assets/logo_tsgarage.png`) identifica las pantallas de acceso, la barra lateral, el encabezado móvil, las pestañas del navegador y el acceso directo en iOS. Cada taller mantiene su propio logo para los documentos comerciales.

En escritorio, el botón junto al logo de TS Garage contrae la barra lateral y deja visibles los íconos de los módulos habilitados. La elección se mantiene al navegar hasta recargar la aplicación. En móvil, la barra flotante inferior ofrece Inicio, Órdenes, Buscar y Menú. Ambas barras resaltan la sección activa en azul y respetan la preferencia del dispositivo de reducir el movimiento. Para ver el perfil o cerrar sesión en móvil, abrí **Menú**. El cierre requiere confirmación.

Los avisos de éxito y error usan Snackbar y Alert de Material UI. Aparecen abajo a la izquierda en escritorio y arriba al centro en móvil. Se pueden cerrar manualmente y desaparecen a los 5 y 8 segundos respectivamente. Las acciones de reintento siguen disponibles en la pantalla y las validaciones de campo quedan junto al dato a corregir.

## Recorrido guiado de bienvenida

La primera vez que un usuario entra a Inicio en un navegador, una bienvenida ofrece **Empezar recorrido** o **Ahora no**. El recorrido resalta cada elemento con un foco sobre la pantalla y una tarjeta con el paso, **Anterior**, **Siguiente** y **Saltear recorrido**. También avanza con las flechas del teclado y se cierra con Escape.

Los pasos dependen de los permisos de la sesión: un Mecánico ve el tablero, la búsqueda y la ayuda; el Dueño recorre además Agenda, Clientes, Presupuestos, Liquidaciones, Productos y Configuración. En móvil los módulos se presentan en un solo paso sobre **Menú**.

Al elegir **Ahora no**, una tarjeta señala el botón de ayuda. El botón **Recorrido guiado** (barra lateral) o el ícono **?** (encabezado móvil) vuelve a abrirlo desde cualquier pantalla y lleva a Inicio. La respuesta se guarda en `localStorage` por taller y usuario (`onboarding.v1.<taller>.<usuario>`), sin datos en la API: en otro navegador o dispositivo se vuelve a ofrecer. Cambiar la versión de la clave en `features/onboarding/lib/storage.ts` lo vuelve a ofrecer a todos.

El código está en `frontend/src/features/onboarding/`. Los destinos se marcan con el atributo `data-tour` y los textos de cada paso viven en `lib/steps.ts`.

## Acceso y usuarios

La referencia de TS-21 es [Acceso y cuenta · escritorio](https://www.figma.com/design/WpCWUicur4LkBKyeOs3WQo/SaaS-Taller?node-id=55-373) y [Cuenta, acceso y administración · móvil](https://www.figma.com/design/WpCWUicur4LkBKyeOs3WQo/SaaS-Taller?node-id=31-303). El alta con Google está diseñada para [escritorio](https://www.figma.com/design/WpCWUicur4LkBKyeOs3WQo/SaaS-Taller?node-id=102-336) y [móvil](https://www.figma.com/design/WpCWUicur4LkBKyeOs3WQo/SaaS-Taller?node-id=104-147).

El registro requiere nombre comercial, responsable, email, teléfono de contacto, ciudad o localidad y dirección del taller. Los datos de contacto se guardan al verificar el correo y elegir la contraseña. El reenvío vuelve a solicitar el registro con los mismos datos, sujeto al límite de la API. Los talleres y enlaces creados antes de esta migración conservan sus datos existentes.

Las pantallas de recuperación (AUTH-05) y configuración comercial (AUTH-07) usan la API real. Recuperación permite solicitar el correo, validar el enlace, elegir una nueva contraseña y volver al login; informa enlaces inválidos, vencidos o usados. Configuración carga y guarda datos comerciales, contacto, condiciones, pie de documentos, vigencia y numeración; muestra los errores por campo sin perder lo ingresado. El logo privado admite vista previa, carga multipart y eliminación, con guardado separado para conservar la edición comercial pendiente.

La navegación a configuración depende de `settings.read` y la edición de `settings.manage`, como en la API. Equipo y accesos sigue dentro de configuración y respeta los permisos de invitación, cambio de rol y baja. Los enlaces de invitación muestran pantallas propias para los estados usado y vencido. El menú de cuenta da acceso a Mi perfil y a la confirmación de cierre de sesión. Si la sesión activa vence mientras se usa el sistema, se ofrece volver a iniciar sesión.

Figma MCP confirmó acceso al archivo original para esta integración: [recuperación escritorio](https://www.figma.com/design/WpCWUicur4LkBKyeOs3WQo/SaaS-Taller?node-id=14-156), [recuperación móvil](https://www.figma.com/design/WpCWUicur4LkBKyeOs3WQo/SaaS-Taller?node-id=31-364), [configuración escritorio](https://www.figma.com/design/WpCWUicur4LkBKyeOs3WQo/SaaS-Taller?node-id=12-802) y [configuración móvil](https://www.figma.com/design/WpCWUicur4LkBKyeOs3WQo/SaaS-Taller?node-id=31-418). Se conservan las correcciones visuales posteriores solicitadas en TS-21; los campos adicionales del contrato comercial se adaptan a una columna en móvil y dos en escritorio.

Inicio sigue las referencias de [escritorio](https://www.figma.com/design/WpCWUicur4LkBKyeOs3WQo/SaaS-Taller?node-id=10-21) y [móvil](https://www.figma.com/design/WpCWUicur4LkBKyeOs3WQo/SaaS-Taller?node-id=29-37). Los indicadores y las prioridades usan la [API del dashboard](#api-del-dashboard-ts-55).

Implementa AUTH-01 a AUTH-07 (TS-19, TS-20 y TS-21). Las decisiones y la matriz de permisos están en [docs/decisiones/0001-acceso.md](docs/decisiones/0001-acceso.md) y [docs/decisiones/0002-recuperacion-configuracion-google.md](docs/decisiones/0002-recuperacion-configuracion-google.md).

Recorrido local:

1. En **/registro**, cargar el nombre del taller, el del dueño/administrador y el email. No se pide contraseña ni se crea la cuenta todavía.
2. Abrir el email en la casilla usada para el registro y seguir el enlace. Ahí se elige la contraseña (12 a 128 caracteres) y recién entonces se crean el taller y la cuenta. Al confirmarla se inicia la sesión y se entra al inicio, como en el alta con Google. El enlace vence a las 24 horas; registrarse de nuevo envía otro sin anular los anteriores, hasta 3 por hora por email.
3. En **/empleados** (también desde **Configuración → Equipo y accesos**), el dueño invita por email con un rol, cambia roles, desactiva y reactiva accesos y revoca invitaciones pendientes.
4. La persona invitada abre el enlace del email (**/invitacion**) y puede elegir nombre y contraseña o **Continuar con Google** (TS-79). Google debe acreditar el mismo email que recibió la invitación. Al aceptar se inicia su sesión con el taller y rol de la invitación, y puede volver a ingresar con Google.

`POST /api/auth/registration/complete` y `POST /api/invitations/accept` responden `201` con el mismo cuerpo que `POST /api/auth/login` y emiten la cookie de sesión. La recuperación de contraseña no inicia sesión: cierra todas las sesiones abiertas y lleva al ingreso.

| Ruta de la API                                                                         | Acceso                                                                                 |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `POST /api/auth/register`, `/registration/preview`, `/registration/complete`, `/login` | Públicas, con límite por IP                                                            |
| `POST /api/auth/logout`, `GET /api/auth/me`                                            | Sesión                                                                                 |
| `GET /api/employees`, `PATCH /api/employees/:id`                                       | Dueño/Administrador                                                                    |
| `GET` y `POST /api/invitations`, `DELETE /api/invitations/:id`                         | Dueño/Administrador                                                                    |
| `POST /api/invitations/preview`, `/accept`                                             | Públicas, con el token de la invitación y límite por IP                                |
| `POST /api/auth/password/forgot`, `/password/reset/preview`, `/password/reset`         | Públicas, con límite por IP (TS-20, AUTH-05)                                           |
| `GET /api/auth/options`                                                                | Pública: `{ "google": true \| false }`                                                 |
| `GET /api/auth/google/start`, `/google/register/start`, `/google/callback`             | Navegación completa del navegador, con límite por IP                                   |
| `POST /api/auth/google/invitation/start`                                               | Pública, con el token de la invitación y límite por IP (TS-79)                         |
| `GET` y `POST /api/auth/google/registration`                                           | Validar el registro pendiente y completar el alta, con cookie temporal y límite por IP |
| `GET /api/auth/google/link/start`, `DELETE /api/auth/google/link`                      | Sesión iniciada: vincular (navegación completa) y desvincular Google                   |

Reglas principales:

- La sesión viaja en la cookie `taller_sesion` (`httpOnly`, `SameSite=Lax`, `Path=/api`). Vence a las 12 horas sin uso o a los 7 días; en la base se guarda solo el hash del token.
- Cada pedido comprueba la sesión y que la pertenencia siga activa: una baja corta el acceso en la operación siguiente y revoca las sesiones abiertas.
- Taller y rol salen siempre de la sesión o de la invitación guardada. Un id de otro taller responde 404 y los campos no previstos se rechazan con 400.
- Las operaciones de cambio con un `Origin` distinto de `APP_URL` se rechazan con 403. Por eso la aplicación debe abrirse en la URL de `APP_URL` (en local, `http://localhost:5173`, no `127.0.0.1`).
- El formulario de registro solo guarda una solicitud y envía el enlace: la contraseña la elige quien controla el buzón, así nadie puede apropiarse de un email ajeno. Completar un registro anula las demás solicitudes de ese email.
- Las rutas públicas de registro, login e invitaciones admiten 10 pedidos por minuto por IP (`AUTH_RATE_LIMIT`). La API obtiene la IP de `X-Forwarded-For` según `TRUST_PROXY_HOPS`. Vite reemplaza el encabezado que envía el cliente y usa un salto. En producción, la cadena Traefik → Nginx usa dos saltos. El login además se bloquea 15 minutos tras 5 intentos fallidos para un email. Los contadores viven en memoria y se reinician con la API.
- Las contraseñas se guardan con Argon2id (`hash-wasm`, sin binarios nativos). Los mensajes de error no revelan si un email existe ni si pertenece a otro taller.
- Limitación del MVP: la pertenencia única incluye las inactivas, así que un empleado dado de baja no puede sumarse a otro taller con el mismo email.
- El registro acepta además `contactPhone`, `locality` y `address` opcionales (formulario de TS-21), que pasan a la configuración del taller al completarlo.
- **Recuperación de contraseña (AUTH-05):** `/password/forgot` responde igual para emails registrados y desconocidos y envía un enlace a `/restablecer-contrasena#token=…` que vence en una hora, es de un solo uso y se guarda como hash. Hay un máximo de 3 emails por hora por destinatario, reservado de forma atómica. Elegir la contraseña nueva revoca todas las sesiones, anula los demás enlaces y libera el bloqueo por intentos fallidos.
- **Ingreso con Google.** «Continuar con Google» en `/login` inicia una sesión de una cuenta vinculada y activa por el identificador `sub` de Google. Las cuentas creadas por email pueden vincularse desde **Mi perfil** después de iniciar sesión. Para desvincular Google, la cuenta debe tener una contraseña configurada. `GET /api/auth/me` informa `googleLinked` y `passwordConfigured`.
- **Registro con Google.** «Continuar con Google» en `/registro` lleva a **Completá los datos de tu taller** para una cuenta nueva de Gmail o Google Workspace. El formulario pide nombre comercial, teléfono, localidad y dirección. Al confirmar, una transacción crea el taller, su dueño, configuración, numeración, vínculo y sesión. Una identidad ya vinculada entra directamente a Inicio. Un email ya registrado requiere acceder primero a la cuenta existente. Para cuentas de Google con un buzón externo, usar primero el registro por email para comprobar el control del buzón y luego vincular Google.
- Google usa PKCE S256, `nonce` y `state` de un solo uso ligado al navegador por `taller_google_state`. El registro pendiente tiene su propia cookie `HttpOnly` de 30 minutos y su token solo se guarda como hash. La vinculación exige la misma sesión vigente que la inició. Los resultados de Google se muestran en la pantalla de origen o en Inicio para la vinculación. Cuando faltan credenciales OAuth, «Continuar con Google» muestra un aviso al usarlo.
- Un login o un ingreso con Google que está en curso mientras se restablece la contraseña o se da de baja la cuenta no deja una sesión válida: la sesión se crea en una transacción que vuelve a comprobar la contraseña y la pertenencia con bloqueos compartidos.

Para activar Google en local, crear un cliente OAuth de tipo «Aplicación web» en Google Cloud Console y registrar la URI `http://localhost:5173/api/auth/google/callback`. Cargar `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` en `.env` y seguir los pasos de [Migraciones y datos de prueba](#migraciones-y-datos-de-prueba) para compilar, aplicar la migración y recrear `api`. La URI debe coincidir con `{APP_URL}/api/auth/google/callback` en cada entorno. Las pruebas de integración sustituyen el intercambio de Google y verifican el resto del flujo con PostgreSQL real.

## Configuración del taller

AUTH-07 / CFG (TS-20). Un solo módulo para datos comerciales, logo y numeración; las decisiones están en [docs/decisiones/0002-recuperacion-configuracion-google.md](docs/decisiones/0002-recuperacion-configuracion-google.md).

En la interfaz, **Datos del taller**, **Órdenes**, **Horarios y cupos** y **Equipo y accesos** comparten el encabezado y la navegación de Configuración (`SettingsLayout`), siguiendo la estética «Tu taller, a fondo». Cada pestaña aparece solo con su permiso. En escritorio las tarjetas aprovechan el ancho disponible y el guardado general queda al final del formulario, alineado a la izquierda. En celular se apilan las tarjetas y el guardado queda al final del formulario, debajo de todo el contenido. El logo conserva su guardado independiente. Eliminar el logo, quitar un control de órdenes y desactivar un acceso requieren confirmación. Al escribir el tercer dígito de una franja horaria se agrega automáticamente el separador del formato HH:mm. Si hay cambios pendientes en una sección de Configuración, al navegar se solicita confirmar si se descartan o si se continúa editando. Al recargar o cerrar la pestaña se usa el aviso del navegador. Los campos aplican los mismos límites que la API y explican el formato esperado (CUIT, prefijos, vigencia).

| Ruta de la API                                                          | Acceso                                  |
| ----------------------------------------------------------------------- | --------------------------------------- |
| `GET /api/workshop-settings`                                            | Dueño/Administrador (`settings.read`)   |
| `PUT /api/workshop-settings`                                            | Dueño/Administrador (`settings.manage`) |
| `PUT /api/workshop-settings/logo`, `DELETE /api/workshop-settings/logo` | Dueño/Administrador (`settings.manage`) |
| `GET /api/workshop-settings/logo`                                       | Cualquier integrante activo del taller  |

Contrato de `GET` y `PUT /api/workshop-settings`. El `PUT` reemplaza todo y recibe los mismos campos, salvo `logo` y `updatedAt`:

```json
{
  "workshopName": "Taller Horizonte",
  "taxId": "20123456786",
  "address": "Av. Siempre Viva 742",
  "locality": "Córdoba",
  "contactPhone": "351 555-0101",
  "contactEmail": "contacto@horizonte.example",
  "documentFooter": "Texto para presupuestos y comprobantes",
  "quoteValidityDays": 15,
  "defaultTerms": "Condiciones comerciales predeterminadas",
  "numbering": {
    "workOrder": { "prefix": "OT-", "next": 42 },
    "estimate": { "prefix": "PRE-", "next": 18 }
  },
  "logo": {
    "contentType": "image/png",
    "size": 20480,
    "updatedAt": "…",
    "url": "/api/workshop-settings/logo"
  },
  "updatedAt": "…"
}
```

- El taller sale siempre de la sesión: no hay ids de taller en rutas ni cuerpos. Un campo extra como `workshopId` se rechaza con 400.
- `workshopName` es el nombre del taller (el que devuelve `/api/auth/me`).
- `taxId` acepta `20-12345678-6` o solo dígitos, se guarda con 11 dígitos y valida el dígito verificador.
- Los textos vacíos se guardan como `null`. `quoteValidityDays` va de 1 a 365.
- Los prefijos admiten hasta 10 letras mayúsculas o guiones, **sin dígitos**, para que el número visible sea inequívoco: con dígitos, `OT-1` + 0001 y `OT-` + 10001 darían el mismo `OT-10001`. La regla se valida en la API y en SQL.
- `next` no puede ser menor que el valor actual, para no repetir números. Los errores llegan por campo, por ejemplo `numbering.workOrder.next`.
- **Numeración.** Los correlativos son por taller y tipo de documento. El alta de órdenes, presupuestos y liquidaciones usa `NumberingService.allocate` en la misma transacción para asignar un número distinto a cada alta simultánea y devolver el correlativo si la transacción se revierte. El formato visible combina el prefijo con al menos cuatro dígitos, como `OT-0042`. Cambiar el prefijo o el próximo número afecta solo a los documentos nuevos: los emitidos conservan su número.
- **Uso en documentos (TS-57, CFG-03 a CFG-05).** El PDF de la OT, el presupuesto comercial y el comprobante interno de cobro muestran el nombre, CUIT, domicilio, localidad, teléfono, email, logo y texto para documentos del taller de la sesión. Sin logo, el documento se emite con la inicial del taller. Un presupuesto nuevo toma la vigencia y las condiciones predeterminadas al crearse; cambiarlas después no modifica los presupuestos existentes.
- **Logo:** se sube como `multipart/form-data` en el campo `logo`. Acepta PNG, JPEG o WebP de hasta 2 MB, validados por el contenido del archivo y no por el nombre (SVG se rechaza). Más grande responde 413 con `code: FILE_TOO_LARGE`. Se guarda en el volumen privado `workshop_files` (`FILES_DIR`), nunca como archivo estático: la API lo entrega con `Cache-Control: private, no-store` y `X-Content-Type-Options: nosniff`, y un taller no puede leer el de otro. Reemplazarlo o borrarlo elimina el archivo anterior. El volumen debe respaldarse junto con la base de datos.

## Clientes en la aplicación

En escritorio, abrí **Clientes** en el menú lateral. En móvil, abrí **Menú → Clientes**. Buscá por nombre o razón social, teléfono, DNI o CUIT y seleccioná un resultado para abrir su ficha y consultar los vehículos asociados. Los botones **Activos**, **Archivados** y **Todos** filtran el listado.

En ventanas de 1360 px o más, el listado es una tabla con tipo, teléfono, estado, acciones y **Ver vehículos**, que abre la ficha en esa sección. En las más angostas y en el celular muestra una tarjeta por cliente, con sus acciones en el botón **⋯**.

Desde una ficha o el alta, **Volver a clientes** regresa al listado con la búsqueda y el filtro seleccionados. Desde la edición en pantalla completa, **Volver al cliente** regresa a la ficha.

Dueño/Administrador y Recepción pueden usar **Nuevo cliente** para registrar un contacto con solo el teléfono en un modal sobre el listado. El lápiz de cada fila, o **Editar cliente** dentro de **⋯**, abre otro modal con los datos de la ficha. Al guardar, la grilla se actualiza y conserva la búsqueda y el filtro. El tipo se elige con los botones **Particular** y **Empresa**. En móvil, **Más datos** despliega DNI/CUIT, email, dirección y notas. Los errores de validación aparecen junto al campo y conservan el formulario. Las consultas de ficha y vehículos tienen estados y reintentos separados.

En la ficha, **Editar cliente** abre un modal sobre la ficha y actualiza los datos al guardar. Para archivar un cliente activo, abrí **Más acciones** y elegí **Archivar cliente**. La ficha pide confirmación antes de guardar el cambio.

En los formularios de Clientes y Vehículos, **Guardar** y **Cancelar** quedan visibles al desplazarse por los campos. En móvil, los formularios que se abren desde el listado aparecen como un panel inferior.

TS-29 incorpora el **Historial** de órdenes de trabajo, presupuestos y pagos a la ficha. Las pestañas **Órdenes**, **Presupuestos** y **Pagos** muestran la cantidad de movimientos y se recorren con las flechas del teclado. Cada una indica si está vacía, si el rol no tiene acceso o si su módulo aún no está disponible. Los pagos abren la orden a la que pertenecen. Una falla de consulta permite reintentar el historial desde la ficha.

El listado abre en **Activos**. Dueño/Administrador y Recepción pueden archivar con el icono de archivo de la fila o desde la ficha. Los usuarios con acceso de lectura pueden seguir consultando la ficha y sus vínculos desde **Archivados** o **Todos**. Si se detectan posibles duplicados al guardar, un popup muestra las coincidencias y permite abrir las fichas existentes en otra pestaña, **Volver a editar** los datos ingresados o **Ver ficha guardada**. El siguiente guardado actualiza la ficha guardada.

## API de clientes

Las rutas usan la sesión para resolver el taller. Dueño/Administrador, Recepción y Mecánico pueden consultar. Dueño/Administrador y Recepción pueden registrar y editar.

| Método y ruta                     | Resultado                                                                                                                                                         |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/customers`             | Devuelve con 201 la ficha creada. Con solo `phone`, el contacto se guarda como particular activo.                                                                 |
| `GET /api/customers?q=...`        | Devuelve una lista de resúmenes con `id`, `type`, `name`, `phone`, `taxId` y `active`. Sin `q` lista el taller completo, incluidos los inactivos.                 |
| `GET /api/customers/:id`          | Devuelve la ficha, con `email`, `address`, `notes` y `createdAt` además de los campos del resumen.                                                                |
| `PATCH /api/customers/:id`        | Aplica los campos enviados y devuelve la ficha actualizada.                                                                                                       |
| `GET /api/customers/:id/vehicles` | Devuelve todos los vehículos del titular actual, incluidos los inactivos, con `id`, `customerId`, `plate`, `brand`, `model`, `year`, `vin`, `mileage` y `active`. |

`type` admite `INDIVIDUAL` y `COMPANY`. El nombre o razón social usa `name` y el teléfono o WhatsApp usa `phone`. El campo opcional `taxId` acepta un DNI de 7 u 8 dígitos o un CUIT con dígito verificador válido y se guarda sin separadores. Se pueden limpiar `name`, `taxId`, `email`, `address` y `notes` con `null` o texto en blanco.

`q` busca coincidencias parciales en el nombre o razón social sin distinguir mayúsculas, y en el teléfono o documento por sus dígitos. Una búsqueda sin coincidencias o una ficha sin vehículos devuelve `[]`. Una ficha ajena o inexistente devuelve 404. Los datos inválidos devuelven 400 con `code: 'VALIDATION_ERROR'` y mensajes por campo en `fields`; una edición inválida conserva la ficha previa.

### Archivado, historial y duplicados · TS-28

- **Archivar.** `PATCH /api/customers/:id/archive` no requiere cuerpo y devuelve 200 con la ficha y `active: false`. Repetir el pedido devuelve la ficha archivada. Dueño/Administrador y Recepción pueden archivar. Los usuarios con permiso de lectura pueden seguir consultando la ficha, su historial y sus vehículos. Las altas y los cambios de titular requieren un cliente activo.
- **Consultar historial.** `GET /api/customers/:id/history` devuelve 200 con `customerId` y las categorías `workOrders`, `estimates` y `payments`. Una categoría integrada devuelve `{ "status": "available", "items": [...] }`, con `items: []` si el cliente no tiene operaciones. Si el rol no puede leerla, devuelve `{ "status": "restricted" }`, y mientras el módulo no exista, `{ "status": "unavailable" }`. Desde TS-59, `workOrders` y `estimates` están integradas y `payments` sigue sin módulo. Ver [Historial, búsqueda y auditoría](#historial-búsqueda-y-auditoría-ts-59-y-ts-60).
- **Archivar.** `PATCH /api/customers/:id/archive` no requiere cuerpo y devuelve 200 con la ficha y `active: false`. Repetir el pedido devuelve la ficha archivada. Dueño/Administrador y Recepción pueden archivar. Los usuarios con permiso de lectura pueden seguir consultando la ficha, su historial y sus vehículos. El frontend puede mostrar «Archivado» cuando `active` sea `false`.
- **Consultar historial.** `GET /api/customers/:id/history` devuelve 200 con `customerId` y las categorías `workOrders`, `estimates` y `payments`. Las categorías disponibles devuelven `{ "status": "available", "items": [...] }`, con `items: []` si el cliente no tiene movimientos. Si el rol carece del permiso de lectura, devuelven `{ "status": "restricted" }`. Pagos muestra anticipos, cobros, devoluciones y correcciones de las órdenes ingresadas a nombre del cliente, con fecha, importe y enlace a la orden. Dueño/Administrador y Recepción pueden consultar los pagos con `pricing.manage`. Ver [Historial, búsqueda y auditoría](#historial-búsqueda-y-auditoría-ts-59-y-ts-60).
- **Advertir posibles duplicados.** El alta y la edición conservan sus respuestas 201 y 200. Si hay coincidencias, la ficha devuelta incluye `warnings: [{ code: 'POSSIBLE_DUPLICATE', matches: [...] }]`. Cada coincidencia trae `id`, `name`, `active` y `matchedFields` con los campos coincidentes. El guardado ya se realizó cuando llega la advertencia. Cada ficha conserva su propio identificador.

La comparación usa el teléfono completo por sus dígitos, el DNI/CUIT completo sin separadores y el email completo sin distinguir mayúsculas ni espacios exteriores. Basta que coincida uno de esos campos. Los documentos y emails vacíos se omiten. En una edición se compara la ficha resultante con las demás, incluidas las archivadas, dentro del mismo taller. Una ficha inexistente o ajena devuelve 404 en archivado e historial.

## Pantallas de Vehículos (TS-31 y TS-33)

Entrá por **Vehículos** en la navegación de escritorio o desde **Menú** en móvil. Desde la ficha, **Volver a vehículos** conserva la búsqueda, los filtros y la página del listado. Si abriste el vehículo desde la ficha de un cliente, **Volver al cliente** te lleva a sus vehículos asociados. Recepción y Dueño pueden crear y editar vehículos. Mecánica puede consultar. Para el alta alcanza con elegir un titular y el formulario señala los errores junto a los campos.

El listado busca por patente, VIN o nombre del titular y se filtra con **Activos**, **Archivados** y **Todos**. En ventanas de 1360 px o más es una tabla; en las más angostas y en el celular, una tarjeta por vehículo, con sus acciones en el botón **⋯**.

**Nuevo vehículo** y **Editar** abren modales de alta y edición sobre el listado. Los modales de Clientes y Vehículos piden confirmación al cerrar un formulario con cambios sin guardar. En Vehículos, esa confirmación permite **Seguir editando**, **Guardar** o **Descartar cambios**, también en observaciones y cambio de titular. Después de guardar se mantienen la búsqueda y el filtro. El vehículo archivado sigue disponible desde **Archivados** o **Todos**, con su titularidad y sus órdenes.

En la ficha del vehículo, **Editar vehículo** abre un modal en la misma ficha. **Más acciones** permite archivar o eliminar la ficha con confirmación.

En los listados de Clientes y Vehículos, la flecha vuelve al **Menú** en móvil. En escritorio, la navegación está en la barra lateral. El lápiz edita, la caja con flecha archiva y la papelera elimina definitivamente. Cada icono muestra su etiqueta al pasar el cursor o enfocarlo con el teclado. Los diálogos de archivo y eliminación identifican la ficha, explican el efecto y ofrecen **Cancelar** junto a la confirmación. **Archivar** conserva el historial en **Archivados**. **Eliminar** requiere permiso `customers.write` y solo se permite si no hay vínculos que deban conservarse. Los registros con historial de cambios de titular, órdenes u otros vínculos protegidos devuelven 409. Los endpoints `DELETE /api/customers/:id` y `DELETE /api/vehicles/:id` devuelven 204 al completar y 404 para fichas inexistentes o de otro taller.

Los listados consultan `GET /api/customers?page=1&status=active` y `GET /api/vehicles?page=1&status=active`. Admiten `q` y estados `active`, `archived` o `all`. Con `page` se devuelven `items`, el total filtrado `total`, la página efectiva `page` y el indicador `hasNext`. El tamaño es de 10 por defecto y en escritorio se puede elegir 25 o 50 mediante `limit`. Sin página se mantiene la respuesta anterior para los demás módulos.

**Registrar vehículo** desde la ficha de un cliente abre un modal con el titular fijo y actualiza los vehículos asociados al guardar. Desde el listado o al cambiar el titular, el campo de titular permite buscar y seleccionar clientes activos por nombre o teléfono en una lista con esquinas redondeadas. Se puede elegir con flechas y Enter. Si la patente de un alta ya pertenece a un vehículo activo, el formulario permite buscar esa ficha sin perder el borrador.

El historial distingue un error recuperable de una consulta vacía. Cada fila abre la OT y muestra su número, estado, fecha, kilometraje, cliente registrado y el resumen del control.

Desde la ficha, Dueño/Administrador y Recepción pueden guardar observaciones, adjuntar una foto JPEG, PNG o WebP de hasta 500 KB por vez y cambiar el titular. **Editar observaciones** y **Cambiar titular** abren popups que quedan abiertos con lo cargado si la API falla. Si falla la carga de una foto, se puede reintentar con el archivo seleccionado. El cambio de titular muestra el actual y el nuevo antes de confirmar; las órdenes ya cargadas conservan su cliente. Después de guardar, la ficha actualiza la titularidad y sus períodos anteriores. Las listas de los clientes afectados se vuelven a consultar al abrir sus fichas. Mecánico puede consultar las observaciones, fotografías y titularidad.

Referencias de Figma [listado de escritorio](https://www.figma.com/design/WpCWUicur4LkBKyeOs3WQo/SaaS-Taller?node-id=12-144) y [listado móvil](https://www.figma.com/design/WpCWUicur4LkBKyeOs3WQo/SaaS-Taller?node-id=29-431).

## API de vehículos

Las rutas resuelven el taller desde la sesión. Dueño/Administrador, Recepción y Mecánico pueden consultar con `customers.read`. Dueño/Administrador y Recepción pueden registrar y editar con `customers.write`.

| Método y ruta                     | Resultado                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/vehicles`              | Devuelve 201 con la ficha. El único campo obligatorio es `customerId`, de un cliente del taller.                                                                                                                                                                                                                                                                                                            |
| `GET /api/vehicles?q=...`         | Devuelve fichas con coincidencias parciales por patente o VIN/chasis. Con `byModel=true` busca también marca y modelo. En el listado paginado (`page`), `byOwner=true` suma los vehículos cuyo titular actual coincide por nombre, sin distinguir tildes ni mayúsculas. Sin `q` lista el taller completo. Incluye vehículos inactivos después de los activos. Una búsqueda sin coincidencias devuelve `[]`. |
| `GET /api/vehicles/:id`           | Devuelve 200 con la ficha.                                                                                                                                                                                                                                                                                                                                                                                  |
| `PATCH /api/vehicles/:id`         | Aplica los campos enviados y devuelve 200 con la ficha actualizada.                                                                                                                                                                                                                                                                                                                                         |
| `PATCH /api/vehicles/:id/archive` | Devuelve 200 con `active: false`. Requiere `customers.write`, admite reintentos y conserva la titularidad y el historial.                                                                                                                                                                                                                                                                                   |
| `GET /api/vehicles/:id/history`   | Devuelve 200 con `vehicleId` y `workOrders`.                                                                                                                                                                                                                                                                                                                                                                |

La ficha usa los mismos campos que `GET /api/customers/:id/vehicles`: `id`, `customerId`, `plate`, `brand`, `model`, `year`, `vin`, `mileage` y `active`. Los campos editables son `plate`, `brand`, `model`, `year`, `vin` y `mileage`. Todos admiten `null`; los textos en blanco también se guardan como `null`. El cambio de titular corresponde a VEH-07.

La patente se normaliza a mayúsculas y sin espacios ni guiones, y admite hasta 20 caracteres alfanuméricos. Marca y modelo admiten 80 y 100 caracteres respectivamente. El VIN o número de chasis admite hasta 30 caracteres, se guarda recortado y en mayúsculas, y se busca sin distinguir mayúsculas. El año admite enteros de 1886 a 9999 y el kilometraje admite enteros entre 0 y 2147483647. El parámetro `q` admite hasta 160 caracteres.

La API devuelve 400 con `VALIDATION_ERROR` y mensajes en `fields` ante una entrada inválida, incluso si el cliente no está en el taller. Una patente ya en uso por un vehículo activo del taller devuelve 409 con `VEHICLE_PLATE_IN_USE` y `fields.plate`. Una ficha ajena o inexistente devuelve 404.

TS-32 incorpora las observaciones y el cambio de titular en la API. La lectura requiere `customers.read` y la edición, `customers.write`.

- `GET /api/vehicles/:id/notes` devuelve `{ notes }`.
- `PUT /api/vehicles/:id/notes` reemplaza `notes` y devuelve el texto guardado. Admite hasta 2000 caracteres. Se recortan los extremos y se guarda `null` para borrar o cuando el texto queda vacío.
- `GET /api/vehicles/:id/ownership` devuelve períodos con `id`, `customerId`, `startedAt` y `endedAt`. El período vigente se muestra primero y tiene `endedAt: null`.
- `PUT /api/vehicles/:id/ownership` cambia el titular y devuelve `{ customerId }`. Repetir el titular vigente conserva el historial. Si el cliente no pertenece al taller, devuelve 400 y conserva el titular vigente.

El cambio de titular y el cierre y apertura de períodos ocurren en la misma escritura de PostgreSQL.

### Fotos de vehículos (TS-32)

- `POST /api/vehicles/:id/photos` admite un archivo por solicitud en `multipart/form-data`, campo `photo`, con permiso `customers.write`. Devuelve 201 con `id`, `contentType`, `size` en bytes y `createdAt`.
- `GET /api/vehicles/:id/photos` lista esos metadatos para usuarios con `customers.read`. `GET /api/vehicles/:id/photos/:photoId` devuelve la imagen con ese mismo permiso y sin caché.
- El servidor verifica la firma, el cierre del archivo y la decodificación de JPEG, PNG y WebP. Las nuevas cargas admiten hasta **500 KB (500.000 bytes) inclusive** y **24 megapíxeles decodificados**. Las fotos cargadas anteriormente se siguen consultando con su tamaño original. Una imagen dañada, truncada o en un formato incompatible devuelve 400. Una foto que supera el tamaño en bytes devuelve 413 y un recurso ajeno devuelve 404. La ficha de vehículos usa estas rutas desde TS-33.

La API conserva los metadatos y la clave privada del objeto en PostgreSQL y escribe el archivo en un bucket privado de Cloudflare R2 Standard. Creá un bucket para cada entorno que necesite fotos, mantené deshabilitados el acceso `r2.dev` y los dominios públicos, y usá un token **Object Read & Write** limitado a ese bucket. Cargá `R2_ACCOUNT_ID`, `R2_VEHICLE_PHOTOS_BUCKET`, `R2_ACCESS_KEY_ID` y `R2_SECRET_ACCESS_KEY` en el entorno privado de la API. Con las cuatro variables vacías, la carga devuelve 503 y el resto de la API puede iniciar. [Credenciales de R2](https://developers.cloudflare.com/r2/api/tokens/)

Cada carga se registra como pendiente antes de escribir en R2 y se vuelve visible cuando PostgreSQL confirma el alta. Con R2 configurado, la API revisa las cargas pendientes al arrancar y cada minuto. Si una carga sigue pendiente después de cinco minutos, elimina el objeto y luego el registro. Si PostgreSQL o R2 están indisponibles, vuelve a intentar la limpieza en un ciclo posterior. Aplicar `202612080002_vehicle_photo_uploads` conserva como disponibles las fotos registradas previamente.

Para habilitar la funcionalidad local con Docker Compose, compilá la API y aplicá la migración que agrega la tabla de metadatos antes de iniciar el contenedor nuevo:

```bash
docker compose build api
docker compose run --rm --no-deps api pnpm db:migrate
docker compose up -d --no-deps api
```

Desde TS-59, `workOrders` devuelve `{ "status": "available", "items": [...] }`, con `items: []` cuando el vehículo no tiene OT. Cada ítem contiene el ID de la OT en `id`, el número visible en `number`, el estado actual en `status`, el cliente registrado al ingreso en `customerId`, la fecha ISO de ingreso en `receivedAt` y la lectura de ese ingreso en `mileage`. Las OT se ordenan de la más reciente a la más antigua e incluyen las de titulares anteriores. El Mecánico ve solo sus órdenes y las que no tienen mecánico.

TS-34 usa `VehiclesService.recordIntake` para actualizar la ficha y persistir la OT con la misma lectura. El historial de Clientes también se conecta en TS-59 (`CUSTOMER_HISTORY_READERS`).

## Ingreso y ficha de órdenes de trabajo

Dueño/Administrador y Recepción pueden abrir **Nuevo ingreso** desde Inicio o desde la ficha de un vehículo activo. Desde la ficha se precargan el vehículo y su titular. El formulario busca clientes por nombre, teléfono o DNI/CUIT y vehículos activos por patente, VIN, marca o modelo. Al seleccionar un cliente registrado, el campo Vehículo despliega sus vehículos activos al recibir foco, y permite filtrar la lista. Al cambiar de cliente se limpia la selección anterior. También permite cargar ambas fichas dentro del ingreso y conservar los datos si el guardado falla. La API rechaza el alta si el vehículo elegido se archivó antes de confirmar.

Al confirmar, la aplicación abre la ficha de la OT con el número que asignó la API, el estado **Ingresado**, el cliente, el vehículo, la fecha, el kilometraje y el problema informado. La orden aparece en **Órdenes de trabajo** dentro de **Ingresado**.

Diseños de Figma para [ingreso en escritorio](https://www.figma.com/design/WpCWUicur4LkBKyeOs3WQo/SaaS-Taller?node-id=8-126), [ingreso móvil](https://www.figma.com/design/WpCWUicur4LkBKyeOs3WQo/SaaS-Taller?node-id=9-152), [ficha en escritorio](https://www.figma.com/design/WpCWUicur4LkBKyeOs3WQo/SaaS-Taller?node-id=8-239) y [ficha móvil](https://www.figma.com/design/WpCWUicur4LkBKyeOs3WQo/SaaS-Taller?node-id=29-148).

### Tablero, lista y control general (TS-67)

Antes de usar la nueva ficha, aplicá las migraciones `202612140001_vehicle_inspection` y `202612140002_order_settings` con el [procedimiento de migraciones](#migraciones-y-datos-de-prueba). Las órdenes existentes empiezan sin revisiones registradas.

En **Órdenes** podés alternar entre **Tablero** y **Lista**. En móvil, el tablero apila los estados uno debajo del otro. En escritorio, los estados visibles se reparten el ancho de cada fila. Si queda uno solo ocupa todo el ancho. El desplazamiento horizontal aparece cuando las tarjetas ya no caben con su ancho mínimo. En **Activas** solo aparecen las órdenes abiertas. **Historial** reúne entregadas y canceladas en una lista independiente (TS-73). La lista muestra el cliente, el vehículo con su patente en formato de chapa y la entrega prevista. En móvil cada fila se presenta como una tarjeta. Seleccioná una orden o abrí **Más acciones** para consultar los documentos PDF, contactar por WhatsApp o gestionar la asignación y el estado según tus permisos.

El selector **Todas** solo ofrece los estados habilitados en el taller, tanto en Tablero como en Lista. Si se desactiva el estado de un filtro guardado, la vista vuelve a Todas. Los indicadores muestran todas las órdenes activas visibles para tu usuario. Al elegir uno se reemplazan los filtros actuales. Una orden activa está atrasada cuando venció su entrega estimada. Los contadores por columna incluyen todas las páginas del resultado filtrado. El tablero reparte hasta 30 órdenes por página, una por cada estado en cada ronda hasta completar el cupo. Cada columna respeta su orden interno. Las listas de Activas e Historial muestran 10 por página en móvil y permiten elegir 10, 25 o 50 en escritorio. La vista, la búsqueda, el orden y los filtros se conservan en la URL. **Quitar filtros** también limpia la búsqueda. Podés actualizar manualmente con el botón ↻.

**Historial (TS-73)** ofrece un icono de ojo para abrir la orden y un icono PDF para consultar y descargar los documentos según tus permisos. Muestra primero los cierres más recientes de los últimos 30 días, según la fecha efectiva de entrega o cancelación en Argentina. Podés elegir 7, 30 o 90 días, un período personalizado o todo el historial. Al escribir una búsqueda se amplía el período predeterminado a todo el historial. Si elegiste un período explícito se respeta. Al volver de la ficha se recuperan la página, los filtros y la fila si sigue en el resultado.

Entregar una OT con deuda la quita de Activas y mantiene el saldo en Cobros pendientes. La grilla no muestra datos financieros. Se mantienen las transiciones del taller, incluida la vuelta de Listo para entregar a reparación cuando está habilitada. Entregado y Cancelado siguen siendo estados finales.

En **Configurar órdenes**, el Dueño/Administrador elige las etapas intermedias del taller y los puntos del control general. También se accede desde **Configuración → Órdenes**. Ingresado, Entregado y Cancelado son fijos. Para desactivar una etapa primero hay que mover sus órdenes. Desde TS-78 se puede avanzar directamente a cualquier etapa habilitada según el rol. Las transiciones omiten las etapas desactivadas. Al entregar directamente desde otra etapa, la entrega registra la finalización en ese momento. La liquidación está disponible desde el ingreso. Se mantienen los permisos de gestión.

Podés agregar, quitar o restablecer controles. Una lista vacía oculta el control general. Cada orden sin revisión usa la plantilla vigente hasta el primer guardado. A partir de entonces conserva sus puntos, incluso si cambian los del taller.

En **Resumen**, Dueño y el mecánico asignado pueden guardar avances del **Control general del vehículo** en órdenes abiertas. Los puntos admiten Sin revisar, Conforme, Observado, Crítico y No aplica. Se pueden anotar hallazgos individuales y observaciones generales. Las revisiones pendientes generan un aviso al finalizar. Recepción puede consultarlas. El checklist de **Recepción** conserva por separado combustible, daños y pertenencias.

El historial del vehículo muestra el progreso por OT y la ficha muestra la última revisión con autor y fecha. El PDF de la orden y el comprobante distinguen ambas revisiones. Al crear un presupuesto desde la OT, podés agregar los puntos observados o críticos a las notas del borrador. Esto no registra conceptos, consumos ni cobros.

**Nuevo ingreso** abre el formulario sobre la vista de órdenes. Al elegir un vehículo existente, se completa su titular. Si buscás primero un cliente, el desplegable de vehículos muestra sus fichas activas. Podés cerrar el modal con la cruz o con Escape. En **Recepción** podés indicar el combustible o dejarlo sin informar. Al confirmar, se actualiza la vista y aparece un aviso temporal con el enlace **Ver orden**. **Cambiar estado** también abre un modal desde Tablero o Lista y mantiene la vista que estabas usando.

Para mover una tarjeta, arrastrá su control de agarre en la parte superior derecha hasta una columna resaltada, con el mouse o desde la pantalla táctil. En móvil, los tres puntos se ubican junto a Cambiar estado. El tablero mueve la tarjeta cuando la API confirma el cambio. Finalizar, entregar y cancelar siguen pidiendo confirmación. **Gestionar estado** permite hacer los mismos cambios con teclado o sin arrastrar.

Referencias de Figma para el [tablero de escritorio](https://www.figma.com/design/WpCWUicur4LkBKyeOs3WQo/SaaS-Taller?node-id=8-2) y las [órdenes en móvil](https://www.figma.com/design/WpCWUicur4LkBKyeOs3WQo/SaaS-Taller?node-id=29-92).

Desde la ficha podés guardar el diagnóstico y las observaciones, consultar el historial de estados y agregar servicios o repuestos con descripción, código opcional y cantidad. Dueño/Administrador y Recepción pueden asignar como responsable a un Mecánico o Dueño/Administrador activo del taller. El dueño también puede asignarse a sí mismo. La API de la OT admite también el consumo con un producto del catálogo.

**Finalizar orden** mueve la orden directamente a **Entregado**, con el permiso de gestión de Dueño/Administrador o Recepción. **Listo para entregar** se puede elegir desde Cambiar estado cuando está habilitado. Si se rechaza una transición, la pantalla conserva el estado que estaba mostrando e informa el motivo. Cuando otra persona cambió el estado, usá **Recargar estado** para consultar la versión actual.

En escritorio, el resumen y las secciones de recepción, diagnóstico, repuestos y servicios, historial y PDF se muestran en una columna centrada. El resumen incluye las fichas de cliente y vehículo después del control general. Si cambiás de sección o salís de la orden con una revisión o recepción sin guardar, podés guardar, descartar o seguir editando desde el aviso.

### Editar una orden (TS-70)

Dueño/Administrador y Recepción pueden abrir **Editar orden** desde **Más acciones** en Tablero o Lista y desde el lápiz de la ficha. En móvil ocupa toda la pantalla. Para guardar, cambiá algún dato e indicá el motivo. Si falla, el formulario conserva lo escrito. Si otra persona actualizó la OT, copiá los cambios que quieras conservar y volvé a abrir el editor.

- En **Ingresado** podés cambiar el cliente y el vehículo por fichas activas del mismo taller que coincidan en titularidad. El vínculo queda bloqueado si hay turno, presupuesto, liquidación, cobros, servicios o repuestos, fotos, controles o diagnóstico.
- Desde **Ingresado** hasta **En pruebas** podés corregir kilometraje, fecha y hora de ingreso, entrega estimada, mecánico y problema informado.
- En **Listo para entregar** solo se pueden corregir la entrega estimada y el mecánico. En **Entregado** y **Cancelado** se bloquea la edición.

**Historial** muestra a Dueño y Recepción las correcciones con autor, fecha, motivo y valores anteriores y nuevos. Se conservan el número, creador y fecha de creación. Cada PDF nuevo de la OT usa los datos vigentes. Los comprobantes y operaciones comerciales conservan sus datos.

Aplicá la migración `202612140003_work_order_edits` antes de iniciar la API actualizada. Al corregir una lectura, la fecha de ingreso o el vehículo, se toma la última visita por fecha y correlativo de cada vehículo afectado y se protegen las lecturas manuales posteriores. La migración conserva la lectura de ficha si difiere del último ingreso registrado. Cuando el sistema anterior no guardó una lectura previa a la primera OT, reasignar esa única OT deja el vehículo anterior sin kilometraje informado.

## API de órdenes de trabajo

TS-34 cubre OT-01 a OT-03. Dueño/Administrador y Recepción pueden abrir órdenes con `workOrders.open`. Dueño/Administrador, Recepción y Mecánico pueden consultar con `workOrders.read`.

| Método y ruta              | Resultado                                                                                          |
| -------------------------- | -------------------------------------------------------------------------------------------------- |
| `POST /api/work-orders`    | Devuelve 201 con la orden creada en estado `RECEIVED` (Ingresado).                                 |
| `GET /api/work-orders/:id` | Devuelve 200 con la orden del taller autenticado. Devuelve 404 si la orden es ajena o inexistente. |

Para el alta sin turno, enviá `customerId` o un objeto `customer` con los mismos campos de `POST /api/customers`. Enviá también `vehicleId` o un objeto `vehicle` con los datos opcionales `plate`, `brand`, `model`, `year` y `vin`. Un vehículo nuevo queda a nombre del cliente indicado. Para un vehículo existente, la OT registra el cliente del ingreso y conserva la titularidad vigente.

En el alta de la OT, `fuelLevel` es opcional y admite los mismos niveles que el checklist de Recepción. Si se informa, se guarda con el autor y la hora del registro en la misma transacción.

Para ingresar desde Agenda (EP-11), aplicá las migraciones hasta `202612130002_appointment_vehicle_fields` y enviá `appointmentId`, `mileage` y `reportedIssue` a `POST /api/work-orders`. La API usa las fichas del turno y comprueba que sigan activas y que el cliente siga siendo el titular. Si enviás identificadores de ficha deben coincidir. Las fichas faltantes se pueden seleccionar o crear dentro de la misma transacción. El flujo rechaza turnos ajenos (404), cancelados o ausentes (409).

La confirmación bloquea el turno y guarda la OT, el vínculo, el estado Ingresado y ambos historiales en una transacción. Si falla, el turno queda agendado. Si ya se confirmó, el mismo pedido devuelve 201 con la orden existente y conserva el kilometraje y el correlativo originales.

El cuerpo requiere `mileage` como entero entre 0 y 2147483647 y `reportedIssue` como texto de hasta 2000 caracteres. `receivedAt` acepta fecha y hora ISO 8601 con segundos y zona horaria, por ejemplo `2026-12-08T08:30:00-03:00`. Si se omite, usa la hora de recepción de la solicitud. Los datos inválidos devuelven 400 con errores por campo. Los identificadores de clientes o vehículos ajenos se tratan como fichas inexistentes y devuelven 404.

La respuesta incluye `id`, `number`, `status`, `customerId`, `vehicleId`, `createdById`, `receivedAt`, `mileage`, `reportedIssue` y `createdAt`. El alta puede incluir las advertencias de duplicados si se creó un cliente. El número visible se conserva aunque cambie el prefijo del taller. Cada OT guarda su kilometraje histórico y la ficha del vehículo refleja la última escritura del ingreso. PostgreSQL revierte el número, las fichas nuevas, la titularidad inicial y el kilometraje si falla la creación de la OT.

Aplicá la migración `202612080001_work_orders` con el procedimiento de [migraciones y datos de prueba](#migraciones-y-datos-de-prueba) antes de usar las rutas.

### Corrección de ingreso (TS-70)

`PATCH /api/work-orders/:id` requiere `workOrders.open`, `version` (el `editVersion` de la ficha), `reason` de 1 a 500 caracteres y al menos un cambio efectivo. Admite `customerId`, `vehicleId`, `receivedAt`, `mileage`, `reportedIssue`, `estimatedDeliveryAt` y `mechanicId`. Usá fechas ISO con zona horaria y `null` para quitar la entrega o el mecánico. Devuelve la ficha actualizada. El campo `identityLock` explica el bloqueo del cliente y vehículo, o vale `null` si están habilitados. Las acciones individuales de recepción y asignación también aceptan `editVersion`.

El servidor responde 400 por datos inválidos, 403 por falta de permiso, 404 por OT ajena o inexistente y 409 por versión desactualizada, estado o vínculos incompatibles. En `GET /api/work-orders/:id/history`, los eventos de edición incluyen `reason` y `changes` con `field`, `before`, `after` y las etiquetas de las fichas vinculadas.

### Ajustes de órdenes en escritorio y móvil (TS-78)

Nuevo ingreso desde Inicio u Órdenes, Editar orden, Asignar mecánico y los menús de acciones y estado se abren desde abajo en móvil y centrados en escritorio. La ficha muestra Finalizar orden y Cancelar orden cuando están permitidos, con Cambiar estado y Asignar mecánico dentro del botón de tres puntos. El selector de estado se abre directamente desde las acciones del tablero y de la lista. Los desplegables de Órdenes reutilizan el estilo de Clientes en navegadores compatibles, con las opciones del cambio de estado debajo del campo y desplazamiento cuando falta espacio. La cancelación muestra un aviso informativo con icono y exige motivo. En Activas el menú de cada orden ofrece estado, mecánico, acceso a la ficha, edición, entrega y cancelación según permisos. En Historial se accede a la orden y sus documentos.

### Gestión operativa (TS-36)

TS-36 cubre OT-04 a OT-08, OT-12, OT-13 y HIS-03, solo en el backend. Las reglas y su justificación están en [0003 · Gestión operativa de la OT](docs/decisiones/0003-gestion-operativa-ot.md).

Resumen de reglas:

- Hay ocho estados.
- El Mecánico hace las transiciones técnicas. Dueño y Recepción hacen también las de gestión: aprobación, cancelación, entrega y reapertura.
- El Mecánico ve sus órdenes y las que no tienen mecánico.
- Las órdenes de otro taller o asignadas a otro mecánico responden 404.

| Método y ruta                                  | Permiso               | Resultado                                                              |
| ---------------------------------------------- | --------------------- | ---------------------------------------------------------------------- |
| `GET /api/work-orders`                         | `workOrders.read`     | 200 con `{ items, truncated }` para el tablero.                        |
| `GET /api/work-orders/mechanics`               | `workOrders.assign`   | 200 con los responsables activos del taller como `{ id, name, role }`. |
| `PUT /api/work-orders/:id/diagnosis`           | `workOrders.diagnose` | 200 con la ficha. Guarda el diagnóstico y las observaciones técnicas.  |
| `PUT /api/work-orders/:id/mechanic`            | `workOrders.assign`   | 200 con la ficha. Asigna o quita el mecánico. Solo Dueño y Recepción.  |
| `POST /api/work-orders/:id/status`             | `workOrders.diagnose` | 200 con la ficha. Cambia el estado y registra el historial.            |
| `GET /api/work-orders/:id/history`             | `workOrders.read`     | 200 con estados y ediciones visibles en orden cronológico.             |
| `POST /api/work-orders/:id/items`              | `inventory.consume`   | 201 con la línea nueva, o 200 con la existente si es un reintento.     |
| `POST /api/work-orders/:id/items/:itemId/void` | `inventory.consume`   | 200 con la línea anulada.                                              |

**Ficha** (`GET /api/work-orders/:id` y respuestas de las acciones): además de los campos de TS-34, incluye:

- `diagnosis`, `technicalNotes`, `diagnosisAt` y `diagnosisBy`;
- `mechanic`;
- `statusVersion`, `statusChangedAt`, `finishedAt`, `deliveredAt` y `cancelledAt`;
- `items`;
- `allowedTransitions`, la lista de estados que puede elegir el usuario de la sesión. Usala para mostrar u ocultar opciones.

Las personas se devuelven como `{ id, name }` o `null`. El `id` es el del usuario.

**Tablero**. Parámetros de consulta, todos opcionales:

- `view=board` y `view=list` restringen la consulta a estados activos. El tablero intercala estados y la lista usa el orden global. `view=history` solo devuelve entregadas y canceladas, con `closedAt` descendente y desempate por correlativo descendente.
- `status` admite estados separados por comas dentro de la vista elegida. Sin vista se conserva el contrato anterior, con activas por defecto y estados finales solo por selección explícita.
- En Historial, `period` admite `7`, `30`, `90` o `all`. Se incluye el día actual. Sin período, la API usa 30 días salvo que se indique una búsqueda o un rango de cierre. `closedFrom` y `closedTo` aceptan días inclusivos en Argentina (`YYYY-MM-DD`).
- `mechanicId`: UUID de un mecánico, o `unassigned` para las órdenes sin mecánico.
- `receivedFrom` y `receivedTo`: fecha de ingreso, como fecha de calendario (`YYYY-MM-DD`) o fecha y hora ISO 8601, por ejemplo `2026-12-09T08:30:00-03:00`. Una fecha de calendario abarca el día completo en hora argentina (TS-59). Un rango invertido responde 400 con `fields.receivedTo`.
- `limit` admite entre 1 y 500, con 200 por defecto. `page` empieza en 1 y devuelve la página efectiva ajustada a la última disponible, `total`, `counts` por estado e `indicators` sobre las activas visibles.
- `q` busca hasta 100 caracteres en número, patente, marca y modelo, cliente, teléfono o mecánico antes de paginar. `delivery` filtra la entrega prevista por día argentino y `overdue=yes` selecciona atrasadas.
- `sort` admite `recent`, `number`, `plate`, `customer`, `mechanic`, `status`, `received` y `delivery`. `direction` admite `asc` y `desc`.

Cada elemento trae `id`, `number`, `status`, `statusVersion`, `statusChangedAt`, `receivedAt`, `reportedIssue`, `mechanic`, `vehicle { id, plate, brand, model }`, `customer { id, name, phone }` y `allowedTransitions` para el rol de la sesión. También incluye `estimatedDeliveryAt` e `inspectionSummary` con los recuentos de revisados, observados y críticos. Por defecto vienen ordenados por último cambio de estado, del más reciente al más antiguo. Si `truncated` es `true`, hay más órdenes que el límite.

**Cuerpos**:

- Diagnóstico: `{ "diagnosis": "…", "technicalNotes": "…" | null }`. `diagnosis` es obligatorio. Cada campo admite hasta 4000 caracteres.
- Mecánico: `{ "mechanicId": "<uuid de usuario>" | null }`. Si el usuario no es Mecánico o Dueño/Administrador activo del taller, la respuesta es 400 en `fields.mechanicId`.
- Estado: `{ "expectedStatus": "IN_REPAIR", "expectedStatusVersion": 3, "status": "IN_TESTING", "note": "…" }`.
  - `expectedStatus` y `expectedStatusVersion` son obligatorios. Enviá `status` y `statusVersion` de la ficha o tarjeta que muestra la pantalla.
  - `note` admite hasta 1000 caracteres y es obligatoria para `CANCELLED`.
- Ítem: `{ "operationId": "<uuid>", "type": "SERVICE" | "PART", "description": "…", "code": "FR-021", "quantity": "1.5" }`.
  - Generá el `operationId` una vez por carga y reutilizalo en los reintentos.
  - `quantity` acepta número o texto, mayor que cero, con hasta 3 decimales. Se devuelve como texto.
  - Con `type: "PART"` y `productId`, el servidor toma el nombre y el código del catálogo. La ficha incluye `productId` y `returnedQuantity` para esas líneas. El campo `quantity` de la línea conserva la cantidad original.
  - No hay precios.
- Anulación: `{ "reason": "…" }`, hasta 500 caracteres.

**Errores**:

| Código                | Estado | Causa                                                                                              |
| --------------------- | ------ | -------------------------------------------------------------------------------------------------- |
| `VALIDATION_ERROR`    | 400    | Error en un campo. El detalle viene en `fields`.                                                   |
| `FORBIDDEN`           | 403    | Transición de gestión pedida por un Mecánico.                                                      |
| `STATUS_CHANGED`      | 409    | La vista quedó desactualizada. Incluye `currentStatus` y `currentStatusVersion`. Recargá la ficha. |
| `INVALID_TRANSITION`  | 409    | Desde el estado actual no se puede pasar al estado pedido.                                         |
| `WORK_ORDER_CLOSED`   | 409    | La orden está entregada o cancelada.                                                               |
| `OPERATION_ID_REUSED` | 409    | El `operationId` ya se usó con otros datos.                                                        |
| `ITEM_ALREADY_VOIDED` | 409    | La línea ya estaba anulada.                                                                        |
| `ITEM_NOT_FOUND`      | 404    | La línea no existe en esa orden.                                                                   |

Antes de usar estas rutas, aplicá las migraciones pendientes. `202612080004_work_order_management` crea la fila inicial del historial para las órdenes existentes y `202612090002_work_order_status_version` inicializa su versión de estado en cero.

### Control general de la OT (TS-67)

`GET /api/work-orders/settings` devuelve la versión, las etapas desactivadas, los controles y las cantidades por etapa. `PUT` en esa ruta recibe `version`, `disabled` y `labels` con hasta 60 nombres únicos de hasta 100 caracteres. Ambos requieren `settings.manage`. Una edición concurrente o una etapa en uso devuelve 409.

`PUT /api/work-orders/:id/inspection` recibe `version` (0 para el primer guardado), `notes` (hasta 1000 caracteres) y `checks` en el orden de `inspectionPoints` de la ficha. Cada objeto lleva la `key` provista por la API, `result` (pending, ok, observed, critical o na) y `note` (hasta 300 caracteres). Usá texto vacío si no hay observación.

Devuelve la ficha actualizada. `inspection` es nulo antes del primer guardado. Cada guardado agrega una versión con autor y fecha. El servidor bloquea la OT y responde 409 ante una versión desactualizada o una orden cerrada, 403 si falta autorización y 404 para órdenes fuera del alcance de la sesión.

### Recepción, fotos, cancelación y PDF (TS-38)

TS-38 cubre OT-09 a OT-11 y OT-14 a OT-15, solo en el backend. Las reglas están en [0004 · Datos de recepción, fotos, cancelación y PDF](docs/decisiones/0004-recepcion-cancelacion-pdf-ot.md).

En la ficha, **Recepción** permite guardar la fecha y hora estimadas de entrega en hora argentina y completar el checklist. Después del alta también podés llegar desde **Completar checklist y fotos**. Las fotos se adjuntan por separado y, si falla la carga, podés reintentar con el archivo seleccionado sin perder lo escrito en el checklist. Las órdenes cerradas permiten consultar los datos y las fotos.

**Cancelar orden** pide un motivo y una confirmación. El motivo queda en **Historial** y el tablero refleja el cambio confirmado por la API. En **PDF** y en **Más acciones → Ver y descargar PDF**, Dueño y Recepción pueden abrir, imprimir o descargar los mismos presupuestos y comprobantes de anticipo o cobro vinculados a la orden que están disponibles en sus respectivos módulos. Una liquidación sin cobros todavía no tiene comprobante. Si no hay documentos, se muestra un aviso. El PDF operativo de la OT sigue disponible por API.

| Método y ruta                              | Permiso               | Resultado                                                                            |
| ------------------------------------------ | --------------------- | ------------------------------------------------------------------------------------ |
| `PUT /api/work-orders/:id/reception`       | `workOrders.open`     | 200 con la ficha. Guarda la entrega estimada y el checklist. Solo Dueño y Recepción. |
| `POST /api/work-orders/:id/photos`         | `workOrders.diagnose` | 201 con los datos de la foto. Formulario `multipart/form-data` con el campo `photo`. |
| `GET /api/work-orders/:id/photos/:photoId` | `workOrders.read`     | 200 con el archivo de la foto.                                                       |
| `GET /api/work-orders/:id/pdf`             | `workOrders.read`     | 200 con `application/pdf` (`inline; filename="OT-0001.pdf"`).                        |

**Recepción**. El cuerpo lleva los cuatro campos; `null` deja el dato vacío:

```json
{
  "estimatedDeliveryAt": "2026-12-10T18:00:00-03:00",
  "fuelLevel": "HALF",
  "damages": "Raspón previo en puerta derecha",
  "belongings": "Sin pertenencias declaradas"
}
```

- `fuelLevel` acepta `EMPTY`, `QUARTER`, `HALF`, `THREE_QUARTERS` o `FULL`. En pantalla: Vacío, ¼, ½, ¾ y Lleno.
- `damages` y `belongings` admiten hasta 1000 caracteres.
- `estimatedDeliveryAt` lleva fecha, hora y zona horaria, y no puede ser anterior al ingreso.

**Fotos**:

- Se aceptan JPEG, PNG o WebP de hasta 500 KB por foto y hasta 20 por orden.
- Los errores posibles son:
  - 400 en `fields.photo` si el archivo es inválido;
  - 413 `FILE_TOO_LARGE` si supera el tamaño;
  - 409 `PHOTO_LIMIT_REACHED` si la orden ya tiene 20 fotos;
  - 409 `WORK_ORDER_CLOSED` si la orden está entregada o cancelada;
  - 503 si el almacenamiento no responde.
- Las fotos vinculadas aparecen en la galería con `workOrderId` para quienes pueden consultar la orden. Las cargas fallidas liberan el cupo y quedan programadas para limpieza.
- Para mostrar una foto, pedí su archivo con `GET …/photos/:photoId`, que usa la cookie de sesión.

**Ficha** (`GET /api/work-orders/:id`): suma estos campos:

- `estimatedDeliveryAt`, `fuelLevel`, `damages` y `belongings`;
- `receptionUpdatedAt` y `receptionUpdatedBy`;
- `photos`, una lista de `{ id, contentType, size, createdAt }`, de la más antigua a la más reciente.

**Cancelación**. Usá `POST /api/work-orders/:id/status` con `status: "CANCELLED"`, el motivo y los campos `expectedStatus` y `expectedStatusVersion` de la vista actual.

- Desde TS-38 se puede cancelar desde cualquier estado salvo Entregado y Cancelado.
- Solo pueden cancelar Dueño y Recepción.
- El motivo es obligatorio. Si falta, la respuesta es 400 en `fields.note`.

El motivo, el usuario y la fecha quedan en `GET /api/work-orders/:id/history`.

**PDF**: abrilo en una pestaña o con un enlace `download`; usa la cookie de sesión. No incluye precios ni fotos.

Antes de usar estas rutas, aplicá la migración `202612090001_work_order_reception`.

## API de presupuestos (TS-41)

TS-41 cubre PRE-01 a PRE-04, solo en el backend. Las reglas están en [0005 · Presupuestos: alta, cálculo y PDF comercial](docs/decisiones/0005-presupuestos.md).

Todas las rutas exigen `estimates.manage`, que tienen Dueño y Recepción. El Mecánico recibe 403. Un presupuesto de otro taller responde 404.

| Método y ruta                             | Resultado                                                                         |
| ----------------------------------------- | --------------------------------------------------------------------------------- |
| `POST /api/estimates`                     | 201 con la ficha. Crea un Borrador con número `PRE-0001`, correlativo por taller. |
| `GET /api/estimates`                      | 200 con `{ items, total, page, truncated }`, por última modificación descendente. |
| `GET /api/estimates/:id`                  | 200 con la ficha.                                                                 |
| `PUT /api/estimates/:id`                  | 200 con la ficha. Reemplaza los datos generales y el descuento. Solo Borrador.    |
| `DELETE /api/estimates/:id`               | 204 sin cuerpo. Eliminación lógica de un Borrador (TS-72).                        |
| `POST /api/estimates/:id/items`           | 201 con la ficha recalculada. Solo Borrador.                                      |
| `PUT /api/estimates/:id/items/:itemId`    | 200 con la ficha recalculada. Solo Borrador.                                      |
| `DELETE /api/estimates/:id/items/:itemId` | 200 con la ficha recalculada. Solo Borrador.                                      |
| `POST /api/estimates/:id/send`            | 200 con la ficha. Marca como Enviado y guarda la copia emitida.                   |
| `GET /api/estimates/:id/pdf`              | 200 con `application/pdf` (`inline; filename="presupuesto-PRE-0001.pdf"`).        |

**Alta** (`POST`). Lleva un destinatario: `customerId` de un cliente registrado **o** `contact` para alguien sin ficha, nunca los dos. El vehículo es opcional. Usá `vehicleId` para una ficha registrada. Sin ficha, podés omitir todos los datos o combinar `vehicleBrand`, `vehicleModel`, `vehiclePlate` y `vehicleYear` (entero de 1886 a 9999). Se conserva `vehicleDescription` para presupuestos anteriores. La API normaliza la patente a mayúsculas, sin espacios ni guiones, y admite hasta 20 caracteres alfanuméricos.

```json
{
  "contact": { "name": "Ana Pérez", "phone": "11 5555-0000", "email": null },
  "vehicleBrand": "Fiat",
  "vehicleModel": "Cronos",
  "vehicleYear": 2023,
  "vehiclePlate": "AB123CD",
  "validUntil": "2026-12-24",
  "terms": "Precios finales en ARS.",
  "notes": "Cliente pide turno a la mañana."
}
```

- `validUntil` (`AAAA-MM-DD`) no puede ser anterior a hoy en Argentina. Si se omite, vale hoy más los días de vigencia de la configuración del taller (15 por omisión).
- Si se omite `terms`, se copian las condiciones por defecto de la configuración. `terms` y `notes` admiten hasta 2000 caracteres.

**Edición** (`PUT /:id`). Envía el estado completo del formulario: los campos del alta, con `validUntil` obligatorio, más `discount`. `null` vacía un dato.

```json
{
  "customerId": "…",
  "vehicleId": "…",
  "validUntil": "2026-12-24",
  "terms": "…",
  "notes": null,
  "discount": { "type": "PERCENT", "value": "10" }
}
```

- Hay un único descuento global: `PERCENT` (hasta 100) o `AMOUNT` en pesos (hasta el subtotal). `discount: null` lo quita.
- Si el subtotal baja después, un descuento por importe se limita al subtotal.

**Ítems**. El cuerpo es igual para agregar y modificar:

```json
{
  "type": "PART",
  "description": "Pastillas de freno delanteras",
  "code": "PF-123",
  "quantity": "2",
  "unitPrice": "57500.00"
}
```

- `type` es `PART` (repuesto), `LABOR` (mano de obra) u `OTHER` (concepto libre). No se usa catálogo ni se toca el stock.
- `code` es opcional, de hasta 60 caracteres. `description` admite hasta 500.
- `quantity` es mayor que 0, con hasta 3 decimales. `unitPrice` es mayor o igual que 0, con hasta 2 decimales.
- Los precios son finales, sin desglose de IVA. Hasta 200 líneas por presupuesto.

**Importes**. Todos viajan como **texto decimal** con punto, para no perder centavos: `"190500.00"`. La ficha incluye `subtotal`, `discountAmount` y `total`. Cada ítem trae `amount = quantity × unitPrice`, redondeado a centavos. El porcentaje de descuento se redondea a centavos.

**Ficha**: `id`, `number`, `status` (`DRAFT`, `SENT`, `ACCEPTED` o `REJECTED`), `customer` o `contact`, `vehicle` o los datos libres `vehicleBrand`, `vehicleModel`, `vehiclePlate`, `vehicleYear` y la descripción anterior `vehicleDescription`, `validUntil`, `terms`, `notes`, `discount`, los importes, `items`, `createdBy`, `sentBy`, `sentAt`, `createdAt`, `updatedAt` y `version` (`null` en Borrador, número de la copia vigente una vez enviado).

**Listado**. Filtros en la query:

- `status=DRAFT,SENT,ACCEPTED,REJECTED`;
- `workOrderId`: presupuestos creados desde esa OT o convertidos en ella (TS-42);
- `customerId`;
- `q` busca por número, destinatario, teléfono y vehículo. Acepta patentes con espacios o guiones y nombres con o sin tilde.
- `validity=current` incluye los que vencen hoy o después y `validity=expired` los que vencieron antes de hoy, según la fecha argentina.
- `page` empieza en 1. Si supera la última página, la API devuelve la última disponible. Con cero resultados devuelve la página 1. `total` cuenta todas las coincidencias del taller antes de paginar.
- `limit` entre 1 y 500 (100 por omisión). `truncated: true` indica que hay más resultados.

Cada fila trae `id`, `number`, `status`, `customer`, `contactName`, `vehicle`, `vehicleDescription`, `vehicleBrand`, `vehicleModel`, `vehiclePlate`, `vehicleYear`, `total`, `validUntil`, `createdAt`, `updatedAt` y `sentAt`.

**Eliminación (TS-72).** La API bloquea el borrador en la misma transacción que registra la fecha y el usuario de la baja. Conserva el número, los conceptos y el vínculo con la OT de origen. El borrador eliminado deja de bloquear por sí solo la corrección del cliente y del vehículo de la OT. Se excluye de las búsquedas, del historial de clientes y de las consultas por OT. Las rutas individuales, incluido el PDF, responden 404 después de la baja.

**Envío** (`POST /:id/send`). Congela el contenido del PDF como versión 1. El PDF de un presupuesto emitido usa la última copia congelada. Para cambiar un Enviado, emití una nueva versión con el flujo de TS-43.

**PDF**. Abrilo en una pestaña o con un enlace `download`; usa la cookie de sesión. En Borrador muestra la fecha de generación y en cada versión emitida conserva la fecha de emisión en hora argentina. Incluye el vencimiento, la patente si está disponible y las etiquetas «Teléfono» y «Email» para los datos informados del taller y del destinatario. Descargarlo no cambia el estado.

**Errores**:

- 400 `VALIDATION_ERROR` con `fields`, por ejemplo `customerId`, `vehicleId`, `validUntil`, `discount.value` o `unitPrice`. Si una edición se rechaza, el presupuesto queda como estaba.
- 404 `ESTIMATE_NOT_FOUND`, `ITEM_NOT_FOUND`, `CUSTOMER_NOT_FOUND` o `VEHICLE_NOT_FOUND`, también para fichas de otro taller.
- 409 `ESTIMATE_NOT_EDITABLE` al editar o eliminar un presupuesto que ya salió de Borrador.
- 409 `ESTIMATE_ALREADY_SENT`, `ESTIMATE_EMPTY` (sin ítems) o `ITEM_LIMIT_REACHED`.
- 400 en `validUntil` al enviar un presupuesto vencido: hay que actualizar la vigencia antes.

Antes de usar estas rutas, aplicá la migración `202612100001_estimates`.

### Estados y órdenes de trabajo (TS-42)

TS-42 cubre PRE-06 a PRE-08, solo en el backend. Las reglas están en [0006 · Estados del presupuesto y órdenes de trabajo](docs/decisiones/0006-estados-presupuesto-ot.md). Mismo permiso y mismo aislamiento que el resto de presupuestos.

| Método y ruta                         | Resultado                                                                               |
| ------------------------------------- | --------------------------------------------------------------------------------------- |
| `POST /api/estimates/:id/accept`      | 200 con la ficha en `ACCEPTED`. Cuerpo `{ "version": 1 }`: la copia emitida que aceptó. |
| `POST /api/estimates/:id/reject`      | 200 con la ficha en `REJECTED`. Cuerpo opcional `{ "reason": "…" }`, hasta 500.         |
| `POST /api/estimates/:id/work-order`  | Ficha de la OT: 201 si se creó, 200 si ya existía. Solo para presupuestos aceptados.    |
| `POST /api/estimates/from-work-order` | 201 con un Borrador nuevo, con el cliente y el vehículo de la OT.                       |

**Transiciones**: Borrador → Enviado → Aceptado o Rechazado. Aceptado y Rechazado son finales. Para cambiar precios de un Enviado, emití una nueva versión (TS-43).

- Aceptar exige la versión vigente (`version` de la ficha). Si no coincide: 409 `ESTIMATE_VERSION_MISMATCH`, con la versión vigente en `version`.
- Un presupuesto vencido no se acepta: 409 `ESTIMATE_EXPIRED`. Sí se puede rechazar.
- Una decisión fuera de Enviado responde 409 `INVALID_ESTIMATE_TRANSITION`, con el estado actual en `status`.

**Conversión en OT** (`POST /:id/work-order`). El cuerpo es el mismo del alta de OT (`POST /api/work-orders`): `mileage`, `reportedIssue`, `receivedAt` opcional y el cliente y el vehículo.

```json
{
  "mileage": 54000,
  "reportedIssue": "Pierde agua",
  "customer": { "name": "Pablo Díaz", "phone": "11 5555-0000" },
  "vehicle": { "plate": "AD043EF", "brand": "VW", "model": "Gol" }
}
```

- Si la versión aceptada tiene cliente o vehículo registrados, se usan esos: se pueden omitir, y mandar otros responde 400 en `fields.customerId` o `fields.vehicleId`.
- Si es de un contacto o de un vehículo descripto a mano, hay que elegir uno existente (`customerId`, `vehicleId`) o mandar los datos del nuevo. El formulario precarga el contacto, la marca, el modelo, la patente y el año en campos separados. Las descripciones anteriores se muestran como referencia sin inferir la marca ni el modelo. Si la patente ya tiene ficha, usá **Elegir vehículo existente**.
- La OT no copia ítems ni precios: el consumo real se carga en la OT. Aceptar o convertir no toca stock.
- Un reintento o una solicitud simultánea devuelve la misma OT con 200, aunque el cuerpo sea distinto.
- Errores: 409 `ESTIMATE_NOT_ACCEPTED` y 409 `ESTIMATE_HAS_WORK_ORDER` (el presupuesto se creó desde una OT). Valen también los errores del alta de OT, como 409 `VEHICLE_PLATE_IN_USE`. Si algo falla, no queda OT, cliente, vehículo ni vínculo.

**Presupuesto desde una OT** (`POST /from-work-order`):

```json
{ "workOrderId": "…", "validUntil": "2026-12-24", "terms": "…", "notes": "…" }
```

- Solo `workOrderId` es obligatorio. Sin `notes`, las observaciones toman el diagnóstico de la OT o, si falta, el problema informado (hasta 2000 caracteres).
- La OT tiene que ser del taller (si no, 404 `WORK_ORDER_NOT_FOUND`) y no estar entregada ni cancelada (409 `WORK_ORDER_CLOSED`).
- Al editarlo con `PUT`, el cliente y el vehículo tienen que seguir siendo los de la OT; si no, 400 en `fields.customerId`.
- Se pueden crear varios presupuestos desde la misma OT. Ninguno se convierte en otra OT.

**Ficha del presupuesto**: suma `acceptedVersion`, `acceptedAt`, `acceptedBy`, `rejectedAt`, `rejectedBy`, `rejectionReason`, `convertedAt`, `convertedBy` y dos vínculos `{ id, number, status }` o `null`:

- `sourceWorkOrder`: la OT desde la que se creó;
- `workOrder`: la OT generada al convertirlo.

Las filas del listado suman `sourceWorkOrderId` y `workOrderId`.

**Ficha de la OT** (`GET /api/work-orders/:id`): suma `estimate`, `{ id, number }` del presupuesto que la originó, o `null`. No incluye importes porque el Mecánico también ve la ficha.

Antes de usar estas rutas, aplicá las migraciones `202612100002_estimate_statuses` y `202612100003_estimate_decisions`.

### Versiones y vencimiento (TS-43)

PRE-09 y PRE-10 conservan el contenido comercial de cada emisión bajo el mismo número de presupuesto. Las rutas requieren `estimates.manage` (Dueño y Recepción) y filtran por el taller de la sesión.

| Método y ruta                                  | Resultado                                                                                                                                            |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/estimates/:id/versions`             | 201 con la ficha `SENT` y la nueva versión vigente.                                                                                                  |
| `GET /api/estimates/:id/versions`              | 200 con `{ items, acceptedVersion }`. Cada elemento trae `version`, `issuedAt`, `issuedBy` y `acceptedAt`. El orden es del más nuevo al más antiguo. |
| `GET /api/estimates/:id/versions/:version`     | 200 con `{ content, issuedBy, acceptedAt }`. `content` incluye vigencia, condiciones, ítems e importes de esa emisión.                               |
| `GET /api/estimates/:id/versions/:version/pdf` | 200 con el PDF privado de esa versión, con nombre `presupuesto-PRE-0001-v1.pdf`.                                                                     |

Para emitir una revisión, enviá la misma cabecera completa de `PUT /api/estimates/:id` más `version` (la vigente que se está reemplazando) e `items` (entre 1 y 200 líneas con el mismo formato que el alta de ítems). La API recalcula los importes y emite la copia en una transacción. Un `409 ESTIMATE_VERSION_MISMATCH` indica que hay que volver a cargar la versión vigente. Revisar un presupuesto en otro estado devuelve `409 ESTIMATE_NOT_REVISABLE`.

La revisión se admite en Enviado, incluso si venció. La nueva vigencia debe ser hoy o posterior. La aceptación requiere la última versión emitida y se permite hasta el final de `validUntil` en Argentina. La API registra `acceptedAt` en el momento de la aceptación y devuelve esa fecha al consultar la versión aceptada. La conversión a OT usa las referencias de esa versión.

El PDF A4 sigue el [diseño de presupuesto comercial de Figma](https://www.figma.com/design/WpCWUicur4LkBKyeOs3WQo/SaaS-Taller?node-id=53-179). Muestra el logo del taller o su inicial, las fechas y una tabla con el concepto, su tipo y el importe en ARS. Incluye datos de contacto, condiciones y observaciones cuando están disponibles. El PDF histórico conserva el contenido comercial de la emisión y muestra el logo actual del taller.

Aplicá la migración `202612100004_estimate_revisions` antes de habilitar las revisiones.

### Pantallas de presupuestos (TS-44)

TS-44 incorpora el listado, la ficha y el editor de presupuestos en escritorio y móvil para Dueño y Recepción (PRE-01 a PRE-05). Se accede desde **Presupuestos** en el menú del taller.

- Podés guardar un borrador para un cliente registrado o un contacto sin ficha. En TS-69 podés elegir una ficha de vehículo y consultar sus datos en solo lectura o completar marca, modelo, patente y año manualmente. Al seleccionar un cliente registrado, el desplegable de vehículo ofrece sus vehículos activos. Los cuatro campos son independientes y opcionales. El listado, la ficha, las versiones nuevas y el PDF muestran los datos informados.
- El editor permite agregar, editar y quitar conceptos, y aplicar un descuento global en porcentaje o pesos debajo de los conceptos. El tipo de concepto se elige en un desplegable. **Guardar y agregar otro** permite cargar varios conceptos seguidos y **Guardar concepto** termina la carga. El modal se abre centrado en escritorio y desde abajo en celular, con los botones alineados a la izquierda. El precio unitario muestra el signo $ y separa los miles mientras escribís. Al salir del campo completa los centavos, por ejemplo `$ 290.000,50`. La ficha muestra los importes confirmados por la API. Si falla un guardado, el editor conserva los cambios e identifica qué operaciones ya se completaron para poder reintentar.
- El listado filtra por estado con segmentos (**Todos**, **Borrador**, **Enviados**, **Aceptados** y **Rechazados**) y por vigencia con un desplegable, en móvil y escritorio. Resalta los vencimientos, muestra la cantidad de resultados y permite **Limpiar filtros**. Desde 1360 px se ve como tabla y por debajo como tarjetas, con la patente en el mismo recuadro que Vehículos. Los desplegables de Presupuestos comparten el estilo de Clientes y Órdenes, también en el editor, la paginación y el modal de conceptos.
- En el listado, **Volver al menú** solo aparece en móvil. El botón de regreso conserva la búsqueda y los filtros al volver de la ficha. Desde la edición iniciada en la ficha, versiones, PDF y WhatsApp vuelve a la ficha. Desde un alta vuelve al listado o a la OT de origen. Si hay cambios sin guardar, el editor abre un modal con **Seguir editando** y **Guardar** en la primera fila, y **Descartar cambios** debajo, antes de salir. Al guardar desde el modal continúa a la pantalla elegida si el guardado se completa.
- TS-72 pagina el listado de a 10 presupuestos. En escritorio podés elegir 10, 25 o 50. El pie muestra el rango y el total, con páginas numeradas y botones para avanzar o retroceder. La API busca y filtra sobre todos los presupuestos del taller salvo los eliminados. Cambiar un filtro o el tamaño vuelve a la primera página. La URL conserva la página al volver de consultar o editar. Si eliminás el único borrador de la última página, volvés a la anterior.
- Solo los borradores tienen acciones en el listado. La tabla muestra el lápiz y el cesto al final de la fila. En las tarjetas, el botón de tres puntos abre **Editar presupuesto** y **Eliminar borrador**. Al editar desde el listado, guardar o cancelar devuelve al listado con la búsqueda y los filtros. Para eliminar, confirmá el número y el contacto en el diálogo. Al terminar se muestra un único aviso de éxito. Los enviados mantienen el flujo de nuevas versiones.
- La ficha agrupa la vista previa, la descarga y WhatsApp en **PDF y envío**. Desde 1200 px, el seguimiento, el PDF y el contacto van en una columna a la derecha de la cotización. Por debajo, todo va en una sola columna que empieza por la respuesta del cliente o el seguimiento.
- En móvil, **Ver PDF** muestra el documento real con PDF.js. Podés desplazarte entre páginas, ampliar con dos dedos o con los botones, tocar el porcentaje para ajustar al ancho y abrir el archivo en otra pestaña. Si falla la visualización, siguen disponibles la apertura externa y la descarga. En escritorio se conserva el visor del navegador.
- Desde la ficha o la vista previa, **Compartir por WhatsApp** abre un popup y prepara un mensaje con el nombre del taller, el total y la vigencia. En celular y con dispositivos compatibles, **Compartir PDF y mensaje** abre el menú del sistema para elegir WhatsApp y el contacto. En escritorio, el popup indica que primero hay que descargar el PDF y adjuntarlo manualmente al chat. **Abrir WhatsApp**, disponible en escritorio, abre el chat directo con el texto preparado. La ficha muestra el teléfono del contacto o cliente. En escritorio, el popup lo precarga incluso si requiere correcciones y podés cambiarlo solo para ese envío sin modificar el dato guardado. En celular se elige el contacto desde el menú de compartir. El enlace directo `/presupuestos/:id/whatsapp` abre el popup sobre la ficha.
- La transición a Enviado se registra con **Marcar como enviado**.

### Respuestas y órdenes de trabajo en el frontend (TS-45)

Desde la ficha de un borrador, **Marcar como enviado** pide confirmar la emisión. Desde un Enviado, Dueño y Recepción pueden registrar la aceptación de la versión vigente o el rechazo con un motivo opcional. La ficha se actualiza cuando la API confirma la operación.

- **Convertir en OT** aparece en los presupuestos aceptados que pueden generar una orden. El formulario conserva el cliente y el vehículo registrados y pide los datos de ingreso. La confirmación aparece una sola vez al convertir. Se puede abrir la OT desde el presupuesto convertido y volver a la cotización original desde la orden con el permiso de Presupuestos.
- **Presupuesto desde OT**, en el resumen de una orden abierta, aparece con el permiso de Presupuestos. Abre un popup (`/presupuestos/desde-orden/:id`) que inicia un borrador con el cliente y el vehículo de una orden abierta. La API carga el diagnóstico o el problema informado como observaciones. Una vez guardado, se pueden editar los conceptos o volver a la OT de origen.

### Historial de versiones en el frontend (TS-46)

Dueño y Recepción pueden abrir **Ver versiones** desde la ficha de un presupuesto emitido. El historial identifica la copia vigente y la aceptada. Cada versión se consulta en solo lectura con sus conceptos, importes, condiciones, vigencia original y PDF. La ficha muestra el vencimiento guardado y, cuando corresponde, la fecha de aceptación.

En Borrador, la vigencia se actualiza en el editor. En Enviado, **Emitir nueva versión** parte de la cotización vigente y permite ajustar la fecha de vencimiento y el resto de la cotización. Un Enviado vencido también se puede revisar. Si la API detecta una versión más reciente, el editor conserva lo ingresado e indica volver a la última emisión antes de continuar.

## API de liquidaciones y cobros (TS-47)

Las rutas resuelven el taller desde la sesión. Dueño y Recepción pueden consultar y liquidar con `pricing.manage`, y registrar movimientos con `payments.register`. Mecánico recibe 403. Una orden ajena o inexistente devuelve 404.

- `GET /api/billing` lista las órdenes del taller con total liquidado, cobrado neto, saldo y disponibilidad para registrar un movimiento. Incluye órdenes aptas para anticipos aunque todavía carezcan de cobros. Admite `q` por liquidación, OT, cliente o patente, `method`, `balance` (`pending`, `paid`, `today` o `unsettled`), `sort` (`recent` u `oldest`) y `page`. En TS-71 admite `limit` de 10, 25 o 50 filas (30 si se omite). Devuelve `{ items, hasMore, total, summary }`. El total cuenta coincidencias. Cada fila incluye vehículo (texto completo, nombre y patente en `vehicle`, `vehicleName` y `vehiclePlate`), saldo a favor, estado operativo y disponibilidad para liquidar. La búsqueda también reconoce números de liquidaciones complementarias.
- `GET /api/work-orders/:id/billing` devuelve el resumen de cobros de la orden, incluido el ingreso del vehículo en `contact.receivedAt`.
- `POST /api/work-orders/:id/settlement` genera una liquidación definitiva por orden. El cuerpo contiene `items`, un arreglo con `workOrderItemId` y `unitPrice` por cada ítem activo. La API toma de la orden el tipo, la descripción, el código y la cantidad. Puede generarse desde el ingreso en cualquier estado salvo **Cancelado**. La copia definitiva y el correlativo por taller (`LIQ-0001`) se guardan juntos. Repetir los mismos precios recupera la liquidación. Enviar precios distintos después de emitirla devuelve 409.
- `POST /api/work-orders/:id/settlement/manual` permite liquidar una OT sin ítems activos en cualquier estado salvo **Cancelado**. Recibe `{ "description": "Mano de obra", "total": "15000.00" }`. El concepto es obligatorio (hasta 300 caracteres) y el total debe ser positivo. Se guarda en la liquidación y se muestra en el comprobante sin crear ítems ni modificar stock. El mismo concepto y total recuperan la liquidación existente. Una OT con ítems activos requiere el detalle de precios.
- `POST /api/work-orders/:id/settlement/supplements` emite una complementaria con `description`, `total` (solo el adicional, positivo), `operationId` (UUID para reintentos) y `expectedCount` (cantidad de complementarias ya vistas). Requiere una liquidación original y una OT no cancelada. Un reintento idéntico recupera el resultado. Si otro usuario agregó un cargo primero, se devuelve 409 para revisar el nuevo saldo. Las complementarias comparten la numeración del taller con las liquidaciones originales y conservan fecha, autor y concepto.
- `POST /api/work-orders/:id/payments` recibe `operationId` (UUID), `method` (`CASH` o `TRANSFER`) y `amount` como texto decimal positivo. Antes de liquidar registra un `ADVANCE` por defecto. Si se incluye `settlement` con los ítems o `manualSettlement` con concepto y total, crea la liquidación y el pago en una transacción. La interfaz envía `mode` con `full` para cancelar exactamente el saldo, `partial` para abonar menos del saldo o `advance` para anticipar sin liquidación. Si se omite el modo en una liquidación conjunta se mantiene el comportamiento parcial anterior. Después registra un `PAYMENT` y rechaza importes mayores al saldo. El cliente debe conservar el mismo `operationId` para reintentar una carga. Reutilizarlo con importe o medio distinto devuelve 409. Una orden cancelada conserva sus movimientos registrados.

Los `POST` de liquidación y pago devuelven HTTP 201 y el mismo resumen que el `GET` de la orden. `settlement.total` conserva el importe original, `settlement.supplements` contiene las complementarias y `total` es el acumulado de todos los cargos. También se devuelven `workOrderId`, `currency`, `canSettle`, `canRegisterPayment`, `settlement`, `totalPaid`, `balance`, `credit` y `payments`. Cada movimiento incluye fecha, importe, medio, tipo y autor. Los importes se envían como texto decimal con punto y hasta dos decimales. La respuesta usa dos decimales para dinero. La API redondea cada línea de la liquidación a centavos antes de sumar. Antes de liquidar, `balance` es `null`. Después, los anticipos reducen el saldo y, si superan el total, la diferencia queda en `credit`. El estado operativo de la OT es independiente de los movimientos.

### Liquidación y cobros en la ficha (TS-48)

En la ficha de una orden, Dueño y Recepción pueden abrir **Liquidación y cobros**. Ahí pueden registrar un anticipo, indicar los precios unitarios definitivos de los ítems activos cuando la OT esté habilitada, y registrar cobros parciales mientras quede saldo. La ficha muestra el número y detalle confirmados, el saldo, el historial de cobros y, por separado, el estado operativo. Si falla un guardado, conserva lo ingresado. Un reintento de cobro con el mismo importe y medio reutiliza su identificador de operación mientras se mantiene abierta la ficha.

### Panel de liquidaciones y cobros (TS-71 · EP-06)

Dueño y Recepción acceden desde la barra lateral o desde **Menú** en móvil. El buscador y los filtros de medio y fecha se conservan, junto con la tarjeta elegida, al volver desde la ficha y la OT. El listado muestra 10 órdenes por página y en escritorio se puede elegir 25 o 50. Con 1360 px o más se ve como tabla y con menos ancho, en tarjetas. Los desplegables de Liquidaciones y cobros reutilizan el estilo de Clientes, Órdenes y Presupuestos, incluidos los filtros y la paginación. En móvil los filtros se abren con **Filtros** y los popups suben desde abajo.

**Por cobrar** reúne las órdenes sin liquidar (incluidos los anticipos) y las que tienen saldo pendiente. **Historial** muestra las saldadas, las que tienen crédito y las canceladas con liquidación o movimientos. Si un adicional o una devolución vuelve a generar deuda en una orden no cancelada, reaparece en **Por cobrar**. El estado operativo de la OT se mantiene.

En `GET /api/billing`, el parámetro opcional `tab` admite `active` o `history`. Con pestaña se devuelve también `activeCount`, el número global de órdenes por cobrar. Sin pestaña se consultan ambos grupos.

Los indicadores de `summary` abarcan todo el taller, independientemente de los filtros y la página.

- **Pendiente de cobro** (`pending`) suma los saldos positivos de liquidaciones. Un crédito de otra OT no reduce esa deuda.
- **Cobrado hoy** (`today`) suma anticipos y cobros del día argentino con sus ajustes según la fecha de cada movimiento. Puede ser negativo por devoluciones.
- **Órdenes sin liquidar** (`ready`) cuenta las OT sin liquidación desde el ingreso, salvo las canceladas. Incluye las que recibieron anticipos.
- **Órdenes saldadas** (`paid`) cuenta las OT liquidadas sin deuda, incluidas las que tienen saldo a favor.

El estado operativo y el de cobro se ven por separado. **Nuevo cobro** permite buscar una OT por cobrar por número, cliente o patente desde las dos pestañas. Cada resultado muestra el cliente, el vehículo, el estado de cobro y el saldo o total por definir, y abre el formulario de cobro. En el listado y la búsqueda de Nuevo cobro, la patente se muestra como una chapa argentina. En escritorio, cada fila muestra directamente los iconos de las acciones disponibles. En móvil, cada tarjeta tiene un botón con icono para **Cobrar** o **Ver** y un menú de tres puntos para las demás acciones. Según la orden, se ofrecen: **Ver detalle**, **Agregar liquidación**, **Agregar complementaria** y **Restablecer liquidación y cobros**. **Resumen del cobro** muestra el subtotal, el descuento y el total del trabajo. Los anticipos y pagos previos se descuentan del saldo a cobrar. En **Resumen del cobro** elegí **Cobro total** para ver el importe calculado o **Cobro parcial** para indicar cuánto recibís. En una OT cancelada quedan disponibles la consulta, las devoluciones y las correcciones negativas.

**Cobro parcial** pide el importe y el medio de pago. Si todavía falta liquidar, podés indicar si conocés el total. Si elegís **No**, el pago queda como anticipo y se descuenta al liquidar. Si elegís **Sí**, completá los precios o el concepto y total, revisá el saldo restante y confirmá ambas operaciones juntas.

**Cobro total** descuenta anticipos y pagos netos. Completá los precios definitivos o, si la OT no tiene ítems activos, el concepto y el total del trabajo. Elegí efectivo o transferencia. El botón **Cobrar**, con el importe, guarda la liquidación inicial y el cobro juntos. Si los anticipos ya cubren el trabajo, solo se confirma la liquidación y se muestra cualquier crédito. Para fijar los precios antes de recibir el dinero, usá **Solo liquidar, sin cobrar**.

Antes de registrar un cobro total o parcial, se abre un popup con la orden, el medio de pago y el importe. **Confirmar cobro** registra el movimiento y **Cancelar** vuelve al formulario conservando los datos ingresados.

Al definir el total o agregar una complementaria, **+ Agregar concepto** abre el mismo formulario que Presupuestos. Podés agregar, editar o quitar conceptos antes de confirmar. Sus subtotales se suman a los ítems de la orden y quedan en el comprobante, sin modificar la OT ni descontar stock. En órdenes sin ítems también podés elegir **Ingresar un total sin desglose**.

En **Registrar cobro**, el cliente y el vehículo de la OT aparecen en una tarjeta con el acceso a la orden. El detalle y las acciones de cobro se muestran en dos columnas en pantallas amplias y se apilan en móvil. Las cuatro tarjetas del resumen filtran el listado por saldo y se tocan otra vez para quitar el filtro (`balance` en la URL). **Cobrado hoy** selecciona órdenes con movimientos de cobro o ajuste del día argentino.

Para cobrar trabajos posteriores, elegí **Agregar complementaria** en el menú de la fila o en la ficha. Se abre en un popup. Ingresá el concepto y solo el importe nuevo. Por ejemplo, si ya cobraste $100.000, al confirmar un adicional de $30.000 el total pasa a $130.000 y quedan $30.000 por cobrar. Se aplica automáticamente cualquier crédito previo. Cargar repuestos o servicios en la OT por sí solo no emite cargos. Los adicionales se confirman por separado y no consumen stock.

En una orden sin liquidar, el menú de tres puntos ofrece **Agregar liquidación**. Ingresá el total global antes de anticipos. El campo admite importes en pesos como `$60.000,50`. Se confirma una liquidación definitiva sin registrar dinero ni cambiar los ítems, el stock o el estado operativo. La API recibe únicamente `total` en `POST /api/work-orders/:id/settlement/quick` con permiso `pricing.manage`. La liquidación figura como **Sin desglose** hasta que se confirmen conceptos en un cobro.

En **Registrar cobro** podés cobrar directamente o usar **+ Agregar concepto**. Si agregás conceptos, su suma menos el descuento debe coincidir al centavo con el importe original. Por ejemplo, para una liquidación de $90.000 con $30.000 ya pagados y un adicional de $5.000, detallá $90.000 y cobrá hasta $65.000. Quitar todos los conceptos permite volver a cobrar sin desglose.

`POST /api/work-orders/:id/payments` admite `breakdown` opcional con `concepts` y, si corresponde, `discount`. El desglose queda fijo al confirmar el cobro parcial o total. Aparece en ese comprobante y en los siguientes. Los anteriores conservan el detalle original.

**Tipo de descuento** permite elegir porcentaje o importe fijo al liquidar. Se aplica una vez sobre el subtotal de la liquidación antes de restar anticipos. En una complementaria solo afecta al adicional. La API recibe el importe bruto en `total` para altas manuales y adicionales, y el descuento opcional en `discount` con `type` (`PERCENT` o `AMOUNT`) y `value`. La liquidación guardada y el saldo muestran el neto. En el ingreso manual sin desglose y en las complementarias el neto debe ser positivo.

Usá **Guardar y agregar otro** para cargar varios conceptos de corrido y **Guardar concepto** para terminar. **Cerrar** permite salir del alta sin agregar el concepto actual. En móvil, **Agregar concepto** abre el formulario desde la parte inferior de la pantalla, igual que en Presupuestos. El medio de pago se elige en un desplegable debajo de los conceptos y antes del tipo de descuento, sin una opción preseleccionada. Si salís del formulario de cobro o liquidación con cambios pendientes, se pide confirmar si querés descartarlos. **Ver detalle** abre la ficha con sus movimientos y ajustes. Dentro de cada movimiento, **Comprobante** abre un popup desde donde se ve, descarga y envía el PDF.

#### Restablecer liquidación y cobros

En **Liquidaciones y cobros**, Dueño/Administrador puede restablecer una orden con liquidación o cobros desde el menú de tres puntos o con **Restablecer** en el detalle. El aviso del diálogo explica qué se va a borrar y **Cancelar** permite salir. Al confirmar, se eliminan la liquidación inicial, sus complementarias, los cobros, sus ajustes y los comprobantes asociados. La orden conserva sus datos operativos y el listado vuelve a mostrarla sin liquidación ni cobros. Las órdenes canceladas siguen visibles en **Historial**.

`POST /api/work-orders/:id/billing/reset` requiere `payments.adjust` y recibe `{ "operationId": "<UUID>" }`. Devuelve 204 y registra el borrado en auditoría en la misma transacción. Repetir el mismo identificador para la misma orden evita aplicar otra vez la operación. Los folios emitidos siguen consumidos. Aplicá la migración `202612160008_payment_receipt_counter` con el procedimiento de [migraciones y datos de prueba](#migraciones-y-datos-de-prueba).

#### PDF y envío del comprobante

**Descripción del trabajo finalizado** (en móvil, **Descripción de trabajo realizado**, antes de **Resumen del cobro**) admite hasta 4000 caracteres opcionales al registrar el pago (`workDescription`). Se conserva con ese movimiento y aparece al final del PDF después del checklist, si se incluye. Si se deja en blanco, se omite la sección. Debajo de la descripción, **Incluir el checklist de la orden en el PDF** permite elegir la misma preferencia del comprobante antes de registrar el cobro, cuando la orden tiene controles revisados u observaciones. **Importe final** es el cobrado neto acumulado hasta ese comprobante. **Saldo pendiente** indica cuánto falta pagar o queda por definir si es un anticipo sin liquidación. El importe y medio de cada movimiento se detallan en **Pagos registrados**.

Aplicá `202612160003_payment_receipts` mediante el procedimiento de migraciones. La migración numera los cobros existentes por taller en orden de fecha e identificador. Asocia a cada uno la última versión del control de la OT registrada hasta ese momento. Cada nuevo pago reserva su folio `COB-000001` dentro de la transacción y conserva la referencia a su inspección. Las fichas de cliente, vehículo y taller se consultan al generar el PDF.

Al confirmar un pago se abre el detalle con la confirmación en **Historial de cobros**, el movimiento más reciente primero y el botón **Enviar comprobante**. También podés acceder desde los documentos de la OT. **Incluir el checklist de la orden en el PDF** solo aparece si hay resultados u observaciones. Arranca activado y respeta la selección guardada en este navegador por usuario y taller. Cada control se muestra en un cuadro con su resultado y observaciones bajo **Evaluación técnica**, entre el motivo de ingreso y el detalle de la reparación. En móvil, **Ver** abre el visor de Presupuestos con zoom y ajuste al ancho, también desde el envío del comprobante. El parámetro `?checklist=true` del comprobante incluye el control histórico sin editar la orden.

El popup **Comprobante de cobro** prepara un mensaje con el vehículo, la fecha de ingreso al taller, el importe original y el saldo actual cuando se conoce. En móvil, **Compartir PDF** abre el selector del sistema con el archivo y el mensaje preparados para elegir WhatsApp y el destinatario. Si el dispositivo no admite compartir archivos, podés descargar el PDF y enviarlo manualmente. En escritorio, el popup informa que primero hay que descargar el PDF y adjuntarlo manualmente al chat. Podés revisar el mensaje y cambiar el teléfono solo para ese envío antes de elegir **Abrir WhatsApp**. El comprobante interno refleja los movimientos hasta el pago seleccionado.

### Comprobantes, devoluciones y correcciones (TS-49)

- `GET /api/work-orders/:id/payments/:paymentId/receipt` devuelve un PDF privado que identifica la OT y el cobro, con fecha y hora argentina, importe original y medio de pago. Dueño/Administrador y Recepción pueden consultarlo. El PDF sigue reflejando el cobro original después de cualquier ajuste. Tiene la leyenda **Sin validez fiscal**.
- `POST /api/work-orders/:id/payments/:paymentId/adjustments` requiere el permiso `payments.adjust` de Dueño/Administrador. El cuerpo lleva `operationId` (UUID), `type` (`REFUND` o `CORRECTION`), `amount` (texto decimal con hasta dos decimales) y `reason` (1 a 500 caracteres sin contar espacios al inicio y al final). En una devolución se envía un importe positivo. En una corrección positiva se suma ese importe al cobro y en una negativa se resta. Los ajustes registran el movimiento dentro del taller.
- La API responde 403 si falta el permiso y 404 si el cobro no pertenece a la OT y al taller de la sesión. Devuelve 409 si el ajuste dejaría el neto del cobro por debajo de cero, si un aumento superaría el saldo de la OT o el máximo de anticipos, o si se reutiliza el identificador de operación con otros datos. En órdenes canceladas se permiten devoluciones y correcciones negativas. Reintentar con los mismos datos reutiliza el movimiento.
- El `POST` responde 201 con el resumen de cobros. `payments[].amount` conserva el importe original y `payments[].netAmount` incluye sus ajustes. `adjustments` lista cada movimiento con su cobro de origen, tipo, importe con signo, motivo, fecha y autor. Los ajustes se reflejan en `totalPaid`, `balance` y `credit`. El alta, el efecto sobre el saldo y el registro de auditoría comparten una transacción.

Aplicá la migración `202612100007_payment_adjustments` con el procedimiento de [migraciones y datos de prueba](#migraciones-y-datos-de-prueba). Los historiales existentes se conservan y la auditoría de cobros empieza con los nuevos registros y ajustes.

### Comprobantes y ajustes en la ficha (TS-50)

En **Órdenes de trabajo**, abrí una orden y entrá a **Liquidación y cobros**. Desde el historial, Dueño/Administrador y Recepción pueden abrir o descargar el comprobante de cada cobro. Dueño/Administrador también puede registrar devoluciones y correcciones según el importe neto disponible y el saldo de la orden. La ficha muestra el cobro original, el importe y el motivo antes de confirmar. Si el servidor rechaza el ajuste, se puede editar o reintentar con los datos cargados. El historial muestra cada ajuste debajo de su cobro y el saldo se actualiza con la respuesta de la API.

El comprobante usa el modelo A4 de la sección **Documentos PDF** de Figma. Incluye el folio, los datos registrados de la OT, el detalle definitivo cuando el cobro corresponde a una liquidación, los pagos registrados hasta ese cobro y su resumen en ARS. Cada pago conserva el número de complementarias vigentes al registrarlo, para que su comprobante excluya los cargos posteriores. Los anticipos muestran el importe recibido y la liquidación pendiente. Desde TS-57, el encabezado usa el logo y los datos comerciales de [Configuración del taller](#configuración-del-taller), y el texto para documentos aparece al final.

## API de productos y stock bajo (TS-51)

| Método y ruta                           | Operación                                                                                                                                                                                           |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/products`                    | Da de alta un producto y devuelve la ficha con HTTP 201.                                                                                                                                            |
| `GET /api/products?q=texto`             | Devuelve una lista ordenada por nombre y código. Con `q`, busca coincidencias parciales por código, nombre, categoría, marca o proveedor sin distinguir mayúsculas (marca y proveedor desde TS-76). |
| `GET /api/products/:id`                 | Devuelve la ficha. Un producto inexistente o de otro taller devuelve HTTP 404.                                                                                                                      |
| `PUT /api/products/:id`                 | Guarda los datos de catálogo, costo, precio y mínimo, y devuelve la ficha actualizada.                                                                                                              |
| `GET /api/products/low-stock?q=texto`   | Devuelve la lista filtrada por `currentStock <= minimumStock`. La búsqueda por texto es opcional.                                                                                                   |
| `PATCH /api/products/:id/minimum-stock` | Actualiza el mínimo con `{ "minimumStock": "2.500" }` y devuelve la ficha.                                                                                                                          |

El alta y la edición requieren `code` (código o SKU), `name`, `cost`, `salePrice` y `minimumStock`. `description`, `category`, `brand`, `location` y `supplier` son textos opcionales. En la edición, un campo opcional vacío se guarda como `null`. El código se guarda en mayúsculas, sin espacios en los extremos. Un duplicado dentro del taller devuelve HTTP 409. Cada taller puede usar su propio código.

Los importes y cantidades se envían como texto decimal no negativo, con punto decimal. `cost` y `salePrice` admiten hasta dos decimales, y `minimumStock` hasta tres. La API devuelve importes como texto con dos decimales y cantidades como texto decimal. `currentStock` empieza en cero y se actualiza con los movimientos de stock. La consulta compara ambos valores en PostgreSQL en cada solicitud, e incluye el caso en que la existencia y el mínimo son cero.

Dueño/Administrador y Recepción pueden dar de alta, editar, consultar precios y cambiar el mínimo. Mecánico puede consultar el catálogo y el stock bajo. Sus respuestas omiten `cost` y `salePrice`. Todas las operaciones toman el taller de la sesión autenticada. La auditoría de precios se guarda en la misma transacción que el alta o la edición.

Aplicá la migración `202612110001_products` con el procedimiento de [migraciones y datos de prueba](#migraciones-y-datos-de-prueba) antes de usar el catálogo.

### Catálogo de productos en el frontend (TS-52)

Abrí **Productos y stock** desde la barra lateral en escritorio o desde **Menú** en móvil. El catálogo busca por código, nombre o categoría. **Stock bajo** consulta las existencias iguales o inferiores al mínimo del producto. La ficha muestra ambos valores. Dueño y Recepción pueden abrir **Cargar productos** desde el listado, para sumar stock o crear productos, y **Editar producto** desde la ficha, en un modal. Si falla el guardado, el formulario conserva los valores para corregirlos o reintentar.

## API de movimientos de stock (TS-53)

| Método y ruta                                     | Permiso                       | Cuerpo y resultado                                                                                                                            |
| ------------------------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/products/:productId/stock-entries`     | Dueño y Recepción             | `operationId`, `quantity` positiva y `reason` opcional.                                                                                       |
| `POST /api/products/:productId/stock-adjustments` | Dueño                         | `operationId`, `quantity` con signo y distinta de cero, y `reason` obligatorio.                                                               |
| `GET /api/products/:productId/movements`          | Dueño y Recepción             | Devuelve `{ items, nextCursor }` en orden descendente de fecha. Admite `limit` de 1 a 100 (50 por defecto) y `before` con el cursor anterior. |
| `POST /api/work-orders/:id/items`                 | Roles que pueden operar la OT | Para consumir stock, enviá `operationId`, `type: "PART"`, `productId` y `quantity` positiva. Devuelve la línea de OT.                         |
| `POST /api/work-orders/:id/items/:itemId/returns` | Roles que pueden operar la OT | `operationId`, `quantity` positiva y `reason` opcional. Devuelve el movimiento vinculado al consumo original.                                 |

Las altas devuelven HTTP 201. Un reintento con el mismo `operationId` y los mismos datos devuelve HTTP 200 con el registro existente. Reutilizar el ID con otros datos devuelve HTTP 409 `OPERATION_ID_REUSED`. Usá UUID por operación y texto decimal de hasta tres decimales para cantidades de entradas, ajustes y devoluciones.

Cada movimiento trae `id`, `productId`, `operationId`, `type` (`ENTRY`, `CONSUMPTION`, `ADJUSTMENT` o `RETURN`), `quantity` con signo, `balanceAfter`, `createdAt`, `user { id, name }`, `reason` y, cuando corresponden, `workOrder { id, number }`, `workOrderItemId` y `originalMovementId`.

Un descuento que dejaría stock negativo devuelve HTTP 409 `INSUFFICIENT_STOCK`. Dueño puede autorizarlo enviando `negativeStockReason` al consumir o ajustar. El historial registra el motivo, el usuario y `negativeOverride: true` cuando se usó la excepción.

Anular una línea y devolver stock son operaciones independientes. La devolución se puede registrar explícitamente para una línea activa o anulada, incluso después de cerrar la OT, con el alcance normal del rol sobre esa orden. Afecta el stock y agrega un movimiento compensatorio. Si la suma devuelta superaría la cantidad consumida, la API devuelve HTTP 409 `RETURN_EXCEEDS_CONSUMPTION`. Los repuestos libres mantienen su flujo de carga en la OT y la devolución requiere un consumo de catálogo.

Aplicá la migración `202612110002_stock_movements` con el procedimiento de [migraciones y datos de prueba](#migraciones-y-datos-de-prueba).

### Movimientos de stock en el frontend (TS-54)

En la ficha del producto, Dueño y Recepción pueden registrar entradas y consultar el historial. Dueño puede ajustar el saldo con una cantidad positiva o negativa y un motivo. Después de guardar, la ficha muestra la existencia confirmada por la API. El historial incluye fecha, usuario, tipo, cantidad y, cuando corresponden, la OT, el motivo y la autorización de stock negativo.

En **Repuestos y servicios** de una OT, elegí **Repuesto** y **Catálogo** para buscar por código, nombre o categoría y cargar la cantidad utilizada. Si el saldo es insuficiente, podés corregir la cantidad con el mismo repuesto seleccionado. El reintento de un consumo con los mismos datos conserva el identificador de la operación.

Para reponer unidades, elegí **Registrar devolución** en la línea de catálogo. El formulario muestra la cantidad original y la pendiente de devolución. La confirmación muestra lo repuesto y la existencia resultante. La devolución está disponible para quienes pueden operar la OT, también para consumos de líneas anuladas o de órdenes cerradas.

## API de compras recibidas (TS-76)

Una compra es un ingreso de productos que ya llegaron al taller, con o sin factura. Se guarda como borrador, se revisa y recién suma stock al confirmarla. Se carga a mano o con la foto de la factura, que completa ese mismo borrador para revisar. No contempla pedidos a proveedores ni gastos.

| Método y ruta                     | Permiso           | Cuerpo y resultado                                                                                          |
| --------------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------- |
| `POST /api/purchases`             | Dueño y Recepción | Crea el borrador con cabecera y `lines` (hasta 100).                                                        |
| `GET /api/purchases`              | Dueño y Recepción | `{ items, nextCursor }`, con `productNames`, `productCount` y `units`. Admite `status`, `limit` y `before`. |
| `GET /api/purchases/suppliers`    | Dueño y Recepción | Hasta 20 proveedores. Admite `q` por nombre o CUIT.                                                         |
| `GET /api/purchases/:id`          | Dueño y Recepción | Detalle con `totals` y, en borradores, una `suggestion` por renglón pendiente.                              |
| `PUT /api/purchases/:id`          | Dueño y Recepción | Reemplaza el borrador completo. Requiere `version`.                                                         |
| `DELETE /api/purchases/:id`       | Dueño y Recepción | Borra un borrador. Devuelve HTTP 204.                                                                       |
| `POST /api/purchases/:id/confirm` | Dueño y Recepción | `version` y `acceptDifference` opcional. Crea productos, suma stock y actualiza costos en una transacción.  |
| `POST /api/purchases/:id/void`    | Dueño             | `reason` y `negativeStockReason` opcional. Descuenta lo recibido con movimientos compensatorios.            |

- **Cabecera.** `documentType` es `INVOICE_A`, `INVOICE_B`, `INVOICE_C`, `INVOICE_M`, `DELIVERY_NOTE` u `OTHER`. `supplierName`, `supplierTaxId`, `documentNumber`, `issuedOn` (`AAAA-MM-DD`), `net`, `vat`, `perceptions` y `total`. Todos son opcionales: `documentType: null` es un ingreso sin factura. Un número exige tipo y proveedor.
- **Renglones.** `description`, `quantity`, `unitCost` (hasta 4 decimales, o `null` para conservar el último costo del producto), `resolution` y, opcionales, `code`, `discountPercent` y `unitsPerPackage`. Con 2 cajas de 12, `quantity` es 2 y `unitsPerPackage` es 12: suma 24 unidades y divide el costo.
- **Destino.** `PENDING` falta revisar e impide confirmar; `EXISTING` usa `productId`; `NEW` crea el producto con `newProduct`, exige costo y admite `quantity` 0 para dejarlo en el catálogo sin stock; `IGNORED` no toca el stock, por ejemplo un flete.
- **Proveedores.** Se crean al confirmar. Se reconocen por CUIT y, si no hay coincidencia, por nombre. También se guarda qué producto corresponde a cada código del proveedor, para sugerirlo la próxima vez.
- **Costos.** Se guarda el precio del renglón con su descuento: sin IVA en facturas A y M, y con IVA en el resto. `updateCosts: false` conserva el costo de los productos existentes. El precio de venta de los existentes no cambia. Los cambios quedan en la auditoría de precios.
- **Importes.** Si los renglones difieren en más de $1 de lo impreso, confirmar devuelve `PURCHASE_TOTALS_MISMATCH` hasta enviar `acceptDifference: true`. Si falta algún costo, no compara.
- **Repetidos.** El mismo proveedor, tipo y número devuelve `PURCHASE_DUPLICATED` con `purchaseId`. Sin número no se puede detectar, y cargar un remito y después su factura suma dos veces. Anular la compra libera el número.
- **Reintentos.** Confirmar o anular otra vez devuelve la misma compra sin repetir movimientos. Una `version` vieja devuelve `PURCHASE_CHANGED`.
- **Anulación.** Si parte de la mercadería ya se usó, devuelve `INSUFFICIENT_STOCK`; Dueño puede autorizar el saldo negativo. No restaura los costos anteriores ni borra los productos creados.

Los movimientos de stock de una compra incluyen `purchase { id, supplierName, documentNumber }`.

### Lectura con foto

La API lee la foto con Cloudflare Workers AI y crea un borrador. Nunca suma stock sola: siempre lo confirma una persona. Todas las rutas requieren el permiso de Dueño y Recepción.

| Método y ruta                            | Resultado                                                                                       |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `POST /api/purchases/readings`           | Recibe `photo` (`multipart/form-data`, hasta 2,9 MB). Devuelve HTTP 202 y lee en segundo plano. |
| `GET /api/purchases/readings`            | Lecturas en curso y fallidas de las últimas 24 horas.                                           |
| `GET /api/purchases/readings/:id`        | `{ id, status, failure, purchaseId, createdAt }`. En `READY`, `purchaseId` es el borrador.      |
| `GET /api/purchases/readings/:id/photo`  | La foto, privada del taller.                                                                    |
| `POST /api/purchases/readings/:id/retry` | Vuelve a leer la misma foto. Devuelve HTTP 202.                                                 |
| `DELETE /api/purchases/readings/:id`     | Descarta la lectura y borra la foto. Devuelve HTTP 204.                                         |

- **Configuración.** `CLOUDFLARE_AI_TOKEN` y `CLOUDFLARE_ACCOUNT_ID` (o `R2_ACCOUNT_ID`, si es la misma cuenta), más las cuatro variables del bucket privado de [fotos de vehículos](#fotos-de-vehículos-ts-32), que también guarda las facturas. Sin ellas la lectura devuelve `READING_UNAVAILABLE` y la carga a mano sigue funcionando.
- **Límites.** 10 lecturas por taller por día (`READING_LIMIT`) y 9.000 neurons diarios entre todos los talleres, debajo de los 10.000 gratuitos de Cloudflare. Los dos se renuevan a las 00:00 UTC (21:00 en Argentina). El tope cuenta solo lo que gasta esta base: otro entorno o la prueba comparativa con la misma cuenta suman aparte.
- **Datos.** La foto se envía a Cloudflare para leerla. La API la guarda sin metadatos en el bucket privado de R2, bajo `workshops/<taller>/purchases/`, y en PostgreSQL deja solo la clave. La foto vence 30 días después de la carga original, aunque falle la lectura o se reintente. Cada hora la API elimina las fotos vencidas de R2 y limpia sus referencias. Al descartar la lectura o borrar el borrador, la foto vence de inmediato. La migración `202612280001_purchase_photo_retention` recalcula los vencimientos de las fotos existentes.
- **Fallas.** `UNREADABLE` (no se entiende), `CREDIT_NOTE` (es una nota de crédito) y `UNAVAILABLE` (el servicio no respondió). Una lectura de más de 4 minutos se da por fallida.
- **Foto repetida.** La misma foto no se lee otra vez mientras su carga exista y no esté anulada: devuelve HTTP 409 `PHOTO_REPEATED` con `readingId` y `purchaseId`, sin gastar cupo. Reconoce el mismo archivo; otra toma del mismo papel cuenta como una foto distinta.
- **Puntos de miles.** Si la lectura devuelve un importe como `400.000`, se toma como cuatrocientos mil. En las cantidades el punto sigue siendo decimal.
- **Renglones que no suman.** El flete, el envío, la mano de obra y la colocación quedan como `IGNORED`. «No aplica», «S/C» y similares no se toman como código.
- **Revisión.** Los renglones conservan `printedSubtotal` para detectar importes que no cierran. El detalle incluye `reading { id, hasPhoto }` y `duplicateOf` si la factura ya se cargó.

### Pantallas

- **Cargar productos** (`/productos/cargar`): reemplaza al alta suelta de productos. Se busca lo que entró o se crea ahí mismo, y se anota la cantidad; el costo es opcional. La factura es un dato aparte y también opcional. «Seguir después» guarda el borrador sin tocar el stock. `/productos/nuevo` redirige acá.
- **Con foto de la factura** (`/productos/cargar/foto/:id`): el botón **Cargar productos** pregunta si se carga a mano o con foto (JPG, PNG, WebP o PDF). El navegador achica la imagen antes de subirla; de un PDF se lee solo la primera página. Se puede seguir trabajando mientras lee.
- **Revisar productos**: lo leído se vincula con el stock, sugiere el producto por código o nombre y pregunta de a una cosa por renglón. No sugiere productos con otra medida, otro lado u otro vehículo. **Confirmar los que coinciden** acepta juntos solo los que no dejan dudas y **Recargo sobre el costo** pone precio a todos los nuevos, en pesos enteros, sin pisar los escritos a mano. Pregunta si el precio de venta es el subtotal del renglón o no deja ganancia, y avisa si un producto del stock queda con un costo mayor que su precio o si varios renglones van al mismo. No deja cargar hasta resolver todo.
- **Ingresos** (`/productos/ingresos`): listado con filtros `estado=revisar|cargados|anulados`, rango y total de ingresos filtrados. Muestra 10 por página y en escritorio permite elegir 25 o 50. El Dueño puede anular con motivo desde el listado o desde la ficha, que muestra lo que entró.
- **Importes y cantidades**: mientras se escribe se agregan los puntos de miles (`6000,5` queda `6.000,50`). El punto del teclado vale como coma.
- **Productos y stock**: avisa si hay cargas sin confirmar.

Aplicá las migraciones `202612230001_purchases`, `202612230002_purchase_optional_document`, `202612230003_purchase_readings` y `202612230004_purchase_photo_hash` con el procedimiento de [migraciones y datos de prueba](#migraciones-y-datos-de-prueba).

### Rediseño de Productos y stock (TS-76)

TS-76 lleva el catálogo, la ficha y el repuesto desde la OT al estilo «Tu taller, a fondo» de la propuesta de rediseño. Esta etapa es solo visual y usa la API existente con dos datos de lectura nuevos. La importación de catálogo, la lectura de facturas con foto, la lectura del QR de ARCA y los códigos por proveedor quedan fuera de esta entrega.

- **Catálogo** (`/productos`): muestra los indicadores Productos, Bajo mínimo, Sin stock y Valor del stock. El valor sale de la existencia positiva por el último costo y se ve solo con permiso de precios. Tiene filtros rápidos Todos, Bajo mínimo, Sin stock y las categorías más usadas. La búsqueda incluye código, nombre, categoría, marca y proveedor, sin distinguir tildes. La tabla suma proveedor habitual, mínimo, último costo y uso en 30 días. En móvil se muestran tarjetas con el estado. El catálogo se pide una vez y se filtra en el navegador. El paginador muestra el rango y el total filtrado, con 10 productos por página y opciones de 25 o 50 en escritorio. La URL conserva `q`, `stock=bajo|sin`, `categoria`, `page` y `size`.
- **Estados**: **Sin stock** cuando la existencia es cero o negativa, **Bajo mínimo** cuando es igual o menor que el mínimo y **Disponible** en el resto de los casos.
- **Ficha** (`/productos/:id`): muestra los indicadores de stock disponible, mínimo (con «Comprá al menos N» cuando falta), último costo con el proveedor habitual y precio de venta con el recargo sobre el costo. Los movimientos se listan en una tabla con cantidad con signo, saldo, origen (OT o motivo) y usuario. **Usado en órdenes** muestra las OT donde se consumió el producto.
- **Repuesto desde la OT**: el selector del catálogo muestra el código, la marca, la cantidad disponible y el estado de cada producto. La cantidad tiene botones para sumar o restar una unidad. Antes de guardar se informa cuánto queda en stock o cuánto falta. Si falta, el Dueño puede **Autorizar consumo sin stock** con un motivo. Los demás roles ven cómo resolverlo y la API conserva el control. «¿No está en el catálogo?» pasa a carga libre. Cada línea indica si es del catálogo (y cuánto descontó) o si quedó fuera de catálogo sin mover stock.

| Método y ruta                       | Permiso          | Resultado                                                                                                                                                                                    |
| ----------------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/products` (campo nuevo)   | `inventory.read` | Cada producto suma `usage30Days: { quantity, workOrders }`: el consumo neto de devoluciones en los últimos 30 días y la cantidad de OT con consumo. Sin ese permiso, el campo no se incluye. |
| `GET /api/products/:id/work-orders` | `inventory.read` | `{ items, truncated }` con hasta 20 OT, de la más reciente a la más antigua: `id`, `number`, `status`, `vehicle { plate, brand, model, year }`, `quantity` neta y `lastUsedAt`.              |

Un producto de otro taller o inexistente devuelve 404, y Mecánico recibe 403. Las consultas no requieren migraciones.

## API del dashboard (TS-55)

EP-08, DASH-01 a DASH-06. Las consultas son de solo lectura y usan el taller de la sesión. Sin sesión devuelven 401 y con un rol sin permiso, 403.

| Método y ruta                           | Permiso             | Resultado                                                                                                                   |
| --------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/dashboard/indicators`         | `workOrders.read`   | `{ vehiclesInWorkshop, workOrdersByStatus }`, con un `{ status, count }` por estado de OT.                                  |
| `GET /api/dashboard/pending-deliveries` | `workOrders.manage` | `{ items }` con las OT listas para entregar, de la finalización más antigua a la más reciente.                              |
| `GET /api/dashboard/pending-balances`   | `pricing.manage`    | `{ items, hasMore, total, summary }`, como en `GET /api/billing?balance=pending`. Acepta `page` (1 a 10000, por defecto 1). |
| `GET /api/dashboard/pending-estimates`  | `estimates.manage`  | `{ items }` con presupuestos enviados sin respuesta, del envío más antiguo al más reciente.                                 |
| `GET /api/dashboard/low-stock`          | `products.read`     | `{ items }` con `id`, `code`, `name`, `currentStock` y `minimumStock`, ordenados por nombre y código.                       |

- **Indicadores.** `workOrdersByStatus` omite las etapas que el taller quitó en Configuración → Órdenes; esas etapas no pueden tener OT (TS-74). Cuentan una sola vez cada vehículo con alguna OT visible en `RECEIVED`, `IN_DIAGNOSIS`, `AWAITING_APPROVAL`, `IN_REPAIR`, `IN_TESTING` o `READY_FOR_DELIVERY`. El agrupamiento cuenta cada OT visible en su estado actual, incluidas las entregadas y canceladas. Mecánico ve sus OT asignadas y las que están sin asignar. Los estados sin OT devuelven `count: 0`.
- **Entregas.** Solo se listan OT en `READY_FOR_DELIVERY`. Cada fila trae `id`, `number`, `status`, `finishedAt`, `estimatedDeliveryAt` y `vehicle { id, plate, brand, model }`.
- **Cobros.** Se incluyen liquidaciones con saldo positivo después de anticipos, pagos y ajustes. Cada fila conserva los campos y los importes decimales de Liquidaciones y cobros.
- **Presupuestos.** Se incluye el estado `SENT`, también cuando pasó la fecha de vigencia. Cada fila trae `id`, `number`, `status`, `sentAt`, `validUntil` como `AAAA-MM-DD`, `customer { id, name }`, `contactName`, `vehicle { id, plate, brand, model }` y `vehicleDescription`. Cliente, contacto y vehículo pueden venir como `null` según el presupuesto.
- **Stock mínimo.** Se incluyen productos con `currentStock <= minimumStock`, con cantidades como texto decimal.

Las consultas de pendientes y alertas devuelven `items: []` cuando no hay coincidencias.

### Indicadores y prioridades en Inicio

Inicio muestra las tarjetas y las listas según los permisos de la sesión. **Para atender hoy** reúne en una lista, ordenada por hora, los turnos del día de Agenda (sin los cancelados), las OT listas para entregar y los presupuestos sin respuesta que vencen hoy. Las entregas con la fecha estimada vencida aparecen primero como **Entrega atrasada**, y lo que no tiene hora va al final. Cada fila abre el turno, la OT o el presupuesto. Los turnos requieren `appointments.manage`; si falla una de las consultas, **Reintentar** repite solo esa (TS-74). Recepción puede abrir una cotización desde **Presupuestos sin respuesta**. La tarjeta **Saldo pendiente** muestra en ARS el total que calcula la API (`summary.pending`) sobre todas las liquidaciones con saldo, con una sola consulta. **Saldos pendientes en ARS** lista la primera página: cinco filas con el vehículo, **Ver N más** para el resto y la nota «Se muestran X de N» cuando hay más saldos que los cargados (TS-74). En **Alertas de stock mínimo**, cada fila indica la existencia y el mínimo y abre la ficha del producto.

Las consultas cargan por separado. Si falla una, su sección ofrece **Reintentar** y las demás siguen disponibles. Móvil usa dos columnas para las seis tarjetas y una columna para las listas. En escritorio, las listas se leen como tabla con separadores, **Órdenes por estado** muestra cada estado con su cantidad en tarjetas compactas y, desde 1200 px, las secciones se ordenan en dos columnas con **Para atender hoy** a todo el ancho.

## Historial, búsqueda y auditoría (TS-59 y TS-60)

EP-10, HIS-01 a HIS-05. Las reglas están en [0007 · Historial, búsqueda y auditoría](docs/decisiones/0007-historial-busqueda-auditoria.md).

**En la aplicación.** La ficha del cliente muestra sus OT y presupuestos con número, estado y enlace a cada ficha. La ficha del vehículo lista sus reparaciones con el número, el estado, la fecha, el kilometraje y el cliente registrado en cada ingreso, y cada número abre la OT. El historial de la OT muestra la transición, la fecha y el autor de cada cambio. La búsqueda de Inicio, o **Buscar** en el menú móvil, abre **Buscar en el taller** (`/buscar?q=…`). Cada resultado indica si es un vehículo, una OT o un cliente y abre su ficha. En **Órdenes**, los filtros **Ingreso desde**, **Ingreso hasta** y **Mecánico** se combinan con el de estado, y **Quitar filtros** vuelve a la vista completa. El filtro de mecánico aparece para quienes pueden asignar mecánicos.

| Método y ruta           | Permiso           | Resultado                                                                                                      |
| ----------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------- |
| `GET /api/search?q=...` | `workOrders.read` | 200 con `{ query, vehicles, customers, workOrders }`. Cada grupo es `{ items, truncated }`, con hasta 8 ítems. |
| `GET /api/audit-events` | `audit.read`      | 200 con `{ items, nextCursor }`, del evento más reciente al más antiguo. Solo Dueño/Administrador.             |

- **Historial del cliente.** `GET /api/customers/:id/history` devuelve en `workOrders` las OT donde el cliente figuraba como titular al ingreso, incluso si después vendió el vehículo: `{ id, number, status, date, vehicle }`, con `date` en la fecha de ingreso y `vehicle { brand, model, plate }`. El Mecánico ve solo sus OT y las que no tienen mecánico. `estimates` lista los presupuestos dirigidos a la ficha: `{ id, number, status, date, amount, vehicle, title? }`, con `amount` como texto decimal; `vehicle` es `null` y `title` trae la descripción libre cuando el presupuesto no tiene un vehículo registrado. Solo Dueño/Administrador y Recepción (`estimates.manage`) los consultan; para el Mecánico la categoría es `restricted`.
- **Búsqueda.** `q` requiere entre 2 y 160 caracteres, salvo un correlativo de OT de un dígito (`7`). Los vehículos coinciden por patente o VIN, como en `GET /api/vehicles`, y además por marca y modelo (cada palabra en alguno de los dos: `toyota hilux`). Los clientes usan la búsqueda de `GET /api/customers`, que desde TS-59 no distingue tildes ni mayúsculas en el nombre (`sofia` encuentra «Sofía»), y devuelven el resumen. Las OT coinciden por número visible (`OT-0042`), correlativo (`42`) o prefijo y correlativo (`OT-42`), y también aparecen las OT de los clientes y vehículos encontrados. Devuelven `id`, `number`, `status`, `receivedAt`, `vehicle { id, plate, brand, model }` y `customer { id, name, phone }`. El Mecánico solo encuentra sus OT y las que no tienen mecánico.
- **Auditoría.** `limit` va de 1 a 100 (50 por defecto). `before` recibe el `nextCursor` de la página anterior. También se puede filtrar por `entityType` (`payment` o `product`) y `entityId`. Cada evento trae `id`, `action`, `entityType`, `entityId`, `reference`, `changes` (`{ campo: { from, to } }`), `details`, `createdAt` y `user { id, name }`.
- TS-49 registra altas, devoluciones y correcciones de cobros con `AuditService.record(tx, access, evento)`. TS-51 registra el costo y el precio de venta iniciales con el mismo servicio. Si una escritura falla, toda la operación se revierte. La tabla `evento_auditoria` solo admite altas.

Aplicá la migración `202612100005_audit_events` con el procedimiento de [migraciones y datos de prueba](#migraciones-y-datos-de-prueba) antes de usar la auditoría.

## CI y pull requests en GitHub

El workflow [CI](.github/workflows/ci.yml) instala dependencias con el lockfile y ejecuta `pnpm lint`, `pnpm format:check`, la validación de Prisma, la compilación y las pruebas de ambas aplicaciones. Corre en PRs y pushes a `develop` y `main` y por ejecución manual. Usa las versiones de Node y pnpm del entorno local. Las pruebas contra PostgreSQL real se ejecutan por separado con `pnpm --filter backend test:data`.

La protección de `main` se administra con las reglas de GitHub. El job `Quality` reúne todos los controles del workflow.

## Caída y recuperación

Con el entorno levantado:

```sh
docker compose stop postgres
curl -i http://localhost:5173/api/health
```

Esperar HTTP 503 y el JSON de indisponibilidad. Recargar **/estado**: debe mostrar «Servicio no disponible» y el JSON. Luego:

```sh
docker compose start postgres
docker compose ps
curl -i http://localhost:5173/api/health
```

Cuando PostgreSQL esté saludable, esperar HTTP 200 y recargar para ver «Conexión correcta». No reconstruir ni reiniciar la API. También se puede comprobar API caída con `docker compose stop api`, recargar y verificar que sale de carga; restaurar con `docker compose start api`.

La API espera el healthcheck inicial de PostgreSQL para el arranque conjunto. Su conexión Prisma es perezosa: el proceso puede arrancar sin una base accesible y los pedidos posteriores vuelven a intentar la conexión.

## Persistencia real en un entorno descartable

Usar **otro clon/directorio**, con su propio `.env`, para no interferir con datos de desarrollo. Ejecutar estos comandos desde ese clon; `-p talleres-persistencia` crea un volumen independiente. Si el puerto 5173 está ocupado, asignar `FRONTEND_PORT=5174` en ese `.env`. Si el puerto 5432 está ocupado, cambiar solo en el Compose de ese clon descartable la publicación a `127.0.0.1:5433:5432`; la conexión interna de la API no cambia.

```sh
docker compose -p talleres-persistencia up --build -d
docker compose -p talleres-persistencia exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "CREATE TABLE public.local_persistence_probe (id integer PRIMARY KEY); INSERT INTO public.local_persistence_probe VALUES (406);"'
docker compose -p talleres-persistencia down
docker compose -p talleres-persistencia up -d --wait
docker compose -p talleres-persistencia exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT id FROM public.local_persistence_probe;"'
docker compose -p talleres-persistencia exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "DROP TABLE public.local_persistence_probe;"'
docker compose -p talleres-persistencia down
```

Esperar `406` después de recrear los contenedores. Los comandos con comillas anteriores funcionan en shells POSIX y PowerShell 7.3+; para Windows PowerShell 5.1, usar una sesión interactiva y ejecutar el SQL dentro de `psql`:

```sh
docker compose -p talleres-persistencia exec postgres sh
psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"
```

Ejecutar el `CREATE TABLE` e `INSERT` anteriores, salir con `\q` y `exit`, recrear con `down` y `up -d --wait`, volver a entrar y ejecutar el `SELECT` y luego `DROP TABLE`. Esta tabla descartable no pertenece al esquema de negocio ni a las migraciones.

## Apagado y reinicio

```sh
docker compose down
docker compose up -d
```

`down` elimina contenedores y red, pero **conserva** el volumen `postgres_data`. Para reiniciar sin recrear: `docker compose restart`.

**Eliminación explícita y destructiva de los datos locales**, solo cuando se quiera reiniciar la base desde cero:

```sh
docker compose down --volumes
```

En el entorno descartable usar `docker compose -p talleres-persistencia down --volumes`. No ejecutar contra bases con datos que se quieran conservar. Cambiar usuario, contraseña o nombre de base en `.env` no modifica un volumen ya inicializado: PostgreSQL aplica esas variables solo al crear la base por primera vez.

## Configuración y secretos

`.env` está ignorado por Git y excluido del contexto Docker; no se copia a imágenes. Solo `api` recibe `DATABASE_URL` y solo `postgres` recibe las variables `POSTGRES_*`. La API recibe además `APP_URL` (URL pública para los enlaces y el control de `Origin`), `RESEND_API_KEY` y `MAIL_FROM`; opcionalmente acepta `AUTH_RATE_LIMIT`, `TRUST_PROXY_HOPS`, `COOKIE_SECURE`, `FILES_DIR`, `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` (los dos de Google van juntos o la API no arranca). Con `APP_URL` en `https` la cookie se marca `Secure` automáticamente.

**Correo transaccional (TS-22).** Registro, invitaciones y recuperación usan la API HTTPS de Resend en desarrollo y producción. Con `NODE_ENV=production`, `APP_URL` debe ser pública y usar HTTPS con cookie segura. La [guía de Resend](docs/resend.md) detalla el dominio, el DNS, las claves y la prueba de entrega.

Los secretos no van en Git, imágenes ni variables `VITE_*`. El frontend no recibe credenciales. Evitar compartir la salida de `docker compose config`, que contiene la configuración interpolada.

## Verificaciones de esta entrega

Ver `VERIFICATION.md` para el registro de ejecución y sus limitaciones. Los procedimientos anteriores permiten repetir las comprobaciones desde un clon limpio.
