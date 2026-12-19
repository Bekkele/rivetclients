// Rivet Clients: proposal builder (step 2a)
// Runs the "Proposal" section on a deal's page.
// Uses things from app.js: db, clients, deals, proposals, proposalVersions,
// proposalOpens, loadData, clientName, toISODate, el, money,
// showMessage and setFormBusy.

// ---------- Page elements ----------
const proposalStatusEl = document.getElementById("proposal-status");
const proposalStartEl = document.getElementById("proposal-start");
const proposalNewButton = document.getElementById("proposal-new");
const proposalCopyForm = document.getElementById("proposal-copy-form");
const proposalCopySelect = document.getElementById("proposal-copy-from");
const proposalForm = document.getElementById("proposal-form");
const proposalIntroInput = document.getElementById("proposal-intro");
const proposalRevisionsInput = document.getElementById("proposal-revisions");
const proposalPaymentInput = document.getElementById("proposal-payment");
const deliverableList = document.getElementById("deliverable-list");
const milestoneList = document.getElementById("milestone-list");
const exclusionList = document.getElementById("exclusion-list");
const proposalTotalEl = document.getElementById("proposal-total");
const proposalMessageEl = document.getElementById("proposal-message");
const addDeliverableButton = document.getElementById("add-deliverable");
const addMilestoneButton = document.getElementById("add-milestone");
const addExclusionButton = document.getElementById("add-exclusion");
const proposalSendButton = document.getElementById("proposal-send");
const sendConfirmEl = document.getElementById("send-confirm");
const sendConfirmTitle = document.getElementById("send-confirm-title");
const sendConfirmYes = document.getElementById("send-confirm-yes");
const sendConfirmNo = document.getElementById("send-confirm-no");
const sharePanel = document.getElementById("share-panel");
const shareSentEl = document.getElementById("share-sent");
const shareOpenedEl = document.getElementById("share-opened");
const shareLinkInput = document.getElementById("share-link");
const shareCopyButton = document.getElementById("share-copy");
const shareEmailLink = document.getElementById("share-email");
const shareMessageEl = document.getElementById("share-message");
const shareAcceptedEl = document.getElementById("share-accepted");
const questionsBox = document.getElementById("questions-box");
const questionList = document.getElementById("question-list");
const acceptedNote = document.getElementById("proposal-accepted-note");
document.getElementById("proposal-change-request")
  .addEventListener("click", () => openChangeForm()); // in changes.js

let shownDealId = null;  // the deal whose proposal is on screen
let rowCount = 0;        // gives every row's inputs a unique id, so labels work

// ---------- Buttons ----------
proposalNewButton.addEventListener("click", () => {
  fillEditor(blankProposal());
  showEditor(true, "New draft");
  showMessage(proposalMessageEl, "Not saved yet. Fill it in, then Save draft.");
  proposalIntroInput.focus();
});

proposalCopyForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const source = proposals.find((p) => p.id === proposalCopySelect.value);
  if (!source) return;
  fillEditor(copyOf(source));
  showEditor(true, "New draft");
  const sourceDeal = deals.find((d) => d.id === source.deal_id);
  showMessage(proposalMessageEl,
    `Copied from "${sourceDeal ? sourceDeal.title : "another deal"}". Not saved yet. Change what you need, then Save draft.`);
  proposalIntroInput.focus();
});

addDeliverableButton.addEventListener("click", () => {
  addDeliverableRow();
  focusFirstField(deliverableList.lastElementChild);
});
addMilestoneButton.addEventListener("click", () => {
  addMilestoneRow();
  focusFirstField(milestoneList.lastElementChild);
});
addExclusionButton.addEventListener("click", () => {
  addExclusionRow();
  focusFirstField(exclusionList.lastElementChild);
});

// Live total: recalculate whenever anything in the deliverables changes
deliverableList.addEventListener("input", updateTotal);

proposalForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await saveDraft();
});
proposalSendButton.addEventListener("click", handleSendProposal);
sendConfirmYes.addEventListener("click", confirmSendProposal);
sendConfirmNo.addEventListener("click", () => {
  closeSendConfirm();
  proposalSendButton.focus();
});
shareCopyButton.addEventListener("click", handleCopyLink);

// Select the whole link when the box is focused, ready to copy
shareLinkInput.addEventListener("focus", () => shareLinkInput.select());

// ======================================================
// Showing a deal's proposal
// ======================================================

