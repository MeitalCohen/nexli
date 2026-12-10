-- ============================================================================
--  Nexli — database schema, access rules and sharing functions
--  Paste this whole file into Supabase → SQL Editor → Run. It is idempotent.
--
--  Ships with Nexli 1.0.0. The schema has no version table: this one file is
--  the source of truth and upgrades any earlier install in place.
--
--  Full reference, diagrams of the access rules and verification queries:
--    docs/SQL.md
--  Versioning and release process:
--    docs/VERSIONING.md
-- ============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.lists (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 120),
  subject     text not null default '',
  emoji       text not null default '🛒',
  color       text not null default 'clay',
  currency    text not null default 'USD',
  owner_name  text,
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.items (
  id           uuid primary key default gen_random_uuid(),
  list_id      uuid not null references public.lists (id) on delete cascade,
  title        text not null,
  image_url    text,
  note         text not null default '',
  checked      boolean not null default false,
  checked_at   timestamptz,
  store        text,
  purchased_at date,
  price        numeric(12, 2),
  currency     text,
  position     integer not null default 0,
  deleted_at   timestamptz,
  created_by   uuid references auth.users (id) on delete set null,
  created_by_name text,
  created_at   timestamptz not null default now()
);
create index if not exists items_list_position_idx on public.items (list_id, position);
create index if not exists items_deleted_idx on public.items (list_id, deleted_at);

-- Existing installs: add the newer columns without touching data.
alter table public.lists add column if not exists archived_at timestamptz;
alter table public.items add column if not exists deleted_at timestamptz;
alter table public.items add column if not exists currency text;
alter table public.items add column if not exists checked_at timestamptz;
alter table public.lists add column if not exists owner_name text;
alter table public.items add column if not exists created_by uuid references auth.users (id) on delete set null;
alter table public.items add column if not exists created_by_name text;

-- Fill in a name for lists created before names were recorded.
update public.lists l
   set owner_name = coalesce(
        nullif(u.raw_user_meta_data ->> 'name', ''),
        nullif(u.raw_user_meta_data ->> 'full_name', ''),
        nullif(u.raw_user_meta_data ->> 'preferred_username', ''),
        u.email
      )
  from auth.users u
 where u.id = l.owner_id
   and (l.owner_name is null or l.owner_name = '');

-- ---------------------------------------------------------------------------
-- Authorship: the database stamps who created what, from the caller's token,
-- so a client cannot claim to be someone else.
-- ---------------------------------------------------------------------------
create or replace function public.stamp_item_author()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.created_by is null then
    new.created_by := auth.uid();
  end if;
  if new.created_by_name is null or new.created_by_name = '' then
    new.created_by_name := coalesce(
      nullif(auth.jwt() -> 'user_metadata' ->> 'name', ''),
      nullif(auth.jwt() -> 'user_metadata' ->> 'full_name', ''),
      nullif(auth.jwt() -> 'user_metadata' ->> 'preferred_username', ''),
      nullif(auth.jwt() ->> 'email', '')
    );
  end if;
  return new;
end;
$$;

drop trigger if exists items_stamp_author on public.items;
create trigger items_stamp_author
  before insert on public.items
  for each row execute function public.stamp_item_author();

-- Item names are unique within a list; deleted items do not reserve a name.
create or replace function public.items_unique_name()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.deleted_at is not null then
    return new;
  end if;
  if exists (
    select 1
      from public.items i
     where i.list_id = new.list_id
       and i.deleted_at is null
       and i.id <> new.id
       and lower(btrim(i.title)) = lower(btrim(new.title))
  ) then
    raise exception 'An item with this name is already on the list' using errcode = '23505';
  end if;
  return new;
end;
$$;

drop trigger if exists items_unique_name on public.items;
create trigger items_unique_name
  before insert or update of title, deleted_at on public.items
  for each row execute function public.items_unique_name();

-- The index also closes the race between two people adding the same name.
do $$
begin
  create unique index if not exists items_unique_title_idx
    on public.items (list_id, lower(btrim(title)))
    where deleted_at is null;
