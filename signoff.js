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
const decideButton = document.getElementById("decide-button");
const decideExplain = document.getElementById("decide-explain");
const changesPart = document.getElementById("changes-part");
const decidedBanner = document.getElementById("decided-banner");
const decidedNote = document.getElementById("decided-note");
const nameInput = document.getElementById("decide-name");
const emailInput = document.getElementById("decide-email");
const messageInput = document.getElementById("decide-message");

const token = window.location.hash.slice(1);
let db = null;
let current = null; // the loaded sign-off, used for the wording

if (!token) {
  statusEl.textContent = "This link is missing its code. Ask the person who sent it for a new link.";
} else {
  db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  loadSignoff();
}

window.addEventListener("hashchange", () => window.location.reload());
decideForm.addEventListener("submit", handleDecide);
decideForm.addEventListener("change", (event) => {
  if (event.target.name === "decision") updateChoice();
});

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
  showIfAccountClosed(document.getElementById("signoff")); // in closed.js
}

function showSignoff(s) {
  current = s;
  const isFinal = s.kind === "final";
  // Milestone name first, so it never reads as if it's already approved
  const title = isFinal ? "Final delivery: sign-off" : `${s.milestone_name}: milestone sign-off`;
  document.title = `${title} · ${s.deal_title}`;
  setText("s-from", `${s.from_email} needs your sign-off`);
  setText("s-title", title);
  const meta = [s.deal_title];
  if (!isFinal && s.milestone_date) meta.push(`Due ${s.milestone_date}`);
  meta.push(`Sent ${isoDate(s.created_at)}`);
  setText("s-meta", meta.join(" · "));

  // The database only stores http(s) links, so this can't run code
  document.getElementById("s-work").href = s.work_url;
  setText("s-work-host", hostOf(s.work_url));
  setText("s-note", s.note || "");

  setText("approve-hint", isFinal
    ? "Everything is delivered and the project is complete"
    : "This milestone is done and work can move on");

  statusEl.hidden = true;
  signoffEl.hidden = false;

  if (s.status !== "pending") {
    showDecided(s.status, s.decided_by_name, s.decided_at, s.response_note, false);
  } else {
    updateChoice();
  }
}

// Just the site name (like figma.com), so long links don't fill the screen
function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function chosen() {
  const picked = decideForm.querySelector('input[name="decision"]:checked');
  return picked ? picked.value : null;
}

// The form fits the choice: a note box only for changes, and a matching button
function updateChoice() {
  const decision = chosen();
  const from = current ? current.from_email : "The sender";
  const isFinal = current && current.kind === "final";
  changesPart.hidden = decision !== "changes_requested";
  decideError.textContent = "";

  if (decision === "approved") {
    decideButton.textContent = isFinal ? "Approve the final delivery" : "Approve";
    decideExplain.textContent = (isFinal
      ? "Approving completes the project."
      : "Approving confirms this milestone is done.") +
      " Your answer is saved with the date and time, and it can't be changed.";
  } else if (decision === "changes_requested") {
    decideButton.textContent = "Send change request";
    decideExplain.textContent =
      `${from} will make the changes and send you a new sign-off. ` +
      "Your answer is saved with the date and time, and it can't be changed.";
  } else {
    decideButton.textContent = "Send my answer";
    decideExplain.textContent = "Your answer is saved with the date and time, and it can't be changed.";
  }
}

async function handleDecide(event) {
  event.preventDefault();
  decideError.textContent = "";
  const decision = chosen();

  if (!decision) {
    decideError.textContent = "Choose Approve or Ask for changes.";
    decideForm.querySelector('input[name="decision"]').focus();
    return;
  }
  if (decision === "changes_requested" && !messageInput.value.trim()) {
    decideError.textContent = "Say what you'd like changed, so it can be fixed.";
    messageInput.focus();
    return;
  }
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

  // Only send a note with a change request
  const message = decision === "changes_requested" ? messageInput.value.trim() : "";

  setBusy(true);
  const { data, error } = await db.rpc("decide_signoff", {
    p_token: token,
    p_decision: decision,
    p_name: nameInput.value.trim(),
    p_email: emailInput.value.trim(),
    p_message: message,
  });
  setBusy(false);

  if (error) {
    decideError.textContent = error.message.includes("already been answered")
      ? "This sign-off has already been answered. Reload the page to see the answer."
      : "Couldn't record your answer: " + error.message;
    return;
  }
  showDecided(decision, nameInput.value.trim(), data, message, true);
}

// Hides the form and shows who answered, when, any requested changes, and what's next
function showDecided(decision, name, at, note, justNow) {
  decideForm.hidden = true;
  const approved = decision === "approved";
  const isFinal = current && current.kind === "final";
  const from = current ? current.from_email : "The sender";
  setText("s-from", `Sign-off requested by ${from}`);

  setText("decided-title", justNow
    ? `Thank you, ${name}`
    : (approved ? "Approved" : "Changes requested"));
  setParts("decided-text", justNow
    ? [approved ? "You approved this on " : "You asked for changes on ", [isoDateTime(at)], "."]
    : [`${name} ${approved ? "approved this" : "asked for changes"} on `, [isoDateTime(at)], "."]);

  decidedNote.hidden = !note;
  decidedNote.textContent = note || "";

  setText("decided-next", approved
    ? (isFinal
        ? "The project is complete. Keep this link as a record of your approval."
        : `${from} can see your approval and will carry on with the next step.`)
    : `${from} can see your request and will send a new sign-off once the changes are done.`);

  decidedBanner.classList.toggle("changes", !approved);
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