// Called by showView() in app.js. "force" is true when you open a deal;
// otherwise the editor is left alone so unsaved edits aren't lost.
function showProposal(deal, force) {
  if (!force && deal.id === shownDealId) {
    renderQuestions(deal); // questions can change without touching the editor
    return;
  }
  shownDealId = deal.id;
  showMessage(proposalMessageEl, "");
  closeSendConfirm();

  const proposal = proposals.find((p) => p.deal_id === deal.id);
  if (proposal) {
    fillEditor(proposal);
    showEditor(true, proposal.status === "draft" ? "Draft" : "Sent");
    lockEditor(proposal.status !== "draft");
  } else {
    showEditor(false, "");
    fillCopyOptions(deal);
  }
  renderSharePanel(deal, proposal);
}

// ======================================================
// Sent proposals: the link, opens and the email button
// ======================================================

function renderSharePanel(deal, proposal) {
  showMessage(shareMessageEl, "");
  const latest = proposal
    ? proposalVersions
        .filter((v) => v.proposal_id === proposal.id)
        .sort((a, b) => b.version - a.version)[0]
    : null;

  sharePanel.hidden = !latest;
  acceptedNote.hidden = !(latest && proposalAcceptances.some((a) => a.version_id === latest.id));
  proposalSendButton.hidden = !proposal || proposal.status !== "draft";
  if (!latest) return;

  // Sent and opened
  shareSentEl.textContent = `${toISODate(new Date(latest.sent_at))} (version ${latest.version})`;
  const opens = proposalOpens.filter((o) => o.version_id === latest.id);
  if (opens.length === 0) {
    shareOpenedEl.textContent = "Not opened yet";
  } else {
    const lastOpen = toISODate(new Date(opens[opens.length - 1].opened_at));
    const times = opens.length === 1 ? "1 time" : `${opens.length} times`;
    shareOpenedEl.textContent = `${lastOpen} (opened ${times})`;
  }

  // Accepted: who, their email, and when
  const acceptance = proposalAcceptances.find((a) => a.version_id === latest.id);
  if (acceptance) {
    shareAcceptedEl.textContent =
      `${acceptance.accepted_by_name} (${acceptance.accepted_by_email}) on ${toISODateTime(acceptance.accepted_at)}`;
    proposalStatusEl.textContent = "Accepted";
  } else {
    shareAcceptedEl.textContent = "Not yet";
  }

  renderQuestions(deal);

  // The client's link. The token goes after #, so it's never sent to the web server.
  const link = new URL("client.html", window.location.href).href + "#" + latest.token;
  shareLinkInput.value = link;

  // "Send via my email" opens your own email app with everything filled in
  const client = clients.find((c) => c.id === deal.client_id);
  const firstName = client ? client.name.split(" ")[0] : "";
  const subject = `Proposal: ${deal.title}`;
  const body =
    `Hi ${firstName},\n\n` +
    `Here's my proposal for ${deal.title}. You can read it and accept each part here:\n\n` +
    `${link}\n\n` +
    `Let me know if you have any questions.\n\nThanks!`;
  shareEmailLink.href =
    "mailto:" + encodeURIComponent(client && client.email ? client.email : "") +
    "?subject=" + encodeURIComponent(subject) +
    "&body=" + encodeURIComponent(body);
}

// Questions the client left on the latest sent version, each with
// "Mark as handled" or the date it was handled
function renderQuestions(deal) {
  const proposal = proposals.find((p) => p.deal_id === deal.id);
  const latest = proposal
    ? proposalVersions.filter((v) => v.proposal_id === proposal.id).sort((a, b) => b.version - a.version)[0]
    : null;
  const questions = latest ? proposalQuestions.filter((q) => q.version_id === latest.id) : [];
  questionsBox.hidden = questions.length === 0;
  questionList.replaceChildren();
  for (const q of questions) {
    const item = el("li");
    item.append(
      el("p", { className: "deal-meta", textContent: `${q.name} (${q.email}) · ${toISODateTime(q.asked_at)}` }),
      el("p", { className: "question-text", textContent: q.message })
    );
    // Handled: say when. Not yet: a button (app.js saves it)
    if (q.handled_at) {
      item.append(el("p", { className: "deal-meta", textContent: `Handled ${toISODateTime(q.handled_at)}` }));
    } else {
      const button = el("button", { type: "button", className: "secondary", textContent: "Mark as handled" });
      button.setAttribute("aria-label", `Mark as handled: question from ${q.name}, ${toISODate(new Date(q.asked_at))}`);
      button.addEventListener("click", () => markQuestionsHandled([q.id], shareMessageEl));
      item.append(button);
    }
    questionList.append(item);
  }
}

async function handleSendProposal() {
  // Check required fields first, then save, so what's sent matches the screen
  if (!checkProposalFields()) return;
  const saved = await saveDraft();
  if (!saved) return;

  // Ask on the page, not with a pop-up: some phone browsers block pop-ups silently
  sendConfirmEl.hidden = false;
  proposalSendButton.disabled = true;
  sendConfirmTitle.scrollIntoView({ block: "center" });
  sendConfirmTitle.focus();
}