exception when unique_violation then
  raise notice 'Skipped items_unique_title_idx: duplicate item names already exist.';
end;
$$;

create or replace function public.stamp_list_owner_name()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.owner_name is null or new.owner_name = '' then
    new.owner_name := coalesce(
      nullif(auth.jwt() -> 'user_metadata' ->> 'name', ''),
      nullif(auth.jwt() -> 'user_metadata' ->> 'full_name', ''),
      nullif(auth.jwt() -> 'user_metadata' ->> 'preferred_username', ''),
      nullif(auth.jwt() ->> 'email', '')
    );
  end if;
  return new;
end;
$$;

drop trigger if exists lists_stamp_owner_name on public.lists;
create trigger lists_stamp_owner_name
  before insert on public.lists
  for each row execute function public.stamp_list_owner_name();

create table if not exists public.list_members (
  list_id    uuid not null references public.lists (id) on delete cascade,
  email      text not null,
  role       text not null default 'viewer' check (role in ('viewer', 'editor')),
  user_id    uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (list_id, email)
);
create index if not exists list_members_email_idx on public.list_members (lower(email));

-- Access is matched by email, so store it the way a token reports it. Without
-- this, "Friend@Example.com" and "friend@example.com" could both be invited.
create or replace function public.normalize_member_email()
returns trigger
language plpgsql
as $$
begin
  new.email := lower(btrim(new.email));
  return new;
end;
$$;

drop trigger if exists list_members_normalize_email on public.list_members;
create trigger list_members_normalize_email
  before insert or update of email on public.list_members
  for each row execute function public.normalize_member_email();

-- The creator already has full access. Inviting their own address would list
-- them twice — once as owner, once as a member — so refuse it clearly.
create or replace function public.reject_owner_membership()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if exists (
    select 1
      from public.lists l
      join auth.users u on u.id = l.owner_id
     where l.id = new.list_id
       and lower(u.email) = lower(new.email)
  ) then
    raise exception 'The list owner already has full access' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists list_members_reject_owner on public.list_members;
create trigger list_members_reject_owner
  before insert or update of email on public.list_members
  for each row execute function public.reject_owner_membership();

-- Each person's own arrangement of the lists they can see.
create table if not exists public.list_order (
  user_id  uuid not null references auth.users (id) on delete cascade,
  list_id  uuid not null references public.lists (id) on delete cascade,
  position integer not null default 0,
  primary key (user_id, list_id)
);
create index if not exists list_order_user_idx on public.list_order (user_id, position);

