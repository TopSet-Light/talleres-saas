# Correo transaccional con Resend · TS-22

Registro y verificación (AUTH-01), invitaciones (AUTH-03) y recuperación de contraseña (AUTH-05) usan `MailService`. En desarrollo y producción los correos se envían por `POST https://api.resend.com/emails`, autenticado con `RESEND_API_KEY`, mediante el `fetch` de Node 22. No se agrega un SDK ni se modifica la base de datos. Los vencimientos, límites por destinatario y tokens de un solo uso se conservan.

## Plantilla

`src/mail/templates.ts` arma cada correo en dos versiones, texto y HTML, con la marca Tsgarage, un botón de acción y el enlace también como texto por si el cliente de correo bloquea el botón. Los estilos van en línea y los nombres de taller y personas se escapan. Resend recibe `text` y `html`; los asuntos terminan en «· Tsgarage».

Completar el registro y aceptar una invitación inician la sesión en el navegador que abrió el enlace, igual que el alta con Google. La recuperación de contraseña cierra todas las sesiones y lleva al ingreso.

## 1. Verificar un dominio propio

La cuenta de Gmail de TopSet sirve para ingresar y administrar Resend. No permite usar `@gmail.com` como remitente verificado: se necesita un dominio propio y acceso a sus DNS.

1. En **Domains** de Resend, agregar un subdominio, por ejemplo `notificaciones.tudominio.com`. Es un ejemplo: reemplazarlo por el dominio real de TopSet.
2. En el proveedor DNS, cargar exactamente los registros de envío que muestre Resend para ese dominio: DKIM y SPF/Return-Path, respetando los tipos TXT, CNAME o MX que indique el panel. No reemplazar los MX del correo existente del dominio raíz. No hace falta habilitar recepción de emails para este envío transaccional.
3. Esperar la propagación y ejecutar la verificación hasta que Resend indique **Verified**.
4. Elegir el remitente, por ejemplo `TopSet <no-responder@notificaciones.tudominio.com>`. El dominio debe coincidir con el verificado.
5. Configurar DMARC según la política del dominio. Mantener desactivado el seguimiento de clics y aperturas para estos correos de acceso, para evitar modificar los enlaces con tokens.

Resend recomienda subdominios para separar la reputación de los envíos. Los valores DNS dependen de la región y del dominio: copiarlos del panel, no de ejemplos de terceros. Ver [dominios verificados](https://resend.com/docs/dashboard/domains/introduction).

## 2. Crear una clave de envío

En **API Keys**, crear una clave para este SaaS con permiso **Sending access**, limitada al dominio verificado. Guardarla en el gestor de secretos o en las variables privadas del backend. Usar claves diferentes para pruebas y producción. La clave no se comparte por chat, no se sube al repositorio y no se coloca en el frontend.

Ver [gestión de claves](https://resend.com/docs/dashboard/api-keys/introduction).

## 3. Configurar desarrollo y producción

En desarrollo, completá `RESEND_API_KEY` y `MAIL_FROM` en el `.env` local. Compose deriva `APP_URL` de `FRONTEND_PORT` si la variable queda vacía. Si usás otra URL para acceder desde el navegador, configurala explícitamente.

En producción, configurá estas variables en el entorno privado del proceso API:

```dotenv
NODE_ENV=production
RESEND_API_KEY=<clave privada de envío>
MAIL_FROM="TopSet <no-responder@notificaciones.tudominio.com>"
APP_URL=https://app.tudominio.com
```

`APP_URL` es la URL de la aplicación que abre el usuario, no la URL interna de la API. Se usa para los enlaces de verificación, invitación y recuperación, el control de Origin y el callback de Google si está habilitado. Mantener el dominio público correcto en todos esos servicios.

Con Resend son obligatorios `RESEND_API_KEY`, un `MAIL_FROM` con formato válido y `APP_URL` explícita. La API valida la configuración al iniciar sin imprimir secretos. La verificación efectiva del dominio y los permisos de la clave los comprueba Resend al enviar. En producción exige HTTPS y cookie segura.

Recreá la API después de cambiar las variables de Compose.

## 4. Probar antes de desplegar

Usá una clave de desarrollo y direcciones controladas por el equipo. Si `APP_URL` apunta a localhost, los enlaces se abren en la máquina donde está funcionando la aplicación.

Con los servicios locales ya iniciados, desde la raíz en Git Bash:

```bash
docker compose up -d --build --no-deps api
```

Verificar los tres recorridos con direcciones controladas por el equipo:

1. Registrar un taller: recibir el correo en la casilla real, abrir el enlace y completar la contraseña.
2. Invitar a otro email controlado: recibir la invitación, aceptarla y comprobar que puede iniciar sesión.
3. Solicitar recuperación: recibir el correo, cambiar la contraseña y comprobar el nuevo acceso y el rechazo del enlace ya usado.
4. Consultar **Emails** en Resend y comprobar la entrega, además de revisar bandeja y spam. La aceptación de la API no garantiza la entrega final.

Las pruebas automatizadas simulan los envíos o capturan los mensajes en memoria.

Antes del despliegue repetir los recorridos con `APP_URL` pública HTTPS, confirmar que ningún enlace apunta a localhost y revisar los límites de envío vigentes de la cuenta en Resend.

## Comportamiento ante errores

El envío por Resend tiene un límite de 10 segundos. Rechazos del proveedor, límites de envío, errores de red, timeout o respuestas inválidas devuelven `false` al servicio que lo llamó. Los logs contienen un aviso genérico sin destinatarios, asuntos, contenido, tokens, claves ni respuesta del proveedor. Los envíos con resultado incierto se intentan una sola vez.

Se conserva el contrato actual: registro y recuperación responden de forma genérica para evitar revelar cuentas; las invitaciones informan `emailSent`. Este valor indica aceptación por el proveedor, no entrega final. No hay cola, reintentos persistentes ni webhooks de entrega en esta tarea. Ante una falla, revisar Resend y volver a solicitar el enlace respetando los límites existentes.

La implementación principal de TS-22 usa la [API de envío de Resend](https://resend.com/docs/api-reference/emails/send-email).
