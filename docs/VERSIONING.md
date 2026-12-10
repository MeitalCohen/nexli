# Versioning Nexli

Nexli is versioned with [Semantic Versioning](https://semver.org/). **1.0.0** is the first
tagged release and is what runs at <https://nexli-lists.netlify.app/>.

## Where the version lives

| File | What it holds | Who updates it |
| --- | --- | --- |
| [`package.json`](../package.json) | `version` — the single source of truth | `npm run release` |
| [`VERSION`](../VERSION) | the same number, for tools that do not read JSON | `npm run release` |
| [`package-lock.json`](../package-lock.json) | root `version` and `packages[""].version` | `npm run release` |
| [`CHANGELOG.md`](../CHANGELOG.md) | a `## [x.y.z]` heading with release notes | `npm run release` (notes by you) |
| Git tags | annotated `vX.Y.Z` tag on the release commit | `npm run release` |
| [`src/lib/version.ts`](../src/lib/version.ts) | reads injected build constants | never — derived |

The app never hard-codes a version string. [`build-meta.ts`](../build-meta.ts) reads
`package.json` and `git rev-parse`, and Vite injects the values:

- `__APP_VERSION__` — `1.0.0`
- `__BUILD_SHA__` — the short commit, or `APP_COMMIT` in CI
- `__BUILD_TIME__` — the build timestamp

Those are shown in the home page footer and the **Your name** dialog. A production build
also writes **`/version.json`** and adds
`<meta name="nexli-version">` / `<meta name="nexli-build">` to `index.html`:

```json
{
  "name": "nexli",
  "version": "1.0.0",
  "commit": "22353f0",
  "builtAt": "2026-12-10T18:00:00.000Z"
}
```

## Check the deployed version

```bash
curl -s https://nexli-lists.netlify.app/version.json
```

The repository's CI runs `npm run version:check` on every push and `--tag vX.Y.Z` on tag
builds, so a release whose files disagree can never publish silently.

## When to bump what

| Change | Bump | Example |
| --- | --- | --- |
| New user-visible feature, backwards compatible | **minor** | add a "favourites" list |
| Bug fix or internal change, no behaviour change | **patch** | fix a timezone display bug |
| Breaking change for users, data, or the API/schema | **major** | remove snapshot links, incompatible SQL change |

Pre-release identifiers (`1.1.0-rc.1`) are valid: pass the exact string to the release
script. They sort before the final version and are useful for testing a deploy.

## Cutting a release

1. Make your changes and commit them. Put user-facing notes under `## [Unreleased]` in
   [`CHANGELOG.md`](../CHANGELOG.md) as you go.
2. Make sure the tree is clean and everything passes:

   ```bash
   npm run version:check   # files agree before the bump
   npm run verify          # typecheck + unit tests + production build
   ```

3. Bump, commit and tag in one step:

   ```bash
   npm run release -- patch     # or minor / major / 1.2.0
   ```

   The script refuses a dirty tree unless you pass `--allow-dirty`, moves the Unreleased
   notes under the new heading, commits `chore(release): vX.Y.Z` and creates the annotated
   tag. `--dry-run` prints what it would do; `--no-tag` skips the tag.

4. Push the commit and the tag:

   ```bash
   git push --follow-tags
   ```

5. The tag triggers [`.github/workflows/release.yml`](../.github/workflows/release.yml),
   which re-runs the checks, attaches `nexli-dist.zip` to the GitHub release, and extracts
   the release notes from the CHANGELOG. Netlify rebuilds the site from the pushed commit.

6. Verify the deployment picked up the new version:

   ```bash
   curl -s https://nexli-lists.netlify.app/version.json
   ```

## Versioning the database

`supabase/schema.sql` is deliberately **idempotent and forward-only**: every change is an
`alter table … add column if not exists`, `drop policy if exists … create policy`, or
`create or replace function`, so running the newest file against an older project upgrades
it in place. There is no migrations table to keep in sync.

Practical rules:

- A schema change ships in the same release as the app code that needs it.
- Note schema changes in the CHANGELOG under **Database**.
- Apply the schema **before** the frontend deploy that depends on it, then run the checks
  in [docs/SQL.md](SQL.md#verifying-an-install).
- Changing the shape of a table (renaming, dropping, type changes) is a **major** bump and
  needs a migration plan for existing data.

## Release history

| Version | Date | What changed |
| --- | --- | --- |
| 1.0.0 | 2026-12-10 | First public release: lists, items, buying details, sharing, archive, Docker, tests and CI. |

Older untagged development commits are recorded in `git log`; the CHANGELOG starts with
the first real release.
