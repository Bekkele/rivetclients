// Rivet Clients: the Today home screen (redesign step 3)
// Everything here is worked out from data app.js already loaded. Nothing new
// is saved, except the follow-up buttons (Done, Push back a week) in app.js.
// Uses things from app.js: deals, clients, signoffs, money, el, todayISO,
// followUpItems, showMessage; and dealFacts, nextStep (deal.js).

const todayTitle = document.getElementById("today-title");
const todaySummary = document.getElementById("today-summary");
const yourMoveList = document.getElementById("your-move-list");
const waitingList = document.getElementById("waiting-list");
const waitingMessage = document.getElementById("waiting-message");
const pipelineList = document.getElementById("pipeline-list");
const comingUpList = document.getElementById("coming-up-list");

// Closed deals don't need anything from you
const OPEN_STAGES = ["lead", "proposal_sent", "accepted", "in_progress", "delivered"];

function renderToday() {
  const hour = new Date().getHours();
  todayTitle.textContent = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const openDeals = deals.filter((d) => OPEN_STAGES.includes(d.stage));
  const yourMove = [];
  const waiting = [];

  // Each deal's "what's happening now" (the same sentence as on its page)
  for (const deal of openDeals) {
    const next = nextStep(deal, dealFacts(deal)); // deal.js
    if (next.tone === "you") yourMove.push(dealRow(deal, next));
    if (next.tone === "waiting") waiting.push(dealRow(deal, next));
  }
  yourMove.push(...followUpItems()); // app.js: follow-ups due today or earlier

  fillList(yourMoveList, yourMove, "Nothing needs you right now.");
  fillList(waitingList, waiting, "You're not waiting on anyone.");

  // One sentence for the day
  const things = `${yourMove.length} ${yourMove.length === 1 ? "thing" : "things"} to do`;
  const people = `${waiting.length} ${waiting.length === 1 ? "client" : "clients"}`;
  todaySummary.textContent =
    yourMove.length && waiting.length ? `You have ${things} and ${people} to hear back from.`
    : yourMove.length ? `You have ${things}.`
    : waiting.length ? `Nothing needs you right now. You're waiting on ${people}.`
    : "Nothing needs you right now.";

  renderPipeline(openDeals);
  renderComingUp(openDeals);
}

function fillList(list, items, emptyText) {
  list.replaceChildren(...items);
  if (items.length === 0) list.append(el("li", { className: "empty", textContent: emptyText }));
}

// One deal in "Your move" or "Waiting on clients": its title, the sentence,
// and a Copy link button when there's a client link to resend
function dealRow(deal, next) {
  const item = el("li", { className: "today-item" });
  const text = el("div");
  text.append(
    el("a", { href: "#deal/" + deal.id, textContent: deal.title }),
    " · " + clientName(deal.client_id),
    el("span", { className: "deal-meta", textContent: next.text })
  );
  item.append(text);

  // Questions: mark them as handled right here
  const handled = next.actions.find((a) => a.handled);
  if (handled) {
    const button = el("button", { type: "button", className: "secondary", textContent: "Mark as handled" });
    button.setAttribute("aria-label", `Mark as handled: ${deal.title}`);
    button.addEventListener("click", () => markQuestionsHandled(handled.handled, followUpMessageEl)); // app.js
    const actions = el("div", { className: "actions" });
    actions.append(button);
    item.append(actions);
  }

  const copy = next.actions.find((a) => a.copy);
  if (copy) {
    const button = el("button", { type: "button", className: "secondary", textContent: "Copy link" });
    button.setAttribute("aria-label", `Copy link: ${deal.title}`);
    button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(copy.copy);
        showMessage(waitingMessage, `Copied the link for "${deal.title}".`);
      } catch {
        showMessage(waitingMessage, "Couldn't copy. Open the deal to copy the link.", true);
      }
    });
    const actions = el("div", { className: "actions" });
    actions.append(button);
    item.append(actions);
  }
  return item;
}

// Totals by stage, using the same total as each deal's page
function renderPipeline(openDeals) {
  const groups = [
    { label: "Leads", stages: ["lead"] },
    { label: "Proposals out", stages: ["proposal_sent"] },
    { label: "In progress", stages: ["accepted", "in_progress"] },
    { label: "Delivered", stages: ["delivered"] },
  ];
  pipelineList.replaceChildren();
  for (const group of groups) {
    const inGroup = openDeals.filter((d) => group.stages.includes(d.stage));
    const total = inGroup.reduce((sum, d) => sum + dealFacts(d).total, 0);
    const dd = el("dd");
    dd.append(el("strong", { textContent: money.format(total) }), el("span", { className: "deal-meta", textContent: dealCount(inGroup.length) }));
    pipelineList.append(el("dt", { textContent: group.label }), dd);
  }
}

function dealCount(n) {
  return n === 1 ? "1 deal" : `${n} deals`;
}

// The next milestones not yet signed off, across all deals with a locked scope
function renderComingUp(openDeals) {
  const today = todayISO();
  const upcoming = [];
  for (const deal of openDeals) {
    const facts = dealFacts(deal);
    if (!facts.hasScope) continue;
    const approved = new Set(signoffs
      .filter((s) => s.deal_id === deal.id && s.status === "approved")
      .map((s) => s.kind === "final" ? "final" : s.milestone_id));
    if (approved.has("final")) continue; // delivered: nothing coming up
    for (const m of facts.content.milestones) {
      if (!approved.has(m.id)) upcoming.push({ deal, name: m.name, date: m.date });
    }
  }
  upcoming.sort((a, b) => a.date.localeCompare(b.date));

  const items = upcoming.slice(0, 5).map((u) => {
    const item = el("li");
    const late = u.date < today;
    item.append(
      el("a", { href: "#deal/" + u.deal.id, textContent: `${u.deal.title} · ${u.name}` }),
      el("span", { className: "deal-meta" + (late ? " late" : ""), textContent: late ? `Was due ${u.date}` : u.date })
    );
    return item;
  });
  fillList(comingUpList, items, "No milestones coming up.");
}
