// Rivet Clients: client view (no login)
// The link looks like client.html#<token>. Everything after # stays in the
// browser and is never sent to the web server.

// Same Supabase settings as app.js (publishable key only).
const SUPABASE_URL = "https://keowfosmhguodrtgnabl.supabase.co";
const SUPABASE_KEY = "sb_publishable_xYc_wLN0KgcZ07xVtuz6Jw_cbjySV9s"; // sb_publishable_…

const statusEl = document.getElementById("status");
const token = window.location.hash.slice(1);

if (!token) {
  statusEl.textContent = "This link is missing its code. Ask the person who sent it for a new link.";
} else if (!SUPABASE_URL || !SUPABASE_KEY) {
  statusEl.textContent = "This page isn't set up yet.";
} else {
  const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  // Later: load the proposal with a Postgres function that takes the token,
  // e.g. db.rpc("get_proposal", { link_token: token }). Never read tables directly.
  statusEl.textContent = "Proposal loading isn't built yet.";
}
