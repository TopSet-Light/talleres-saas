# Registro de verificaciones — 3 de noviembre de 2026

Entorno: Windows, Node.js 22.23.4, pnpm 10.26.2, Docker CLI 27.3.1 y Compose v2.29.7.

| Comprobación                                 | Resultado y evidencia                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dependencias reproducibles                   | `pnpm install` generó `pnpm-lock.yaml`; `pnpm install --frozen-lockfile --offline` pasó sin cambios de resolución.                                                                                                                                                                                                                                                                                                           |
| Frontend                                     | `pnpm --filter frontend build`: TypeScript sin errores y compilación Vite correcta. `pnpm --filter frontend test`: 6 pruebas aprobadas, incluyendo carga, éxito, HTTP 503, cuerpo no saludable, error de red, respuesta inválida y cancelación por timeout.                                                                                                                                                                  |
| Backend                                      | `pnpm --filter backend test`: generación Prisma y compilación correctas; 2 pruebas aprobadas. Servidor HTTP Nest real con consulta sustituida verifica `SELECT 1`, contrato exacto 200/503, recuperación y ausencia de secretos. Otra prueba verifica timeout de 3 segundos y que no se acumulan consultas pendientes.                                                                                                       |
| API real sin PostgreSQL                      | Arrancó con una URL local a un puerto sin servidor. `curl.exe -i http://127.0.0.1:3000/api/health` devolvió HTTP 503, `Cache-Control: no-store` y `{"status":"unavailable","database":"unavailable"}` en aproximadamente 2 segundos.                                                                                                                                                                                         |
| Navegador, verificación parcial              | Con Vite ejecutado en el anfitrión, el navegador abrió `http://localhost:5173/`, mostró «Gestión de talleres», «Consultando…» y luego «Servicio no disponible». El destino interno `api` no existe fuera de Compose. Esto verifica salida de carga con proxy inaccesible, **no** el recorrido exitoso hasta PostgreSQL.                                                                                                      |
| Compose                                      | `docker compose config --quiet` pasó con `.env` copiado desde el ejemplo.                                                                                                                                                                                                                                                                                                                                                    |
| Imágenes                                     | `docker manifest inspect postgres:17.11-bookworm` y `docker manifest inspect node:22.23.4-bookworm-slim` encontraron ambas etiquetas, incluyendo plataformas amd64 y arm64.                                                                                                                                                                                                                                                  |
| Secretos                                     | `git check-ignore .env` confirmó que está ignorado. Revisión de Compose y Dockerfiles: frontend sin credenciales; `.env` excluido del contexto raíz. No hay variables `VITE_*`.                                                                                                                                                                                                                                              |
| Formato                                      | `git diff --check` sin errores de espacios.                                                                                                                                                                                                                                                                                                                                                                                  |
| Arranque limpio con Docker                   | **Pendiente**: Docker Desktop devolvió HTTP 500 en `/version` y `/containers/json` al ejecutar `docker compose up --build -d`. También falló `docker ps`, aun probando API 1.41 además de 1.47. No se pudo construir ni levantar el entorno. No se reinició Docker Desktop para evitar afectar otros proyectos.                                                                                                              |
| Recorrido navegador → API → PostgreSQL       | **Aprobado, comprobación posterior a las 15:55 (Argentina)**: con Docker Desktop recuperado, los tres servicios estaban activos. `/api/health` respondió HTTP 200 con `{"status":"ok","database":"ok"}` y el navegador mostró «Conexión correcta» y el JSON real.                                                                                                                                                            |
| Caída y recuperación de PostgreSQL real      | **Aprobado, 15:55–15:56 (Argentina)**: `docker compose stop postgres` produjo HTTP 503 con `{"status":"unavailable","database":"unavailable"}`; al recargar, la pantalla mostró «Servicio no disponible» y ese JSON. Después de `docker compose start postgres`, la API volvió a HTTP 200 y la pantalla a «Conexión correcta». No se reconstruyeron imágenes ni se reinició la API; los tres servicios quedaron funcionando. |
| Persistencia después de recrear contenedores | **Pendiente** por el mismo fallo. No se creó ningún dato de prueba en una base real.                                                                                                                                                                                                                                                                                                                                         |
| Recarga dentro del contenedor                | **Pendiente** por el mismo fallo. Configurado montaje solo de fuente y polling, conservando dependencias de la imagen.                                                                                                                                                                                                                                                                                                       |

## CI de GitHub — 4 de noviembre de 2026

Alcance: integración continua de TEC-08 y guía de colaboración; sin despliegue ni cambios de configuración remota. Entorno local: Windows, Node.js 22.23.4 y pnpm 10.26.2.

| Comprobación                        | Resultado y evidencia                                                                                                                                                                                                                                                                      |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Instalación reproducible            | `pnpm install --frozen-lockfile` con `CI=true` aprobado, sin modificar el lockfile. La descarga inicial falló por DNS del entorno restringido; se completó con acceso autorizado fuera de ese entorno.                                                                                     |
| Prisma                              | `pnpm --filter backend exec prisma validate` aprobado con URL ficticia de CI, sin conectar a PostgreSQL.                                                                                                                                                                                   |
| Tipos y compilación                 | `pnpm --filter frontend typecheck` y `pnpm build` aprobados; frontend Vite y backend TypeScript/Prisma compilaron correctamente.                                                                                                                                                           |
| Frontend                            | `pnpm test` ejecutó y aprobó las 6 pruebas del frontend.                                                                                                                                                                                                                                   |
| Backend                             | En la misma ejecución, la prueba HTTP falló con `fetch failed` dentro del entorno restringido y la de timeout pasó. Repetición autorizada con `pnpm --filter backend test` fuera de la restricción: 2/2 aprobadas. HTTP local real con consulta sustituida; no integración con PostgreSQL. |
| Workflow                            | Revisión manual de eventos, comandos, permisos de lectura, timeout, concurrencia y correspondencia con scripts existentes. Sin validación con actionlint, que no está instalado.                                                                                                           |
| Formato                             | `git diff --check` aprobado.                                                                                                                                                                                                                                                               |
| GitHub Actions y protección de main | **Pendientes**: subir e integrar el PR, comprobar `CI / Quality` en el runner de GitHub y guardar el ruleset según `docs/ci-github.md`. La aprobación obligatoria se activa al final. No se hizo push ni se modificaron reglas remotas.                                                    |

## Acceso local a PostgreSQL — 5 de noviembre de 2026

- Se publicó `127.0.0.1:5432:5432` y se aplicó con `docker compose up -d postgres`, conservando el volumen existente.
- `docker compose config --quiet` aprobado. `docker compose ps` mostró PostgreSQL saludable y `docker compose port postgres 5432` devolvió `127.0.0.1:5432`.
- Una conexión TCP desde Windows a `127.0.0.1:5432` fue correcta. `docker compose exec -T postgres psql -U talleres -d talleres -c "SELECT 1 AS connection_ok;"` devolvió `1` contra PostgreSQL real.
- Usuario y base confirmados: `talleres`. No se mostró la contraseña ni se modificaron datos.
- `git diff --check` aprobado. La conexión autenticada desde Database Client queda pendiente de completar por el usuario.
- Inicialmente frontend y API no estaban levantados. Se iniciaron con `docker compose up -d frontend api`: la consulta a `http://127.0.0.1:5173/api/health` devolvió HTTP 200 con `{"status":"ok","database":"ok"}`. Al detener PostgreSQL devolvió HTTP 503 con `{"status":"unavailable","database":"unavailable"}`; después de iniciarlo con `docker compose up -d --wait postgres`, volvió a HTTP 200 sin reiniciar la API. Los tres servicios quedaron activos y PostgreSQL saludable. No se verificaron visualmente los estados de pantalla.

## Punto 07 · Datos — 5 de noviembre de 2026

Alcance: modelos Prisma, dos migraciones SQL transaccionales, integridad por taller, historial de titularidad, datos ficticios y pruebas de integración. No se implementó el punto 08. Se conservaron los cambios previos de acceso local a PostgreSQL; no se modificó Compose ni se aplicaron migraciones sobre el volumen de desarrollo.

| Comprobación       | Resultado y evidencia                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dependencias       | `pnpm install --frozen-lockfile` aprobado con `CI=true`, sin modificar el lockfile ni agregar dependencias. El intento offline no encontró todos los paquetes; la instalación se completó con acceso autorizado.                                                                                                                                                                                                |
| Esquema Prisma     | `pnpm --filter backend exec prisma validate` aprobado con URL ficticia, sin consultar la base de desarrollo.                                                                                                                                                                                                                                                                                                    |
| Compilación        | `pnpm build` aprobado: frontend con comprobación de tipos y Vite; backend con generación Prisma y TypeScript.                                                                                                                                                                                                                                                                                                   |
| Pruebas existentes | `pnpm test` aprobó las 6 pruebas del frontend. La prueba HTTP del backend falló por `fetch failed` en el entorno restringido; repetición autorizada de `pnpm --filter backend test`: 2/2 aprobadas. La salud usa consulta sustituida, no PostgreSQL real.                                                                                                                                                       |
| Integración real   | `pnpm --filter backend test:data` aprobado: 12 escenarios, 13 tests contabilizados por node:test incluyendo el contenedor padre. PostgreSQL `17.11-bookworm` real en un contenedor propio, puerto aleatorio en loopback y almacenamiento tmpfs; sin volumen persistente ni lectura de `.env`.                                                                                                                   |
| Migraciones        | Instalación desde base vacía y deploy repetido aprobados. Actualización desde la primera migración con dos talleres, cuatro usuarios y dos vehículos conserva datos, normaliza patente y completa titularidades. Ambas migraciones quedan aplicadas en cada esquema de prueba.                                                                                                                                  |
| Restricciones      | Rechazo de cliente ajeno al crear/editar vehículo, FK cruzadas de titularidad, cambio de taller de registros y segunda pertenencia incluso inactiva. Unicidad de patente activa por taller, normalización, archivo/reactivación y carrera de dos inserciones comprobados.                                                                                                                                       |
| Titularidad        | Creación inicial automática, cierre/apertura al cambiar cliente, rollback conjunto, bloqueo de reescritura/borrado y concurrencia de dos propietarios comprobados. La primera ejecución detectó fechas del anfitrión adelantadas respecto de PostgreSQL; se corrigió el cierre para que nunca retroceda respecto del inicio y se agregó una fecha futura explícita al escenario. Reejecución completa aprobada. |
| Datos ficticios    | Seed de dos talleres repetido sin duplicaciones ni restablecer cambios existentes; incluye tres roles en A y dueño en B, sin credenciales. SQL directo confirma normalización, FK y restricciones de borrado.                                                                                                                                                                                                   |
| Limpieza y formato | El contenedor de prueba se detuvo y eliminó; `docker ps --filter name=talleres-point07-` no mostró contenedores remanentes. `git diff --check` aprobado.                                                                                                                                                                                                                                                        |
| Límites            | Sin autorización HTTP, RLS, login, invitaciones ni pantallas de negocio. No se ejecutó CI remoto, despliegue ni migración/carga de demostración en la base local del usuario. Los comandos para aplicar esas migraciones están en la sección «Migraciones y datos de prueba» del README.                                                                                                                        |

## Aplicación local del punto 07 — 5 de noviembre de 2026

A solicitud del usuario se aplicaron las migraciones a la base local de Compose, conservando el volumen y la publicación del puerto para VS Code.

- `docker compose up -d --wait postgres`: PostgreSQL saludable. Consulta previa a `pg_tables`: esquema público sin tablas.
- `docker compose build api`: imagen reconstruida y compilación correcta con las migraciones del punto 07.
- `docker compose run --rm --no-deps api pnpm db:migrate`: `202611050001_initial_data` y `202611050002_data_integrity` aplicadas correctamente.
- `docker compose run --rm --no-deps api pnpm db:status`: esquema actualizado, sin migraciones pendientes.
- Consulta directa a PostgreSQL confirma `taller`, `usuario`, `pertenencia`, `cliente`, `vehiculo`, `titularidad_vehiculo` y `_prisma_migrations`; ambas migraciones tienen fecha de finalización. Las seis tablas de negocio tienen cero registros.
- No se ejecutó el seed de demostración ni se implementó el punto 08. No se borraron datos ni se restableció la base.

## Punto 08 · Acceso (TS-19) — 9 de noviembre de 2026

Alcance: AUTH-01, AUTH-02, AUTH-03, AUTH-04 y AUTH-06 según `docs/decisiones/0001-acceso.md`. Entorno: Windows 11, Node.js 22.23.4 (fnm), pnpm 10.26.2, Docker 29.8.2 y Compose 5.6.0. En este equipo hay un PostgreSQL de Windows en el puerto 5432, así que el clon usa un `docker-compose.override.yml` local, excluido de Git, que publica la base en `127.0.0.1:5433`.

| Comprobación                    | Resultado y evidencia                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Instalación reproducible        | `CI=true pnpm install --frozen-lockfile` aprobado. Dependencias nuevas fijadas con versión exacta.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Prisma                          | `prisma validate` aprobado con URL ficticia. El SQL de `202611090001_access` se generó con `prisma migrate diff` contra un PostgreSQL descartable y se completó a mano con checks, índice parcial y trigger.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Tipos y compilación             | `pnpm --filter frontend typecheck` y `pnpm build` aprobados.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Pruebas sin base                | `pnpm test`: frontend 20/20 (6 de salud existentes y 14 nuevas de registro, login, verificación, invitación, empleados, permisos y sesión vencida); backend 8/8 (2 de salud y 6 unitarias de permisos, intentos, configuración, tokens, Origin y Argon2id).                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Integración con PostgreSQL real | `pnpm --filter backend test:data`: 24/24 en un contenedor `postgres:17.11-bookworm` descartable con tmpfs. Incluye las 13 de datos del punto 07, actualizadas para esperar la tercera migración, y 11 de acceso HTTP con la API real: registro atómico con falla simulada por trigger, respuestas genéricas, verificación de un solo uso, cookie `HttpOnly`/`SameSite=Lax`/`Path=/api`, logout con control de Origin, sesiones vencidas, invitaciones usadas, revocadas, vencidas y reemplazadas, email de otro taller, permisos con el frontend manipulado, ids cruzados entre dos talleres (404 sin cambios), dueños concurrentes, baja con sesión abierta, reactivación y límites por IP y por email. Sin contenedores remanentes. |
| Recorrido real en Docker        | Proyecto descartable `talleres-e2e` (frontend, API, PostgreSQL y el buzón SMTP local): 21/21 comprobaciones por HTTP a través de Vite, leyendo los emails desde la API del buzón SMTP local. Registro, email de verificación, login bloqueado antes de verificar, verificación, cookie sin `Secure` en http local, invitación por email, aceptación de un solo uso, 403 para Recepción en empleados, baja que corta la sesión abierta y bloquea el login, logout desde otro origen rechazado y SPA servida en rutas internas. Se eliminó con `down --volumes`.                                                                                                                                                                        |
| Base local de desarrollo        | `db:migrate` aplicó `202611090001_access`; `db:status`: 3 migraciones, esquema al día. Tablas nuevas `credencial`, `sesion`, `verificacion_email` e `invitacion`, sin datos de prueba. Salud HTTP 200.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Protección de `main`            | Consultada por la API pública de GitHub: ruleset `main-protection` activo, con PR, 1 aprobación, CI `Quality` y rama actualizada obligatorios.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Formato                         | `git diff --check` aprobado.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Pendiente                       | No se revisaron las pantallas en un navegador ni el diseño responsive (Definition of Done 06): las pruebas del frontend usan jsdom y API simulada. CI remoto pendiente hasta el push. Las pruebas de integración siguen fuera del workflow de CI. Sin lint configurado. Falta elegir el proveedor de email para staging.                                                                                                                                                                                                                                                                                                                                                                                                              |

## Revisión del PR #4 (TS-19) — 10 de noviembre de 2026

Correcciones pedidas por Ezequiel-Cagolo. Mismo entorno que la sección anterior.

