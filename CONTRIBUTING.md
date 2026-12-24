# Contributing to Nexli

Thanks for helping. This is a small React + Supabase app, and the goal is to keep it
easy to run, easy to check and safe to deploy.

## Set up

```bash
node -v          # 20.19+ (22 recommended; see .nvmrc)
npm ci
npm run dev      # http://localhost:5180, demo mode, no config needed
```

Demo mode needs no backend. To work on accounts and sharing, copy `.env.example` to
`.env.local` and fill in the Supabase values — see [docs/DEPLOY.md](docs/DEPLOY.md).

## Before you open a pull request

```bash
npm run verify              # version consistency + typecheck + unit tests + build
npm run test:sql            # schema and RLS behaviour (needs Docker)
npm run test:ui             # browser walkthrough (needs the dev server + Chrome)
./scripts/docker-smoke.sh   # the production image
```

`npm run verify` is the minimum; run the SQL test whenever `supabase/schema.sql` changes,
and the UI test whenever behaviour or copy changes. CI runs all of them.

Screenshots from `npm run test:ui` land in `.shots/` and are ignored by git.

## What goes where

| Area | Files |
| --- | --- |
| UI and features | `src/components`, `src/pages`, `src/state`, `src/hooks` |
| Data layer | `src/lib/backend.ts` (interface), `backends/local.ts` (demo), `backends/cloud.ts` (Supabase) |
| Pure helpers | `src/lib/*.ts` — these have unit tests in `tests/` |
| Picture lookups | `src/lib/picture-search.ts` (sources, ranking, cache), `src/components/PictureFinder.tsx` (the strip) |
| Database | `supabase/schema.sql` — the single source of truth, documented in [docs/SQL.md](docs/SQL.md) |
| Tests | `tests/` (Vitest), `scripts/check-sql.sql`, `scripts/ui-check.mjs` |
| Docker | `Dockerfile`, `docker-compose.yml`, `docker/nginx.conf` |

## Database changes

There is no migrations directory. Change `supabase/schema.sql` directly and keep it
idempotent (`if not exists`, `create or replace`, `drop … if exists` first):

1. Update the schema.
2. Add or extend assertions in `scripts/check-sql.sql` for the new access rules.
3. Run `npm run test:sql`.
4. Add a **Database** bullet to `CHANGELOG.md`.
5. Apply it to the Supabase project **before** the frontend release, then run the
   verification queries in [docs/SQL.md](docs/SQL.md#verifying-an-install).

## Versioning

The version is SemVer, sourced from `package.json`; `VERSION`, `package-lock.json` and
`CHANGELOG.md` must agree. Do not edit them by hand for a release:

```bash
npm run release -- patch   # or minor / major / 1.2.0
```

Add user-facing notes under `## [Unreleased]` in `CHANGELOG.md` as part of your PR. See
[docs/VERSIONING.md](docs/VERSIONING.md).

## Commits and pull requests

- Keep commits focused. [Conventional Commits](https://www.conventionalcommits.org/) are
  welcome (`feat:`, `fix:`, `docs:`, `test:`, `chore:`), and release commits use
  `chore(release): vX.Y.Z`.
- Describe the user-visible change and how you checked it.
- Include screenshots for UI changes, and refresh the committed ones in `docs/` when the
  screen you touched appears in the README or a `docs/*.md`.
- Do not commit `.env.local`, `dist/`, `node_modules/` or `.shots/`.

## Security

Never put the Supabase **secret**/`service_role` key in the app or in a commit. The
publishable key is public by design. See [SECURITY.md](SECURITY.md) for reporting a
vulnerability.
