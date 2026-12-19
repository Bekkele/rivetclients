-- Rivet Clients: 3b. Change requests
-- Run once in Supabase → SQL Editor (check the project says rivetclients),
-- after 07_revisions.sql.
--
-- A change request belongs to a deal with a locked scope.
--   In scope:     recorded straight away, no extra cost, no client approval.
--   Out of scope: gets its own client link (a 64-character token). The client
--                 approves or declines by typing their name and email.
-- Approved requests add to the scope's total, end date and revision rounds.
-- Once answered, a change request can never be edited or deleted.

create table public.change_requests (
  id                     uuid primary key default gen_random_uuid(),
  owner_id               uuid not null references auth.users (id),
  deal_id                uuid not null,
  description            text not null check (length(trim(description)) between 1 and 2000),
  in_scope               boolean not null,
  extra_cost_cad         numeric(12, 2) not null default 0 check (extra_cost_cad between 0 and 1000000),
  extra_days             integer not null default 0 check (extra_days between 0 and 365),
  extra_revision_rounds  integer not null default 0 check (extra_revision_rounds between 0 and 20),
  status                 text not null check (status in ('recorded', 'pending', 'approved', 'declined')),
  token                  text unique check (token ~ '^[0-9a-f]{64}$'),
  decided_by_name        text check (decided_by_name is null or length(trim(decided_by_name)) between 1 and 200),
  decided_by_email       text check (decided_by_email is null or decided_by_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  decided_at             timestamptz,
  created_at             timestamptz not null default now(),
  foreign key (deal_id, owner_id) references public.deals (id, owner_id),
  -- In scope: recorded, nothing extra, no link. Out of scope: always has a link.
  check (
    (in_scope and status = 'recorded' and token is null
      and extra_cost_cad = 0 and extra_days = 0 and extra_revision_rounds = 0)
    or (not in_scope and status <> 'recorded' and token is not null)
  ),
  -- Answered requests always say who answered and when
  check (
    (status in ('approved', 'declined'))
      = (decided_at is not null and decided_by_name is not null and decided_by_email is not null)
  )
);

create index change_requests_deal_idx on public.change_requests (deal_id);

-- ---------- Row-level security ----------
-- Freelancers read their own. All writes go through the functions below.
alter table public.change_requests enable row level security;

create policy "Freelancers see their own change requests"
  on public.change_requests for select to authenticated
  using (owner_id = (select auth.uid()));

revoke all on public.change_requests from anon;
revoke insert, update, delete on public.change_requests from authenticated;

-- ---------- Lock: answered requests are permanent ----------
create function public.lock_answered_change_requests() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Change requests are permanent and can''t be deleted';
  end if;
  if old.status <> 'pending' then
    raise exception 'This change request has been answered and can''t be edited';
  end if;
  return new;
end;
$$;

create trigger change_requests_lock
  before update or delete on public.change_requests
  for each row execute function public.lock_answered_change_requests();

-- ======================================================
-- create_change_request: the freelancer adds one to an accepted deal
-- ======================================================
create function public.create_change_request(
  p_deal_id                uuid,
  p_description            text,
  p_in_scope               boolean,
  p_extra_cost_cad         numeric,
  p_extra_days             integer,
  p_extra_revision_rounds  integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  -- Only on your own deal, and only once it has a locked scope
  if not exists (
    select 1 from public.scope_baselines b
    where b.deal_id = p_deal_id and b.owner_id = auth.uid()
  ) then
    raise exception 'Change requests can only be added to your own accepted deals';
  end if;

  if p_in_scope then
    insert into public.change_requests (owner_id, deal_id, description, in_scope, status)
    values (auth.uid(), p_deal_id, trim(p_description), true, 'recorded')
    returning id into v_id;
  else
    insert into public.change_requests
      (owner_id, deal_id, description, in_scope, extra_cost_cad, extra_days,
       extra_revision_rounds, status, token)
    values
      (auth.uid(), p_deal_id, trim(p_description), false, coalesce(p_extra_cost_cad, 0),
       coalesce(p_extra_days, 0), coalesce(p_extra_revision_rounds, 0), 'pending',
       encode(extensions.gen_random_bytes(32), 'hex'))
    returning id into v_id;
  end if;

  return v_id;
end;
$$;

revoke all on function public.create_change_request(uuid, text, boolean, numeric, integer, integer) from public;
grant execute on function public.create_change_request(uuid, text, boolean, numeric, integer, integer) to authenticated;

-- ======================================================
-- get_change_request_by_token: what the client's link shows
-- ======================================================
create function public.get_change_request_by_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cr       public.change_requests;
  v_version  public.proposal_versions;
  v_total    numeric;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return null;
  end if;

  select * into v_cr from public.change_requests where token = p_token;
  if not found then
    return null;
  end if;

  select v.* into v_version
  from public.scope_baselines b
  join public.proposal_versions v on v.id = b.version_id
  where b.deal_id = v_cr.deal_id;

  -- Project total now: the accepted scope plus other approved changes
  select v_version.total_cad + coalesce(sum(extra_cost_cad), 0) into v_total
  from public.change_requests
  where deal_id = v_cr.deal_id and status = 'approved' and id <> v_cr.id;

  return jsonb_build_object(
    'deal_title',             v_version.content ->> 'deal_title',
    'client_name',            v_version.content ->> 'client_name',
    'from_email',             v_version.content ->> 'from_email',
    'description',            v_cr.description,
    'extra_cost_cad',         v_cr.extra_cost_cad,
    'extra_days',             v_cr.extra_days,
    'extra_revision_rounds',  v_cr.extra_revision_rounds,
    'current_total_cad',      v_total,
    'status',                 v_cr.status,
    'decided_by_name',        v_cr.decided_by_name,
    'decided_at',             v_cr.decided_at,
    'created_at',             v_cr.created_at
  );
end;
$$;

revoke all on function public.get_change_request_by_token(text) from public;
grant execute on function public.get_change_request_by_token(text) to anon, authenticated;

-- ======================================================
-- decide_change_request: the client approves or declines
-- ======================================================
create function public.decide_change_request(
  p_token     text,
  p_decision  text,   -- 'approved' or 'declined'
  p_name      text,
  p_email     text
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cr  public.change_requests;
  v_at  timestamptz;
begin
  if p_decision not in ('approved', 'declined') then
    raise exception 'Choose approve or decline';
  end if;
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Change request not found';
  end if;

  -- "for update" makes a second answer wait, then see the first one
  select * into v_cr from public.change_requests where token = p_token for update;
  if not found then
    raise exception 'Change request not found';
  end if;
  if v_cr.status <> 'pending' then
    raise exception 'This change request has already been answered';
  end if;

  -- The table's checks refuse a blank name or a badly formed email
  update public.change_requests
  set status = p_decision,
      decided_by_name = trim(p_name),
      decided_by_email = trim(p_email),
      decided_at = now()
  where id = v_cr.id
  returning decided_at into v_at;

  return v_at;
end;
$$;

revoke all on function public.decide_change_request(text, text, text, text) from public;
grant execute on function public.decide_change_request(text, text, text, text) to anon, authenticated;
