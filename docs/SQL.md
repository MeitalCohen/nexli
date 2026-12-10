# SQL reference

Everything Nexli needs from Postgres lives in three SQL files. There is no migration
framework: `schema.sql` is idempotent, so the newest copy upgrades an older project in
place. This page documents what each file does, what it creates, and how to verify it.

| File | Purpose | Run against |
| --- | --- | --- |
| [`supabase/schema.sql`](../supabase/schema.sql) | The whole backend: tables, indexes, triggers, RLS, grants, sharing functions, storage bucket and policies, realtime, the 30-day purge. | Your Supabase project (or a Supabase-compatible Postgres) |
| [`scripts/supabase-shim.sql`](../scripts/supabase-shim.sql) | Minimal stand-ins for `auth`, `storage`, the `anon`/`authenticated`/`service_role` roles and the realtime publication. Test only. | A throwaway plain Postgres |
| [`scripts/check-sql.sql`](../scripts/check-sql.sql) | Behavioural assertions: owner, editor, viewer, stranger and anonymous share links must see exactly what they should. Test only. | The shim + schema |
| [`scripts/check-sql.sh`](../scripts/check-sql.sh) | Host runner: starts a disposable `postgres:16-alpine` container, applies the three files, exits non-zero on failure. | Docker on your machine |
| [`scripts/docker-sql-check.sh`](../scripts/docker-sql-check.sh) | The same checks through Docker Compose (`db` + `sql-test`). | Docker Compose |

> **Source of truth:** `supabase/schema.sql`. The shim exists only to run the schema and
> tests outside Supabase; never apply the shim to a real project.

---

## How to apply the schema

### Supabase dashboard (normal path)

1. Supabase → **SQL Editor** → **New query**.
2. Paste the **whole** of `supabase/schema.sql` and press **Run**.
3. Expect **"Success. No rows returned."** The file creates objects instead of returning
   rows; the last statement is `notify pgrst, 'reload schema';`.
