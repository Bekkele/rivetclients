-- Rivet Clients: 2d. Locked scope baseline
-- Run once in Supabase → SQL Editor, after 05_acceptance.sql.
--
-- When a client accepts a proposal, that exact version becomes the deal's
-- scope baseline. Database triggers stop anyone (you included, even in the
-- SQL Editor) from editing or deleting it. Changes come later, as change requests.

-- ---------- Baselines: one per deal ----------
create table public.scope_baselines (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references auth.users (id),
  deal_id        uuid not null unique references public.deals (id),
  version_id     uuid not null unique references public.proposal_versions (id),
  acceptance_id  uuid not null unique references public.proposal_acceptances (id),
  created_at     timestamptz not null default now()
);

alter table public.scope_baselines enable row level security;

create policy "Freelancers see their own scope baselines"
  on public.scope_baselines for select to authenticated
  using (owner_id = (select auth.uid()));

revoke all on public.scope_baselines from anon;
revoke insert, update, delete on public.scope_baselines from authenticated;

-- ---------- Locks ----------
-- refuse_changes() (from step 2c) raises an error for any edit or delete.

-- Baselines are permanent
create trigger scope_baselines_are_permanent
  before update or delete on public.scope_baselines
  for each row execute function public.refuse_changes();

-- Sent versions (what the client saw and accepted) are permanent
create trigger proposal_versions_are_permanent
  before update or delete on public.proposal_versions
  for each row execute function public.refuse_changes();

-- A proposal can be edited while it's a draft. Once sent, it's locked.
-- (The one allowed change is the moment of sending: draft → sent.)
create function public.lock_sent_proposals() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status <> 'draft' then
    raise exception 'This proposal has been sent and can''t be edited or deleted. Use a change request instead.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger proposals_lock_when_sent
  before update or delete on public.proposals
  for each row execute function public.lock_sent_proposals();

-- ---------- Acceptance now creates the baseline ----------
create or replace function public.accept_proposal(
  p_token     text,
  p_name      text,
  p_email     text,
  p_item_ids  jsonb
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version    public.proposal_versions;
  v_expected   text[];
  v_given      text[];
  v_acceptance public.proposal_acceptances;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Proposal not found';
  end if;

  select * into v_version from public.proposal_versions where token = p_token for update;
  if not found then
    raise exception 'Proposal not found';
  end if;

  if exists (select 1 from public.proposal_acceptances where version_id = v_version.id) then
    raise exception 'This proposal has already been accepted';
  end if;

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

  insert into public.proposal_acceptances
    (owner_id, version_id, accepted_by_name, accepted_by_email, accepted_items)
  values
    (v_version.owner_id, v_version.id, trim(p_name), trim(p_email), to_jsonb(v_given))
  returning * into v_acceptance;

  -- The accepted version becomes the deal's locked scope baseline
  insert into public.scope_baselines (owner_id, deal_id, version_id, acceptance_id)
  values (v_version.owner_id, v_version.deal_id, v_version.id, v_acceptance.id);

  update public.deals set stage = 'accepted'
  where id = v_version.deal_id and stage in ('lead', 'proposal_sent');

  return v_acceptance.accepted_at;
end;
$$;

-- ---------- Proposals accepted before this step get their baseline too ----------
insert into public.scope_baselines (owner_id, deal_id, version_id, acceptance_id)
select a.owner_id, v.deal_id, v.id, a.id
from public.proposal_acceptances a
join public.proposal_versions v on v.id = a.version_id
on conflict do nothing;