function closeSendConfirm() {
  sendConfirmEl.hidden = true;
  proposalSendButton.disabled = false;
}

// Phone browsers often don't show the "Please fill out this field" bubble,
// so say which field needs fixing and move to it
function checkProposalFields() {
  const problem = proposalForm.querySelector("input:invalid, textarea:invalid, select:invalid");
  if (!problem) return true;
  const label = (problem.labels && problem.labels[0] && problem.labels[0].textContent.trim()) ||
    problem.getAttribute("aria-label") || "a required field";
  showMessage(proposalMessageEl, `Check “${label}”: ${problem.validationMessage}`, true);
  problem.scrollIntoView({ block: "center" });
  problem.focus();
  return false;
}

async function confirmSendProposal() {
  closeSendConfirm();
  const proposal = proposals.find((p) => p.deal_id === shownDealId);
  setFormBusy(proposalForm, true);
  const { error } = await db.rpc("send_proposal", { p_proposal_id: proposal.id });
  setFormBusy(proposalForm, false);

  if (error) {
    showMessage(proposalMessageEl, "Couldn't send the proposal: " + error.message, true);
    return;
  }

  // Reload everything (the deal's stage has changed too), then redraw this deal
  await loadData();
  const deal = deals.find((d) => d.id === proposal.deal_id);
  showProposal(deal, true);
  showMessage(shareMessageEl, "Sent. Copy the link or email it to your client.");
  shareLinkInput.focus();
}

async function handleCopyLink() {
  try {
    await navigator.clipboard.writeText(shareLinkInput.value);
    showMessage(shareMessageEl, "Link copied.");
  } catch {
    // Some browsers block the clipboard: select the text so it can be copied by hand
    shareLinkInput.focus();
    showMessage(shareMessageEl, "Press Ctrl+C (or Cmd+C) to copy the selected link.");
  }
}

function showEditor(isVisible, statusText) {
  proposalForm.hidden = !isVisible;
  proposalStartEl.hidden = isVisible;
  proposalStatusEl.textContent = statusText;
  proposalStatusEl.hidden = !statusText;
  if (isVisible) lockEditor(false);
}

// Sent proposals are read-only (the database refuses edits too)
function lockEditor(isLocked) {
  proposalForm.querySelectorAll("input, textarea, button").forEach((control) => {
    control.disabled = isLocked;
  });
  if (isLocked) showMessage(proposalMessageEl, "This proposal has been sent, so it can't be edited.");
}

// The "copy a past proposal" dropdown lists every other deal with a proposal
function fillCopyOptions(deal) {
  const others = proposals.filter((p) => p.deal_id !== deal.id);
  proposalCopyForm.hidden = others.length === 0;

  proposalCopySelect.replaceChildren(el("option", { value: "", textContent: "Choose a deal" }));
  for (const proposal of others) {
    const sourceDeal = deals.find((d) => d.id === proposal.deal_id);
    if (!sourceDeal) continue;
    proposalCopySelect.append(el("option", {
      value: proposal.id,
      textContent: `${sourceDeal.title} (${clientName(sourceDeal.client_id)})`,
    }));
  }
}

function blankProposal() {
  return {
    intro: "",
    deliverables: [{ id: newId(), name: "", description: "", price: "" }],
    revision_rounds: 2,
    milestones: [],
    payment_terms: "",
    exclusions: [],
  };
}

// A copy with fresh ids, so the two proposals never share line items
function copyOf(source) {
  return {
    intro: source.intro,
    deliverables: source.deliverables.map((item) => ({ ...item, id: newId() })),
    revision_rounds: source.revision_rounds,
    milestones: source.milestones.map((item) => ({ ...item, id: newId() })),
    payment_terms: source.payment_terms,
    exclusions: source.exclusions.map((item) => ({ ...item, id: newId() })),
  };
}

// ======================================================
// The editor
// ======================================================

function fillEditor(proposal) {
  proposalIntroInput.value = proposal.intro || "";
  proposalRevisionsInput.value = proposal.revision_rounds;
  proposalPaymentInput.value = proposal.payment_terms || "";

  deliverableList.replaceChildren();
  milestoneList.replaceChildren();
  exclusionList.replaceChildren();
  proposal.deliverables.forEach(addDeliverableRow);
  proposal.milestones.forEach(addMilestoneRow);
  proposal.exclusions.forEach(addExclusionRow);
  updateTotal();
}

