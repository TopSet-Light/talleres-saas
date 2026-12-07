#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
scratch=$(mktemp -d)
project="tsgarage-prod-test-$(openssl rand -hex 6)"
compose=(docker compose --project-name "$project" --env-file "$scratch/test.env"
  -f docker-compose.prod.yml -f "$scratch/ports.yml")

cleanup() {
  "${compose[@]}" down --volumes
  rm -rf "$scratch"
}

cat > "$scratch/test.env" <<EOF
POSTGRES_USER=talleres_test
POSTGRES_DB=talleres_test
POSTGRES_PASSWORD=$(openssl rand -hex 32)
APP_URL=https://tsgarage.example.test
RESEND_API_KEY=clave-ficticia
MAIL_FROM=no-reply@example.test
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
EOF
cat > "$scratch/ports.yml" <<'EOF'
services:
  frontend:
    ports:
      - '127.0.0.1::80'
EOF
trap cleanup EXIT

"${compose[@]}" up -d --build --wait --wait-timeout 180
url="http://$("${compose[@]}" port frontend 80)"

health() {
  local status
  status=$(curl --silent --show-error --max-time 8 --output "$scratch/body" \
    --write-out '%{http_code}' "$url/api/health")
  [[ "$status" == "$1" && $(cat "$scratch/body") == "$2" ]]
}

ok='{"status":"ok","database":"ok"}'
unavailable='{"status":"unavailable","database":"unavailable"}'
health 200 "$ok"
echo 'Salud con PostgreSQL disponible: OK'
curl --fail --silent --show-error "$url/index.html" > "$scratch/index"
curl --fail --silent --show-error "$url/clientes" > "$scratch/route"
cmp "$scratch/index" "$scratch/route"
[[ $(curl --silent --output /dev/null --write-out '%{http_code}' "$url/api/inexistente") == 404 ]]
[[ $(curl --silent --output /dev/null --write-out '%{http_code}' "$url/assets/inexistente.js") == 404 ]]
echo 'Recarga de rutas de React y respuestas 404: OK'

"${compose[@]}" exec -T api pnpm db:status
"${compose[@]}" exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
CREATE TABLE compose_smoke_test (value text NOT NULL);
INSERT INTO compose_smoke_test VALUES ('persistente');
SQL
"${compose[@]}" exec -T api sh -c 'mkdir -p "$FILES_DIR" && echo persistente > "$FILES_DIR/compose-smoke-test.txt"'

"${compose[@]}" stop postgres
health 503 "$unavailable"
echo 'Salud con PostgreSQL detenido: OK'
"${compose[@]}" up -d --force-recreate --wait --wait-timeout 180 postgres api
for attempt in {1..10}; do
  if health 200 "$ok"; then
    break
  fi
  sleep 1
done
health 200 "$ok"
[[ $("${compose[@]}" exec -T postgres sh -c 'psql -At -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT value FROM compose_smoke_test"') == persistente ]]
[[ $("${compose[@]}" exec -T api sh -c 'cat "$FILES_DIR/compose-smoke-test.txt"') == persistente ]]
echo 'Recuperación y persistencia de la base y de los archivos: OK'
