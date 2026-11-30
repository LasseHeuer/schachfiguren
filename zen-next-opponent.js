(() => {
  const BUTTON_TEXT = "Nächster Gegner";
  const LOBBY_URL = "https://lichess.org/";
  let settings;
  let observer;
  let button;

  function isActive() {
    return Boolean(settings?.enabled
      && !document.documentElement?.hasAttribute?.("data-lfs-disabled")
      && document.documentElement?.hasAttribute?.("data-lfs-zen-mode"));
  }

  function gameOver() {
    const result = document.querySelector(".game__result")
      ?? document.querySelector(".round__app .result-wrap .result")
      ?? document.querySelector(".game-info .result");
    return Boolean(result?.textContent?.trim());
  }

  function findBoardMount() {
    return document.querySelector(".main-board")
      ?? document.querySelector(".cg-wrap")?.parentElement
      ?? null;
  }

  function sync() {
    const root = document.documentElement;
    if (!root) return;
    if (!isActive()) {
      root.removeAttribute("data-lfs-game-over");
      button?.remove?.();
      return;
    }
    if (!gameOver()) {
      root.removeAttribute("data-lfs-game-over");
      button?.remove?.();
      return;
    }
    const mount = findBoardMount();
    if (!mount) return;
    if (!button) {
      button = document.createElement("a");
      button.className = "button lfs-zen-next-opponent";
      button.href = LOBBY_URL;
      button.textContent = BUTTON_TEXT;
    }
    if (button.parentElement !== mount) mount.appendChild(button);
    root.setAttribute("data-lfs-game-over", "");
  }

  function startObserver() {
    if (observer || typeof MutationObserver !== "function") return;
    observer = new MutationObserver(() => sync());
    observer.observe(document.documentElement, { attributes: true, childList: true, characterData: true, subtree: true });
  }

  function stopObserver() {
    observer?.disconnect();
    observer = null;
  }

  function update(nextSettings) {
    settings = nextSettings;
    if (!isActive()) {
      stopObserver();
      sync();
      return;
    }
    startObserver();
    sync();
  }

  globalThis.LichessZenNextOpponent = { update, sync, BUTTON_TEXT, LOBBY_URL };
})();