create table if not exists public.share_links (
  token         uuid primary key default gen_random_uuid(),
  list_id       uuid not null unique references public.lists (id) on delete cascade,
  role          text not null default 'viewer' check (role in ('viewer', 'editor')),
  used_at       timestamptz,
  session_token uuid,
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Timestamps
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists lists_touch_updated_at on public.lists;
create trigger lists_touch_updated_at
  before update on public.lists
  for each row execute function public.touch_updated_at();

-- Adding, editing or removing an item bumps the list, so "recently updated" sorts right.
create or replace function public.touch_list_from_item()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.lists
     set updated_at = now()
   where id = coalesce(new.list_id, old.list_id);
  return coalesce(new, old);
end;
$$;

drop trigger if exists items_touch_list on public.items;
create trigger items_touch_list
  after insert or update or delete on public.items
  for each row execute function public.touch_list_from_item();

-- ---------------------------------------------------------------------------
-- Who may read / edit a list?
--   owner   → the person who created it
--   editor  → invited member or share link with "can edit"
--   viewer  → invited member or share link with "view only"
-- ---------------------------------------------------------------------------
create or replace function public.list_role(p_list uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when exists (
      select 1 from public.lists l where l.id = p_list and l.owner_id = auth.uid()
    ) then 'owner'
    else (
      select m.role
        from public.list_members m
       where m.list_id = p_list
         and lower(m.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
       limit 1
    )
  end;
$$;

create or replace function public.can_read(p_list uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$ select public.list_role(p_list) is not null; $$;

create or replace function public.can_edit(p_list uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$ select public.list_role(p_list) in ('owner', 'editor'); $$;

create or replace function public.owns_list(p_list uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.lists l where l.id = p_list and l.owner_id = auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.lists        enable row level security;
alter table public.items        enable row level security;
alter table public.list_members enable row level security;
alter table public.share_links  enable row level security;
alter table public.list_order   enable row level security;

drop policy if exists lists_select on public.lists;
-- The owner check comes first on purpose. INSERT ... RETURNING re-checks this
-- policy on the brand-new row, and the STABLE can_read() helper cannot see a
-- row that is still being inserted. Without the direct check, creating a list
-- fails with "new row violates row-level security policy".
create policy lists_select on public.lists
  for select to authenticated using (owner_id = auth.uid() or public.can_read(id));

drop policy if exists lists_insert on public.lists;
create policy lists_insert on public.lists
  for insert to authenticated with check (owner_id = auth.uid());

drop policy if exists lists_update on public.lists;
create policy lists_update on public.lists
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists lists_delete on public.lists;
create policy lists_delete on public.lists
  for delete to authenticated using (owner_id = auth.uid());

drop policy if exists items_select on public.items;
create policy items_select on public.items
  for select to authenticated using (public.can_read(list_id));

drop policy if exists items_insert on public.items;
create policy items_insert on public.items
  for insert to authenticated with check (public.can_edit(list_id));

drop policy if exists items_update on public.items;
create policy items_update on public.items
  for update to authenticated using (public.can_edit(list_id)) with check (public.can_edit(list_id));

drop policy if exists items_delete on public.items;
create policy items_delete on public.items
  for delete to authenticated using (public.can_edit(list_id));

drop policy if exists members_select on public.list_members;
create policy members_select on public.list_members
  for select to authenticated using (public.can_read(list_id));

drop policy if exists members_insert on public.list_members;
create policy members_insert on public.list_members
  for insert to authenticated with check (public.owns_list(list_id));

drop policy if exists members_update on public.list_members;
create policy members_update on public.list_members
  for update to authenticated using (public.owns_list(list_id)) with check (public.owns_list(list_id));

drop policy if exists members_delete on public.list_members;
create policy members_delete on public.list_members
  for delete to authenticated using (public.owns_list(list_id));

-- A list can only be deleted by its owner (see lists_delete). Someone it was
-- shared with can step away instead: this removes their own membership row and
-- their saved arrangement, and touches nothing else — the list, its items and
-- everyone else's access stay exactly as they were.
create or replace function public.leave_list(p_list uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to leave a list' using errcode = '42501';
  end if;

  if public.owns_list(p_list) then
    raise exception 'You own this list — delete it instead of leaving it' using errcode = '42501';
  end if;

  delete from public.list_members
   where list_id = p_list
     and lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''));

  delete from public.list_order
   where list_id = p_list
     and user_id = auth.uid();
end;
$$;

revoke all on function public.leave_list(uuid) from public;
grant execute on function public.leave_list(uuid) to authenticated;

drop policy if exists list_order_own on public.list_order;
create policy list_order_own on public.list_order
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists share_links_owner on public.share_links;
create policy share_links_owner on public.share_links
  for all to authenticated using (public.owns_list(list_id)) with check (public.owns_list(list_id));

-- ---------------------------------------------------------------------------
-- Data API grants
--
-- Newer Supabase projects do not grant table access to the API roles
-- automatically. Grants decide whether a role can reach a table; RLS still
-- decides which rows it can read or change. Without these, PostgREST returns
-- "permission denied for table lists" (SQLSTATE 42501).
--
-- `anon` is deliberately not granted table access: public share links go
-- through the SECURITY DEFINER functions below, never through the tables.
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on table
  public.lists,
  public.items,
  public.list_members,
  public.list_order,
  public.share_links
to authenticated, service_role;

-- Helpers called from the RLS policies above (EXECUTE is normally granted to
-- PUBLIC, but make it explicit on projects with locked-down defaults).
grant execute on function
  public.list_role(uuid),
  public.can_read(uuid),
  public.can_edit(uuid),
  public.owns_list(uuid)
to authenticated, service_role;

-- ===========================================================================
--  Public share links — one-time
--
--  A link can be redeemed exactly once. Opening it swaps the token for a
--  session key that the opener's browser keeps; the link itself will never
--  open again. The session keeps working until the owner rotates or revokes
--  the link. No table is ever exposed to `anon` — only these functions.
-- ===========================================================================
alter table public.share_links add column if not exists used_at timestamptz;
alter table public.share_links add column if not exists session_token uuid;
create unique index if not exists share_links_session_idx
  on public.share_links (session_token) where session_token is not null;

-- The mutating functions now take the session key instead of the spent token.
drop function if exists public.share_role_for(uuid);
drop function if exists public.share_item_add(uuid, jsonb);
drop function if exists public.share_item_update(uuid, uuid, jsonb);
drop function if exists public.share_item_delete(uuid, uuid);
drop function if exists public.share_reorder(uuid, uuid[]);
drop function if exists public.share_list_update(uuid, jsonb);

create or replace function public.share_payload(p_list uuid, p_role text, p_session uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'role', p_role,
    'session', p_session,
    'list', (
      select jsonb_build_object(
        'id', l.id,
        'title', l.title,
        'subject', l.subject,
        'emoji', l.emoji,
        'color', l.color,
        'currency', l.currency,
        'ownerId', l.owner_id,
        'ownerName', l.owner_name,
        'role', p_role,
        'archivedAt', l.archived_at,
        'createdAt', l.created_at,
        'updatedAt', l.updated_at
      )
      from public.lists l
      where l.id = p_list
    ),
    'items', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', i.id,
            'listId', i.list_id,
            'title', i.title,
            'imageUrl', i.image_url,
            'note', i.note,
            'checked', i.checked,
            'checkedAt', i.checked_at,
            'store', i.store,
            'purchasedAt', to_char(i.purchased_at, 'YYYY-MM-DD'),
            'price', i.price,
            'currency', i.currency,
            'position', i.position,
            'deletedAt', i.deleted_at,
            'createdBy', i.created_by,
            'createdByName', i.created_by_name,
            'createdAt', i.created_at
          )
          order by i.position, i.created_at
        ),
        '[]'::jsonb
      )
      from public.items i
      where i.list_id = p_list
        and (i.deleted_at is null or i.deleted_at > now() - interval '30 days')
    )
  );
$$;

-- Redeem the link. Returns the list and a session key; the link is spent.
create or replace function public.share_read(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_link public.share_links;
begin
  select * into v_link from public.share_links where token = p_token;
  if not found then return null; end if;

  if v_link.used_at is not null then
    raise exception 'This link has already been opened' using errcode = '42501';
  end if;

  update public.share_links
     set used_at = now(), session_token = gen_random_uuid()
   where token = p_token
  returning * into v_link;

  return public.share_payload(v_link.list_id, v_link.role, v_link.session_token);
end;
$$;

-- Coming back to the page (reload, another tab) uses the session, not the link.
create or replace function public.share_read_session(p_session uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_link public.share_links;
begin
  select * into v_link from public.share_links where session_token = p_session;
  if not found then return null; end if;
  return public.share_payload(v_link.list_id, v_link.role, v_link.session_token);
end;
$$;

create or replace function public.share_item_add(p_session uuid, p_item jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_link public.share_links;
  v_item public.items;
  v_pos  integer;
begin
  select * into v_link from public.share_links where session_token = p_session;
  if not found then raise exception 'This link is no longer active' using errcode = '42501'; end if;
  if v_link.role <> 'editor' then raise exception 'This list is view only' using errcode = '42501'; end if;

  select coalesce(max(position), -1) + 1 into v_pos from public.items where list_id = v_link.list_id;

  insert into public.items (list_id, title, image_url, note, checked, checked_at, store, purchased_at, price, currency, position)
  values (
    v_link.list_id,
    coalesce(nullif(p_item ->> 'title', ''), 'Untitled'),
    nullif(p_item ->> 'image_url', ''),
    coalesce(p_item ->> 'note', ''),
    coalesce((p_item ->> 'checked')::boolean, false),
    nullif(p_item ->> 'checked_at', '')::timestamptz,
    nullif(p_item ->> 'store', ''),
    nullif(p_item ->> 'purchased_at', '')::date,
    nullif(p_item ->> 'price', '')::numeric,
    nullif(p_item ->> 'currency', ''),
    v_pos
  )
  returning * into v_item;

  return jsonb_build_object(
    'id', v_item.id,
    'listId', v_item.list_id,
    'title', v_item.title,
    'imageUrl', v_item.image_url,
    'note', v_item.note,
    'checked', v_item.checked,
    'checkedAt', v_item.checked_at,
    'store', v_item.store,
    'purchasedAt', to_char(v_item.purchased_at, 'YYYY-MM-DD'),
    'price', v_item.price,
    'currency', v_item.currency,
    'position', v_item.position,
    'deletedAt', v_item.deleted_at,
    'createdBy', v_item.created_by,
    'createdByName', v_item.created_by_name,
    'createdAt', v_item.created_at
  );
end;
$$;

create or replace function public.share_item_update(p_session uuid, p_item_id uuid, p_patch jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_link public.share_links;
begin
  select * into v_link from public.share_links where session_token = p_session;
  if not found then raise exception 'This link is no longer active' using errcode = '42501'; end if;
  if v_link.role <> 'editor' then raise exception 'This list is view only' using errcode = '42501'; end if;

  update public.items set
    title        = case when p_patch ? 'title'        then coalesce(nullif(p_patch ->> 'title', ''), title) else title end,
    image_url    = case when p_patch ? 'image_url'    then nullif(p_patch ->> 'image_url', '')                  else image_url end,
    note         = case when p_patch ? 'note'         then coalesce(p_patch ->> 'note', '')                      else note end,
    checked      = case when p_patch ? 'checked'      then (p_patch ->> 'checked')::boolean                      else checked end,
    checked_at   = case when p_patch ? 'checked_at'   then nullif(p_patch ->> 'checked_at', '')::timestamptz     else checked_at end,
    store        = case when p_patch ? 'store'        then nullif(p_patch ->> 'store', '')                       else store end,
    purchased_at = case when p_patch ? 'purchased_at' then nullif(p_patch ->> 'purchased_at', '')::date          else purchased_at end,
    price        = case when p_patch ? 'price'        then nullif(p_patch ->> 'price', '')::numeric              else price end,
    currency     = case when p_patch ? 'currency'     then nullif(p_patch ->> 'currency', '')                   else currency end,
    deleted_at   = case when p_patch ? 'deleted_at'   then nullif(p_patch ->> 'deleted_at', '')::timestamptz      else deleted_at end
  where id = p_item_id and list_id = v_link.list_id;
end;
$$;

create or replace function public.share_item_delete(p_session uuid, p_item_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_link public.share_links;
begin
  select * into v_link from public.share_links where session_token = p_session;
  if not found then raise exception 'This link is no longer active' using errcode = '42501'; end if;
  if v_link.role <> 'editor' then raise exception 'This list is view only' using errcode = '42501'; end if;

  delete from public.items where id = p_item_id and list_id = v_link.list_id;
end;
$$;

create or replace function public.share_reorder(p_session uuid, p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_link public.share_links;
begin
  select * into v_link from public.share_links where session_token = p_session;
  if not found then raise exception 'This link is no longer active' using errcode = '42501'; end if;
  if v_link.role <> 'editor' then raise exception 'This list is view only' using errcode = '42501'; end if;

  update public.items i
     set position = x.ord - 1
    from unnest(p_ids) with ordinality as x (id, ord)
   where i.id = x.id
     and i.list_id = v_link.list_id;
end;
$$;

create or replace function public.share_list_update(p_session uuid, p_patch jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_link public.share_links;
begin
  select * into v_link from public.share_links where session_token = p_session;
  if not found then raise exception 'This link is no longer active' using errcode = '42501'; end if;
  if v_link.role <> 'editor' then raise exception 'This list is view only' using errcode = '42501'; end if;

  update public.lists set
    title    = case when p_patch ? 'title'    then coalesce(nullif(p_patch ->> 'title', ''), title) else title end,
    subject  = case when p_patch ? 'subject'  then coalesce(p_patch ->> 'subject', '')               else subject end,
    emoji    = case when p_patch ? 'emoji'    then coalesce(p_patch ->> 'emoji', emoji)             else emoji end,
    color    = case when p_patch ? 'color'    then coalesce(p_patch ->> 'color', color)             else color end,
    currency = case when p_patch ? 'currency' then coalesce(p_patch ->> 'currency', currency)       else currency end
  where id = v_link.list_id;
end;
$$;

revoke all on function public.share_payload(uuid, text, uuid) from public;
revoke all on function public.share_read(uuid) from public;
revoke all on function public.share_read_session(uuid) from public;
revoke all on function public.share_item_add(uuid, jsonb) from public;
revoke all on function public.share_item_update(uuid, uuid, jsonb) from public;
revoke all on function public.share_item_delete(uuid, uuid) from public;
revoke all on function public.share_reorder(uuid, uuid[]) from public;
revoke all on function public.share_list_update(uuid, jsonb) from public;

grant execute on function public.share_read(uuid) to anon, authenticated;
grant execute on function public.share_read_session(uuid) to anon, authenticated;
grant execute on function public.share_item_add(uuid, jsonb) to anon, authenticated;
grant execute on function public.share_item_update(uuid, uuid, jsonb) to anon, authenticated;
grant execute on function public.share_item_delete(uuid, uuid) to anon, authenticated;
grant execute on function public.share_reorder(uuid, uuid[]) to anon, authenticated;
grant execute on function public.share_list_update(uuid, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Deleted items are kept for 30 days, then purged. The app also hides anything
-- past the window, so this stays tidy even if cron is unavailable.
-- ---------------------------------------------------------------------------
create or replace function public.purge_deleted_items()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  removed integer;
begin
  delete from public.items
   where deleted_at is not null
     and deleted_at < now() - interval '30 days';
  get diagnostics removed = row_count;
  return removed;
end;
$$;

do $do$
begin
  create extension if not exists pg_cron;
exception when others then
  null;
end;
$do$;

do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.unschedule('gather-purge-deleted');
    exception when others then
      null;
    end;
    begin
      perform cron.unschedule('tally-purge-deleted');
    exception when others then
      null;
    end;
    perform cron.schedule('nexli-purge-deleted', '20 3 * * *', 'select public.purge_deleted_items();');
  end if;
exception when others then
  raise notice 'Could not schedule the deleted-items purge: %', sqlerrm;
end;
$do$;

-- ---------------------------------------------------------------------------
-- Photos: one public-read bucket, uploads restricted to your own folder
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('item-images', 'item-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "item images are readable" on storage.objects;
create policy "item images are readable" on storage.objects
  for select using (bucket_id = 'item-images');

drop policy if exists "item images insert own folder" on storage.objects;
create policy "item images insert own folder" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'item-images' and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "item images update own folder" on storage.objects;
create policy "item images update own folder" on storage.objects
  for update to authenticated using (
    bucket_id = 'item-images' and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "item images delete own folder" on storage.objects;
create policy "item images delete own folder" on storage.objects
  for delete to authenticated using (
    bucket_id = 'item-images' and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- Live updates for people viewing the same list
-- ---------------------------------------------------------------------------
-- Full rows in the WAL so realtime filters on list_id also match UPDATE/DELETE.
alter table public.items replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'items'
  ) then
    alter publication supabase_realtime add table public.items;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Ask PostgREST to pick up new tables, columns and functions right away.
-- Grants and RLS policies apply immediately and do not need this.
-- ---------------------------------------------------------------------------
notify pgrst, 'reload schema';
