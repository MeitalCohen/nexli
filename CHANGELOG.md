# Changelog

All notable changes to Nexli are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

The version lives in [`package.json`](package.json) and [`VERSION`](VERSION); both must
match the newest heading below. `npm run release -- patch|minor|major` updates all three
and creates the git tag. See [docs/VERSIONING.md](docs/VERSIONING.md).

## [Unreleased]

Nothing yet.

## [1.0.0] - 2026-12-10

The first tagged release: Nexli is live at <https://nexli-lists.netlify.app/> and the
project is ready to hand to other people.

### Added

- **Lists** with a title, subject, emoji, colour and default currency, created from the
  home page or the empty state.
- **Items** with a photo (uploaded file or pasted image URL), note, optional price in
  shekels or dollars, and per-item currency totals in the *Bought so far* card.
- **Buying details** — ticking an item asks where and when it was bought, with an
  optional price. Skipping keeps the *Where & when?* link on the row.
- **Per-person arrangement** — drag lists and items with the handle, or use the keyboard;
  the order is stored per user (`list_order` in cloud mode, this browser in demo mode).
- **Search and sort** — search lists on the home page, search inside a list, and sort open
  items by manual order, name or date added.
- **Duplicate protection** — item names are unique per list, case-insensitively, enforced
  in the UI and by a database trigger plus unique index.
- **Deleted items** — deleting is soft for 30 days, with restore and *delete forever*;
  expired rows are purged by `pg_cron` where available and filtered on read everywhere.
- **Archive** — finishing a list offers to move it to the archive, where it can be
  restored or deleted for good.
- **Authorship** — lists record their creator and date; items record who added them.
  Contributors are listed as initials, stamped by database triggers rather than the client.
- **Sharing with people** — the owner invites by email as *can view* or *can edit*,
  changes roles, removes access, and members can leave without deleting the list.
- **One-time share links** — a link is redeemed once and swapped for a browser-held
  session; owner can rotate or revoke links. Public access goes through `share_*`
  `SECURITY DEFINER` functions, never table grants to `anon`.
- **Snapshot links** — in demo mode a list is compressed into the URL itself
  (`deflate-raw` + base64url) and can be imported as a copy.
- **Dark mode** follows the system with a one-tap toggle.
- **Demo mode** with three seeded lists, no account required, backed by `localStorage`.

### Database

- `supabase/schema.sql`: tables, indexes, triggers, row-level security, data API grants,
  storage bucket and policies, realtime publication, share functions and the nightly
  `purge_deleted_items()` job.
- `scripts/supabase-shim.sql` plus `scripts/check-sql.sql`: a throwaway Postgres harness
  that exercises owner, member, editor, viewer, stranger and anonymous share-link access.

### Deployment and operations

- Live static site on **Netlify** ([`netlify.toml`](netlify.toml)) with security and cache
  headers, and documentation for Cloudflare Pages, Vercel and GitHub Pages.
- **Docker**: multi-stage production image serving `dist` through nginx, plus Compose
  profiles for production, hot-reloading development and the Postgres SQL tests.
- **Versioning**: single source in `package.json`, `VERSION`, CHANGELOG, the app footer and
  profile dialog showing the version, and a deployed `/version.json` for release checks.
- **Tests**: Vitest unit suite, SQL access tests and the headless-Chrome walkthrough, all
  wired into GitHub Actions.
- MIT license, contributor and security guides, issue/PR templates, Dependabot and a
  weekly Supabase keep-alive workflow.
