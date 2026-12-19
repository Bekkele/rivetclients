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
const tickProgress = document.getElementById("tick-progress");
const acceptMessage = document.getElementById("accept-message");
const nameInput = document.getElementById("accept-name");
const emailInput = document.getElementById("accept-email");
const questionForm = document.getElementById("question-form");
const questionStatus = document.getElementById("question-status");
const pinBar = document.getElementById("pin-bar");
const pinSummary = document.getElementById("pin-summary");
const pinAccept = document.getElementById("pin-accept");

const token = window.location.hash.slice(1);
let db = null;

// Which item ids each "I agree" box covers. accept_proposal in the database
// still checks that every single item id is sent.
const sectionItems = { plan: [], revisions: [], exclusions: [] };
let totalText = "";
let currentProposal = null; // the loaded proposal, used by the thank-you message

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
pinAccept.addEventListener("click", goToNextStep);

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
  showIfAccountClosed(document.getElementById("proposal")); // in closed.js
}

function showProposal(p) {
  currentProposal = p;
  document.title = `${p.deal_title}: proposal`;
  totalText = money.format(p.total_cad);

  // Header: who it's from, the title and the price first
  setText("p-from", `${p.from_email} has sent you a proposal`);
  setText("pin-from", p.from_email);
  setText("p-title", p.deal_title);
  setText("p-total-big", totalText);
  const lastDate = p.milestones.map((m) => m.date).sort().at(-1);
  const summary = [];
  if (lastDate) summary.push(`Ready by ${lastDate}`);
  summary.push(roundsShort(p.revision_rounds));
  setText("p-summary", summary.join(" · "));
  setText("p-meta", `For ${p.client_name} · Version ${p.version} · Sent ${isoDate(p.sent_at)}`);
  setText("p-intro", p.intro || "");

  // The plan: what's included (name, price, description)…
  const deliverables = document.getElementById("p-deliverables");
  for (const item of p.deliverables) {
    const top = el("span", { className: "item-top" });
    top.append(el("strong", { textContent: item.name }), el("span", { textContent: money.format(item.price) }));
    const li = el("li");
    li.append(top);
    if (item.description) li.append(el("p", { className: "meta", textContent: item.description }));
    deliverables.append(li);
  }
  setText("p-total", totalText);

  // …and the timeline, in date order
  const milestones = document.getElementById("p-milestones");
  for (const item of [...p.milestones].sort((a, b) => a.date.localeCompare(b.date))) {
    const top = el("span", { className: "item-top" });
    top.append(el("span", { textContent: item.name }), el("strong", { textContent: item.date }));
    const li = el("li");
    li.append(top);
    milestones.append(li);
  }
  document.getElementById("timeline-part").hidden = p.milestones.length === 0;
  sectionItems.plan = [...p.deliverables, ...p.milestones].map((i) => i.id);

  // Revision rounds
  const rounds = p.revision_rounds;
  setText("p-revisions",
    rounds === 0 ? "No revision rounds are included. Any changes after delivery would be a change request." :
    rounds === 1 ? "1 round of revisions is included. More rounds can be added later by change request." :
    `${rounds} rounds of revisions are included. More rounds can be added later by change request.`);
  sectionItems.revisions = ["revisions"];

  // Exclusions
  const exclusions = document.getElementById("p-exclusions");
  for (const item of p.exclusions) exclusions.append(el("li", { textContent: item.text }));
  const hasExclusions = p.exclusions.length > 0;
  document.getElementById("exclusions-section").hidden = !hasExclusions;
  sectionItems.exclusions = p.exclusions.map((i) => i.id);
  if (!hasExclusions) {
    // No box to tick for a section that isn't shown
    document.querySelector('[data-section="exclusions"]').remove();
  }

  // Payment terms (covered by the sentence above the Accept button)
  setText("p-payment", p.payment_terms || "");
  document.getElementById("payment-section").hidden = !p.payment_terms;

  // Be upfront about open tracking
  setText("p-tracking", `${p.from_email} can see when this page is opened.`);

  statusEl.hidden = true;
  proposalEl.hidden = false;

  if (p.accepted) {
    showAccepted(p.accepted.name, p.accepted.at, false, p);
  } else {
    pinBar.hidden = false;
    updateProgress();
  }
}

function roundsShort(n) {
  return n === 1 ? "1 revision round" : `${n} revision rounds`;
}

