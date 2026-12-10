# Nexli

Shopping lists for the things you actually collect — board games, groceries, birthday
presents. Each list has a name and a subject, items with photos and notes, a "bought" tick
with store / date / price, drag-to-reorder, and sharing that works for people without an
account. Arrange them however you like; Nexli keeps count.

![The lists overview](docs/home.png)

## What it does

- **Several lists at once** — name, subject, emoji, colour and currency per list.
- **Arrange them your way** — drag the handle on any card to move a list where you want it.
  The order is personal: rearranging your page never changes someone else's.
- **Items with detail** — photo, note, and a bought tick. Ticking something opens a small
  *where, when and how much* popup (skip it and add the details later), then moves the item
  to the top of the **Bought** group — last marked, first listed.
- **Photos from a file or a link** — upload one, or paste an image URL (Google Images
  result links are converted). The picture is previewed before saving, and a dead link is
  flagged instead of silently failing.
- **Shekels or dollars per item** — pick ₪ or $ when you record a price; the *Bought so
  far* card keeps a separate total for each currency.
- **Find anything fast** — search your lists on the home page, or search inside a list by
  name (bought and open items alike).
- **No accidental duplicates** — a name can only appear once per list (case-insensitive).
  Adding or renaming to a name that already exists is refused with a warning.
- **Sort the open items** — by name (A–Z) or by when they were added; bought items keep
  their newest-first order.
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
- **Invite people by email** — they get access the moment they sign in with that address.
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
npm install
npm run dev          # http://localhost:5180
```

That is the **demo mode**: no accounts, no config, data in `localStorage`. It opens with
three seeded lists so you can try everything immediately.

## Two modes

| | Demo mode | Cloud mode |
| --- | --- | --- |
| Setup | none | a Supabase project (~10 min) |
| Where data lives | this browser | Supabase (Postgres) |
| Accounts | no | email + password |
| Share with other people | read-only snapshot link | real links + invites, live updates |
| Editing together | — | yes, with roles |

Both modes use the same UI. The backend is chosen at startup by
[`src/lib/supabase.ts`](src/lib/supabase.ts): if `VITE_SUPABASE_URL` and
`VITE_SUPABASE_ANON_KEY` are present it loads the Supabase backend, otherwise the local one.

## Connect Supabase (once, ~10 minutes)

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste the whole of [`supabase/schema.sql`](supabase/schema.sql) and
   press **Run**. It creates the tables, access rules, sharing functions, the photo bucket
   and realtime. It is safe to run again.
3. **Authentication → Sign In / Providers → Email**: turn **off** "Confirm email" so people
   can sign up without waiting for an email (the built-in mailer is rate-limited and meant
   for testing).
4. **Authentication → URL Configuration**: set *Site URL* to your deployed URL and add
   `http://localhost:5180` to the redirect URLs.
5. **Project Settings → API**: copy the project URL and the `anon` public key into
   `.env.local`:

   ```bash
   cp .env.example .env.local
   ```

   ```dotenv
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-public-key
   ```

6. Restart `npm run dev`. You will now get the sign-in screen.

### What the schema sets up

- `lists`, `items`, `list_members`, `share_links` with row-level security.
- Roles per list: **owner** (creator), **editor**, **viewer**. Members are matched by email
  from the JWT, so an invite works as soon as that person signs in.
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

The sign-in screen offers **Google**, **Facebook** and **email + password**. Email works as
soon as the app is connected to Supabase (with "Confirm email" off, accounts are usable
immediately). Social sign-in is created on first use — no separate sign-up step.

![Sign-in with Google, Facebook or email](docs/auth.png)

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

If a provider is not enabled, the button still appears and explains it after a click; email
keeps working. Provider names are read from the account metadata (`name`, `full_name`), so
Google/Facebook users get their real initials without filling anything in.

## How sharing works

| Sharing | Demo mode | Cloud mode |
| --- | --- | --- |
| Copy link | snapshot of the list inside the URL | `#/s/<token>` link |
| WhatsApp / email | prefilled text with the link | same |
| Can view / can edit | read-only copy only | both |
| Invite by email | — | yes |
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
recommended combination is **a free static host + Supabase free tier**; total cost **$0**.

### Recommended: Cloudflare Pages (or Netlify) + Supabase

**Why:** no server process, no cold starts for page loads, HTTPS and a free subdomain out of
the box, and the database is reachable straight from the browser through Supabase's API.

