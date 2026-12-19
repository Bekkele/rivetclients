// Rivet Clients: agreement record (step 3d)
// Opens from a deal's "Export agreement record" button as record.html#<deal id>.
// Uses the freelancer's own sign-in, so row-level security only lets them
// read their own deals. Clients have no way to open this page.

const SUPABASE_URL = "https://keowfosmhguodrtgnabl.supabase.co";
const SUPABASE_KEY = "sb_publishable_xYc_wLN0KgcZ07xVtuz6Jw_cbjySV9s"; // publishable key only

const statusEl = document.getElementById("status");
const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });
const pad = (n) => String(n).padStart(2, "0");

document.getElementById("print").addEventListener("click", () => window.print());

const dealId = window.location.hash.slice(1);
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
loadRecord();

async function loadRecord() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) {
    statusEl.textContent = "Sign in to Rivet Clients first, then export the record from the deal page.";
    return;
  }
  if (!/^[0-9a-f-]{36}$/.test(dealId)) {
    statusEl.textContent = "This address is missing its deal. Open the record from the deal page.";
    return;
  }

  const { data: deal } = await db.from("deals").select("*").eq("id", dealId).maybeSingle();
  const { data: baseline } = await db.from("scope_baselines").select("*").eq("deal_id", dealId).maybeSingle();
  // RLS hides other freelancers' deals, so "not found" and "not yours" look the same
  if (!deal) {
    statusEl.textContent = "We couldn't find this deal in your account. Check you're signed in to the right account, then open the record from the deal page.";
    return;
  }
  if (!baseline) {
    statusEl.textContent = "There's no accepted scope for this deal yet, so there's no agreement record.";
    return;
  }

  const { data: versions } = await db.from("proposal_versions")
    .select("id, deal_id, version, total_cad, sent_at, content").eq("deal_id", dealId).order("version");
  const versionIds = versions.map((v) => v.id);

  const results = await Promise.all([
    db.from("proposal_opens").select("version_id, opened_at").in("version_id", versionIds).order("opened_at"),
    db.from("proposal_acceptances").select("*").in("version_id", versionIds),
    db.from("proposal_questions").select("*").in("version_id", versionIds).order("asked_at"),
    db.from("revisions").select("*").eq("deal_id", dealId).order("done_on"),
    db.from("change_requests").select("*").eq("deal_id", dealId).order("created_at"),
    db.from("signoffs").select("*").eq("deal_id", dealId).order("created_at"),
  ]);
  if (results.some((r) => r.error)) {
    statusEl.textContent = "Something went wrong loading the record. Please try again.";
    return;
  }
  const [opens, acceptances, questions, revisions, changeRequests, signoffs] = results.map((r) => r.data);

  const version = versions.find((v) => v.id === baseline.version_id);
  const acceptance = acceptances.find((a) => a.id === baseline.acceptance_id);

  showScope(version, acceptance);
  showChanges(version, changeRequests, revisions);
  showSignoffs(signoffs);
  fillHistoryList(document.getElementById("r-history"), dealHistory(
    { versions, opens, acceptances, questions, revisions, changeRequests, signoffs }, dealId));

  document.title = `Agreement record: ${version.content.deal_title}`;
  statusEl.hidden = true;
  document.getElementById("record").hidden = false;
}

function showScope(version, acceptance) {
  const c = version.content;
  setText("r-title", c.deal_title);
  setText("r-client", c.client_name);
  setText("r-freelancer", c.from_email);
  setText("r-made", dateTime(new Date()));
  setText("r-accepted",
    `Version ${version.version}, sent ${dateTime(version.sent_at)}. ` +
    `Accepted by ${acceptance.accepted_by_name} (${acceptance.accepted_by_email}) on ${dateTime(acceptance.accepted_at)}. ` +
    `The client ticked every item below.`);
  setText("r-intro", c.intro || "");

  const body = document.getElementById("r-deliverables");
  for (const d of c.deliverables) {
    const row = document.createElement("tr");
    const name = document.createElement("td");
    const strong = document.createElement("strong");
    strong.textContent = d.name;
    name.append(strong);
    if (d.description) {
      const desc = document.createElement("div");
      desc.className = "record-desc";
      desc.textContent = d.description;
      name.append(desc);
    }
    row.append(name, cell(money.format(d.price), "num"));
    body.append(row);
  }
  setText("r-total", money.format(version.total_cad));

  const r = c.revision_rounds;
  setText("r-revisions", r === 0 ? "No revision rounds" : r === 1 ? "1 round of revisions" : `${r} rounds of revisions`);

  fillList("r-milestones", "r-timeline-box", c.milestones.map((m) => `${m.date}: ${m.name}`));
  setText("r-payment", c.payment_terms || "");
  document.getElementById("r-payment-box").hidden = !c.payment_terms;
  fillList("r-exclusions", "r-exclusions-box", c.exclusions.map((x) => x.text));
}

