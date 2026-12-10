#!/usr/bin/env bash
# SQL access tests against a disposable Postgres — no Supabase project needed.
#
#   ./scripts/check-sql.sh              # port 55432
#   ./scripts/check-sql.sh 55440        # another port
#   POSTGRES_IMAGE=postgres:17-alpine ./scripts/check-sql.sh
#
# Applies scripts/supabase-shim.sql, supabase/schema.sql and scripts/check-sql.sql,
# then removes the container. For the Compose version, see scripts/docker-sql-check.sh.
set -euo pipefail

cd "$(dirname "$0")/.."

PORT="${1:-${POSTGRES_TEST_PORT:-55432}}"
NAME="${POSTGRES_CONTAINER:-nexli-pg-test}"
IMAGE="${POSTGRES_IMAGE:-postgres:16-alpine}"

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is required for the SQL checks." >&2
  exit 1
fi

cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then
    echo "" >&2
    echo "── Last database logs ─────────────────────────────────────────" >&2
    docker logs "$NAME" 2>&1 | tail -40 >&2 || true
    echo "───────────────────────────────────────────────────────────────" >&2
  fi
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  exit "$status"
}
trap cleanup EXIT

docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run --rm -d --name "$NAME" \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=postgres \
  -p "${PORT}:5432" \
  "$IMAGE" >/dev/null

echo "→ Waiting for Postgres on :$PORT"
ready=0
for _ in $(seq 1 30); do
  if docker exec "$NAME" pg_isready -U postgres -d postgres -q; then
    ready=1
    break
  fi
  sleep 1
done
if [ "$ready" != "1" ]; then
  echo "Postgres did not become ready in time." >&2
  exit 1
fi

# -q keeps the schema output readable; -v makes any failure fatal.
psql_run() {
  docker exec -i -e PGOPTIONS='--client-min-messages=warning' "$NAME" \
    psql -U postgres -v ON_ERROR_STOP=1 -q "$@"
}

echo "→ Supabase shim"
psql_run < scripts/supabase-shim.sql

echo "→ schema.sql"
psql_run < supabase/schema.sql

# Grant to anon too, on purpose: the checks then prove RLS alone protects the data,
# even if table grants were broader than they should be. Production grants anon nothing.
echo "→ test grants"
psql_run -c "grant usage on schema public to anon, authenticated;
             grant select, insert, update, delete on all tables in schema public to anon, authenticated;
             grant execute on all functions in schema public to anon, authenticated;"

echo "→ access checks"
psql_run < scripts/check-sql.sql

echo "SQL checks passed."