**Cloudflare Pages**

1. Push this folder to GitHub.
2. Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to Git.
3. Build command `npm run build`, output directory `dist`.
4. Add environment variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, then deploy.
5. Put the resulting `*.pages.dev` URL into Supabase → Authentication → URL Configuration.

Or from the terminal, without Git:

```bash
npm run build
npx wrangler pages deploy dist
```

**Netlify** — [`netlify.toml`](netlify.toml) is already included, so connecting the repo is
enough (build `npm run build`, publish `dist`). The fastest route is
[app.netlify.com/drop](https://app.netlify.com/drop): drag the `dist` folder in, then add
the two environment variables and redeploy.

**Vercel** — import the repo; it detects Vite. Add the two env vars. Hobby plan is fine for a
personal project.

### Other free options

| Piece | Free option | Worth knowing |
| --- | --- | --- |
| Static host | Cloudflare Pages | unlimited requests and bandwidth, 500 builds/month |
| Static host | Netlify | ~100 GB bandwidth/month, drag & drop deploys |
| Static host | Vercel Hobby | ~100 GB bandwidth/month, personal/non-commercial |
| Static host | GitHub Pages | hash routing works, but set `base` in `vite.config.ts` for project pages |
| Database + auth + files | Supabase | 2 projects, ~500 MB database, 1 GB files, 50k monthly users, realtime |
| Database only | Neon | ~0.5 GB; you would add your own auth and storage |
| No backend at all | the demo mode | snapshot links only, no collaboration |

Free tiers change; check the host's current limits before you rely on one.

### Two things to know about the free tier

1. **Supabase pauses idle projects** (after roughly a week without activity). The first
   visit after a pause wakes it up and can take a few seconds; a scheduled ping keeps it
   warm. A tiny GitHub Action works:

   ```yaml
   name: keep-supabase-awake
   on:
     schedule: [{ cron: '0 6 * * 1' }]
   jobs:
     ping:
       runs-on: ubuntu-latest
       steps:
         - run: curl -sS "${{ secrets.SUPABASE_URL }}/rest/v1/" -H "apikey: ${{ secrets.SUPABASE_ANON_KEY }}" > /dev/null
   ```

2. **A custom domain is the only paid extra.** Everything else — hosting, database, auth,
   storage, HTTPS — fits in free tiers for a personal app. Photos are resized to about
   720 px and kept under ~120 KB before upload, so 1 GB is roughly 8–10k item photos.

## Verify it

```bash
npm run build            # typecheck + production bundle
npm run preview          # serve the production build on :4173
```

Two checks are included:

```bash
node scripts/ui-check.mjs      # headless Chrome walkthrough: add, tick, drag, share, mobile
./scripts/check-sql.sh         # real Postgres: applies schema + RLS tests (needs Docker)
```

`scripts/ui-check.mjs` expects the dev server on `http://localhost:5180` and Chrome at the
usual macOS path. It walks through adding, ticking, dragging, deleting/restoring/purging,
sharing, archiving and switching themes, and writes screenshots to `.shots/`.

The SQL check spins up a throwaway Postgres, applies Supabase stand-ins and asserts that an
owner, a stranger, a viewer, an editor and anonymous share-link visitors each see exactly
what they should.

## Project layout

```
src/
  lib/
    backend.ts            the data interface both modes implement
    backends/local.ts     localStorage + demo seed
    backends/cloud.ts     Supabase (tables + share RPCs)
    snapshot.ts           compress a list into a URL
    supabase.ts           mode switch from env vars
    types.ts              List / Item / Member / roles
  components/             dialogs, list header, item row, drag list, UI bits
  pages/                  Home, List, Share, Snapshot, Auth
  state/AppContext.tsx    auth, list summaries, toasts
supabase/schema.sql       tables, RLS, share functions, storage, realtime
scripts/                  SQL access tests + browser walkthrough
```

Built with React 19, TypeScript, Tailwind CSS 4, `@dnd-kit` and Supabase. Hash routing
(`#/list/…`, `#/s/…`) is deliberate: it means the static build works on any host without
rewrite rules.

## Notes and limits

- **No email is sent.** Inviting by email grants access; you still send the link yourself
  through WhatsApp or mail. That keeps the app free and spam-free.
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
- **Viewers** can open item details but cannot change anything; the API enforces this too,
  not just the UI.
- **Deleting a list** removes it for everyone it was shared with.
