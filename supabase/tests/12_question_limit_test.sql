-- Test for the question limit. Run AFTER 12_question_limit.sql.
-- Run each part on its own in Supabase → SQL Editor (select the lines, then Run).
-- Both parts end in rollback, so no test questions are kept.

-- ---------- Part 1: at most 5 questions an hour on one link ----------
-- Tries to send 7 questions on your newest proposal link.
-- Pass: result reads "N | Too many questions on this link. Try again in an hour",
-- and asked_before + N = 5.
begin;
create function pg_temp.try_questions(p_token text, p_tries integer) returns text
language plpgsql as $$
declare
  v_sent integer := 0;
begin
  for i in 1..p_tries loop
    begin
      perform public.ask_question(p_token, 'Limit Test', 'limit@example.com', 'Limit test ' || i);
      v_sent := v_sent + 1;
    exception when others then
      return v_sent || ' | ' || sqlerrm;
    end;
  end loop;
  return v_sent || ' | (no limit hit)';
end;
$$;
select set_config('test.token', (select token from public.proposal_versions order by sent_at desc limit 1), true);
select
  (select count(*) from public.proposal_questions q join public.proposal_versions v on v.id = q.version_id
    where v.token = current_setting('test.token') and q.asked_at > now() - interval '1 hour') as asked_before,
  pg_temp.try_questions(current_setting('test.token'), 7) as result;
rollback;

-- ---------- Part 2: at most 50 questions in total on one link ----------
-- Adds 50 old questions (more than an hour ago), then tries one more.
-- Pass: stopped_by says "This link has reached its question limit".
begin;
select set_config('test.token', (select token from public.proposal_versions order by sent_at desc limit 1), true);
insert into public.proposal_questions (owner_id, version_id, name, email, message, asked_at)
select v.owner_id, v.id, 'Limit Test', 'limit@example.com', 'Old test question', now() - interval '2 days'
  from public.proposal_versions v, generate_series(1, 50)
 where v.token = current_setting('test.token');
create function pg_temp.try_one(p_token text) returns text
language plpgsql as $$
begin
  perform public.ask_question(p_token, 'Limit Test', 'limit@example.com', 'One more');
  return '(no limit hit)';
exception when others then
  return sqlerrm;
end;
$$;
select pg_temp.try_one(current_setting('test.token')) as stopped_by;
rollback;
