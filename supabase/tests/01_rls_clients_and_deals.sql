-- RLS test for clients and deals.
-- Run in Supabase → SQL Editor AFTER you've added at least one client in the app.
-- It pretends to be a different freelancer, checks they see nothing,
-- then undoes everything (rollback), so it's safe to run any time.

begin;

-- Pretend to be a stranger (a made-up user id)
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';

-- 1. A stranger sees none of your clients or deals: both should say 0
select 'stranger sees clients' as test, count(*) as rows from public.clients
union all
select 'stranger sees deals', count(*) from public.deals;

-- 2. A stranger can't change your deals: should say 0 rows changed
with changed as (
  update public.deals set stage = 'closed_lost' returning id
)
select 'stranger changed deals' as test, count(*) as rows from changed;

rollback;
