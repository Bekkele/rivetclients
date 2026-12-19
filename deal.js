// Rivet Clients: the deal page frame (redesign step 1)
// The header (client, stage, total and one sentence saying what's happening),
// the tabs, and the summary panel on the right. The parts inside the tabs are
// still drawn by proposal.js, scope.js, revisions.js, signoffs.js, changes.js
// and activity.js.
// Uses things from app.js: deals, clients, proposals, proposalVersions,
// proposalOpens, proposalAcceptances, proposalQuestions, scopeBaselines,
// revisions, changeRequests, signoffs, money, el, clientName, stageLabel,
// todayISO, addDays, toISODate, showMessage.
// And: approvedChanges (changes.js), includedRounds (revisions.js).

const dealSub = document.getElementById("deal-sub");
const dealNext = document.getElementById("deal-next");
const dealNextText = document.getElementById("deal-next-text");
const dealNextActions = document.getElementById("deal-next-actions");
const dealNextMessage = document.getElementById("deal-next-message");
const dealTabs = document.getElementById("deal-tabs");
const tabButtons = [...dealTabs.querySelectorAll('[role="tab"]')];
const sideFacts = document.getElementById("side-facts");

let shellDealId = null;   // the deal the tabs were set up for
let currentTab = null;    // the tab showing now

dealTabs.addEventListener("click", (event) => {
  const tab = event.target.closest('[role="tab"]');
  if (tab) showTab(tab.dataset.tab);
});
dealTabs.addEventListener("keydown", handleTabKeys);

// Called by showView() in app.js. deal is null on a client's page.
function showDealShell(deal) {
  const isDeal = Boolean(deal);
  dealSub.hidden = !isDeal;
  dealTabs.hidden = !isDeal;
  sideFacts.hidden = !isDeal;
  if (!isDeal) {
    dealNext.hidden = true;
    shellDealId = null;
    // A client page has no tabs: hide every panel
    tabButtons.forEach((b) => { document.getElementById(b.getAttribute("aria-controls")).hidden = true; });
    return;
  }

  const facts = dealFacts(deal);
  renderSub(deal, facts);
  renderNext(deal, facts);
  renderSideFacts(facts);

  // Plan and Changes only make sense once the scope is locked
  document.getElementById("tab-plan").hidden = !facts.hasScope;
  document.getElementById("tab-changes").hidden = !facts.hasScope;
  const changeCount = changeRequests.filter((c) => c.deal_id === deal.id).length;
  document.getElementById("tab-changes-count").textContent = changeCount ? String(changeCount) : "";

  // A newly opened deal starts on the tab that matters for its stage
  if (shellDealId !== deal.id || !isTabAvailable(currentTab)) {
    shellDealId = deal.id;
    showMessage(dealNextMessage, "");
    showTab(facts.hasScope ? "plan" : "proposal", false);
  } else {
    showTab(currentTab, false);
  }
}

// ======================================================
// Facts about a deal, worked out from the data already loaded
// ======================================================

function dealFacts(deal) {
  const proposal = proposals.find((p) => p.deal_id === deal.id);
  const latest = proposal
    ? proposalVersions.filter((v) => v.proposal_id === proposal.id).sort((a, b) => b.version - a.version)[0]
    : null;
  const acceptance = latest && proposalAcceptances.find((a) => a.version_id === latest.id);
  const baseline = scopeBaselines.find((b) => b.deal_id === deal.id);
  const scopeVersion = baseline && proposalVersions.find((v) => v.id === baseline.version_id);

  const facts = {
    proposal,
    latest,
    acceptance,
    hasScope: Boolean(scopeVersion),
    content: scopeVersion ? scopeVersion.content : null,
    client: clients.find((c) => c.id === deal.client_id),
  };

  if (scopeVersion) {
    const approved = approvedChanges(deal.id); // changes.js
    facts.agreedTotal = Number(scopeVersion.total_cad);
    facts.extraCost = approved.reduce((sum, cr) => sum + Number(cr.extra_cost_cad), 0);
    facts.total = facts.agreedTotal + facts.extraCost;
    const extraDays = approved.reduce((sum, cr) => sum + cr.extra_days, 0);
    const lastDate = facts.content.milestones.map((m) => m.date).sort().pop();
    facts.endDate = lastDate ? (extraDays ? addDays(lastDate, extraDays) : lastDate) : null;
    facts.roundsIncluded = includedRounds(deal.id); // revisions.js
    facts.roundsUsed = revisions.filter((r) => r.deal_id === deal.id).length;
  } else {
    facts.total = latest ? Number(latest.total_cad) : Number(deal.value_cad);
  }
  return facts;
}

// ======================================================
// Header: client · stage · total
// ======================================================

