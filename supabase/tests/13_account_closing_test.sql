-- Tests for closing an account. Run AFTER 13_account_closing.sql.
-- Run each part on its own in Supabase → SQL Editor (select the lines, then Run).
-- Both parts end in rollback: your account is closed (and in Part 2 deleted)
-- only inside the test, then everything is put back as it was.
-- Each part shows one "results" box; every line says what a pass looks like.

-- ---------- Part 1: closing (inside the 30 days) ----------
begin;
create function pg_temp.try(p_label text, p_sql text) returns void
language plpgsql as $$
declare
  v_result text;
begin
  begin
    execute p_sql into v_result;
    v_result := coalesce(v_result, '(nothing)');
  exception when others then
    v_result := 'ERROR: ' || sqlerrm;
  end;
  perform set_config('test.out', coalesce(current_setting('test.out', true), '') || p_label || ' → ' || v_result || E'\n', true);
end;
$$;
-- Uses the account and link behind your newest sent proposal
select set_config('test.owner', (select owner_id::text from public.proposal_versions order by sent_at desc limit 1), true);
select set_config('test.token', (select token from public.proposal_versions order by sent_at desc limit 1), true);
select set_config('test.deal', (select deal_id::text from public.proposal_versions order by sent_at desc limit 1), true);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select pg_temp.try('1. Stranger adds a closure directly (want: permission denied)',
  'insert into public.account_closures (owner_id, delete_after) values (auth.uid(), now()) returning ''added''');

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.owner'), 'role', 'authenticated')::text, true);
select pg_temp.try('2. You close your account (want: a date 30 days away)', 'select public.close_my_account()::date::text');
select pg_temp.try('3. You close it again (want: already closed)', 'select public.close_my_account()::date::text');
select pg_temp.try('4. You edit a deal (want: account has been closed)',
  format('update public.deals set title = title where id = %L returning ''edited''', current_setting('test.deal')));
select pg_temp.try('5. You see your closure (want: 1)', 'select count(*)::text from public.account_closures');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select pg_temp.try('6. Stranger sees your closure (want: 0)', 'select count(*)::text from public.account_closures');

reset role;
set local role anon;
select pg_temp.try('7. Client opens the link (want: loaded)',
  format('select ''loaded'' from (select public.get_proposal_by_token(%L)) s', current_setting('test.token')));
select pg_temp.try('8. Client page asks for the notice (want: the same date as 2)',
  format('select delete_after::date::text from public.get_closure_by_token(%L)', current_setting('test.token')));
select pg_temp.try('9. Client asks a question (want: account has been closed)',
  format('select public.ask_question(%L, ''Test'', ''test@example.com'', ''Closed test'')::text', current_setting('test.token')));
select pg_temp.try('10. Visitor calls close_my_account (want: permission denied)', 'select public.close_my_account()::text');
select pg_temp.try('11. Visitor runs the clean-up (want: permission denied)', 'select public.delete_closed_accounts()::text');

reset role;
select pg_temp.try('12. Sign-in blocked (want: true)',
  format('select (banned_until > now())::text from auth.users where id = %L', current_setting('test.owner')));
select pg_temp.try('13. Signed-in sessions left (want: 0)',
  format('select count(*)::text from auth.sessions where user_id = %L', current_setting('test.owner')));
select pg_temp.try('14. Database owner deletes an acceptance early (want: permanent)',
  format('with d as (delete from public.proposal_acceptances where owner_id = %L returning 1) select count(*)::text from d', current_setting('test.owner')));
select pg_temp.try('15. Clean-up before the 30 days (want: 0)', 'select public.delete_closed_accounts()::text');

select current_setting('test.out') as results;
rollback;


-- ---------- Part 2: the clean-up after 30 days ----------
begin;
create function pg_temp.try(p_label text, p_sql text) returns void
language plpgsql as $$
declare
  v_result text;
begin
  begin
    execute p_sql into v_result;
    v_result := coalesce(v_result, '(nothing)');
  exception when others then
    v_result := 'ERROR: ' || sqlerrm;
  end;
  perform set_config('test.out', coalesce(current_setting('test.out', true), '') || p_label || ' → ' || v_result || E'\n', true);
end;
$$;
-- Counts every row the account owns, across all 11 tables, plus the account itself
create function pg_temp.owned(p_owner uuid) returns text
language sql as $$
  select ((select count(*) from public.clients where owner_id = p_owner)
        + (select count(*) from public.deals where owner_id = p_owner)
        + (select count(*) from public.proposals where owner_id = p_owner)
        + (select count(*) from public.proposal_versions where owner_id = p_owner)
        + (select count(*) from public.proposal_opens where owner_id = p_owner)
        + (select count(*) from public.proposal_acceptances where owner_id = p_owner)
        + (select count(*) from public.proposal_questions where owner_id = p_owner)
        + (select count(*) from public.scope_baselines where owner_id = p_owner)
        + (select count(*) from public.revisions where owner_id = p_owner)
        + (select count(*) from public.change_requests where owner_id = p_owner)
        + (select count(*) from public.signoffs where owner_id = p_owner))::text
      || ' rows, account ' || case when exists (select 1 from auth.users where id = p_owner) then 'exists' else 'gone' end;
$$;
select set_config('test.owner', (select owner_id::text from public.proposal_versions order by sent_at desc limit 1), true);
select set_config('test.token', (select token from public.proposal_versions order by sent_at desc limit 1), true);

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.owner'), 'role', 'authenticated')::text, true);
select public.close_my_account();
reset role;

-- Pretend the 30 days have passed
update public.account_closures set delete_after = now() - interval '1 minute'
 where owner_id = current_setting('test.owner')::uuid;

select pg_temp.try('1. Before the clean-up (want: some rows, account exists)', format('select pg_temp.owned(%L)', current_setting('test.owner')));
select pg_temp.try('2. Clean-up (want: 1)', 'select public.delete_closed_accounts()::text');
select pg_temp.try('3. After the clean-up (want: 0 rows, account gone)', format('select pg_temp.owned(%L)', current_setting('test.owner')));
select pg_temp.try('4. Closure marked deleted (want: true)',
  format('select (deleted_at is not null)::text from public.account_closures where owner_id = %L', current_setting('test.owner')));
select pg_temp.try('5. Client link afterwards (want: empty notice, (nothing))',
  format('select delete_after::text from public.get_closure_by_token(%L)', current_setting('test.token')));
select pg_temp.try('6. Clean-up again (want: 0)', 'select public.delete_closed_accounts()::text');

select current_setting('test.out') as results;
rollback;
