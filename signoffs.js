// Rivet Clients: milestone and final sign-off (step 3c)
// Ask the client to sign off a milestone or the final delivery, with a link
// to the work. The client answers from signoff.html#TOKEN. Approving the final
// delivery moves the deal to Delivered (done in the database).
// Uses things from app.js: db, signoffs, scopeBaselines, proposalVersions,
// el, toISODateTime, clientLinkBox, setFormBusy, showMessage, friendlyError, loadData.

const signoffsSection = document.getElementById("signoffs-section");
const signoffForm = document.getElementById("signoff-form");
const signoffFormTitle = document.getElementById("signoff-form-title");
const signoffWhat = document.getElementById("signoff-what");
const signoffUrl = document.getElementById("signoff-url");
const signoffNote = document.getElementById("signoff-note");
const signoffMessageEl = document.getElementById("signoff-message");

let signoffsDealId = null; // the deal shown in the panel

document.getElementById("signoff-cancel").addEventListener("click", closeSignoffForm);
signoffForm.addEventListener("submit", handleSaveSignoff);

// The locked scope's content for a deal, or null
function scopeContent(dealId) {
  const baseline = scopeBaselines.find((b) => b.deal_id === dealId);
  const version = baseline && proposalVersions.find((v) => v.id === baseline.version_id);
  return version ? version.content : null;
}

// deal is null on a client's page
function showSignoffs(deal) {
  const content = deal ? scopeContent(deal.id) : null;
  // The form's box shows only while it's open (the timeline's buttons open it)
  signoffsSection.hidden = !content || signoffForm.hidden;
  if (!content) return;

  if (signoffsDealId !== deal.id) {
    signoffsDealId = deal.id;
    closeSignoffForm();
    showMessage(signoffMessageEl, "");
    // "What to sign off": the final delivery, then each milestone in the scope
    signoffWhat.replaceChildren(el("option", { value: "final", textContent: "Final delivery" }));
    for (const m of content.milestones) {
      signoffWhat.append(el("option", { value: m.id, textContent: `Milestone: ${m.name} (${m.date})` }));
    }
  }

  // Each sign-off is drawn on its milestone in the timeline (plan.js uses signoffItem)
}

function signoffTitle(s) {
  return s.kind === "final" ? "Final delivery" : `Milestone: ${s.milestone_name}`;
}

// One sign-off in the list
function signoffItem(deal, s) {
  const li = el("li", { id: "signoff-" + s.id });
  const labels = { pending: "Waiting for client", approved: "Approved", changes_requested: "Changes requested" };
  const badgeClass = { pending: "pending", approved: "approved", changes_requested: "declined" };

  const top = el("span", { className: "item-top" });
  top.append(
    el("strong", { textContent: signoffTitle(s) }),
    el("span", { className: "badge " + badgeClass[s.status], textContent: labels[s.status] })
  );
  li.append(top);

  // The work link opens in a new tab. The database only allows http(s) links.
  const work = el("p", { className: "deal-meta" });
  work.append(
    "Work: ",
    el("a", { href: s.work_url, textContent: s.work_url, target: "_blank", rel: "noopener noreferrer" })
  );
  li.append(work);
  if (s.note) li.append(el("p", { className: "change-text", textContent: s.note }));
  li.append(el("p", { className: "deal-meta", textContent: `Requested ${toISODateTime(s.created_at)}` }));

  if (s.status === "pending") {
    li.append(clientLinkBox({ // in app.js
      page: "signoff.html",
      token: s.token,
      id: "signoff-link-" + s.id,
      deal,
      subject: `Sign-off: ${signoffTitle(s)} for ${deal.title}`,
      intro: `${signoffTitle(s)} for ${deal.title} is ready for your sign-off. ` +
        `You can review it and approve it or ask for changes here:`,
    }));
  } else {
    const verb = s.status === "approved" ? "Approved" : "Changes requested";
    li.append(el("p", {
      className: "deal-meta",
      textContent: `${verb} by ${s.decided_by_name} (${s.decided_by_email}) on ${toISODateTime(s.decided_at)}`,
    }));
    if (s.response_note) {
      li.append(el("p", { className: "change-text", textContent: `“${s.response_note}”` }));
    }
  }
  return li;
}

// ======================================================
// The form
// ======================================================

// what: optional milestone id or "final", to pick it in the form (from the timeline)
function openSignoffForm(what) {
  showTab("plan", false); // in deal.js
  signoffForm.reset();
  if (what) signoffWhat.value = what;
  signoffForm.hidden = false;
  signoffsSection.hidden = false;
  showMessage(signoffMessageEl, "");
  signoffFormTitle.scrollIntoView({ block: "start" });
  signoffWhat.focus();
}

function closeSignoffForm() {
  signoffForm.reset();
  signoffForm.hidden = true;
  signoffsSection.hidden = true;
}

async function handleSaveSignoff(event) {
  event.preventDefault();
  if (!signoffForm.reportValidity()) return;

  // The url field accepts other kinds of address too: only allow web links
  const url = signoffUrl.value.trim();
  if (!/^https?:\/\//i.test(url)) {
    showMessage(signoffMessageEl, "The link must start with https:// or http://.", true);
    signoffUrl.focus();
    return;
  }

  const isFinal = signoffWhat.value === "final";
  setFormBusy(signoffForm, true);
  const { data: newId, error } = await db.rpc("create_signoff", {
    p_deal_id: signoffsDealId,
    p_kind: isFinal ? "final" : "milestone",
    p_milestone_id: isFinal ? null : signoffWhat.value,
    p_work_url: url,
    p_note: signoffNote.value.trim(),
  });
  setFormBusy(signoffForm, false);

  if (error) {
    showMessage(signoffMessageEl, "Couldn't save the sign-off request: " + friendlyError(error), true);
    return;
  }

  closeSignoffForm();
  await loadData(); // redraws the deal page
  showMessage(planMessage, "Sign-off request saved. Send the client its link."); // plan.js
  const item = document.getElementById("signoff-" + newId);
  if (item) item.querySelector("input").focus();
}
