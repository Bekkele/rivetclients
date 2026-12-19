-- Rivet Clients: 3a. Revision tracker
-- Run once in Supabase → SQL Editor (check the project says rivetclients),
-- after 06_scope_baseline.sql.
--
-- Each row is one revision round the freelancer logged on a deal.
-- Rounds used = number of rows. Rounds included = the accepted scope's revision_rounds.

create table public.revisions (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id),
  deal_id     uuid not null,
  done_on     date not null default current_date,
  note        text check (note is null or length(note) <= 500),
  created_at  timestamptz not null default now(),
  -- The deal must belong to the same freelancer
  foreign key (deal_id, owner_id) references public.deals (id, owner_id)
);

create index revisions_deal_idx on public.revisions (deal_id);

alter table public.revisions enable row level security;

create policy "Freelancers see their own revisions"
  on public.revisions for select to authenticated
  using (owner_id = (select auth.uid()));

-- Only on deals with a locked scope baseline
create policy "Freelancers log revisions on their accepted deals"
  on public.revisions for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.scope_baselines b where b.deal_id = revisions.deal_id)
  );

-- No update or delete policy: a logged round stays logged.
revoke all on public.revisions from anon;
revoke update, delete on public.revisions from authenticated;
