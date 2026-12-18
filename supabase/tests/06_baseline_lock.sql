-- Tests for the locked scope baseline.
-- Run each part on its own in Supabase → SQL Editor (select the lines, then Run).
-- Every part ends in rollback, so nothing is changed.

-- ---------- Part 1: a stranger sees no baselines ----------
-- Pass: 0.
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select count(*) as stranger_sees_baselines from public.scope_baselines;
rollback;

-- ---------- Part 2: even the database owner can't delete a baseline ----------
-- Pass: fails with "Rows in scope_baselines are permanent and can't be edited or deleted".
begin;
delete from public.scope_baselines;
rollback;

-- ---------- Part 3: even the database owner can't edit an accepted version ----------
-- Pass: fails with "Rows in proposal_versions are permanent and can't be edited or deleted".
begin;
update public.proposal_versions set total_cad = 1
where id in (select version_id from public.scope_baselines);
rollback;

-- ---------- Part 4: even the database owner can't edit a sent proposal ----------
-- Pass: fails with "This proposal has been sent and can't be edited or deleted. Use a change request instead."
begin;
update public.proposals set intro = 'Changed after sending' where status = 'sent';
rollback;
