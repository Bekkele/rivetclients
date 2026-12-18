-- Rivet Clients: 2b. Share link and open tracking
-- Run once in Supabase → SQL Editor, after 03_proposals.sql.
--
-- When you send a proposal, a frozen copy is saved as a "version" with a long
-- random token. The client's link (client.html#TOKEN) can only reach that one
-- version, and only through get_proposal_by_token(), never the tables directly.

-- gen_random_bytes() for tokens (usually already on in Supabase)
create extension if not exists pgcrypto with schema extensions;

-- ---------- Sent versions (frozen copies) ----------
create table public.proposal_versions (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users (id) on delete cascade,
  proposal_id  uuid not null references public.proposals (id) on delete restrict,
  deal_id      uuid not null references public.deals (id) on delete restrict,
  version      integer not null check (version >= 1),
  -- Everything the client sees, exactly as it was when sent
  content      jsonb not null,
  total_cad    numeric(12, 2) not null check (total_cad >= 0),
  -- 64 random hex characters (256 bits): impossible to guess
  token        text not null unique check (token ~ '^[0-9a-f]{64}$'),
  sent_at      timestamptz not null default now(),
  unique (proposal_id, version)
);

create index proposal_versions_owner_idx on public.proposal_versions (owner_id);
create index proposal_versions_deal_idx  on public.proposal_versions (deal_id);

-- ---------- Opens (one row each time the client opens the link) ----------
create table public.proposal_opens (
  id          bigint generated always as identity primary key,
  owner_id    uuid not null references auth.users (id) on delete cascade,
  version_id  uuid not null references public.proposal_versions (id) on delete restrict,
  opened_at   timestamptz not null default now()
);

create index proposal_opens_version_idx on public.proposal_opens (version_id);

-- ---------- Row-level security ----------
-- Freelancers can read their own versions and opens. Nobody can write to
-- these tables directly: only the two functions below add rows.
alter table public.proposal_versions enable row level security;
alter table public.proposal_opens    enable row level security;

create policy "Freelancers see their own sent versions"
  on public.proposal_versions for select to authenticated
  using (owner_id = (select auth.uid()));

create policy "Freelancers see opens of their own proposals"
  on public.proposal_opens for select to authenticated
  using (owner_id = (select auth.uid()));

revoke all on public.proposal_versions from anon;
revoke all on public.proposal_opens    from anon;
revoke insert, update, delete on public.proposal_versions from authenticated;
revoke insert, update, delete on public.proposal_opens    from authenticated;

-- ======================================================
-- send_proposal: freeze a draft, create its link, mark the deal as sent
-- ======================================================
-- "security definer" means it runs with the database owner's rights, so it can
-- write to the locked tables above. It checks ownership itself first.
create function public.send_proposal(p_proposal_id uuid)
returns text            -- the new token
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_proposal  public.proposals;
  v_deal      public.deals;
  v_client    public.clients;
  v_email     text;
  v_total     numeric(12, 2);
  v_version   integer;
  v_token     text;
begin
  -- Must be signed in and own the proposal, and it must still be a draft.
  -- "for update" stops two Send clicks racing each other.
  select * into v_proposal
  from public.proposals
  where id = p_proposal_id and owner_id = auth.uid()
  for update;

  if not found then
    raise exception 'Proposal not found';
  end if;
  if v_proposal.status <> 'draft' then
    raise exception 'This proposal has already been sent';
  end if;
  if jsonb_array_length(v_proposal.deliverables) = 0 then
    raise exception 'Add at least one deliverable before sending';
  end if;

  select * into v_deal   from public.deals   where id = v_proposal.deal_id;
  select * into v_client from public.clients where id = v_deal.client_id;
  select email into v_email from auth.users where id = auth.uid();

  select coalesce(sum((item ->> 'price')::numeric), 0) into v_total
  from jsonb_array_elements(v_proposal.deliverables) as item;

  select coalesce(max(version), 0) + 1 into v_version
  from public.proposal_versions where proposal_id = v_proposal.id;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');

  insert into public.proposal_versions
    (owner_id, proposal_id, deal_id, version, content, total_cad, token)
  values (
    v_proposal.owner_id, v_proposal.id, v_deal.id, v_version,
    jsonb_build_object(
      'deal_title',      v_deal.title,
      'client_name',     v_client.name,
      'from_email',      v_email,
      'intro',           v_proposal.intro,
      'deliverables',    v_proposal.deliverables,
      'revision_rounds', v_proposal.revision_rounds,
      'milestones',      v_proposal.milestones,
      'payment_terms',   v_proposal.payment_terms,
      'exclusions',      v_proposal.exclusions
    ),
    v_total, v_token
  );

  update public.proposals set status = 'sent' where id = v_proposal.id;

  -- Move a new lead along to "Proposal sent"
  update public.deals set stage = 'proposal_sent'
  where id = v_deal.id and stage = 'lead';

  return v_token;
end;
$$;

revoke all on function public.send_proposal(uuid) from public, anon;
grant execute on function public.send_proposal(uuid) to authenticated;

-- ======================================================
-- get_proposal_by_token: what the client's link calls
-- ======================================================
-- Returns only the one version matching the token (or null), and records the
-- open. Opens by the freelancer themselves (previewing while signed in) aren't counted.
create function public.get_proposal_by_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version public.proposal_versions;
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

  return v_version.content || jsonb_build_object(
    'version',   v_version.version,
    'total_cad', v_version.total_cad,
    'sent_at',   v_version.sent_at
  );
end;
$$;

revoke all on function public.get_proposal_by_token(text) from public;
grant execute on function public.get_proposal_by_token(text) to anon, authenticated;
