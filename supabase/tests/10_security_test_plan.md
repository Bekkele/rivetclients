# 4a. Security test plan

Goal: with two freelancer accounts, neither can see the other's deals, and no
client link can read or change anything outside its own proposal, change
request or sign-off.

## Part 1: database test (5 minutes)

1. Supabase → SQL Editor (check the project says **rivetclients**).
2. Run `supabase/10_security_tidy.sql` once.
3. Paste all of `supabase/tests/10_full_security_test.sql` and click Run.
4. Pass: all 35 rows say **PASS**. Nothing is saved (it rolls back).

What it covers:

| Who | Checks |
| --- | --- |
| Client with a proposal link | 1–9: sees only its own deal; a changed character finds nothing; can't skip or invent items; can't accept twice; prices stay the same; questions reach only that freelancer; the link doesn't open other link types |
| Client with a change request link | 10–15: sees only its own request; made-up answers refused; can't answer twice; other freelancer's request and the price untouched |
| Client with a sign-off link | 16–21: sees only its own deal; asking for changes needs a note; can't answer twice; only that deal moves to Delivered |
| Freelancer B against A | 22–32: sees none of A's rows in all 11 tables (and A none of B's); can't edit, delete, send, add change requests, sign-offs or revision rounds on A's work; can't read the account list |
| Visitor with no link | 33–35: no table access at all; can only call the 7 client-link functions; can't send or create anything |

## Part 2: by hand in the browser (10 minutes)

You need two accounts (Account A = your main one, Account B = the second one)
and three client links from Account A: a proposal link, a change request link
and a sign-off link (Copy link on each panel).

**Two freelancers**

1. Sign in to the live site as Account A. Note one deal's address
   (`index.html#deal/<id>`).
2. Sign out. Sign in as Account B. Pass: none of A's clients or deals appear.
3. As B, paste A's deal address. Pass: the deal doesn't open.
4. As B, open `record.html#<A's deal id>`. Pass: no agreement record shows.

**Three client links** (open each in a private window, signed out)

5. Open each link. Pass: each shows only its own deal and amounts.
6. Change the last character of each link and reload. Pass: "couldn't find" message.
7. Paste the proposal token after `change.html#` and after `signoff.html#`.
   Pass: "couldn't find" both times.
8. On a link that's already answered, reload. Pass: it shows the answer and
   gives no way to answer again.

Done when Part 1 is all PASS and steps 1–8 pass.
