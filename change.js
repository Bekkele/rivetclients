// Rivet Clients: change request page for the client (no login)
// The link looks like change.html#<token>. Everything after # stays in the
// browser and is never sent to the web server.

// Same Supabase settings as app.js (publishable key only).
const SUPABASE_URL = "https://keowfosmhguodrtgnabl.supabase.co";
const SUPABASE_KEY = "sb_publishable_xYc_wLN0KgcZ07xVtuz6Jw_cbjySV9s"; // sb_publishable_…

const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });

const statusEl = document.getElementById("status");
const changeEl = document.getElementById("change");
const decideForm = document.getElementById("decide-form");
const decideMessage = document.getElementById("decide-message");
const decidedBanner = document.getElementById("decided-banner");
const nameInput = document.getElementById("decide-name");
const emailInput = document.getElementById("decide-email");

const token = window.location.hash.slice(1);
let db = null;

if (!token) {
  statusEl.textContent = "This link is missing its code. Ask the person who sent it for a new link.";
} else {
  db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  loadChange();
}

// If the code after # is changed in the address bar, load the page again
window.addEventListener("hashchange", () => window.location.reload());
decideForm.addEventListener("submit", handleDecide);

async function loadChange() {
  // The only way in: a Postgres function that returns the one change request
  // matching this token (or nothing)
  const { data, error } = await db.rpc("get_change_request_by_token", { p_token: token });

  if (error) {
    statusEl.textContent = "Something went wrong loading this change request. Please try again in a moment.";
    return;
  }
  if (!data) {
    statusEl.textContent =
      "We couldn't find this change request. The link may be incomplete or mistyped. " +
      "Ask the person who sent it for a new link.";
    return;
  }
  showChange(data);
}

function showChange(c) {
  document.title = `Change request: ${c.deal_title}`;
  setText("c-meta", `${c.deal_title} · For ${c.client_name} from ${c.from_email} · Sent ${isoDate(c.created_at)}`);
  setText("c-description", c.description);
  setText("c-cost", money.format(c.extra_cost_cad));
  setText("c-days", c.extra_days === 0 ? "None" : `${c.extra_days} ${c.extra_days === 1 ? "day" : "days"}`);

  const rounds = c.extra_revision_rounds;
  document.getElementById("c-rounds-label").hidden = rounds === 0;
  document.getElementById("c-rounds").hidden = rounds === 0;
  setText("c-rounds", `${rounds} ${rounds === 1 ? "round" : "rounds"}`);

  // While waiting: the total if approved, and today's total.
  // Once answered, "now" would be out of date, so show the result instead.
  const withChange = money.format(Number(c.current_total_cad) + Number(c.extra_cost_cad));
  const withoutChange = money.format(c.current_total_cad);
  setText("c-total",
    c.status === "approved" ? withChange
      : c.status === "declined" ? `${withoutChange} (unchanged)`
      : `${withChange} (now ${withoutChange})`);

  statusEl.hidden = true;
  changeEl.hidden = false;

  if (c.status === "approved" || c.status === "declined") {
    showDecided(c.status, c.decided_by_name, c.decided_at, false);
  }
}

async function handleDecide(event) {
  event.preventDefault();
  decideMessage.textContent = "";
  // Which button was pressed: Approve or Decline
  const decision = event.submitter ? event.submitter.value : "approved";

  if (!nameInput.value.trim()) {
    decideMessage.textContent = "Type your full name.";
    nameInput.focus();
    return;
  }
  if (!emailInput.value.trim() || !emailInput.checkValidity()) {
    decideMessage.textContent = "Type a valid email address, like name@example.com.";
    emailInput.focus();
    return;
  }

  setBusy(true);
  const { data, error } = await db.rpc("decide_change_request", {
    p_token: token,
    p_decision: decision,
    p_name: nameInput.value.trim(),
    p_email: emailInput.value.trim(),
  });
  setBusy(false);

  if (error) {
    decideMessage.textContent = error.message.includes("already been answered")
      ? "This change request has already been answered. Reload the page to see the answer."
      : "Couldn't record your answer: " + error.message;
    return;
  }
  showDecided(decision, nameInput.value.trim(), data, true);
}

// Hides the form and shows who answered, and when
function showDecided(decision, name, at, justNow) {
  decideForm.hidden = true;
  const verb = decision === "approved" ? "approved" : "declined";
  decidedBanner.textContent = justNow
    ? `Thank you, ${name}. You ${verb} this change on ${isoDateTime(at)}. You can close this page.`
    : `${verb === "approved" ? "Approved" : "Declined"} by ${name} on ${isoDateTime(at)}.`;
  decidedBanner.classList.toggle("declined", decision === "declined");
  decidedBanner.hidden = false;
  if (justNow) decidedBanner.focus();
}

function setBusy(isBusy) {
  decideForm.querySelectorAll("button").forEach((b) => { b.disabled = isBusy; });
}

// textContent (never innerHTML) so nothing in the request can run as code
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