4. Verify with the queries in [Verifying an install](#verifying-an-install).

It is safe to run again — every object uses `if not exists`, `create or replace` or
`drop … if exists` before `create`. The one exception is data-bearing work, which is
written to be harmless (backfilling `owner_name`, for example).

### psql (self-hosted Postgres or CI)

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/schema.sql
```

A plain Postgres needs the Supabase schemas and roles first. `scripts/supabase-shim.sql`
provides them for tests. A real self-hosted Supabase already has them.

### Docker Compose (throwaway verification)

```bash
./scripts/docker-sql-check.sh      # starts db + sql-test, prints results, tears down
# or, by hand:
docker compose --profile test up db -d
docker compose --profile test run --rm sql-test
docker compose --profile test down -v
```

The `sql-test` service waits for `db`, applies the shim, the schema and the same grants the
host script uses, then runs `check-sql.sql` with `ON_ERROR_STOP=1`.

### After changing the schema

1. Update `supabase/schema.sql` itself (never a separate migration file).
2. Run the SQL tests: `npm run test:sql` (Docker) or `npm run test:sql:docker` (Compose).
3. Add a **Database** bullet to [`CHANGELOG.md`](../CHANGELOG.md).
4. Apply it to production **before** deploying frontend code that depends on it, then run
   the verification queries. See [docs/VERSIONING.md](VERSIONING.md#versioning-the-database).

---

## Tables

All tables live in `public`, have RLS enabled, and are owned by the project's `postgres`
role. `auth.users` is Supabase's user table; the foreign keys below cascade as noted.

### `public.lists`

One row per list.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` | PK, `gen_random_uuid()` |
| `owner_id` | `uuid` | **not null**, FK → `auth.users(id)` **on delete cascade**. Deleting the account deletes their lists. |
| `title` | `text` | **not null**, `char_length` 1–120 |
| `subject` | `text` | **not null**, default `''` |
| `emoji` | `text` | **not null**, default `'🛒'` |
| `color` | `text` | **not null**, default `'clay'`; validated by the UI, not by a check |
| `currency` | `text` | **not null**, default `'USD'`; default for new items |
| `owner_name` | `text` | Stamped on insert from the token, backfilled for older lists |
| `archived_at` | `timestamptz` | `null` = active; set when archived |
| `created_at` | `timestamptz` | **not null**, default `now()` |
| `updated_at` | `timestamptz` | **not null**, default `now()`; touched by list edits and item changes |

### `public.items`

One row per item. Soft delete only: `deleted_at` is set instead of removing the row.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` | PK, `gen_random_uuid()` |
| `list_id` | `uuid` | **not null**, FK → `lists(id)` **on delete cascade** |
| `title` | `text` | **not null**; unique per list, case-insensitive, among non-deleted rows |
| `image_url` | `text` | Uploaded object URL or a linked image |
| `note` | `text` | **not null**, default `''` |
| `checked` | `boolean` | **not null**, default `false` (bought tick) |
| `checked_at` | `timestamptz` | When it was ticked; orders the Bought group newest-first |
| `store` | `text` | Where it was bought |
| `purchased_at` | `date` | When it was bought |
| `price` | `numeric(12,2)` | Per-item price |
| `currency` | `text` | Per-item currency (`ILS`, `USD`, …); falls back to the list's |
| `position` | `integer` | **not null**, default `0`; manual order |
| `deleted_at` | `timestamptz` | Soft delete; rows past 30 days are hidden and purged |
| `created_by` | `uuid` | FK → `auth.users(id)` **on delete set null**; stamped by trigger |
| `created_by_name` | `text` | Snapshot of the author's name, kept if the account goes away |
| `created_at` | `timestamptz` | **not null**, default `now()` |

Indexes:

| Index | Definition | Why |
| --- | --- | --- |
| `items_list_position_idx` | `(list_id, position)` | Load a list in order |
| `items_deleted_idx` | `(list_id, deleted_at)` | Find the Deleted section and purge candidates |
| `items_unique_title_idx` | unique `(list_id, lower(btrim(title)))` where `deleted_at is null` | Stop duplicates even when two clients race; deleted names are free to reuse |

### `public.list_members`

Who has been invited to a list, keyed by email (lower-cased by trigger).

| Column | Type | Notes |
| --- | --- | --- |
| `list_id` | `uuid` | FK → `lists(id)` on delete cascade; part of the PK |
| `email` | `text` | **not null**, lower-cased; part of the PK |
| `role` | `text` | **not null**, default `'viewer'`, check in (`viewer`, `editor`) |
| `user_id` | `uuid` | FK → `auth.users(id)` on delete set null; optional, not used for access |
| `created_at` | `timestamptz` | **not null**, default `now()` |

The owner is **not** stored here: ownership is `lists.owner_id`. A trigger refuses inviting
the owner's own address. Index: `list_members_email_idx` on `lower(email)`.

### `public.share_links`

At most one public link per list (`list_id` is unique).

| Column | Type | Notes |
| --- | --- | --- |
| `token` | `uuid` | PK; what goes in `#/s/<token>` |
| `list_id` | `uuid` | **not null**, unique, FK → `lists(id)` on delete cascade |
| `role` | `text` | **not null**, default `'viewer'`, check in (`viewer`, `editor`) |
| `used_at` | `timestamptz` | Set the first time the link is opened; a link can be redeemed once |
| `session_token` | `uuid` | Issued at redemption; the opener's browser keeps it |
| `created_at` | `timestamptz` | **not null**, default `now()` |

Index: `share_links_session_idx` — unique on `session_token` where not null.

### `public.list_order`

Each person's own arrangement of the lists they can see.

| Column | Type | Notes |
| --- | --- | --- |
| `user_id` | `uuid` | FK → `auth.users(id)` on delete cascade; part of the PK |
| `list_id` | `uuid` | FK → `lists(id)` on delete cascade; part of the PK |
| `position` | `integer` | **not null**, default `0` |

Index: `list_order_user_idx` on `(user_id, position)`.

---

## Roles and row-level security

Two layers protect the data:

1. **Grants** decide whether the API role can reach a table at all. Newer Supabase projects
   do not grant table access automatically, so `schema.sql` does it explicitly.
2. **RLS policies** decide which rows that role can read or change.

`anon` gets **no table grants**. Public share-link visitors only execute the `share_*`
`SECURITY DEFINER` functions.

| Table | `SELECT` | `INSERT` | `UPDATE` | `DELETE` |
| --- | --- | --- | --- | --- |
| `lists` | owner, or `can_read(id)` | only if `owner_id = auth.uid()` | owner only | owner only |
| `items` | `can_read(list_id)` | `can_edit(list_id)` | `can_edit(list_id)` | `can_edit(list_id)` |
| `list_members` | `can_read(list_id)` | owner only | owner only | owner only |
| `list_order` | own rows (`user_id = auth.uid()`) | own rows | own rows | own rows |
| `share_links` | owner only | owner only | owner only | owner only |

Roles resolve through `list_role(uuid)`:

| Result | Meaning |
| --- | --- |
| `owner` | `lists.owner_id = auth.uid()` |
| `editor` | invited member with role `editor` |
| `viewer` | invited member with role `viewer`, or a share session with that role |
| `null` | no access |

The check on `lists_select` starts with `owner_id = auth.uid()` on purpose: `INSERT …
RETURNING` re-checks the SELECT policy on the new row, and the `STABLE` helper cannot see a
row that is still being inserted. Without the direct owner check, creating a list fails
with *"new row violates row-level security policy"*. Do not "simplify" it away.

There are **14 table policies** in a complete install: four each on `lists`, `items` and
`list_members`, one on `list_order`, and one on `share_links`.

### Why a member can't delete the list

`lists_delete` is owner-only, so an editor's `DELETE` removes nothing. Members use
`leave_list(uuid)` instead, which deletes only their own `list_members` row and their
`list_order` row. It refuses to run for the owner ("delete it instead") and is granted to
`authenticated` only.

---

## Functions

All functions set `search_path = public, pg_temp` and most are `SECURITY DEFINER`, so they
can read across RLS while validating the caller themselves.

### Access helpers (RLS)

| Function | Returns | Security | Granted to |
| --- | --- | --- | --- |
| `public.list_role(p_list uuid)` | `text` or null | definer, stable | `authenticated`, `service_role` |
| `public.can_read(p_list uuid)` | `boolean` | definer, stable | `authenticated`, `service_role` |
| `public.can_edit(p_list uuid)` | `boolean` | definer, stable | `authenticated`, `service_role` |
| `public.owns_list(p_list uuid)` | `boolean` | definer, stable | `authenticated`, `service_role` |

### Membership

| Function | Purpose | Granted to |
| --- | --- | --- |
| `public.leave_list(p_list uuid)` | Deletes the caller's own membership and saved order; raises if they own the list or are not signed in. | `authenticated` only (revoked from `public`) |

### Share links

| Function | Purpose |
| --- | --- |
| `public.share_read(p_token uuid)` | Redeems a link **once**: marks `used_at`, creates `session_token`, returns `{role, session, list, items}` or `null` for an unknown token. Raises if already used. |
| `public.share_read_session(p_session uuid)` | Re-reads the list for a redeemed session (reload, new tab). Returns `null` once the link row is revoked. |
| `public.share_item_add(p_session uuid, p_item jsonb)` | Adds an item; requires the session's role to be `editor`. |
| `public.share_item_update(p_session uuid, p_item_id uuid, p_patch jsonb)` | Patches only the keys present in `p_patch`, scoped to the session's list. |
| `public.share_item_delete(p_session uuid, p_item_id uuid)` | Hard-deletes an item in the session's list (editor only). |
| `public.share_reorder(p_session uuid, p_ids uuid[])` | Rewrites `position` from array order (editor only). |
| `public.share_list_update(p_session uuid, p_patch jsonb)` | Updates title/subject/emoji/colour/currency (editor only). |
| `public.share_payload(p_list uuid, p_role text, p_session uuid)` | Internal JSON shape shared by the readers. Not callable by clients. |

These are the **only** things `anon` may execute. All are revoked from `public` and then
granted to `anon, authenticated`. Revoking sharing deletes the `share_links` row, and the
session stops resolving immediately.

`share_read` deliberately raises on a spent link rather than returning the payload, so a
login scanner that opens the link first does not silently use it up twice.

### Maintenance

| Function | Purpose |
| --- | --- |
| `public.purge_deleted_items()` | Deletes items whose `deleted_at` is older than 30 days; returns the count. Scheduled nightly when `pg_cron` exists. |

---

## Triggers

| Trigger | Table / timing | What it does |
| --- | --- | --- |
| `items_stamp_author` | `items`, before insert | Fills `created_by` from `auth.uid()` and `created_by_name` from the JWT (`name`, `full_name`, `preferred_username`, then `email`). Clients cannot spoof authorship. |
| `items_unique_name` | `items`, before insert or update of `title`/`deleted_at` | Raises `23505` when another live item on the list has the same `lower(btrim(title))`. Deleted items are ignored. |
| `lists_stamp_owner_name` | `lists`, before insert | Fills `owner_name` from the JWT. |
| `list_members_normalize_email` | `list_members`, before insert or update of `email` | `lower(btrim(email))`, so `Friend@Example.com` and `friend@example.com` are one person. |
| `list_members_reject_owner` | `list_members`, before insert or update of `email` | Raises `22023` when the address belongs to the list owner. |
| `lists_touch_updated_at` | `lists`, before update | Sets `updated_at = now()`. |
| `items_touch_list` | `items`, after insert/update/delete | Bumps the parent list's `updated_at`, so "recently updated" stays right. |

`items_touch_list` runs as definer because an editor may not have UPDATE rights on the list
row itself under RLS.

---

## Storage

The final block of `schema.sql` creates the public **`item-images`** bucket:

| Setting | Value |
| --- | --- |
| Public read | yes |
| File size limit | 5 MB (`5242880`) |
| Allowed MIME types | `image/jpeg`, `image/png`, `image/webp` |

Four policies on `storage.objects` (all limited to `bucket_id = 'item-images'`):

| Policy | Command | Rule |
| --- | --- | --- |
| `item images are readable` | SELECT | everyone (public bucket) |
| `item images insert own folder` | INSERT | signed in and `(storage.foldername(name))[1] = auth.uid()::text` |
| `item images update own folder` | UPDATE | own folder only |
| `item images delete own folder` | DELETE | own folder only |

The app uploads to `<user id>/<random>.<ext>` and resizes photos to about 720 px / ~120 KB
before upload. The bucket is created with `on conflict (id) do update`, so re-running the
schema repairs its public flag and limits without touching stored objects.

---

## Realtime

```sql
alter table public.items replica identity full;
```

Full rows go into the WAL so realtime filters on `list_id` also match `UPDATE` and `DELETE`.
`schema.sql` adds `items` to the `supabase_realtime` publication if it is not already there.
Lists themselves are not subscribed; item changes are what needs to appear live.

---

## Scheduled purge

```sql
select cron.schedule('nexli-purge-deleted', '20 3 * * *', 'select public.purge_deleted_items();');
```

- Runs only when the `pg_cron` extension is available; otherwise the block raises a notice
  and the app still enforces the 30-day window on every read.
- Re-running the schema unschedules the older job names (`gather-purge-deleted`,
  `tally-purge-deleted`) and its own, then schedules `nexli-purge-deleted` again.
- `20 3 * * *` is 03:20 in the database's timezone (UTC on Supabase).

---

## Verifying an install

Run these in the SQL Editor. Expected results are in the comments.

```sql
-- 14 table policies
select tablename, count(*) as policies
from pg_policies
where schemaname = 'public'
group by tablename
order by tablename;
-- list_members 4, items 4, lists 4, list_order 1, share_links 1

-- The public sharing functions exist
select proname
from pg_proc
where pronamespace = 'public'::regnamespace
  and proname like 'share_%'
order by proname;
-- share_item_add, share_item_delete, share_item_update, share_list_update,
-- share_payload, share_read, share_read_session, share_reorder

-- Grants: authenticated/service_role can reach the tables, anon cannot
select grantee, table_name, string_agg(privilege_type, ', ' order by privilege_type) as privileges
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee in ('anon', 'authenticated', 'service_role')
  and table_name in ('lists', 'items', 'list_members', 'list_order', 'share_links')
group by grantee, table_name
order by grantee, table_name;
-- authenticated + service_role: DELETE, INSERT, SELECT, UPDATE
-- anon: no rows

-- The photo bucket
select id, public, file_size_limit, allowed_mime_types
from storage.buckets
where id = 'item-images';
-- one row, public = true, 5242880, {image/jpeg,image/png,image/webp}

-- The four storage policies
select policyname, cmd
from pg_policies
where schemaname = 'storage'
  and tablename = 'objects'
  and policyname like 'item images%'
order by policyname;
-- 4 rows

-- Realtime
select schemaname, tablename
from pg_publication_tables
where pubname = 'supabase_realtime';
-- includes public.items

-- The purge job (only if pg_cron is available)
select jobname, schedule, command
from cron.job
where jobname = 'nexli-purge-deleted';
```

If an older install reports *"Could not find the table … in the schema cache"*, run:

```sql
notify pgrst, 'reload schema';
```

or use **Data API → Settings → Reload schema cache**.

---

## Test harness

`scripts/check-sql.sh` is the quickest full check:

```bash
docker run --rm postgres:16-alpine ...   # managed for you
./scripts/check-sql.sh                   # port 55432 by default
./scripts/check-sql.sh 55440             # or pick a port
```

The runner:

1. starts `postgres:16-alpine` with a fixed container name (`nexli-pg-test`) and removes it
   on exit;
2. applies `scripts/supabase-shim.sql` (`auth.users`, `auth.uid()`, `auth.jwt()`,
   `storage` schema/buckets/objects, `anon`/`authenticated`/`service_role`, publication);
3. applies `supabase/schema.sql`;
4. grants table access to `anon` as well as `authenticated`, deliberately, so the checks
   prove **RLS alone** is enough even if grants were too broad;
5. runs `scripts/check-sql.sql` with `ON_ERROR_STOP=1`.

`check-sql.sql` asserts, among other things:

- an owner sees their own list and items, and authorship is stamped from the token;
- a stranger sees nothing and cannot insert;
- a viewer can read but cannot add, promote themselves, or remove members;
- an editor can add items, and is recorded as their author;
- each user's `list_order` is invisible and unwritable to others;
- a share link is redeemable **once**, returns a session, and a viewer session cannot write;
- an editor session can add, patch purchase details, reorder, delete and soft-delete;
- items older than 30 days disappear from shares, restoring works, and
  `purge_deleted_items()` removes only expired rows;
- revoking the link kills the session;
- duplicate item names are refused case-insensitively, while a deleted name can be reused;
- only the owner can invite, change roles, or remove people; the owner cannot be invited;
- removing someone cuts access immediately;
- a member cannot delete a shared list, `leave_list` removes only their row, and the owner
  cannot call `leave_list`.

The script ends with `SQL checks passed`; any assertion failure raises an exception and the
runner exits non-zero.

The shim is intentionally small. It does **not** emulate Supabase Auth, Storage, PostgREST
or realtime — only the schemas and functions `schema.sql` references.

---

## Common operations

```sql
-- Who has access to a list?
select email, role, created_at
from public.list_members
where list_id = '<list uuid>'
order by created_at;

-- What share links exist, and have they been used?
select token, role, created_at, used_at, session_token is not null as has_session
from public.share_links
where list_id = '<list uuid>';

-- Revoke every public link for a list
delete from public.share_links where list_id = '<list uuid>';
-- (their sessions stop resolving immediately)

-- Rotate a link: delete it, then let the owner create a new one in the UI
delete from public.share_links where list_id = '<list uuid>';

-- Remove one person's access
delete from public.list_members
where list_id = '<list uuid>' and email = 'person@example.com';

-- Lists owned by an account (email is in auth.users)
select l.id, l.title, l.created_at
from public.lists l
join auth.users u on u.id = l.owner_id
where lower(u.email) = 'owner@example.com';

-- Run the purge now (instead of waiting for cron)
select public.purge_deleted_items();
```

> Deleting a row from `auth.users` cascades to `lists` → `items`/`members`/`share_links`/
> `list_order`. Remove the account only when its lists should go too; transfer ownership
> first if they should survive.

---

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `permission denied for table lists` (42501) | No grant for `authenticated`; newer Supabase projects don't expose tables automatically | Re-run the **Data API grants** block in `schema.sql` |
| `new row violates row-level security policy for table "lists"` | `lists_select`/`lists_insert` missing or altered, or the request has no auth token | Re-run the whole schema; sign out and in; check the request's `Authorization` header |
| `Could not find the table … in the schema cache` | PostgREST has not reloaded | `notify pgrst, 'reload schema';` |
| `permission denied for function share_read` | A `revoke … from public` ran without the matching `grant execute` | Re-run the share function grant block |
| Bucket missing | Only part of the file ran | Re-run the **Photos** block or create `item-images` manually, then re-run the storage policies |
| `function cron.schedule … does not exist` | `pg_cron` not available | Ignore; the app enforces retention on read. Or enable the extension |
| Notice: `Skipped items_unique_title_idx: duplicate item names already exist` | An older install has duplicates | Rename or delete the duplicates, then re-run the schema |
| `there is no unique or exclusion constraint matching the ON CONFLICT` | `share_links` missing its unique `list_id` | Re-run the full schema |
| A share link opens twice | The opener's browser reused its session, or the row was recreated | Sessions are per browser by design; delete the link and create a new one |
| Realtime updates don't arrive | `items` not in the publication | Re-run the realtime block; check **Database → Publications** |

For the app-side versions of these (env vars, hosting, auth settings), see
[docs/DEPLOY.md](DEPLOY.md). For how the version and schema evolve together, see
[docs/VERSIONING.md](VERSIONING.md).

---

## Security notes

- **Grants are not the lock; RLS is.** Keep both correct. `anon` has no table grants, and
  even if it did, the policies return no rows.
- **`SECURITY DEFINER` functions must validate the caller.** The share functions do this by
  resolving a session and checking its role; `share_payload` is revoked from clients.
  When adding a function, `revoke all … from public` and grant it to the exact roles that
  need it.
- **Authorship is server-side.** Triggers read `auth.jwt()`; never trust a `created_by`
  sent by a client.
- **Never expose the secret/service_role key.** The app ships only the publishable/anon
  key, and RLS is what protects the data. See [docs/DEPLOY.md](DEPLOY.md#security-notes).
- **The shim is not production setup.** It creates roles without passwords and no Auth
  service; never run it against a real project.
