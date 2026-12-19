-- Rivet Clients: 4a. Security tidy-up
-- Run once in Supabase → SQL Editor (check the project says rivetclients).
--
-- Supabase lets signed-out visitors ("anon") call every new function unless
-- we take that away. These two are only for signed-in freelancers. They
-- already refused visitors (no signed-in user means no deal of your own),
-- but visitors shouldn't be able to reach them at all.
--
-- Rule for future functions: if clients don't need it, add
--   revoke all on function ... from public, anon;

revoke all on function public.create_change_request(uuid, text, boolean, numeric, integer, integer) from anon;
revoke all on function public.create_signoff(uuid, text, text, text, text) from anon;
