// Rivet Clients: freelancer app

// Supabase project settings. Fill these in from
// Supabase → Project Settings → API.
// The publishable key is safe in front-end code because
// row-level security decides what each person can see.
// NEVER put the service_role (secret) key here.
const SUPABASE_URL = "https://keowfosmhguodrtgnabl.supabase.co";
const SUPABASE_KEY = "sb_publishable_xYc_wLN0KgcZ07xVtuz6Jw_cbjySV9s"; // sb_publishable_… (or the older "anon" key)

// Deal stages, in board order. "key" must match the database exactly.
const STAGES = [
  { key: "lead", label: "Lead" },
  { key: "proposal_sent", label: "Proposal sent" },
  { key: "accepted", label: "Accepted" },
  { key: "in_progress", label: "In progress" },
  { key: "delivered", label: "Delivered" },
  { key: "closed_won", label: "Closed won" },
  { key: "closed_lost", label: "Closed lost" },
];

// Formats numbers as Canadian dollars, e.g. $4,500.00
const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });

// ---------- Page elements ----------
const statusEl = document.getElementById("status");
const signedOutEl = document.getElementById("signed-out");
const signedInEl = document.getElementById("signed-in");
const userBarEl = document.getElementById("user-bar");
const userEmailEl = document.getElementById("user-email");
const signOutButton = document.getElementById("sign-out");
const authForm = document.getElementById("auth-form");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const authMessageEl = document.getElementById("auth-message");

const homeViews = {  // Today (#), Deals (#deals) and Clients (#clients)
  today: document.getElementById("today-view"),
  deals: document.getElementById("deals-view"),
  clients: document.getElementById("clients-view"),
  account: document.getElementById("account-view"), // #account (account.js)
};
const appNav = document.getElementById("app-nav");
const newDealLink = document.getElementById("nav-new-deal");
const detailBack = document.getElementById("detail-back");
const detailView = document.getElementById("detail-view");
const detailHeading = document.getElementById("detail-heading");
const detailList = document.getElementById("detail-list");
const stageBox = document.getElementById("stage-box");
const proposalSection = document.getElementById("proposal-section");
const followUpMessageEl = document.getElementById("follow-up-message");
const followUpForm = document.getElementById("follow-up-form");
const followUpDateInput = document.getElementById("follow-up-on");
const followUpNoteInput = document.getElementById("follow-up-note");
const followUpClearButton = document.getElementById("follow-up-clear");
const followUpFormMessageEl = document.getElementById("follow-up-form-message");
const loadMessageEl = document.getElementById("load-message");
const boardEl = document.getElementById("board");
const clientListEl = document.getElementById("client-list");
const clientForm = document.getElementById("client-form");
const clientMessageEl = document.getElementById("client-message");
const dealForm = document.getElementById("deal-form");
const dealClientSelect = document.getElementById("deal-client");
const dealMessageEl = document.getElementById("deal-message");
const stageForm = document.getElementById("stage-form");
const stageSelect = document.getElementById("deal-stage");
const stageMessageEl = document.getElementById("stage-message");

// ---------- App data ----------
let db = null;       // the Supabase connection
let clients = [];    // this freelancer's clients
let deals = [];      // this freelancer's deals
let proposals = [];  // this freelancer's proposals (see proposal.js)
let proposalVersions = [];  // frozen copies made when a proposal is sent
let proposalOpens = [];     // each time a client opened a link
let proposalAcceptances = []; // who accepted which version, and when
let proposalQuestions = [];   // questions clients left on a proposal
let scopeBaselines = [];      // each deal's locked scope (see scope.js)
let revisions = [];           // revision rounds logged on deals (see revisions.js)
let changeRequests = [];      // change requests on accepted deals (see changes.js)
let signoffs = [];            // milestone and final sign-offs (see signoffs.js)
let focusAfterView = null;    // a field to focus once the next view shows

if (!SUPABASE_URL || !SUPABASE_KEY) {
  statusEl.textContent = "Supabase isn't set up yet. Add the project URL and publishable key to app.js.";
} else {
  start();
}

