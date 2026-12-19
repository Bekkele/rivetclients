// Rivet Clients: the "account closed" note on the client pages
// Used by client.html, change.html and signoff.html. If the sender has
// closed their account, the page still shows the agreement (read-only)
// with the date it will be deleted, so the client can save a copy.
// The database already refuses any answer on a closed account
// (supabase/13_account_closing.sql); this hides the buttons that would try.
// Uses db and token from the page's own script.

async function showIfAccountClosed(articleEl) {
  const { data, error } = await db.rpc("get_closure_by_token", { p_token: token });
  if (error || !data || data.length === 0) return;

  const closedOn = String(data[0].closed_at).slice(0, 10);
  const deleteOn = String(data[0].delete_after).slice(0, 10);
  document.body.classList.add("account-closed"); // hides the answer forms (client-ui.css)

  const note = document.createElement("section");
  note.className = "rv-closed";
  note.setAttribute("aria-labelledby", "closed-title");
  note.tabIndex = -1;

  const title = Object.assign(document.createElement("h2"), {
    id: "closed-title",
    textContent: "This agreement is closed",
  });
  // Dates sit in their own spans so they never break across two lines
  const date = (iso) => Object.assign(document.createElement("span"), { className: "nowrap", textContent: iso });
  const text = document.createElement("p");
  text.append(
    "The sender closed their Rivet Clients account on ", date(closedOn),
    ", so nothing here can be answered or changed. This page will be deleted on ", date(deleteOn),
    ". Save a copy before then.");
  const button = Object.assign(document.createElement("button"), {
    type: "button",
    className: "secondary",
    textContent: "Print or save as PDF",
  });
  button.addEventListener("click", () => window.print());

  note.append(title, text, button);
  articleEl.querySelector("header").after(note);
}
