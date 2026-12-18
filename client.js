// Rivet Clients: client view (no login)
// The link looks like client.html#<token>. Everything after # stays in the
// browser and is never sent to the web server.

// Same Supabase settings as app.js (publishable key only).
const SUPABASE_URL = "https://keowfosmhguodrtgnabl.supabase.co";
const SUPABASE_KEY = "sb_publishable_xYc_wLN0KgcZ07xVtuz6Jw_cbjySV9s"; // sb_publishable_…

const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });

// ---------- Page elements ----------
const statusEl = document.getElementById("status");
const proposalEl = document.getElementById("proposal");
const acceptForm = document.getElementById("accept-form");
const acceptBox = document.getElementById("accept-box");
const acceptedBanner = document.getElementById("accepted-banner");
const tickIntro = document.getElementById("tick-intro");
const tickProgress = document.getElementById("tick-progress");
const acceptMessage = document.getElementById("accept-message");
const nameInput = document.getElementById("accept-name");
const emailInput = document.getElementById("accept-email");
const questionForm = document.getElementById("question-form");
const questionStatus = document.getElementById("question-status");

const token = window.location.hash.slice(1);
let db = null;

const NOT_FOUND =
  "We couldn't find this proposal. The link may be incomplete or mistyped. " +
  "Ask the person who sent it for a new link.";

if (!token) {
  statusEl.textContent = "This link is missing its code. Ask the person who sent it for a new link.";
} else {
  db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  loadProposal();
}

// If the code after # is changed in the address bar, load the page again
window.addEventListener("hashchange", () => window.location.reload());

acceptForm.addEventListener("change", updateProgress);
acceptForm.addEventListener("submit", handleAccept);
questionForm.addEventListener("submit", handleQuestion);

// ======================================================
// Loading and showing the proposal
// ======================================================

async function loadProposal() {
  // The only way in: a Postgres function that returns the one proposal
  // matching this token (or nothing). It also records that it was opened.
  const { data, error } = await db.rpc("get_proposal_by_token", { p_token: token });

  if (error) {
    statusEl.textContent = "Something went wrong loading this proposal. Please try again in a moment.";
    return;
  }
  if (!data) {
    statusEl.textContent = NOT_FOUND;
    return;
  }

  showProposal(data);
}

function showProposal(p) {
  document.title = `${p.deal_title}: proposal`;
  setText("p-title", p.deal_title);
  setText("p-meta",
    `For ${p.client_name} from ${p.from_email} · Version ${p.version} · Sent ${isoDate(p.sent_at)}`);
  setText("p-intro", p.intro || "");

  // Deliverables: name and price, with the description underneath
  fillChecks("p-deliverables", null, p.deliverables, (item) => {
    const top = el("span", { className: "item-top" });
    top.append(el("strong", { textContent: item.name }), el("span", { textContent: money.format(item.price) }));
    const parts = [top];
    if (item.description) parts.push(el("span", { className: "meta", textContent: item.description }));
    return parts;
  });
  setText("p-total", money.format(p.total_cad));

  // Revision rounds: one item to tick, with the id "revisions"
  const rounds = p.revision_rounds;
  const roundsText =
    rounds === 0 ? "No revision rounds are included." :
    rounds === 1 ? "1 round of revisions is included." :
    `${rounds} rounds of revisions are included.`;
  fillChecks("p-revisions", null, [{ id: "revisions" }], () => [el("span", { textContent: roundsText })]);

  // Timeline
  fillChecks("p-milestones", "timeline-section", p.milestones, (item) => {
    const top = el("span", { className: "item-top" });
    top.append(el("span", { textContent: item.name }), el("strong", { textContent: item.date }));
    return [top];
  });

  // Exclusions
  fillChecks("p-exclusions", "exclusions-section", p.exclusions, (item) =>
    [el("span", { textContent: item.text })]);

  // Payment terms (read only)
  setText("p-payment", p.payment_terms || "");
  document.getElementById("payment-section").hidden = !p.payment_terms;

  // Be upfront about open tracking
  setText("p-tracking", `${p.from_email} can see when this page is opened.`);

  statusEl.hidden = true;
  proposalEl.hidden = false;

  if (p.accepted) {
    showAccepted(p.accepted.name, p.accepted.at, false);
  } else {
    updateProgress();
  }
}

