-- Rivet Clients: 1c. Follow-up list
-- Run once in Supabase → SQL Editor, after 01_clients_and_deals.sql.
--
-- Adds a "follow up on" date and a short note to clients and deals.
-- No new tables, so the existing row-level security already covers them.

alter table public.clients
  add column follow_up_on   date,
  add column follow_up_note text check (char_length(follow_up_note) <= 200);

alter table public.deals
  add column follow_up_on   date,
  add column follow_up_note text check (char_length(follow_up_note) <= 200);
