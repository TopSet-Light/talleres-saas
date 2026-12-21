#!/usr/bin/env bash
set -euo pipefail

: "${R2_ACCOUNT_ID:?Falta R2_ACCOUNT_ID}"
: "${BACKUP_R2_BUCKET:?Falta BACKUP_R2_BUCKET}"
: "${BACKUP_MONITOR_BUCKETS:?Falta BACKUP_MONITOR_BUCKETS}"
: "${BACKUP_MONITOR_ACCESS_KEY_ID:?Falta BACKUP_MONITOR_ACCESS_KEY_ID}"
: "${BACKUP_MONITOR_SECRET_ACCESS_KEY:?Falta BACKUP_MONITOR_SECRET_ACCESS_KEY}"

export RCLONE_CONFIG_MONITOR_TYPE=s3
export RCLONE_CONFIG_MONITOR_PROVIDER=Cloudflare
export RCLONE_CONFIG_MONITOR_ACCESS_KEY_ID="$BACKUP_MONITOR_ACCESS_KEY_ID"
export RCLONE_CONFIG_MONITOR_SECRET_ACCESS_KEY="$BACKUP_MONITOR_SECRET_ACCESS_KEY"
export RCLONE_CONFIG_MONITOR_REGION=auto
export RCLONE_CONFIG_MONITOR_ENDPOINT="https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"

threshold=8000000000
total=0
read -r -a buckets <<< "$BACKUP_MONITOR_BUCKETS"
if [[ " ${buckets[*]} " != *" $BACKUP_R2_BUCKET "* ]]; then
  echo 'BACKUP_MONITOR_BUCKETS debe incluir el bucket de backups.' >&2
  exit 1
fi
for bucket in "${buckets[@]}"; do
  usage=$(rclone --config /dev/null size --json --s3-no-check-bucket "monitor:$bucket")
  bytes=$(jq -er '.bytes | select(type == "number" and . >= 0 and floor == .)' <<< "$usage")
  printf '%s: %s bytes\n' "$bucket" "$bytes"
  total=$((total + bytes))
done

printf 'Almacenamiento actual: %s bytes de los 10 GB gratuitos (umbral de aviso: 8 GB).\n' "$total"
if (( total >= threshold )); then
  echo 'ALERTA: el almacenamiento de los buckets de R2 alcanzó los 8 GB.' >&2
  exit 1
fi
