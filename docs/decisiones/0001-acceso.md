# 0001 · Acceso, sesiones, invitaciones y permisos

- **Estado:** adoptada para TS-19 (punto 08 · EP-01). Revisable por el equipo en el PR.
- **Fecha:** 9 de noviembre de 2026.
- **Historias:** AUTH-01, AUTH-02, AUTH-03, AUTH-04 y AUTH-06. Fuera de alcance: AUTH-05 (recuperación de contraseña), AUTH-07/CFG (datos comerciales), múltiples sucursales y usuarios en varios talleres.

## Contexto

El punto 07 dejó `taller`, `usuario` (email único y normalizado) y `pertenencia` (rol `OWNER`, `RECEPTION` o `MECHANIC` y estado `ACTIVE` o `INACTIVE`), con una sola pertenencia por usuario aunque esté inactiva. No hay credenciales, sesiones ni autorización HTTP. La tarjeta TS-19 pide cerrar cinco decisiones antes de implementar; este documento las registra.

## Principios

- El taller y el rol se resuelven **siempre** desde la sesión. Un `taller_id`, `usuario_id` o rol enviado por el navegador nunca autoriza nada.
- La API valida cada permiso; ocultar botones en el frontend es solo comodidad.
- Las respuestas no revelan contraseñas, tokens, hashes, trazas internas ni si un email pertenece a otro taller.

## 1. Matriz de permisos

| Permiso                                       | Dueño/Administrador | Recepción |   Mecánico   |
| --------------------------------------------- | :-----------------: | :-------: | :----------: |
| Ver empleados del taller                      |         ✅          |    ❌     |      ❌      |
| Invitar empleados y revocar invitaciones      |         ✅          |    ❌     |      ❌      |
| Cambiar roles                                 |         ✅          |    ❌     |      ❌      |
| Desactivar y reactivar accesos                |         ✅          |    ❌     |      ❌      |
| Clientes, vehículos y apertura de OT          |         ✅          |    ✅     | Solo lectura |
| Diagnóstico y consumo de repuestos            |         ✅          |    ✅     |      ✅      |
| Consulta de catálogo y stock                  |         ✅          |    ✅     |      ✅      |
| Entradas e historial de stock                 |         ✅          |    ✅     |      ❌      |
| Ajustes y excepciones de stock negativo       |         ✅          |    ❌     |      ❌      |
| Devoluciones de repuestos                     |         ✅          |    ✅     |   En su OT   |
| Precios, presupuestos, liquidaciones y cobros |         ✅          |    ✅     |      ❌      |

- TS-19 implementa las filas de gestión de empleados. Las demás quedan definidas para que cada módulo futuro las aplique con el mismo mecanismo.
- Que Recepción registre cobros es una propuesta a confirmar con el taller piloto; el PDF solo fija que diagnosticar no habilita precios ni cobros.
- Los permisos se definen en código como una lista explícita por rol, no como roles editables por el usuario.
- TS-51 usa el permiso de precios para dar de alta productos y cambiar el stock mínimo. Mecánico consulta el catálogo sin costo ni precio de venta.
- TS-53 aplica al consumo y a la devolución el alcance de acceso de la OT. Mecánico puede devolver repuestos en sus órdenes y en las órdenes sin asignar.
- Un taller puede tener varios dueños. Nadie puede desactivarse ni quitarse el rol de dueño a sí mismo, y no se puede dejar un taller sin dueños activos.

## 2. Contraseñas

- Hash **Argon2id** con los parámetros mínimos recomendados por OWASP: 19 MiB de memoria, 2 iteraciones y paralelismo 1.
- Implementación con `hash-wasm` (WebAssembly). El paquete nativo `argon2` se descartó durante la implementación: Control de aplicaciones de Windows bloquea su binario y las pruebas del backend no corrían en el equipo de desarrollo. El formato del hash es el estándar `$argon2id$…`, compatible con otras bibliotecas.
- Longitud de 12 a 128 caracteres, sin reglas de composición obligatorias. Se rechazan contraseñas iguales al email.
- El hash se guarda en una tabla de credenciales separada de `usuario` y nunca sale de la API.

## 3. Sesiones

- Al iniciar sesión se genera un token aleatorio de 32 bytes. El navegador lo recibe en una cookie `httpOnly`, `SameSite=Lax`, `Path=/api` y `Secure` fuera de desarrollo. En la base se guarda solo su hash SHA-256.
- **Vencimiento:** 12 horas sin actividad y 7 días como máximo absoluto. La actividad renueva la expiración por inactividad, sin superar el máximo.
- **Cierre de sesión:** revoca la sesión usada y borra la cookie. Una sesión revocada o vencida no se reactiva.
- **Cada petición autenticada** comprueba que la sesión siga vigente y que la pertenencia esté `ACTIVE`. Así, una baja corta el acceso en la siguiente operación aunque la sesión siga abierta. Desactivar una pertenencia también revoca sus sesiones abiertas.
- **Protección CSRF:** `SameSite=Lax`, operaciones de cambio solo por `POST`, `PATCH` o `DELETE` con cuerpo JSON, y rechazo de peticiones de cambio cuyo `Origin` no coincida con la URL pública de la aplicación.
- Se prefieren sesiones guardadas en la base sobre JWT porque permiten revocar al instante, como exige AUTH-06.

## 4. Límite de intentos

