# Agreed (working name)

A client agreement tool for freelancers. Track leads and clients, build a proposal and send the client a link. The client reviews and accepts it line by line, with no account needed. The accepted proposal becomes a locked scope baseline, and change requests, revisions and milestone sign-offs are recorded against it.

Built for independent web designers and small web agencies in Canada. Prices in CAD.

## Files
- `index.html`, `app.js`: the freelancer app (sign-in required)
- `client.html`, `client.js`: the client's view, opened from a private link (`client.html#<token>`)
- `styles.css`: shared styles

## Stack
Plain HTML, CSS and JavaScript, [Supabase](https://supabase.com) (auth and Postgres), hosted on GitHub Pages.

## Run it locally
```bash
npx serve -l 3000 .
```
Then open http://localhost:3000.

## Security
- Every table uses row-level security, so a freelancer only sees their own data.
- Client links reach a single deal through Postgres functions, never direct table access.
- Accepted baselines and approvals can't be edited or deleted.
- Only the Supabase publishable key is in the front-end code. Secret keys never go in this repo.
