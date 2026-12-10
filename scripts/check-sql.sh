#!/usr/bin/env bash
# Spin up a throwaway Postgres, apply Supabase shims + schema, run access checks.
set -euo pipefail
PORT="${1:-55432}"
NAME="gather-pg-test"

docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run --rm -d --name "$NAME" -e POSTGRES_PASSWORD=postgres -p "$PORT:5432" postgres:16-alpine >/dev/null

trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true' EXIT

for _ in $(seq 1 30); do
  if docker exec "$NAME" pg_isready -U postgres -q; then break; fi
  sleep 1
done

psql() { docker exec -i -e PGOPTIONS='--client-min-messages=warning' "$NAME" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }

psql < scripts/supabase-shim.sql
psql < supabase/schema.sql
psql -c "grant usage on schema public to anon, authenticated;
         grant select, insert, update, delete on all tables in schema public to anon, authenticated;
         grant execute on all functions in schema public to anon, authenticated;"
psql < scripts/check-sql.sql
