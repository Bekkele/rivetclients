// Rivet Clients: client view (no login)
// The link looks like client.html#<token>. Everything after # stays in the
// browser and is never sent to the web server.

// Same Supabase settings as app.js (publishable key only).
const SUPABASE_URL = "https://keowfosmhguodrtgnabl.supabase.co";
const SUPABASE_KEY = "sb_publishable_xYc_wLN0KgcZ07xVtuz6Jw_cbjySV9s"; // sb_publishable_…

const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });

const statusEl = document.getElementById("status");
const proposalEl = document.getElementById("proposal");
const token = window.location.hash.slice(1);

const NOT_FOUND =
  "We couldn't find this proposal. The link may be incomplete or mistyped. " +
  "Ask the person who sent it for a new link.";

if (!token) {
  statusEl.textContent = "This link is missing its code. Ask the person who sent it for a new link.";
} else {
  loadProposal();
}

// If the code after # is changed in the address bar, load the page again
window.addEventListener("hashchange", () => window.location.reload());

async function loadProposal() {
  const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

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

  // Deliverables
  const deliverables = document.getElementById("p-deliverables");
  for (const item of p.deliverables) {
    const li = el("li", { className: "item" });
    const top = el("div", { className: "item-top" });
    top.append(el("strong", { textContent: item.name }), el("span", { textContent: money.format(item.price) }));
    li.append(top);
    if (item.description) li.append(el("p", { className: "meta", textContent: item.description }));
    deliverables.append(li);
  }
  setText("p-total", money.format(p.total_cad));

  // Revisions
  const rounds = p.revision_rounds;
  setText("p-revisions",
    rounds === 0 ? "No revision rounds are included." :
    rounds === 1 ? "1 round of revisions is included." :
    `${rounds} rounds of revisions are included.`);

  // Timeline
  fillList("p-milestones", "timeline-section", p.milestones, (item) => {
    const li = el("li", { className: "item item-top" });
    li.append(el("span", { textContent: item.name }), el("strong", { textContent: item.date }));
    return li;
  });

  // Payment terms
  setText("p-payment", p.payment_terms || "");
  document.getElementById("payment-section").hidden = !p.payment_terms;

  // Exclusions
  fillList("p-exclusions", "exclusions-section", p.exclusions, (item) =>
    el("li", { className: "item", textContent: item.text }));

  // Be upfront about open tracking
  setText("p-tracking", `${p.from_email} can see when this page is opened.`);

  statusEl.hidden = true;
  proposalEl.hidden = false;
}

// ---------- Small helpers ----------

// Fills a list, or hides its whole section if there's nothing in it
function fillList(listId, sectionId, items, makeItem) {
  document.getElementById(sectionId).hidden = items.length === 0;
  const list = document.getElementById(listId);
  for (const item of items) list.append(makeItem(item));
}

// textContent (never innerHTML) so nothing in the proposal can run as code
function setText(id, text) {
  document.getElementById(id).textContent = text;
}

function el(tag, props = {}) {
  return Object.assign(document.createElement(tag), props);
}

// A timestamp as YYYY-MM-DD in the reader's own time zone
function isoDate(timestamp) {
  const d = new Date(timestamp);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