function start() {
  db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  fillStageSelect();

  // Supabase calls this when the page loads and whenever someone signs in or out.
  // It also remembers the session in the browser, so a refresh keeps you signed in.
  let wasSignedIn = null;
  db.auth.onAuthStateChange((event, session) => {
    const isSignedIn = Boolean(session);
    showScreen(session);

    if (isSignedIn !== wasSignedIn) {
      if (isSignedIn) {
        // Load data just after this callback finishes (Supabase asks us not to wait inside it)
        setTimeout(loadData, 0);
      } else {
        clients = [];
        deals = [];
        proposals = [];
        proposalVersions = [];
        proposalOpens = [];
        proposalAcceptances = [];
        proposalQuestions = [];
        scopeBaselines = [];
        revisions = [];
        changeRequests = [];
        signoffs = [];
        history.replaceState(null, "", window.location.pathname);
      }
      // Move keyboard focus to the new screen's heading (not on first load)
      if (wasSignedIn !== null) {
        const screen = isSignedIn ? homeViews.today : signedOutEl;
        screen.querySelector("h1").focus();
      }
    }
    wasSignedIn = isSignedIn;
  });

  authForm.addEventListener("submit", handleAuthSubmit);
  signOutButton.addEventListener("click", async () => {
    await db.auth.signOut();
    passwordInput.value = "";
  });

  clientForm.addEventListener("submit", handleAddClient);
  dealForm.addEventListener("submit", handleAddDeal);
  stageForm.addEventListener("submit", handleSaveStage);
  followUpForm.addEventListener("submit", handleSaveFollowUp);
  followUpClearButton.addEventListener("click", handleClearFollowUp);

  // The address after # decides which view shows: Today, Deals, Clients, one deal or one client
  window.addEventListener("hashchange", () => showView(true));

  // "+ New deal" goes to Deals and puts the cursor in the form
  newDealLink.addEventListener("click", (event) => {
    event.preventDefault();
    focusAfterView = "deal-client";
    if (window.location.hash === "#deals") showView(true);
    else window.location.hash = "#deals";
  });
}

// ======================================================
// Sign in, sign up, sign out
// ======================================================

// One form, two buttons: "Sign in" and "Create account"
async function handleAuthSubmit(event) {
  event.preventDefault();
  const action = event.submitter ? event.submitter.dataset.action : "sign-in";
  const email = emailInput.value.trim();
  const password = passwordInput.value;

  setFormBusy(authForm, true);
  showMessage(authMessageEl, "");

  if (action === "sign-up") {
    const { data, error } = await db.auth.signUp({
      email,
      password,
      // Where the confirmation email's link brings you back to
      options: { emailRedirectTo: window.location.origin + window.location.pathname },
    });
    if (error) {
      showMessage(authMessageEl, friendlyError(error), true);
    } else if (!data.session) {
      showMessage(authMessageEl, "Check your email for a link to confirm your account, then sign in here.");
    }
  } else {
    const { error } = await db.auth.signInWithPassword({ email, password });
    if (error) showMessage(authMessageEl, friendlyError(error), true);
  }

  setFormBusy(authForm, false);
}

// Show the right screen for signed in or signed out
function showScreen(session) {
  statusEl.hidden = true;
  signedOutEl.hidden = Boolean(session);
  signedInEl.hidden = !session;
  userBarEl.hidden = !session;
  appNav.hidden = !session;
  newDealLink.hidden = !session;
  userEmailEl.textContent = session ? session.user.email : "";
}

// ======================================================
// Loading data
// ======================================================

