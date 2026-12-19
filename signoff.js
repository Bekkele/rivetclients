// Rivet Clients: sign-off page for the client (no login)
// The link looks like signoff.html#<token>. Everything after # stays in the
// browser and is never sent to the web server.

// Same Supabase settings as app.js (publishable key only).
const SUPABASE_URL = "https://keowfosmhguodrtgnabl.supabase.co";
const SUPABASE_KEY = "sb_publishable_xYc_wLN0KgcZ07xVtuz6Jw_cbjySV9s"; // sb_publishable_…

const statusEl = document.getElementById("status");
const signoffEl = document.getElementById("signoff");
const decideForm = document.getElementById("decide-form");
const decideError = document.getElementById("decide-error");
const decidedBanner = document.getElementById("decided-banner");
const decidedNote = document.getElementById("decided-note");
const nameInput = document.getElementById("decide-name");
const emailInput = document.getElementById("decide-email");
const messageInput = document.getElementById("decide-message");

const token = window.location.hash.slice(1);
let db = null;

if (!token) {
  statusEl.textContent = "This link is missing its code. Ask the person who sent it for a new link.";
} else {
  db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  loadSignoff();
}

window.addEventListener("hashchange", () => window.location.reload());
decideForm.addEventListener("submit", handleDecide);

async function loadSignoff() {
  // The only way in: a Postgres function that returns the one sign-off
  // matching this token (or nothing)
  const { data, error } = await db.rpc("get_signoff_by_token", { p_token: token });

  if (error) {
    statusEl.textContent = "Something went wrong loading this sign-off. Please try again in a moment.";
    return;
  }
  if (!data) {
    statusEl.textContent =
      "We couldn't find this sign-off. The link may be incomplete or mistyped. " +
      "Ask the person who sent it for a new link.";
    return;
  }
  showSignoff(data);
}

function showSignoff(s) {
  const title = s.kind === "final"
    ? "Final delivery sign-off"
    : `Milestone sign-off: ${s.milestone_name}`;
  document.title = `${title}: ${s.deal_title}`;
  setText("s-title", title);
  const due = s.kind === "milestone" && s.milestone_date ? ` · Due ${s.milestone_date}` : "";
  setText("s-meta", `${s.deal_title} · For ${s.client_name} from ${s.from_email}${due} · Sent ${isoDate(s.created_at)}`);

  // The database only stores http(s) links, so this can't run code
  document.getElementById("s-work").href = s.work_url;
  setText("s-work-url", s.work_url);
  setText("s-note", s.note || "");

  statusEl.hidden = true;
  signoffEl.hidden = false;

  if (s.status !== "pending") {
    showDecided(s.status, s.decided_by_name, s.decided_at, s.response_note, false);
  }
}

async function handleDecide(event) {
  event.preventDefault();
  decideError.textContent = "";
  const decision = event.submitter ? event.submitter.value : "approved";

  if (!nameInput.value.trim()) {
    decideError.textContent = "Type your full name.";
    nameInput.focus();
    return;
  }
  if (!emailInput.value.trim() || !emailInput.checkValidity()) {
    decideError.textContent = "Type a valid email address, like name@example.com.";
    emailInput.focus();
    return;
  }
  if (decision === "changes_requested" && !messageInput.value.trim()) {
    decideError.textContent = "Say what you'd like changed, so it can be fixed.";
    messageInput.focus();
    return;
  }

  setBusy(true);
  const { data, error } = await db.rpc("decide_signoff", {
    p_token: token,
    p_decision: decision,
    p_name: nameInput.value.trim(),
    p_email: emailInput.value.trim(),
    p_message: messageInput.value.trim(),
  });
  setBusy(false);

  if (error) {
    decideError.textContent = error.message.includes("already been answered")
      ? "This sign-off has already been answered. Reload the page to see the answer."
      : "Couldn't record your answer: " + error.message;
    return;
  }
  showDecided(decision, nameInput.value.trim(), data, messageInput.value.trim(), true);
}

// Hides the form and shows who answered, when, and any requested changes
function showDecided(decision, name, at, note, justNow) {
  decideForm.hidden = true;
  const approved = decision === "approved";
  decidedBanner.textContent = justNow
    ? (approved
        ? `Thank you, ${name}. You approved this on ${isoDateTime(at)}. You can close this page.`
        : `Thank you, ${name}. Your requested changes were sent on ${isoDateTime(at)}. You can close this page.`)
    : `${approved ? "Approved" : "Changes requested"} by ${name} on ${isoDateTime(at)}.`;
  decidedBanner.classList.toggle("declined", !approved);
  decidedBanner.hidden = false;

  decidedNote.hidden = !note;
  decidedNote.textContent = note ? `Changes requested: ${note}` : "";
  if (justNow) decidedBanner.focus();
}

function setBusy(isBusy) {
  decideForm.querySelectorAll("button").forEach((b) => { b.disabled = isBusy; });
}

// textContent (never innerHTML) so nothing in the sign-off can run as code
function setText(id, text) {
  document.getElementById(id).textContent = text;
}

const pad = (n) => String(n).padStart(2, "0");

function isoDate(timestamp) {
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function isoDateTime(timestamp) {
  const d = new Date(timestamp);
  return `${isoDate(timestamp)} at ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
