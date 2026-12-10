## What changed

<!-- One or two sentences, user-facing where possible. -->

## Why

<!-- The problem or request behind it. -->

## How I checked it

- [ ] `npm run verify` (version, typecheck, unit tests, build)
- [ ] `npm run test:sql` (if the schema or RLS changed)
- [ ] `npm run test:ui` (if behaviour or copy changed, with screenshots)
- [ ] `./scripts/docker-smoke.sh` (if Docker, nginx or build config changed)

## Notes for the reviewer

<!-- Screenshots, follow-ups, deployment steps, schema applied first, etc. -->

## Checklist

- [ ] `CHANGELOG.md` has a note under `## [Unreleased]`
- [ ] No `.env.local`, secret key, `dist/`, `node_modules/` or `.shots/` in the diff
- [ ] The SQL change (if any) is idempotent and applied to Supabase before the frontend deploy
- [ ] The version was not edited by hand (use `npm run release`)
