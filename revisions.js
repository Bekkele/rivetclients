// Rivet Clients: revision tracker (step 3a)
// Counts revision rounds logged on a deal against the rounds included in its
// locked scope. Shown only on deals with an accepted proposal.
// Uses things from app.js: db, revisions, scopeBaselines, proposalVersions,
// el, todayISO, setFormBusy, showMessage, friendlyError.
// And from changes.js: approvedChanges, openChangeForm.

const revisionsSection = document.getElementById("revisions-section");
const revisionsCountEl = document.getElementById("revisions-count");
const revisionList = document.getElementById("revision-list");
const revisionForm = document.getElementById("revision-form");
const revisionDateInput = document.getElementById("revision-date");
const revisionNoteInput = document.getElementById("revision-note");
const revisionsWarning = document.getElementById("revisions-warning");
const revisionsWarningText = document.getElementById("revisions-warning-text");
const revisionMessageEl = document.getElementById("revision-message");

let revisionsDealId = null; // the deal shown in the panel

revisionForm.addEventListener("submit", handleLogRevision);
document.getElementById("revisions-change-request").addEventListener("click", () => {
  openChangeForm({ description: "One more round of revisions", rounds: 1 }); // in changes.js
});

// Rounds included in the deal's accepted scope, or null if there's no scope yet
function includedRounds(dealId) {
  const baseline = scopeBaselines.find((b) => b.deal_id === dealId);
  const version = baseline && proposalVersions.find((v) => v.id === baseline.version_id);
  if (!version) return null;
  // Approved change requests can add rounds (changes.js)
  const extra = approvedChanges(dealId).reduce((sum, cr) => sum + cr.extra_revision_rounds, 0);
  return version.content.revision_rounds + extra;
}

// deal is null on a client's page
function showRevisions(deal) {
  const included = deal ? includedRounds(deal.id) : null;
  revisionsSection.hidden = included === null;
  if (included === null) return;

  if (revisionsDealId !== deal.id) {
    revisionsDealId = deal.id;
    revisionForm.reset();
    showMessage(revisionMessageEl, "");
  }
  revisionDateInput.value = revisionDateInput.value || todayISO();

  const logged = revisions.filter((r) => r.deal_id === deal.id);
  const used = logged.length;
  revisionsCountEl.textContent = `${used} of ${included} included ${included === 1 ? "round" : "rounds"} used`;

  revisionList.replaceChildren();
  logged.forEach((r, i) => {
    const li = el("li");
    const top = el("span", { className: "item-top" });
    top.append(el("strong", { textContent: `Round ${i + 1}` }), el("span", { textContent: r.done_on }));
    li.append(top);
    if (r.note) li.append(el("span", { className: "deal-meta", textContent: r.note }));
    revisionList.append(li);
  });

  // Rounds left: show the form. All used: show the warning instead.
  const allUsed = used >= included;
  revisionForm.hidden = allUsed;
  revisionsWarning.hidden = !allUsed;
  if (allUsed) {
    revisionsWarningText.textContent = included === 0
      ? "No revision rounds are included in this scope. Any revision needs a change request."
      : `All ${included} included ${included === 1 ? "round is" : "rounds are"} used. More revisions need a change request.`;
  }
}

async function handleLogRevision(event) {
  event.preventDefault();
  if (!revisionForm.reportValidity()) return;

  const dealId = revisionsDealId;
  setFormBusy(revisionForm, true);
  const { data, error } = await db
    .from("revisions")
    .insert({
      deal_id: dealId,
      done_on: revisionDateInput.value,
      note: revisionNoteInput.value.trim() || null,
    })
    .select()
    .single();
  setFormBusy(revisionForm, false);

  if (error) {
    showMessage(revisionMessageEl, "Couldn't log the revision: " + friendlyError(error), true);
    return;
  }

  revisions.push(data);
  revisionForm.reset();
  showRevisions(deals.find((d) => d.id === dealId));
  showMessage(revisionMessageEl, `Round logged for ${data.done_on}.`);
  // Keep keyboard focus on the panel: the form may have just been hidden
  (revisionForm.hidden ? document.getElementById("revisions-change-request") : revisionDateInput).focus();
}