| Comprobación                                                  | Resultado y evidencia                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Registro con contraseña elegida por un tercero (comentario 1) | Corregido: el formulario solo guarda una solicitud (`202611100001_pending_registration`) y la contraseña se elige al abrir el enlace. Prueba de integración: el intruso registra primero el email del titular y no puede entrar; el titular completa su propio enlace, entra a su taller y el enlace del intruso queda anulado.                                                                                                                                                                |
| IP elegida por el cliente (comentario 2)                      | Corregido: Vite reemplaza `X-Forwarded-For` (`frontend/vite.proxy.ts`) y la API confía en `TRUST_PROXY_HOPS` proxies. Integración: con límite 3, cuatro logins con distinta primera entrada de `X-Forwarded-For` recibieron `401,401,401,429`. Pruebas unitarias del proxy (3).                                                                                                                                                                                                                |
| Reenvío que anulaba enlaces (comentario 3)                    | Corregido: registrarse de nuevo no anula enlaces y hay un máximo de 3 emails por hora por destinatario. Integración: el cuarto registro no envía email y el primer enlace sigue vigente.                                                                                                                                                                                                                                                                                                       |
| Logout fallido y `/auth/me` tardío (comentarios 4 y 5)        | Corregido en `session.tsx` y `AppLayout.tsx`. Pruebas del frontend: un logout con error de red mantiene la sesión, muestra el error y el reintento funciona; un 401 del `/auth/me` inicial que llega después del login no lo pisa. La prueba detectó que el aviso global de 401 también debía ignorar pedidos anteriores, y se corrigió.                                                                                                                                                       |
| Tipos de `@Transform` (comentarios 6 y 7)                     | Aplicados en `auth/dto.ts` y `users/dto.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Comprobaciones del CI en local                                | `CI=true pnpm install --frozen-lockfile`, `prisma validate`, `typecheck`, `pnpm build` aprobados. `pnpm test`: frontend 26/26, backend 8/8.                                                                                                                                                                                                                                                                                                                                                    |
| Integración con PostgreSQL real                               | `pnpm --filter backend test:data`: 26/26, con las cuatro migraciones.                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Recorrido real en Docker                                      | Proyecto descartable `talleres-e2e`, eliminado con `down --volumes`: 11/12 comprobaciones aprobadas por HTTP a través de Vite y el buzón SMTP local, incluidos el intento del intruso y el límite por destinatario. La restante fue un error del script: esperaba el 429 en el pedido 11 de una serie de logins con `X-Forwarded-For` distinto, pero llegó en el 9 porque también se contaron los 2 logins previos de la misma IP. El 429 confirma que el encabezado falso no evade el límite. |
| Base local de desarrollo                                      | Sin migrar en esta revisión: el entorno local quedó apagado a pedido del usuario. Aplicar con `docker compose run --rm --no-deps api pnpm db:migrate`.                                                                                                                                                                                                                                                                                                                                         |
| Pendiente                                                     | Revisión visual en navegador y diseño según Figma (indicado por la revisión). Proveedor SMTP de producción con autenticación, `MAIL_FROM` de dominio verificado y `APP_URL` HTTPS (comentario 8). Pruebas de integración fuera del CI. Sin lint configurado.                                                                                                                                                                                                                                   |

## TS-21 · Acceso y cuenta — 13 de noviembre de 2026

- Figma MCP confirmó acceso a la copia. El plan Starter limitó la lectura detallada de algunos frames. Las referencias de escritorio y móvil están enlazadas en el README.
- En Chrome a 1440 y 390 px se verificaron las pantallas de acceso y registro. Con Compose, el buzón SMTP local y PostgreSQL del proyecto de prueba se completaron alta, verificación por email, login, invitación, aceptación, baja, reactivación y logout.
- Pasaron el build del frontend, 26 pruebas de frontend, 26 pruebas de integración del backend con PostgreSQL descartable, ESLint y `git diff --check`.
- La migración de teléfono, país y localidad se aplicó en un entorno aislado. Las pruebas HTTP con PostgreSQL verificaron su persistencia al completar el alta y la conservación de talleres anteriores. En Chrome a 1440 y 390 px se revisó Inicio y se recorrió el registro con los nuevos campos, verificación y login con la API real.
- Pendientes con API: recuperación (AUTH-05), persistencia comercial (AUTH-07) e indicadores de Inicio (EP-08). Google se presenta como botón deshabilitado. La API vigente unifica invitaciones vencidas, usadas y revocadas en un estado público.

## TS-20 · Recuperación, configuración del taller y Google — 13 de noviembre de 2026

Alcance: AUTH-05, AUTH-07/CFG, ingreso con Google para cuentas existentes, datos opcionales del registro (TS-21) y corrección del límite de emails de TS-19. Decisiones en `docs/decisiones/0002-recuperacion-configuracion-google.md`. Mismo entorno que las secciones anteriores.

| Comprobación                    | Resultado y evidencia                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Corrección de TS-19             | Prueba de integración con 10 registros simultáneos al mismo email. Contra el código anterior falló: 4 emails en lugar de 3. Con la reserva atómica (`pg_advisory_xact_lock`) pasa: exactamente 3.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Comprobaciones del CI en local  | `CI=true pnpm install --frozen-lockfile`, `prisma validate`, `typecheck`, `pnpm build` y `git diff --check` aprobados. `pnpm test`: frontend 26/26, backend 13/13 (incluye CUIT, firma del logo, numeración, rutas del almacenamiento y configuración de Google).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Integración con PostgreSQL real | `pnpm --filter backend test:data`: 50/50, en tres archivos con esquemas propios. **Migración:** instalación vacía y actualización desde la versión anterior, con configuración y numeración iniciales para los talleres existentes. **AUTH-05:** misma respuesta para emails registrados y desconocidos; la contraseña y las sesiones anteriores dejan de funcionar; enlaces usados, vencidos e inválidos rechazados; los demás enlaces anulados; límite simultáneo; bloqueo por intentos liberado. **AUTH-07:** guardar y volver a consultar; validaciones por campo; la numeración no vuelve atrás; un campo `workshopId` se rechaza; Recepción recibe 403; otro taller no ve los datos ni el logo; logo validado por contenido (SVG disfrazado, más de 2 MB); el reemplazo borra el archivo anterior; 20 asignaciones simultáneas sin repetidos; una alta revertida no consume número. **Google (simulado):** PKCE S256, `state` atado al navegador y de un solo uso, `nonce`, vencimiento, email sin verificar, sin cuenta, baja, cancelación, error de Google, vinculación por `sub` y conflicto; deshabilitado sin credenciales. |
| Recorrido real en Docker        | Proyecto descartable `talleres-e2e`, eliminado con `down --volumes`: 19/19 comprobaciones por HTTP a través de Vite. Registro con los campos de TS-21; configuración guardada y consultada; logo subido por el proxy, guardado en el volumen `workshop_files` y negado sin sesión; recuperación con el email capturado por el buzón SMTP local, con la sesión y la contraseña anteriores invalidadas; 10 registros simultáneos con exactamente 3 emails; Google deshabilitado sin credenciales.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Base local de desarrollo        | Sin migrar: el entorno local queda apagado. Aplicar con `docker compose run --rm --no-deps api pnpm db:migrate`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Pendiente                       | **Google:** probar con un cliente OAuth real (sin credenciales todavía). **TS-21:** conectar el frontend (recuperación, configuración, `/auth/options`, `/login?google=…` y subida del logo); TS-20 no modifica pantallas. **Volumen de archivos:** incluir en los backups. **Limpieza:** de intentos y enlaces vencidos. **CI:** las pruebas de integración siguen fuera.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

## Revisión del PR #6 (TS-20) — 14 de noviembre de 2026

Correcciones pedidas por Ezequiel-Cagolo. Para cada comentario se escribió primero una prueba de integración que lo reproduce; las 17 pruebas nuevas o adaptadas fallaron con el código anterior y pasan con las correcciones.

| Comentario                                    | Falla reproducida con el código anterior                                                                                    | Resultado con la corrección                                                                                                                                                                                                                         |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 · Vincular Google exige controlar la cuenta | Una cuenta de Google con el email del dueño, nunca vinculada, entraba a su cuenta.                                          | Responde `not-linked` y no crea vínculo. La vinculación exige sesión con contraseña y la misma sesión que la inició. Se prueban el robo de `state` por otra sesión, el cierre de sesión en el medio, los conflictos de vínculo y la desvinculación. |
| 2 · Login en curso con la contraseña anterior | Un login frenado después de verificar la contraseña anterior terminó en 200 con una sesión activa tras el restablecimiento. | El login se rechaza y no queda ninguna sesión activa. La prueba frena el login de forma determinista entre la verificación y la creación de la sesión.                                                                                              |
| 3 · Restablecimientos simultáneos             | Dos enlaces vigentes usados a la vez devolvieron 500 (bloqueo mutuo).                                                       | 5 rondas: siempre uno 200 y el otro 400.                                                                                                                                                                                                            |
| 4 · Numeración incompleta                     | Omitir `numbering` devolvió 500.                                                                                            | 400 con el campo indicado al omitir `numbering`, `workOrder` o `estimate`, o enviar `null`.                                                                                                                                                         |
| 5 · Números visibles duplicados               | Los prefijos con dígitos se aceptaban.                                                                                      | La API rechaza `OT-1`, `OT1-` y `2026-`, y la base también (migración `202611140001_review_ts20`).                                                                                                                                                  |
| 6 · Archivos de logo huérfanos                | 6 subidas simultáneas dejaron 4 archivos en disco.                                                                          | Queda un solo archivo, el registrado en la base. 6 rondas de subida y borrado simultáneos mantienen el disco igual que la base.                                                                                                                     |

| Comprobación                       | Resultado y evidencia                                                                                                                                                                                                                                              |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Clon limpio de la rama (`1cc56cd`) | `CI=true pnpm install --frozen-lockfile`, `prisma validate`, `typecheck`, `pnpm build` y `git diff --check` aprobados. `pnpm test`: frontend 26/26, backend 13/13.                                                                                                 |
| Integración con PostgreSQL real    | `pnpm --filter backend test:data`: 62/62, en tres corridas consecutivas (las pruebas de concurrencia no fallaron en ninguna).                                                                                                                                      |
| Recorrido real en Docker           | Proyecto descartable desde el clon limpio, eliminado al terminar: 19/19 a través de Vite y el buzón SMTP local.                                                                                                                                                    |
| Pendiente                          | **Google:** probar con un cliente OAuth real. **TS-21:** necesita el botón «Vincular con Google» (`/api/auth/google/link/start`) y los nuevos motivos (`not-linked`; `?google=linked` y `?google=conflict` en el inicio). Lo demás pendiente de TS-20 sigue igual. |

## Segunda revisión del PR #6 (TS-20) — 18 de noviembre de 2026

Comentario de Ezequiel-Cagolo sobre la vinculación con Google: debe quedar atada a la sesión que la inició, no solo al usuario, y comprobarse al guardar el vínculo.

| Comprobación      | Resultado y evidencia                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Falla reproducida | Prueba de integración nueva con tres casos. Contra el código anterior, sin la migración nueva, los tres guardaban el vínculo (`?google=linked`). Los casos: cerrar sesión y volver a entrar con la misma cuenta antes del callback; cerrar sesión mientras la API habla con Google; restablecer la contraseña en ese intercambio.                                                                                                                                                                       |
| Corrección        | El intento guarda `sesion_id` (migración `202611180001_google_link_session`). El callback exige esa sesión exacta, y el vínculo se guarda en una transacción que relee la sesión y la pertenencia con `FOR SHARE`. Los tres casos responden `/login?google=invalid` y no guardan vínculo.                                                                                                                                                                                                               |
| Comprobaciones    | `pnpm --filter backend test:data`: 63/63 en tres corridas consecutivas. **Clon limpio (`3229d93`):** `CI=true pnpm install --frozen-lockfile`, `prisma validate`, `typecheck`, `pnpm build` y `git diff --check` aprobados; `pnpm test` frontend 26/26 y backend 13/13; `test:data` 63/63. **Docker:** recorrido real en un proyecto descartable 19/19, eliminado al terminar; corrió con la base en 5434 y el buzón SMTP local en 8026 porque otro proyecto local ocupaba los puertos predeterminados. |

## Verificaciones de TS-21

### Integración de main en TS-21 — 18 de noviembre de 2026

Se integró main hasta `5f162ab`, conservando la interfaz de TS-21 y las correcciones de TS-20. El contrato de la API mantiene los datos de contacto opcionales para sus clientes anteriores. El formulario de TS-21 sigue solicitándolos.

Ambas ramas agregaban localidad al registro pendiente. En esa integración se hizo idempotente la adición y se agregó una migración para copiar el contacto. **Ese enfoque queda sustituido por la revisión del PR #5 del 22 de noviembre, registrada al final:** se restaura la migración de main y se retiran las migraciones duplicadas exclusivas de TS-21.

Pasaron `pnpm build`, las 27 pruebas del frontend, las 13 del backend (con permisos para HTTP local), las 63 de integración con PostgreSQL descartable y ESLint sobre el código de ambos paquetes. La base local de desarrollo queda pendiente de migrar.

1. Asegurar que `docker version` muestre el servidor y `docker ps` funcione. Resolver el estado de Docker Desktop antes de probar el proyecto.
2. En un clon limpio, seguir «Arranque desde un clon limpio» del README: copiar `.env.example`, completar contraseña y ejecutar `docker compose up --build`.
3. Abrir `http://localhost:5173`, comprobar «Conexión correcta» y el JSON. Consultar `/api/health` con `curl -i` y comprobar HTTP 200. Ejecutar las pruebas dentro de los contenedores con los comandos del README.
4. Editar un texto de `frontend/src/App.tsx`, verificar que cambia en el navegador sin reconstruir y restaurarlo.
5. Seguir «Caída y recuperación» del README: detener PostgreSQL, comprobar 503 y pantalla de error; iniciarlo y comprobar 200 sin reconstruir ni reiniciar API. Probar también la API detenida.
6. Seguir «Persistencia real en un entorno descartable» del README con el proyecto aislado `talleres-persistencia`: insertar `406`, ejecutar `down`, levantar otra vez, consultar el dato y eliminar la tabla de prueba.
7. Registrar resultados reales aquí. Hasta entonces, esta entrega tiene código y pruebas automatizadas aprobadas, pero la aceptación de integración Docker/PostgreSQL sigue pendiente.

### Integración frontend AUTH-05 y AUTH-07 — 18 de noviembre de 2026

- Figma MCP: acceso confirmado al archivo original. Se consultaron contexto y capturas de los frames 14:156 y 31:364 (recuperación), 12:802 y 31:418 (configuración). Referencias en el README. No se adjuntó a una tarjeta externa: se recibió el enlace de Figma, sin enlace o identificador de la tarjeta.
- Frontend: 38/38 pruebas Vitest + Testing Library. Las nuevas pruebas verifican solicitud y errores de recuperación, confirmación de contraseña, token usado/vencido, contrato completo comercial, error de numeración sin pérdida de datos, permisos de lectura/escritura y multipart del logo sin descartar ediciones pendientes. El equipo también respeta permisos individuales y evita consultar invitaciones sin autorización.
- Compilación: `pnpm build` aprobado para ambos paquetes; `pnpm --filter frontend build` y typecheck aprobados tras los cambios de permisos. ESLint sobre `frontend/src` aprobado. `git diff --check` sin errores.
- Integración real: proyecto Compose aislado `talleres-ts21-verificacion`, API Nest, PostgreSQL y el buzón SMTP local. Se aplicaron las migraciones pendientes solo en esa base descartable; no en la base de desarrollo. `GET /api/health` devolvió 200 y el contrato correcto.
- Chrome automatizado, 1440×1000 y 390×844, sin reemplazar respuestas de API: alta con teléfono/localidad/dirección, verificación desde el buzón SMTP local, login y Home; guardado comercial y consulta tras recarga; numeración que no retrocede; carga, lectura privada y eliminación de logo; invitación y aceptación por email; cambio de rol, baja, rechazo de cuenta desactivada, reactivación y denegación de configuración para otro rol; invitación usada; recuperación desde el buzón SMTP local, cambio de contraseña, invalidación de sesiones, rechazo del enlace usado y login con la contraseña nueva. 17 verificaciones completas correctas. Capturas locales en `tmp/ts21-browser/integracion-*.png` y resultado en `integration-result.json` (artefactos ignorados).
- Se revisaron las capturas de recuperación y configuración en escritorio y móvil; se ajustaron tipografía de campos, distribución y ausencia de desborde horizontal. Se conservan los estados sin datos operativos de EP-08 y los cambios visuales pedidos previamente. Google continúa como botón deshabilitado por indicación del usuario.
- Al terminar se detuvo únicamente el proyecto de verificación, conservando sus volúmenes. No se ejecutó CI remoto, ni se hizo push o merge de esta integración frontend.

### TS-21 · Registro con Google y pantallas de Acceso y cuenta — 18 de noviembre de 2026

- Figma: revisados los frames de la sección de escritorio `55:373` y las pantallas móviles correspondientes. El formulario de Google usa los frames `102:336` y `104:147`. El registro por email conserva la elección de contraseña después de verificar el buzón.
- Chrome a 1440 y 390 px con respuestas de API simuladas: botones de Google en ingreso y registro, navegación y creación del taller, perfil, confirmación de cierre, recuperación, invitación válida, vencida y usada, sesión vencida, baja y acceso denegado. Se verificaron la carga del ícono de Figma a 18 × 18 px y el formulario sin desborde horizontal.
- Frontend: 45/45 pruebas y compilación de Vite con chequeo de tipos. Backend: 13/13 pruebas en Docker y 65/65 pruebas de integración con PostgreSQL descartable. El intercambio de red con Google fue simulado. Se comprobó que confirmaciones simultáneas crean un solo taller, con configuración, numeración y sesión, y que una cuenta existente conserva su vínculo original.
- Compose local: aplicada `202611180003_google_registration` y recreada la API. Salud HTTP 200 con PostgreSQL. Los dos botones devolvieron a su pantalla de origen con el aviso `google=unavailable` cuando faltan las credenciales.
- Pendiente: configurar las dos variables OAuth de Google y probar ingreso y registro con una cuenta real. Los pasos están en el README.