// ======================================================
// Agreeing and accepting
// ======================================================

function sectionChecks() {
  return [...acceptForm.querySelectorAll(".section-check")];
}

function updateProgress() {
  const checks = sectionChecks();
  const agreed = checks.filter((c) => c.checked).length;
  const allDone = agreed === checks.length;

  pinSummary.textContent = `${totalText} · ${agreed} of ${checks.length} agreed`;
  pinAccept.classList.toggle("ready", allDone);
  tickProgress.textContent = allDone
    ? `All ${checks.length} parts agreed. Add your name and email to accept.`
    : `${agreed} of ${checks.length} parts agreed. Tick each "I agree" box above to accept.`;
  tickProgress.classList.toggle("done", allDone);
  // The "tick these first" message is out of date once everything is agreed
  if (allDone && acceptMessage.textContent.startsWith("Tick")) acceptMessage.textContent = "";

  // Clear the highlight from boxes that are now ticked
  checks.forEach((c) => { if (c.checked) c.closest(".rv-agree").classList.remove("needs"); });
}

// The pinned Accept button: go to the first part still to agree, or to the Accept step
function goToNextStep() {
  const next = sectionChecks().find((c) => !c.checked);
  if (next) {
    pointTo(next);
  } else {
    acceptBox.scrollIntoView({ behavior: smoothOrNot(), block: "start" });
    nameInput.focus({ preventScroll: true });
  }
}

function pointTo(checkbox) {
  checkbox.closest(".rv-agree").classList.add("needs");
  checkbox.closest(".rv-agree").scrollIntoView({ behavior: smoothOrNot(), block: "center" });
  checkbox.focus({ preventScroll: true });
}

function smoothOrNot() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

async function handleAccept(event) {
  event.preventDefault();
  acceptMessage.textContent = "";

  // Every part must be agreed
  const checks = sectionChecks();
  const missing = checks.filter((c) => !c.checked);
  if (missing.length > 0) {
    const names = missing.map((c) => c.closest(".rv-section").querySelector("h2").textContent);
    acceptMessage.textContent = `Tick "I agree" in: ${names.join(", ")}.`;
    missing.forEach((c) => c.closest(".rv-agree").classList.add("needs"));
    pointTo(missing[0]);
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

  // Every item id from every agreed part
  const itemIds = checks.flatMap((c) => sectionItems[c.dataset.section]);

  setBusy(acceptForm, true);
  const { data, error } = await db.rpc("accept_proposal", {
    p_token: token,
    p_name: nameInput.value.trim(),
    p_email: emailInput.value.trim(),
    p_item_ids: itemIds,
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

  showAccepted(nameInput.value.trim(), data, true, currentProposal);
}

// Locks the page and shows who accepted, when, and what happens next
function showAccepted(name, at, justNow, p) {
  sectionChecks().forEach((c) => {
    c.checked = true;
    c.disabled = true;
  });
  acceptBox.hidden = true;
  pinBar.hidden = true;

  setText("done-title", justNow ? `Thank you, ${name}` : "Accepted");
  const when = isoDateTime(at);
  setParts("done-text", justNow
    ? ["You accepted this proposal on ", [when], "."]
    : [`${name} accepted this proposal on `, [when], "."]);

  const first = p ? [...p.milestones].sort((a, b) => a.date.localeCompare(b.date))[0] : null;
  const from = p ? p.from_email : "The sender";
  setParts("done-next", [
    `${from} can see your answer`,
    ...(first ? [` and will be in touch about the first step: ${first.name}, by `, [first.date], "."] : ["."]),
    " Keep this link to look back at what you agreed to.",
  ]);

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
    // The database limits questions per link (5 an hour, 50 in total)
    const m = error.message || "";
    questionStatus.textContent =
      m.includes("Too many questions") ? "You've sent several questions in the last hour. Please wait a while before sending another, or reply to the email this link came in."
      : m.includes("question limit") ? "This link can't take more questions. Please reply to the email this link came in."
      : "Couldn't send your question: " + m;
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

// Text made of parts: a plain string, or [string] for a part that must not
// wrap onto two lines (like a date). Still textContent only, never HTML.
function setParts(id, parts) {
  const target = document.getElementById(id);
  target.replaceChildren(...parts.map((part) =>
    Array.isArray(part) ? el("span", { className: "nowrap", textContent: part[0] }) : part));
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
