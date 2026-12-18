-- Rivet Clients: 2a. Proposal builder
-- Run once in Supabase → SQL Editor, after 02_follow_ups.sql.
--
-- One proposal per deal. The lists (deliverables, milestones, exclusions)
-- are stored as JSON arrays inside the proposal row, so the whole proposal
-- can later be frozen as one version when it's sent (step 2b).

-- Lets proposals check that their deal has the same owner
alter table public.deals add constraint deals_id_owner_unique unique (id, owner_id);

create table public.proposals (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  deal_id          uuid not null unique,   -- one proposal per deal
  status           text not null default 'draft' check (status in ('draft', 'sent')),
  intro            text,
  -- [{ "id": "...", "name": "Home page", "description": "...", "price": 1200 }]
  deliverables     jsonb not null default '[]' check (jsonb_typeof(deliverables) = 'array'),
  revision_rounds  integer not null default 2 check (revision_rounds between 0 and 20),
  -- [{ "id": "...", "name": "Design approved", "date": "2027-01-15" }]
  milestones       jsonb not null default '[]' check (jsonb_typeof(milestones) = 'array'),
  payment_terms    text,
  -- [{ "id": "...", "text": "Copywriting" }]
  exclusions       jsonb not null default '[]' check (jsonb_typeof(exclusions) = 'array'),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- A proposal can only belong to one of your own deals.
  -- "restrict" means a deal with a proposal can't be deleted.
  foreign key (deal_id, owner_id) references public.deals (id, owner_id) on delete restrict
);

create index proposals_owner_idx on public.proposals (owner_id);

create trigger proposals_set_updated_at
  before update on public.proposals
  for each row execute function public.set_updated_at();

-- ---------- Row-level security ----------
alter table public.proposals enable row level security;

-- See your own proposals, drafts or sent
create policy "Freelancers see their own proposals"
  on public.proposals for select to authenticated
  using (owner_id = (select auth.uid()));

-- New proposals always start as drafts
create policy "Freelancers create draft proposals"
  on public.proposals for insert to authenticated
  with check (owner_id = (select auth.uid()) and status = 'draft');

-- Only drafts can be edited, and the app can't mark one as sent.
-- (Sending happens in step 2b through a Postgres function.)
create policy "Freelancers edit their own drafts"
  on public.proposals for update to authenticated
  using      (owner_id = (select auth.uid()) and status = 'draft')
  with check (owner_id = (select auth.uid()) and status = 'draft');

-- Only drafts can be deleted
create policy "Freelancers delete their own drafts"
  on public.proposals for delete to authenticated
  using (owner_id = (select auth.uid()) and status = 'draft');

-- Visitors who aren't signed in get no access at all
revoke all on public.proposals from anon;
