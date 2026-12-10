#!/usr/bin/env bash
# SQL access checks through Docker Compose: a throwaway Postgres plus the schema tests.
#   ./scripts/docker-sql-check.sh
set -euo pipefail

cd "$(dirname "$0")/.."

if docker compose version >/dev/null 2>&1; then
  COMPOSE=(docker compose)
elif command -v docker-compose >/dev/null 2>&1; then
  COMPOSE=(docker-compose)
else
  echo "Docker Compose is required (docker compose or docker-compose)." >&2
  exit 1
fi

cleanup() {
  "${COMPOSE[@]}" --profile test down -v --remove-orphans >/dev/null 2>&1 || true
}
trap cleanup EXIT

# Start from a clean database: the checks insert fixed rows and expect a fresh schema.
"${COMPOSE[@]}" --profile test down -v --remove-orphans >/dev/null 2>&1 || true

set +e
"${COMPOSE[@]}" --profile test up \
  --abort-on-container-exit \
  --exit-code-from sql-test \
  db sql-test
status=$?
set -e

if [ "$status" -ne 0 ]; then
  echo "" >&2
  echo "SQL checks failed (exit $status)." >&2
  exit "$status"
fi

echo "SQL checks passed."
