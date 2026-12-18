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

const homeView = document.getElementById("home-view");
const dealView = document.getElementById("deal-view");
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
        history.replaceState(null, "", window.location.pathname);
      }
      // Move keyboard focus to the new screen's heading (not on first load)
      if (wasSignedIn !== null) {
        const screen = isSignedIn ? homeView : signedOutEl;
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

  // The address after # decides which view shows: the board, or one deal
  window.addEventListener("hashchange", () => showView(true));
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
  userEmailEl.textContent = session ? session.user.email : "";
}

// ======================================================
// Loading data
// ======================================================

async function loadData() {
  showMessage(loadMessageEl, "Loading your deals…");

  // Row-level security makes sure these only return this freelancer's rows
  const [clientsResult, dealsResult] = await Promise.all([
    db.from("clients").select("*").order("name"),
    db.from("deals").select("*").order("created_at"),
  ]);

  const error = clientsResult.error || dealsResult.error;
  if (error) {
    showMessage(loadMessageEl, "Couldn't load your data: " + error.message, true);
    return;
  }

  clients = clientsResult.data;
  deals = dealsResult.data;
  showMessage(loadMessageEl, "");
  renderClients();
  renderBoard();
  showView(false);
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
      el("h2", { id: headingId, textContent: `${stage.label} (${stageDeals.length})` })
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
    item.append(el("strong", { textContent: client.name }));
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
// Deal page
// ======================================================

// Shows the board, or one deal if the address ends in #deal/<id>
function showView(moveFocus) {
  const match = window.location.hash.match(/^#deal\/(.+)$/);
  const deal = match ? deals.find((d) => d.id === match[1]) : null;

  homeView.hidden = Boolean(deal);
  dealView.hidden = !deal;
  showMessage(stageMessageEl, "");

  if (deal) {
    document.getElementById("deal-heading").textContent = deal.title;
    document.getElementById("deal-client-name").textContent = clientName(deal.client_id);
    document.getElementById("deal-value-text").textContent = money.format(deal.value_cad);
    stageSelect.value = deal.stage;
    stageForm.dataset.dealId = deal.id;
  }

  if (moveFocus) {
    (deal ? dealView : homeView).querySelector("h1").focus();
  }
}

async function handleSaveStage(event) {
  event.preventDefault();
  const dealId = stageForm.dataset.dealId;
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

  // Swap in the updated deal and redraw the board
  deals = deals.map((d) => (d.id === dealId ? data : d));
  renderBoard();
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
  if (message.includes("Email not confirmed")) {
    return "Confirm your email first: open the link we sent you, then sign in.";
  }
  if (message.includes("already registered")) {
    return "There's already an account with that email. Sign in instead.";
  }
  return message || "Something went wrong. Try again.";
}
