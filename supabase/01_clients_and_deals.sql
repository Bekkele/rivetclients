-- Rivet Clients: 1b. Clients and deals
-- Run once in Supabase → SQL Editor.

-- ---------- Clients ----------
create table public.clients (
  id          uuid primary key default gen_random_uuid(),
  -- Who owns this row. Filled in automatically with the signed-in user.
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (length(trim(name)) > 0),
  company     text,
  email       text,
  notes       text,
  created_at  timestamptz not null default now(),
  -- Lets deals check that their client has the same owner (see below)
  unique (id, owner_id)
);

-- ---------- Deals ----------
create table public.deals (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  client_id   uuid not null,
  title       text not null check (length(trim(title)) > 0),
  value_cad   numeric(12, 2) not null default 0 check (value_cad >= 0),
  stage       text not null default 'lead' check (stage in (
                'lead', 'proposal_sent', 'accepted', 'in_progress',
                'delivered', 'closed_won', 'closed_lost'
              )),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- A deal can only point at a client with the same owner.
  -- "restrict" means a client with deals can't be deleted.
  foreign key (client_id, owner_id) references public.clients (id, owner_id) on delete restrict
);

create index deals_owner_idx  on public.deals (owner_id);
create index deals_client_idx on public.deals (client_id);

-- Keep updated_at current whenever a deal changes
create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger deals_set_updated_at
  before update on public.deals
  for each row execute function public.set_updated_at();

-- ---------- Row-level security ----------
-- Each freelancer can only see and change their own rows.
alter table public.clients enable row level security;
alter table public.deals   enable row level security;

create policy "Freelancers manage their own clients"
  on public.clients for all to authenticated
  using      (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "Freelancers manage their own deals"
  on public.deals for all to authenticated
  using      (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- Visitors who aren't signed in get no access at all.
-- (Clients reach their deal later through Postgres functions, never these tables.)
revoke all on public.clients from anon;
revoke all on public.deals   from anon;
