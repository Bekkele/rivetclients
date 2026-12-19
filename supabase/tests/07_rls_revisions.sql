-- RLS test for revisions. Run AFTER you've logged at least one revision round.
-- Run each part on its own in Supabase → SQL Editor (select the lines, then Run).
-- Both parts end in rollback, so nothing is changed.

-- ---------- Part 1: a stranger sees nothing and can't log on your deal ----------
-- Pass: stranger_sees is 0.
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select count(*) as stranger_sees from public.revisions;
rollback;

-- ---------- Part 1b: a stranger can't log a round on your accepted deal ----------
-- Pass: fails with "new row violates row-level security policy".
begin;
-- Remember one of your accepted deals before switching to the stranger
select set_config('test.deal_id', (select deal_id::text from public.scope_baselines limit 1), true);
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';
insert into public.revisions (deal_id, note)
values (current_setting('test.deal_id')::uuid, 'stranger');
rollback;

-- ---------- Part 2: you can't edit or delete a logged round from the app ----------
-- Pass: fails with "permission denied for table revisions".
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';
delete from public.revisions;
rollback;
