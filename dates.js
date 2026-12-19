// Rivet Clients: keep dates on one line on the client pages
// Phones can break a date like 2026-12-18 at its hyphens ("2026-12-" / "18").
// This wraps every YYYY-MM-DD date in <span class="nowrap"> (client-ui.css),
// including text the page adds later (banners, answers), so no page script
// needs to change. Used by client.html, change.html and signoff.html.

const DATE_PATTERN = /\d{4}-\d{2}-\d{2}/g; // for finding every date in a text
const HAS_DATE = /\d{4}-\d{2}-\d{2}/;      // for a yes/no check (no "g": it keeps no position)

function keepDatesTogether(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.parentElement.closest(".nowrap, script, style, input, textarea") || !HAS_DATE.test(node.nodeValue)
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  const textNodes = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode);

  for (const node of textNodes) {
    const parts = [];
    let last = 0;
    for (const match of node.nodeValue.matchAll(DATE_PATTERN)) {
      parts.push(node.nodeValue.slice(last, match.index));
      parts.push(Object.assign(document.createElement("span"), { className: "nowrap", textContent: match[0] }));
      last = match.index + match[0].length;
    }
    parts.push(node.nodeValue.slice(last));
    node.replaceWith(...parts);
  }
}

// Run now, and again whenever the page adds or changes text
keepDatesTogether(document.body);
new MutationObserver(() => keepDatesTogether(document.body))
  .observe(document.body, { childList: true, subtree: true, characterData: true });
