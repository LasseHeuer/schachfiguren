(() => {
  "use strict";

  if (!/^\/games(?:\/|$)/.test(window.location.pathname)) return;

  const main = document.querySelector("main");
  if (!main) return;

  const gameSelector = "a.mini-game[data-live], a.mini-game:has(.mini-game__result)";
  const gameId = game => game.dataset.live || game.getAttribute("href")?.match(/^\/([a-z0-9]{8})(?:[/?#]|$)/i)?.[1];
  const isFinished = game => !game.dataset.live || Boolean(game.querySelector(".mini-game__result"));
  const retryMs = 15_000;

  async function replaceFinishedGames() {
    if (document.hidden || document.documentElement.hasAttribute("data-lfs-disabled")) return;
    if (typeof window.lichess?.initializeDom !== "function") return;
    if (![...main.querySelectorAll(gameSelector)].some(isFinished)) return;

    const response = await fetch(window.location.href, { cache: "no-store" }).catch(() => null);
    if (!response?.ok) return;

    const html = await response.text().catch(() => null);
    if (!html || document.hidden || document.documentElement.hasAttribute("data-lfs-disabled")) return;

    const freshPage = new DOMParser().parseFromString(html, "text/html");
    const games = [...main.querySelectorAll(gameSelector)];
    const shownIds = new Set(games.map(gameId));
    const candidates = [...freshPage.querySelectorAll("main a.mini-game[data-live]")];
    const updatedContainers = new Set();
    for (const game of games.filter(isFinished)) {
      const replacement = candidates.find(candidate => !isFinished(candidate) && !shownIds.has(gameId(candidate)));
      if (!replacement) break;
      shownIds.add(gameId(replacement));
      game.replaceWith(replacement);
      updatedContainers.add(replacement.parentElement);
    }
    for (const container of updatedContainers) window.lichess.initializeDom(container);
  }

  async function check() {
    try {
      await replaceFinishedGames();
    } finally {
      window.setTimeout(check, retryMs);
    }
  }

  window.setTimeout(check, retryMs);
})();
