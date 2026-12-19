# Rivet Clients: project brief

## App
Rivet Clients is a client agreement tool for freelancers. The freelancer tracks leads and clients, builds a proposal and sends the client a link. The client reviews and accepts it line by line without an account. The accepted proposal becomes a locked scope baseline. Change requests, revisions and milestone sign-offs are all recorded against that baseline.

## Users
Me first (web design work through Dynova), later independent web designers and small web agencies in Canada. Prices in CAD.

## Stack
- Plain HTML, CSS and JavaScript (no framework)
- Supabase: auth, Postgres
- Hosted on GitHub Pages
- No AI in v1

## Rules
- Keep it simple and readable for a beginner.
- Mobile-first for the client view, desktop-first for the freelancer view.
- One feature at a time.
- Explain changes in plain words.
- Don't add features I didn't ask for. Suggest them instead.
- Don't commit or push until I say so.

## Security
- Every table must have row-level security (RLS) so a freelancer only sees their own data. Test this whenever you add a table.
- Client links use a long random token and reach only that one deal, through Postgres functions, never direct table access.
- Accepted baselines and recorded approvals can never be edited or deleted. Changes happen only through new change requests.
- Never put secret keys in front-end code.
- The repo is public: keep a `.gitignore`, and never commit `.env` files or the Supabase `service_role` key.

## Setup
- This folder is my GitHub repo (cloned with GitHub Desktop). Don't create a new repo.
- Work against my cloud Supabase project. No Docker, no local Supabase.

## Standards
- CAD and YYYY-MM-DD dates.
- Semantic HTML, labelled form fields, good colour contrast, and everything usable by keyboard.

## Cost
The app is released free. Stay on free plans (Supabase Free, GitHub Pages) and don't add anything with a monthly cost without asking me.

## v1 shortcuts
- No emails sent by the app: a "Send via my email" button opens my own email app instead.
- Follow-ups are an in-app list.
- The client confirms by typing their name and email (no email verification).
- Deliverables are links, not uploaded files.
- No AI scope check.
- No templates (duplicate a past proposal instead).
- No tax lines, no billing, no landing page.
- One freelancer per account.

## Response style
- Be brief. No preamble, no recap of what you just did.
- After a change, reply with: files changed, and what to test.
- Don't print whole files back. Show only the changed lines.
- Ask before reading files I didn't point you to.

## Learning
I'm a UX designer becoming a UX engineer. When you introduce a new technical concept, end your reply with "New concept:" plus a 1-2 sentence plain-language explanation for a designer, ending with why it matters for UX.

## Notion upkeep
My project documentation lives in Notion under the "Freelancer Agreement App" page: https://app.notion.com/p/43a188e9e83d81b79641e06d63d2b58b

Don't update Notion after every step. Do it all at once when I say "wrap up" (or before I clear or end the session). First add any decisions we made to the Decisions log below, then use the Notion tools to:

