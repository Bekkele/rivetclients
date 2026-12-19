-- Rivet Clients: closing an account
-- Run once in Supabase → SQL Editor (check the project says rivetclients).
--
-- How it works:
-- 1. The freelancer closes their account (close_my_account). They can't sign
--    in any more, and everything they own becomes read-only straight away.
-- 2. Client links keep showing the agreement for 30 days, with a note saying
--    when it was closed and when it will be deleted, so clients can save a copy.
-- 3. A daily job (delete_closed_accounts) then deletes everything the account
--    owned, including the "permanent" records, and finally the account itself.
--
-- Permanent records still can't be edited or deleted by anyone, with one
-- exception: deleting is allowed once the owner's 30 days are up. Only
-- close_my_account sets that date, and only for your own account.


-- ======================================================
-- The closures list
-- ======================================================
-- owner_id has no link to auth.users on purpose: this row stays after the
-- account is deleted, as a record (an id and dates, no personal details).
create table public.account_closures (
  owner_id      uuid primary key,
  closed_at     timestamptz not null default now(),
  delete_after  timestamptz not null,
  deleted_at    timestamptz
);

alter table public.account_closures enable row level security;

create policy "Freelancers see their own closure"
  on public.account_closures for select to authenticated
  using (owner_id = (select auth.uid()));

-- Nobody writes directly: only close_my_account and delete_closed_accounts
revoke all on public.account_closures from anon;
revoke insert, update, delete on public.account_closures from authenticated;


-- ======================================================
-- Two small checks used by the rules below
-- ======================================================
create function public.account_is_closed(p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.account_closures where owner_id = p_owner);
$$;

create function public.account_deletion_due(p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.account_closures
                  where owner_id = p_owner and delete_after <= now());
$$;

-- Signed-in freelancers need these: the rules below run as whoever makes the
-- change (for example, deleting a draft proposal). They only answer yes or no.
revoke all on function public.account_is_closed(uuid) from public, anon;
revoke all on function public.account_deletion_due(uuid) from public, anon;
grant execute on function public.account_is_closed(uuid) to authenticated;
grant execute on function public.account_deletion_due(uuid) to authenticated;


-- ======================================================
-- Rule: a closed account is read-only
-- ======================================================
-- Runs before every insert, edit or delete on the tables an account owns.
-- - Not closed: carry on as normal.
-- - Closed, and it's a delete whose 30 days are up: allowed (the clean-up).
-- - Closed, and someone opens a client link: the visit just isn't counted.
-- - Closed, anything else: refused.
create function public.refuse_if_account_closed() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_owner uuid := case when tg_op = 'DELETE' then old.owner_id else new.owner_id end;
begin
  if not public.account_is_closed(v_owner) then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' and public.account_deletion_due(v_owner) then
    return old;
  end if;
  if tg_table_name = 'proposal_opens' and tg_op = 'INSERT' then
    return null; -- skip quietly, so the client page still loads
  end if;
  raise exception 'This account has been closed, so its records can''t be changed';
end;
$$;

create trigger clients_closed_account          before insert or update or delete on public.clients              for each row execute function public.refuse_if_account_closed();
create trigger deals_closed_account            before insert or update or delete on public.deals                for each row execute function public.refuse_if_account_closed();
create trigger proposals_closed_account        before insert or update or delete on public.proposals            for each row execute function public.refuse_if_account_closed();
create trigger proposal_versions_closed_account before insert or update or delete on public.proposal_versions   for each row execute function public.refuse_if_account_closed();
create trigger proposal_opens_closed_account   before insert or update or delete on public.proposal_opens       for each row execute function public.refuse_if_account_closed();
create trigger proposal_acceptances_closed_account before insert or update or delete on public.proposal_acceptances for each row execute function public.refuse_if_account_closed();
create trigger proposal_questions_closed_account before insert or update or delete on public.proposal_questions for each row execute function public.refuse_if_account_closed();
create trigger scope_baselines_closed_account  before insert or update or delete on public.scope_baselines      for each row execute function public.refuse_if_account_closed();
create trigger revisions_closed_account        before insert or update or delete on public.revisions            for each row execute function public.refuse_if_account_closed();
create trigger change_requests_closed_account  before insert or update or delete on public.change_requests      for each row execute function public.refuse_if_account_closed();
create trigger signoffs_closed_account         before insert or update or delete on public.signoffs             for each row execute function public.refuse_if_account_closed();


-- ======================================================
-- The permanent-record locks get the one exception
-- ======================================================
-- Same rules as before, plus: a delete is allowed once the owner's 30 days are up.

