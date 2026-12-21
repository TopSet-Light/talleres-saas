# Backup de PostgreSQL de producción (TS-66, TEC-09)

TS Garage se despliega desde GitHub en Coolify con `docker-compose.prod.yml`. PostgreSQL 17 está en la red privada `database` y usa `postgres_data`. El servicio `backup` se conecta a esa red y a la red con salida a Internet. Coolify ejecuta dos tareas programadas dentro de ese servicio: backup de PostgreSQL y revisión del almacenamiento de R2.

Coolify ofrece backups nativos para recursos de base de datos y bases reconocidas en servicios, pero la [detección de bases en aplicaciones Docker Compose provenientes de GitHub](https://github.com/coollabsio/coolify/issues/7528) sigue siendo una limitación de esa vía. Las tareas programadas permiten conservar el recurso y el volumen actuales.

## 1. Cloudflare R2

1. Entrar a la cuenta de Cloudflare y abrir **Storage & databases → R2 → Overview → Create bucket**.
2. Crear `tsgarage-backups-prod` de clase **Standard**, con acceso público y dominios públicos desactivados.
3. En **Settings → Object Lifecycle Rules → Add rule**, crear `retencion-postgres-7-dias`, prefijo `postgres/`, acción de expiración/eliminación después de 7 días. Guardar y habilitar. La eliminación es asíncrona, por lo que puede quedar alguna copia adicional temporalmente.
4. En **R2 → Overview → API Tokens → Manage**, crear un token de cuenta **Object Read & Write** limitado a `tsgarage-backups-prod`. Guardar el Access Key ID, Secret Access Key y Account ID en el gestor de contraseñas. El token no debe tener acceso al bucket de fotos.
5. Crear un segundo token de cuenta **Object Read only**, limitado a todos los buckets cuyos tamaños se desean supervisar (incluir el de fotos y el de backups). Guardar sus dos credenciales por separado.

[Credenciales de R2](https://developers.cloudflare.com/r2/api/tokens/) · [Reglas de expiración](https://developers.cloudflare.com/r2/buckets/object-lifecycles/)

## 2. Coolify: desplegar y cargar variables

Incorporar los cambios al código mediante el flujo habitual de revisión y desplegar la rama aprobada en el mismo recurso de producción (sin modificar el destino ni los volúmenes). En **TS Garage → Environment Variables** cargar como variables de ejecución:

| Variable                           | Valor                                                                                                         |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `R2_ACCOUNT_ID`                    | Account ID de Cloudflare, ya configurado para fotos                                                           |
| `BACKUP_R2_BUCKET`                 | `tsgarage-backups-prod`                                                                                       |
| `BACKUP_R2_ACCESS_KEY_ID`          | Access Key del token del bucket de backups                                                                    |
| `BACKUP_R2_SECRET_ACCESS_KEY`      | Secret Key de ese token                                                                                       |
| `BACKUP_MONITOR_BUCKETS`           | Nombres reales de los buckets de la cuenta separados por espacios, actualmente `taller tsgarage-backups-prod` |
| `BACKUP_MONITOR_ACCESS_KEY_ID`     | Access Key del token de solo lectura                                                                          |
| `BACKUP_MONITOR_SECRET_ACCESS_KEY` | Secret Key del token de solo lectura                                                                          |

El Compose pasa al servicio de backup los datos de conexión existentes de PostgreSQL. Las credenciales no se guardan en el repositorio. El servicio no publica puertos ni monta el volumen de datos de PostgreSQL. Al desplegar, comprobar que `backup` esté corriendo y que `/api/health` conserve su estado saludable.

## 3. Coolify: notificaciones

En **Notifications → Email**, habilitar el canal de correo. Seleccionar Resend, que ya se usa en el sistema, y configurar un API Key de envío de un dominio verificado (preferentemente una clave específica para Coolify), el nombre `TS Garage · Operaciones`, un remitente autorizado y el destinatario de administración. Si Coolify ya tiene configurado Resend en Settings → Email, puede reutilizar el servicio de correo del sistema.

En **Notification events → Scheduled tasks**, habilitar **Scheduled task failure**. Durante la puesta en marcha puede habilitarse también **Scheduled task success** y desactivarlo tras comprobar el funcionamiento. Usar **Send test** y comprobar la llegada real del correo antes de programar las tareas.

[Email de Coolify](https://coolify.io/docs/core/notifications/channels/email) · [Eventos de notificación](https://coolify.io/docs/core/notifications/events)

## 4. Coolify: tareas programadas

En la aplicación del proyecto, abrir **Scheduled Tasks → + Add**. Para el primer trabajo, usar:

| Campo          | Valor                                                                                   |
| -------------- | --------------------------------------------------------------------------------------- |
| Name           | `PostgreSQL producción - backup diario`                                                 |
| Command        | `/usr/local/bin/backup-postgres.sh`                                                     |
| Container      | `backup`                                                                                |
| Frequency      | `0 6 * * *` si el servidor usa UTC, o `0 3 * * *` si usa America/Argentina/Buenos_Aires |
| Timeout        | `1800` segundos                                                                         |
| Run in a shell | Activado                                                                                |

Comprobar la zona horaria en Coolify. Guardar y ejecutar **Execute now**. En Recent executions verificar `Success`, el nombre y tamaño de la copia en el resultado. Abrir R2 y comprobar que apareció el archivo `postgres/postgres-….dump`. `pg_dump` exporta la base completa en formato custom comprimido. Se comprueba el índice del archivo con `pg_restore --list` antes de subirlo por HTTPS. Después se lee el objeto remoto y se compara con el dump local byte a byte. Si falla la exportación, la lectura del índice, la subida o la comparación, la tarea falla.

Crear una segunda tarea en el mismo contenedor:

| Campo          | Valor                                         |
| -------------- | --------------------------------------------- |
| Name           | `R2 - uso actual superior a 8 GB`             |
| Command        | `/usr/local/bin/check-r2-usage.sh`            |
| Container      | `backup`                                      |
| Frequency      | `30 6 * * *` (UTC) o `30 3 * * *` (Argentina) |
| Timeout        | `600` segundos                                |
| Run in a shell | Activado                                      |

El control suma los bytes de objetos de todos los buckets configurados. Si el total llega a 8.000.000.000 bytes, o si no se puede consultar alguno de los buckets, devuelve error y Coolify envía la alerta de tarea fallida. Ejecutarlo manualmente y revisar los totales. Si se agregan buckets, actualizar los permisos y `BACKUP_MONITOR_BUCKETS` para incluirlos.

Esta medición sirve como aviso preventivo de tamaño ocupado. R2 factura el promedio de los picos diarios de almacenamiento (GB-mes) y también tiene cupos de operaciones, por lo que el valor no es el importe exacto de la factura. Cada consulta lista los objetos y consume operaciones de R2. El bajo volumen de la etapa actual permite hacerlo diariamente.

[Crear tareas programadas](https://coolify.io/docs/core/automation/scheduled-tasks/create-a-task) · [Precios de R2](https://developers.cloudflare.com/r2/pricing/)

## 5. Cloudflare: aviso de facturación

En **Manage Account → Billing → Billable Usage → Create budget alert**, crear `R2 - aviso de facturación` con el umbral positivo más bajo que permita el panel (por ejemplo USD 0,01 si lo acepta) y el correo de administración. Este aviso detecta consumo facturable de la cuenta. El aviso de ocupación de 8 GB lo proporciona la tarea independiente de Coolify.

[Budget alerts](https://developers.cloudflare.com/billing/manage/budget-alerts/)

## 6. Verificar que se puede restaurar

Descargar una copia reciente desde R2 a una computadora controlada, en un directorio privado fuera del repositorio. Verificarla en una instancia descartable de PostgreSQL 17 con Docker.

```bash
# Reemplazar por la ruta al archivo descargado.
backup_file=/ruta/privada/postgres-AAAA-MM-DDTHH-MM-SSZ-XXXX.dump
docker run --rm -i postgres:17.11-bookworm pg_restore --list < "$backup_file"
```

Para probar el contenido, crear un contenedor descartable que no publique puertos. Antes de ejecutar el siguiente bloque, verificar que el nombre `tsgarage-restore-test` esté libre en el Docker local.

```bash
docker run -d --rm --name tsgarage-restore-test \
  -e POSTGRES_PASSWORD=clave-descartable \
  -e POSTGRES_DB=restore_test postgres:17.11-bookworm

until docker exec tsgarage-restore-test pg_isready -h 127.0.0.1 -U postgres -d restore_test; do
  sleep 2
done

docker exec -i tsgarage-restore-test pg_restore --exit-on-error \
  --no-owner --no-privileges -U postgres -d restore_test < "$backup_file"

docker exec tsgarage-restore-test psql -U postgres -d restore_test -c '\dt'
```

Verificar en la base restaurada la presencia de los registros y migraciones esperados. Al terminar, detener el contenedor descartable y eliminar el dump temporal de la computadora de forma segura. Repetir la prueba al menos una vez al mes. Nunca usar la base de producción como destino de la prueba.

## Alcance y pendientes

El cifrado del archivo antes de la subida con age queda para una etapa posterior, por decisión del usuario. La copia contiene los datos de producción y se protege mediante el acceso privado del bucket, credenciales limitadas a los buckets correspondientes y transferencia HTTPS. Quien tenga permisos de lectura sobre el bucket puede leer los dumps descargados.

Este procedimiento cubre PostgreSQL. Los archivos locales de `workshop_files`, las fotos almacenadas en R2 y la recuperación de la configuración propia de Coolify (incluido `APP_KEY`) requieren sus respaldos correspondientes. Antes de cada despliegue con migraciones, ejecutar el backup manualmente y comprobar la copia remota. La retención por antigüedad puede eliminar todas las copias si se interrumpen los backups durante una semana. Las notificaciones de Coolify requieren que el VPS y el propio Coolify estén disponibles.