async function loadData() {
  showMessage(loadMessageEl, "Loading your deals…");

  // Row-level security makes sure these only return this freelancer's rows
  const results = await Promise.all([
    db.from("clients").select("*").order("name"),
    db.from("deals").select("*").order("created_at"),
    db.from("proposals").select("*"),
    db.from("proposal_versions").select("id, deal_id, proposal_id, version, token, total_cad, sent_at, content"),
    db.from("proposal_opens").select("version_id, opened_at").order("opened_at"),
    db.from("proposal_acceptances").select("*"),
    db.from("proposal_questions").select("*").order("asked_at"),
    db.from("scope_baselines").select("*"),
    db.from("revisions").select("*").order("done_on").order("created_at"),
    db.from("change_requests").select("*").order("created_at"),
    db.from("signoffs").select("*").order("created_at"),
  ]);
  const [clientsResult, dealsResult, proposalsResult, versionsResult, opensResult,
    acceptancesResult, questionsResult, baselinesResult, revisionsResult, changesResult, signoffsResult] = results;

  const error = results.map((result) => result.error).find(Boolean);
  if (error) {
    showMessage(loadMessageEl, "Couldn't load your data: " + error.message, true);
    return;
  }

  clients = clientsResult.data;
  deals = dealsResult.data;
  proposals = proposalsResult.data;
  proposalVersions = versionsResult.data;
  proposalOpens = opensResult.data;
  proposalAcceptances = acceptancesResult.data;
  proposalQuestions = questionsResult.data;
  scopeBaselines = baselinesResult.data;
  revisions = revisionsResult.data;
  changeRequests = changesResult.data;
  signoffs = signoffsResult.data;
  showMessage(loadMessageEl, "");
  renderAll();
  showView(false);
}

// Redraw everything on the home screens
function renderAll() {
  renderToday(); // in today.js
  renderClients();
  renderBoard();
}

// ======================================================
// Board and clients list
// ======================================================

function renderBoard() {
  boardEl.replaceChildren();

  for (const stage of STAGES) {
    const stageDeals = deals.filter((deal) => deal.stage === stage.key);

    const column = el("section", { className: "column" });
    const headingId = "stage-" + stage.key;
    column.setAttribute("aria-labelledby", headingId);
    column.append(
      el("h3", { id: headingId, textContent: `${stage.label} (${stageDeals.length})` })
    );

    if (stageDeals.length === 0) {
      column.append(el("p", { className: "empty", textContent: "No deals" }));
    } else {
      const list = el("ul", { className: "plain-list" });
      for (const deal of stageDeals) {
        const link = el("a", { className: "deal-card", href: "#deal/" + deal.id });
        link.append(
          el("span", { className: "deal-title", textContent: deal.title }),
          el("span", { className: "deal-meta", textContent: clientName(deal.client_id) }),
          el("span", { className: "deal-meta", textContent: money.format(deal.value_cad) })
        );
        const item = el("li");
        item.append(link);
        list.append(item);
      }
      column.append(list);
    }
    boardEl.append(column);
  }
}

function renderClients() {
  // The list on the right
  clientListEl.replaceChildren();
  if (clients.length === 0) {
    clientListEl.append(el("li", { className: "empty", textContent: "No clients yet." }));
  }
  for (const client of clients) {
    const item = el("li");
    item.append(el("a", { href: "#client/" + client.id, textContent: client.name }));
    if (client.company) item.append(" · " + client.company);
    clientListEl.append(item);
  }

  // The "Client" dropdown in the New deal form
  dealClientSelect.replaceChildren();
  if (clients.length === 0) {
    dealClientSelect.append(el("option", { value: "", textContent: "Add a client first" }));
  } else {
    dealClientSelect.append(el("option", { value: "", textContent: "Choose a client" }));
    for (const client of clients) {
      const label = client.company ? `${client.name} (${client.company})` : client.name;
      dealClientSelect.append(el("option", { value: client.id, textContent: label }));
    }
  }
}

// ======================================================
// Adding clients and deals
// ======================================================

async function handleAddClient(event) {
  event.preventDefault();
  const form = new FormData(clientForm);

  setFormBusy(clientForm, true);
  const { data, error } = await db
    .from("clients")
    .insert({
      name: form.get("name").trim(),
      company: form.get("company").trim() || null,
      email: form.get("email").trim() || null,
      notes: form.get("notes").trim() || null,
    })
    .select()
    .single();
  setFormBusy(clientForm, false);

  if (error) {
    showMessage(clientMessageEl, "Couldn't add the client: " + error.message, true);
    return;
  }

  clients.push(data);
  clients.sort((a, b) => a.name.localeCompare(b.name));
  clientForm.reset();
  renderClients();
  dealClientSelect.value = data.id;   // ready to add a deal for them
  showMessage(clientMessageEl, `Added ${data.name}.`);
}