1. **Backlog & Roadmap** (https://app.notion.com/p/43a188e9e83d8163bf14d3dcd7655f1d): set the matching item to In progress or Done (Done only once its "Check it works" list passed), and add a dated note with the commit. Add new rows for unplanned work or open bugs.
2. **Shortcuts**: if we skip or simplify a feature, add a backlog row with "Shortcut deferred" ticked, a Release and "Add when". Also add it to the shortcuts table on Back Burner Features (https://app.notion.com/p/43a188e9e83d8124be1ffb875f99e0bd) and the roadmap table on Future Iteration & Test Plan (https://app.notion.com/p/43a188e9e83d81ac9419d15005e49e3f).
3. **Tests**: record test results (task success, SUS score, bugs found) in the matching Test item's Notes.
4. **UX Engineer Learning Notes** (https://app.notion.com/p/43a188e9e83d8150bc21f32e04f45dbb): add each "New concept" to the Learning log table (Date | Concept | What I learned | Where it came up). Skip concepts already on the page or on Grommet's learning notes.
5. **Project page**: when the GitHub repo exists, fill in the "GitHub repo:" line.
6. When every item in a release is Done, mark that version shipped on the roadmap and move the next release's items to Up next.
7. **Token Usage** (https://app.notion.com/p/43a188e9e83d81068e36d944c25dc081): at the end of each session, run `npx ccusage@latest daily --json`, and add or update one row for today with Source "Claude Code (build)", Date, Input, Output and Cache tokens (use 0 if none), Est. cost (USD), Model, and the backlog items worked on. Never log more than one row per day; update today's row instead. If ccusage won't run, log what /cost or /usage shows.
8. **Vibe Coding Build Guide** (https://app.notion.com/p/43a188e9e83d81a7969ece2a244d5f27): in the Progress checklist, tick each step whose "Check it works" list passed and is committed.

Only add or update. Never delete Notion content. Tell me in one line what you updated. If the Notion tools aren't connected, list the updates for me instead.

## Decisions log
- 2026-12-17: Project folder is `~/Documents/GitHub/rivetclients`. Skeleton files sit at the root so GitHub Pages can serve them: `index.html` + `app.js` (freelancer app), `client.html` + `client.js` (client's no-login view), shared `styles.css`.
- 2026-12-17: Client links put the token after `#` (`client.html#<token>`), so it isn't sent to GitHub Pages' servers or leaked to other sites in the Referer header.
- 2026-12-17: Product renamed from Agreed to Rivet Clients (repo stays `rivetclients`).
- 2026-12-17: Supabase project `rivetclients` in Canada (Central), separate from Grommet's. RLS and API access are on automatically for new tables. Auth Site URL is the GitHub Pages address; `http://localhost:3000/**` is an allowed redirect.
- 2026-12-17: GitHub Pages serves `main` / root at https://bekkele.github.io/rivetclients/.
- 2026-12-17: Database changes live in numbered files in `supabase/` (run by hand in the SQL Editor), with RLS tests in `supabase/tests/`. Tables also revoke all access from `anon`.
- 2026-12-17: Follow-ups are two columns (`follow_up_on`, `follow_up_note`) on clients and deals, one per item, not a separate table. "Push back a week" sets the date to 7 days from today.
- 2026-12-17: Deal and client pages use hash addresses (`#deal/<id>`, `#client/<id>`) inside `index.html`.
- 2026-12-18: One proposal per deal. Sending freezes it as a numbered version (`proposal_versions`) with its own 64-character token; the draft can't be edited after that.
- 2026-12-18: Opens are counted only when someone other than the freelancer loads the link. The client page says the sender can see when it's opened.
- 2026-12-18: The client must tick every deliverable, the revision rounds, each milestone and each exclusion to accept; `accept_proposal` checks this in the database. One acceptance per version. Clients can leave questions instead.
- 2026-12-18: Accepting creates the deal's `scope_baselines` row. Database triggers (`refuse_changes`, `lock_sent_proposals`) make baselines, acceptances, sent versions and sent proposals permanent, even for the database owner.
- 2026-12-18: Open issue: because sent versions can't be deleted, a freelancer account with sent proposals can't be deleted. Decide before other freelancers sign up.
- 2026-12-18: Destructive tests run only as rolled-back SQL in `supabase/tests/`, never against live data from the app.
- 2026-12-18: Revision rounds are logged in `revisions` (date + note). Logging needs a locked scope. Included rounds = the baseline's rounds + approved change requests' extra rounds.
- 2026-12-18: Change requests (`change_requests`) are created only through `create_change_request`. In-scope requests are recorded with no cost and no link. Out-of-scope requests get their own 64-character token link (`change.html#<token>`) to approve or decline. Answered requests can't be edited, and none can be deleted.
- 2026-12-18: Approved changes add to the Scope panel's total, end date (latest milestone + extra days) and revision rounds. The deal's own Value field isn't changed.
- 2026-12-18: Sign-offs (`signoffs`) cover a milestone from the locked scope or the final delivery, with an http(s)-only work link. The client approves or asks for changes (a note is required) at `signoff.html#<token>`. Final approval moves the deal to Delivered. Asking for changes means requesting a new sign-off later; the old answer stays.
- 2026-12-18: The activity history is built from existing records (`history.js`), not a separate log, so manual stage changes don't appear. The agreement record (`record.html#<deal id>`) uses the freelancer's own sign-in and prints via a print stylesheet.
- 2026-12-19: The app avoids `window.confirm` pop-ups (some phone and in-app browsers block them silently). Confirmations are boxes on the page, and missing fields are named in a visible message.
- 2026-12-19: Redesign follows `design-audit/combined.html` (local only, gitignored): Today home + timeline plan + pinned summary + one plain status sentence. Brand is Rivet (frog mascot, greens, Fredoka headings, Inter body). Client pages load `client-ui.css`, the freelancer app loads `app-ui.css`, both after `styles.css`.
- 2026-12-19: Logo shortlist is the lily pad and rivet eyes marks. "Rivet" is widely used in software (RIVET Work holds trademarks), so a CIPO/USPTO search is needed before using the name or logo publicly.
- 2026-12-19: The client proposal is agreed per section (the plan, revisions, exclusions). The page still sends every item id, so `accept_proposal`'s every-item check is unchanged.
- 2026-12-19: Deal page: a status sentence, tabs (Plan, Proposal, Changes, Activity) and a summary panel. It opens on Plan once the scope is locked, otherwise on Proposal.
- 2026-12-19: Plan timeline: revision rounds sit on the first milestone dated on or after them, because rounds aren't linked to milestones in the database. Once the final delivery is approved, unapproved milestones show "Not signed off".
- 2026-12-19: Home is split into Today (`#`), Deals (`#deals`) and Clients (`#clients`). Pipeline totals use the deal page's total: accepted scope plus approved changes, else the sent proposal's total, else the deal's Value.
- 2026-12-19: Questions get a `handled_at` date, set only through `mark_question_handled` (your own questions, once, no undo). The app still can't edit questions directly. Handled questions leave Today.
- 2026-12-19: Deals and clients are edited from an "Edit details" box in the summary panel (`edit.js`), saving straight to the tables under RLS. A deal's client is locked once a proposal is sent; sent proposals keep the details they were sent with.
- 2026-12-19: `ask_question` takes at most 5 questions an hour and 50 in total per proposal link (`12_question_limit.sql`). The client page shows a plain message pointing to email instead.
- 2026-12-19: Account deletion (resolves the 2026-12-18 open issue): close, then delete after 30 days (`13_account_closing.sql`). Closing blocks sign-in and makes every owned table read-only; client links show a closed notice with the deletion date. A daily pg_cron job (03:15 UTC) deletes everything once the 30 days are up. The permanent-record locks allow a delete only then. No self-serve reopen; undo by hand in SQL within 30 days.
- 2026-12-19: A daily GitHub Action (`.github/workflows/keep-awake.yml`, 09:30 UTC) asks the database one harmless question with the public key so the free project doesn't pause.
- 2026-12-19: Weekly backups run in the private repo `Bekkele/rivetclients-backups` (Sundays 08:00 UTC, `supabase db dump` via the Session pooler, secret `SUPABASE_DB_URL`). Each backup is a private Actions download kept 28 days, so closed accounts' data is gone from backups within 28 days of deletion. `ops/backup-workflow.yml` is the copy kept here; downloaded backups are gitignored.
- 2026-12-19: Client pages wrap every YYYY-MM-DD date in a no-break span (`dates.js`, a MutationObserver), so phones never split a date at its hyphens.
