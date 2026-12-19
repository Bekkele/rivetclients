-- Security test for "Mark as handled". Run AFTER 11_question_handled.sql,
-- and only once at least one client question exists.
-- Run each part on its own in Supabase → SQL Editor (select the lines, then Run).
-- Every part ends in rollback, so nothing is changed.

-- ---------- Part 1: a stranger can't mark your question ----------
-- Pass: fails with "Question not found, or already marked as handled".
begin;
select set_config('test.q', (select id::text from public.proposal_questions limit 1), true);
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select public.mark_question_handled(current_setting('test.q')::uuid);
rollback;

-- ---------- Part 2: a signed-out visitor can't call it at all ----------
-- Pass: fails with "permission denied for function mark_question_handled".
begin;
select set_config('test.q', (select id::text from public.proposal_questions limit 1), true);
set local role anon;
select public.mark_question_handled(current_setting('test.q')::uuid);
rollback;

-- ---------- Part 3: you can't edit a question directly from the app ----------
-- Pass: fails with "permission denied for table proposal_questions".
begin;
select set_config('test.q', (select id::text from public.proposal_questions limit 1), true);
select set_config('test.owner', (select owner_id::text from public.proposal_questions where id = current_setting('test.q')::uuid), true);
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', current_setting('test.owner'), 'role', 'authenticated')::text, true);
update public.proposal_questions set message = 'changed' where id = current_setting('test.q')::uuid;
rollback;

-- ---------- Part 4: you can mark your own question, once ----------
-- Pass: the first select shows a date (marked_at). The second select fails
-- with "Question not found, or already marked as handled".
begin;
select set_config('test.q', (select id::text from public.proposal_questions where handled_at is null limit 1), true);
select set_config('test.owner', (select owner_id::text from public.proposal_questions where id = current_setting('test.q')::uuid), true);
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', current_setting('test.owner'), 'role', 'authenticated')::text, true);
select public.mark_question_handled(current_setting('test.q')::uuid) as marked_at;
select public.mark_question_handled(current_setting('test.q')::uuid);
rollback;