async function handleAddDeal(event) {
  event.preventDefault();
  const form = new FormData(dealForm);

  setFormBusy(dealForm, true);
  const { data, error } = await db
    .from("deals")
    .insert({
      client_id: form.get("client"),
      title: form.get("title").trim(),
      value_cad: Number(form.get("value")),
      // stage isn't sent, so the database uses its default: "lead"
    })
    .select()
    .single();
  setFormBusy(dealForm, false);

  if (error) {
    showMessage(dealMessageEl, "Couldn't add the deal: " + error.message, true);
    return;
  }

  deals.push(data);
  dealForm.reset();
  renderBoard();
  showMessage(dealMessageEl, `Added "${data.title}" to Lead.`);
}

// ======================================================
// Follow-up list (home screen)
// ======================================================

// Everything with a follow-up date of today or earlier, oldest first,
// as list items for Today's "Your move" (today.js)
function followUpItems() {
  const today = todayISO();
  const due = [
    ...deals.map((row) => ({ kind: "deal", row })),
    ...clients.map((row) => ({ kind: "client", row })),
  ]
    .filter((item) => item.row.follow_up_on && item.row.follow_up_on <= today)
    .sort((a, b) => a.row.follow_up_on.localeCompare(b.row.follow_up_on));

  return due.map(({ kind, row }) => {
    const name = kind === "deal" ? row.title : row.name;
    const item = el("li", { className: "follow-up today-item" });

    const text = el("div");
    text.append(el("a", { href: `#${kind}/${row.id}`, textContent: name }));
    text.append(" · " + (kind === "deal" ? clientName(row.client_id) : "Client"));
    const when = row.follow_up_on < today ? `Follow-up overdue since ${row.follow_up_on}` : "Follow-up due today";
    text.append(el("span", { className: "deal-meta", textContent: when }));
    if (row.follow_up_note) {
      text.append(el("span", { className: "deal-meta", textContent: row.follow_up_note }));
    }

    const buttons = el("div", { className: "actions" });
    const doneButton = el("button", { type: "button", className: "secondary", textContent: "Done" });
    doneButton.setAttribute("aria-label", `Done: ${name}`);
    doneButton.addEventListener("click", () => {
      saveFollowUp(kind, row.id, { follow_up_on: null, follow_up_note: null }, followUpMessageEl,
        `Marked "${name}" as done.`);
    });
    const pushButton = el("button", { type: "button", className: "secondary", textContent: "Push back a week" });
    pushButton.setAttribute("aria-label", `Push back a week: ${name}`);
    pushButton.addEventListener("click", () => {
      const nextWeek = addDays(today, 7);
      saveFollowUp(kind, row.id, { follow_up_on: nextWeek }, followUpMessageEl,
        `Moved "${name}" to ${nextWeek}.`);
    });
    buttons.append(doneButton, pushButton);

    item.append(text, buttons);
    return item;
  });
}

// Saves follow-up changes to one deal or client, then redraws the screen
async function saveFollowUp(kind, id, changes, messageEl, successText) {
  const table = kind === "deal" ? "deals" : "clients";
  const { data, error } = await db.from(table).update(changes).eq("id", id).select().single();

  if (error) {
    showMessage(messageEl, "Couldn't save the follow-up: " + error.message, true);
    return;
  }

  if (kind === "deal") {
    deals = deals.map((d) => (d.id === id ? data : d));
  } else {
    clients = clients.map((c) => (c.id === id ? data : c));
  }
  renderAll();
  showView(false);
  showMessage(messageEl, successText);
}

// Marks client questions as handled (a database function, so only the
// handled date can change), then redraws the screen
async function markQuestionsHandled(ids, messageEl) {
  for (const id of ids) {
    const { data, error } = await db.rpc("mark_question_handled", { p_question_id: id });
    if (error) {
      showMessage(messageEl, "Couldn't mark it as handled: " + error.message, true);
      return;
    }
    proposalQuestions = proposalQuestions.map((q) => (q.id === id ? { ...q, handled_at: data } : q));
  }
  renderAll();
  showView(false);
  showMessage(messageEl, ids.length === 1 ? "Marked as handled." : `Marked ${ids.length} questions as handled.`);
}

// ======================================================
// Detail page: one deal (#deal/<id>) or one client (#client/<id>)
// ======================================================

