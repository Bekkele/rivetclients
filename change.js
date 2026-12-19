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
const decideButton = document.getElementById("decide-button");
const decideExplain = document.getElementById("decide-explain");
const decidedBanner = document.getElementById("decided-banner");
const nameInput = document.getElementById("decide-name");
const emailInput = document.getElementById("decide-email");

const token = window.location.hash.slice(1);
let db = null;
let current = null;   // the loaded change request, used for the wording
let addsText = "";    // e.g. "$800.00 and 5 more days"
let addsList = "";    // e.g. "$800.00 · 5 more days"

if (!token) {
  statusEl.textContent = "This link is missing its code. Ask the person who sent it for a new link.";
} else {
  db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  loadChange();
}

// If the code after # is changed in the address bar, load the page again
window.addEventListener("hashchange", () => window.location.reload());
decideForm.addEventListener("submit", handleDecide);
decideForm.addEventListener("change", (event) => {
  if (event.target.name === "decision") updateChoice();
});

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
  showIfAccountClosed(document.getElementById("change")); // in closed.js
}

function showChange(c) {
  current = c;
  document.title = `Change to ${c.deal_title}`;
  setText("c-from", `${c.from_email} has asked for a change`);
  setText("c-title", `Change to ${c.deal_title}`);
  setText("c-meta", `For ${c.client_name} · Sent ${isoDate(c.created_at)}`);
  setText("c-description", c.description);

  // What it adds, in one line: "Adds $800.00 · 5 more days · 1 more revision round"
  const days = c.extra_days;
  const rounds = c.extra_revision_rounds;
  const adds = [];
  if (Number(c.extra_cost_cad) > 0) adds.push(money.format(c.extra_cost_cad));
  if (days > 0) adds.push(`${days} more ${days === 1 ? "day" : "days"}`);
  if (rounds > 0) adds.push(`${rounds} more revision ${rounds === 1 ? "round" : "rounds"}`);
  if (adds.length === 0) adds.push(money.format(0)); // nothing extra: say $0.00 plainly
  setText("c-adds", "Adds " + adds.join(" · "));
  addsList = adds.join(" · ");
  addsText = adds.length > 1
    ? adds.slice(0, -1).join(", ") + " and " + adds.at(-1)
    : adds[0];

  // The total before and after. Once answered, "now" would be out of date,
  // so the labels describe the result instead.
  const before = money.format(c.current_total_cad);
  const after = money.format(Number(c.current_total_cad) + Number(c.extra_cost_cad));
  labelTotals(c.status);
  setText("c-before", before);
  setText("c-after", after);

  setText("approve-hint", `Adds ${addsText} to the project`);

  statusEl.hidden = true;
  changeEl.hidden = false;

  if (c.status === "approved" || c.status === "declined") {
    showDecided(c.status, c.decided_by_name, c.decided_at, false);
  } else {
    updateChoice();
  }
}

// Once answered, "Total now" would be out of date, so the labels describe the result
function labelTotals(status) {
  if (status === "approved") {
    setText("c-before-label", "Total before");
    setText("c-after-label", "Total now");
  } else if (status === "declined") {
    setText("c-before-label", "Total stays at");
    setText("c-after-label", "Would have been");
    setText("c-adds", "Would have added " + addsList);
    document.querySelector(".rv-change-sum").classList.add("declined");
  }
}

function chosen() {
  const picked = decideForm.querySelector('input[name="decision"]:checked');
  return picked ? picked.value : null;
}

// The button and the sentence above it match the choice
function updateChoice() {
  const decision = chosen();
  const saved = " Your answer is saved with the date and time, and it can't be changed.";
  decideMessage.textContent = "";
  if (decision === "approved") {
    decideButton.textContent = "Approve change";
    decideExplain.textContent = `Approving adds ${addsText} to your project.` + saved;
  } else if (decision === "declined") {
    decideButton.textContent = "Decline change";
    decideExplain.textContent = "Declining leaves the project as agreed." + saved;
  } else {
    decideButton.textContent = "Send my answer";
    decideExplain.textContent = saved.trim();
  }
}

async function handleDecide(event) {
  event.preventDefault();
  decideMessage.textContent = "";
  const decision = chosen();

  if (!decision) {
    decideMessage.textContent = "Choose Approve or Decline.";
    decideForm.querySelector('input[name="decision"]').focus();
    return;
  }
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

  labelTotals(decision);
  showDecided(decision, nameInput.value.trim(), data, true);
}

// Hides the form and shows who answered, when, and what happens next
function showDecided(decision, name, at, justNow) {
  decideForm.hidden = true;
  const approved = decision === "approved";
  const from = current ? current.from_email : "The sender";
  setText("c-from", `Change requested by ${from}`);

  setText("decided-title", justNow ? `Thank you, ${name}` : (approved ? "Approved" : "Declined"));
  setParts("decided-text", justNow
    ? [approved ? "You approved this change on " : "You declined this change on ", [isoDateTime(at)], "."]
    : [`${name} ${approved ? "approved" : "declined"} this change on `, [isoDateTime(at)], "."]);
  setText("decided-next", approved
    ? `It's now part of your agreement, and ${from} can see your answer.`
    : `The project carries on as agreed, and ${from} can see your answer.`);

  decidedBanner.classList.toggle("neutral", !approved);
  decidedBanner.hidden = false;
  if (justNow) decidedBanner.focus();
}

function setBusy(isBusy) {
  decideForm.querySelectorAll("button").forEach((b) => { b.disabled = isBusy; });
}

// Text made of parts: a plain string, or [string] for a part that must not
// wrap onto two lines (like a date). Still textContent only, never HTML.
function setParts(id, parts) {
  document.getElementById(id).replaceChildren(...parts.map((part) => {
    if (!Array.isArray(part)) return part;
    const span = document.createElement("span");
    span.className = "nowrap";
    span.textContent = part[0];
    return span;
  }));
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
