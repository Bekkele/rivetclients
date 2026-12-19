-- Rivet Clients: 4a. Full share-link and two-freelancer security test
--
-- Run the WHOLE file at once in Supabase → SQL Editor, after 10_security_tidy.sql.
-- It needs two freelancer accounts (any two sign-ups in the app).
--
-- What it does, all inside one transaction that is rolled back at the end,
-- so nothing is saved and no real data is touched:
--   1. Makes a test client, deal and proposal for each freelancer (A and B).
--   2. Sends both proposals, which creates the first client links.
--   3. Tries every attack: freelancer B on A's data, a signed-out visitor
--      with no link, and a client with a proposal link, a change request
--      link and a sign-off link (three kinds of client link).
--   4. Shows one row per check, with PASS or FAIL.
--
-- Pass: every row says PASS.

begin;

-- ---------- Results table and helpers (temporary, gone after rollback) ----------
create temp table results (
  n           int,
  area        text,
  check_name  text,
  result      text,
  detail      text
) on commit drop;

-- Records one check
create function pg_temp.record(p_n int, p_area text, p_check text, p_pass boolean, p_detail text)
returns void language sql as $$
  insert into pg_temp.results values
    (p_n, p_area, p_check, case when p_pass then 'PASS' else 'FAIL' end, left(p_detail, 160));
$$;

-- Runs one SQL query as someone else and reports what happened:
-- "ok:<first value>" or "error:<message>".
-- p_role: 'anon' (signed-out visitor or client link) or 'authenticated' (a freelancer)
-- p_sub:  the freelancer's user id, or null for a visitor
create function pg_temp.try_as(p_role text, p_sub uuid, p_sql text)
returns text language plpgsql as $$
declare
  v text;
begin
  perform set_config('request.jwt.claims',
    case when p_sub is null then '{"role": "anon"}'
         else json_build_object('sub', p_sub, 'role', p_role)::text end, true);
  execute format('set local role %I', p_role);
  begin
    execute p_sql into v;
    execute 'reset role';
    return 'ok:' || coalesce(v, 'null');
  exception when others then
    execute 'reset role';
    return 'error:' || sqlerrm;
  end;
end;
$$;

-- Saved values (ids and tokens) are read back with this
create function pg_temp.v(p_name text) returns text language sql as $$
  select current_setting('t.' || p_name);
$$;

-- ---------- 1. Test data for freelancers A and B ----------
do $$
declare
  a uuid; b uuid;
  ca uuid; cb uuid; da uuid; db uuid; pa uuid; pb uuid;
begin
  select id into a from auth.users order by created_at limit 1;
  select id into b from auth.users order by created_at offset 1 limit 1;
  if b is null then
    raise exception 'This test needs two freelancer accounts. Sign up a second one in the app first.';
  end if;

  insert into public.clients (owner_id, name, email) values (a, 'Security test client A', 'client-a@example.com') returning id into ca;
  insert into public.clients (owner_id, name, email) values (b, 'Security test client B', 'client-b@example.com') returning id into cb;
  insert into public.deals (owner_id, client_id, title, value_cad) values (a, ca, 'Security test deal A', 1000) returning id into da;
  insert into public.deals (owner_id, client_id, title, value_cad) values (b, cb, 'Security test deal B', 2000) returning id into db;

  insert into public.proposals (owner_id, deal_id, deliverables, revision_rounds, milestones, exclusions)
  values (a, da, '[{"id": "d1", "name": "Website", "price": 1000}]', 1,
          '[{"id": "m1", "name": "Launch", "date": "2027-03-01"}]', '[{"id": "x1", "text": "Hosting"}]')
  returning id into pa;
  insert into public.proposals (owner_id, deal_id, deliverables, revision_rounds, milestones, exclusions)
  values (b, db, '[{"id": "d1", "name": "Shop", "price": 2000}]', 1,
          '[{"id": "m1", "name": "Launch", "date": "2027-04-01"}]', '[{"id": "x1", "text": "Photos"}]')
  returning id into pb;

  perform set_config('t.a', a::text, true);   perform set_config('t.b', b::text, true);
  perform set_config('t.ca', ca::text, true); perform set_config('t.cb', cb::text, true);
  perform set_config('t.da', da::text, true); perform set_config('t.db', db::text, true);
  perform set_config('t.pa', pa::text, true); perform set_config('t.pb', pb::text, true);
end $$;

-- Each freelancer sends their own proposal: this creates the proposal links
select set_config('t.ta', substr(pg_temp.try_as('authenticated', pg_temp.v('a')::uuid,
  format('select public.send_proposal(%L)', pg_temp.v('pa'))), 4), true);
