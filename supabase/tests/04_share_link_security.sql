-- Security test for sent versions, opens and the client link.
-- Run in Supabase → SQL Editor AFTER you've sent at least one proposal
-- and opened its link once in a private window.
-- It pretends to be a different freelancer, then undoes everything (rollback).
-- Pass: the first two numbers are 0, and bad_token_finds_nothing is true.

begin;

-- Pretend to be a stranger (a made-up user id)
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';

select
  (select count(*) from public.proposal_versions) as stranger_sees_versions,
  (select count(*) from public.proposal_opens)    as stranger_sees_opens,
  public.get_proposal_by_token(repeat('0', 64)) is null as bad_token_finds_nothing;

rollback;
