// Rivet Clients: your account (#account) and closing it
// Closing calls close_my_account in the database, which blocks sign-in,
// makes everything read-only and deletes it all 30 days later
// (see supabase/13_account_closing.sql).
// Uses things from app.js: db, deals, clients, proposalVersions, el,
// setFormBusy, showMessage, authMessageEl.

const accountEmailEl = document.getElementById("account-email");
const accountRecordsEl = document.getElementById("account-records");
const accountRecordsIntroEl = document.getElementById("account-records-intro");
const closeForm = document.getElementById("close-form");
const closeConfirmInput = document.getElementById("close-confirm");
const closeMessageEl = document.getElementById("close-message");

closeForm.addEventListener("submit", handleCloseAccount);

// Called by showView() in app.js when the address is #account
async function renderAccount() {
  const { data } = await db.auth.getUser();
  accountEmailEl.textContent = data.user ? data.user.email : "";

  // Every deal that has a sent proposal has an agreement record worth saving
  const sentDealIds = new Set(proposalVersions.map((v) => v.deal_id));
  const withRecords = deals.filter((d) => sentDealIds.has(d.id));
  accountRecordsIntroEl.hidden = withRecords.length === 0;
  accountRecordsEl.replaceChildren(...(withRecords.length
    ? withRecords.map((deal) => {
        const client = clients.find((c) => c.id === deal.client_id);
        const li = el("li");
        li.append(el("a", { href: "record.html#" + deal.id, target: "_blank", rel: "noopener",
                            textContent: `${deal.title}${client ? " · " + client.name : ""} (opens in a new tab)` }));
        return li;
      })
    : [el("li", { textContent: "You haven't sent any proposals, so there are no agreement records to save." })]));
}

async function handleCloseAccount(event) {
  event.preventDefault();
  const typed = closeConfirmInput.value.trim().toLowerCase();
  const email = accountEmailEl.textContent.trim().toLowerCase();
  if (!typed || typed !== email) {
    showMessage(closeMessageEl, "Type your email exactly as it's shown above to close your account.", true);
    closeConfirmInput.focus();
    return;
  }

  setFormBusy(closeForm, true);
  const { data, error } = await db.rpc("close_my_account");
  if (error) {
    setFormBusy(closeForm, false);
    showMessage(closeMessageEl, "Couldn't close your account: " + error.message, true);
    return;
  }

  // The database has already signed out every device; this clears this browser
  const deleteOn = String(data).slice(0, 10);
  closeForm.reset();
  setFormBusy(closeForm, false);
  showMessage(closeMessageEl, "");
  await db.auth.signOut({ scope: "local" });
  showMessage(authMessageEl,
    `Your account is closed. Your clients' links show their agreements until ${deleteOn}, then everything is deleted.`);
}
