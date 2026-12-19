// Rivet Clients: a deal's activity history (step 3d)
// Used by both the deal page (index.html) and the agreement record (record.html).
// It only reads records that already exist; nothing here is saved.

// Turns a deal's records into a list of events, oldest first.
// data: { versions, opens, acceptances, questions, revisions, changeRequests, signoffs }
// Each event: { when (text to show), sortKey, text, who (or "") }
function dealHistory(data, dealId) {
  const pad = (n) => String(n).padStart(2, "0");
  const dateOnly = (ts) => {
    const d = new Date(ts);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const dateTime = (ts) => {
    const d = new Date(ts);
    return `${dateOnly(ts)} at ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  // Local time of day, for sorting, e.g. "21:05:09.123"
  const clock = (ts) => {
    const d = new Date(ts);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, "0")}`;
  };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const cad = (n) => new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(n);
  const person = (name, email) => `${name} (${email})`;

  const events = [];
  // Everything sorts by local date and time. A revision round only has a day,
  // so it uses the time it was logged to fall in the right place on that day.
  const add = (ts, text, who = "") =>
    events.push({ when: dateTime(ts), sortKey: `${dateOnly(ts)} ${clock(ts)}`, text, who });
  const addDay = (day, loggedAt, text, who = "") =>
    events.push({ when: day, sortKey: `${day} ${clock(loggedAt)}`, text, who });

  const versions = data.versions.filter((v) => v.deal_id === dealId);
  for (const v of versions) {
    add(v.sent_at, `Proposal version ${v.version} sent (${cad(v.total_cad)})`, "You");

    // Opens: one line per version, with the count
    const opens = data.opens.filter((o) => o.version_id === v.id);
    if (opens.length > 0) {
      const times = opens.length === 1 ? "once" : `${opens.length} times`;
      add(opens[0].opened_at, `Client opened proposal version ${v.version} (${times}, first time shown)`);
    }

    for (const q of data.questions.filter((x) => x.version_id === v.id)) {
      add(q.asked_at, `Question on version ${v.version}: “${q.message}”`, person(q.name, q.email));
    }

    const a = data.acceptances.find((x) => x.version_id === v.id);
    if (a) {
      add(a.accepted_at, `Proposal version ${v.version} accepted. Scope locked.`,
        person(a.accepted_by_name, a.accepted_by_email));
    }
  }

  for (const r of data.revisions.filter((x) => x.deal_id === dealId)) {
    addDay(r.done_on, r.created_at, "Revision round" + (r.note ? `: ${r.note}` : ""), "You");
  }

  for (const cr of data.changeRequests.filter((x) => x.deal_id === dealId)) {
    const extras = cr.in_scope
      ? "in scope"
      : `out of scope, +${cad(cr.extra_cost_cad)}` +
        (cr.extra_days > 0 ? `, +${plural(cr.extra_days, "day", "days")}` : "") +
        (cr.extra_revision_rounds > 0
          ? `, +${plural(cr.extra_revision_rounds, "revision round", "revision rounds")}` : "");
    add(cr.created_at, `Change request added: ${cr.description} (${extras})`, "You");
    if (cr.status === "approved" || cr.status === "declined") {
      add(cr.decided_at, `Change request ${cr.status}: ${cr.description}`,
        person(cr.decided_by_name, cr.decided_by_email));
    }
  }

  for (const s of data.signoffs.filter((x) => x.deal_id === dealId)) {
    const what = s.kind === "final" ? "final delivery" : `milestone “${s.milestone_name}”`;
    add(s.created_at, `Sign-off requested for ${what}`, "You");
    if (s.status === "approved") {
      add(s.decided_at, `Sign-off approved for ${what}`, person(s.decided_by_name, s.decided_by_email));
    } else if (s.status === "changes_requested") {
      add(s.decided_at, `Changes requested on ${what}: “${s.response_note}”`,
        person(s.decided_by_name, s.decided_by_email));
    }
  }

  return events.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
}

// Fills a list element with the events
function fillHistoryList(listEl, events) {
  listEl.replaceChildren();
  for (const e of events) {
    const li = document.createElement("li");
    const time = document.createElement("span");
    time.className = "history-when";
    time.textContent = e.when;
    const text = document.createElement("span");
    text.className = "history-text";
    text.textContent = e.text;
    li.append(time, text);
    if (e.who) {
      const who = document.createElement("span");
      who.className = "history-who";
      who.textContent = `By ${e.who}`;
      li.append(who);
    }
    listEl.append(li);
  }
}
