#!/usr/bin/env bash
# Builds the production image, runs it, and checks that it serves what it should.
#   ./scripts/docker-smoke.sh
#   IMAGE=nexli:1.0.0 SKIP_BUILD=1 ./scripts/docker-smoke.sh
set -euo pipefail

cd "$(dirname "$0")/.."

IMAGE="${IMAGE:-nexli:smoke}"
PORT="${PORT:-18080}"
CONTAINER="nexli-smoke-$$"
VERSION="$(node -p "require('./package.json').version")"
BASE="http://127.0.0.1:${PORT}"

cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
}
trap cleanup EXIT

if [ "${SKIP_BUILD:-0}" != "1" ]; then
  echo "→ Building $IMAGE"
  docker build --tag "$IMAGE" --build-arg APP_COMMIT="${APP_COMMIT:-smoke}" .
fi

echo "→ Starting $IMAGE on :$PORT"
docker run -d --name "$CONTAINER" -p "127.0.0.1:${PORT}:8080" "$IMAGE" >/dev/null

echo "→ Waiting for health"
ready=0
for _ in $(seq 1 60); do
  if curl -fsS "$BASE/healthz" >/dev/null 2>&1; then
    ready=1
    break
  fi
  if ! docker inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null | grep -q true; then
    break
  fi
  sleep 1
done

if [ "$ready" != "1" ]; then
  echo "Container did not become healthy." >&2
  docker logs "$CONTAINER" >&2 || true
  exit 1
fi

failures=0
pass() { echo "PASS  $1"; }
fail() { echo "FAIL  $1${2:+ — $2}" >&2; failures=$((failures + 1)); }
expect_eq() {
  if [ "$2" = "$3" ]; then pass "$1"; else fail "$1" "expected “$3”, got “$2”"; fi
}

HEALTH="$(curl -fsS "$BASE/healthz")"
expect_eq "health endpoint returns ok" "$HEALTH" "ok"

INDEX="$(curl -fsS "$BASE/")"
case "$INDEX" in
  *'<div id="root">'*) pass "the app shell is served" ;;
  *) fail "the app shell is served" ;;
esac
case "$INDEX" in
  *"name=\"nexli-version\" content=\"$VERSION\""*) pass "index.html is stamped with v$VERSION" ;;
  *) fail "index.html is stamped with v$VERSION" ;;
esac

VERSION_JSON="$(curl -fsS "$BASE/version.json")"
JSON_VERSION="$(printf '%s' "$VERSION_JSON" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{console.log(JSON.parse(d).version)}catch{console.log('invalid')}})")"
expect_eq "version.json reports v$VERSION" "$JSON_VERSION" "$VERSION"

VERSION_HEADERS="$(curl -fsSI "$BASE/version.json" | tr 'A-Z' 'a-z')"
case "$VERSION_HEADERS" in
  *cache-control:*no-store*) pass "version.json is not cached" ;;
  *) fail "version.json is not cached" ;;
esac

ASSET_JS="$(printf '%s' "$INDEX" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const m=d.match(/\\/assets\\/[^\"']+\\.js/);console.log(m?m[0]:'')})")"
if [ -n "$ASSET_JS" ]; then
  pass "the hashed JavaScript bundle is referenced"
  ASSET_HEADERS="$(curl -fsSI "$BASE$ASSET_JS" | tr 'A-Z' 'a-z')"
  case "$ASSET_HEADERS" in
    *cache-control:*immutable*) pass "hashed assets are cached forever" ;;
    *) fail "hashed assets are cached forever" ;;
  esac
  if [ "$(curl -fsS "$BASE$ASSET_JS" | grep -c "Nexli")" -gt 0 ]; then
    pass "the JavaScript bundle is served"
  else
    fail "the JavaScript bundle is served"
  fi
else
  fail "the hashed JavaScript bundle is referenced"
fi

ASSET_CSS="$(printf '%s' "$INDEX" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const m=d.match(/\\/assets\\/[^\"']+\\.css/);console.log(m?m[0]:'')})")"
if [ -n "$ASSET_CSS" ] && [ "$(curl -fsS "$BASE$ASSET_CSS" | grep -c ':root')" -gt 0 ]; then
  pass "the stylesheet is served"
else
  fail "the stylesheet is served"
fi

case "$(curl -fsS "$BASE/some/deep/link")" in
  *'<div id="root">'*) pass "unknown paths fall back to the app (hash routing)" ;;
  *) fail "unknown paths fall back to the app (hash routing)" ;;
esac

INDEX_HEADERS="$(curl -fsSI "$BASE/" | tr 'A-Z' 'a-z')"
case "$INDEX_HEADERS" in
  *x-content-type-options:*nosniff*) pass "X-Content-Type-Options is set" ;;
  *) fail "X-Content-Type-Options is set" ;;
esac
case "$INDEX_HEADERS" in
  *content-security-policy:*) pass "Content-Security-Policy is set" ;;
  *) fail "Content-Security-Policy is set" ;;
esac

if [ "$failures" -ne 0 ]; then
  echo "" >&2
  echo "$failures Docker smoke check(s) failed." >&2
  docker logs "$CONTAINER" >&2 || true
  exit 1
fi

echo ""
echo "Docker smoke checks passed for $IMAGE (Nexli v$VERSION)."
