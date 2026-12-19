// Rivet Clients: Activity section on the deal page (step 3d)
// Uses dealHistory and fillHistoryList from history.js, and the data loaded in app.js.

const activitySection = document.getElementById("activity-section");
const activityList = document.getElementById("activity-list");
const activityEmpty = document.getElementById("activity-empty");
const exportLink = document.getElementById("activity-export");

// deal is null on a client's page
function showActivity(deal) {
  activitySection.hidden = !deal;
  if (!deal) {
    exportLink.hidden = true; // the export link sits in the summary panel, outside this section
    return;
  }

  const events = dealHistory({
    versions: proposalVersions,
    opens: proposalOpens,
    acceptances: proposalAcceptances,
    questions: proposalQuestions,
    revisions,
    changeRequests,
    signoffs,
  }, deal.id);

  activityEmpty.hidden = events.length > 0;
  fillHistoryList(activityList, events);

  // The agreement record needs an accepted scope
  const hasScope = scopeBaselines.some((b) => b.deal_id === deal.id);
  exportLink.hidden = !hasScope;
  exportLink.href = "record.html#" + deal.id;
}