function showChanges(version, changeRequests, revisions) {
  const approved = changeRequests.filter((cr) => cr.status === "approved");
  document.getElementById("r-no-changes").hidden = approved.length > 0;
  document.getElementById("r-changes-table").hidden = approved.length === 0;

  const body = document.getElementById("r-changes");
  for (const cr of approved) {
    const row = document.createElement("tr");
    const what = cr.description +
      (cr.extra_revision_rounds > 0
        ? ` (+${cr.extra_revision_rounds} revision ${cr.extra_revision_rounds === 1 ? "round" : "rounds"})` : "");
    row.append(
      cell(what),
      cell(money.format(cr.extra_cost_cad), "num"),
      cell(String(cr.extra_days), "num"),
      cell(`${cr.decided_by_name} (${cr.decided_by_email}), ${dateTime(cr.decided_at)}`)
    );
    body.append(row);
  }

  const extraCost = approved.reduce((sum, cr) => sum + Number(cr.extra_cost_cad), 0);
  const extraDays = approved.reduce((sum, cr) => sum + cr.extra_days, 0);
  const extraRounds = approved.reduce((sum, cr) => sum + cr.extra_revision_rounds, 0);

  setText("r-current-total", extraCost > 0
    ? `${money.format(Number(version.total_cad) + extraCost)} (${money.format(version.total_cad)} + ${money.format(extraCost)} in changes)`
    : money.format(version.total_cad));

  const lastDate = version.content.milestones.map((m) => m.date).sort().pop();
  if (!lastDate) setText("r-end-date", "No timeline");
  else if (extraDays === 0) setText("r-end-date", lastDate);
  else setText("r-end-date", `${addDays(lastDate, extraDays)} (was ${lastDate}, +${extraDays} days)`);

  const included = version.content.revision_rounds + extraRounds;
  setText("r-rounds-used", `${revisions.length} of ${included}`);
}

function showSignoffs(signoffs) {
  const answered = signoffs.filter((s) => s.status !== "pending");
  document.getElementById("r-no-signoffs").hidden = answered.length > 0;
  const list = document.getElementById("r-signoffs");
  for (const s of answered) {
    const li = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = s.kind === "final" ? "Final delivery" : `Milestone: ${s.milestone_name}`;
    const verdict = s.status === "approved" ? "Approved" : "Changes requested";
    li.append(
      title,
      line(`${verdict} by ${s.decided_by_name} (${s.decided_by_email}) on ${dateTime(s.decided_at)}`),
      line(`Work reviewed: ${s.work_url}`)
    );
    if (s.response_note) li.append(line(`Client's note: “${s.response_note}”`));
    list.append(li);
  }
}

// ---------- Small helpers (textContent only, so nothing can run as code) ----------
function setText(id, text) {
  document.getElementById(id).textContent = text;
}
function cell(text, className = "") {
  const td = document.createElement("td");
  td.textContent = text;
  if (className) td.className = className;
  return td;
}
function line(text) {
  const p = document.createElement("div");
  p.textContent = text;
  return p;
}
function fillList(listId, boxId, texts) {
  document.getElementById(boxId).hidden = texts.length === 0;
  const list = document.getElementById(listId);
  for (const t of texts) {
    const li = document.createElement("li");
    li.textContent = t;
    list.append(li);
  }
}
function dateOnly(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function dateTime(ts) {
  const d = new Date(ts);
  return `${dateOnly(d)} at ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
// "2027-01-31" plus 5 days → "2027-02-05" (works in local time, like app.js)
function addDays(isoDate, days) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return dateOnly(new Date(y, m - 1, d + days));
}
