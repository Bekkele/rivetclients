-- Rivet Clients: limit questions per client link
-- Run once in Supabase → SQL Editor (check the project says rivetclients).
--
-- Anyone with a proposal link can leave a question, and there was no limit,
-- so a forwarded or leaked link could be used to flood the database.
-- Now each link takes at most 5 questions an hour and 50 in total.
-- Same function name and inputs as before, so the client page and the
-- existing permissions don't change.

create or replace function public.ask_question(
  p_token    text,
  p_name     text,
  p_email    text,
  p_message  text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version public.proposal_versions;
  v_last_hour integer;
  v_total integer;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Proposal not found';
  end if;

  -- "for update" holds this link while we count, so two questions sent at
  -- the same moment can't both slip past the limit (it doesn't edit the row)
  select * into v_version from public.proposal_versions where token = p_token for update;
  if not found then
    raise exception 'Proposal not found';
  end if;

  select count(*) filter (where asked_at > now() - interval '1 hour'), count(*)
    into v_last_hour, v_total
    from public.proposal_questions
   where version_id = v_version.id;

  if v_total >= 50 then
    raise exception 'This link has reached its question limit';
  end if;
  if v_last_hour >= 5 then
    raise exception 'Too many questions on this link. Try again in an hour';
  end if;

  insert into public.proposal_questions (owner_id, version_id, name, email, message)
  values (v_version.owner_id, v_version.id, trim(p_name), trim(p_email), trim(p_message));
end;
$$;