- Registro, inicio de sesión e invitaciones públicas tienen límite por IP: 10 peticiones por minuto.
- La IP es la última entrada de `X-Forwarded-For`, la que agrega el proxy. La API confía en una cantidad fija de proxies (`TRUST_PROXY_HOPS`, 1 por defecto), nunca en cualquier dirección privada, y el proxy reemplaza el encabezado recibido del cliente (Vite en local; el proxy del VPS deberá hacer lo mismo). Corrección de la revisión del PR #4: antes Vite conservaba el encabezado y la API confiaba en toda la cadena privada, así que el cliente podía elegir su IP.
- El registro envía como máximo 3 emails por hora al mismo destinatario.
- El inicio de sesión además limita 5 intentos fallidos por email en 15 minutos.
- El MVP corre en una sola instancia, así que los contadores viven en memoria y se reinician con la API. Si se escala a varias instancias, habrá que moverlos a un almacenamiento compartido.

## 5. Registro (AUTH-01) y verificación de email

- **Datos del formulario:** nombre del taller, nombre del dueño y email. **No se pide contraseña.**
- El formulario solo guarda una solicitud en `registro_pendiente` y envía un enlace de un solo uso, guardado como hash, que vence a las 24 horas. No crea usuario, taller ni credencial.
- **La contraseña se elige al abrir el enlace.** Recién ahí se crean taller, usuario, credencial (ya verificada) y pertenencia de dueño, en **una sola transacción**: ante cualquier falla no quedan registros parciales y el enlace sigue sirviendo.
- Varias solicitudes del mismo email conviven. Registrarse de nuevo envía otro enlace **sin anular los anteriores**, con un máximo de 3 emails por hora por destinatario. Completar una solicitud anula las demás de ese email.
- Por qué: en la primera versión el formulario fijaba la contraseña antes de verificar el buzón, así que un tercero podía registrar un email ajeno, y cuando el titular verificaba activaba la contraseña del tercero. Además, el reenvío anulaba el enlace vigente con solo conocer el email. Ambos casos se reportaron en la revisión del PR #4.
- La respuesta del registro es la misma si el email ya tiene cuenta, para no confirmar qué emails están registrados. En ese caso no se guarda nada ni se envía email. Quien completa un enlace de un email que ya tiene cuenta (porque se creó por otro camino mientras tanto) recibe «Ese email ya tiene una cuenta»: controla el buzón, así que puede saberlo.
- Los enlaces de los emails llevan el token en el fragmento (`#token=…`), que el navegador no envía al servidor ni a otros sitios: no queda en logs de acceso ni en el encabezado `Referer`.
- El inicio de sesión responde «Email o contraseña incorrectos» sin distinguir la causa. Solo después de validar la contraseña informa un acceso desactivado.

## 6. Email

- Registro, invitaciones y recuperación usan `MailService`. El servicio envía correo por la API HTTPS de Resend en desarrollo, staging y producción (TS-22).
- El backend recibe `RESEND_API_KEY` y `MAIL_FROM`. `APP_URL` define la URL de los enlaces. La configuración se documenta en [la guía de Resend](../resend.md) y `.env.example`, con valores de ejemplo sin secretos.

## 7. Invitaciones (AUTH-03)

- Solo un dueño activo invita, indicando email y rol (Recepción, Mecánico o Dueño).
- El enlace contiene un token aleatorio de un solo uso, guardado como hash, que **vence a las 72 horas**. Una nueva invitación al mismo email en el mismo taller invalida la anterior, y el dueño puede revocar las pendientes.
- Al aceptar, la persona elige nombre y contraseña. Usuario, credencial y pertenencia se crean en una transacción y la invitación queda usada. El email se considera verificado porque el enlace llegó a ese buzón.
- El taller y el rol salen de la invitación guardada, nunca de la petición de aceptación.
- Se rechazan las invitaciones vencidas, usadas o revocadas.

## 8. Usuarios que ya pertenecen a otro taller

- Una invitación a un email ya registrado se puede crear, pero **se rechaza al aceptarla** con un mensaje genérico. El taller que invita no se entera de que ese email existe en otro taller.
- **Limitación conocida del MVP:** la pertenencia única incluye las inactivas. Un empleado dado de baja en un taller no puede unirse a otro con el mismo email. Su taller de origen sí puede reactivarlo. Resolverlo requiere una migración y cambios funcionales, previstos junto con «usuarios en varios talleres».

## Consecuencias

- **Migración nueva:** credenciales, sesiones, invitaciones y tokens de verificación de email, con relaciones acotadas al taller donde corresponda. Se agrega como migración nueva; no se editan las existentes.
- **Dependencias nuevas:**
  - Backend: `hash-wasm`, `class-validator`, `class-transformer`, `@nestjs/throttler` y `cookie-parser`.
  - Frontend: `react-router`.
- **Pruebas:** HTTP contra PostgreSQL real con dos talleres ficticios, cubriendo accesos cruzados, permisos, sesiones, bajas e invitaciones.

## Pendiente fuera de TS-19

- Recuperación de contraseña (AUTH-05) y datos comerciales (AUTH-07/CFG).
- Auditoría de operaciones sensibles (TEC-13): registrar invitaciones, cambios de rol y bajas cuando se implemente ese módulo.
- Proveedor de email para staging y producción.
- RLS como segunda capa de aislamiento, todavía sin implementar.
