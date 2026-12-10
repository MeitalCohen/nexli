-- Behavioural checks for supabase/schema.sql, run against the shim.
-- Asserts that owners, invited members and public share links see exactly
-- what they should — and nothing more.

\set ON_ERROR_STOP on
\set QUIET on

create or replace function public.expect(ok boolean, msg text)
returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL: %', msg; end if;
end;
$$;

create or replace function public.expect_fail(statement text, msg text)
returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    return;
  end;
  raise exception 'FAIL: %', msg;
end;
$$;

insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'owner@test.dev'),
  ('22222222-2222-4222-8222-222222222222', 'friend@test.dev'),
  ('44444444-4444-4444-8444-444444444444', 'stranger@test.dev');

-- --------------------------------------------------------------------------
-- Owner: create a list and two items
-- --------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
set request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","email":"owner@test.dev","role":"authenticated","user_metadata":{"name":"Nimrod Vein"}}';

insert into public.lists (id, owner_id, title, subject)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'Board games', 'Games night');

insert into public.items (id, list_id, title, position) values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Catan', 0),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Wingspan', 1);

select public.expect((select public.list_role('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')) = 'owner', 'owner sees their own list as owner');
select public.expect(
  (select owner_name from public.lists where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') = 'Nimrod Vein',
  'the list records who created it'
);
select public.expect(
  (select created_by_name from public.items where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1') = 'Nimrod Vein',
  'items record their author'
);
select public.expect(
  (select created_by from public.items where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1') = '11111111-1111-4111-8111-111111111111',
  'the item author is the signed-in user'
);

-- --------------------------------------------------------------------------
-- A stranger sees nothing
-- --------------------------------------------------------------------------
set request.jwt.claim.sub = '44444444-4444-4444-8444-444444444444';
set request.jwt.claims = '{"sub":"44444444-4444-4444-8444-444444444444","email":"stranger@test.dev","role":"authenticated"}';

select public.expect((select count(*) from public.lists) = 0, 'stranger must not see the list');
select public.expect((select count(*) from public.items) = 0, 'stranger must not see items');

do $$
begin
  begin
    insert into public.items (list_id, title) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Sneaky');
    raise exception 'FAIL: stranger inserted an item';
  exception when insufficient_privilege then null;
  end;
end;
$$;

-- --------------------------------------------------------------------------
-- Invited as viewer: read yes, write no
-- --------------------------------------------------------------------------
reset role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
set request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","email":"owner@test.dev","role":"authenticated","user_metadata":{"name":"Nimrod Vein"}}';
insert into public.list_members (list_id, email, role)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'friend@test.dev', 'viewer');

set request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222';
set request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","email":"friend@test.dev","role":"authenticated","user_metadata":{"name":"Meital Cohen"}}';

select public.expect((select count(*) from public.lists) = 1, 'viewer sees the shared list');
select public.expect((select count(*) from public.items) = 2, 'viewer sees its items');
select public.expect((select public.list_role('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')) = 'viewer', 'viewer role resolves');

do $$
begin
  begin
    insert into public.items (list_id, title) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Nope');
    raise exception 'FAIL: viewer inserted an item';
  exception when insufficient_privilege then null;
  end;
end;
$$;

-- RLS silently filters rows on UPDATE/DELETE, so assert nothing changed.
update public.list_members set role = 'editor';
select public.expect(
  (select role from public.list_members where email = 'friend@test.dev') = 'viewer',
  'viewer cannot change permissions'
);

delete from public.list_members where email = 'friend@test.dev';
select public.expect((select count(*) from public.list_members) = 1, 'viewer cannot remove members');

-- --------------------------------------------------------------------------
-- Promoted to editor: can write
-- --------------------------------------------------------------------------
set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
set request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","email":"owner@test.dev","role":"authenticated","user_metadata":{"name":"Nimrod Vein"}}';
update public.list_members set role = 'editor' where email = 'friend@test.dev';

set request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222';
set request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","email":"friend@test.dev","role":"authenticated","user_metadata":{"name":"Meital Cohen"}}';
insert into public.items (id, list_id, title, position)
values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Azul', 2);
select public.expect((select count(*) from public.items) = 3, 'editor adds items');
select public.expect(
  (select created_by_name from public.items where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3') = 'Meital Cohen',
  'an editor is recorded as the author of what they add'
);

-- --------------------------------------------------------------------------
-- Each user arranges their own lists, without affecting anyone else
-- --------------------------------------------------------------------------
set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
set request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","email":"owner@test.dev","role":"authenticated","user_metadata":{"name":"Nimrod Vein"}}';

insert into public.list_order (user_id, list_id, position)
values ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 0);

select public.expect(
  (select count(*) from public.list_order) = 1,
  'the owner sees their own list order'
);

set request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222';
set request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","email":"friend@test.dev","role":"authenticated","user_metadata":{"name":"Meital Cohen"}}';

select public.expect((select count(*) from public.list_order) = 0, 'a member cannot see someone else''s order');

insert into public.list_order (user_id, list_id, position)
values ('22222222-2222-4222-8222-222222222222', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 4);
select public.expect(
  (select position from public.list_order where user_id = '22222222-2222-4222-8222-222222222222') = 4,
  'each member keeps their own arrangement'
);

do $$
begin
  begin
    insert into public.list_order (user_id, list_id, position)
    values ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 9);
    raise exception 'FAIL: someone wrote another user''s order';
  exception when insufficient_privilege then null;
  end;
end;
$$;

set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
set request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","email":"owner@test.dev","role":"authenticated","user_metadata":{"name":"Nimrod Vein"}}';

-- --------------------------------------------------------------------------
-- Public share link: redeemable once, view only
-- --------------------------------------------------------------------------
reset role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
set request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","email":"owner@test.dev","role":"authenticated","user_metadata":{"name":"Nimrod Vein"}}';
insert into public.share_links (token, list_id, role)
values ('33333333-3333-4333-8333-333333333333', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'viewer');

set role anon;
set request.jwt.claim.sub = '';
set request.jwt.claims = '{"role":"anon"}';

select public.expect((select count(*) from public.lists) = 0, 'anon has no direct table access');
select public.expect(
  (select used_at from public.share_links where token = '33333333-3333-4333-8333-333333333333') is null,
  'a fresh link starts unused'
);

-- First open: the link is redeemed and a session comes back.
select public.share_read('33333333-3333-4333-8333-333333333333')::text as share_body \gset
select public.expect((:'share_body'::jsonb ->> 'role') = 'viewer', 'share_read reports the link role');
select public.expect(
  (:'share_body'::jsonb -> 'list' ->> 'ownerName') = 'Nimrod Vein',
  'share_read exposes who created the list'
);
select public.expect(jsonb_array_length(:'share_body'::jsonb -> 'items') = 3, 'share_read returns items in order');
select (:'share_body'::jsonb ->> 'session') as share_session \gset
select public.expect((:'share_session') is not null, 'opening the link hands back a session');

-- The link itself is now spent.
select public.expect_fail(
  format('select public.share_read(%L)', '33333333-3333-4333-8333-333333333333'),
  'a one-time link cannot be opened twice'
);
select public.expect(
  public.share_read('99999999-9999-4999-8999-999999999999') is null,
  'unknown token returns null'
);

-- The session can read, but a viewer cannot write.
select public.expect(
  jsonb_array_length(public.share_read_session(:'share_session') -> 'items') = 3,
  'the session keeps the list readable'
);
select public.expect_fail(
  format('select public.share_item_add(%L, %L::jsonb)', :'share_session', '{"title":"Nope"}'),
  'view-only link wrote an item'
);

-- --------------------------------------------------------------------------
-- Link upgraded to editor: full CRUD + reorder through the session
-- --------------------------------------------------------------------------
reset role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
set request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","email":"owner@test.dev","role":"authenticated","user_metadata":{"name":"Nimrod Vein"}}';
update public.share_links set role = 'editor' where token = '33333333-3333-4333-8333-333333333333';

set role anon;
set request.jwt.claim.sub = '';
set request.jwt.claims = '{"role":"anon"}';

select public.share_item_add(:'share_session', '{"title":"Codenames","note":"party game"}'::jsonb)::text as added \gset
select public.expect((:'added'::jsonb ->> 'title') = 'Codenames', 'editor link adds an item');
select public.expect((:'added'::jsonb ->> 'createdBy') is null, 'anonymous contributors are not attributed');

select public.share_item_update(
  :'share_session',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  '{"checked":true,"checked_at":"2025-11-14T12:00:00Z","store":"The Puzzle Shop","price":44.9,"currency":"ILS","purchased_at":"2025-11-14"}'::jsonb
);

select public.expect(
  (select public.share_read_session(:'share_session') -> 'items' -> 0 ->> 'store') = 'The Puzzle Shop',
  'purchase details are saved through the session'
);
select public.expect(
  (select public.share_read_session(:'share_session') -> 'items' -> 0 ->> 'price')::numeric = 44.9,
  'price is saved through the session'
);
select public.expect(
  (select public.share_read_session(:'share_session') -> 'items' -> 0 ->> 'purchasedAt') = '2025-11-14',
  'purchase date round-trips as YYYY-MM-DD'
);
select public.expect(
  (select public.share_read_session(:'share_session') -> 'items' -> 0 ->> 'currency') = 'ILS',
  'item currency round-trips through the link'
);
select public.expect(
  (select public.share_read_session(:'share_session') -> 'items' -> 0 ->> 'checkedAt') is not null,
  'the time an item was bought round-trips through the link'
);

select public.share_reorder(
  :'share_session',
  array['bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1']::uuid[]
);
select public.expect(
  (select public.share_read_session(:'share_session') -> 'items' -> 0 ->> 'id') = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3',
  'reorder through the link works'
);

select public.share_item_delete(:'share_session', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2');
select public.expect(
  jsonb_array_length(public.share_read_session(:'share_session') -> 'items') = 3,
  'delete through the link works'
);

-- --------------------------------------------------------------------------
-- Deleted items linger (crossed out) for 30 days, then disappear
-- --------------------------------------------------------------------------
select public.share_item_update(
  :'share_session',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3',
  jsonb_build_object('deleted_at', now() - interval '1 day')
);

select public.expect(
  exists (
    select 1 from jsonb_array_elements(public.share_read_session(:'share_session') -> 'items') e
    where e ->> 'id' = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3' and e ->> 'deletedAt' is not null
  ),
  'soft-deleted items stay on the list'
);

select public.expect(
  jsonb_array_length(public.share_read_session(:'share_session') -> 'items') = 3,
  'soft delete does not remove the row'
);

-- Past the 30 day window the item is hidden even before the purge runs.
reset role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
set request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","email":"owner@test.dev","role":"authenticated","user_metadata":{"name":"Nimrod Vein"}}';
update public.items set deleted_at = now() - interval '40 days'
 where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3';

set role anon;
set request.jwt.claim.sub = '';
select public.expect(
  not exists (
    select 1 from jsonb_array_elements(public.share_read_session(:'share_session') -> 'items') e
    where e ->> 'id' = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3'
  ),
  'items older than 30 days are hidden from shares'
);

-- Restore through the link
select public.share_item_update(
  :'share_session',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3',
  '{"deleted_at":null}'::jsonb
);
select public.expect(
  exists (
    select 1 from jsonb_array_elements(public.share_read_session(:'share_session') -> 'items') e
    where e ->> 'id' = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3' and e ->> 'deletedAt' is null
  ),
  'restoring brings the item back'
);

-- The purge removes only what is past the window
reset role;
update public.items set deleted_at = now() - interval '40 days'
 where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3';
select public.expect((select public.purge_deleted_items()) = 1, 'purge removes expired deleted items');
select public.expect(
  not exists (select 1 from public.items where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3'),
  'purged item is gone for good'
);

-- --------------------------------------------------------------------------
-- Turning the link off revokes the session too
-- --------------------------------------------------------------------------
reset role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
set request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","email":"owner@test.dev","role":"authenticated","user_metadata":{"name":"Nimrod Vein"}}';
delete from public.share_links where token = '33333333-3333-4333-8333-333333333333';

set role anon;
set request.jwt.claim.sub = '';
select public.expect(
  public.share_read_session(:'share_session') is null,
  'revoking the link ends the session'
);

-- --------------------------------------------------------------------------
-- Item names are unique inside a list
-- --------------------------------------------------------------------------
reset role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
set request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","email":"owner@test.dev","role":"authenticated","user_metadata":{"name":"Nimrod Vein"}}';

insert into public.lists (id, owner_id, title)
values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '11111111-1111-4111-8111-111111111111', 'Uniqueness');
insert into public.items (id, list_id, title, position) values
  ('cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Catan', 0),
  ('cccccccc-cccc-4ccc-8ccc-ccccccccccc2', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Wingspan', 1);

select public.expect_fail(
  'insert into public.items (list_id, title) values (''dddddddd-dddd-4ddd-8ddd-dddddddddddd'', ''catan'')',
  'duplicate names are rejected (case-insensitive)'
);
select public.expect_fail(
  'update public.items set title = ''CATAN'' where id = ''cccccccc-cccc-4ccc-8ccc-ccccccccccc2''',
  'renaming an item to a duplicate is rejected'
);

update public.items set deleted_at = now()
 where id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
insert into public.items (list_id, title) values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Catan');
select public.expect(
  (select count(*) from public.items where list_id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' and deleted_at is null) = 2,
  'a deleted name can be used again'
);

insert into public.lists (id, owner_id, title)
values ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', '11111111-1111-4111-8111-111111111111', 'Other');
insert into public.items (list_id, title) values ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'Catan');
select public.expect(
  (select count(*) from public.items where list_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee') = 1,
  'the same name is allowed on another list'
);

-- --------------------------------------------------------------------------
-- The creator decides who is on the list, and what each person can do
-- --------------------------------------------------------------------------
reset role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
set request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","email":"owner@test.dev","role":"authenticated","user_metadata":{"name":"Nimrod Vein"}}';

select public.expect(
  (select count(*) from public.list_members where list_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') = 1,
  'the owner can see who has access'
);

select public.expect_fail(
  format(
    'insert into public.list_members (list_id, email, role) values (%L, %L, %L)',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'OWNER@Test.dev', 'viewer'
  ),
  'the owner cannot be invited as a member of their own list'
);

-- Email is the key, so it is stored the way a token reports it.
insert into public.list_members (list_id, email, role)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'MiXeD@Test.dev', 'viewer');
select public.expect(
  (select count(*) from public.list_members
    where list_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and email = 'mixed@test.dev') = 1,
  'invited emails are stored lowercase'
);

update public.list_members set role = 'editor' where email = 'mixed@test.dev';
select public.expect(
  (select role from public.list_members where email = 'mixed@test.dev') = 'editor',
  'the owner can promote a member'
);
update public.list_members set role = 'viewer' where email = 'mixed@test.dev';
select public.expect(
  (select role from public.list_members where email = 'mixed@test.dev') = 'viewer',
  'the owner can demote a member'
);

delete from public.list_members where email = 'mixed@test.dev';
select public.expect(
  (select count(*) from public.list_members
    where list_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and email = 'mixed@test.dev') = 0,
  'the owner can remove someone'
);

-- An editor has the list, but not control over who else has it.
set request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222';
set request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","email":"friend@test.dev","role":"authenticated","user_metadata":{"name":"Meital Cohen"}}';

select public.expect(
  (select count(*) from public.list_members where list_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') >= 1,
  'a member can see who else has access'
);
select public.expect_fail(
  format(
    'insert into public.list_members (list_id, email, role) values (%L, %L, %L)',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'stranger@test.dev', 'viewer'
  ),
  'an editor cannot invite people'
);
update public.list_members set role = 'viewer' where email = 'friend@test.dev';
select public.expect(
  (select role from public.list_members where email = 'friend@test.dev') = 'editor',
  'an editor cannot change permissions'
);
delete from public.list_members where email = 'friend@test.dev';
select public.expect(
  (select count(*) from public.list_members where email = 'friend@test.dev') = 1,
  'an editor cannot remove people'
);

-- Removing someone cuts their access immediately.
set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
set request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","email":"owner@test.dev","role":"authenticated","user_metadata":{"name":"Nimrod Vein"}}';
delete from public.list_members where email = 'friend@test.dev';

set request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222';
set request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","email":"friend@test.dev","role":"authenticated","user_metadata":{"name":"Meital Cohen"}}';
select public.expect(
  (select count(*) from public.lists) = 0,
  'removing someone revokes their access immediately'
);

reset role;
-- --------------------------------------------------------------------------
-- A shared list stays with its owner: members can leave, never delete it
-- --------------------------------------------------------------------------
reset role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
set request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","email":"owner@test.dev","role":"authenticated","user_metadata":{"name":"Nimrod Vein"}}';

insert into public.lists (id, owner_id, title)
values ('ffffffff-ffff-4fff-8fff-ffffffffffff', '11111111-1111-4111-8111-111111111111', 'Library');
insert into public.items (id, list_id, title, position)
values ('ffffffff-ffff-4fff-8fff-fffffffffff1', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'Dune', 0);
insert into public.list_members (list_id, email, role)
values ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'friend@test.dev', 'editor');

set request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222';
set request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","email":"friend@test.dev","role":"authenticated","user_metadata":{"name":"Meital Cohen"}}';

select public.expect((select count(*) from public.lists) = 1, 'the invited person sees the shared list');

-- The delete policy is owner-only, so asking to delete it removes nothing.
delete from public.lists where id = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
select public.expect(
  (select count(*) from public.lists where id = 'ffffffff-ffff-4fff-8fff-ffffffffffff') = 1,
  'a member cannot delete the shared list'
);
select public.expect(
  (select count(*) from public.items where list_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff') = 1,
  'the items survive a member''s delete attempt'
);

-- Leaving is the member's own way out: it only drops their membership.
select public.leave_list('ffffffff-ffff-4fff-8fff-ffffffffffff');
select public.expect((select count(*) from public.lists) = 0, 'leaving ends the member''s access');
select public.expect((select count(*) from public.items) = 0, 'leaving hides the items too');

reset role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
set request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","email":"owner@test.dev","role":"authenticated","user_metadata":{"name":"Nimrod Vein"}}';

select public.expect(
  (select count(*) from public.lists where id = 'ffffffff-ffff-4fff-8fff-ffffffffffff') = 1,
  'the owner still has the list after a member leaves'
);
select public.expect(
  (select count(*) from public.items where list_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff') = 1,
  'the items stay after a member leaves'
);
select public.expect(
  (select count(*) from public.list_members where list_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff') = 0,
  'only the leaving member''s row was removed'
);

-- The owner cannot "leave" their own list — they delete it instead.
select public.expect_fail(
  format('select public.leave_list(%L)', 'ffffffff-ffff-4fff-8fff-ffffffffffff'),
  'an owner cannot leave their own list'
);

-- Leaving twice is harmless: the second call simply finds nothing.
set request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222';
set request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","email":"friend@test.dev","role":"authenticated","user_metadata":{"name":"Meital Cohen"}}';
select public.leave_list('ffffffff-ffff-4fff-8fff-ffffffffffff');
select public.expect((select count(*) from public.lists) = 0, 'leaving twice changes nothing');
\echo 'SQL checks passed'
