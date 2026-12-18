// Rivet Clients: locked scope baseline (step 2d)
// Shows what the client accepted on the deal's page. Read only: the database
// refuses any edit or delete of a baseline.
// Uses things from app.js: scopeBaselines, proposalVersions, proposalAcceptances,
// money, el, toISODateTime.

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

  const rounds = c.revision_rounds;
  document.getElementById("scope-revisions").textContent =
    rounds === 0 ? "No revision rounds" : rounds === 1 ? "1 round of revisions" : `${rounds} rounds of revisions`;

  fillScopeList("scope-milestones", "scope-timeline-box", c.milestones, (item) => {
    const top = el("span", { className: "item-top" });
    top.append(el("span", { textContent: item.name }), el("strong", { textContent: item.date }));
    return [top];
  });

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
