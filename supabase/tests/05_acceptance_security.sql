-- Security tests for acceptances and questions.
-- Run AFTER a client has accepted at least one proposal.
-- Run each part on its own in Supabase → SQL Editor (select the lines, then Run).
-- Both parts end in rollback, so nothing is changed.

-- ---------- Part 1: a stranger sees nothing ----------
-- Pass: both numbers are 0.
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';

select
  (select count(*) from public.proposal_acceptances) as stranger_sees_acceptances,
  (select count(*) from public.proposal_questions)   as stranger_sees_questions;
rollback;

-- ---------- Part 2: acceptances are permanent, even for the database owner ----------
-- Pass: it fails with "Rows in proposal_acceptances are permanent and can't be edited or deleted".
begin;
update public.proposal_acceptances set accepted_by_name = 'Someone else';
rollback;
