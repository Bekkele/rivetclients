// Agreed: freelancer app

// Supabase project settings. Fill these in from
// Supabase → Project Settings → API.
// The publishable key is safe in front-end code because
// row-level security decides what each person can see.
// NEVER put the service_role (secret) key here.
const SUPABASE_URL = "";
const SUPABASE_KEY = ""; // sb_publishable_…

const statusEl = document.getElementById("status");

if (!SUPABASE_URL || !SUPABASE_KEY) {
  statusEl.textContent = "Supabase isn't set up yet. Add the project URL and publishable key to app.js.";
} else {
  const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  statusEl.textContent = "Connected to Supabase.";
}