function addDeliverableRow(item = { id: newId() }) {
  const row = newRow(deliverableList, item.id, "deliverable");
  row.append(
    field("Name", el("input", { type: "text", name: "name", required: true, value: item.name || "" })),
    field("Description", el("textarea", { name: "description", rows: 2, value: item.description || "" }), true),
    field("Price (CAD)", el("input", {
      type: "number", name: "price", min: "0", step: "0.01", inputMode: "decimal",
      required: true, value: item.price ?? "",
    }))
  );
  finishRow(row, deliverableList, addDeliverableButton, "deliverable");
}

function addMilestoneRow(item = { id: newId() }) {
  const row = newRow(milestoneList, item.id, "milestone");
  row.append(
    field("Milestone", el("input", { type: "text", name: "name", required: true, value: item.name || "" })),
    field("Date", el("input", { type: "date", name: "date", required: true, value: item.date || "" }))
  );
  finishRow(row, milestoneList, addMilestoneButton, "milestone");
}

function addExclusionRow(item = { id: newId() }) {
  const row = newRow(exclusionList, item.id, "exclusion");
  row.append(
    field("Not included", el("input", { type: "text", name: "text", required: true, value: item.text || "" }))
  );
  finishRow(row, exclusionList, addExclusionButton, "exclusion");
}

function newRow(list, id, kind) {
  const row = el("li", { className: "row row-" + kind });
  row.dataset.id = id;
  list.append(row);
  return row;
}

// A label and its input, joined by a unique id
function field(labelText, input, isOptional = false) {
  rowCount += 1;
  input.id = "proposal-field-" + rowCount;
  const wrapper = el("div", { className: "field field-" + input.name });
  const label = el("label", { htmlFor: input.id, textContent: labelText });
  if (isOptional) label.append(" ", el("span", { className: "optional", textContent: "(optional)" }));
  wrapper.append(label, input);
  return wrapper;
}

// Adds the Remove button to a row
function finishRow(row, list, addButton, kind) {
  const removeButton = el("button", { type: "button", className: "secondary remove", textContent: "Remove" });
  removeButton.addEventListener("click", () => {
    row.remove();
    numberRows(list, kind);
    updateTotal();
    addButton.focus();   // keep keyboard focus somewhere sensible
  });
  row.append(removeButton);
  numberRows(list, kind);
}

// "Remove deliverable 2" etc., so screen readers know which row a button is for
function numberRows(list, kind) {
  [...list.children].forEach((row, index) => {
    row.querySelector(".remove").setAttribute("aria-label", `Remove ${kind} ${index + 1}`);
  });
}

function focusFirstField(row) {
  row.querySelector("input, textarea").focus();
}

function updateTotal() {
  const total = collectDeliverables().reduce((sum, item) => sum + item.price, 0);
  proposalTotalEl.textContent = money.format(total);
}

// ======================================================
// Reading the editor and saving
// ======================================================

function collectDeliverables() {
  return [...deliverableList.children].map((row) => ({
    id: row.dataset.id,
    name: row.querySelector("[name=name]").value.trim(),
    description: row.querySelector("[name=description]").value.trim(),
    price: Number(row.querySelector("[name=price]").value) || 0,
  }));
}

function collectProposal() {
  return {
    intro: proposalIntroInput.value.trim() || null,
    deliverables: collectDeliverables(),
    revision_rounds: Number(proposalRevisionsInput.value),
    milestones: [...milestoneList.children].map((row) => ({
      id: row.dataset.id,
      name: row.querySelector("[name=name]").value.trim(),
      date: row.querySelector("[name=date]").value,
    })),
    payment_terms: proposalPaymentInput.value.trim() || null,
    exclusions: [...exclusionList.children].map((row) => ({
      id: row.dataset.id,
      text: row.querySelector("[name=text]").value.trim(),
    })),
  };
}

// Saves the editor as a draft. Returns true if it worked.
async function saveDraft() {
  const dealId = shownDealId;
  const existing = proposals.find((p) => p.deal_id === dealId);
  const changes = collectProposal();

  setFormBusy(proposalForm, true);
  const request = existing
    ? db.from("proposals").update(changes).eq("id", existing.id)
    : db.from("proposals").insert({ ...changes, deal_id: dealId });
  const { data, error } = await request.select().single();
  setFormBusy(proposalForm, false);

  if (error) {
    showMessage(proposalMessageEl, "Couldn't save the proposal: " + error.message, true);
    return false;
  }

  proposals = existing
    ? proposals.map((p) => (p.id === data.id ? data : p))
    : [...proposals, data];
  proposalStatusEl.textContent = "Draft";
  proposalSendButton.hidden = false;   // a saved draft can be sent
  showMessage(proposalMessageEl, "Draft saved.");
  return true;
}

function newId() {
  return crypto.randomUUID();
}
