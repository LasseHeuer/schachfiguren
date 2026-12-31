(globalThis.LichessFigurensetsWhenAllowed ?? (start => start()))(() => {
(() => {
  const BUTTON_TEXT = "Nächster Gegner";
  const LOBBY_URL = "https://lichess.org/";
  const transitionKey = "lfsZenRoundTransition";
  const deadline = Number(globalThis.sessionStorage?.getItem(transitionKey));
  if (deadline > Date.now() && document.documentElement) {
    const root = document.documentElement;
    root.setAttribute("data-lfs-zen-round-transition", "");
    setTimeout(() => {
      if (Number(sessionStorage.getItem(transitionKey)) !== deadline) return;
      sessionStorage.removeItem(transitionKey);
      root.removeAttribute("data-lfs-zen-round-transition");
    }, deadline - Date.now());
  }
  let settings;
  let observer;
  let button;
  let nativeButton;
  let botActions;
  let botAnalysis;
  let nativeAnalysis;

  function isActive() {
    return Boolean(settings?.enabled
      && !document.documentElement?.hasAttribute?.("data-lfs-disabled")
      && document.documentElement?.hasAttribute?.("data-lfs-zen-mode"));
  }

  function gameOver() {
    nativeButton = document.querySelector(".round__app .follow-up .new-opponent");
    if (nativeButton) return true;
    const result = document.querySelector(".game__result")
      ?? document.querySelector(".round__app .result-wrap .result")
      ?? document.querySelector(".game-info .result");
    return Boolean(result?.textContent?.trim());
  }

  function findBoardMount() {
    return document.querySelector(".round__app [data-lfs-zen-board] cg-board")
      ?? document.querySelector(".round__app .main-board cg-board")
      ?? document.querySelector(".main-board")
      ?? document.querySelector(".cg-wrap")?.parentElement
      ?? null;
  }

  function sync() {
    const root = document.documentElement;
    if (!root) return;
    if (!isActive()) {
      root.removeAttribute("data-lfs-game-over");
      button?.remove?.();
      botActions?.remove();
      return;
    }
    if (!gameOver()) {
      root.removeAttribute("data-lfs-game-over");
      button?.remove?.();
      botActions?.remove();
      return;
    }
    const mount = findBoardMount();
    if (!mount) return;
    if (!button) {
      button = document.createElement("a");
      button.className = "button lfs-zen-next-opponent";
      button.href = LOBBY_URL;
      button.textContent = BUTTON_TEXT;
      button.addEventListener("click", event => {
        event.preventDefault();
        if (root.hasAttribute("data-lfs-zen-round-transition")) return;
        const next = nativeButton?.isConnected ? nativeButton : null;
        if (next?.closest("[data-lfs-local-bot]")) {
          next.click();
          return;
        }
        if (next) {
          const expires = String(Date.now() + 90000);
          sessionStorage.setItem(transitionKey, expires);
          setTimeout(() => {
            if (sessionStorage.getItem(transitionKey) !== expires) return;
            sessionStorage.removeItem(transitionKey);
            root.removeAttribute("data-lfs-zen-round-transition");
          }, 90000);
        }
        root.setAttribute("data-lfs-zen-round-transition", "");
        setTimeout(() => {
          if (next) next.click();
          else location.assign(LOBBY_URL);
        }, 220);
      });
    }
    const localBot = Boolean(nativeButton?.closest("[data-lfs-local-bot]"));
    nativeAnalysis = localBot ? nativeButton.parentElement?.querySelector(".lfs-bot-postgame-analysis") : null;
    const title = localBot ? "Neues Spiel" : BUTTON_TEXT;
    if (button.textContent !== title) button.textContent = title;
    let actions = button;
    if (nativeAnalysis) {
      if (!botActions) {
        botActions = document.createElement("div");
        botActions.className = "lfs-zen-bot-actions";
        botAnalysis = document.createElement("button");
        botAnalysis.type = "button";
        botAnalysis.className = "button lfs-zen-next-opponent";
        botAnalysis.textContent = "Analyse";
        botAnalysis.addEventListener("click", () => nativeAnalysis?.click());
        botActions.append(botAnalysis);
      }
      if (button.parentElement !== botActions) botActions.insertBefore(button, botAnalysis);
      actions = botActions;
    } else {
      botActions?.remove();
    }
    if (actions.parentElement !== document.body) document.body.appendChild(actions);
    const rect = mount.getBoundingClientRect();
    const left = `${rect.left + rect.width / 2}px`;
    const top = `${rect.bottom + 8}px`;
    if (actions.style.left !== left) actions.style.left = left;
    if (actions.style.top !== top) actions.style.top = top;
    if (!root.hasAttribute("data-lfs-game-over")) root.setAttribute("data-lfs-game-over", "");
  }

  function startObserver() {
    if (observer || typeof MutationObserver !== "function") return;
    observer = new MutationObserver(records => {
      if (records && !records.some(record => {
        if (record.target === document.documentElement && record.attributeName !== "style") return true;
        if (!isActive()) return false;
        const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        if (target?.closest("cg-board, #lfs-move-preview-drag, .lfs-preview-tint, .rclock, .mini-game__clock")) return false;
        if (record.type === "attributes") return Boolean(button?.isConnected);
        if (record.type === "characterData") return Boolean(target?.closest(".result, .game__result"));
        return true;
      })) return;
      sync();
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-lfs-zen-mode", "data-lfs-disabled", "style"], childList: true, characterData: true, subtree: true });
    window.addEventListener("resize", sync);
  }

  function update(nextSettings) {
    settings = nextSettings;
    // Der Beobachter bleibt immer aktiv, damit ein später eingeschalteter Zen-Modus sofort greift.
    startObserver();
    sync();
  }

  globalThis.LichessZenNextOpponent = { update, sync, BUTTON_TEXT, LOBBY_URL };
})();
});
