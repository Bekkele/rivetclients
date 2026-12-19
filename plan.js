// Rivet Clients: the Plan tab's timeline (redesign step 2)
// The locked scope's milestones in date order, then the final delivery.
// Each step shows its sign-offs, and the revision rounds logged up to its date.
// Nothing here saves anything: the buttons open the existing sign-off and
// revision forms.
// Uses things from app.js: signoffs, revisions, el, toISODate, showMessage;
// scopeContent and signoffItem/openSignoffForm (signoffs.js);
// dealFacts and showTab (deal.js).

const planSection = document.getElementById("plan-section");
const planList = document.getElementById("plan-list");
const planMessage = document.getElementById("plan-message");

// deal is null on a client's page
function showPlan(deal) {
  const content = deal ? scopeContent(deal.id) : null;
  planSection.hidden = !content;
  if (!content) return;

  const dealSignoffs = signoffs.filter((s) => s.deal_id === deal.id);
  const dealRevisions = revisions.filter((r) => r.deal_id === deal.id);
  const facts = dealFacts(deal); // deal.js: endDate includes approved extra days

  // The steps: each milestone, then the final delivery
  const steps = [...content.milestones]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((m) => ({
      what: m.id,
      name: m.name,
      date: m.date,
      signoffs: dealSignoffs.filter((s) => s.kind === "milestone" && s.milestone_id === m.id),
    }));
  steps.push({
    what: "final",
    name: "Final delivery",
    date: facts.endDate,
    signoffs: dealSignoffs.filter((s) => s.kind === "final"),
  });

  // A revision round sits on the first step dated on or after it (or the final step)
  dealRevisions.forEach((r, i) => {
    const step = steps.find((st) => st.what !== "final" && st.date >= r.done_on) || steps[steps.length - 1];
    (step.rounds ||= []).push({ number: i + 1, ...r });
  });

  // Done = approved. The first step that isn't done is "now".
  // Once the final delivery is approved, nothing is "now": any milestone
  // left unapproved is shown as not signed off, with no buttons.
  for (const step of steps) step.done = step.signoffs.some((s) => s.status === "approved");
  const finished = steps[steps.length - 1].done;
  for (const step of steps) step.skipped = finished && !step.done;
  const current = finished ? null : steps.find((st) => !st.done);

  planList.replaceChildren(...steps.map((step) => planStep(deal, step, step === current)));
}

function planStep(deal, step, isCurrent) {
  const state = step.done ? "done" : step.skipped ? "skipped" : isCurrent ? "now" : "next";
  const li = el("li", { className: "plan-step " + state });
  if (isCurrent) li.setAttribute("aria-current", "step");

  // Heading line: name, date and a word for its state (never colour alone)
  const head = el("div", { className: "plan-head" });
  const stateText = { done: "Signed off", skipped: "Not signed off", now: "Now", next: "Coming up" }[state];
  head.append(
    el("h3", { textContent: step.name }),
    el("span", { className: "plan-date", textContent: step.date ? (step.what === "final" ? "Ends " : "Due ") + step.date : "" }),
    el("span", { className: "plan-state", textContent: stateText })
  );
  li.append(head);

  // Revision rounds logged during this step
  if (step.rounds) {
    const list = el("ul", { className: "plain-list plan-rounds" });
    for (const r of step.rounds) {
      list.append(el("li", { textContent: `Revision round ${r.number} · ${r.done_on}${r.note ? " · " + r.note : ""}` }));
    }
    li.append(list);
  }

  // Sign-offs for this step, oldest first (the same cards as before, from signoffs.js)
  if (step.signoffs.length) {
    const list = el("ul", { className: "plain-list change-list plan-signoffs" });
    for (const s of step.signoffs) list.append(signoffItem(deal, s));
    li.append(list);
  }

  // Actions, unless it's done or already waiting on the client
  const waiting = step.signoffs.some((s) => s.status === "pending");
  if (!step.done && !step.skipped && !waiting) {
    const actions = el("div", { className: "actions" });
    const request = el("button", {
      type: "button",
      className: isCurrent ? "" : "secondary",
      textContent: step.what === "final" ? "Request final sign-off" : "Request sign-off",
    });
    request.addEventListener("click", () => openSignoffForm(step.what)); // signoffs.js
    actions.append(request);

    if (isCurrent) {
      const log = el("button", { type: "button", className: "secondary", textContent: "Log revision round" });
      log.addEventListener("click", goToRevisionForm);
      actions.append(log);
    }
    li.append(actions);
  }
  return li;
}

// The revision form (or, if every round is used, the button to ask for more)
function goToRevisionForm() {
  const form = document.getElementById("revision-form");
  const target = form.hidden
    ? document.getElementById("revisions-change-request")
    : document.getElementById("revision-date");
  target.scrollIntoView({ block: "center" });
  target.focus();
}
