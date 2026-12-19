// Rivet Clients: edit a deal's or a client's details
// The "Edit details" box in the summary panel. Saves straight to the deals or
// clients table: row-level security only lets you change your own rows, and
// the database refuses a blank title or name and a negative value.
// Sent proposals keep the details they were sent with (they're frozen copies).
// Uses things from app.js: db, deals, clients, proposalVersions, el,
// setFormBusy, showMessage, renderAll, showView.

const editBox = document.getElementById("edit-box");
const editMessage = document.getElementById("edit-message");
const dealEditForm = document.getElementById("deal-edit-form");
const editDealTitle = document.getElementById("edit-deal-title");
const editDealClient = document.getElementById("edit-deal-client");
const editDealClientHint = document.getElementById("edit-deal-client-hint");
const editDealValue = document.getElementById("edit-deal-value");
const clientEditForm = document.getElementById("client-edit-form");
const editClientName = document.getElementById("edit-client-name");
const editClientCompany = document.getElementById("edit-client-company");
const editClientEmail = document.getElementById("edit-client-email");
const editClientNotes = document.getElementById("edit-client-notes");

let editShown = null; // "deal/<id>" or "client/<id>" shown in the forms

dealEditForm.addEventListener("submit", saveDealEdits);
clientEditForm.addEventListener("submit", saveClientEdits);

// Called by showView() in app.js. Refills the forms only when you open a
// different deal or client, so other saves don't wipe what you're typing.
function showEditForms(kind, row) {
  const key = kind + "/" + row.id;
  dealEditForm.hidden = kind !== "deal";
  clientEditForm.hidden = kind !== "client";
  if (key === editShown) return;
  editShown = key;
  editBox.open = false;
  showMessage(editMessage, "");

  if (kind === "deal") {
    editDealTitle.value = row.title;
    editDealValue.value = row.value_cad;
    editDealClient.replaceChildren(...clients.map((c) =>
      el("option", { value: c.id, textContent: c.company ? `${c.name} (${c.company})` : c.name })));
    editDealClient.value = row.client_id;
    // Once a proposal is sent, its link and record belong to this client
    const sent = proposalVersions.some((v) => v.deal_id === row.id);
    editDealClient.disabled = sent;
    editDealClientHint.hidden = !sent;
  } else {
    editClientName.value = row.name;
    editClientCompany.value = row.company || "";
    editClientEmail.value = row.email || "";
    editClientNotes.value = row.notes || "";
  }
}

async function saveDealEdits(event) {
  event.preventDefault();
  const id = editShown.split("/")[1];
  const title = editDealTitle.value.trim();
  const value = editDealValue.value;

  // Name the problem in plain words (the browser's own bubbles are easy to miss)
  if (!title) return editProblem("Add a title.", editDealTitle);
  if (value === "" || !editDealValue.checkValidity()) {
    return editProblem("Enter a value of $0 or more, like 4500 or 4500.50.", editDealValue);
  }

  const changes = { title, value_cad: Number(value) };
  if (!editDealClient.disabled) changes.client_id = editDealClient.value;

  setFormBusy(dealEditForm, true);
  const { data, error } = await db.from("deals").update(changes).eq("id", id).select().single();
  setFormBusy(dealEditForm, false);
  if (error) return editProblem("Couldn't save the details: " + error.message);

  deals = deals.map((d) => (d.id === id ? data : d));
  finishEdit("Details saved.");
}

async function saveClientEdits(event) {
  event.preventDefault();
  const id = editShown.split("/")[1];
  const name = editClientName.value.trim();
  const email = editClientEmail.value.trim();

  if (!name) return editProblem("Add the client's name.", editClientName);
  if (email && !editClientEmail.checkValidity()) {
    return editProblem("That email doesn't look right. Check it, or leave it blank.", editClientEmail);
  }

  setFormBusy(clientEditForm, true);
  const { data, error } = await db.from("clients").update({
    name,
    company: editClientCompany.value.trim() || null,
    email: email || null,
    notes: editClientNotes.value.trim() || null,
  }).eq("id", id).select().single();
  setFormBusy(clientEditForm, false);
  if (error) return editProblem("Couldn't save the details: " + error.message);

  clients = clients.map((c) => (c.id === id ? data : c)).sort((a, b) => a.name.localeCompare(b.name));
  finishEdit("Details saved.");
}

function editProblem(text, field) {
  showMessage(editMessage, text, true);
  if (field) field.focus();
}

// Redraw everything with the new details, close the box and say so
function finishEdit(text) {
  editShown = null; // refill the forms from the saved row
  renderAll();
  showView(false);
  showMessage(editMessage, text);
  editBox.querySelector("summary").focus();
}
