// Rivet Clients: change requests (step 3b)
// Added to deals with a locked scope. Out-of-scope requests get their own
// client link (change.html#TOKEN) where the client approves or declines.
// Uses things from app.js: db, deals, clients, changeRequests, scopeBaselines,
// money, el, toISODateTime, setFormBusy, showMessage, friendlyError, loadData.

const changesSection = document.getElementById("changes-section");
const changesEmpty = document.getElementById("changes-empty");
const changeList = document.getElementById("change-list");
const changeNewButton = document.getElementById("change-new");
const changeForm = document.getElementById("change-form");
const changeFormTitle = document.getElementById("change-form-title");
const changeDescription = document.getElementById("change-description");
const changeCost = document.getElementById("change-cost");
const changeDays = document.getElementById("change-days");
const changeRounds = document.getElementById("change-rounds");
const changeExtras = document.getElementById("change-extras");
const changeMessageEl = document.getElementById("change-message");

let changesDealId = null; // the deal shown in the panel

changeNewButton.addEventListener("click", () => openChangeForm());
document.getElementById("change-cancel").addEventListener("click", closeChangeForm);
changeForm.addEventListener("change", updateScopeChoice);
changeForm.addEventListener("submit", handleSaveChange);

// Approved change requests on a deal (used by scope.js and revisions.js too)
function approvedChanges(dealId) {
  return changeRequests.filter((c) => c.deal_id === dealId && c.status === "approved");
}

// deal is null on a client's page
function showChangeRequests(deal) {
  const hasScope = deal && scopeBaselines.some((b) => b.deal_id === deal.id);
  changesSection.hidden = !hasScope;
  if (!hasScope) return;

  if (changesDealId !== deal.id) {
    changesDealId = deal.id;
    closeChangeForm();
    showMessage(changeMessageEl, "");
  }

  const list = changeRequests.filter((c) => c.deal_id === deal.id);
  changesEmpty.hidden = list.length > 0;
  changeList.replaceChildren();
  list.forEach((cr, i) => changeList.append(changeItem(deal, cr, i + 1)));
}

// One change request in the list
function changeItem(deal, cr, number) {
  const li = el("li", { id: "change-" + cr.id });

  const top = el("span", { className: "item-top" });
  top.append(
    el("strong", { textContent: `Change ${number}` }),
    el("span", { className: "badge " + cr.status, textContent: statusLabel(cr.status) })
  );
  li.append(top, el("p", { className: "change-text", textContent: cr.description }));

  // What it adds (in-scope requests add nothing, and the badge already says so)
  if (!cr.in_scope) {
    const extras = ["Out of scope"];
    extras.push("+" + money.format(cr.extra_cost_cad));
    if (cr.extra_days > 0) extras.push(`+${cr.extra_days} ${cr.extra_days === 1 ? "day" : "days"}`);
    if (cr.extra_revision_rounds > 0) {
      extras.push(`+${cr.extra_revision_rounds} revision ${cr.extra_revision_rounds === 1 ? "round" : "rounds"}`);
    }
    li.append(el("p", { className: "deal-meta", textContent: extras.join(" · ") }));
  }

  // Who answered and when, or the link while waiting
  if (cr.status === "recorded") {
    li.append(el("p", { className: "deal-meta", textContent: `Recorded ${toISODateTime(cr.created_at)}` }));
  } else if (cr.status === "pending") {
    li.append(changeLinkBox(deal, cr));
  } else {
    const verb = cr.status === "approved" ? "Approved" : "Declined";
    li.append(el("p", {
      className: "deal-meta",
      textContent: `${verb} by ${cr.decided_by_name} (${cr.decided_by_email}) on ${toISODateTime(cr.decided_at)}`,
    }));
  }
  return li;
}

function statusLabel(status) {
  return { recorded: "In scope", pending: "Waiting for client", approved: "Approved", declined: "Declined" }[status];
}

// The client link, Copy link and Send via my email, for a pending request
function changeLinkBox(deal, cr) {
  return clientLinkBox({ // in app.js
    page: "change.html",
    token: cr.token,
    id: "change-link-" + cr.id,
    deal,
    subject: `Change request: ${deal.title}`,
    intro: `Here's the change request for ${deal.title}. You can approve or decline it here:`,
  });
}

// ======================================================
// The form
// ======================================================

// prefill: optional { description, rounds } (from the revisions warning)
function openChangeForm(prefill = {}) {
  showTab("changes", false); // in deal.js: the form lives in the Changes tab
  changeForm.reset();
  changeDescription.value = prefill.description || "";
  changeRounds.value = prefill.rounds || 0;
  updateScopeChoice();
  changeForm.hidden = false;
  changeNewButton.hidden = true;
  showMessage(changeMessageEl, "");
  changeFormTitle.scrollIntoView({ block: "start" });
  changeDescription.focus();
}

function closeChangeForm() {
  changeForm.reset();
  changeForm.hidden = true;
  changeNewButton.hidden = false;
}

function isInScope() {
  return changeForm.elements.in_scope.value === "yes";
}

// In scope means no extra cost, days or rounds
function updateScopeChoice() {
  const inScope = isInScope();
  for (const input of [changeCost, changeDays, changeRounds]) {
    input.disabled = inScope;
    if (inScope) input.value = 0;
  }
  changeExtras.hidden = inScope;
}

async function handleSaveChange(event) {
  event.preventDefault();
  if (!changeForm.reportValidity()) return;

  const inScope = isInScope();
  const dealId = changesDealId;
  setFormBusy(changeForm, true);
  const { data: newId, error } = await db.rpc("create_change_request", {
    p_deal_id: dealId,
    p_description: changeDescription.value.trim(),
    p_in_scope: inScope,
    p_extra_cost_cad: Number(changeCost.value),
    p_extra_days: Number(changeDays.value),
    p_extra_revision_rounds: Number(changeRounds.value),
  });
  setFormBusy(changeForm, false);

  if (error) {
    showMessage(changeMessageEl, "Couldn't save the change request: " + friendlyError(error), true);
    return;
  }

  closeChangeForm();
  await loadData(); // redraws the deal page
  showMessage(changeMessageEl, inScope
    ? "Change request recorded as in scope."
    : "Change request saved. Send the client its link to approve or decline.");
  // Move focus to the new request (its link, if it has one)
  const item = document.getElementById("change-" + newId);
  if (item) (item.querySelector("input") || changeNewButton).focus();
}
