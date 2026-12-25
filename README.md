# Nexli

**v1.0.0** · [**Live site →**](https://nexli-lists.netlify.app/) ·
[Deploy guide](docs/DEPLOY.md) · [Docker](docs/DOCKER.md) ·
[SQL reference](docs/SQL.md) · [Versioning](docs/VERSIONING.md)

Shopping lists for the things you actually collect — board games, groceries, birthday
presents. Each list has a name and a subject, items with photos and notes, a "bought" tick
with store / date / price, drag-to-reorder, and sharing that works for people without an
account. Arrange them however you like; Nexli keeps count.

**Deployed:** <https://nexli-lists.netlify.app/> — static frontend on Netlify, data,
accounts, photos and realtime on Supabase. This release adds the version stamp: once the
v1.0.0 build is deployed, the footer shows it and `/version.json` reports the build.

![The lists overview](docs/home.png)

> **First deploy?** Follow the [step-by-step deployment guide](docs/DEPLOY.md). It walks
> through Supabase, free hosting, and the exact auth settings that make sign-up and
> sign-in work in about half an hour.

## What it does

- **Several lists at once** — name, subject, emoji, colour and currency per list.
- **Arrange them your way** — drag the handle on any card to move a list where you want it.
  The order is personal: rearranging your page never changes someone else's.
- **Items with detail** — photo, note, and a bought tick. Ticking something opens a small
  *where, when and how much* popup (skip it and add the details later), then moves the item
  to the top of the **Bought** group — last marked, first listed.
- **Photos from a file or a link** — tap the photo tile to add or replace one, or paste an
  image URL (Google Images result links are converted). The picture is previewed before
  saving, and a dead link is flagged instead of silently failing.
- **Shekels or dollars per item** — pick ₪ or $ when you record a price; the *Bought so
  far* card keeps a separate total for each currency.
- **Find anything fast** — search your lists on the home page, or search inside a list by
  name (bought and open items alike).
- **No accidental duplicates** — a name can only appear once per list (case-insensitive).
  Adding or renaming to a name that already exists is refused with a warning.
- **Sort the open items** — by name (A–Z) or by when they were added; bought items keep
  their newest-first order.
- **Or browse it as pictures** — flip a list to a wall of photos with the names in small
  type underneath, and back to rows whenever you like. Each list remembers its own choice.
- **Pictures found for you** — *Find a picture* offers six candidates from Open Library,
  Wikimedia Commons and Openverse, credit included; a per-list **Auto pictures** switch can
  fill new items in without asking. See [below](#pictures-without-hunting-for-them).
- **Rearrange anything** — drag the handle, or use the keyboard (space, arrows).
- **Nothing disappears by accident** — deleting an item moves it to the list's **Deleted**
  section, crossed out at the end of the list, for 30 days. Restore it, or remove it for good.
- **An archive for finished lists** — when the last item is ticked off, Nexli asks whether to
  move the list to the archive. Archived lists have their own page and come back in one click.
- **Light and dark** — follows your system by default, with a one-tap toggle in the top bar.
- **Who made it, and when** — every list records its creator and creation date, and shows
  the people who contributed as initials (`Meital Cohen` → **MC**, `Nimrod Vein` → **NV**).
- **Share outside the app** — a one-time link, WhatsApp, or email. Links can be **view
  only** or **can edit**, expire after the first open, and can be switched off again.
- **You decide who can do what** — the list's creator invites people by email and sets each
  of them to **can view** or **can edit**, then changes or removes their access at any time,
  like a shared Google Doc. Everyone with access sees who else is on the list — only the
  owner can change it.
- **Works offline / without any setup** — with no backend configured it runs in demo mode
  and saves everything in your browser. Sharing then packs a read-only snapshot into the
  link itself.

| List view | On a phone |
| --- | --- |
| ![A board games list](docs/list.png) | ![Mobile list](docs/mobile.png) |

![Dark theme](docs/dark.png)

Deleted items wait at the end of the list for 30 days, and finished lists move to the archive:

| Deleted section | Archive |
| --- | --- |
| ![Deleted items](docs/deleted.png) | ![Archive](docs/archive.png) |

## Run it locally

```bash
npm ci               # Node 20.19+; .nvmrc pins 22
npm run dev          # http://localhost:5180
```

That is the **demo mode**: no accounts, no config, data in `localStorage`. It opens with
three seeded lists so you can try everything immediately.

```bash
npm run build        # typecheck + production bundle in dist/
npm run preview      # serve the production build on :4173
npm run verify       # version check + typecheck + unit tests + build
```

## Docker

The whole app runs as a two-stage image: Node builds `dist/`, nginx serves it.

```bash
docker compose up -d --build        # http://localhost:8080
docker compose --profile dev up     # hot-reloading dev server on :5180
./scripts/docker-sql-check.sh       # Postgres + schema access tests
./scripts/docker-smoke.sh           # build the image and check what it serves
```

Supabase values are build-time (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`); without
them the image serves demo mode. See [docs/DOCKER.md](docs/DOCKER.md) for build args,
health checks, cache/CSP headers and self-hosting notes.


## Two modes

| | Demo mode | Cloud mode |
| --- | --- | --- |
| Setup | none | a Supabase project (~10 min) |
| Where data lives | this browser | Supabase (Postgres) |
| Accounts | no | email + password |
| Share with other people | read-only snapshot link | real links + invites, live updates |
| People with access | roles saved in this browser (a preview) | real accounts, enforced by the database |
| Editing together | — | yes, with roles |

Both modes use the same UI. The backend is chosen at startup by
[`src/lib/supabase.ts`](src/lib/supabase.ts): if `VITE_SUPABASE_URL` and
`VITE_SUPABASE_ANON_KEY` are present it loads the Supabase backend, otherwise the local one.

## Connect Supabase (once, ~10 minutes)

The full walkthrough, including what you should see after each step and how to fix the
common failures, is in [docs/DEPLOY.md](docs/DEPLOY.md).

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste the whole of [`supabase/schema.sql`](supabase/schema.sql) and
   press **Run**. It creates the tables, access rules, sharing functions, the photo bucket
   and realtime. It is safe to run again — and if you connected an earlier version, running
   it again adds anything newer. Every table, policy, function and trigger is documented in
   [docs/SQL.md](docs/SQL.md), with verification queries.
3. **Authentication → Sign In / Providers → Email**: turn **off** "Confirm email" so people
   can sign up and sign in immediately. Supabase's built-in mailer only delivers to your
   Supabase team's addresses and is capped at 2 messages per hour, so confirmation is not
   usable for regular visitors unless you configure your own SMTP server.
4. **Authentication → URL Configuration**: set *Site URL* to your deployed URL and add
   `http://localhost:5180/**` and `https://your-site/**` to the redirect URLs. This matters
   for email links (and for sign-in providers, if you ever turn them on).
5. **Project Settings → API Keys** (or the **Connect** dialog): copy the project URL and the
   **publishable** key (`sb_publishable_...`, or the legacy `anon` public key) into
   `.env.local`:

   ```bash
   cp .env.example .env.local
   ```

   ```dotenv
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=sb_publishable_your-key
   ```

   The variable name is historical; it accepts the publishable key. Never use the
   secret/`service_role` key here.

6. Restart `npm run dev`. You will now get the sign-in screen.

### What the schema sets up

- `lists`, `items`, `list_members`, `share_links` and `list_order` with row-level security.
- Explicit `grant` statements for `authenticated` and `service_role`. Newer Supabase projects
  no longer expose new tables automatically; without these grants PostgREST returns
  `permission denied for table …`. RLS still decides which rows each role can touch.
- Roles per list: **owner** (creator), **editor**, **viewer**. Members are matched by email
  from the JWT, so an invite works as soon as that person signs in.
- Only the owner can insert, update or delete `list_members` rows; everyone who can read a
  list can read its member list, which is what the **People with access** dialog shows.
  A member can end their own access through `leave_list`, which deletes only their own row —
  the list itself is owner-only and can never be deleted by a member.
  Invited addresses are lower-cased by a trigger, and the owner cannot be added as their own
  member.
- Public links are **not** table access: a visitor only calls `share_read`,
  `share_item_add`, `share_item_update`, `share_item_delete`, `share_reorder` and
  `share_list_update` — all `SECURITY DEFINER` functions that validate the token and its
  role. Revoking a link deletes the row and the link stops working instantly.
- A public `item-images` storage bucket; uploads are restricted to `your-user-id/...`.
- Realtime publication on `items`, so two people editing the same list see each other's
  changes.
- `owner_name` on lists and `created_by` / `created_by_name` on items, stamped by triggers
  from the caller's token, so authorship cannot be spoofed.
- `checked_at` on items, which keeps the Bought group in "last marked first" order.
- `list_order` (one row per user and list) for each person's own arrangement, protected by
  row-level security.
- `purge_deleted_items()`, scheduled nightly with `pg_cron` where it is available, which
  removes items 30 days after they were deleted.

Every object above, the full RLS matrix, the functions and triggers, the grants and the
storage policies are documented in [**docs/SQL.md**](docs/SQL.md). That page also has
verification queries and shows how `scripts/check-sql.sql` proves the rules with a
throwaway Postgres.

## Who created it, and who contributed

Lists carry their own little history:

- **Created by** + **date** sit under the progress bar, as an initials badge. Hover the badge
  to see the full name.
- **Contributors** are everyone who added at least one item — shown as initials, with the
  count. Hover to see each name.
- Opening an item shows **Added by** and the date, so a shared list has a clear trail.
- Names are collected when someone signs up. Anyone can change theirs later from the avatar
  menu → **Your name**; new lists and items use the new initials.
- People editing through a share link without an account are not attributed (they show as
  **Guest**). Signing in is what puts a name — and initials — on a contribution.

Under the hood the database stamps the author from the signed-in token with a trigger, so a
client cannot claim to be someone else. Lists created before this feature get their owner
name backfilled from their account; older items stay unattributed.

## Finding and sorting

- The search box on the home page filters list cards as you type, by name or subject.
- Inside a list, the search box filters **both** open and bought items by name.
- The sort control beside it applies to **open items only**: *Manual order* (drag as you
  like), *Name (A–Z)*, or *Date added* (newest first). Bought items always follow the
  "last marked first" rule. The choice is remembered per list.
- The two little icons next to it switch between **rows** and **pictures** — see below.

## Seeing a list as pictures

The left-hand icon shows rows; the grid icon shows the same items as a wall of pictures with
the name in small type underneath — three across on a phone, four on a wider screen. Items
without a photo show their first letter on the list's colour, so a half-filled list still
looks even.

Tapping a picture opens the item, the box in the corner ticks it off (with the usual *where,
when and how much* popup), and in *Manual order* the small handle at the top-left of a tile
drags it somewhere else. Bought items sit in their own **Bought** wall, newest first.

The switch is remembered **per list**, so a photo-heavy collection can stay as pictures while
the weekly shop stays as compact rows.

![A list shown as pictures](docs/pictures.png)

## Pictures without hunting for them

Every item's sheet has **Find a picture**. It asks three sources that need no account and no
API key — [Open Library](https://openlibrary.org) for book covers,
[Wikimedia Commons](https://commons.wikimedia.org) for photographs and
[Openverse](https://openverse.org) for Creative Commons pictures — and shows the six closest
matches under the photo field. Tap one and it becomes the item's photo, with the
photographer and licence noted under it. **Refresh** offers six *different* ones — the sheet
keeps up to thirty candidates in hand and only asks the sources again once those run out, so
a refresh is instant until the well is dry.

The photo tile is the single upload control: tap it to add a picture, tap an existing picture
to replace it.

![Finding a picture for an item](docs/find-picture.png)

Two things also happen without you asking:

- In picture view, a dashed row above the grid offers to **fill every missing picture at
  once**.
- The list's **⋯** menu has **Auto pictures**. With it on, a new item gets a picture by
  itself a moment after it is added. It is remembered per list, per browser.

A picture is only attached automatically when the match is genuinely confident: the
picture's own title starts with the item's name (`Codenames Duet` for *Codenames*), or it
also mentions the list's subject (`Eggs in Wingspan board game` for *Wingspan* in a list
called *Board games*). Anything weaker stays as the coloured letter tile for you to pick by
hand — a wrong photo is worse than no photo. That is what keeps a photo of the actress
Madhuri Dixit off an item called *Dixit*.

Only the item's name is sent to those three public APIs, only when a picture is looked up;
nothing about your account, list or other items goes with it. Matches are cached in the
browser for a week, so a repeat lookup costs nothing.

CSP note: the production policies in [`netlify.toml`](netlify.toml) and
[`docker/nginx.conf`](docker/nginx.conf) allow `connect-src` to those three hosts. If you add
another picture source, add it there too or the browser will block the lookup.

## Marking something as bought

Tick the box and a small popup asks where it came from and when, with an optional price in
shekels or dollars.

![The buy-details popup](docs/purchase.png)

- **Skip for now** (or closing the popup) still marks the item as bought and leaves the
  **Where & when?** link on the row, so nothing is lost.
- The most recently ticked item sits **first** in the Bought group; that group is ordered by
  when it was marked, so it has no drag handle. Open items still drag freely.

## Arranging your lists

Grab the dotted handle on a list card and drag it anywhere in the grid. The arrangement is
saved **per person** — in demo mode in this browser, in cloud mode in the `list_order` table
keyed by your user — so a collaborator can have a completely different order. New lists
appear at the top until you place them. Dragging is disabled while you are searching, so you
never reorder a filtered view by accident.

## Tidying up: Deleted and Archive

Deleting is always reversible for a while:

| Action | What happens |
| --- | --- |
| Delete an item | It moves to the **Deleted** section at the bottom of the list, struck through, with "30 days left". It no longer counts towards progress. |
| Restore | Puts it back on the list. |
| Delete forever | Removes it immediately (with a confirmation). |
| Do nothing | After 30 days it is purged — nightly by Postgres in cloud mode, on the next read in demo mode. |

When every item on a list is ticked, a prompt offers to **move the list to the archive**.
Archive lives at `#/archive` and lists can be restored from there or deleted for good.
Archiving is an owner action, so shared lists can't be archived by an editor by accident.

## Sign-in methods

Sign-in is deliberately plain: **email + password**, on one screen, with "Sign in" and
"Create an account" as the only two choices. Email works as soon as the app is connected to
Supabase (with "Confirm email" off, accounts are usable immediately).

![Sign in with email and password](docs/auth.png)

Google and Facebook are **not** offered on the sign-in screen. The provider code still
exists (`signInWithProvider` in `src/lib/backends/cloud.ts`, `getProviderAvailability` in
`src/lib/supabase.ts`) but nothing in the UI calls it, so the buttons cannot appear — not
even for a moment before Supabase's provider settings load. The setup steps below only
matter if you deliberately add the buttons back to `src/pages/AuthPage.tsx`.

**Google**

1. In [Google Cloud Console](https://console.cloud.google.com/) → APIs & Services →
   Credentials → Create credentials → OAuth client ID → Web application.
2. Authorised redirect URI: `https://<your-project-ref>.supabase.co/auth/v1/callback`.
3. Supabase → Authentication → Providers → **Google**: paste the client ID and secret, enable.
4. Add your app's URL (and `http://localhost:5180`) under Authentication → URL Configuration.

**Facebook**

1. In [Meta for Developers](https://developers.facebook.com/) → Create app → Consumer.
2. Add **Facebook Login**, and set the Valid OAuth Redirect URI to
   `https://<your-project-ref>.supabase.co/auth/v1/callback`.
3. Supabase → Authentication → Providers → **Facebook**: paste the app ID and secret, enable.
4. Facebook requires a privacy-policy URL for a public app, and the `email` permission may
   need App Review. In development, add yourself as a tester and use the app in development
   mode — that is enough to try it.

Names are read from the account metadata (`name`, `full_name`), so accounts created by any
provider still get sensible initials.

## How sharing works

Sharing has two parts: the **people** you bring in with an account, and a **link** for
people who do not have one.

### People with access

![The people with access dialog](docs/share.png)

The person who created a list is the **owner**. Only the owner sees the invite form and the
permission controls; everyone else with access can open **People** to see who else is on the
list, but not change it.

- **Invite by email** — type an address and pick **Can view** or **Can edit**. Access starts
  the moment that person signs in with that address; no email is sent for you. The invite
  grants access; it does not create an account or deliver a message. Use the **Email** or
  **WhatsApp** buttons under the share link to send the link yourself. Someone who already
  has an account does not need the link at all — ask them to sign in and refresh.
- **Change access** — flip anyone between *can view* and *can edit* in the dropdown. The
  change applies immediately, and the database enforces it — not just the screen.
- **Remove access** — the bin button deletes the invitation (or membership) immediately.
  The list disappears for them, and their next read or edit is refused.
- **Leave a shared list** — someone the list was shared with can never delete it; only the
  owner can. Their menu offers **Remove from my lists** instead, and it asks first, because
  it ends their access: the list and its items stay exactly where they are for the owner and
  everyone else it is shared with. The owner sees **Delete list**, which is the only action
  that really removes it.
- The owner can never be listed twice, and invited addresses are stored lower-case so
  `Friend@Example.com` and `friend@example.com` are the same person.

In the browser demo there are no other accounts, so the same dialog lets you try the whole
flow and keeps the roles in this browser. Connect Supabase and those controls become real:
people sign in with their own accounts, and the database enforces every role.

| Sharing | Demo mode | Cloud mode |
| --- | --- | --- |
| Copy link | snapshot of the list inside the URL | `#/s/<token>` link |
| WhatsApp / email | prefilled text with the link | same |
| Link: can view / can edit | read-only copy only | both |
| Invite by email | saved in this browser (a preview) | real: access when they sign in |
| Change or remove access | yes, in this browser | yes, enforced by the database |
| Turn sharing off | — (old links are copies) | yes, deletes the token and ends the session |

Cloud links are **one-time**. The first browser to open one redeems it: the link is spent
immediately, and the opener keeps a session (stored on their device) so a reload or a
second tab still works. If someone else needs the list, press **Create a new link** in the
share dialog — the old link and its session stop working. Turning sharing off revokes
everything.

Snapshot links are compressed (`deflate-raw` + base64url) and carry a copy of the items, so
the recipient sees the list without any account. They can import it as their own list, and
they can be opened more than once — one-time links need the cloud version.

## Deploy for free

The app is a static site, so hosting is free and there is nothing to keep running. The
production site uses **Netlify + Supabase free tier**, total cost **$0**:

| Piece | Where |
| --- | --- |
| Site | <https://nexli-lists.netlify.app/> (Netlify, built from Git) |
| Accounts, lists, photos, realtime | Supabase (`supabase/schema.sql`) |
| Build | `npm run build` → `dist` (`netlify.toml` already declares it) |
| Version | `v1.0.0` in the footer; `/version.json` once this build is deployed |

**Full walkthrough:** [docs/DEPLOY.md](docs/DEPLOY.md) — step by step, with a checkpoint
after every stage and a troubleshooting table. The short version for a **new** deploy:

1. Create a Supabase project, run [`supabase/schema.sql`](supabase/schema.sql), and turn off
   **Confirm email** (see above).
2. Put the project URL and publishable key in `.env.local`, then check sign-up and sign-in at
   `http://localhost:5180`.
3. Push the repo to GitHub, then in Netlify **Add new site → Import an existing project**
   use build command `npm run build` and publish directory `dist`.
4. Add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `NODE_VERSION=22` as build
   variables, then deploy.
5. Set Supabase **Site URL** to the resulting `https://<your-site>.netlify.app` and add
   `https://<your-site>/**` and `http://localhost:5180/**` to the redirect URLs. Sign up in a
   private window to confirm.
6. Check the release that went live:

   ```bash
   curl -s https://<your-site>.netlify.app/version.json
   ```

No GitHub? Build locally and upload `dist` to
[app.netlify.com/drop](https://app.netlify.com/drop), or use the Netlify CLI:

```bash
npm run build
npx netlify-cli deploy --prod --dir=dist
```

`VITE_` values are baked into the bundle by `npm run build`, so they must be present when you
build. Changing them in a host's dashboard later does nothing until you rebuild and redeploy.

**Cloudflare Pages** — import the repo, build `npm run build`, output `dist`, add the two env
vars; or build locally and run `npx wrangler pages deploy dist --project-name nexli`.

**Vercel** — import the repo; it detects Vite. Add the two env vars. Hobby plan is fine for a
personal project.

**Docker** — the production image serves the same build through nginx with health checks and
cache/security headers; see [docs/DOCKER.md](docs/DOCKER.md).

### Other free options

| Piece | Free option | Worth knowing |
| --- | --- | --- |
| Static host | Cloudflare Pages | unlimited requests and bandwidth, 500 builds/month |
| Static host | Netlify | ~100 GB bandwidth/month, drag & drop deploys |
| Static host | Vercel Hobby | ~100 GB bandwidth/month, personal/non-commercial |
| Static host | GitHub Pages | hash routing works, but set `base` in `vite.config.ts` for project pages |
| Database + auth + files | Supabase | 2 projects, ~500 MB database, 1 GB files, 5 GB egress, 50k monthly users, realtime |
| Database only | Neon | ~0.5 GB; you would add your own auth and storage |
| No backend at all | the demo mode | snapshot links only, no collaboration |

Free tiers change; check the host's current limits before you rely on one.

### Two things to know about the free tier

1. **Supabase pauses idle projects** (after roughly a week without activity). The first
   visit after a pause wakes it up and can take a few seconds; a scheduled ping keeps it
   warm. The repository already includes
   [`.github/workflows/keep-supabase-awake.yml`](.github/workflows/keep-supabase-awake.yml),
   which runs weekly. Add `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` under the
   repository's **Settings → Secrets and variables → Actions**; until then the job warns and
   skips. The full version, including a no-GitHub option, is in
   [docs/DEPLOY.md](docs/DEPLOY.md#keep-the-project-awake).

2. **A custom domain is the only paid extra.** Everything else — hosting, database, auth,
   storage, HTTPS — fits in free tiers for a personal app. Photos are resized to about
   720 px and kept under ~120 KB before upload, so 1 GB is roughly 8–10k item photos.

## Verify it

```bash
npm run verify           # version check + typecheck + 115 unit and component tests + production build
npm test                 # unit and component tests (Vitest)
npm run test:coverage    # same tests with a coverage report and the CI threshold gate
npm run test:sql         # real Postgres: applies schema + RLS tests (needs Docker)
npm run test:ui          # headless Chrome walkthrough
npm run test:docker      # build the image and smoke-test health, version and headers
```

| Check | What it proves |
| --- | --- |
| `npm test` | Pure logic: names and duplicates, currency totals, ordering, 30-day retention, snapshot links, hash routing, share sessions, how a list is shown, picture matching, ranking and credits, the whole demo backend, and that `package.json`/`VERSION`/`CHANGELOG`/build agree. Component tests run the key UI in jsdom: dialogs and modals, the item form and picture picker, the list/picture views, view toggle, menus, switches and currency picker. |
| `npm run test:sql` | A throwaway `postgres:16-alpine` runs `scripts/supabase-shim.sql`, `supabase/schema.sql` and `scripts/check-sql.sql`: owner, stranger, viewer, editor and anonymous share-link visitors each see exactly what they should, only the owner can change or remove access, a member cannot delete the list, and leaving removes only their own membership. |
| `npm run test:ui` | The browser walkthrough: add, tick, drag, search/sort, picture view, delete/restore/purge, invite and change permissions, leave a shared list, share, archive and themes — plus the version in the footer and `/version.json` when served from a build. |
| `npm run test:docker` | The production image starts, becomes healthy, serves the app, the hashed bundles, `/version.json`, the SPA fallback and the security/cache headers. |

`npm run test:ui` expects the app on `http://localhost:5180` (`BASE_URL` overrides it) and
Chrome at the platform default (`CHROME_PATH` overrides it). It writes screenshots to
`.shots/`. The SQL check has a Compose variant, `npm run test:sql:docker`, and
[docs/SQL.md](docs/SQL.md#test-harness) documents every assertion.

## Versioning and releases

The version is SemVer and lives in [`package.json`](package.json), [`VERSION`](VERSION), the
lockfile and the newest [`CHANGELOG.md`](CHANGELOG.md) heading. The app reads it from the
build, shows it in the footer and profile dialog, and writes it to `/version.json`:

```bash
npm run version:check              # the four files agree
npm run release -- patch           # 1.0.0 → 1.0.1, commit + tag v1.0.1
npm run release -- minor --dry-run # preview a 1.1.0 release
git push --follow-tags             # CI verifies the tag; Netlify rebuilds
```

Pushing a `v*` tag runs the release workflow, which re-runs every check, attaches
`nexli-dist.zip` and publishes the CHANGELOG section as the GitHub release. The full process,
including when to bump which part and how the database schema versioning works, is in
[docs/VERSIONING.md](docs/VERSIONING.md).

## Git, CI and deployment

The repository is ready to push: `main` is tidy, `v1.0.0` is tagged, and CI runs every check
on push and pull request.

```bash
git remote add origin git@github.com:YOUR-USERNAME/nexli.git
git push -u origin main --follow-tags
```

Then connect the repository to Netlify (`netlify.toml` is already present) and add
`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as build variables. Workflows included:

| Workflow | Trigger | Runs |
| --- | --- | --- |
| [`ci.yml`](.github/workflows/ci.yml) | push to `main`, pull requests | version check, typecheck, 51 unit tests, build, SQL tests, Docker smoke test, browser walkthrough |
| [`release.yml`](.github/workflows/release.yml) | `v*` tag | re-checks, packages `dist`, publishes the GitHub release |
| [`keep-supabase-awake.yml`](.github/workflows/keep-supabase-awake.yml) | weekly | pings the free Supabase project so it does not pause |

Dependabot watches npm, Actions and the Docker base image; issue and PR templates are in
`.github/`.

## Project layout

```
src/
  lib/
    backend.ts            the data interface both modes implement
    backends/local.ts     localStorage + demo seed
    backends/cloud.ts     Supabase (tables + share RPCs)
    snapshot.ts           compress a list into a URL
    supabase.ts           mode switch from env vars
    version.ts            build version injected by vite.config.ts
    types.ts              List / Item / Member / roles
  components/             dialogs, list header, item row, drag list, UI bits
  pages/                  Home, List, Share, Snapshot, Auth
  state/AppContext.tsx    auth, list summaries, toasts
tests/                    Vitest unit tests (utils, snapshot, router, backend, version)
supabase/schema.sql       tables, RLS, share functions, storage, realtime
scripts/                  SQL tests, version/release tooling, browser walkthrough
docker/nginx.conf         production static server
Dockerfile                multi-stage build → nginx
docker-compose.yml        web, dev and SQL-test profiles
docs/DEPLOY.md            free deployment + login/sign-up setup, step by step
docs/DOCKER.md            image, Compose, self-hosting and smoke tests
docs/SQL.md               the full database reference
docs/VERSIONING.md        SemVer policy and release process
VERSION, CHANGELOG.md     release number and release notes
.github/workflows/        CI, release and keep-alive
```

Built with React 19, TypeScript, Tailwind CSS 4, `@dnd-kit` and Supabase. Hash routing
(`#/list/…`, `#/s/…`) is deliberate: it means the static build works on any host without
rewrite rules.

## Notes and limits

- **No email is sent.** Inviting by email grants access; you still send the link yourself
  through WhatsApp or mail. That keeps the app free and spam-free. It also means sign-up is
  open to anyone with an email address — add CAPTCHA, or custom SMTP + confirmation, if you
  need verified accounts.
- **No "Forgot password" screen yet.** With confirmation off no email is sent at all. Reset
  someone's password from Supabase → **Authentication → Users**, or add the flow after
  configuring custom SMTP.
- **Deleted means deleted after 30 days.** There is no long-term recycle bin; the Deleted
  section is a safety net, not storage.
- **Demo mode is per browser.** Clearing site data clears the lists. Use the share snapshot
  to move a list between browsers.
- **Currency is per item.** Each list has a default (used for new items), but any item can
  be priced in shekels or dollars, and the totals card shows one sum per currency.
- **Names are unique per list**, checked in the interface and enforced by the database.
  Deleted items do not reserve their name, so you can re-add something you removed.
- **Linked photos live at their source.** If a site deletes the picture or blocks
  hotlinking, its thumbnail breaks — upload the file instead when it needs to last.
- **Found pictures are links too.** *Find a picture* stores the address it picked, not a
  copy, so it can rot like any pasted link. Lookups need a network connection and someone
  else's server can be down or rate-limit you — when nothing comes back the item keeps its
  coloured letter tile rather than breaking.
- **Viewers** can open item details but cannot change anything; the API enforces this too,
  not just the UI.
- **Permissions belong to the owner.** Editors and viewers can use the list but cannot invite
  people, change roles, remove anyone, rename the list, archive it, or delete it. A list
  shared with you can only be removed from *your* lists — that asks for confirmation and
  ends your access, while the list stays with its owner.
- **Deleting a list** removes it for everyone it was shared with, and stays owner-only.
