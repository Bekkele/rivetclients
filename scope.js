// Rivet Clients: locked scope baseline (step 2d)
// Shows what the client accepted on the deal's page. Read only: the database
// refuses any edit or delete of a baseline.
// Uses things from app.js: scopeBaselines, proposalVersions, proposalAcceptances,
// money, el, toISODateTime, addDays; and approvedChanges from changes.js.

const scopeSection = document.getElementById("scope-section");

// deal is null on a client's page
function showScope(deal) {
  const baseline = deal && scopeBaselines.find((b) => b.deal_id === deal.id);
  const version = baseline && proposalVersions.find((v) => v.id === baseline.version_id);
  const acceptance = baseline && proposalAcceptances.find((a) => a.id === baseline.acceptance_id);

  scopeSection.hidden = !(version && acceptance);
  if (scopeSection.hidden) return;

  const c = version.content;
  document.getElementById("scope-summary").textContent =
    `Accepted by ${acceptance.accepted_by_name} (${acceptance.accepted_by_email}) ` +
    `on ${toISODateTime(acceptance.accepted_at)} · Version ${version.version}`;

  // Deliverables: name, price, description
  fillScopeList("scope-deliverables", null, c.deliverables, (item) => {
    const top = el("span", { className: "item-top" });
    top.append(el("strong", { textContent: item.name }), el("span", { textContent: money.format(item.price) }));
    const parts = [top];
    if (item.description) parts.push(el("span", { className: "deal-meta", textContent: item.description }));
    return parts;
  });
  document.getElementById("scope-total").textContent = money.format(version.total_cad);

  // Approved change requests add cost, days and revision rounds (changes.js)
  const approved = approvedChanges(deal.id);
  const extraCost = approved.reduce((sum, cr) => sum + Number(cr.extra_cost_cad), 0);
  const extraDays = approved.reduce((sum, cr) => sum + cr.extra_days, 0);
  const extraRounds = approved.reduce((sum, cr) => sum + cr.extra_revision_rounds, 0);

  const currentTotalEl = document.getElementById("scope-current-total");
  currentTotalEl.hidden = approved.length === 0;
  currentTotalEl.textContent =
    `With approved changes: ${money.format(Number(version.total_cad) + extraCost)} ` +
    `(+${money.format(extraCost)})`;

  const rounds = c.revision_rounds;
  let roundsText =
    rounds === 0 ? "No revision rounds" : rounds === 1 ? "1 round of revisions" : `${rounds} rounds of revisions`;
  if (extraRounds > 0) roundsText += `, plus ${extraRounds} from approved changes`;
  document.getElementById("scope-revisions").textContent = roundsText;

  fillScopeList("scope-milestones", "scope-timeline-box", c.milestones, (item) => {
    const top = el("span", { className: "item-top" });
    top.append(el("span", { textContent: item.name }), el("strong", { textContent: item.date }));
    return [top];
  });

  // End date: the latest milestone, pushed back by approved extra days
  const endEl = document.getElementById("scope-end-date");
  const lastDate = c.milestones.map((m) => m.date).sort().pop();
  if (!lastDate) {
    endEl.textContent = "";
  } else if (extraDays === 0) {
    endEl.textContent = `End date: ${lastDate}`;
  } else {
    const newEnd = addDays(lastDate, extraDays);
    endEl.textContent =
      `End date: ${newEnd} (was ${lastDate}, +${extraDays} ${extraDays === 1 ? "day" : "days"} from approved changes)`;
  }

  fillScopeList("scope-exclusions", "scope-exclusions-box", c.exclusions, (item) =>
    [el("span", { textContent: item.text })]);

  document.getElementById("scope-payment").textContent = c.payment_terms || "";
  document.getElementById("scope-payment-box").hidden = !c.payment_terms;
}

function fillScopeList(listId, boxId, items, makeParts) {
  if (boxId) document.getElementById(boxId).hidden = items.length === 0;
  const list = document.getElementById(listId);
  list.replaceChildren();
  for (const item of items) {
    const li = el("li");
    li.append(...makeParts(item));
    list.append(li);
  }
}