function renderSub(deal, facts) {
  const clientLink = el("a", { href: "#client/" + deal.client_id, textContent: clientName(deal.client_id) });
  const stage = el("span", { className: "stage-pill stage-" + deal.stage, textContent: stageLabel(deal.stage) });
  dealSub.replaceChildren(clientLink, " · ", stage, " · ", money.format(facts.total));
}

// ======================================================
// "What's happening now": one plain sentence and the matching action
// ======================================================

function renderNext(deal, facts) {
  const next = nextStep(deal, facts);
  dealNext.hidden = !next;
  if (!next) return;
  dealNextText.textContent = next.text;
  dealNext.className = "deal-next " + (next.tone || "");
  dealNextActions.replaceChildren(...next.actions.map(makeAction));
}

function nextStep(deal, facts) {
  const who = facts.client ? facts.client.name : "The client";

  // No proposal yet, or still a draft
  if (!facts.proposal) {
    return {
      text: "No proposal yet. Start one when you're ready to send it.",
      actions: [{ label: "Start a proposal", tab: "proposal", focus: "proposal-new" }],
    };
  }
  if (!facts.latest) {
    return {
      text: "The proposal is a draft. Send it to the client when it's ready.",
      actions: [{ label: "Open the draft", tab: "proposal", focus: "proposal-intro" }],
    };
  }

  // Sent, waiting for the client to accept
  if (!facts.acceptance) {
    // Questions you haven't marked as handled yet
    const questions = proposalQuestions.filter((q) => q.version_id === facts.latest.id && !q.handled_at);
    if (questions.length) {
      const last = questions[questions.length - 1];
      const when = toISODate(new Date(last.asked_at));
      const one = questions.length === 1;
      return {
        tone: "you",
        text: one
          ? `${last.name} asked a question on ${when}. Reply by email, then mark it as handled.`
          : `${last.name} asked ${questions.length} questions (latest on ${when}). Reply by email, then mark them as handled.`,
        actions: [
          { label: one ? "Read the question" : "Read the questions", tab: "proposal", focus: "questions-box" },
          { label: "Mark as handled", handled: questions.map((q) => q.id) },
        ],
      };
    }
    const opens = proposalOpens.filter((o) => o.version_id === facts.latest.id).length;
    const seen = opens === 0 ? "Not opened yet." : `Opened ${opens === 1 ? "once" : opens + " times"}.`;
    return {
      tone: "waiting",
      text: `Waiting on ${who} to accept the proposal. Sent ${ago(facts.latest.sent_at)}. ${seen}`,
      actions: [
        { label: "Copy proposal link", copy: linkTo("client.html", facts.latest.token) },
        { label: "View proposal", tab: "proposal" },
      ],
    };
  }

  // Scope is locked: look at sign-offs and change requests
  const dealSignoffs = signoffs.filter((s) => s.deal_id === deal.id);
  const finalApproved = dealSignoffs.find((s) => s.kind === "final" && s.status === "approved");
  if (finalApproved) {
    return {
      tone: "done",
      text: `Delivered. ${finalApproved.decided_by_name} approved the final delivery on ${toISODate(new Date(finalApproved.decided_at))}.`,
      actions: [],
    };
  }

  const pendingSignoff = dealSignoffs.find((s) => s.status === "pending");
  if (pendingSignoff) {
    return {
      tone: "waiting",
      text: `Waiting on ${who} to sign off ${signoffName(pendingSignoff)}. Sent ${ago(pendingSignoff.created_at)}.`,
      actions: [
        { label: "Copy sign-off link", copy: linkTo("signoff.html", pendingSignoff.token) },
        { label: "View sign-offs", tab: "plan", focus: "plan-section" },
      ],
    };
  }

  const pendingChange = changeRequests.find((c) => c.deal_id === deal.id && c.status === "pending");
  if (pendingChange) {
    return {
      tone: "waiting",
      text: `Waiting on ${who} to answer a change request. Sent ${ago(pendingChange.created_at)}.`,
      actions: [
        { label: "Copy change link", copy: linkTo("change.html", pendingChange.token) },
        { label: "View changes", tab: "changes" },
      ],
    };
  }

  // The latest answered sign-off asked for changes
  const lastAnswered = dealSignoffs.filter((s) => s.status !== "pending").at(-1);
  if (lastAnswered && lastAnswered.status === "changes_requested") {
    return {
      tone: "you",
      text: `${lastAnswered.decided_by_name} asked for changes on ${signoffName(lastAnswered)}. Make them, then request a new sign-off.`,
      actions: [{ label: "See what they asked", tab: "plan", focus: "plan-section" }],
    };
  }

  // Otherwise: the next milestone that hasn't been approved
  const approvedIds = new Set(dealSignoffs.filter((s) => s.status === "approved").map((s) => s.milestone_id));
  const upcoming = [...facts.content.milestones]
    .sort((a, b) => a.date.localeCompare(b.date))
    .find((m) => !approvedIds.has(m.id));
  if (upcoming) {
    return {
      text: `Next up: ${upcoming.name}, due ${upcoming.date}. Request a sign-off when it's ready.`,
      actions: [{ label: "Request sign-off", signoff: upcoming.id }],
    };
  }
  return {
    text: "Every milestone is signed off. Request the final delivery sign-off when you're done.",
    actions: [{ label: "Request final sign-off", signoff: "final" }],
  };
}