// Shows home, or the deal or client named in the address
function showView(moveFocus) {
  const match = window.location.hash.match(/^#(deal|client)\/(.+)$/);
  const kind = match ? match[1] : null;
  const list = kind === "deal" ? deals : clients;
  const row = match ? list.find((item) => item.id === match[2]) : null;

  // Not a deal or client: Today, Deals or Clients
  const home = window.location.hash === "#deals" ? "deals"
    : window.location.hash === "#clients" ? "clients"
    : window.location.hash === "#account" ? "account" : "today";
  if (home === "account" && !row) renderAccount(); // in account.js
  for (const [name, view] of Object.entries(homeViews)) view.hidden = Boolean(row) || name !== home;
  detailView.hidden = !row;

  // The nav marks where you are (a deal counts as Deals, a client as Clients)
  const section = row ? (kind === "deal" ? "deals" : "clients") : home;
  for (const link of appNav.querySelectorAll("a")) {
    if (link.dataset.view === section) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }

  if (row) {
    showMessage(stageMessageEl, "");
    showMessage(followUpFormMessageEl, "");
    detailList.replaceChildren();

    detailBack.href = kind === "deal" ? "#deals" : "#clients";
    detailBack.textContent = kind === "deal" ? "← Deals" : "← Clients";

    if (kind === "deal") {
      detailHeading.textContent = row.title;
      // Total, stage and the client link are in the header and summary (deal.js)
      const client = clients.find((c) => c.id === row.client_id);
      addDetail("Client", client ? client.name : "—");
      addDetail("Email", client && client.email ? client.email : "—");
      stageSelect.value = row.stage;
      document.getElementById("stage-summary").textContent = stageLabel(row.stage);
    } else {
      detailHeading.textContent = row.name;
      addDetail("Company", row.company || "—");
      addDetail("Email", row.email || "—");
      addDetail("Notes", row.notes || "—");
    }
    document.getElementById("follow-up-summary").textContent = row.follow_up_on || "Not set";

    stageBox.hidden = kind !== "deal";
    proposalSection.hidden = kind !== "deal";
    // In proposal.js. Only redraws the editor when you open a deal,
    // so saving a stage or follow-up doesn't wipe unsaved proposal edits.
    if (kind === "deal") showProposal(row, moveFocus);
    showScope(kind === "deal" ? row : null); // in scope.js
    showRevisions(kind === "deal" ? row : null); // in revisions.js
    showChangeRequests(kind === "deal" ? row : null, moveFocus); // in changes.js
    showSignoffs(kind === "deal" ? row : null); // in signoffs.js
    showPlan(kind === "deal" ? row : null); // in plan.js: the timeline
    showActivity(kind === "deal" ? row : null); // in activity.js
    showDealShell(kind === "deal" ? row : null); // in deal.js: header, tabs, summary
    showEditForms(kind, row); // in edit.js: the "Edit details" box
    followUpForm.dataset.kind = kind;
    followUpForm.dataset.id = row.id;
    followUpDateInput.value = row.follow_up_on || "";
    followUpNoteInput.value = row.follow_up_note || "";
  }

  if (focusAfterView && !row) {
    document.getElementById(focusAfterView).focus();
  } else if (moveFocus) {
    (row ? detailView : homeViews[home]).querySelector("h1").focus();
  }
  focusAfterView = null;
}

function addDetail(label, value) {
  detailList.append(el("dt", { textContent: label }), el("dd", { textContent: value }));
}

async function handleSaveFollowUp(event) {
  event.preventDefault();
  const { kind, id } = followUpForm.dataset;
  setFormBusy(followUpForm, true);
  await saveFollowUp(kind, id, {
    follow_up_on: followUpDateInput.value,
    follow_up_note: followUpNoteInput.value.trim() || null,
  }, followUpFormMessageEl, `Follow-up saved for ${followUpDateInput.value}.`);
  setFormBusy(followUpForm, false);
}

async function handleClearFollowUp() {
  const { kind, id } = followUpForm.dataset;
  setFormBusy(followUpForm, true);
  await saveFollowUp(kind, id, { follow_up_on: null, follow_up_note: null },
    followUpFormMessageEl, "Follow-up cleared.");
  setFormBusy(followUpForm, false);
}

async function handleSaveStage(event) {
  event.preventDefault();
  const dealId = followUpForm.dataset.id;
  const newStage = stageSelect.value;

  setFormBusy(stageForm, true);
  const { data, error } = await db
    .from("deals")
    .update({ stage: newStage })
    .eq("id", dealId)
    .select()
    .single();
  setFormBusy(stageForm, false);

  if (error) {
    showMessage(stageMessageEl, "Couldn't save the stage: " + error.message, true);
    return;
  }

  // Swap in the updated deal and redraw the screen
  deals = deals.map((d) => (d.id === dealId ? data : d));
  renderAll();
  showView(false);
  showMessage(stageMessageEl, `Moved to ${stageLabel(newStage)}.`);
}

function fillStageSelect() {
  for (const stage of STAGES) {
    stageSelect.append(el("option", { value: stage.key, textContent: stage.label }));
  }
}

// ======================================================
// Small helpers
// ======================================================

// Makes an element. Using textContent (never innerHTML) means
// anything a user typed is shown as text, not run as code.
function el(tag, props = {}) {
  return Object.assign(document.createElement(tag), props);
}

function clientName(clientId) {
  const client = clients.find((c) => c.id === clientId);
  return client ? client.name : "Unknown client";
}

// Today's date as YYYY-MM-DD, using the computer's own time zone
function todayISO() {
  return toISODate(new Date());
}

// A YYYY-MM-DD date plus some days, as YYYY-MM-DD
function addDays(isoDate, days) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return toISODate(new Date(year, month - 1, day + days));
}

