-- Rivet Clients: 3c. Milestone and final sign-off
-- Run once in Supabase → SQL Editor (check the project says rivetclients),
-- after 08_change_requests.sql.
--
-- The freelancer asks the client to sign off a milestone or the final delivery,
-- with a link to the work and a short note. The client approves or asks for
-- changes from their own link (signoff.html#TOKEN). Approving the final
-- delivery moves the deal to Delivered. Answers are permanent.

create table public.signoffs (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null references auth.users (id),
  deal_id           uuid not null,
  kind              text not null check (kind in ('milestone', 'final')),
  -- For milestones: which one, copied from the locked scope
  milestone_id      text,
  milestone_name    text,
  milestone_date    text,
  -- Only web links, so a link can never run code in the browser
  work_url          text not null check (work_url ~* '^https?://[^\s]+$' and length(work_url) <= 2000),
  note              text check (note is null or length(note) <= 1000),
  token             text not null unique check (token ~ '^[0-9a-f]{64}$'),
  status            text not null default 'pending'
                    check (status in ('pending', 'approved', 'changes_requested')),
  -- What the client wants changed (required when they ask for changes)
  response_note     text check (response_note is null or length(trim(response_note)) between 1 and 2000),
  decided_by_name   text check (decided_by_name is null or length(trim(decided_by_name)) between 1 and 200),
  decided_by_email  text check (decided_by_email is null or decided_by_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  decided_at        timestamptz,
  created_at        timestamptz not null default now(),
  foreign key (deal_id, owner_id) references public.deals (id, owner_id),
  check ((kind = 'milestone') = (milestone_id is not null and milestone_name is not null)),
  check (
    (status <> 'pending')
      = (decided_at is not null and decided_by_name is not null and decided_by_email is not null)
  ),
  check (status <> 'changes_requested' or response_note is not null)
);

create index signoffs_deal_idx on public.signoffs (deal_id);

-- ---------- Row-level security ----------
alter table public.signoffs enable row level security;

create policy "Freelancers see their own sign-offs"
  on public.signoffs for select to authenticated
  using (owner_id = (select auth.uid()));

revoke all on public.signoffs from anon;
revoke insert, update, delete on public.signoffs from authenticated;

-- ---------- Lock: answered sign-offs are permanent ----------
create function public.lock_answered_signoffs() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Sign-offs are permanent and can''t be deleted';
  end if;
  if old.status <> 'pending' then
    raise exception 'This sign-off has been answered and can''t be edited';
  end if;
  return new;
end;
$$;

create trigger signoffs_lock
  before update or delete on public.signoffs
  for each row execute function public.lock_answered_signoffs();

-- ======================================================
-- create_signoff: the freelancer asks for sign-off
-- ======================================================
create function public.create_signoff(
  p_deal_id       uuid,
  p_kind          text,   -- 'milestone' or 'final'
  p_milestone_id  text,   -- for milestones: the milestone's id in the scope
  p_work_url      text,
  p_note          text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_content    jsonb;
  v_milestone  jsonb;
  v_id         uuid;
begin
  -- Only on your own deal, and only once it has a locked scope
  select v.content into v_content
  from public.scope_baselines b
  join public.proposal_versions v on v.id = b.version_id
  where b.deal_id = p_deal_id and b.owner_id = auth.uid();
  if not found then
    raise exception 'Sign-offs can only be requested on your own accepted deals';
  end if;

  if p_kind = 'milestone' then
    select m into v_milestone
    from jsonb_array_elements(v_content -> 'milestones') m
    where m ->> 'id' = p_milestone_id;
    if v_milestone is null then
      raise exception 'That milestone isn''t in the agreed scope';
    end if;
  elsif p_kind <> 'final' or p_kind is null then
    raise exception 'Choose a milestone or the final delivery';
  end if;

  insert into public.signoffs
    (owner_id, deal_id, kind, milestone_id, milestone_name, milestone_date, work_url, note, token)
  values
    (auth.uid(), p_deal_id, p_kind, v_milestone ->> 'id', v_milestone ->> 'name',
     v_milestone ->> 'date', trim(p_work_url), nullif(trim(p_note), ''),
     encode(extensions.gen_random_bytes(32), 'hex'))
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.create_signoff(uuid, text, text, text, text) from public;
grant execute on function public.create_signoff(uuid, text, text, text, text) to authenticated;

-- ======================================================
-- get_signoff_by_token: what the client's link shows
-- ======================================================
create function public.get_signoff_by_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s        public.signoffs;
  v_content  jsonb;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return null;
  end if;

  select * into v_s from public.signoffs where token = p_token;
  if not found then
    return null;
  end if;

  select v.content into v_content
  from public.scope_baselines b
  join public.proposal_versions v on v.id = b.version_id
  where b.deal_id = v_s.deal_id;

  return jsonb_build_object(
    'deal_title',       v_content ->> 'deal_title',
    'client_name',      v_content ->> 'client_name',
    'from_email',       v_content ->> 'from_email',
    'kind',             v_s.kind,
    'milestone_name',   v_s.milestone_name,
    'milestone_date',   v_s.milestone_date,
    'work_url',         v_s.work_url,
    'note',             v_s.note,
    'status',           v_s.status,
    'response_note',    v_s.response_note,
    'decided_by_name',  v_s.decided_by_name,
    'decided_at',       v_s.decided_at,
    'created_at',       v_s.created_at
  );
end;
$$;

revoke all on function public.get_signoff_by_token(text) from public;
grant execute on function public.get_signoff_by_token(text) to anon, authenticated;

-- ======================================================
-- decide_signoff: the client approves or asks for changes
-- ======================================================
create function public.decide_signoff(
  p_token     text,
  p_decision  text,   -- 'approved' or 'changes_requested'
  p_name      text,
  p_email     text,
  p_message   text    -- required when asking for changes
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s   public.signoffs;
  v_at  timestamptz;
begin
  if p_decision not in ('approved', 'changes_requested') then
    raise exception 'Choose approve or ask for changes';
  end if;
  if p_decision = 'changes_requested' and coalesce(trim(p_message), '') = '' then
    raise exception 'Say what you''d like changed';
  end if;
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Sign-off not found';
  end if;

  select * into v_s from public.signoffs where token = p_token for update;
  if not found then
    raise exception 'Sign-off not found';
  end if;
  if v_s.status <> 'pending' then
    raise exception 'This sign-off has already been answered';
  end if;

  update public.signoffs
  set status = p_decision,
      response_note = nullif(trim(p_message), ''),
      decided_by_name = trim(p_name),
      decided_by_email = trim(p_email),
      decided_at = now()
  where id = v_s.id
  returning decided_at into v_at;

  -- Final delivery approved: the deal is delivered
  if p_decision = 'approved' and v_s.kind = 'final' then
    update public.deals set stage = 'delivered'
    where id = v_s.deal_id and stage not in ('closed_won', 'closed_lost');
  end if;

  return v_at;
end;
$$;

revoke all on function public.decide_signoff(text, text, text, text, text) from public;
grant execute on function public.decide_signoff(text, text, text, text, text) to anon, authenticated;