function signoffName(s) {
  return s.kind === "final" ? "the final delivery" : `“${s.milestone_name}”`;
}

// "today", "1 day ago", "12 days ago"
function ago(timestamp) {
  const days = Math.round((new Date(todayISO()) - new Date(toISODate(new Date(timestamp)))) / 86400000);
  return days <= 0 ? "today" : days === 1 ? "1 day ago" : `${days} days ago`;
}

function linkTo(page, token) {
  return new URL(page, window.location.href).href + "#" + token;
}

// A button for the "what's happening now" bar: copy a link, open the sign-off form, or go to a tab
function makeAction(action, index) {
  const button = el("button", {
    type: "button",
    className: index === 0 ? "" : "secondary",
    textContent: action.label,
  });
  button.addEventListener("click", async () => {
    if (action.copy) {
      try {
        await navigator.clipboard.writeText(action.copy);
        showMessage(dealNextMessage, "Link copied.");
      } catch {
        showMessage(dealNextMessage, "Couldn't copy. The link is also in the tab below.");
      }
      return;
    }
    if (action.handled) {
      markQuestionsHandled(action.handled, dealNextMessage); // app.js
      return;
    }
    if (action.signoff) {
      openSignoffForm(action.signoff); // signoffs.js: opens the form with this step picked
      return;
    }
    showTab(action.tab, false);
    const target = action.focus && document.getElementById(action.focus);
    if (target && !target.hidden) {
      target.scrollIntoView({ block: "center" });
      if (target.matches("button, input, textarea, select")) target.focus();
    } else {
      document.getElementById("tab-" + action.tab).focus();
    }
  });
  return button;
}

// ======================================================
// Summary panel: total, end date, revisions
// ======================================================

function renderSideFacts(facts) {
  sideFacts.replaceChildren();
  const add = (label, value, extra) => {
    const dd = el("dd");
    dd.append(el("span", { className: "side-value", textContent: value }));
    if (extra) dd.append(extra);
    sideFacts.append(el("dt", { textContent: label }), dd);
  };

  if (facts.hasScope) {
    const breakdown = facts.extraCost
      ? el("span", { className: "side-note", textContent: `${money.format(facts.agreedTotal)} agreed + ${money.format(facts.extraCost)} in changes` })
      : el("span", { className: "side-note", textContent: "As agreed" });
    add("Total", money.format(facts.total), breakdown);
    if (facts.endDate) add("Ends", facts.endDate);

    const { roundsUsed: used, roundsIncluded: included } = facts;
    const meter = el("span", { className: "side-meter" });
    const fill = el("span");
    fill.style.width = included ? Math.min(100, (used / included) * 100) + "%" : "100%";
    meter.append(fill);
    add("Revisions", `${used} of ${included} used`, meter);
  } else {
    add(facts.latest ? "Proposal total" : "Deal value", money.format(facts.total));
  }
}

// ======================================================
// Tabs
// ======================================================

function isTabAvailable(name) {
  const button = name && document.getElementById("tab-" + name);
  return Boolean(button && !button.hidden);
}

// Show one tab's panel and hide the others. Also used by changes.js.
function showTab(name, moveFocus = true) {
  if (!isTabAvailable(name)) name = "proposal";
  currentTab = name;
  for (const button of tabButtons) {
    const selected = button.dataset.tab === name;
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
    document.getElementById(button.getAttribute("aria-controls")).hidden = !selected;
  }
  if (moveFocus) document.getElementById("tab-" + name).focus();
}

// Left and right arrows move between tabs, Home and End jump to the ends
function handleTabKeys(event) {
  const visible = tabButtons.filter((b) => !b.hidden);
  const index = visible.indexOf(document.activeElement);
  if (index === -1) return;
  let next = null;
  if (event.key === "ArrowRight") next = visible[(index + 1) % visible.length];
  if (event.key === "ArrowLeft") next = visible[(index - 1 + visible.length) % visible.length];
  if (event.key === "Home") next = visible[0];
  if (event.key === "End") next = visible[visible.length - 1];
  if (next) {
    event.preventDefault();
    showTab(next.dataset.tab);
  }
}