// ======================================================
// Client links (change requests and sign-offs)
// ======================================================

// The client link box: a read-only link, Copy link, and Send via my email.
// page: "change.html" or "signoff.html". The token goes after #.
function clientLinkBox({ page, token, id, deal, subject, intro }) {
  const link = new URL(page, window.location.href).href + "#" + token;
  const box = el("div", { className: "change-link" });
  const input = el("input", { id, type: "text", readOnly: true, value: link });
  const message = el("p", { className: "message", role: "status" });

  const copy = el("button", { type: "button", textContent: "Copy link" });
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(link);
      showMessage(message, "Link copied.");
    } catch {
      input.select();
      showMessage(message, "Press Ctrl+C (or Cmd+C) to copy the selected link.");
    }
  });

  // "Send via my email" opens your own email app with everything filled in
  const client = clients.find((c) => c.id === deal.client_id);
  const firstName = client ? client.name.split(" ")[0] : "";
  const body = `Hi ${firstName},\n\n${intro}\n\n${link}\n\nThanks!`;
  const email = el("a", {
    className: "button secondary",
    textContent: "Send via my email",
    href:
      "mailto:" + encodeURIComponent(client && client.email ? client.email : "") +
      "?subject=" + encodeURIComponent(subject) +
      "&body=" + encodeURIComponent(body),
  });

  const actions = el("div", { className: "actions" });
  actions.append(copy, email);
  box.append(el("label", { htmlFor: id, textContent: "Client link" }), input, actions, message);
  return box;
}

// A timestamp as "YYYY-MM-DD at HH:MM", in the computer's own time zone
function toISODateTime(timestamp) {
  const date = new Date(timestamp);
  const pad = (n) => String(n).padStart(2, "0");
  return `${toISODate(date)} at ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toISODate(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function stageLabel(key) {
  const stage = STAGES.find((s) => s.key === key);
  return stage ? stage.label : key;
}

// Disable a form's buttons while we wait for Supabase, so nobody double-clicks
function setFormBusy(form, isBusy) {
  form.querySelectorAll("button").forEach((button) => {
    button.disabled = isBusy;
  });
}

function showMessage(messageEl, text, isError = false) {
  messageEl.textContent = text;
  messageEl.classList.toggle("error", isError);
}

// Turn Supabase's sign-in errors into plain words
function friendlyError(error) {
  const message = error.message || "";
  if (message.includes("Invalid login credentials")) {
    return "That email and password don't match. Try again, or create an account.";
  }
  if (message.toLowerCase().includes("banned")) {
    return "This account has been closed, so you can't sign in.";
  }
  if (message.includes("Email not confirmed")) {
    return "Confirm your email first: open the link we sent you, then sign in.";
  }
  if (message.includes("already registered")) {
    return "There's already an account with that email. Sign in instead.";
  }
  return message || "Something went wrong. Try again.";
}