## TS-22 · Correo transaccional con Resend — 21 de noviembre de 2026

- Backend: `pnpm --filter backend test`, 18/18. Incluye selección explícita de transporte, configuración incompleta, HTTPS y cookie segura en producción, contrato de envío de Resend y señal de timeout de 10 segundos, respuestas inválidas, rechazos 401/403/422/429/500, fallas de red y timeout simulados, ausencia de datos sensibles en logs, y entrega/rechazo contra un servidor SMTP local real. La primera ejecución restringida falló en conexiones HTTP/SMTP locales; la ejecución con permisos pasó completa.
- Frontend: typecheck y build de Vite aprobados; Vitest informó 45/45, incluidas las pantallas de salud. No se modificó código del frontend.
- ESLint sobre `app-config.ts`, `mail.service.ts` y `mail.test.cjs` aprobado. `git diff --check` y `docker compose config --quiet` aprobados, sin imprimir configuración interpolada. No se agregaron dependencias ni se modificó el lockfile.
- Integración real: `pnpm --filter backend test:data`, 65/65 contra PostgreSQL descartable, con correos capturados en memoria y Google simulado. El lanzador eliminó su propio contenedor al terminar.
- Compose: imágenes construidas y servicios levantados en el proyecto aislado `talleres-ts22-verificacion`, usando `.env.example`, puertos propios y volúmenes separados. Migraciones aplicadas únicamente a esa base de prueba. Registro, verificación, login, invitación/aceptación y recuperación/cambio de contraseña comprobados por HTTP a través de Vite y con emails reales capturados por el buzón SMTP local. Los tres enlaces usaron el `APP_URL` configurado.
- Salud real: HTTP 200 con PostgreSQL, 503 al detenerlo y recuperación a 200 sin reiniciar la API. Chrome automatizado comprobó `/estado`: «Conexión correcta», «Servicio no disponible» con base caída, recuperación, API caída y recuperación. No se sustituyeron respuestas HTTP en este recorrido.
- Artefactos de prueba ignorados en `tmp/ts22/`: override del proyecto aislado, scripts de comprobación HTTP/navegador y `smoke-result.json`. El proyecto de comprobación se apaga al terminar y conserva sus volúmenes. No se migró ni modificó la base de desarrollo.
- Pendiente: verificar el dominio propio en Resend, crear la clave de envío, configurar `MAIL_FROM` y `APP_URL` pública HTTPS, y probar entrega real a casillas controladas. Las pruebas de Resend usan `fetch` sustituido: no prueban autenticación real, DNS ni entrega del proveedor. Pasos en `docs/resend.md`. No se ejecutó CI remoto, push, merge ni despliegue.
- Configuración posterior: se agregó `notificaciones.topset-software.com.ar` en Resend. La carga de registros DNS queda pendiente de coordinar con el integrante del equipo que administra el DNS; el dominio todavía no está verificado y no se probó entrega real. En esa revisión se conservó el buzón SMTP local para desarrollo. El push posterior no implica despliegue ni validación del proveedor.

## TS-21 · Correcciones del review del PR #5 — 22 de noviembre de 2026

- Rama de trabajo: `TS-21`, sobre `b9ba5d8`. Restaurada `202611130001_recovery_settings_google` a su contenido de main (`5f162ab`). Retiradas de la rama las migraciones exclusivas `202611130001_registration_contact`, `202611130002_registration_address` y `202611180002_merge_registration_contact`, junto con los campos duplicados de Prisma y las escrituras de contacto en `taller`. El contacto definitivo queda únicamente en `configuracion_taller`; el registro pendiente conserva las columnas de TS-20.
- La migración nueva `202611220001_review_ts21_integrity` agrega `created_at` a `registro_google`, reconstruye la creación de registros anteriores desde su vigencia de 30 minutos y exige hash hexadecimal, email normalizado, identificador no vacío y vencimiento posterior a la creación. También impide que un intento de Google sea registro y vinculación simultáneamente. Se conserva intacta la migración original de registro con Google, ya aplicada en desarrollo. El callback usa el mismo `now` para creación y vencimiento.
- Se conserva el contrato opcional de contacto de la API por email por compatibilidad documentada. Ambos formularios lo requieren y Google lo exige en la API al completar un alta nueva.

