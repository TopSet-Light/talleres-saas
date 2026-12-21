#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${PGHOST:?Falta PGHOST}"
: "${PGUSER:?Falta PGUSER}"
: "${PGDATABASE:?Falta PGDATABASE}"
: "${PGPASSWORD:?Falta PGPASSWORD}"
: "${R2_ACCOUNT_ID:?Falta R2_ACCOUNT_ID}"
: "${BACKUP_R2_BUCKET:?Falta BACKUP_R2_BUCKET}"
: "${BACKUP_R2_ACCESS_KEY_ID:?Falta BACKUP_R2_ACCESS_KEY_ID}"
: "${BACKUP_R2_SECRET_ACCESS_KEY:?Falta BACKUP_R2_SECRET_ACCESS_KEY}"

export RCLONE_CONFIG_BACKUP_TYPE=s3
export RCLONE_CONFIG_BACKUP_PROVIDER=Cloudflare
export RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID="$BACKUP_R2_ACCESS_KEY_ID"
export RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY="$BACKUP_R2_SECRET_ACCESS_KEY"
export RCLONE_CONFIG_BACKUP_REGION=auto
export RCLONE_CONFIG_BACKUP_ENDPOINT="https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"

work_dir=$(mktemp -d)
trap 'rm -rf "$work_dir"' EXIT
stamp=$(date -u +%Y-%m-%dT%H-%M-%SZ)
name="postgres-${stamp}-${work_dir##*.}.dump"
archive="$work_dir/$name"

pg_dump --no-password --format=custom --file="$archive"
[[ -s "$archive" ]]
pg_restore --list "$archive" > /dev/null

remote="backup:${BACKUP_R2_BUCKET}/postgres/$name"
# R2 no admite la comprobación HEAD con versionId que usa rclone 1.60 tras subir.
rclone --config /dev/null copyto --immutable --s3-no-check-bucket --s3-no-head \
  "$archive" "$remote"
# Verificar el contenido remoto completo antes de confirmar el éxito.
rclone --config /dev/null cat --s3-no-check-bucket "$remote" | cmp -s "$archive" -
printf 'Backup subido: %s (%s bytes)\n' "$name" "$(wc -c < "$archive" | tr -d ' ')"