// One checkbox per item. makeLabel returns what goes inside the label.
function fillChecks(listId, sectionId, items, makeLabel) {
  if (sectionId) document.getElementById(sectionId).hidden = items.length === 0;
  const list = document.getElementById(listId);
  for (const item of items) {
    const id = "item-" + item.id;
    const checkbox = el("input", { type: "checkbox", id, value: item.id, className: "item-check" });
    const label = el("label", { htmlFor: id });
    label.append(...makeLabel(item));
    const li = el("li", { className: "check-item" });
    li.append(checkbox, label);
    list.append(li);
  }
}

// ======================================================
// Ticking and accepting
// ======================================================

function allChecks() {
  return [...acceptForm.querySelectorAll(".item-check")];
}

function updateProgress() {
  const checks = allChecks();
  const ticked = checks.filter((c) => c.checked).length;
  tickProgress.textContent = ticked === checks.length
    ? `All ${checks.length} items ticked. Add your name and email to accept.`
    : `${ticked} of ${checks.length} items ticked`;
  tickProgress.classList.toggle("done", ticked === checks.length);
}

async function handleAccept(event) {
  event.preventDefault();
  acceptMessage.textContent = "";

  // Every item must be ticked
  const checks = allChecks();
  const unticked = checks.filter((c) => !c.checked);
  if (unticked.length > 0) {
    acceptMessage.textContent =
      `Tick all ${checks.length} items to accept. ${unticked.length} still to go.`;
    unticked[0].focus();
    return;
  }

  // Name and email are filled in and look right
  if (!nameInput.value.trim()) {
    acceptMessage.textContent = "Type your full name.";
    nameInput.focus();
    return;
  }
  if (!emailInput.checkValidity() || !emailInput.value.trim()) {
    acceptMessage.textContent = "Type a valid email address, like name@example.com.";
    emailInput.focus();
    return;
  }

  setBusy(acceptForm, true);
  const { data, error } = await db.rpc("accept_proposal", {
    p_token: token,
    p_name: nameInput.value.trim(),
    p_email: emailInput.value.trim(),
    p_item_ids: checks.map((c) => c.value),
  });
  setBusy(acceptForm, false);

  if (error) {
    if (error.message.includes("already been accepted")) {
      acceptMessage.textContent = "This proposal has already been accepted. Reload the page to see who accepted it.";
    } else {
      acceptMessage.textContent = "Couldn't accept the proposal: " + error.message;
    }
    return;
  }

  showAccepted(nameInput.value.trim(), data, true);
}

// Locks the page and shows who accepted, and when
function showAccepted(name, at, justNow) {
  allChecks().forEach((c) => {
    c.checked = true;
    c.disabled = true;
  });
  acceptBox.hidden = true;
  tickIntro.hidden = true;

  acceptedBanner.textContent = justNow
    ? `Thank you, ${name}. You accepted this proposal on ${isoDateTime(at)}. You can close this page.`
    : `Accepted by ${name} on ${isoDateTime(at)}.`;
  acceptedBanner.hidden = false;
  if (justNow) acceptedBanner.focus();
}

// ======================================================
// Asking a question
// ======================================================

async function handleQuestion(event) {
  event.preventDefault();
  if (!questionForm.reportValidity()) return;

  const form = new FormData(questionForm);
  setBusy(questionForm, true);
  const { error } = await db.rpc("ask_question", {
    p_token: token,
    p_name: form.get("name").trim(),
    p_email: form.get("email").trim(),
    p_message: form.get("message").trim(),
  });
  setBusy(questionForm, false);

  if (error) {
    questionStatus.textContent = "Couldn't send your question: " + error.message;
    return;
  }
  questionForm.reset();
  questionStatus.textContent = "Question sent. You'll get an answer by email.";
}

// ======================================================
// Small helpers
// ======================================================

function setBusy(form, isBusy) {
  form.querySelectorAll("button").forEach((b) => { b.disabled = isBusy; });
}

// textContent (never innerHTML) so nothing in the proposal can run as code
function setText(id, text) {
  document.getElementById(id).textContent = text;
}

function el(tag, props = {}) {
  return Object.assign(document.createElement(tag), props);
}

const pad = (n) => String(n).padStart(2, "0");

// A timestamp as YYYY-MM-DD in the reader's own time zone
function isoDate(timestamp) {
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// A timestamp as YYYY-MM-DD HH:MM
function isoDateTime(timestamp) {
  const d = new Date(timestamp);
  return `${isoDate(timestamp)} at ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