| Comprobación                     | Resultado                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile` | Aprobado con `CI=true`; lockfile sin cambios.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Compilación y tipos              | Frontend: TypeScript y Vite aprobados en `pnpm build`. Backend: generación de Prisma y TypeScript aprobados en `pnpm --filter backend test` y `test:data`.                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Prisma                           | `prisma validate` aprobado con URL ficticia, sin conexión a la base local.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Frontend                         | 45/45 pruebas aprobadas en la ejecución de `pnpm test`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Backend                          | 14/14 pruebas aprobadas con `pnpm --filter backend test`, incluida la nueva prueba del instante del callback. Requirió permisos para HTTP local. La primera ejecución conjunta chocó con el bloqueo de la DLL de Prisma en Windows mientras corría la integración; se verificó el backend por separado.                                                                                                                                                                                                                                                                                                    |
| PostgreSQL real                  | `pnpm --filter backend test:data`: 67/67 pruebas aprobadas. Instalación vacía, deploy repetido, actualización desde la primera versión y desde las siete migraciones de main; SQL histórico contrastado con sus hashes de `5f162ab`, checksums aplicados preservados, contacto y solicitud pendiente conservados, ausencia de columnas duplicadas y conservación de un registro Google anterior vencido/usado. Casos inválidos de Google rechazados por SQL y flujos HTTP de email, Google y configuración aprobados. El intercambio externo con Google y el envío de correo se sustituyen en las pruebas. |
| ESLint y diff                    | `pnpm lint` y `git diff --check` aprobados.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Formato                          | `format:check` ahora ejecuta `prettier --check .`. La comprobación global detecta formato pendiente en archivos existentes; no se hizo un reformateo masivo. `pnpm exec prettier --check package.json backend/test/google-registration.test.cjs` aprobado.                                                                                                                                                                                                                                                                                                                                                 |

La primera corrida de la nueva prueba de actualización falló por faltar la configuración del taller en su preparación; se corrigió con un upsert y se repitió toda la integración, con el resultado aprobado indicado arriba. El lanzador creó y eliminó únicamente su contenedor PostgreSQL descartable, sin volumen persistente.

La base local no se migró ni se reseteó. Si ya aplicó las migraciones retiradas, queda pendiente una reconciliación específica de su historial y datos antes de usar esta versión; el README documenta esa condición. No se hizo commit, push, merge, despliegue ni CI remoto. El recorrido con una cuenta real de Google sigue pendiente.

## TS-22 · Integración de main tras el merge de TS-21 — 23 de noviembre de 2026

- Integrado `origin/main` en `codex/TS-22` hasta `cd294e4` (PR #5), incluidas las correcciones `8508b16`. Se conserva el historial publicado mediante merge. El único conflicto fue en este documento; se conservaron tanto la evidencia de TS-22 como las correcciones de TS-21.
- Prisma, las migraciones, los servicios de acceso y sus pruebas de integración quedan iguales a `origin/main`. La configuración de correo, el servicio Resend, sus pruebas, Compose y `.env.example` conservan los cambios de TS-22.
- Frontend: compilación de Vite y TypeScript aprobada; 45/45 pruebas Vitest. Backend: generación Prisma y TypeScript aprobados por `pnpm --filter backend test`; 19/19 pruebas, incluidos Resend, SMTP local, salud HTTP con consulta sustituida y el instante del callback de Google.
- PostgreSQL real: `pnpm --filter backend test:data`, 67/67. Incluye instalación vacía, actualización con conservación de checksums y contacto, restricciones de Google, registro, permisos, aislamiento, recuperación y configuración. Correo e intercambio externo con Google sustituidos. El lanzador creó y eliminó únicamente su contenedor descartable; no se migró ni restableció la base de desarrollo.
- ESLint aprobado sobre `backend/src`, `backend/test`, `frontend/src`, configuración y prueba del proxy Vite y `eslint.config.mjs`, ejecutado directamente con Node. Las ejecuciones globales de `pnpm lint` no habían confirmado su finalización al registrar esta evidencia; no se dan por aprobadas. `git diff --check` y `git diff --cached --check` sin errores ni conflictos pendientes.
- Continúan pendientes la verificación DNS en Resend y la entrega real con credenciales del proveedor. Si la base local aplicó las migraciones retiradas en el review de TS-21, requiere la reconciliación indicada en el README antes de utilizar esta versión. Esta integración no despliega ni publica cambios remotos.

## Formato y controles de CI — 3 de diciembre de 2026

- `pnpm format:check` marcó 92 archivos antes de ejecutar `pnpm format .`. Después del formateo, la comprobación global de Prettier y `pnpm lint` pasaron.
- `pnpm install --frozen-lockfile`, la validación de Prisma con la URL ficticia de CI y `pnpm build` pasaron. El lockfile se conservó.
- Frontend: 45/45 pruebas. Backend: 19/19 en la repetición con acceso a loopback. En la primera corrida, el entorno restringido bloqueó las conexiones a los servidores temporales HTTP y SMTP.
- `docker compose config --quiet` pasó. La configuración resuelta de Compose coincidió con la anterior al formateo.
- Los controles nuevos quedaron en el job `Quality`. El CI de GitHub queda pendiente de publicación.

## TS-22 · Resend como único transporte — 3 de diciembre de 2026

- Frontend: TypeScript y compilación aprobados. Vitest, 45/45.
- Backend: compilación y 17/17 pruebas aprobadas con acceso a loopback. Salud por HTTP con consulta sustituida (disponible, caída, recuperación y timeout). El contrato de Resend se probó con `fetch` sustituido.
- PostgreSQL descartable: 67/67 pruebas de migraciones e integración, con correos capturados en memoria.
- Compose: configuración válida con únicamente `frontend`, `api` y `postgres`. Lockfile validado con instalación congelada en modo `--lockfile-only`.
- Pendiente: verificar la entrega real con Resend.

## TS-26 · API de clientes (CLI-01 a CLI-04) — 3 de diciembre de 2026

- Compilación y tipos aprobados con `pnpm build` y `pnpm --filter frontend typecheck`. `pnpm test` aprobó 45/45 pruebas de frontend y 17/17 de backend.
- PostgreSQL real descartable: `pnpm --filter backend test:data`, 72/72. Las pruebas HTTP de clientes cubren alta con solo teléfono, alta de empresa, edición parcial, errores por campo con datos conservados, búsquedas por nombre o razón social, teléfono, DNI y CUIT, y vehículos activos e inactivos del titular actual. Con dos talleres comprobaron el aislamiento de búsqueda, ficha, edición y vehículos, y verificaron los permisos de dueño, recepción y mecánico.
- Lockfile validado mediante `pnpm install --frozen-lockfile --lockfile-only --offline`.

## TS-28 · Historial, archivado y duplicados de clientes — 3 de diciembre de 2026

- Compilación de frontend y backend, ESLint, Prettier y `git diff --check` aprobados. `pnpm test` aprobó 45/45 pruebas de frontend y 18/18 de backend.
- La prueba unitaria de CLI-05 usa lectores simulados para distinguir una categoría disponible con operaciones, una disponible sin operaciones y una sin módulo. Órdenes, Presupuestos y Cobros quedan pendientes de integración real.
- PostgreSQL descartable: `pnpm --filter backend test:data`, 76/76. Las pruebas HTTP cubren permisos y aislamiento de historial y archivo entre dos talleres, conservación de ficha, vehículos e historial de titularidad, y advertencias de duplicados en alta y edición. Incluyen fichas archivadas, exclusión de la ficha editada, registros de otro taller y altas concurrentes.

## TS-27 · Frontend de clientes (CLI-01 a CLI-04) — 4 de diciembre de 2026

- `pnpm test` aprobó 50/50 pruebas de frontend y 18/18 de backend. Las cinco pruebas de clientes usan respuestas HTTP simuladas y cubren el alta con solo teléfono, las búsquedas, la edición y validación por campo, la recuperación de errores de consulta y el acceso de Mecánico.
- Compilación de frontend y backend, ESLint, Prettier y `git diff --check` aprobados.
- Chrome a 1440 px y 390 px contra NestJS y PostgreSQL descartable, con datos ficticios. Se comprobó el acceso desde el menú, el alta con solo teléfono, los vehículos de una ficha con y sin asociados, el rechazo de un email inválido, la edición, la búsqueda por nombre o razón social, teléfono, DNI y CUIT y la reapertura de la ficha con los cambios guardados. En móvil se comprobó también el desplegable de campos adicionales.
- Se compararon listado, ficha, alta y edición con los frames de escritorio y móvil de Figma. Se verificaron la carga y las dimensiones de los cuatro SVG exportados del menú. La columna de vehículos abre la ficha porque el listado de TS-26 entrega resúmenes sin cantidad de vehículos.

### Reorganización de las funcionalidades del frontend

- La compilación, ESLint, Prettier y `git diff --check` pasaron. Vitest ejecutó 50/50 pruebas en 7 archivos, con recuperación y configuración del taller en suites propias.
- Chrome mostró resultados visuales idénticos antes y después a 1440 px y 390 px en inicio de sesión, recuperación, perfil, empleados, configuración, acceso denegado y clientes. La comparación usó respuestas HTTP simuladas.

## TS-29 · Historial, archivado y duplicados en Clientes — 4 de diciembre de 2026

- Vitest aprobó 55/55 pruebas. Las cinco pruebas nuevas simulan el historial con movimientos, vacío, indisponible o fallido, la cancelación y falla del archivado, y la revisión de coincidencias en alta y edición con los datos preservados.
- Compilación, ESLint, Prettier y `git diff --check` aprobados.
- Chrome a 1440 y 390 px contra NestJS y PostgreSQL descartable. Se comprobó el aviso real de duplicado, la apertura de la ficha coincidente en otra pestaña, la vuelta al formulario, el guardado sobre el mismo ID y la cancelación y confirmación del archivado. Se verificó la consulta de historial desde la ficha archivada. La API real devolvió `unavailable` en las tres categorías comerciales.
- Se compararon las pantallas de revisión, confirmación y ficha con los frames de Figma. Las vistas móviles de confirmación y revisión adaptan los frames de escritorio al layout móvil de Clientes.
- La vuelta al listado desde ficha, alta y edición se verificó en Chrome a 1440 y 390 px con respuestas HTTP simuladas. El enlace se mantuvo visible en ambos tamaños y conservó la búsqueda y el filtro. La suite del frontend pasó 56/56.

## TS-30 · API de vehículos e integración de ingresos — 4 de diciembre de 2026

- Con Node 22.23.4 y pnpm 10.26.2 pasaron la instalación congelada, TypeScript, `pnpm build`, ESLint, Prettier y `git diff --check`. `pnpm test` aprobó 56/56 pruebas de frontend y 18/18 de backend.
- `pnpm --filter backend test:data` aprobó 81/81 pruebas en PostgreSQL descartable. La API HTTP verificó la ficha incompleta, búsqueda por VIN sin patente, normalización, rechazo de altas simultáneas con igual patente, permisos y aislamiento de vehículos y clientes entre dos talleres.
- Con una tabla de ingresos de prueba en PostgreSQL se verificaron lecturas independientes por ingreso, cliente histórico conservado después de un cambio de titular y rollback de la ficha y de un ingreso ante una segunda escritura fallida en la misma transacción. La API HTTP actual informa `unavailable`; la variante `available` con y sin órdenes se probó con un lector de prueba. La integración con órdenes reales queda pendiente de EP-04.

## TS-31 · Frontend de Vehículos (VEH-01 a VEH-05, HIS-02) — 5 de diciembre de 2026

- Las suites aprobaron 61 pruebas de frontend y 18 de backend. Las cinco pruebas nuevas usan respuestas HTTP simuladas y cubren el alta con solo titular, la patente duplicada, la búsqueda y sus estados, la edición de kilometraje, el acceso desde Clientes, el historial y los permisos.
- La compilación de ambas aplicaciones, ESLint y `git diff --check` pasaron.
- Se revisaron en Chrome el listado, la ficha, el alta, la edición y el ingreso a 1440 px y 390 px contra respuestas HTTP ficticias. Los cinco recorridos cargaron en ambos tamaños sin desbordamiento horizontal. Los cuatro iconos compartidos del menú de escritorio cargaron con sus dimensiones nativas.
- El formulario de ingreso muestra la última lectura y separa el kilometraje de la visita. La confirmación, la actualización desde la visita y el acceso a la OT quedan pendientes de la integración con EP-04.

### Revalidación tras los ajustes de Sonar

- `pnpm test` aprobó 64 pruebas de frontend y 18 de backend. También pasaron la compilación, ESLint, Prettier y `git diff --check`.
- Se corrigió el contenedor de las alertas y se agregó una prueba que comprueba que el cliente HTTP limpia su temporizador cuando falla la serialización antes de enviar el pedido.
- Chrome comprobó las cinco pantallas de Vehículos y la alerta de búsqueda fallida a 1440 px y 390 px, con respuestas HTTP simuladas.

## Compose de producción para Coolify — 6 de diciembre de 2026

- `bash scripts/test-production.sh` compiló las imágenes y levantó Nginx, NestJS y PostgreSQL real en un proyecto Docker descartable. Se verificaron las nueve migraciones, la recarga de `/clientes`, los 404 de un activo y una ruta API inexistentes, y `/api/health` con 200, 503 tras detener PostgreSQL y 200 después de recrear la base y la API. Los datos de prueba de PostgreSQL y del volumen de archivos se conservaron al recrear los contenedores.
- Las suites en contenedores aprobaron 56/56 pruebas del frontend y 18/18 del backend en la revisión inicial. Sobre `origin/main` con TS-31 integrado, volvieron a pasar la prueba de Compose con PostgreSQL real y las 64/64 pruebas del frontend. La pantalla de estado se probó con respuestas simuladas en Vitest. La integración de Compose usó los estados HTTP reales y una clave de correo ficticia.
- Queda pendiente verificar el enrutamiento de Traefik, la IP utilizada por el límite de autenticación, el TLS y la entrega real de Resend en Coolify.

## TS-34 · Ingreso de vehículos y órdenes de trabajo · 8 de diciembre de 2026

- En macOS con Node.js 22.23.4 y pnpm 10.26.2 pasaron la instalación con lockfile congelado, la validación de Prisma con URL ficticia, el chequeo de tipos del frontend, la compilación, ESLint, Prettier y `git diff --check`.
- `pnpm test` aprobó 67 pruebas del frontend y 18 del backend.
- `pnpm --filter backend test:data` aprobó 89 pruebas contra PostgreSQL 17.11 descartable. Incluye instalación y reaplicación de migraciones, permisos de lectura y alta, aislamiento entre dos talleres, altas concurrentes y reversión del correlativo, fichas, titularidad y kilometraje ante un fallo real al insertar la OT.
- La migración `202612080001_work_orders` se aplicó únicamente en las bases de prueba descartables.

### Correcciones de fotos de vehículos

- `pnpm --filter backend test:data` aprobó 90 pruebas. Los casos HTTP usan PostgreSQL descartable, simulan las fallas puntuales de confirmación y sustituyen R2 por almacenamiento en memoria. Se verificaron el registro previo a la subida, la invisibilidad de las cargas pendientes, el reintento de limpieza y la conservación de fotos cuya confirmación ya se había guardado.
- La API aceptó muestras válidas de JPEG, PNG y WebP, y rechazó los tres formatos con el último byte truncado. También rechazó un PNG con datos de imagen corruptos y aceptó una carga de exactamente 2 MB.
- La prueba de migración verificó que una foto anterior conserva su disponibilidad. La imagen Linux de la API se construyó correctamente y decodificó una foto con Sharp dentro del contenedor.

## TS-35 · Formulario de ingreso y ficha de la OT · 8 de diciembre de 2026

- `pnpm build`, `pnpm test`, ESLint, Prettier y `git diff --check` aprobados. Pasaron 70 pruebas del frontend y 18 del backend.
- Las pruebas del frontend cubren búsqueda y selección de fichas, alta conjunta, referencia de kilometraje, conservación de los datos ante una validación fallida, bloqueo de envíos repetidos y acceso de Mecánico a la ficha.
- Chrome verificó el recorrido desde Inicio hasta la confirmación y la recarga de la ficha a 1440 y 390 px con respuestas HTTP simuladas. Se comprobaron las vistas contra los marcos de Figma y se reutilizaron los cuatro íconos existentes de navegación tras verificar que coinciden con los archivos del diseño.

## TS-36 · Gestión operativa, tablero e historial de estados · 8 de diciembre de 2026

Solo backend. Entorno: Windows 11, Node.js 22.23.4, pnpm 10.26.2 y Docker Desktop con PostgreSQL 17.11 descartable.

- Pasaron el chequeo de tipos del frontend, `pnpm build`, ESLint, Prettier y `git diff --check`.
- `pnpm test` aprobó 70 pruebas del frontend y 21 del backend. Las 3 nuevas del backend cubren estados, transiciones y roles.
- `pnpm --filter backend test:data` aprobó 99 pruebas contra PostgreSQL descartable. Cubren:
  - la actualización desde órdenes existentes, con su historial inicial, y los rechazos de triggers y CHECK;
  - el diagnóstico separado del problema informado;
  - la asignación solo de mecánicos activos del taller;
  - el recorrido completo de estados, con historial por usuario y observación, y los rechazos sin efectos;
  - dos cambios simultáneos sobre el mismo estado, donde uno gana y el otro recibe 409;
  - el tablero con filtros y la visibilidad del Mecánico, en dos talleres;
  - los ítems idempotentes, con reintentos secuenciales y simultáneos, y su anulación;
  - el bloqueo de órdenes entregadas.
- Las migraciones `202612080003_work_order_statuses` y `202612080004_work_order_management` se aplicaron solo en bases descartables.
- No se probó con un navegador: el frontend de TS-36 queda a cargo de otra persona.

## TS-38 · Datos de recepción, fotos, cancelación y PDF de la OT · 9 de diciembre de 2026

Solo backend, sobre la rama de TS-36. Entorno: Windows 11, Node.js 22.23.4, pnpm 10.26.2 y Docker Desktop con PostgreSQL 17.11 descartable.

- Pasaron `pnpm install --frozen-lockfile` con la dependencia nueva `pdfkit`, el chequeo de tipos del frontend, `pnpm build`, ESLint, Prettier y `git diff --check`.
- `pnpm test` aprobó 70 pruebas del frontend y 24 del backend. Las 3 nuevas del backend verifican el contenido del PDF extrayendo su texto, el PDF con datos vacíos, logo y varias páginas, y el reemplazo de caracteres fuera de las fuentes estándar.
- `pnpm --filter backend test:data` aprobó 104 pruebas contra PostgreSQL descartable, con R2 reemplazado por almacenamiento en memoria. Cubren:
  - el checklist y la entrega estimada: guardado, consulta, vaciado, validaciones y permisos;
  - la cancelación desde En reparación y Listo para entregar, con el motivo, el usuario y la fecha en el historial, y el rechazo de motivos vacíos;
  - las fotos ligadas a la orden, con dos talleres: ni cargar ni leer fotos ajenas, ni leer por la ruta de la OT fotos del vehículo no ligadas a ella; también formatos, tamaño, tope con cargas simultáneas, alcance del Mecánico y orden cerrada;
  - el PDF: encabezados, contenido, logo WebP convertido, rechazo para otro taller y otro mecánico.
- La imagen Linux de la API se construyó y generó un PDF con logo dentro del contenedor.
- La migración `202612090001_work_order_reception` se aplicó solo en bases descartables. `prisma migrate diff` no encontró diferencias con el esquema.
- No se probó con un navegador: el frontend de TS-38 queda a cargo de otra persona.

## Correcciones de las PR #22 y #23 · 9 de diciembre de 2026

- `pnpm --filter backend test` compiló la API y aprobó 24 pruebas.
- La compilación y el chequeo de tipos del frontend pasaron. Vitest aprobó 77 pruebas, incluidas las etiquetas de los siete estados nuevos en la ficha de la orden.
- `pnpm --filter backend test:data` aprobó 106 pruebas con PostgreSQL 17.11 descartable y R2 en memoria. La suite cubre la versión de estado al actualizar órdenes existentes, el rechazo de una entrega desactualizada después de reabrir la orden, filtros de fecha inválidos, reintentos con UUID en mayúsculas, la visibilidad de fotos desde la galería, el cierre durante una subida y la recuperación del cupo tras un fallo de almacenamiento.
- La migración `202612090002_work_order_status_version` se aplicó en la base descartable. El esquema pasó `prisma validate`.

## TS-41 · Presupuestos: alta, cálculo y PDF comercial · 9 de diciembre de 2026

Solo backend. Entorno: Windows 11, Node.js 22.23.4, pnpm 10.26.2 y Docker Desktop con PostgreSQL 17.11 descartable.

- Pasaron `pnpm install --frozen-lockfile`, el chequeo de tipos del frontend, `pnpm build`, ESLint, Prettier, `prisma validate` y `git diff --check`.
- `pnpm test` aprobó 77 pruebas del frontend y 31 del backend. Las nuevas del backend verifican el redondeo y los topes de los importes, el formato en pesos, y el texto del PDF comercial en Borrador y Enviado, con descuento, logo y varias páginas.
- `pnpm --filter backend test:data` aprobó 116 pruebas contra PostgreSQL descartable. Las de presupuestos cubren:
  - el alta para un contacto no registrado y para un cliente registrado, con vigencia y condiciones tomadas de la configuración;
  - validaciones de destinatario, vehículo, fechas y referencias ajenas;
  - permisos (el Mecánico recibe 403) y aislamiento entre dos talleres;
  - numeración con altas simultáneas, separada por taller;
  - ítems, descuentos e importes exactos, con ediciones rechazadas que no cambian nada;
  - filtros del listado;
  - el PDF: encabezados, Borrador con datos actuales, Enviado con la copia emitida aunque cambien el cliente y el taller, y 45 líneas en varias páginas;
  - los CHECK y triggers de PostgreSQL que protegen importes, ítems y la copia emitida.
- La migración `202612100001_estimates` se aplicó solo en bases descartables. `prisma migrate diff` no encontró diferencias con el esquema.
- No se probó con un navegador: el frontend de presupuestos queda a cargo de otra persona.

### Correcciones de la revisión de la PR #26

- El PDF lee el estado, la copia emitida y los datos actuales en una misma transacción `REPEATABLE READ`. Una prueba de integración envía el presupuesto entre las dos lecturas. Sin la corrección falla, porque el PDF sale marcado como Enviado con los datos actuales; con la corrección, el PDF es coherente con el Borrador.
- Una fila más alta que una página, con menos de 500 caracteres casi todos saltos de línea, ya no deja páginas sin encabezado: se repite cada vez que se abre una página durante la tabla, también cuando PDFKit la abre en mitad de un texto. Lo cubre una prueba unitaria nueva, que revisa el texto de cada página, y se verificó visualmente.
- Se corrigió el formato de `VERIFICATION.md` después del merge con `main`.
- `pnpm test` aprobó 81 pruebas del frontend y 32 del backend. `pnpm --filter backend test:data` aprobó 118 contra PostgreSQL descartable. Build, ESLint, Prettier y `git diff --check` pasaron.

## TS-37 · Tablero Kanban y ficha operativa · 9 de diciembre de 2026

- Pasaron `pnpm build`, `pnpm test` (81 pruebas de frontend y 24 de backend), ESLint, Prettier para los archivos modificados y `git diff --check`.
- Las pruebas de la ficha y el tablero usan respuestas HTTP simuladas y verifican diagnóstico, asignación, historial, reintentos de líneas, finalización, entrega y rechazo de cambios de estado sin mover la tarjeta.
- `pnpm --filter backend test:data` aprobó 107 pruebas con PostgreSQL 17.11 descartable. El selector devuelve solo mecánicos activos del taller autenticado y requiere permiso de asignación. Las tarjetas informan las transiciones permitidas por rol.
- Se revisaron el tablero y la ficha en Edge a 390 y 1440 px con una API ficticia. En los cuatro casos el contenido respetó el ancho de la ventana.

## TS-42 · Estados del presupuesto y órdenes de trabajo · 9 de diciembre de 2026

Solo backend, sobre la rama de TS-41 actualizada con sus correcciones de revisión y con TS-37. Entorno: Windows 11, Node.js 22.23.4, pnpm 10.26.2 y Docker Desktop con PostgreSQL 17.11 descartable.

- Pasaron `pnpm install --frozen-lockfile`, el chequeo de tipos del frontend, `pnpm build`, ESLint, Prettier, `prisma validate` y `git diff --check`.
- `pnpm test` aprobó 81 pruebas del frontend y 32 del backend.
- `pnpm --filter backend test:data` aprobó 125 pruebas contra PostgreSQL descartable. Las nuevas cubren:
  - aceptar y rechazar desde Enviado, con autor, fecha, motivo y versión aceptada; rechazos por estado, versión, vencimiento, permisos y otro taller, sin cambios en el presupuesto;
  - el PDF de un Aceptado, que sigue saliendo de la copia emitida;
  - la conversión de un presupuesto de contacto con cliente y vehículo nuevos, la reversión completa ante una patente repetida y el reintento que devuelve la misma OT;
  - seis conversiones simultáneas que crean una sola OT con el cliente y el vehículo del presupuesto;
  - el presupuesto desde una OT: datos copiados, observaciones desde el problema o el diagnóstico, edición que conserva cliente y vehículo, listado por OT, OT ajena o cancelada, y el rechazo de convertirlo en otra OT;
  - los CHECK y el trigger de PostgreSQL que protegen transiciones, decisiones y vínculos.
- Se ajustaron las pruebas existentes que comparan fichas completas, por los campos nuevos.
- Las migraciones `202612100002_estimate_statuses` y `202612100003_estimate_decisions` se aplicaron solo en bases descartables. `prisma migrate diff` no encontró diferencias con el esquema.
- No se probó con un navegador: el frontend queda a cargo de otra persona.

### Correcciones de la revisión de la PR #27

- El alta desde una OT bloquea la orden (`FOR UPDATE`) dentro de su transacción. Una prueba de integración cancela la OT con la fila bloqueada mientras llega el alta, que espera y responde 409 `WORK_ORDER_CLOSED` sin crear el presupuesto.
- `POST /accept` exige un entero JSON en `version`: `true`, `"1"`, `1.5` y `null` responden 400.
- Los UUID de cliente y vehículo en mayúsculas se aceptan al convertir y al editar un presupuesto creado desde una OT.
- Las pruebas nuevas fallan sin las correcciones (5 fallas) y pasan con ellas.
- `pnpm test` aprobó 81 pruebas del frontend y 32 del backend. `pnpm --filter backend test:data` aprobó 126 contra PostgreSQL descartable. Build, ESLint, Prettier y `git diff --check` pasaron.

## TS-39 · Recepción, fotos, cancelación y PDF de la OT · 9 de diciembre de 2026

- Pasaron `pnpm build`, ESLint, Prettier y `git diff --check`. `pnpm test` aprobó 86 pruebas de frontend y 32 de backend.
- Las pruebas de pantalla con respuestas HTTP simuladas cubren la reapertura de una recepción guardada, el reintento de una foto conservando el checklist sin guardar, la cancelación con motivo y su historial, y el reintento del PDF.
- `pnpm --filter backend test:data` aprobó 126 pruebas contra PostgreSQL 17.11 descartable. Incluye las rutas de recepción, fotos, cancelación y PDF, con el almacenamiento de fotos sustituido por memoria.
- En Edge se verificaron recepción, fotos, PDF y cancelación con una API simulada a 390 y 1440 px, sin desbordamiento horizontal. En escritorio también se confirmó la descarga del archivo y su apertura en otra pestaña.

### Arrastre de tarjetas en el Kanban

- Pasaron 91 pruebas de frontend. Las nuevas verifican que la tarjeta se mueve después de la respuesta de la API, que los destinos no permitidos se ignoran, que un rechazo conserva la columna y que finalizar, entregar y cancelar requieren confirmación.
- En Edge se verificaron el resaltado del destino y el cambio de columna con mouse a 1440 px y con entrada táctil emulada a 390 px. La prueba usó una API simulada.

### Modales de ingreso y de estado

- La compilación del frontend y sus 94 pruebas pasaron. Se verificaron el alta desde Lista con reintento y actualización de la vista, y el cambio de estado desde Tablero y Lista.
- Edge mostró los modales de ingreso y estado a 390 y 1440 px con una API simulada. Se verificaron el cierre con Escape, la devolución del foco al botón de origen y que el contenido quedara dentro del ancho del modal.

### Altas y acciones en las grillas de Clientes y Vehículos

- Pasaron 96 pruebas de frontend y 32 de backend. Se verificaron las altas en modal, las rutas de edición y el archivado con confirmación, reintento y consulta de fichas archivadas.
- Pasaron 127 pruebas de integración con PostgreSQL descartable. La nueva ruta para archivar vehículos respeta los permisos, rechaza accesos desde otro taller y conserva la titularidad y las órdenes del vehículo.
- En Edge se revisaron las dos grillas, los modales de alta y el archivado a 390 y 1440 px con una API simulada.

### Edición desde las grillas

- Pasaron la compilación del frontend y sus 96 pruebas. Las de Clientes y Vehículos verifican la carga de los datos actuales, el reintento de una consulta fallida y la actualización de la grilla después de editar en el modal.
- En Edge se guardaron cambios desde ambos modales a 390 y 1440 px con una API simulada. Se verificó que las grillas reflejaran los cambios y conservaran la búsqueda y el filtro.

### Tablero y lista de órdenes en móvil

- Pasaron la compilación del frontend y sus 96 pruebas. Las pruebas de órdenes verifican que se muestra una sola vista a la vez y que el cambio de estado se conserva al alternar entre Tablero y Lista.
- En Edge, con una API simulada, se verificaron ambas vistas y el modal de estado a 320, 390 y 1440 px. Se comprobó que «Sin órdenes» quede dentro de su columna y que ambas vistas se ajusten al ancho disponible.

### Correcciones de la revisión de la PR #28

- La compilación del frontend y sus 97 pruebas pasaron. Se verificó que el selector ofrezca solo la ficha activa cuando dos vehículos tienen la misma patente y que el enlace directo al ingreso de un vehículo archivado muestre el aviso.
- En Edge, con el frontend compilado y una API simulada, se comprobó a 320, 390 y 1440 px que se pueda abrir Lista desde Tablero y gestionar el estado desde allí. Ambas vistas se ajustaron al ancho disponible y el texto «Sin órdenes» quedó dentro de su recuadro.
- Pasaron 32 pruebas de backend y 127 de integración con PostgreSQL descartable. La prueba de archivado verifica que la API rechace un nuevo ingreso para la ficha archivada sin modificar su kilometraje ni su historial, y acepte el ingreso para la ficha activa con la misma patente.

## TS-43 · Versiones y vencimiento de presupuestos · 10 de diciembre de 2026

- Pasaron `pnpm build`, `pnpm lint` y `git diff --check` con Node 22.23.4 y pnpm 10.26.2. `pnpm test` aprobó 97 pruebas de frontend y 33 de backend.
- Pasaron 128 pruebas de integración contra PostgreSQL 17.11 descartable. Incluyen el historial de dos emisiones, el acceso con Recepción y los rechazos para Mecánico y otro taller, la reversión de una revisión inválida, las revisiones simultáneas, el PDF histórico, el vencimiento, la aceptación de la versión vigente y la conversión a OT.
- Se renderizó el PDF comercial con Poppler y se comparó con la sección 09 de Figma. Se revisaron el A4 de referencia, un documento de tres páginas con encabezados repetidos y el importe máximo sin cortes.
- La migración `202612100004_estimate_revisions` se aplicó únicamente a bases descartables durante esta verificación.

## TS-44 · Listado, edición, PDF y WhatsApp de presupuestos · 10 de diciembre de 2026

- Pasaron `pnpm build`, ESLint, Prettier y `git diff --check`. `pnpm test` aprobó 106 pruebas del frontend y 33 del backend.
- Las pruebas de frontend con respuestas HTTP simuladas verifican la navegación desde el menú, la búsqueda por patente, el alta con cliente registrado o contacto, la edición y remoción de ítems, el reintento de un guardado parcial, la descarga tras un error y el cambio de estado solo mediante **Marcar como enviado**. También verifican los permisos y el enlace de WhatsApp con número válido, faltante o inválido.
- Se compararon las seis pantallas del frontend compilado con Figma en Chromium a 1440 y 390 px. A 320 px también se verificó que el contenido entre en el ancho disponible. La prueba usó una API simulada, descargó un PDF generado por la plantilla del backend y comprobó el mensaje y el número del enlace sin abrir una conversación real.

## TS-45 · Respuestas de presupuestos y flujo con OT · 10 de diciembre de 2026

- Pasaron `pnpm build`, ESLint, Prettier y `git diff --check`. `pnpm test` aprobó 114 pruebas de frontend y 33 de backend.
- Las pruebas de pantalla con API simulada cubren la confirmación de emisión, el reintento de una acción fallida, la aceptación con versión vigente, el rechazo con motivo y la conversión con datos fijos o por completar. También verifican el alta de borrador desde una OT abierta, los permisos y la navegación entre las fichas vinculadas.
- Se revisaron los recorridos de Figma en Chromium a 1440 y 390 px. A 320 px se comprobó que no haya desbordamiento horizontal. Las acciones se ejecutaron contra respuestas HTTP simuladas.

## TS-46 · Historial de versiones y fechas de presupuestos · 10 de diciembre de 2026

- Pasaron `pnpm build`, ESLint, Prettier y `git diff --check`. `pnpm test` aprobó 120 pruebas de frontend y 33 de backend.
- Las pruebas de pantalla con API simulada verifican la consulta en solo lectura y la descarga del PDF de una versión anterior, los indicadores de versión vigente y aceptada, las fechas guardadas y la actualización del vencimiento en borrador. También cubren la emisión de una revisión con cabecera e ítems en un solo pedido y la conservación de cambios ante un conflicto de versión.
- Se revisaron la ficha, el historial y el editor en Chromium a 1440 y 390 px y se comprobó que no desborden a 320 px. Se descargó el PDF histórico y se comprobó que la ficha muestre la nueva vigencia al volver de la emisión. La verificación usó respuestas HTTP simuladas.

### Correcciones del PDF, WhatsApp y navegación

- Pasaron `pnpm build`, ESLint, Prettier y `git diff --check`. `pnpm test` aprobó 122 pruebas de frontend y 33 de backend.
- Se renderizó el PDF con los tres tipos de concepto y se revisaron la repetición del encabezado en un presupuesto de varias páginas y la alineación del importe máximo.
- En Chromium, a 320, 390 y 1440 px, se comprobó el regreso desde el editor al listado y el recorrido desde la vista previa hasta la pantalla de compartir. Con la API simulada se verificó que el navegador reciba el PDF de la versión emitida y el mensaje en una sola acción de compartir. El selector del sistema y WhatsApp quedaron fuera de la simulación.

## TS-59 y TS-60 · Historial, búsqueda, filtros de OT y auditoría · 10 de diciembre de 2026

- Pasaron `pnpm build`, `pnpm lint`, `pnpm format:check`, `pnpm --filter frontend typecheck` y `git diff --check` con Node 22.23.4 y pnpm 10.26.2. `pnpm test` aprobó 128 pruebas de frontend y 34 de backend.
- `pnpm --filter backend test:data` aprobó 135 pruebas de integración contra PostgreSQL descartable. `history-search.test.cjs` cubre el historial del vehículo y del cliente tras un cambio de titular, el alcance del Mecánico, la categoría restringida, los filtros por día en hora argentina, la búsqueda con dos talleres, la auditoría revertida con su operación, el trigger de solo agregar y los permisos. La migración `202612100005_audit_events` se aplicó solo a esas bases descartables.
- Con Node 26 del anfitrión fallan 41 pruebas de frontend que navegan entre pantallas, también de módulos que no cambiaron, porque `react-router` construye un `Request` con el `AbortSignal` de jsdom. Con la versión fijada del proyecto pasan todas.
- Las pruebas de pantalla con API simulada verifican el historial de reparaciones y del cliente con número, estado y enlace, la categoría restringida, el autor de cada cambio de estado, la combinación y el borrado de filtros, el rango invertido, el selector de mecánicos solo para quien puede asignar y la búsqueda desde Inicio con tipos, filtro por tipo, sin coincidencias, error con reintento y búsqueda demasiado corta.
- Se revisaron **Buscar en el taller**, los filtros del tablero, el historial del vehículo y el del cliente en el navegador a 1440, 390 y 320 px, con el frontend de desarrollo y una API simulada. A 320 px no hay desbordamiento horizontal. La revisión corrigió el margen superior de la búsqueda en móvil, el corte de «Vehículo» en la columna Tipo y el resaltado de **Menú** junto a **Buscar**.

### Revisión en Chrome con el entorno Docker

- Se levantó el entorno con Docker Compose y una base local nueva, con datos ficticios de dos talleres, y se recorrieron Inicio, Buscar, Órdenes, la ficha y el historial de una OT, Clientes, Vehículos y Presupuestos con Dueña y Mecánico.
- Se corrigieron: el foco del buscador de Inicio, que no incluía el ícono, y el historial de autocompletado del navegador en los buscadores; la búsqueda de clientes que distinguía tildes (`sofia` no encontraba «Sofía»); las letras que se perdían al tipear rápido en los buscadores de Clientes, Vehículos y Presupuestos; el ancho de **Buscar en el taller**, limitado a 760 px, y su barra superior; la falta de las OT de un cliente o una patente en la búsqueda global; la búsqueda por marca o modelo; la patente sin formato y el formato de fecha en el historial del cliente; y la patente y el nombre de las grillas de Vehículos y Clientes, que no se veían como enlaces.
- Después de las correcciones pasaron `pnpm test` (129 de frontend y 34 de backend) y `pnpm --filter backend test:data` (135 de integración). En celular (390 px) se revisaron Buscar y Vehículos con el navegador integrado: Chrome no permitió achicar la ventana.

## Comprobantes y ajustes de cobros (TS-50) — 10 de diciembre de 2026

Alcance: COB-07 y COB-08 en la ficha de la OT (frontend). Entorno local: Windows, Node.js 26.13.0 (los Dockerfiles usan 22.23.4), pnpm 10.26.2.

| Comprobación                 | Resultado y evidencia                                                                                                                                                                                                                                                         |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tipos                        | `pnpm --filter frontend typecheck` aprobado.                                                                                                                                                                                                                                  |
| Pruebas de TS-50             | `vitest run src/features/work-orders --maxWorkers=1`: 37/37 aprobadas, incluidas comprobante con reintento y sin acciones para recepción, devolución con revisión y reintento con el mismo `operationId`, y direcciones de corrección.                                        |
| Suite completa del frontend  | **No verde en Node 26**: 9 fallos en la última corrida. Uno (`Ver comprobante`) pasó aislado y por archivo, por lo que se atribuye a timeouts por carga. Los otros 8 están en `estimates` (presupuestos), fuera del alcance de TS-50 y no investigados.                       |
| Entorno de pruebas           | Con Node 26, `jsdom` y `Request` nativo rechazaban el `AbortSignal` al navegar (45 y luego 42 fallos). Se agregó un parche en `frontend/src/test-setup.ts` que descarta el `signal` de jsdom en tests; bajó a 9 fallos. Con Node 22 se había visto 8 fallos antes del parche. |
| Contrato con la API de TS-49 | **Pendiente**: no se contrastó contra el backend ni contra una API real. Las pruebas usan respuestas simuladas.                                                                                                                                                               |
| Formato                      | `git diff --check` sin observaciones.                                                                                                                                                                                                                                         |

## TS-51 · Catálogo de productos y stock bajo · 11 de diciembre de 2026

- Con Node 22.23.4 y pnpm 10.26.2 pasaron `pnpm build`, `pnpm lint`, `pnpm format:check` y `git diff --check`. Pasaron 136 pruebas de frontend y 34 de backend.
- Pasaron 145 pruebas de integración con PostgreSQL 17.11 descartable. La API de productos se verificó con dos talleres, búsqueda por código, nombre y categoría, alta simultánea con el mismo código, validación exacta de importes y cantidades, permisos y auditoría de precios.
- La consulta de stock bajo se verificó por debajo, en el límite y por encima del mínimo. La prueba actualizó el mínimo vía HTTP y escribió la existencia directamente con Prisma para simular el saldo que actualizará la tarea de Movimientos de stock.
- La migración `202612110001_products` se aplicó solo en las bases descartables de integración.

## TS-53 · Movimientos de stock y consumos de OT · 11 de diciembre de 2026

- Con Node 22.23.4 y pnpm 10.26.2 pasaron `pnpm build`, `pnpm test`, ESLint, Prettier y `git diff --check`. Pasaron 136 pruebas de frontend y 34 de backend.
- Pasaron 151 pruebas de integración con PostgreSQL 17.11 descartable. Las pruebas de TS-53 cubren permisos, aislamiento entre talleres, entradas y ajustes con reintentos, stock bajo después de un movimiento, consumos concurrentes de dos OT, reintentos simultáneos de una línea y autorización de stock negativo.
- Un error forzado en la inserción del movimiento verificó que PostgreSQL revierte la existencia, la línea y la asignación del mecánico. También se verificó el historial paginado y que dos devoluciones concurrentes no superen la salida original, incluso después de anular la línea y cerrar la OT.
- La migración `202612110002_stock_movements` se aplicó solo en las bases descartables de integración.

## TS-52 · Catálogo de productos y PDF de liquidación y cobro · 11 de diciembre de 2026

- Pasaron `pnpm build`, `pnpm test`, lint, formato y `git diff --check`. Pasaron 139 pruebas de frontend, 34 de backend y 151 de integración con PostgreSQL descartable.
- Se verificaron listado, ficha y alta en Chromium a 1440, 390 y 320 px, con una API simulada. A 1440 px se midieron 1140 px para la tabla y 410 px para el buscador. A 390 px se midieron 358 px para las tarjetas y el buscador. A 320 px se verificó el ancho sin desbordamiento.
- Las pruebas de pantalla cubren la búsqueda por código, nombre y categoría, una búsqueda vacía, el error con reintento, la conservación de los campos tras un alta rechazada, los permisos y el filtro de stock bajo. Los cuatro iconos de navegación del escritorio coinciden con los SVG de Figma.
- Se renderizaron un pago final, un anticipo y una liquidación de cuatro páginas para inspeccionar el A4 de Figma, el detalle, el resumen y la repetición del encabezado de tabla. La integración HTTP comprobó acceso privado, importes, folio, saldo y la descarga de un anticipo anterior a la liquidación.

### Acceso al panel de liquidaciones y cobros

- Pasaron la compilación, 143 pruebas de frontend y 152 pruebas de integración con PostgreSQL descartable. Se verificó el acceso de Recepción con el panel vacío, la búsqueda de órdenes aptas para anticipos antes del primer pago, el filtro por medio, el saldo de una orden liquidada y el aislamiento entre talleres.
- En Chromium a 1440, 390 y 320 px se recorrieron el acceso desde el menú, el listado con y sin órdenes y la carga de un anticipo desde el panel. La verificación de pantalla usó una API simulada.

### Alta y edición de productos en modal

- Pasaron las cuatro pruebas de pantalla de Productos y stock y las 153 pruebas de integración en PostgreSQL descartable. Se verificó que el alta conserve el filtro al cerrar el modal, que los errores conserven los datos y que la edición actualice la ficha, respete el aislamiento, conserve la existencia y audite solo los precios modificados.
- En Chromium se verificaron apertura, cierre, precarga y desplazamiento de los modales a 1440, 390 y 320 px con respuestas simuladas. Se reconstruyó la API local y se comprobó que la ruta de edición exige sesión.

## TS-54 · Movimientos de stock en productos y órdenes · 12 de diciembre de 2026

- Pasaron la compilación, el chequeo de tipos, ESLint, Prettier, `git diff --check` y 147 pruebas de frontend.
- Las pruebas de pantalla verifican la entrada y el ajuste con saldo confirmado, el motivo obligatorio, los cuatro tipos del historial, la selección de catálogo conservada ante stock insuficiente, el reintento con el mismo UUID y la devolución del remanente de una línea anulada en una OT cerrada.
- En Chromium se recorrieron entrada, historial, consumo y devolución a 1440, 390 y 320 px con respuestas de API simuladas.
- Pasaron las 153 pruebas de integración HTTP con PostgreSQL descartable. Incluyen los contratos de movimientos de TS-53 con concurrencia y aislamiento entre talleres.

## TS-55 · API del dashboard · 12 de diciembre de 2026

- Con Node 22.23.4 y pnpm 10.26.2 pasaron `pnpm --filter frontend typecheck`, `pnpm build`, ESLint, Prettier y `git diff --check`.
- Pasaron 147 pruebas de frontend y 34 de backend. La prueba HTTP de salud requirió repetir la suite de backend con acceso a loopback.
- Pasaron 159 pruebas con PostgreSQL 17.11 descartable. La cobertura del dashboard verifica dos talleres con datos distintos, permisos por consulta, vehículos únicos con varias OT, agrupación por estado, entregas, saldos con ajustes, presupuestos enviados con vigencia vencida, stock mínimo y respuestas vacías.

### Frontend de Inicio

- Pasaron `pnpm build`, `pnpm test` (150 pruebas de frontend y 34 de backend), ESLint, Prettier y `git diff --check`.
- Las pruebas de pantalla cubren los seis indicadores, los enlaces a las fichas, la suma de saldos de más de una página, los permisos de Mecánico y el reintento independiente de una consulta fallida.
- En Chromium, con respuestas de API simuladas, se verificó la grilla, la navegación a OT y presupuestos y la ausencia de desbordamiento a 1440, 390 y 320 px. Los cuatro SVG de la barra lateral coincidieron con los exportados del frame de Inicio de escritorio.

## TS-62 · Agenda, disponibilidad y gestión de turnos (EP-11)

- Node.js 22.23.4 y pnpm 10.26.2. Pasaron las 34 pruebas de `pnpm --filter backend test` con acceso al servidor HTTP local.
- `pnpm --filter backend test:data` pasó 168 pruebas con PostgreSQL 17 descartable. Se comprobó la instalación vacía, la actualización con datos, la conservación de un turno existente al incorporar el vínculo con OT y el rechazo de una relación cruzada en la base.
- Nuevo ingreso devolvió una sola OT ante dos confirmaciones simultáneas y un reintento. Un fallo inducido al registrar el evento final revirtió la orden, el kilometraje y la numeración. Se verificaron el ingreso habitual, los cambios de titular, las fichas archivadas y el rechazo de turnos ajenos, cancelados o ausentes.
- Las pruebas HTTP de agenda cubrieron roles, aislamiento entre talleres, fichas archivadas, disponibilidad y franjas consecutivas, dos reservas simultáneas para el último cupo, reprogramación fallida, historial, cancelación y ausencia.

## TS-64 · Calendario, reserva y horarios (EP-11)

- Pasaron `pnpm --filter frontend build`, incluido el chequeo de tipos, `pnpm --filter frontend test` (155 pruebas) y `pnpm lint`. Vite advirtió que el paquete principal supera 500 kB minificado.
- Las cinco pruebas nuevas cubren el día argentino, navegación semanal y diaria, reserva con actualización de disponibilidad y conflicto de cupo, validación y guardado de franjas y acceso restringido a Configuración.
- En Chrome con zona Asia/Tokyo y API simulada se revisaron Agenda, Nuevo turno y Horarios y cupos a 320, 390, 900 y 1440 px. A 900 px la grilla semanal tiene desplazamiento horizontal interno.

## TS-65 · Detalle, cambios e ingreso desde Agenda (EP-11)

- Pasaron `pnpm --filter frontend test` (159 pruebas), `pnpm --filter frontend typecheck`, las compilaciones de frontend y backend y `pnpm lint`. Vite informó que el paquete principal supera los 500 kB minificado.
- Cuatro pruebas de interfaz cubren el conflicto al reprogramar, el motivo obligatorio y el historial de cancelación, la habilitación de ausencia al finalizar la franja en hora argentina y el cierre y confirmación del ingreso con fichas precargadas.
- En Chrome a 1440 y 390 px, con el frontend compilado, NestJS y PostgreSQL 17 descartable, se verificó el recorrido de Recepción con dos turnos por tamaño. Se editó y reprogramó el primero, se canceló el segundo y se comprobó en la API la disponibilidad de su franja. Se cerró Nuevo ingreso, se volvió a abrir, se confirmó y se accedió a la OT vinculada.

### TS-65 · Turnos sin fichas previas

- Pasaron 160 pruebas de frontend, 34 de backend y 170 de integración con PostgreSQL descartable. También pasaron el control de tipos del frontend y el lint.
- En Chrome a 390 y 1440 px se reservó sin fichas, se vinculó primero el cliente y después su vehículo y se completó el recorrido de reprogramación, cancelación del segundo turno e ingreso con acceso a la OT.
- Se aplicó `202612130001_provisional_appointments` sobre la base local con las migraciones anteriores. Tras reiniciar la API, `/api/health` informó que la aplicación y la base estaban disponibles.

### TS-65 · Duración en horas y precarga del vehículo

- Pasaron 161 pruebas de frontend y 170 de integración con PostgreSQL, la compilación, el control de tipos y el lint. Se verificó la conversión de media hora para disponibilidad y reserva, la precarga de marca, modelo y patente y el reconocimiento de una patente en una descripción anterior.
- Se aplicó `202612130002_appointment_vehicle_fields` en el entorno local. La API y la base respondieron correctamente después del reinicio.

### TS-65 · Campos únicos de Cliente y Vehículo

- Pasaron las 161 pruebas del frontend, la compilación con control de tipos y el lint.
- Chrome a 390 y 1440 px mostró Fecha y Duración con la misma coordenada vertical en cada ancho. Con PostgreSQL descartable se verificó la reserva con texto libre, la precarga de Toyota Etios y su patente, la selección de fichas existentes y la confirmación de la OT.

## TS-67 · Órdenes de trabajo · 14 de diciembre de 2026

- Node 22.23.4 y pnpm 10.26.2. Compilaciones de frontend y backend correctas. Vite advierte que el paquete principal minificado supera 500 kB.
- Frontend con Vitest, 175 pruebas aprobadas al repetir la suite completa. En la primera ejecución final falló la prueba de Agenda que busca el horario de las 09:00 después de actualizar los cupos. Backend con node:test, 35 aprobadas. Se probaron las 32 combinaciones de etapas intermedias.
- `pnpm --filter backend test:data` pasó 172 pruebas con PostgreSQL descartable en Docker. Incluye migraciones, aislamiento por taller y mecánico, edición concurrente, búsqueda, indicadores, historial y contenido del PDF.
- Chromium con respuestas simuladas en 320, 390, 1024, 1280 y 1440 px. Tablero con filtros abiertos, lista, ficha y configuración sin desborde horizontal del documento. En la revisión posterior del tablero se verificaron los estados activos y cerrados a 320, 390 y 899 px en una columna sin desplazamiento lateral, y a 900 y 1280 px en fila.
- La prueba visual y la integración con PostgreSQL se realizaron por separado. Las migraciones de esta verificación se aplicaron solo en la base descartable.

## TS-57 · Configuración del taller en documentos y numeración · 13 de diciembre de 2026

- Entorno: Windows y Node.js 26.13.0, sin pnpm en el anfitrión. Se usaron los binarios instalados del backend: `prisma generate` y `tsc -p tsconfig.json` compilaron sin errores. Para TS-57 no se ejecutaron `pnpm build` ni las pruebas de frontend, porque el cambio es solo de backend.
- `node --test test/*.test.cjs` aprobó 38 pruebas, entre ellas 4 nuevas del comprobante interno: datos comerciales, logo, emisión sin logo o con logo ilegible y un texto para documentos de 1000 caracteres.
- `node scripts/test-data.cjs`, con PostgreSQL 17.11 descartable, aprobó 168 de 169 pruebas. La que falló fue la nueva de TS-57, porque tenía un CUIT inválido. Después de corregirla, el archivo `workshop-documents.test.cjs` se ejecutó solo contra otra base descartable y aprobó sus 6 pruebas. Con dos talleres configurados de forma distinta verifica:
  - Prefijos y correlativos de OT y presupuestos.
  - Altas simultáneas sin números repetidos.
  - Condiciones predeterminadas en presupuestos nuevos.
  - Datos comerciales, texto para documentos y logo en el PDF de la OT, el presupuesto y el comprobante de cada taller, sin datos del otro taller.
  - Al cambiar la configuración, lo ya emitido conserva su número y sus condiciones.
- Prettier sobre los archivos modificados y `git diff --check` aprobados.
- 14 de diciembre de 2026: con Docker Desktop disponible, se volvió a compilar con `tsc -p tsconfig.json` y se ejecutó `node scripts/test-data.cjs` (PostgreSQL 17.11 descartable) con la corrección del CUIT: 174 de 174 pruebas aprobadas, incluidas las de TS-57. El total es mayor que el de la corrida anterior porque el fallo inicial impedía crear los talleres y sus subpruebas no llegaban a ejecutarse. `node --test test/*.test.cjs` volvió a aprobar 38 pruebas.
- Revisión visual (14 de diciembre de 2026), con Docker Compose local y Chrome, en el taller ficticio Taller Norte: se cargaron CUIT, email, texto para documentos y un logo rectangular de prueba desde Configuración, y se registró un anticipo de $ 25.000 en OT-0003. El comprobante A4 muestra el logo ajustado al cuadro sin deformarse, el nombre, el CUIT con formato, el domicilio, la localidad, el teléfono y el email debajo del nombre, la línea divisoria desplazada sin solaparse y el texto para documentos al final, antes del pie. Ocupa una sola página.
- Integración con `main` (TS-64, TS-65 y TS-67), 14 de diciembre de 2026: se combinaron los datos comerciales del taller con la configuración de órdenes de TS-67 en la consulta y el tipo del comprobante. La fixture de `payment-receipt.test.cjs` incorpora `workshop.orderSettings`. `tsc -p tsconfig.json` compiló, `node --test test/*.test.cjs` aprobó 39 pruebas y `node scripts/test-data.cjs`, con PostgreSQL 17.11 descartable, aprobó 178. Se aplicaron las cuatro migraciones nuevas de `main` a la base local de Compose y, en Chrome, el mismo comprobante de OT-0003 mostró el checklist de recepción y el control general de TS-67 junto con el encabezado y el texto para documentos de TS-57, en una sola página.

## TS-70 · Edición de órdenes de trabajo · 14 de diciembre de 2026

- Pasaron lint, typecheck de frontend, compilaciones de frontend y backend, Prettier sobre los archivos de código modificados y `git diff --check`. Vite advierte que el paquete principal supera 500 kB minificado.
- Pasaron 182 pruebas de frontend y 39 de backend. La interfaz cubre tablero, lista, ficha, permisos, historial, búsqueda por titular, fechas, cancelación y conservación del borrador.
- Pasaron 180 pruebas de integración con PostgreSQL descartable en Docker. Se verificaron migraciones, concurrencia, acceso entre talleres, auditoría, PDF, titularidad, anticipos, controles, kilometraje y restricciones por estado. La primera ejecución detectó que los datos de prueba leían columnas nuevas antes de migrar los esquemas antiguos. Se acotó la selección a su identificador y se repitió la suite.
- En Chromium con API simulada se abrió el editor desde la ficha y se guardó una corrección en 320, 390 y 1280 px sin desbordamiento horizontal. No se migró la base de desarrollo.

### TS-70 · Integración con main y ajustes del 15 de diciembre de 2026

- Pasaron 188 pruebas de frontend, 39 de backend y 182 de integración con PostgreSQL descartable. También pasaron las compilaciones, el chequeo de tipos del frontend y lint.
- Se verificó que el dueño activo pueda asignarse como responsable, que Recepción pueda elegirlo y que el filtro lo encuentre. La API rechaza responsables de otros talleres.
- En Chromium con API simulada se comprobaron los enlaces de descarga de presupuesto y comprobante en 320, 390 y 1280 px. La pestaña PDF y el acceso rápido usan los documentos comerciales vinculados a la OT.

### TS-69 · Presupuestos en móvil y escritorio · 15 de diciembre de 2026

- Pasaron el chequeo de tipos y la compilación del frontend, las 196 pruebas de Vitest, ESLint en los archivos TypeScript modificados y `git diff --check`. Vite advirtió sobre paquetes de más de 500 kB minificados.
- En Chromium con API simulada se revisaron listado, ficha, alta, edición, WhatsApp y vista de PDF en 320, 390, 900, 1024 y 1440 px sin desbordamiento horizontal. En 390 y 1440 px se comprobó que cancelar la salida conserva los cambios, que al volver desde la ficha se recuperan la búsqueda y la vigencia y que se pueden limpiar los filtros.
- No se probó con una API real ni se enviaron mensajes.
- Tras corregir la precarga del teléfono, pasaron las 198 pruebas de frontend, la compilación y ESLint de Presupuestos. Se cubrieron contactos con y sin teléfono, formatos inválidos y cambios temporales del número de un cliente registrado.
- Precio unitario en ARS. Pasaron las 199 pruebas de frontend, el build y ESLint de Presupuestos. En Chromium con API simulada se probó el ingreso con coma y punto decimal, el completado de centavos al salir y el borrado de dígitos a 390 y 1440 px.
- Respuesta del cliente. Con un presupuesto aceptado simulado en Chromium, la confirmación y PDF y envío quedaron alineados a 900 y 1440 px. A 320 y 390 px el envío quedó entre la confirmación y la cotización comercial, sin desbordamiento horizontal.
- WhatsApp y navegación. Pasaron 200 pruebas del frontend, la compilación y ESLint de los archivos afectados. En Chromium con datos simulados se verificó el aviso con teléfono incompleto y el regreso desde la ficha a 390, 900 y 1440 px. El listado solo mostró el regreso al menú a 390 px. En escritorio, /mas redirigió a Inicio.

### TS-69 · Vehículo, conversión y presupuesto comercial

- Pasaron las compilaciones, el chequeo de tipos, ESLint sobre los archivos de código modificados, 203 pruebas del frontend, 40 del backend y 182 de integración con PostgreSQL descartable. La prueba de documentos de dos talleres comprueba por separado teléfono y email para cubrir las etiquetas nuevas.
- Se verificaron la normalización, la exclusión de una patente manual junto con una ficha registrada, la copia emitida y la protección de la patente. Se renderizó un PDF con datos ficticios y se revisaron las etiquetas, el día argentino de emisión y la vigencia.
- En Chromium con API simulada se comprobó la carga de la patente y la precarga del vehículo al convertir en OT en 320, 390, 900 y 1440 px.
- En Compose local se aplicó la única migración pendiente, `202612150001_estimate_vehicle_plate`, y se recreó el servicio api. Tras el arranque, Prisma informó el esquema actualizado y el frontend obtuvo 200 con base disponible desde /api/health.

### TS-69 · Marca, modelo, patente y año opcionales

- Pasaron 204 pruebas del frontend, 40 del backend y 183 de integración con PostgreSQL descartable. Se verificaron el alta sin vehículo, la carga independiente de cada campo, la selección de una ficha, la conservación de las versiones emitidas, el PDF y la conversión a OT. También pasaron las compilaciones, TypeScript, ESLint de los cambios y `git diff --check`.
- En Chromium con API simulada se comprobaron cuatro filas a 320 y 390 px y dos filas a 900 y 1440 px. Marca, modelo, patente y año se precargaron en los campos correspondientes de la OT.
- Se aplicó en Compose local la migración `202612150002_estimate_vehicle_fields`. Tras actualizar la API, Prisma confirmó las 35 migraciones al día y el frontend obtuvo 200 de salud con la base disponible.

### TS-69 · Visor móvil de presupuestos

- Pasaron la compilación del frontend con TypeScript, las 206 pruebas de Vitest, ESLint de Presupuestos y `git diff --check`. Se reconstruyó y actualizó el contenedor local del frontend.
- Chromium con emulación táctil y API simulada mostró PDFs reales de una y cinco páginas generados con datos ficticios. Se verificaron el gesto de dos dedos al 200 %, los controles de zoom, el desplazamiento hasta la página 5, la descarga idéntica sin otra consulta, la navegación a WhatsApp y el regreso a la ficha. Un PDF inválido mostró la opción de abrirlo en otra pestaña. En escritorio se comprobó el visor nativo.
- Se probaron el frontend local y los archivos de la compilación de producción. No se usaron teléfonos físicos ni se enviaron mensajes.

### TS-69 · Aviso de conversión a OT

- Pasaron la compilación, ESLint de los archivos modificados y las 206 pruebas del frontend. La prueba de conversión con API simulada verifica el aviso al completar la operación y dos regresos desde la OT sin repetirlo, con el vínculo visible en ambas visitas.

## TS-72 · Acciones de borradores en Presupuestos

- Pasaron el control de tipos del frontend, `pnpm build`, `pnpm lint`, `pnpm test` (208 de frontend y 40 de backend) y `git diff --check`.
- `pnpm --filter backend test:data` pasó 185 pruebas con PostgreSQL descartable. Se verificaron permisos, aislamiento entre talleres, conservación de número y conceptos, autor de la baja, exclusión del historial y de consultas por OT, desbloqueo de la OT y concurrencia entre envío y eliminación.
- Chrome con API simulada a 1440, 900, 390 y 320 px. Se comprobó el acceso directo al editor, el regreso con búsqueda, la confirmación y el aviso de eliminación sin abrir la ficha. Sin desbordamiento horizontal. El cesto midió 40 × 40 px en escritorio y 44 × 44 px en móvil.
- PostgreSQL local pasó de 35 a 36 migraciones mediante `prisma migrate deploy`. Se aplicó únicamente `202612150003_estimate_soft_delete` y `prisma migrate status` confirmó la base al día. Se conservaron los datos y el volumen.

### TS-72 · Paginación de Presupuestos

- Pasaron typecheck, build, lint y las 210 pruebas de frontend y 40 de backend. Se cubrió el regreso desde la ficha y desde edición, el cambio de cantidad y la eliminación del único borrador de la última página.
- Pasaron 186 pruebas de integración en PostgreSQL descartable. Con 501 presupuestos se verificaron el orden estable, los totales por taller, las vigencias, las búsquedas por nombre y patente y el ajuste de páginas fuera de rango.
- En Chrome con 248 registros simulados se verificaron la navegación y la ausencia de desbordamiento horizontal a 320, 390, 900 y 1440 px, con selector de cantidad solo en escritorio. Se reconstruyó la imagen local de la API.

### TS-72 · Identidad de TS Garage

- Build de frontend con typecheck, lint y 212 pruebas de frontend aprobadas al repetir la suite. En la primera ejecución falló la búsqueda del enlace «Ver agenda» en Configuración. Pasó sin cambios al repetir.
- Chrome con API simulada sobre el compilado local a 320, 390 y 1440 px. Se comprobó la carga del logo en ingreso, registro, recuperación, sesión vencida y navegación interna, sin desbordamiento horizontal. El favicon y el enlace de iOS apuntan al PNG compilado. No se probó la instalación en un dispositivo iOS.

## TS-73 · Activas e Historial de órdenes

- Node 22.23.4 y pnpm 10.26.2. Pasaron las 214 pruebas de frontend y las 42 de backend de `pnpm test`. La prueba HTTP de salud necesitó acceso al puerto local.
- `pnpm --filter backend test:data` pasó 187 pruebas en PostgreSQL descartable. Se generaron 20.000 cierres y 45 activas de prueba, con 44 órdenes en un mismo estado. Se comprobó la distribución en dos páginas, búsqueda antigua, cierre a ambos lados de la medianoche argentina, roles y aislamiento. El caso de Dashboard con una entrega parcialmente cobrada verifica también Activas, Historial y Cobros pendientes.
- En Chrome con Vite y respuestas simuladas se revisaron tablero, lista, historial y período personalizado a 1440, 375 y 320 px. El ancho del documento coincidió con el de la ventana. Las listas mostraron 10 filas y el selector de escritorio permitió pasar a 50. La prueba de volumen se ejecutó por API, sin cargar la base de desarrollo.
- Nuevo ingreso. La prueba del modal verifica que el combustible elegido se conserve al reintentar y que cerrar el snackbar quite el enlace sin dejar un mensaje fijo. La integración comprueba que la ficha recupere el nivel, autor y fecha, que se rechacen niveles inválidos y que omitir el dato no registre controles. Se reconstruyó la API local y se verificó la salud de PostgreSQL a través de Vite.

## TS-71 · Liquidaciones y cobros (EP-06)

- Node 22.23.4 y pnpm 10.26.2. Compilación y typecheck correctos. Pasaron 219 pruebas de frontend con Vitest y 42 de backend con Node. La suite completa se ejecutó con permiso para el puerto HTTP local.
- Las 190 pruebas de integración de `pnpm --filter backend test:data` pasaron con PostgreSQL descartable. Se comprobaron el aislamiento entre talleres, el neto diario con devoluciones, el corte de medianoche en Argentina y el resumen sin coincidencias o fuera de página.
- Con Vite y respuestas simuladas se verificaron filtros y tarjetas, la vista previa con cantidad fraccionaria, el descuento de anticipos, el importe precargado y el regreso al listado. El listado no desbordó a 320, 390, 768, 900, 1150 y 1366 px. A 1024 px con barra lateral se comprobó la corrección de acciones recortadas mediante tarjetas en dos columnas.
- Se recompiló la API local en Compose y `GET /api/health` respondió con API y base disponibles. No se registraron movimientos en el taller local.
- Se verificó el flujo manual sin ítems desde el listado con respuestas simuladas y en la API con PostgreSQL descartable. Las pruebas incluyen anticipos, crédito, reintentos concurrentes, comprobante PDF, rechazo si hay ítems activos y conservación del estado entregado.
- Se aplicó en Compose local la migración aditiva `202612160001_manual_settlement`. Luego se aplicó `202612160002_settlement_supplements` y se verificó la nueva consulta del listado en modo lectura. La OT en reparación admite cobros y la cancelada los bloquea.
- En PostgreSQL descartable se cobró una OT ingresada, se emitió una complementaria con reintentos concurrentes y se cobró la diferencia. Se comparó el texto del comprobante anterior y se verificaron la búsqueda por número, los indicadores, el aislamiento entre talleres y las restricciones de cancelación.
- En navegador con datos ficticios se revisaron los cuatro indicadores y los estados en escritorio y móvil. En el formulario de complementaria se comprobó que sumar $30.000,50 sobre $250.000 ya cobrados deja $30.000,50 pendientes. Las pruebas de frontend verifican el reintento con el mismo identificador y la selección del saldo actualizado.
- TS-71 unifica las acciones de cobro. A 390 y 1366 px, con datos ficticios, se verificaron los dos botones de 44 px de alto y el formulario parcial sin desborde horizontal. Vitest cubre anticipos sin total, saldo después del pago y envío conjunto. PostgreSQL descartable verifica reintentos y reversión de la liquidación si falla el cobro.

### TS-71 · Registro unificado y comprobantes (16/12/2026)

- Se conservó el trabajo previo en TS-71. Instalación congelada sin descargas con pnpm 10.26.2, typecheck del frontend, lint, build y `git diff --check` correctos. Vite advierte por tamaño de paquete.
- `pnpm test` pasó con 220 pruebas de frontend y 43 de backend. La prueba HTTP de salud requirió habilitar la escucha local. El test de WhatsApp verifica el enlace y la solicitud del PDF con checklist, sin enviar mensajes.
- `pnpm --filter backend test:data` pasó con 191 pruebas en PostgreSQL descartable. Se verificó la reversión ante un total incorrecto, el reintento simultáneo, la independencia del estado operativo, el aislamiento entre talleres y la versión del control al reimprimir.
- Se aplicó únicamente `202612160003_payment_receipts` en Compose local y se recreó la API. Se revisaron dos comprobantes existentes en Chrome y el formulario en escritorio. Con zoom al 400 % se verificó la navegación móvil y la presencia de ambos medios y de la confirmación. No se registraron cobros manuales ni se probó el envío real o el teclado de un teléfono físico.

- Ajuste de interfaz de TS-71. Se verificaron en Vitest la ficha precargada de solo lectura, el resumen y la vista del mensaje antes de abrir WhatsApp. Pasaron las 220 pruebas de frontend, typecheck, build, lint y `git diff --check`. Esta iteración no se revisó visualmente en Chrome.

### TS-71 · Por cobrar, Historial y conceptos de liquidación

- Pasaron typecheck de frontend, lint, build, `pnpm test` (221 pruebas de frontend y 43 de backend) y `git diff --check`. Vite advirtió sobre archivos de más de 500 kB tras minificar.
- Pasaron 192 pruebas con `pnpm --filter backend test:data` sobre PostgreSQL descartable. Se comprobó la clasificación por saldo, el cálculo de conceptos y su inclusión en el comprobante. En Compose local se aplicó la migración aditiva `202612160004_settlement_concepts`.
- En Chrome se revisaron la navegación entre pestañas, el regreso desde el comprobante, la ficha precargada en escritorio y el modal de conceptos en emulación móvil de 400 × 625. No se confirmó ningún cobro en la base del taller ni se enviaron mensajes reales.

### TS-71 · Descuentos y comprobantes

- Pasaron typecheck, lint, build, 223 pruebas de frontend, 43 de backend y 192 de integración con PostgreSQL descartable. Se comprobó la validación de descuentos, el cálculo antes de anticipos, la complementaria con descuento fijo, el PDF, la selección del medio en el modal y los accesos a comprobantes según el ancho de pantalla. Vite mantuvo la advertencia de tamaño de archivos.
- Se aplicó la única migración pendiente `202612160005_settlement_discounts` en Compose local. En Chrome de escritorio se verificaron el modal, el selector de descuento, Ver detalle y la apertura del PDF en otra pestaña. La vista previa móvil de esta iteración se verificó con Testing Library. No se generaron cobros en la base local.

### TS-71 · Registro unificado y descripción del trabajo

- Pasaron typecheck de frontend, lint, build, 223 pruebas de frontend, 43 de backend y 192 en PostgreSQL descartable. Se cubrieron el acceso único a Registrar cobro, el importe calculado, el envío de la descripción, su límite, el rechazo de reintentos con texto cambiado y su impresión en varias páginas. Vite mantiene la advertencia de tamaño de archivos.
- Se aplicó en Compose local la migración aditiva `202612160006_receipt_work_description`. Se renderizaron y revisaron con Poppler comprobantes de prueba de una y dos páginas. Se verificó el orden del resumen, el medio de pago en movimientos y la continuidad del texto antes del pie de página. No se registraron pagos en la base local.

### TS-71 · Accesos, liquidación rápida y evaluación técnica

- Pasaron typecheck, lint, build, 226 pruebas de frontend, 43 de backend y 192 con PostgreSQL descartable. Se verificaron el resumen con descuentos y anticipos, las etiquetas de los íconos, el selector de órdenes, la liquidación global concurrente con ítems, permisos, aislamiento y la ubicación del control histórico. Se mantiene la advertencia de Vite sobre archivos de más de 500 kB.
- En Chrome se abrieron Nuevo cobro y Agregar liquidación sin confirmar operaciones. Con emulación móvil de 440 px se abrió un comprobante existente, se amplió y se restableció el ajuste al ancho. No se probó en un teléfono físico. Se revisó con Poppler una muestra con resultados, un control personalizado y observaciones. Se actualizó la API local en Compose sin migraciones nuevas.

### TS-71 · Carga consecutiva y evaluación técnica en cuadros

- Pasaron typecheck, lint, build, 226 pruebas de frontend, 43 de backend y 192 con PostgreSQL descartable. Se comprobó la asignación de íconos y la carga de dos conceptos sin cerrar el modal, conservando el medio elegido y reiniciando cantidad, descripción y precio. Vite mantiene su advertencia sobre archivos de más de 500 kB.
- Se revisaron con Poppler comprobantes sintéticos de 8 y 35 controles, con resultados diferenciados, notas y saltos de página. Se actualizó la API local en Compose. En esta iteración se validó el formulario con Testing Library.

### TS-71 · Formato de pesos y cierre del modal

Pasaron las 226 pruebas de frontend, typecheck, build, lint y `git diff --check`. Se verificó el formato de miles al escribir, el pegado de `$60.000,50`, el envío de `60000.50` y la única acción de cierre durante la carga consecutiva en Cobros. Vite mantiene la advertencia de tamaño de archivos.

### TS-71 · Desglose opcional de liquidaciones rápidas

- Pasaron typecheck, lint, build, 227 pruebas de frontend, 43 de backend, 193 con PostgreSQL descartable y `git diff --check`. Vite advierte sobre paquetes de más de 500 kB.
- Testing Library verificó el bloqueo por diferencias, la eliminación del último concepto y el cobro del saldo con descuento y adicional. La integración cubrió diferencias de un centavo, permisos, aislamiento, reintentos concurrentes, rechazo de un segundo desglose y conservación del texto del PDF anterior.
- Se aplicó `202612160007_quick_settlement_breakdown` en Compose local. La API respondió 200 en `/api/health` con la base disponible.

### TS-71 · Historial único en el detalle de liquidación

Pasaron las 227 pruebas de frontend, typecheck, lint, build de frontend y `git diff --check`. Se verificó que, al saldar una liquidación con un anticipo previo, el historial precede al detalle y cada movimiento ofrece una sola acción para ver el comprobante y otra para compartirlo por WhatsApp.

### EP-06 · Restablecer liquidación y cobros

- Pasaron la compilación de ambas aplicaciones, typecheck, lint, 229 pruebas de frontend, 43 de backend, 195 de integración con PostgreSQL descartable y `git diff --check`.
- Las pruebas cubren la confirmación y cancelación en el listado, el reintento de un error, el aislamiento entre talleres, la reversión ante un error de auditoría, la vigencia de la OT y la conservación de los correlativos. Una OT cancelada que se restablece sigue apareciendo en Historial.
- La migración `202612160008_payment_receipt_counter` se aplicó en PostgreSQL descartable y en Compose local. Prisma confirmó que el esquema está al día. La API reinició con la ruta de restablecimiento y tanto `/api/health` como `/liquidaciones` respondieron HTTP 200. La verificación local solo consultó el estado de la aplicación.
- Para el ajuste visual, pasaron la compilación, lint y las 229 pruebas de frontend. En Chromium con datos ficticios se comprobó la fila de cuatro acciones a 1280 y 1440 px, y el aviso con ícono de información y una sola opción para cancelar en escritorio y a 390 px.

### Formularios y teclado virtual en iOS

- Pasaron typecheck, compilación de frontend y `git diff --check`. Vite mantiene la advertencia de tamaño de archivos.
- Pasaron 238 de 239 pruebas de frontend en la ejecución final, incluidas las nuevas pruebas del viewport de modales centrados e inferiores, apertura y cierre del teclado simulado, zoom manual y desplazamiento al campo enfocado. La prueba de compartir un PDF de Presupuestos falló con `[object Blob]`; se reprodujo el mismo fallo en una copia de `origin/main` anterior al cambio, en el mismo entorno.
- Las pruebas con viewport simulado comprueban los cálculos y no reproducen el teclado nativo de iOS.
- En el segundo video de un iPhone físico se confirmó que desapareció el zoom automático y se observó que Notas y Dirección podían quedar fuera del área visible hasta ingresar el primer carácter. Se agregó el desplazamiento del campo enfocado al cambiar la altura del viewport o pasar a otro campo con el teclado abierto. Pasaron las 34 pruebas específicas del viewport, Clientes y Vehículos, typecheck y lint de los archivos modificados.
- El usuario confirmó en una prueba posterior en su iPhone físico que el desplazamiento al seleccionar el campo funciona correctamente.

### TS-77 · Liquidaciones y cobros

- Pasaron la compilación de frontend y backend, 245 pruebas de frontend, 43 de backend y 197 de integración con PostgreSQL descartable. La prueba HTTP de salud del backend requirió repetir la ejecución con acceso al puerto local.
- Testing Library verificó los modales inferiores, la confirmación previa al cobro, la cancelación sin registrar pagos y el envío del comprobante mediante el selector nativo en móvil. También comprobó la descarga alternativa, el aviso de adjunto manual en escritorio y la fecha de ingreso en hora argentina en el mensaje, sin folios de OT ni de cobro.
- La integración verificó que `contact.receivedAt` coincide con la fecha de ingreso registrada en la OT. Las pruebas de persistencia se ejecutaron en PostgreSQL descartable, sin usar datos del entorno de desarrollo.
- La apertura de WhatsApp en un dispositivo físico queda pendiente de comprobación para esta revisión.
- El ajuste posterior para móvil incorpora **Ver PDF** con el visor compartido de PDF.js y dispone las acciones de comprobantes y ajustes de cobro a ancho completo. Pasaron la compilación, lint y las 245 pruebas de frontend, incluidas la apertura del visor, el zoom, el ajuste al ancho y la descarga.
- La selección del checklist desde **Registrar cobro** conserva la preferencia al abrir el comprobante en escritorio y móvil. Pasaron la compilación, lint y las 247 pruebas de frontend, incluidos los casos con un control revisado, con observaciones y sin checklist disponible.
- Verificación final de la rama: compilación de frontend, lint, 247 pruebas de frontend y `git diff --check` aprobados. Se comprobó la selección en las tarjetas de **Nuevo cobro**, su modal inferior en móvil y el orden de las acciones de carga consecutiva de conceptos.

### TS-78 · Ajustes de órdenes de trabajo

- Pasaron typecheck y compilación de frontend, compilación TypeScript de backend, 258 pruebas de frontend, 44 de backend y 197 de integración en PostgreSQL descartable. La prueba HTTP de salud se repitió con acceso a loopback y pasó. Vite mantiene la advertencia de tamaño de paquetes.
- Las pruebas verificaron la búsqueda de vehículos por marca y modelo con aislamiento entre talleres, los cambios directos de estado, los permisos y la entrega directa con historial y fecha de finalización. En frontend se comprobaron las acciones del resumen y los menús de Activas e Historial, incluido el patrón de modal inferior.
- Queda pendiente probar visualmente los formularios en un dispositivo móvil físico, especialmente el campo de fecha y hora.
- En la segunda revisión pasaron las 260 pruebas de frontend, typecheck, compilación Vite y lint. Se comprobó que Cambiar estado abre el selector directamente, la asignación conserva el resumen y Nuevo ingreso desde Inicio abre el modal y navega a la OT después de guardar.
- Chromium con datos ficticios verificó a 320, 390 y 1440 px la ubicación inferior o centrada del modal de ingreso, las acciones apiladas, la apertura del modal de asignación y el campo de fecha estimada de recepción dentro de su panel. Queda pendiente Safari en un iPhone físico.
- En la tercera revisión pasaron 261 pruebas de frontend, typecheck, compilación y lint. El botón Finalizar orden del resumen y de Activas confirma el paso a Entregado. Se cubrieron también el botón de tres puntos sin texto visible, la selección de etapas intermedias y el aviso de cancelación con icono.
- Los selectores de Órdenes reutilizan el estilo de Clientes, incluidos los de los formularios y el ingreso desde Inicio. En Chromium a 320, 390 y 1440 px se verificó la apertura del selector de estado debajo de su campo y la selección de Entregado mediante toque o clic después de desplazar las opciones. También se comprobó el estilo del selector de combustible y de mecánico. En navegadores sin soporte para el desplegable personalizable se utiliza el selector nativo.

### TS-78 · Selectores de Presupuestos

Pasaron las 261 pruebas de frontend, typecheck, compilación Vite y `git diff --check`. En Chromium con datos ficticios, a 320, 390 y 1440 px se verificó que Estado, Vigencia, Tipo de descuento y Tipo de concepto usan el mismo desplegable personalizable que Clientes y Órdenes, incluida la selección por toque o clic. El modal de conceptos abre las opciones debajo del campo. También se comprobó la selección de cantidad por página en escritorio.

### TS-78 · Selectores de Liquidaciones y cobros

Pasaron las 261 pruebas de frontend, typecheck, compilación Vite y `git diff --check`. En Chromium con datos ficticios, a 320, 390 y 1440 px se verificaron los desplegables de saldo, medio de pago, fecha, tipo de concepto, descuento y sentido de corrección, incluida la selección por toque o clic. En escritorio se comprobó también la paginación.

### Rediseño de Presupuestos

- Pasaron typecheck, ESLint de Presupuestos y Órdenes, Prettier, compilación Vite y las 301 pruebas de frontend en el contenedor con Node 22. En una ejecución en dos partes simultáneas, junto con la compilación y el lint, fallaron 4 pruebas por esperas vencidas. La suite completa pasó al repetirla sola. No se modificó el backend.
- En Chromium, con una API simulada y datos ficticios, se revisaron el listado, la ficha, el editor, las versiones, el PDF y los popups. Se midieron desbordes horizontales a 320, 375, 900, 1024, 1199, 1200, 1280, 1359, 1360, 1440 y 2200 px, sin encontrar ninguno en la medición final.
- Se compararon los estilos calculados de una muestra del marcado que Liquidaciones comparte con Presupuestos, antes y después del cambio, a 375, 1000 y 1440 px, sin diferencias.
- Queda pendiente probarlo contra la API real y en un dispositivo móvil físico, incluida la apertura de WhatsApp.

### Rediseño de Liquidaciones y cobros — 22 de diciembre de 2026

- Pasaron typecheck, compilación Vite, ESLint, Prettier, `git diff --check` y las 296 pruebas de frontend en Node 22. Vite mantiene la advertencia de tamaño de paquetes. En una corrida anterior, en paralelo con otras comprobaciones, falló por tiempo una prueba de Presupuestos ajena al cambio; pasó tres veces al repetir su archivo y en la corrida completa final.
- En Chromium, con un build y una API simulada, se midió a 320, 375, 900, 1000, 1100, 1280, 1359, 1360, 1440 y 2200 px que el listado, el formulario de cobro y el detalle no desborden ni partan importes de hasta nueve cifras. También se revisaron los popups y el panel dentro de la OT a 375 y 1440 px.
- Queda pendiente probar en un teléfono físico **Compartir PDF** y la apertura de WhatsApp, y el flujo contra la API real.

## TEC-09 · Backup externo de PostgreSQL — 21 de diciembre de 2026

- TS-66: `bash scripts/backups/test-backups.sh` aprobado. Verifica con herramientas sustituidas la subida del dump, la ausencia de subida si falla el dump o la comprobación del índice, el fallo de subida y la alerta al sumar 8 GB de objetos entre dos buckets. También verifica errores de consulta y la inclusión del bucket de backups en el control. El cifrado previo con age se postergó por decisión del usuario.
- `docker compose --env-file .env.example -f docker-compose.prod.yml config --quiet` aprobado con valores de aplicación y correo ficticios. No se imprimió la configuración interpolada.
- Pendiente la construcción de la imagen de backup y la restauración con PostgreSQL real: el daemon local de Docker no se encontraba disponible. No se accedió a producción ni se usaron credenciales reales de R2. También quedan pendientes la configuración de R2, las tareas de Coolify, su ejecución efectiva y la entrega del correo de prueba.

En la primera ejecución de producción, las capturas de Coolify y R2 aportadas por el usuario muestran una copia de 194.399 bytes y el estado `Success` tras un reintento por HTTP 501. Las pruebas con herramientas sustituidas de la corrección verifican la comparación del objeto remoto con el dump y el fallo ante diferencias o errores de lectura. Pendientes el redepliegue de la corrección, la confirmación de una ejecución sin el 501 y la restauración real.

## TS-79 · Aceptación de invitaciones con Google — 22 de diciembre de 2026

- `pnpm build` aprobado (TypeScript, Vite y Prisma). Frontend: 292 pruebas aprobadas, incluidas las 26 de acceso. Backend: 44 pruebas aprobadas al repetir con acceso al servidor HTTP local.
- Integración contra PostgreSQL descartable de Docker: 198 pruebas aprobadas, incluida la nueva migración, la aceptación con el email correcto, el rechazo de otro email, el taller y rol conservados, el uso único de la invitación y el ingreso posterior con Google.
- El intercambio de Google se sustituyó en las pruebas. Quedan pendientes verificar el recorrido con una cuenta de Google real y aplicar la migración en el entorno que corresponda.
- Aplicación local posterior: Docker Compose levantó PostgreSQL conservando el volumen, compiló la API y aplicó únicamente `202612220001_google_invitation`. `prisma migrate status` confirmó las 46 migraciones al día. Los tres servicios quedaron activos. Desde el frontend local, `/api/health` devolvió 200 con `{"status":"ok","database":"ok"}`, `/api/auth/options` informó `{"google":true}` y `/invitacion` devolvió 200. Pendiente la aceptación con una cuenta real de Google.

## Rediseño de Configuración · Tu taller, a fondo

- Pasaron typecheck, compilación de frontend, lint de los archivos TypeScript modificados y las 293 pruebas de frontend. Vite informó una advertencia de tamaño de paquetes.
- Se verificaron el guardado general después de las tarjetas, la conservación de la selección del logo al guardar los datos comerciales, los permisos, los cambios de estados de órdenes, la validación de franjas de atención y la gestión de accesos.
- En Chrome con respuestas de API simuladas y datos ficticios se revisaron las cuatro pestañas a 320, 390, 1024 y 1440 px. El contenido se mantuvo dentro del ancho disponible, con el guardado al final en escritorio y accesible sobre el menú inferior en celular.
- Queda pendiente la revisión en un dispositivo móvil físico. No hubo cambios de API ni de base de datos.

- Segunda revisión del rediseño: pasaron nuevamente las 293 pruebas de frontend, typecheck, compilación de frontend, lint de los archivos modificados y `git diff --check`. Las pruebas confirman que cancelar la eliminación del logo, la quita de un control o la desactivación de un acceso conserva el dato, y que la máscara horaria agrega los dos puntos al tercer dígito.
- Chrome con datos ficticios verificó la posición inferior izquierda de los botones de guardado en escritorio, los estados activos verdes (incluidos los que están bloqueados), la apertura de los tres modales y los desplegables de roles con la etiqueta Dueño/Administrador completa. Se comprobó la escritura de 0830 como 08:30 y el ancho del contenido a 320, 390, 1024 y 1440 px.

- Tercera revisión: pasaron 297 pruebas de frontend, typecheck, compilación, lint de los archivos modificados y `git diff --check`. Se comprobó que las cuatro pantallas protegen los cambios pendientes al navegar, que continuar editando conserva el formulario, que descartar permite salir y que restaurar o guardar los datos comerciales desactiva el aviso.
- En Chrome con API simulada se verificaron las cuatro pantallas, el botón Atrás y el orden y la alineación a la izquierda de las confirmaciones destructivas a 320, 390 y 1440 px.

- Ajuste del guardado móvil: se quitó la posición flotante de las acciones de Datos del taller, Órdenes y Horarios y cupos. Compilación de frontend y `git diff --check` aprobados. En Chrome con API simulada, a 320, 390 y 1440 px se verificó que las acciones quedan en el flujo del formulario y son visibles al llegar al final.

## Compras recibidas, API (TS-76) — 23 de diciembre de 2026

- Pasaron la compilación del backend, ESLint, Prettier, `git diff --check`, las 58 pruebas sin base y las 208 de integración con PostgreSQL 17 descartable.
- Con PostgreSQL real se verificaron permisos, accesos cruzados entre dos talleres, confirmaciones simultáneas, comprobantes repetidos, reversión completa ante una falla intermedia y anulación compensatoria. Una compra de 100 renglones se confirmó en 1 a 2,3 segundos.
- La migración `202612230001_purchases` se aplicó solo en bases descartables. Queda pendiente aplicarla en la base local. No hubo cambios de pantallas ni se ejecutaron las pruebas de frontend.

## Cargar productos, pantallas (TS-76) — 23 de diciembre de 2026

- Pasaron typecheck, compilación de frontend y backend, ESLint, Prettier, `git diff --check` y las 210 pruebas de integración con PostgreSQL 17 descartable, que incluyen un ingreso sin factura, sin costo y con cantidad cero.
- En el frontend falla una prueba de presupuestos ajena a este cambio, en Node 26: `estimates.test.tsx`, «comparte el PDF de la versión emitida…», compara el contenido de un `Blob`. No se verificó en la versión de Node del proyecto.
- En el navegador, con la API real y datos ficticios, se cargaron un producto existente y uno nuevo sin factura: el stock pasó de 32 a 36 y el producto conservó su último costo. Se revisaron el guardado para después, el aviso, el listado y la ficha contra los tableros a 375, 390 y 1440 px; el catálogo, también a 2200 px.
- La migración `202612230002_purchase_optional_document` se aplicó solo en bases descartables. La lectura de facturas con foto no está incluida.

## Cargar productos con foto (TS-76) — 23 de diciembre de 2026

- Pasaron la compilación de backend y frontend, ESLint, Prettier, `git diff --check`, las 67 pruebas del backend sin base, las 221 de integración con PostgreSQL 17 descartable y 337 de 338 del frontend. La que falla es la de presupuestos anotada en la sección anterior.
- Las pruebas de integración sustituyen la respuesta de Cloudflare. Cubren cupos, reintentos, lecturas vencidas, accesos cruzados entre talleres y borrado de fotos.
- En el navegador, con la API real, Cloudflare Workers AI y facturas ficticias, se leyeron dos fotos torcidas y un PDF de dos páginas. Una factura A con descuentos y percepción cerró al centavo, creó tres productos y sumó stock a dos. Al subirla otra vez avisó que ya estaba cargada y reconoció los cinco productos por su código. Se revisaron las pantallas a 375, 390 y 1440 px.
- La migración `202612230003_purchase_readings` se aplicó solo en bases descartables. Quedan pendientes las facturas reales, un celular físico y configurar `CLOUDFLARE_AI_TOKEN` en producción.

### Revisión más rápida y avisos

- Pruebas automáticas: sugerencias que no confunden medida, lado ni vehículo; confirmación y recargo de varios renglones; precio igual al subtotal o sin ganancia; producto en varios renglones; y foto repetida, también con dos pedidos a la vez y desde otro taller (PostgreSQL descartable).
- En el navegador, a 1440 y 390 px, con una factura ficticia ya leída de 32 renglones: de 31 por revisar quedaron 3 después de los dos atajos, y ninguno al responder las cajas. No se confirmó la carga.
- Pasaron 68 pruebas del backend sin base, 222 de integración y 347 de 348 del frontend, más compilación, ESLint y Prettier. La que falla es la misma de presupuestos.
- No se hicieron lecturas nuevas en Cloudflare: el aviso de foto repetida se probó con un lector sustituido.

## Animaciones de las vistas restantes · PR #91 — 23 de diciembre de 2026

- TypeScript, compilación Vite, lint de los archivos modificados y `git diff --check` aprobados.
- Frontend: 342 de 343 pruebas aprobadas, incluidas las nuevas pruebas del desplazamiento del indicador, la exclusión de Productos y stock y el movimiento reducido.
- Se reprodujo en una copia de `main` el único fallo de la suite, correspondiente al contenido Blob del PDF compartido por WhatsApp desde presupuestos. Se ejecutó Vitest con Node 24.22.3 y las dependencias locales instaladas.
- Se verificó que el cambio excluye las rutas de Productos y stock y no modifica archivos de ese módulo. Queda pendiente la comprobación visual en navegadores y dispositivos móviles.

- Segunda verificación tras corregir la prueba de WhatsApp: se usaron `Blob` y `File` de Node.js juntos en el test para conservar los bytes del PDF. La suite completa de frontend pasó (343/343) y la suite de backend pasó (44/44), previa generación de Prisma y compilación TypeScript. El test HTTP del backend se repitió con permiso de escucha en localhost y consulta de base sustituida. Typecheck, lint de la prueba y `git diff --check` aprobados.

- Corrección de contraste en las pestañas del detalle de OT: compilación Vite y 85 pruebas de Órdenes aprobadas. Chrome confirmó el texto azul oscuro sobre el indicador celeste a 1440 y 500 px, tanto con el indicador medido como con el fondo de selección alternativo.

- Indicador de Configuración: se recupera la posición de la sección anterior al reconstruir la navegación de Datos del taller, Órdenes, Horarios y cupos o Equipo y accesos. Nueva prueba de ida y vuelta aprobada. Chrome, con los estilos compilados, confirmó la transición de la posición anterior a la nueva en una barra recreada. Frontend completo: 344/344 pruebas, compilación, typecheck y lint de los archivos modificados aprobados.

### Integración con main — 24 de diciembre de 2026

- Se trajo `main` hasta el PR 93. En «Agregar servicio o repuesto» se combinaron el popup nuevo de `main` y el buscador de productos con aviso de stock de TS-76.
- Pasaron las compilaciones, ESLint, Prettier, `git diff --check`, 382 pruebas del frontend, 68 del backend sin base y 222 de integración con PostgreSQL 17 descartable. Las mismas pruebas se repitieron después de corregir el aviso del cupo.
- En el navegador, con la API real y datos ficticios, a 390 y 1440 px: se agregó un repuesto a una orden y se vieron el aviso de falta de stock y el de borrador sin guardar. También se comprobó que el aviso del cupo dice que se renueva a las 21:00, con el tope simulado en la base de prueba. No se hicieron lecturas nuevas en Cloudflare. Siguen pendientes las facturas reales y un celular físico.

### Fotos de facturas en el bucket — 28 de diciembre de 2026

- Las fotos de facturas pasaron de `FILES_DIR` al bucket privado de R2 que usan las fotos de vehículos. También se trajo `main` hasta el PR 94.
- Pasaron la compilación, ESLint (sin `.claude/`), Prettier, `git diff --check`, 383 pruebas del frontend, 70 del backend sin base y 223 de integración con PostgreSQL 17 descartable. El bucket se sustituyó en memoria: cubren aislamiento, borrado, bucket sin configurar y fallas al guardar o leer.
- Pendiente: subir, ver y borrar una foto contra un bucket R2 real.

### Revisión visual de Productos y stock — 28 de diciembre de 2026

- Se corrigió el renglón de la revisión que se desarmaba en escritorio cuando el importe no coincidía. Los importes y cantidades se escriben con puntos de miles, Ingresos muestra **Ver** y **Anular** con íconos y la lectura toma `400.000` como cuatrocientos mil.
- Se recorrieron en el navegador el catálogo, la carga a mano, la revisión, Ingresos, sus fichas y los popups, con la API real, PostgreSQL descartable y datos ficticios. Los anchos fueron 375, 1024, 1280 y 1440 px, no todos en cada popup. La lectura y el bucket se sustituyeron.
- Además se corrigieron las tablas y renglones que se cortaban a 1024 px, el aviso de precio antes de saber cuánto trae la caja y el espaciado de los popups.
- Pasaron la compilación, ESLint (sin `.claude/`), Prettier, 390 pruebas del frontend, 72 del backend sin base y 223 de integración. El frontend pasó completo con `--maxWorkers=4`; en dos corridas con dos tandas en paralelo fallaron entre 8 y 9 pruebas distintas por tiempos de espera.
- Pendiente: facturas reales leídas por Cloudflare y un celular físico.

## Seguimiento de errores con Better Stack

- Node.js 22.23.4 y pnpm 10.26.2. Pasaron instalación con lockfile congelado sin conexión, `pnpm build`, `pnpm lint`, `pnpm test` (395 pruebas de frontend y 75 de backend) y `docker compose -f docker-compose.prod.yml config --quiet`. Vite advierte por el tamaño de los paquetes.
- Con transporte sustituido en ambos SDK se verificaron la exclusión de datos privados y los límites de envío. Se probó la pantalla de recuperación de React Router. El contrato HTTP de salud mantuvo 200, 503 y recuperación con la consulta de Prisma sustituida y sin generar reportes.
- Una compilación de Vite con dos DSN ficticios incluyó sólo el del navegador. Sin envío a Better Stack, despliegue, prueba con PostgreSQL real ni carga de mapas de código fuente. La recepción en las dos aplicaciones queda pendiente.

## Rendimiento de usuarios reales con Better Stack

- Node 22.23.4 y pnpm 10.26.2. Typecheck, lint y build completados. Vite advierte sobre chunks mayores a 500 kB. Segunda compilación de Vite con token público ficticio presente en el bundle.
- Frontend 399 pruebas aprobadas. Backend 75 aprobadas al repetir la suite con permiso para escuchar en localhost, tras un EPERM en el entorno restringido.
- Prueba local con el tag beta, jsdom, destino sustituido y fetch interceptado. Se comprobó el muestreo de trazas 0,1 y una transacción sintética con LCP sin el marcador privado de la URL ni del usuario. Sin envío al proveedor.
- Pendientes la medición real en Chrome, la recepción en Better Stack y el consumo de la cuenta. Sin despliegue.