create or replace function public.refuse_changes() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and public.account_deletion_due(old.owner_id) then
    return old;
  end if;
  raise exception 'Rows in % are permanent and can''t be edited or deleted', tg_table_name;
end;
$$;

create or replace function public.lock_sent_proposals() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and public.account_deletion_due(old.owner_id) then
    return old;
  end if;
  if old.status <> 'draft' then
    raise exception 'This proposal has been sent and can''t be edited or deleted. Use a change request instead.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create or replace function public.lock_answered_change_requests() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and public.account_deletion_due(old.owner_id) then
    return old;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Change requests are permanent and can''t be deleted';
  end if;
  if old.status <> 'pending' then
    raise exception 'This change request has been answered and can''t be edited';
  end if;
  return new;
end;
$$;

create or replace function public.lock_answered_signoffs() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and public.account_deletion_due(old.owner_id) then
    return old;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Sign-offs are permanent and can''t be deleted';
  end if;
  if old.status <> 'pending' then
    raise exception 'This sign-off has been answered and can''t be edited';
  end if;
  return new;
end;
$$;


-- ======================================================
-- close_my_account: what the app's "Close my account" button calls
-- ======================================================
-- Records the closure, blocks sign-in and ends every signed-in session.
-- Returns the date everything will be deleted.
create function public.close_my_account() returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_delete_after timestamptz := now() + interval '30 days';
begin
  if v_me is null then
    raise exception 'Sign in first';
  end if;
  if public.account_is_closed(v_me) then
    raise exception 'This account is already closed';
  end if;

  insert into public.account_closures (owner_id, delete_after) values (v_me, v_delete_after);

  -- Block sign-in, and sign out every device (the current page signs out itself)
  update auth.users set banned_until = now() + interval '100 years' where id = v_me;
  delete from auth.sessions where user_id = v_me;

  return v_delete_after;
end;
$$;

revoke all on function public.close_my_account() from public, anon;
grant execute on function public.close_my_account() to authenticated;


-- ======================================================
-- get_closure_by_token: lets a client page show the closed notice
-- ======================================================
-- Works with a proposal, change request or sign-off link. Returns nothing
-- if the account is open; otherwise when it closed and when it'll be deleted.
create function public.get_closure_by_token(p_token text)
returns table (closed_at timestamptz, delete_after timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_owner uuid;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return;
  end if;
  select owner_id into v_owner from public.proposal_versions where token = p_token;
  if v_owner is null then
    select owner_id into v_owner from public.change_requests where token = p_token;
  end if;
  if v_owner is null then
    select owner_id into v_owner from public.signoffs where token = p_token;
  end if;
  return query
    select c.closed_at, c.delete_after from public.account_closures c where c.owner_id = v_owner;
end;
$$;

revoke all on function public.get_closure_by_token(text) from public;
grant execute on function public.get_closure_by_token(text) to anon, authenticated;


-- ======================================================
-- delete_closed_accounts: the daily clean-up
-- ======================================================
-- Deletes everything owned by accounts whose 30 days are up, children
-- before parents, then the account itself. Only the scheduled job runs it.
create function public.delete_closed_accounts() returns integer
language plpgsql set search_path = '' as $$
declare
  v_owner uuid;
  v_count integer := 0;
begin
  for v_owner in
    select owner_id from public.account_closures
     where delete_after <= now() and deleted_at is null
  loop
    delete from public.proposal_opens       where owner_id = v_owner;
    delete from public.proposal_questions   where owner_id = v_owner;
    delete from public.scope_baselines      where owner_id = v_owner;
    delete from public.proposal_acceptances where owner_id = v_owner;
    delete from public.signoffs             where owner_id = v_owner;
    delete from public.change_requests      where owner_id = v_owner;
    delete from public.revisions            where owner_id = v_owner;
    delete from public.proposal_versions    where owner_id = v_owner;
    delete from public.proposals            where owner_id = v_owner;
    delete from public.deals                where owner_id = v_owner;
    delete from public.clients              where owner_id = v_owner;
    delete from auth.users                  where id = v_owner;

    update public.account_closures set deleted_at = now() where owner_id = v_owner;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.delete_closed_accounts() from public, anon, authenticated;


-- ======================================================
-- Run the clean-up every day at 03:15 (UTC)
-- ======================================================
-- pg_cron is Supabase's built-in scheduler (free plan included).
create extension if not exists pg_cron;

select cron.schedule('delete-closed-accounts', '15 3 * * *', 'select public.delete_closed_accounts()');
