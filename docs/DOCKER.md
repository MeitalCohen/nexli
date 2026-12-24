# Run Nexli in Docker

Nexli is a static single-page app, so the production image is a two-stage build: Node runs
`npm run build`, then nginx serves `dist/`. There is no server process to maintain and no
database in the container — Supabase stays external.

| Service | Image | URL | Purpose |
| --- | --- | --- | --- |
| `web` | built from [`Dockerfile`](../Dockerfile) | <http://localhost:8080> | Production-style nginx with the built app |
| `dev` | `node:22-alpine` | <http://localhost:5180> | Vite dev server with hot reload |
| `db` + `sql-test` | `postgres:16-alpine` | — | Throwaway Postgres running the SQL access tests |

Compose profiles keep `dev` and the tests out of the default `docker compose up`.

## Production image

```bash
# build and run (demo mode: no Supabase — data stays in the browser)
docker compose up -d --build
open http://localhost:8080

# with Supabase, VITE_* values are build-time
VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co \
VITE_SUPABASE_ANON_KEY=sb_publishable_YOUR_KEY \
docker compose up -d --build

docker compose logs -f web
docker compose down
```

Or without Compose:

```bash
docker build -t nexli:1.0.0 .
docker run --rm -p 8080:8080 nexli:1.0.0
```

It runs as a normal container: `GET /healthz` returns `200 ok`, `/version.json` returns the
version and commit, `/assets/*` is cached forever (the filenames are hashed), and every
other path falls back to `index.html`. The nginx config also sets CSP, `nosniff`,
`X-Frame-Options`, `Referrer-Policy` and `Permissions-Policy`, and enables gzip.

### Configuration

| Build arg | Becomes | Notes |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | inlined by Vite | Empty means demo mode |
| `VITE_SUPABASE_ANON_KEY` | inlined by Vite | Publishable/anon key only — **never** the secret key |
| `APP_COMMIT` | `__BUILD_SHA__` and `version.json` | Defaults to `unknown`; CI passes the commit |
| `NODE_VERSION` | build-stage Node | Defaults to `22` |

Compose reads the two `VITE_*` values from the shell or a local `.env` file. Because Vite
inlines them, changing them requires a **rebuild**, not a restart:

```bash
docker compose build web && docker compose up -d web
```

The final image contains no `.env` file, no `node_modules`, no source and no secret.
Publishable keys are public by design; RLS protects the data (see
[docs/SQL.md](SQL.md#security-notes)).

### Release a new version

```bash
npm run release -- patch        # bumps files + git tag
NEXLI_VERSION=$(node -p "require('./package.json').version") docker compose build web
docker compose up -d web
```

Compose names the image `nexli:${NEXLI_VERSION:-dev}`, so a plain
`docker compose build` is a local `nexli:dev`; set `NEXLI_VERSION` to tag it with the
release version. Verify the running container with:

```bash
curl -s http://localhost:8080/version.json
```

## Development container

```bash
docker compose --profile dev up           # http://localhost:5180
docker compose --profile dev down
```

It runs `npm ci` once into a named volume, bind-mounts the source, and forwards the Vite
port. Pass Supabase values the same way as above; without them it opens in demo mode with
the seeded lists.

## SQL tests in Docker

```bash
./scripts/docker-sql-check.sh             # Compose: db + sql-test, clean run
npm run test:sql                          # host script, disposable container, no Compose
npm run test:sql:docker                   # same as docker-sql-check.sh
```

Both apply `scripts/supabase-shim.sql`, `supabase/schema.sql` and `scripts/check-sql.sql`
with `ON_ERROR_STOP=1`, then tear everything down. The Compose database uses `tmpfs`, so no
test data is left behind.

## Smoke test the image

```bash
./scripts/docker-smoke.sh
# or against an image you just built
IMAGE=nexli:1.0.0 SKIP_BUILD=1 ./scripts/docker-smoke.sh
```

It builds the image, starts it on a private port, waits for `/healthz`, then checks the app
shell, the version stamp, `/version.json`, cache headers, asset delivery, SPA fallback and
the security headers. It is the same check CI runs.

## Deploying the image

The image can go anywhere that runs a container — Fly.io, Railway, Render, a VPS behind
Caddy, or Kubernetes:

```bash
docker build -t registry.example.com/nexli:1.0.0 \
  --build-arg VITE_SUPABASE_URL="$VITE_SUPABASE_URL" \
  --build-arg VITE_SUPABASE_ANON_KEY="$VITE_SUPABASE_ANON_KEY" \
  --build-arg APP_COMMIT="$(git rev-parse --short HEAD)" .
docker push registry.example.com/nexli:1.0.0
```

Serve port `8080` and point the health check at `/healthz`. For the managed static hosts
(Netlify, Cloudflare Pages, Vercel) the image is unnecessary — see
[docs/DEPLOY.md](DEPLOY.md).

## Notes and limits

- **The image is static.** There is no Node server, no API and no upload handling in it;
  photos go to Supabase Storage from the browser.
- **Picture lookups need outbound HTTPS.** *Find a picture* calls Open Library, Wikimedia
  Commons and Openverse from the browser; `docker/nginx.conf`'s CSP already allows those
  three. A network policy that blocks outbound traffic to them only makes the finder come
  back empty — the rest of the app keeps working.
- **No TLS in the container.** Put it behind a reverse proxy/load balancer, or use the
  managed hosts which provide HTTPS.
- **Demo data is per browser.** A container restart does not wipe lists; `localStorage`
  does that per visitor.
- **nginx runs as its default user.** If your platform requires a non-root container, base
  the runtime stage on `nginxinc/nginx-unprivileged` and keep `listen 8080`.
