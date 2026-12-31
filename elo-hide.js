(globalThis.LichessFigurensetsWhenAllowed ?? (start => start()))(() => {
(() => {
  const containersSelector = ".player, .ruser, .mini-game__player, .user-link, .puzzle__side__user, .advice-summary__player, .game-info, .puzzle__session, .round__app .result-wrap";
  const parenRatingPattern = /^\s*\(\d{3,4}\??\)\s*$/;
  const bareRatingPattern = /^\s*\d{3,4}\??\s*$/;
  const diffTextPattern = /^\s*[+−±-]\d{1,3}\s*$/;
  const zeroDiffPattern = /^\s*±0\s*$/;
  const strongRatingPattern = /^\d{3,4}\??$/;
  let settings;
  let observer;
  const hiddenTextNodes = new Map();
  const hiddenInfosRows = new Map();
  const hiddenTitles = new Map();

  function isActive() {
    return Boolean(settings?.enabled && settings?.hideEloRatings
      && !document.documentElement?.hasAttribute?.("data-lfs-disabled"));
  }

  function textMatches(text) {
    return parenRatingPattern.test(text) || bareRatingPattern.test(text)
      || diffTextPattern.test(text) || zeroDiffPattern.test(text);
  }

  function isInsideLink(node) {
    let parent = node.parentElement ?? node.parentNode;
    while (parent && parent.nodeType !== 1) parent = parent.parentNode;
    return Boolean(parent?.closest?.("a, .user-link"));
  }

  function scrubTextNode(node) {
    const text = node.textContent;
    if (!text || !textMatches(text)) return;
    if (!parenRatingPattern.test(text) && !diffTextPattern.test(text)
      && !zeroDiffPattern.test(text) && isInsideLink(node)) return;
    if (parenRatingPattern.test(text) && !isInsideLink(node)) return;
    if (!hiddenTextNodes.has(node)) hiddenTextNodes.set(node, text);
    node.textContent = "";
  }

  function walk(element) {
    const children = element.childNodes;
    if (!children) return;
    for (let index = 0; index < children.length; index += 1) {
      const child = children[index];
      if (!child) continue;
      if (child.nodeType === 3) {
        scrubTextNode(child);
      } else if (child.nodeType === 1 && child.childNodes) {
        walk(child);
      }
    }
  }

  function scrubContainers() {
    if (typeof document.querySelectorAll !== "function") return;
    const containers = document.querySelectorAll(containersSelector);
    for (const container of containers ?? []) {
      if (container?.childNodes) walk(container);
    }
  }

  function scrubPuzzleInfos() {
    const infosList = document.querySelectorAll(".infos.puzzle");
    for (const infos of infosList ?? []) {
      const rows = infos?.querySelectorAll?.("p") ?? [];
      for (let index = 0; index < rows.length; index += 1) {
        const row = rows[index];
        const previous = rows[index - 1];
        const previousLink = previous?.querySelector?.("a");
        if (!previousLink) continue;
        const href = previousLink.getAttribute?.("href") ?? previousLink.href ?? "";
        if (!href.startsWith("/training/") && !href.startsWith("https://lichess.org/training/")) continue;
        if (!row?.style || row.style.display === "none") continue;
        if (!hiddenInfosRows.has(row)) hiddenInfosRows.set(row, row.style.display ?? "");
        row.style.display = "none";
      }
    }
  }

  function scrubPerfTitles() {
    const spans = document.querySelectorAll(".perf-stat span[title]");
    for (const span of spans ?? []) {
      if (!span?.style || !span.getAttribute) continue;
      if (!strongRatingPattern.test((span.textContent ?? "").trim())) continue;
      const title = span.getAttribute("title");
      if (!title) continue;
      if (!hiddenTitles.has(span)) hiddenTitles.set(span, title);
      span.setAttribute("title", "");
    }
  }

  function scrub() {
    scrubContainers();
    scrubPuzzleInfos();
    scrubPerfTitles();
  }

  function restore() {
    for (const [node, text] of hiddenTextNodes) {
      node.textContent = text;
    }
    hiddenTextNodes.clear();
    for (const [row, display] of hiddenInfosRows) {
      if (row?.style) row.style.display = display;
    }
    hiddenInfosRows.clear();
    for (const [span, title] of hiddenTitles) {
      span.setAttribute?.("title", title);
    }
    hiddenTitles.clear();
  }

  function startObserver() {
    if (observer || typeof MutationObserver !== "function") return;
    const ratingSelectors = containersSelector + ", .infos.puzzle, .perf-stat";
    observer = new MutationObserver(records => {
      if (!isActive()) return;
      // Avoid rescanning every player and game on animation, clock and board updates.
      if (!records || records.some(record => {
        const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        if (target?.closest("cg-board, #lfs-move-preview-drag")) return false;
        if (target?.closest(ratingSelectors)) return true;
        for (const node of record.addedNodes) {
          if (node.nodeType === 1 && (node.matches(ratingSelectors) || node.querySelector(ratingSelectors))) return true;
        }
        return false;
      })) scrub();
    });
    observer.observe(document, { childList: true, subtree: true, characterData: true });
  }

  function stopObserver() {
    observer?.disconnect();
    observer = null;
  }

  function update(nextSettings) {
    settings = nextSettings;
    if (!isActive()) {
      stopObserver();
      restore();
      return;
    }
    startObserver();
    scrub();
  }

  globalThis.LichessEloHide = { update, scrub, restore };
})();
});
