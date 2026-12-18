-- Rivet Clients: 2c. Client review and acceptance
-- Run once in Supabase → SQL Editor, after 04_send_and_share.sql.
--
-- The client ticks every item, types their name and email, and accepts.
-- The acceptance records who, when, which version and which items.
-- Recorded acceptances can never be edited or deleted, by anyone.

-- ---------- Acceptances ----------
create table public.proposal_acceptances (
  id                 uuid primary key default gen_random_uuid(),
  owner_id           uuid not null references auth.users (id),
  -- One acceptance per sent version
  version_id         uuid not null unique references public.proposal_versions (id),
  accepted_by_name   text not null check (length(trim(accepted_by_name)) between 1 and 200),
  accepted_by_email  text not null check (accepted_by_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  -- The ids of every item the client ticked
  accepted_items     jsonb not null check (jsonb_typeof(accepted_items) = 'array'),
  accepted_at        timestamptz not null default now()
);

create index proposal_acceptances_owner_idx on public.proposal_acceptances (owner_id);

-- ---------- Questions ----------
create table public.proposal_questions (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users (id),
  version_id  uuid not null references public.proposal_versions (id),
  name        text not null check (length(trim(name)) between 1 and 200),
  email       text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  message     text not null check (length(trim(message)) between 1 and 2000),
  asked_at    timestamptz not null default now()
);

create index proposal_questions_version_idx on public.proposal_questions (version_id);

-- ---------- Recorded approvals can never change ----------
-- This trigger refuses any edit or delete, even from the database owner.
create function public.refuse_changes() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Rows in % are permanent and can''t be edited or deleted', tg_table_name;
end;
$$;

create trigger proposal_acceptances_are_permanent
  before update or delete on public.proposal_acceptances
  for each row execute function public.refuse_changes();

-- ---------- Row-level security ----------
-- Freelancers read their own. Nobody writes directly: only the functions below.
alter table public.proposal_acceptances enable row level security;
alter table public.proposal_questions   enable row level security;

create policy "Freelancers see acceptances of their own proposals"
  on public.proposal_acceptances for select to authenticated
  using (owner_id = (select auth.uid()));

create policy "Freelancers see questions on their own proposals"
  on public.proposal_questions for select to authenticated
  using (owner_id = (select auth.uid()));

revoke all on public.proposal_acceptances from anon;
revoke all on public.proposal_questions   from anon;
revoke insert, update, delete on public.proposal_acceptances from authenticated;
revoke insert, update, delete on public.proposal_questions   from authenticated;

-- ======================================================
-- get_proposal_by_token: now also says whether it's been accepted
-- ======================================================
create or replace function public.get_proposal_by_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version    public.proposal_versions;
  v_acceptance public.proposal_acceptances;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return null;
  end if;

  select * into v_version from public.proposal_versions where token = p_token;
  if not found then
    return null;
  end if;

  if auth.uid() is distinct from v_version.owner_id then
    insert into public.proposal_opens (owner_id, version_id)
    values (v_version.owner_id, v_version.id);
  end if;

  select * into v_acceptance from public.proposal_acceptances where version_id = v_version.id;

  return v_version.content || jsonb_build_object(
    'version',   v_version.version,
    'total_cad', v_version.total_cad,
    'sent_at',   v_version.sent_at,
    'accepted',  case when v_acceptance.id is null then null else jsonb_build_object(
                   'name', v_acceptance.accepted_by_name,
                   'at',   v_acceptance.accepted_at
                 ) end
  );
end;
$$;

-- ======================================================
-- accept_proposal: the client accepts every item
-- ======================================================
create function public.accept_proposal(
  p_token     text,
  p_name      text,
  p_email     text,
  p_item_ids  jsonb      -- ids of the items the client ticked
)
returns timestamptz      -- when it was accepted
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version   public.proposal_versions;
  v_expected  text[];
  v_given     text[];
  v_at        timestamptz;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Proposal not found';
  end if;

  -- "for update" makes a second Accept wait, then see the first one
  select * into v_version from public.proposal_versions where token = p_token for update;
  if not found then
    raise exception 'Proposal not found';
  end if;

  if exists (select 1 from public.proposal_acceptances where version_id = v_version.id) then
    raise exception 'This proposal has already been accepted';
  end if;

  -- Every deliverable, milestone and exclusion, plus the revision rounds
  select array_agg(id order by id) into v_expected from (
    select item ->> 'id' as id from jsonb_array_elements(v_version.content -> 'deliverables') item
    union
    select item ->> 'id' from jsonb_array_elements(v_version.content -> 'milestones') item
    union
    select item ->> 'id' from jsonb_array_elements(v_version.content -> 'exclusions') item
    union
    select 'revisions'
  ) all_items;

  if jsonb_typeof(p_item_ids) is distinct from 'array' then
    raise exception 'Tick every item to accept';
  end if;
  select array_agg(distinct id order by id) into v_given
  from jsonb_array_elements_text(p_item_ids) as id;

  if v_given is distinct from v_expected then
    raise exception 'Tick every item to accept';
  end if;

  -- The table's checks refuse a blank name or a badly formed email
  insert into public.proposal_acceptances
    (owner_id, version_id, accepted_by_name, accepted_by_email, accepted_items)
  values
    (v_version.owner_id, v_version.id, trim(p_name), trim(p_email), to_jsonb(v_given))
  returning accepted_at into v_at;

  update public.deals set stage = 'accepted'
  where id = v_version.deal_id and stage in ('lead', 'proposal_sent');

  return v_at;
end;
$$;

revoke all on function public.accept_proposal(text, text, text, jsonb) from public;
grant execute on function public.accept_proposal(text, text, text, jsonb) to anon, authenticated;

-- ======================================================
-- ask_question: the client leaves a note instead
-- ======================================================
create function public.ask_question(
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
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Proposal not found';
  end if;

  select * into v_version from public.proposal_versions where token = p_token;
  if not found then
    raise exception 'Proposal not found';
  end if;

  insert into public.proposal_questions (owner_id, version_id, name, email, message)
  values (v_version.owner_id, v_version.id, trim(p_name), trim(p_email), trim(p_message));
end;
$$;

revoke all on function public.ask_question(text, text, text, text) from public;
grant execute on function public.ask_question(text, text, text, text) to anon, authenticated;