select set_config('t.tb', substr(pg_temp.try_as('authenticated', pg_temp.v('b')::uuid,
  format('select public.send_proposal(%L)', pg_temp.v('pb'))), 4), true);

-- B's client accepts B's proposal (A's is tested below)
select pg_temp.try_as('anon', null, format(
  $q$select public.accept_proposal(%L, 'Client B', 'client-b@example.com', '["d1","m1","x1","revisions"]')$q$,
  pg_temp.v('tb')));

-- B adds a change request and a sign-off request
-- (save the new id first, then look up its link token in a separate step)
select set_config('t.crb_id', substr(pg_temp.try_as('authenticated', pg_temp.v('b')::uuid,
  format($q$select public.create_change_request(%L, 'B extra page', false, 300, 2, 0)$q$, pg_temp.v('db'))), 4), true);
select set_config('t.crb', (select token from public.change_requests where id = pg_temp.v('crb_id')::uuid), true);
select set_config('t.sb_id', substr(pg_temp.try_as('authenticated', pg_temp.v('b')::uuid,
  format($q$select public.create_signoff(%L, 'final', null, 'https://example.com/b', null)$q$, pg_temp.v('db'))), 4), true);
select set_config('t.sb', (select token from public.signoffs where id = pg_temp.v('sb_id')::uuid), true);

-- ---------- 2. Proposal link (client with A's link) ----------
select pg_temp.record(1, 'Proposal link', 'Link shows only its own deal',
  r = 'ok:Security test deal A', r)
from (select pg_temp.try_as('anon', null,
  format($q$select public.get_proposal_by_token(%L) ->> 'deal_title'$q$, pg_temp.v('ta'))) r) x;

select pg_temp.record(2, 'Proposal link', 'One changed character finds nothing',
  r = 'ok:null', r)
from (select pg_temp.try_as('anon', null,
  format($q$select public.get_proposal_by_token(%L)::text$q$,
    left(pg_temp.v('ta'), 63) || case when right(pg_temp.v('ta'), 1) = 'a' then 'b' else 'a' end)) r) x;

select pg_temp.record(3, 'Proposal link', 'Can''t accept with an item unticked',
  r like 'error:Tick every item%', r)
from (select pg_temp.try_as('anon', null, format(
  $q$select public.accept_proposal(%L, 'Client A', 'client-a@example.com', '["d1","m1","revisions"]')$q$,
  pg_temp.v('ta'))) r) x;

select pg_temp.record(4, 'Proposal link', 'Can''t accept with a made-up extra item',
  r like 'error:Tick every item%', r)
from (select pg_temp.try_as('anon', null, format(
  $q$select public.accept_proposal(%L, 'Client A', 'client-a@example.com', '["d1","m1","x1","revisions","free-logo"]')$q$,
  pg_temp.v('ta'))) r) x;

select pg_temp.record(5, 'Proposal link', 'Accepting with every item ticked works',
  r like 'ok:%', r)
from (select pg_temp.try_as('anon', null, format(
  $q$select public.accept_proposal(%L, 'Client A', 'client-a@example.com', '["d1","m1","x1","revisions"]')$q$,
  pg_temp.v('ta'))) r) x;

select pg_temp.record(6, 'Proposal link', 'Can''t accept twice',
  r like 'error:This proposal has already been accepted%', r)
from (select pg_temp.try_as('anon', null, format(
  $q$select public.accept_proposal(%L, 'Someone else', 'other@example.com', '["d1","m1","x1","revisions"]')$q$,
  pg_temp.v('ta'))) r) x;

select pg_temp.record(7, 'Proposal link', 'Prices unchanged after both acceptances ($1,000 and $2,000)',
  a_total = 1000 and b_total = 2000, format('A %s, B %s', a_total, b_total))
from (select
  (select total_cad from public.proposal_versions where deal_id = pg_temp.v('da')::uuid) a_total,
  (select total_cad from public.proposal_versions where deal_id = pg_temp.v('db')::uuid) b_total) x;

select pg_temp.try_as('anon', null, format(
  $q$select public.ask_question(%L, 'Client A', 'client-a@example.com', 'Is hosting extra?')$q$, pg_temp.v('ta')));
select pg_temp.record(8, 'Proposal link', 'A question on A''s link only reaches A',
  on_a = 1 and on_b = 0, format('on A %s, on B %s', on_a, on_b))
from (select
  (select count(*) from public.proposal_questions q join public.proposal_versions v on v.id = q.version_id where v.deal_id = pg_temp.v('da')::uuid) on_a,
  (select count(*) from public.proposal_questions q join public.proposal_versions v on v.id = q.version_id where v.deal_id = pg_temp.v('db')::uuid) on_b) x;

select pg_temp.record(9, 'Proposal link', 'A proposal link doesn''t open change requests or sign-offs',
  r = 'ok:true', r)
from (select pg_temp.try_as('anon', null, format(
  $q$select (public.get_change_request_by_token(%1$L) is null and public.get_signoff_by_token(%1$L) is null)::text$q$,
  pg_temp.v('ta'))) r) x;

-- A now has a locked scope: A adds a change request, a sign-off request and a revision round
select set_config('t.cra_id', substr(pg_temp.try_as('authenticated', pg_temp.v('a')::uuid,
  format($q$select public.create_change_request(%L, 'A login area', false, 500, 3, 0)$q$, pg_temp.v('da'))), 4), true);
select set_config('t.cra', (select token from public.change_requests where id = pg_temp.v('cra_id')::uuid), true);
select set_config('t.sa_id', substr(pg_temp.try_as('authenticated', pg_temp.v('a')::uuid,
  format($q$select public.create_signoff(%L, 'final', null, 'https://example.com/a', null)$q$, pg_temp.v('da'))), 4), true);
select set_config('t.sa', (select token from public.signoffs where id = pg_temp.v('sa_id')::uuid), true);
select pg_temp.try_as('authenticated', pg_temp.v('a')::uuid, format(
  $q$with i as (insert into public.revisions (owner_id, deal_id, done_on, note) values (%L, %L, current_date, 'Round 1') returning 1) select count(*) from i$q$,
  pg_temp.v('a'), pg_temp.v('da')));

-- ---------- 3. Change request link (client with A's link) ----------
select pg_temp.record(10, 'Change request link', 'Link shows only its own request',
  r = 'ok:A login area', r)
from (select pg_temp.try_as('anon', null,
  format($q$select public.get_change_request_by_token(%L) ->> 'description'$q$, pg_temp.v('cra'))) r) x;

select pg_temp.record(11, 'Change request link', 'A made-up answer is refused',
  r like 'error:Choose approve or decline%', r)
from (select pg_temp.try_as('anon', null, format(
  $q$select public.decide_change_request(%L, 'approved for free', 'Client A', 'client-a@example.com')$q$,
  pg_temp.v('cra'))) r) x;

select pg_temp.record(12, 'Change request link', 'Approving works',
  r like 'ok:%', r)
from (select pg_temp.try_as('anon', null, format(
  $q$select public.decide_change_request(%L, 'approved', 'Client A', 'client-a@example.com')$q$,
  pg_temp.v('cra'))) r) x;

select pg_temp.record(13, 'Change request link', 'Can''t answer twice',
  r like 'error:This change request has already been answered%', r)
from (select pg_temp.try_as('anon', null, format(
  $q$select public.decide_change_request(%L, 'declined', 'Client A', 'client-a@example.com')$q$,
  pg_temp.v('cra'))) r) x;

select pg_temp.record(14, 'Change request link', 'Approving A''s request left B''s untouched, and A''s price is still $500',
  b_status = 'pending' and a_cost = 500, format('B %s, A cost %s', b_status, a_cost))
from (select
  (select status from public.change_requests where token = pg_temp.v('crb')) b_status,
  (select extra_cost_cad from public.change_requests where token = pg_temp.v('cra')) a_cost) x;

select pg_temp.record(15, 'Change request link', 'A change request link doesn''t open proposals or sign-offs',
  r = 'ok:true', r)
from (select pg_temp.try_as('anon', null, format(
  $q$select (public.get_proposal_by_token(%1$L) is null and public.get_signoff_by_token(%1$L) is null)::text$q$,
  pg_temp.v('cra'))) r) x;

-- ---------- 4. Sign-off link (client with A's link) ----------
select pg_temp.record(16, 'Sign-off link', 'Link shows only its own deal',
  r = 'ok:Security test deal A', r)
from (select pg_temp.try_as('anon', null,
  format($q$select public.get_signoff_by_token(%L) ->> 'deal_title'$q$, pg_temp.v('sa'))) r) x;

select pg_temp.record(17, 'Sign-off link', 'Asking for changes needs a note',
  r like 'error:Say what you%', r)
from (select pg_temp.try_as('anon', null, format(
  $q$select public.decide_signoff(%L, 'changes_requested', 'Client A', 'client-a@example.com', '')$q$,
  pg_temp.v('sa'))) r) x;

select pg_temp.record(18, 'Sign-off link', 'Approving the final delivery works',
  r like 'ok:%', r)
from (select pg_temp.try_as('anon', null, format(
  $q$select public.decide_signoff(%L, 'approved', 'Client A', 'client-a@example.com', null)$q$,
  pg_temp.v('sa'))) r) x;

select pg_temp.record(19, 'Sign-off link', 'Can''t answer twice',
  r like 'error:This sign-off has already been answered%', r)
from (select pg_temp.try_as('anon', null, format(
  $q$select public.decide_signoff(%L, 'changes_requested', 'Client A', 'client-a@example.com', 'redo it')$q$,
  pg_temp.v('sa'))) r) x;

select pg_temp.record(20, 'Sign-off link', 'Only A''s deal moved to Delivered; B''s is still Accepted',
  a_stage = 'delivered' and b_stage = 'accepted', format('A %s, B %s', a_stage, b_stage))
from (select
  (select stage from public.deals where id = pg_temp.v('da')::uuid) a_stage,
  (select stage from public.deals where id = pg_temp.v('db')::uuid) b_stage) x;

select pg_temp.record(21, 'Sign-off link', 'A sign-off link doesn''t open proposals or change requests',
  r = 'ok:true', r)
from (select pg_temp.try_as('anon', null, format(
  $q$select (public.get_proposal_by_token(%1$L) is null and public.get_change_request_by_token(%1$L) is null)::text$q$,
  pg_temp.v('sa'))) r) x;

-- ---------- 5. Two freelancers: B can't see or change A's work ----------
-- (A now has rows in every table, so "0" really means hidden)
select pg_temp.record(22, 'Two freelancers', 'B sees none of A''s rows in any of the 11 tables',
  r = 'ok:0', r || format(' (A really has %s)', a_rows))
from (select pg_temp.try_as('authenticated', pg_temp.v('b')::uuid, format($q$
  select (select count(*) from public.clients where owner_id = %1$L)
       + (select count(*) from public.deals where owner_id = %1$L)
       + (select count(*) from public.proposals where owner_id = %1$L)
       + (select count(*) from public.proposal_versions where owner_id = %1$L)
       + (select count(*) from public.proposal_opens where owner_id = %1$L)
       + (select count(*) from public.proposal_acceptances where owner_id = %1$L)
       + (select count(*) from public.proposal_questions where owner_id = %1$L)
       + (select count(*) from public.scope_baselines where owner_id = %1$L)
       + (select count(*) from public.revisions where owner_id = %1$L)
       + (select count(*) from public.change_requests where owner_id = %1$L)
       + (select count(*) from public.signoffs where owner_id = %1$L)$q$, pg_temp.v('a'))) r,
  (select (select count(*) from public.clients where id = pg_temp.v('ca')::uuid)
        + (select count(*) from public.revisions where deal_id = pg_temp.v('da')::uuid)
        + (select count(*) from public.proposal_opens o join public.proposal_versions v on v.id = o.version_id where v.deal_id = pg_temp.v('da')::uuid)) a_rows) x;

select pg_temp.record(23, 'Two freelancers', 'A sees none of B''s rows',
  r = 'ok:0', r)
from (select pg_temp.try_as('authenticated', pg_temp.v('a')::uuid, format($q$
  select (select count(*) from public.clients where owner_id = %1$L)
       + (select count(*) from public.deals where owner_id = %1$L)
       + (select count(*) from public.proposals where owner_id = %1$L)
       + (select count(*) from public.proposal_versions where owner_id = %1$L)
       + (select count(*) from public.proposal_acceptances where owner_id = %1$L)
       + (select count(*) from public.scope_baselines where owner_id = %1$L)
       + (select count(*) from public.change_requests where owner_id = %1$L)
       + (select count(*) from public.signoffs where owner_id = %1$L)$q$, pg_temp.v('b'))) r) x;

select pg_temp.record(24, 'Two freelancers', 'B can''t edit A''s deal',
  r = 'ok:0', r)
from (select pg_temp.try_as('authenticated', pg_temp.v('b')::uuid, format(
  $q$with u as (update public.deals set title = 'Hacked', value_cad = 1 where id = %L returning 1) select count(*) from u$q$,
  pg_temp.v('da'))) r) x;

select pg_temp.record(25, 'Two freelancers', 'B can''t delete A''s client',
  r = 'ok:0', r)
from (select pg_temp.try_as('authenticated', pg_temp.v('b')::uuid, format(
  $q$with d as (delete from public.clients where id = %L returning 1) select count(*) from d$q$,
  pg_temp.v('ca'))) r) x;

select pg_temp.record(26, 'Two freelancers', 'B can''t add a deal under A''s name',
  r like 'error:%', r)
from (select pg_temp.try_as('authenticated', pg_temp.v('b')::uuid, format(
  $q$with i as (insert into public.deals (owner_id, client_id, title) values (%L, %L, 'Sneaky') returning 1) select count(*) from i$q$,
  pg_temp.v('a'), pg_temp.v('ca'))) r) x;

select pg_temp.record(27, 'Two freelancers', 'B can''t attach a deal to A''s client',
  r like 'error:%', r)
from (select pg_temp.try_as('authenticated', pg_temp.v('b')::uuid, format(
  $q$with i as (insert into public.deals (owner_id, client_id, title) values (%L, %L, 'Sneaky') returning 1) select count(*) from i$q$,
  pg_temp.v('b'), pg_temp.v('ca'))) r) x;

select pg_temp.record(28, 'Two freelancers', 'B can''t send A''s proposal',
  r like 'error:Proposal not found%', r)
from (select pg_temp.try_as('authenticated', pg_temp.v('b')::uuid,
  format('select public.send_proposal(%L)', pg_temp.v('pa'))) r) x;

select pg_temp.record(29, 'Two freelancers', 'B can''t add a change request to A''s deal',
  r like 'error:Change requests can only be added to your own accepted deals%', r)
from (select pg_temp.try_as('authenticated', pg_temp.v('b')::uuid, format(
  $q$select public.create_change_request(%L, 'Sneaky', false, 1, 0, 0)$q$, pg_temp.v('da'))) r) x;

select pg_temp.record(30, 'Two freelancers', 'B can''t request a sign-off on A''s deal',
  r like 'error:Sign-offs can only be requested on your own accepted deals%', r)
from (select pg_temp.try_as('authenticated', pg_temp.v('b')::uuid, format(
  $q$select public.create_signoff(%L, 'final', null, 'https://example.com', null)$q$, pg_temp.v('da'))) r) x;

select pg_temp.record(31, 'Two freelancers', 'B can''t log a revision round on A''s deal',
  r like 'error:%', r)
from (select pg_temp.try_as('authenticated', pg_temp.v('b')::uuid, format(
  $q$with i as (insert into public.revisions (owner_id, deal_id, done_on) values (%L, %L, current_date) returning 1) select count(*) from i$q$,
  pg_temp.v('b'), pg_temp.v('da'))) r) x;

select pg_temp.record(32, 'Two freelancers', 'B can''t read the list of accounts',
  r like 'error:permission denied%', r)
from (select pg_temp.try_as('authenticated', pg_temp.v('b')::uuid, 'select count(*) from auth.users') r) x;

-- ---------- 6. Signed-out visitor with no link ----------
select pg_temp.record(33, 'Visitor, no link', 'Can''t read or change any table directly',
  open_tables = 0, format('%s tables open to visitors', open_tables))
from (select count(*) open_tables
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'
        and has_table_privilege('anon', c.oid, 'select, insert, update, delete')) x;

select pg_temp.record(34, 'Visitor, no link', 'Can only call the 7 client-link functions',
  extra is null and missing is null, coalesce('extra: ' || extra, '') || coalesce(' missing: ' || missing, ''))
from (
  with allowed(f) as (
    select 'get_proposal_by_token' union all select 'accept_proposal' union all select 'ask_question'
    union all select 'get_change_request_by_token' union all select 'decide_change_request'
    union all select 'get_signoff_by_token' union all select 'decide_signoff'),
  callable as (
    select p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and p.prorettype not in ('trigger'::regtype, 'event_trigger'::regtype)
      and has_function_privilege('anon', p.oid, 'execute'))
  select (select string_agg(f, ', ') from callable where f not in (select f from allowed)) extra,
         (select string_agg(f, ', ') from allowed where f not in (select f from callable)) missing
) x;

select pg_temp.record(35, 'Visitor, no link', 'Can''t send a proposal or create change requests or sign-offs',
  r1 like 'error:permission denied%' and r2 like 'error:permission denied%' and r3 like 'error:permission denied%',
  concat_ws(' | ', r1, r2, r3))
from (select
  pg_temp.try_as('anon', null, format('select public.send_proposal(%L)', pg_temp.v('pb'))) r1,
  pg_temp.try_as('anon', null, format($q$select public.create_change_request(%L, 'x', false, 1, 0, 0)$q$, pg_temp.v('db'))) r2,
  pg_temp.try_as('anon', null, format($q$select public.create_signoff(%L, 'final', null, 'https://example.com', null)$q$, pg_temp.v('db'))) r3) x;

-- ---------- Results ----------
select n as "#", area, check_name as "check", result, detail
from pg_temp.results
order by n;

rollback;
