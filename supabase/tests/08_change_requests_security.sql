-- Security tests for change requests. Run AFTER at least one change request
-- has been approved. Run each part on its own in Supabase → SQL Editor
-- (select the lines, then Run). Every part ends in rollback.

-- ---------- Part 1: a stranger sees nothing ----------
-- Pass: 0.
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select count(*) as stranger_sees from public.change_requests;
rollback;

-- ---------- Part 2: a stranger can't add one to your deal ----------
-- Pass: fails with "Change requests can only be added to your own accepted deals".
begin;
select set_config('test.deal_id', (select deal_id::text from public.scope_baselines limit 1), true);
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select public.create_change_request(current_setting('test.deal_id')::uuid, 'stranger', false, 1, 0, 0);
rollback;

-- ---------- Part 3: an answered request can't be edited, even by the database owner ----------
-- Pass: fails with "This change request has been answered and can't be edited".
begin;
update public.change_requests set extra_cost_cad = 1 where status = 'approved';
rollback;

-- ---------- Part 4: a change request can't be deleted ----------
-- Pass: fails with "Change requests are permanent and can't be deleted".
begin;
delete from public.change_requests;
rollback;
