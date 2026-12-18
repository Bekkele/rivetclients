-- RLS test for proposals.
-- Run in Supabase → SQL Editor AFTER you've saved at least one proposal in the app.
-- It pretends to be a different freelancer, checks they can't see, edit or
-- delete your proposals, then undoes everything (rollback). Safe to run any time.
-- Pass: all three numbers are 0.

begin;

-- Pretend to be a stranger (a made-up user id)
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';

with changed as (
  update public.proposals set intro = 'changed by a stranger' returning id
),
removed as (
  delete from public.proposals returning id
)
select
  (select count(*) from public.proposals) as stranger_sees,
  (select count(*) from changed)          as stranger_changed,
  (select count(*) from removed)          as stranger_deleted;

rollback;
