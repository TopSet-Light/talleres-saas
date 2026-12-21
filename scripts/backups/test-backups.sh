#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
mkdir "$scratch/bin"
export PATH="$scratch/bin:$PATH"
export RESULT="$scratch/upload"
export PGHOST=postgres PGUSER=test PGDATABASE=test PGPASSWORD=ficticia
export R2_ACCOUNT_ID=ficticia BACKUP_R2_BUCKET=backup-test
export BACKUP_R2_ACCESS_KEY_ID=ficticia BACKUP_R2_SECRET_ACCESS_KEY=ficticia
export BACKUP_MONITOR_BUCKETS='backup-test photos-test'
export BACKUP_MONITOR_ACCESS_KEY_ID=ficticia BACKUP_MONITOR_SECRET_ACCESS_KEY=ficticia

cat > "$scratch/bin/pg_dump" <<'MOCK'
#!/usr/bin/env bash
for arg in "$@"; do
  if [[ "$arg" == --file=* ]]; then
    printf 'dump de prueba' > "${arg#--file=}"
  fi
done
exit "${DUMP_EXIT:-0}"
MOCK
cat > "$scratch/bin/pg_restore" <<'MOCK'
#!/usr/bin/env bash
[[ "$1" == --list && -s "$2" ]] || exit 1
exit "${RESTORE_EXIT:-0}"
MOCK
cat > "$scratch/bin/rclone" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
if [[ "$3" == copyto ]]; then
  [[ "$6" == --s3-no-head && "$8" == backup:backup-test/postgres/*.dump ]]
  cp "$7" "$RESULT"
  exit "${UPLOAD_EXIT:-0}"
fi
if [[ "$3" == cat ]]; then
  [[ "$5" == backup:backup-test/postgres/*.dump ]]
  if [[ ${CORRUPT_REMOTE:-0} == 1 ]]; then
    printf 'dump corrupto'
  else
    cat "$RESULT"
  fi
  exit "${DOWNLOAD_EXIT:-0}"
fi
if [[ "$3" == size ]]; then
  [[ "$6" == monitor:backup-test || "$6" == monitor:photos-test ]]
  printf '{"bytes":%s}\n' "${BUCKET_BYTES:-500}"
  exit "${MONITOR_EXIT:-0}"
fi
exit 1
MOCK
chmod +x "$scratch/bin/"*

./backup-postgres.sh
[[ $(cat "$RESULT") == 'dump de prueba' ]]
rm "$RESULT"
if DUMP_EXIT=1 ./backup-postgres.sh; then exit 1; fi
[[ ! -e "$RESULT" ]]
if RESTORE_EXIT=1 ./backup-postgres.sh; then exit 1; fi
[[ ! -e "$RESULT" ]]
if UPLOAD_EXIT=1 ./backup-postgres.sh; then exit 1; fi
if DOWNLOAD_EXIT=1 ./backup-postgres.sh; then exit 1; fi
if CORRUPT_REMOTE=1 ./backup-postgres.sh; then exit 1; fi

./check-r2-usage.sh
if BUCKET_BYTES=4000000000 ./check-r2-usage.sh; then exit 1; fi
if MONITOR_EXIT=1 ./check-r2-usage.sh; then exit 1; fi
if BACKUP_MONITOR_BUCKETS=photos-test ./check-r2-usage.sh; then exit 1; fi
printf 'Backup y alertas con herramientas simuladas: OK\n'
