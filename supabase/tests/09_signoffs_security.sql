-- Security tests for sign-offs. Run AFTER at least one sign-off has been answered.
-- Run each part on its own in Supabase → SQL Editor (select the lines, then Run).
-- Every part ends in rollback.

-- ---------- Part 1: a stranger sees nothing ----------
-- Pass: 0.
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select count(*) as stranger_sees from public.signoffs;
rollback;

-- ---------- Part 2: a stranger can't request sign-off on your deal ----------
-- Pass: fails with "Sign-offs can only be requested on your own accepted deals".
begin;
select set_config('test.deal_id', (select deal_id::text from public.scope_baselines limit 1), true);
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select public.create_signoff(current_setting('test.deal_id')::uuid, 'final', null, 'https://example.com', 'stranger');
rollback;

-- ---------- Part 3: a link that could run code is refused ----------
-- Pass: fails with a check constraint error on work_url.
begin;
select set_config('test.deal_id', (select deal_id::text from public.scope_baselines limit 1), true);
select set_config('test.owner', (select owner_id::text from public.scope_baselines limit 1), true);
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.owner'), 'role', 'authenticated')::text, true);
select public.create_signoff(current_setting('test.deal_id')::uuid, 'final', null, 'javascript:alert(1)', null);
rollback;

-- ---------- Part 4: an answered sign-off can't be edited, even by the database owner ----------
-- Pass: fails with "This sign-off has been answered and can't be edited".
begin;
update public.signoffs set work_url = 'https://example.com' where status <> 'pending';
rollback;

-- ---------- Part 5: a sign-off can't be deleted ----------
-- Pass: fails with "Sign-offs are permanent and can't be deleted".
begin;
delete from public.signoffs;
rollback;
