-- Rivet Clients: mark a client's question as handled
-- Run once in Supabase → SQL Editor (check the project says rivetclients).
--
-- Adds a "handled" date to questions. The app still can't edit questions
-- directly: the only change allowed is setting this date, through the
-- function below, on your own questions. The client's name, email and
-- message can't be changed, and nothing can be deleted.

alter table public.proposal_questions
  add column handled_at timestamptz;

-- Sets handled_at to now on one of your own questions.
-- Fails if it isn't yours, doesn't exist, or was already marked.
create function public.mark_question_handled(p_question_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_handled_at timestamptz;
begin
  update public.proposal_questions
     set handled_at = now()
   where id = p_question_id
     and owner_id = (select auth.uid())
     and handled_at is null
  returning handled_at into v_handled_at;

  if v_handled_at is null then
    raise exception 'Question not found, or already marked as handled';
  end if;
  return v_handled_at;
end;
$$;

-- Only signed-in freelancers can call it (clients and visitors can't)
revoke all on function public.mark_question_handled(uuid) from public, anon;
grant execute on function public.mark_question_handled(uuid) to authenticated;
