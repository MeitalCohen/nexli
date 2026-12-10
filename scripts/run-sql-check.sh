#!/bin/sh
# Runs inside the `sql-test` Compose service (postgres:16-alpine).
# Mirrors scripts/check-sql.sh, but against the `db` service instead of a local container.
set -eu

psql_run() {
  psql -v ON_ERROR_STOP=1 -q "$@"
}

echo "→ Supabase shim"
psql_run -f /sql/scripts/supabase-shim.sql

echo "→ schema.sql"
psql_run -f /sql/supabase/schema.sql

# The host script also grants table access to anon, so the checks prove RLS alone is
# enough even if grants were too broad. Production grants nothing to anon.
echo "→ test grants"
psql_run -c "grant usage on schema public to anon, authenticated;
             grant select, insert, update, delete on all tables in schema public to anon, authenticated;
             grant execute on all functions in schema public to anon, authenticated;"

echo "→ access checks"
psql_run -f /sql/scripts/check-sql.sql

echo "SQL checks passed."
