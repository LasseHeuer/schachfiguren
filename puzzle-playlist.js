(globalThis.LichessFigurensetsWhenAllowed ?? (start => start()))(() => {
(() => {
  const storageKey = "lfsPuzzlePlaylist";
  const zenModeStorageKey = "lfsPuzzlePlaylistZenMode";
  if (document.documentElement && sessionStorage.getItem(zenModeStorageKey) === "true") {
    document.documentElement.setAttribute("data-lfs-zen-mode", "");
    document.documentElement.setAttribute("data-lfs-zen-restore-pending", "");
    sessionStorage.removeItem(zenModeStorageKey);
  }
  const flipTargetKey = "lfsPuzzlePlaylistFlipBuffer";
  // Keep the last painted page over the new layout until both faces are ready.
  let pageTransition, transitionSheet, transitionTimeout;
  function releasePage() {
    clearTimeout(transitionTimeout);
    pageTransition?.skipTransition();
    pageTransition = null;
    if (transitionSheet) {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(sheet => sheet !== transitionSheet);
      transitionSheet = null;
    }
  }
  function holdPage(incoming) {
    if (!globalThis.PageRevealEvent || !document.adoptedStyleSheets || transitionSheet) return;
    try {
      transitionSheet = new CSSStyleSheet();
      transitionSheet.replaceSync(`
        @view-transition { navigation: auto; }
        ::view-transition-group(root) { animation: lfs-hold-page 3s linear both; }
        ::view-transition-old(root) { animation: none; mix-blend-mode: normal; }
        ::view-transition-new(root) { animation: none; opacity: 0; }
        @keyframes lfs-hold-page { from, to { opacity: 1; } }
      `);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, transitionSheet];
      if (incoming) window.addEventListener("pagereveal", event => {
        if (transitionSheet) pageTransition = event.viewTransition;
      }, { once: true });
      window.addEventListener("pagehide", releasePage, { once: true });
      transitionTimeout = setTimeout(releasePage, 3000);
    } catch { releasePage(); }
  }
  let savedFlip;
  try { savedFlip = JSON.parse(sessionStorage.getItem(flipTargetKey)); }
  catch { /* The transition can start from puzzle history instead. */ }
  sessionStorage.removeItem(flipTargetKey);
  if (savedFlip?.state && location.pathname.endsWith("/training/" + savedFlip.id)) {
    holdPage(true);
    document.documentElement.setAttribute("data-lfs-playlist-flip", "");
  }
  const livePuzzleSelector = ".puzzle__board cg-board:not([data-lfs-puzzle-buffer])";
  let waitingBoard, stopWaiting;
  function removeWaitingBoard(keep) {
    stopWaiting?.();
    stopWaiting = null;
    if (waitingBoard !== keep) waitingBoard?.remove();
    waitingBoard = null;
    document.documentElement.removeAttribute("data-lfs-playlist-flip");
    document.documentElement.removeAttribute("data-lfs-playlist-waiting");
  }
  function createPuzzleLayer() {
    const layer = document.createElement("div");
    layer.dataset.lfsPuzzleIntro = "";
    layer.inert = true;
    layer.setAttribute("aria-hidden", "true");
    return layer;
  }

  // This can run at document_start, before the module with Chessground loads.
  // Keep the actual screen coordinates, including a move or hover in progress.
  function appendPreviousFace(layer, frame) {
    const mount = document.createElement("div");
    mount.className = "cg-wrap orientation-" + frame.orientation;
    const container = document.createElement("cg-container");
    const snapshot = document.createElement("cg-board");
    snapshot.dataset.lfsPuzzleBuffer = "";
    container.dataset.lfsPuzzleTurn = frame.turn ?? frame.orientation;
    for (const { name, x, y, angle } of frame.pieces) {
      const piece = document.createElement("piece");
      piece.className = name;
      piece.style.transform = "translate(" + x * 100 + "%, " + y * 100 + "%)";
      if (angle) piece.style.rotate = angle + "deg";
      snapshot.append(piece);
    }
    container.append(snapshot);
    mount.append(container);
    layer.append(mount);
    return container;
  }

  function holdPreviousBoard(frame) {
    if (!frame?.pieces?.length) return;
    stopWaiting?.();
    waitingBoard?.remove();
    const layer = waitingBoard = createPuzzleLayer();
    layer.dataset.lfsPlaylistPrevious = "";
    appendPreviousFace(layer, frame);
    let live, bounds = frame.bounds;
    // Chessground can clear the wrapper, or the whole puzzle can be absent
    // for a paint. Keep one cover, including the outline and any warm replay.
    const showPreviousBoard = () => {
      if (waitingBoard !== layer) return;
      const board = document.querySelector(livePuzzleSelector);
      if (live !== board) {
        resize.disconnect();
        live = board;
        if (live) resize.observe(live);
      }
      const wrap = live?.closest(".cg-wrap");
      const rect = live?.getBoundingClientRect();
      const attached = Boolean(wrap && rect.width && rect.height);
      if (attached) {
        const container = live.closest("cg-container")?.getBoundingClientRect();
        bounds = container?.width && container.height ? container : rect;
      } else if (!bounds || !document.body || layer.parentElement === document.body) return;
      const parent = attached ? wrap : document.body;
      const origin = attached && wrap.getBoundingClientRect();
      layer.classList.toggle("is2d", !attached);
      layer.style.position = attached ? "" : "fixed";
      layer.style.left = bounds.left - (origin?.left ?? 0) + "px";
      layer.style.top = bounds.top - (origin?.top ?? 0) + "px";
      layer.style.width = bounds.width + "px";
      layer.style.height = bounds.height + "px";
      if (layer.parentElement !== parent) parent.append(layer);
      document.documentElement.setAttribute("data-lfs-playlist-waiting", "");
      document.dispatchEvent(new Event("lfs-self-play-turn-change"));
    };
    const resize = new globalThis.ResizeObserver(showPreviousBoard);
    const observer = new MutationObserver(() => {
      if (live?.isConnected && layer.isConnected && layer.parentElement === live.closest(".cg-wrap")) return;
      showPreviousBoard();
    });
    const timeout = setTimeout(removeWaitingBoard, 3000);
    stopWaiting = () => {
      clearTimeout(timeout);
      resize.disconnect();
      observer.disconnect();
    };
    observer.observe(document.documentElement, { childList: true, subtree: true });
    showPreviousBoard();
  }
  if (document.documentElement?.hasAttribute?.("data-lfs-playlist-flip")) holdPreviousBoard(savedFlip?.state);
  let puzzleBoardModule;
  function loadPuzzleBoard() {
    return puzzleBoardModule ??= import(chrome.runtime.getURL("dist/maia-board.js")).catch(error => {
      puzzleBoardModule = null;
      throw error;
    });
  }
  // Start loading the local module while Chrome is reading the preferences.
  if (savedFlip?.state) void loadPuzzleBoard().catch(() => {});
  const homePanelId = "lfs-puzzle-playlist-home";
  const puzzleToolbarId = "lfs-puzzle-playlist-toolbar";
  const ratingMaxPositionSetting = "puzzleRatingMaxPosition";
  const ratingIntervalSetting = "showPuzzleRatingInterval";
  const settings = globalThis.LichessSettings;
  const ratingThumbImage = `url("${chrome.runtime.getURL(settings.getPieceAsset({ pieceSet: "system_rund_4" }, "b", "q"))}")`;
  const scheduler = globalThis.LichessPuzzleScheduler;
  const pageLoadedAt = Date.now();
  let ratingMaxPosition = settings.defaults[ratingMaxPositionSetting];
  let showRatingInterval = settings.defaults[ratingIntervalSetting];
  let playlist = { items: [], activeQueue: [], activeIndex: null, activeStartedAt: null };
  let homePanel;
  let homeSide;
  let maiaHomeButton;
  let selfPlayHomeButton;
  let deploymentHomeButton;
  let maiaDropTargets = [];
  let localGameTiles;
  let hideUserGames = settings.defaults.hideUserGames;
  let localGameMode;
  let maiaDialog;
  let maiaFrame;
  let maiaPage;
  let maiaBoard;
  let maiaPromotionMenu;
  let maiaMaterialTop;
  let maiaMaterialBottom;
  let maiaTable;
  let maiaTableState;
  let maiaSessionTimerConfig = { enabled: false, startedAt: null, durationMs: 0 };
  let maiaSessionTimerInterval;
  let boardVisibility, gameClocks;

  // The host owns the actual Chessground. A frame loading a position is not
  // enough to start its clock while a flip, replay or dialog covers it.
  function watchPlayableBoard(board, frame) {
    let id, sent, inView = false, raf;
    function sync() {
      if (!id || !board.isConnected) return;
      const visible = inView && !maiaTaskActive && !board.closest("[data-lfs-maia-layout-pending], [data-lfs-board-layout-pending]") &&
        !board.querySelector("[data-lfs-self-play-flipping]") && !document.querySelector("dialog.lfs-maia-task-dialog[open]");
      if (sent === visible) return;
      sent = visible;
      frame.contentWindow.postMessage({ type: "lfs-maia-clock-visible", clockId: id, visible }, extensionOrigin());
    }
    function schedule() {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(sync);
    }
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      sync();
    });
    observer.observe(board);
    const layout = new MutationObserver(schedule);
    layout.observe(maiaPage, { attributes: true, attributeFilter: ["data-lfs-maia-layout-pending", "data-lfs-maia-task"] });
    layout.observe(document.documentElement, { attributes: true, attributeFilter: ["data-lfs-board-layout-pending"] });
    board.addEventListener("lfs-self-play-flip-end", schedule);
    document.addEventListener("close", schedule, true);
    document.addEventListener("focusin", schedule, true);
    return {
      update(clockId) {
        if (id !== clockId) sent = undefined;
        id = clockId;
        if (id) schedule();
      },
      destroy() {
        cancelAnimationFrame(raf);
        observer.disconnect();
        layout.disconnect();
        board.removeEventListener("lfs-self-play-flip-end", schedule);
        document.removeEventListener("close", schedule, true);
        document.removeEventListener("focusin", schedule, true);
      }
    };
  }

  function showGameClocks(players) {
    if (!maiaPage || !maiaTable) return;
    if (!players) {
      gameClocks?.remove();
      gameClocks = null;
      delete maiaPage.lfsGameClocks;
      maiaPage.removeAttribute("data-lfs-timed");
    } else {
      if (!gameClocks) {
        gameClocks = document.createElement("div");
        gameClocks.className = "lfs-game-clocks";
        gameClocks.append(document.createElement("time"), document.createElement("time"));
        maiaTable.prepend(gameClocks);
        maiaPage.lfsGameClocks = [...gameClocks.children];
        maiaPage.setAttribute("data-lfs-timed", "");
      }
      players.forEach((player, index) => {
        const clock = gameClocks.children[index];
        clock.lfsTime = player;
        clock.dataset.color = player.color;
        clock.setAttribute("aria-label", (player.color === "white" ? "Weiß " : "Schwarz ") + player.text);
        clock.classList.toggle("running", player.running);
        if (!clock.firstChild) clock.append(document.createTextNode(""));
        clock.firstChild.data = player.text;
      });
    }
    document.dispatchEvent(new Event("lfs-game-clock-change"));
  }
  let maiaTaskActive = false;
  let maiaTaskBoard = false;

  function renderMaiaTaskBoard() {
    maiaPage?.toggleAttribute("data-lfs-maia-task-board", maiaTaskBoard);
    const stack = maiaPage?.querySelector(".lfs-maia-board-stack");
    if (stack) stack.hidden = maiaTaskActive && !maiaTaskBoard;
    if (maiaTaskBoard) {
      maiaBoard?.update({
        fen: "8/8/8/8/8/8/8/8", orientation: "white", turn: "white",
        check: false, lastMove: [], color: null, dests: [], instant: true
      });
      if (maiaPromotionMenu) maiaPromotionMenu.hidden = true;
    }
  }
  let selfPlayZenActions;
  let maiaStyleSide;
  let maiaStylePanel;
  let maiaStyleInputs = new Map();
  let maiaStyle = {};
  let maiaStyleControls = [];
  let maiaLobby;
  let maiaMessageListenerInstalled = false;
  const maiaThemeProperties = [
    "--c-bg-page", "--c-bg", "--c-bg-box", "--c-bg-high", "--c-bg-low", "--c-bg-mid", "--c-bg-opaque", "--c-bg-zebra",
    "--c-font", "--c-font-dim", "--c-font-clear", "--c-border", "--c-primary", "--c-primary-over", "--c-secondary", "--c-secondary-dim", "--c-bad", "--c-page-mask",
    "--lfs-button-background-active", "--lfs-board-light-active", "--lfs-board-dark-active", "--lfs-board-gap-active", "--lfs-selected-square-color", "--lfs-check-square-color",
  ];
  let playlistPage;
  let playlistPageLobby;
  let puzzleToolbar;
  let zenPuzzleActions;
  let puzzleMenuSaveButton;
  let puzzleObserver;
  let observedPuzzle;
  let renderedPlaylistKey;
  let pluginEnabled = true;
  let scheduled = false;

  function formatSessionTime(milliseconds) {
    const seconds = Math.ceil(Math.max(0, milliseconds) / 1000);
    return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  }

  let maiaTaskDialog;
  let maiaBoardResize;

  function openMaiaTaskDialog() {
    if (maiaTaskDialog?.open) return;
    const dialog = document.createElement("dialog");
    dialog.className = "lfs-maia-task-dialog";
    dialog.setAttribute("aria-label", "Aufgabe hinzufügen");
    dialog.innerHTML = '<form><h2>Aufgabe hinzuf&uuml;gen</h2><label>Aufgabe<textarea name="text" rows="4" maxlength="500" required></textarea></label><label>Timer in Sekunden<input name="seconds" type="number" min="10" max="86400" step="10" value="300" required></label><label class="lfs-maia-task-checkbox"><input type="checkbox" name="showBoard"> Leeres Spielfeld anzeigen</label><p role="status" hidden></p><div><button type="button" class="button button-metal">Abbrechen</button><button type="submit" class="button">Aufgabe speichern</button></div></form>';
    const form = dialog.querySelector("form");
    const save = form.querySelector('[type="submit"]');
    form.querySelector('[type="button"]').onclick = () => dialog.close();
    form.onsubmit = event => {
      event.preventDefault();
      save.disabled = true;
      maiaFrame.contentWindow.postMessage({ type: "lfs-maia-save-task",
        text: form.elements.text.value, seconds: Number(form.elements.seconds.value), showBoard: form.elements.showBoard.checked }, extensionOrigin());
    };
    dialog.onclose = () => {
      dialog.remove();
      if (maiaTaskDialog === dialog) maiaTaskDialog = null;
    };
    maiaTaskDialog = dialog;
    document.body.append(dialog);
    dialog.showModal();
  }

  function showMaiaSessionConfetti() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const overlay = document.createElement("div");
    overlay.className = "lfs-maia-confetti";
    overlay.setAttribute("aria-hidden", "true");
    const colors = ["#ffd166", "#ff6486", "#61dbc4", "#86adff", "#ca8bfa"];
    for (let i = 0; i < 80; i += 1) {
      const piece = document.createElement("i");
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.backgroundColor = colors[i % colors.length];
      piece.style.animationDelay = `${Math.random() * 0.9}s`;
      piece.style.setProperty("--drift", `${Math.random() * 240 - 120}px`);
      overlay.append(piece);
    }
    document.body.append(overlay);
    window.setTimeout(() => overlay.remove(), 4200);
  }

  function createMaiaSessionTimer() {
    const timer = document.createElement("section");
    timer.className = "lfs-maia-session-timer";
    const label = document.createElement("span");
    label.textContent = "Session Timer";
    const time = document.createElement("time");
    time.setAttribute("aria-live", "off");
    const restart = document.createElement("button");
    restart.type = "button";
    restart.className = "button button-metal";
    restart.textContent = "Neue Session starten";
    restart.hidden = true;
    restart.onclick = () => maiaFrame?.contentWindow.postMessage({ type: "lfs-maia-restart-session" }, extensionOrigin());
    timer.append(label, time, restart);
    return timer;
  }

  function updateMaiaSessionTimer() {
    const time = maiaTable?.querySelector(".lfs-maia-session-timer time");
    if (time && maiaSessionTimerConfig.enabled) {
      const remaining = maiaSessionTimerConfig.startedAt + maiaSessionTimerConfig.durationMs - Date.now();
      time.textContent = formatSessionTime(remaining);
      time.parentElement.querySelector("button").hidden = remaining > 0;
    }
  }

  function setMaiaSessionTimer(config) {
    maiaSessionTimerConfig = config?.enabled === true && Number.isSafeInteger(config.startedAt) && Number.isSafeInteger(config.durationMs)
      ? { enabled: true, startedAt: config.startedAt, durationMs: config.durationMs }
      : { enabled: false, startedAt: null, durationMs: 0 };
    const timer = maiaTable?.querySelector(".lfs-maia-session-timer");
    if (!maiaSessionTimerConfig.enabled) {
      timer?.remove();
      clearInterval(maiaSessionTimerInterval);
      maiaSessionTimerInterval = undefined;
    } else {
      if (maiaTable && !timer) maiaTable.prepend(createMaiaSessionTimer());
      updateMaiaSessionTimer();
      if (!maiaSessionTimerInterval) maiaSessionTimerInterval = window.setInterval(updateMaiaSessionTimer, 1000);
    }
  }
  let zenToolbarFrame;
  let dueRefreshTimer;
  let dueRefreshAt;
  let homeTickTimer = null;
  let pieceSettings = settings.normalize({});
  const flipKeys = Object.keys(settings.defaults).filter(key => key.startsWith("boardFlip") || key === "disableAnimations");
  flipKeys.push("moveAnimationTimeDistance", "moveAnimationDistanceFactor", "previewRewindOverlapPercent", "boardFlipEasePercent", "defenseHighlightDurationMs", "defenseHighlightWhiteMixPercent");
  let flipSettings = settings.defaults;
  const reducedMotion = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  function prepareFlipSound() {
    const patch = flipSettings.boardFlipSound;
    if (!pluginEnabled || !flipSettings.boardFlipEnabled || flipSettings.disableAnimations ||
        patch?.enabled === false || patch?.volume === 0 || reducedMotion()) return;
    globalThis.LichessSoundCatalog?.primeFlip(patch, flipSettings.boardFlipDurationMs, flipSettings.boardFlipReverse);
  }
  const timelinePieceElements = new Map();
  const timelineStartPx = 40;
  let timelineWindowHours = 6;
  let timelineZoomFrame = 0;

  function normalizeRatingIntervalSetting(values) {
    return settings.normalize(values)[ratingIntervalSetting];
  }

  function normalizePlaylist(value) {
    const items = [];
    const seen = new Set();
    for (const entry of Array.isArray(value?.items) ? value.items : []) {
      const id = typeof entry === "string" ? entry : entry?.id;
      if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{4,}$/.test(id) || seen.has(id)) continue;
      seen.add(id);
      const reps = Number.isInteger(entry?.reps) && entry.reps >= 0 ? entry.reps : 0;
      const state = ["new", "learning", "review"].includes(entry?.state)
        ? entry.state
        : reps ? "review" : "new";
      items.push({
        id,
        state,
        dueAt: Number.isFinite(entry?.dueAt) ? entry.dueAt : 0,
        stability: Number.isFinite(entry?.stability) ? entry.stability : 0,
        difficulty: Number.isFinite(entry?.difficulty) ? entry.difficulty : 0,
        reps,
        attempts: Number.isInteger(entry?.attempts) && entry.attempts >= reps ? entry.attempts : reps,
        lapses: Number.isInteger(entry?.lapses) && entry.lapses >= 0 ? entry.lapses : 0,
        lastReviewedAt: Number.isFinite(entry?.lastReviewedAt) ? entry.lastReviewedAt : null,
        lastRating: scheduler.normalizeRating(entry?.lastRating, value?.ratingScaleVersion),
      });
    }
    const itemIds = new Set(items.map(item => item.id));
    const legacyActiveIndex = Number.isInteger(value?.activeIndex) && value.activeIndex >= 0 ? value.activeIndex : null;
    const activeId = Array.isArray(value?.activeQueue) && legacyActiveIndex !== null
      ? value.activeQueue[legacyActiveIndex] : items[legacyActiveIndex]?.id;
    const activeQueue = Array.isArray(value?.activeQueue)
      ? [...new Set(value.activeQueue.filter(id => typeof id === "string" && (itemIds.has(id) || (id === activeId && /^[a-zA-Z0-9_-]{4,}$/.test(id)))))]
      : legacyActiveIndex !== null ? items.map(item => item.id) : [];
    const activeIndex = legacyActiveIndex !== null && activeQueue.includes(activeId) ? activeQueue.indexOf(activeId) : null;
    const activeStartedAt = activeIndex !== null && Number.isFinite(value?.activeStartedAt) ? value.activeStartedAt : null;
    return { items, activeQueue, activeIndex, activeStartedAt, ratingScaleVersion: scheduler.ratingScaleVersion };
  }

  function savePlaylist(next, onSaved, navigating = false) {
    playlist = normalizePlaylist(next);
    chrome.storage.local.set({ [storageKey]: playlist }, () => onSaved?.());
    if (!navigating) render();
  }

  function puzzleId() {
    const puzzleLink = document.querySelector(".puzzle__side__metas .infos.puzzle a[href]");
    if (puzzleLink) {
      const parts = new URL(puzzleLink.href, location.origin).pathname.split("/").filter(Boolean);
      const trainingIndex = parts.lastIndexOf("training");
      const candidate = trainingIndex >= 0 && parts.length === trainingIndex + 2 ? parts.at(-1) : null;
      if (typeof candidate === "string" && /^[a-zA-Z0-9_-]{4,}$/.test(candidate)) return candidate;
    }

    const currentLink = document.querySelector(".puzzle__session a.current[href]");
    if (currentLink) {
      const parts = new URL(currentLink.href, location.origin).pathname.split("/").filter(Boolean);
      const trainingIndex = parts.lastIndexOf("training");
      const candidate = trainingIndex >= 0 && parts.length > trainingIndex + 1 ? parts.at(-1) : null;
      if (typeof candidate === "string" && /^[a-zA-Z0-9_-]{4,}$/.test(candidate)) return candidate;
    }

    const pageData = document.querySelector("#page-init-data")?.textContent;
    let initialId = null;
    if (pageData) {
      try {
        initialId = JSON.parse(pageData)?.data?.puzzle?.id ?? null;
      } catch {
        initialId = null;
      }
    }
    const ogUrl = document.querySelector('meta[property="og:url"]')?.content;
    const metaParts = ogUrl ? new URL(ogUrl, location.origin).pathname.split("/").filter(Boolean) : [];
    const metaTrainingIndex = metaParts.lastIndexOf("training");
    const metaId = metaTrainingIndex >= 0 && metaParts.length === metaTrainingIndex + 2 ? metaParts.at(-1) : null;

    if (!initialId) {
      initialId = metaId;
    }
    const parts = location.pathname.split("/").filter(Boolean);
    const trainingIndex = parts.lastIndexOf("training");
    const routeParts = trainingIndex >= 0 ? parts.slice(trainingIndex + 1) : [];
    if (routeParts.length > 1 && /^[a-zA-Z0-9_-]{4,}$/.test(routeParts.at(-1))) return routeParts.at(-1);
    const routeId = routeParts[0];
    if (routeId === initialId && /^[a-zA-Z0-9_-]{4,}$/.test(routeId)) return routeId;
    if (/^[a-zA-Z0-9_-]{5}$/.test(routeId) && /[A-Z0-9_-]/.test(routeId)) return routeId;
    return initialId;
  }

  function trainingPath(id) {
    return `/training/${encodeURIComponent(id)}`;
  }

  let prefetchedPuzzle;
  function prefetchNextPuzzle(id) {
    const index = playlist.activeIndex;
    const next = index !== null && playlist.activeQueue[index] === id && playlist.activeQueue[index + 1];
    if (!next || next === prefetchedPuzzle || !document.head || navigator.connection?.saveData) return;
    // Hint only for the immediate successor. Do not execute a second Lichess
    // page or take over navigation if the browser cannot reuse this response.
    prefetchedPuzzle = next;
    const link = document.createElement("link");
    link.rel = "prefetch";
    link.href = trainingPath(next);
    link.fetchPriority = "low";
    document.head.append(link);
  }

  function navigateToPlaylistPuzzle(id, state = capturePuzzleEnd(lastIntroId)) {
    if (document.documentElement?.hasAttribute?.("data-lfs-zen-mode")) {
      sessionStorage.setItem(zenModeStorageKey, "true");
    } else {
      sessionStorage.removeItem(zenModeStorageKey);
    }
    stopIntro?.();
    if (flipSettings.boardFlipEnabled && !flipSettings.disableAnimations) {
      if (state) {
        try {
          sessionStorage.setItem(flipTargetKey, JSON.stringify({ id, state }));
          holdPage(false);
        }
        catch { /* A full storage area should not prevent navigation. */ }
      }
    }
    location.assign(trainingPath(id));
  }

  function isDue(item, now = Date.now()) {
    return item.state === "new" || item.dueAt <= now;
  }

  function dueItems(now = Date.now()) {
    return playlist.items.filter(item => isDue(item, now)).sort((a, b) => {
      if (a.state === "new" && b.state !== "new") return 1;
      if (b.state === "new" && a.state !== "new") return -1;
      return a.dueAt - b.dueAt;
    });
  }

  function newlyDueItems(now = Date.now()) {
    if (playlist.activeIndex === null || !Number.isFinite(playlist.activeStartedAt)) return [];
    // The saved queue keeps completed entries and allows each puzzle only once.
    const queuedIds = new Set(playlist.activeQueue);
    return playlist.items
      .filter(item => item.dueAt > playlist.activeStartedAt && item.dueAt <= now && !queuedIds.has(item.id))
      .sort((a, b) => a.dueAt - b.dueAt);
  }

  function appendNewlyDueToSession(now = Date.now()) {
    const ids = newlyDueItems(now).map(item => item.id);
    if (!ids.length) return false;
    savePlaylist({ ...playlist, activeQueue: [...playlist.activeQueue, ...ids] });
    return true;
  }

  const intervalNumberFormat = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });
  function formatInterval(milliseconds) {
    const minutes = Math.max(1, Math.round(milliseconds / 60000));
    if (minutes < 60) return `${minutes} Min.`;
    const hours = minutes / 60;
    if (hours < 24) return `${intervalNumberFormat.format(hours)} Std.`;
    const days = hours / 24;
    if (days < 7) return `${intervalNumberFormat.format(days)} ${days < 1.5 ? "Tag" : "Tage"}`;
    const weeks = days / 7;
    if (days < 30.4375) return `${intervalNumberFormat.format(weeks)} ${weeks < 1.5 ? "Woche" : "Wochen"}`;
    const months = days / 30.4375;
    if (months < 12) return `${intervalNumberFormat.format(months)} ${months < 1.5 ? "Monat" : "Monate"}`;
    const years = months / 12;
    return `${intervalNumberFormat.format(years)} ${years < 1.5 ? "Jahr" : "Jahre"}`;
  }

  function dueLabel(item, now = Date.now()) {
    if (item.state === "new") return "Neu";
    return item.dueAt <= now ? "Fällig" : `in ${formatInterval(item.dueAt - now)}`;
  }

  function startQueue(ids) {
    if (!ids.length) return;
    const [firstId] = ids;
    const items = playlist.items.map(item => item.id === firstId ? { ...item, attempts: item.attempts + 1 } : item);
    savePlaylist({ ...playlist, items, activeQueue: ids, activeIndex: 0, activeStartedAt: Date.now() }, () => {
      location.assign(trainingPath(ids[0]));
    });
  }

  function makeButton(label, action, className = "") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `lfs-playlist-button ${className}`.trim();
    button.textContent = label;
    button.dataset.action = action;
    return button;
  }

  function clearHomeTick() {
    if (homeTickTimer !== null) {
      clearInterval(homeTickTimer);
      homeTickTimer = null;
    }
    if (timelineZoomFrame !== 0) {
      cancelAnimationFrame(timelineZoomFrame);
      timelineZoomFrame = 0;
    }
    timelinePieceElements.clear();
  }

  function restoreHomeSide() {
    clearTimeout(dueRefreshTimer);
    dueRefreshTimer = null;
    dueRefreshAt = null;
    clearHomeTick();
    homePanel?.remove();
    homePanel = null;
    homeSide?.querySelectorAll("[data-lfs-playlist-hidden]").forEach(element => {
      element.removeAttribute("data-lfs-playlist-hidden");
    });
    homeSide = null;
  }

  function restorePlaylistPage() {
    playlistPage?.remove();
    playlistPage = null;
    playlistPageLobby?.querySelectorAll("[data-lfs-playlist-page-hidden]").forEach(element => {
      element.removeAttribute("data-lfs-playlist-page-hidden");
    });
    playlistPageLobby = null;
    renderedPlaylistKey = null;
  }

  function syncHomePanel() {
    const lobby = document.querySelector("main.lobby");
    if (lobby && location.hash === "#puzzle-playlist") {
      restoreHomeSide();
      syncPlaylistPage(lobby);
      return;
    }

    restorePlaylistPage();
    if (lobby) syncMaiaHomeButton(lobby);
    syncLocalGameTiles(lobby);
    const side = lobby?.querySelector(".lobby__side") ?? null;
    if (side !== homeSide) {
      restoreHomeSide();
      if (!side) return;
      homeSide = side;
    }
    if (!homeSide) return;
    if (!homePanel || homePanel.parentElement !== homeSide) {
      homePanel = document.createElement("section");
      homePanel.id = homePanelId;
      homePanel.className = "lfs-playlist-card";
      homePanel.setAttribute("aria-label", "Rätsel-Playlist");
      homeSide.append(homePanel);
    }
    for (const child of homeSide.children) {
      if (child.id !== homePanelId && child.id !== "lfs-puzzle-favorites-panel" && child.id !== "lfs-study-favorites-panel" && child.id !== "lfs-game-favorites-panel" && !child.hasAttribute("data-lfs-playlist-hidden")) {
        child.dataset.lfsPlaylistHidden = "";
      }
    }
    renderHomePanel();
  }

  function syncPlaylistPage(lobby) {
    if (lobby !== playlistPageLobby) {
      restorePlaylistPage();
      playlistPageLobby = lobby;
    }
    for (const child of lobby.children) {
      if (child.id !== "lfs-puzzle-playlist-page" && !child.hasAttribute("data-lfs-playlist-page-hidden")) {
        child.dataset.lfsPlaylistPageHidden = "";
      }
    }
    if (!playlistPage || playlistPage.parentElement !== lobby) {
      playlistPage = document.createElement("section");
      playlistPage.id = "lfs-puzzle-playlist-page";
      playlistPage.className = "lfs-playlist-page";
      playlistPage.setAttribute("aria-label", "Rätsel-Playlist");
      lobby.append(playlistPage);
      renderedPlaylistKey = null;
    }
    renderPlaylistPage();
  }

  function timelineLetter(item) {
    if (item.state === "learning") return "b";
    if (item.state === "review" && item.reps < 3) return "r";
    if (item.state === "review") return "q";
    return "b";
  }

  function pieceAssetUrl(item) {
    return chrome.runtime.getURL(settings.getPieceAsset(pieceSettings, "w", timelineLetter(item)));
  }

  function nextDueProgress(now) {
    const future = playlist.items
      .filter(item => item.state !== "new" && item.dueAt > now)
      .sort((a, b) => a.dueAt - b.dueAt);
    const next = future[0];
    if (!next) return 1;
    const last = next.lastReviewedAt;
    if (!Number.isFinite(last) || last >= next.dueAt) return 1;
    return Math.max(0, Math.min(1, (next.dueAt - now) / (next.dueAt - last)));
  }

  function formatWindow(hours) {
    const minutes = Math.round(hours * 60);
    if (minutes < 60) return `${minutes} Min.`;
    return `${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 }).format(hours)} Std.`;
  }

  function updateHomeTimeline(now) {
    const wrapper = homePanel?.querySelector(".lfs-playlist-primary-wrap");
    const timeline = homePanel?.querySelector(".lfs-playlist-timeline");
    if (!wrapper || !timeline) return;
    const label = `Rätsel-Playlist (${dueItems(now).length})`;
    timeline.setAttribute("aria-label", label);
    const due = dueItems(now).length > 0;
    wrapper.dataset.due = String(due);
    const ring = due ? 1 : nextDueProgress(now);
    wrapper.style.setProperty("--lfs-home-ring", `${Math.round(ring * 100)}%`);
    const dueLeft = playlist.items
      .filter(item => item.state === "new" || item.dueAt <= now)
      .sort((a, b) => a.dueAt - b.dueAt);
    const dueCount = dueLeft.length;
    const dueCountElement = timeline.querySelector(".lfs-playlist-timeline-due-count");
    if (dueCountElement && dueCountElement.textContent !== String(dueCount)) {
      dueCountElement.textContent = String(dueCount);
    }
    timeline.dataset.windowHours = String(timelineWindowHours);
    timeline.setAttribute("aria-label", `${label}, Rad zoomen, Zeitfenster ${formatWindow(timelineWindowHours)}`);
    const legend = homePanel.querySelector(".lfs-playlist-timeline-legend");
    if (legend) {
      const legendEnd = legend.querySelector(".lfs-playlist-timeline-legend-end");
      if (legendEnd) legendEnd.textContent = `+${formatWindow(timelineWindowHours)}`;
      const tickKey = String(timelineWindowHours);
      if (legend.dataset.tickWindow !== tickKey) {
        legend.dataset.tickWindow = tickKey;
        const ticks = legend.querySelector(".lfs-playlist-timeline-ticks");
        if (ticks) {
          ticks.replaceChildren();
          const stepHours = timelineWindowHours <= 2 ? 1 / 6 : 1;
          for (let hours = 0; hours <= timelineWindowHours + 0.001; hours += stepHours) {
            const tick = document.createElement("span");
            const isHour = Math.abs(hours - Math.round(hours)) < 0.001;
            const isStart = hours < 0.001;
            tick.className = isStart ? "lfs-playlist-timeline-tick lfs-playlist-timeline-tick-hour lfs-playlist-timeline-tick-start"
              : isHour ? "lfs-playlist-timeline-tick lfs-playlist-timeline-tick-hour" : "lfs-playlist-timeline-tick";
            tick.style.left = `${Math.min((hours / timelineWindowHours) * 100, 100)}%`;
            ticks.append(tick);
          }
        }
      }
    }
    const windowMs = timelineWindowHours * 60 * 60 * 1000;
    const future = playlist.items
      .filter(item => item.state !== "new" && item.dueAt > now && item.dueAt <= now + windowMs)
      .sort((a, b) => a.dueAt - b.dueAt);
    const desiredIds = new Set(future.map(item => item.id));
    for (const [id, element] of [...timelinePieceElements.entries()]) {
      if (desiredIds.has(id)) continue;
      element.remove();
      timelinePieceElements.delete(id);
    }
    const width = timeline.clientWidth || 240;
    const baseSize = 18;
    const trackHeight = 30;
    const minSize = 6;
    const clusterGap = (baseSize / Math.max(width, 1)) * 100;
    const clusters = [];
    for (const item of future) {
      const xPx = timelineStartPx + ((item.dueAt - now) / windowMs) * Math.max(width - timelineStartPx, 1);
      const xPercent = (xPx / Math.max(width, 1)) * 100;
      const last = clusters.at(-1);
      if (last && Math.abs(xPercent - last.xPercent) < clusterGap) {
        last.items.push({ item, xPercent });
        last.xPercent = last.items.reduce((sum, entry) => sum + entry.xPercent, 0) / last.items.length;
      } else {
        clusters.push({ xPercent, items: [{ item, xPercent }] });
      }
    }
    const renderedIds = new Set();
    for (const cluster of clusters) {
      const count = cluster.items.length;
      const fitSize = Math.floor(trackHeight / count);
      let size = Math.min(baseSize, fitSize);
      if (size < minSize) size = minSize;
      const visible = Math.min(count, Math.floor(trackHeight / size));
      cluster.items.slice(0, visible).forEach((entry, index) => {
        renderedIds.add(entry.item.id);
        let element = timelinePieceElements.get(entry.item.id);
        if (!element) {
          element = document.createElement("img");
          element.className = "lfs-playlist-timeline-piece";
          element.dataset.id = entry.item.id;
          element.alt = "";
          element.setAttribute("aria-hidden", "true");
          timeline.append(element);
          timelinePieceElements.set(entry.item.id, element);
        }
        element.style.left = `${cluster.xPercent}%`;
        element.style.bottom = `${index * size}px`;
        element.style.width = `${size}px`;
        element.style.height = `${size}px`;
        const url = pieceAssetUrl(entry.item);
        if (element.dataset.asset !== url) {
          element.src = url;
          element.dataset.asset = url;
        }
      });
    }
    for (const [id, element] of [...timelinePieceElements.entries()]) {
      if (renderedIds.has(id)) continue;
      element.remove();
      timelinePieceElements.delete(id);
    }
  }

  function startHomeTick() {
    if (homeTickTimer !== null) return;
    homeTickTimer = window.setInterval(() => {
      if (!homePanel) return;
      updateHomeTimeline(Date.now());
    }, 1000);
  }

  function renderHomePanel() {
    if (!homePanel) return;
    const now = Date.now();
    scheduleDueRefresh(now);
    const label = `Rätsel-Playlist (${dueItems(now).length})`;
    if (homePanel.dataset.rendered) {
      updateHomeTimeline(now);
      startHomeTick();
      return;
    }
    homePanel.dataset.rendered = "true";
    const wrapper = document.createElement("div");
    wrapper.className = "lfs-playlist-primary-wrap";
    const timeline = makeButton(label, "open", "lfs-playlist-primary lfs-playlist-timeline");
    timeline.textContent = "";
    timeline.setAttribute("aria-label", label);
    const dueCountElement = document.createElement("span");
    dueCountElement.className = "lfs-playlist-timeline-due-count";
    dueCountElement.setAttribute("aria-hidden", "true");
    timeline.append(dueCountElement);
    timeline.addEventListener("wheel", event => {
      event.preventDefault();
      const deltaPx = event.deltaMode === 1 ? event.deltaY * 33
        : event.deltaMode === 2 ? event.deltaY * window.innerHeight
          : event.deltaY;
      const factor = Math.exp(deltaPx * 0.0012);
      timelineWindowHours = Math.min(48, Math.max(0.5, timelineWindowHours * factor));
      if (timelineZoomFrame !== 0) return;
      timelineZoomFrame = window.requestAnimationFrame(() => {
        timelineZoomFrame = 0;
        updateHomeTimeline(Date.now());
      });
    }, { passive: false });
    wrapper.append(timeline);
    const legend = document.createElement("div");
    legend.className = "lfs-playlist-timeline-legend";
    legend.setAttribute("aria-hidden", "true");
    const ticks = document.createElement("span");
    ticks.className = "lfs-playlist-timeline-ticks";
    const end = document.createElement("span");
    end.className = "lfs-playlist-timeline-legend-end";
    legend.append(ticks, end);
    homePanel.replaceChildren(
      wrapper,
      legend,
    );
    updateHomeTimeline(now);
    startHomeTick();
  }

  function syncMaiaHomeButton(lobby) {
    const computerButton = lobby.querySelector(".lobby__start__button--ai");
    if (!computerButton?.parentElement) {
      maiaHomeButton?.remove();
      maiaHomeButton = null;
      selfPlayHomeButton?.remove();
      selfPlayHomeButton = null;
      deploymentHomeButton?.remove();
      deploymentHomeButton = null;
      return;
    }
    if (!maiaHomeButton) {
      maiaHomeButton = document.createElement("button");
      maiaHomeButton.type = "button";
      maiaHomeButton.className = computerButton.className
        .replace("lobby__start__button--ai", "")
        .trim() + " lfs-maia-home-button";
      maiaHomeButton.textContent = "Lokal gegen Maia spielen";
      maiaHomeButton.setAttribute("aria-label", "Lokales Spiel gegen Maia öffnen");
      maiaHomeButton.addEventListener("click", () => openMaiaGame());
    }
    if (maiaHomeButton.parentElement !== computerButton.parentElement || maiaHomeButton.previousElementSibling !== computerButton) {
      computerButton.parentElement.insertBefore(maiaHomeButton, computerButton.nextSibling);
    }
    if (!selfPlayHomeButton) {
      selfPlayHomeButton = document.createElement("button");
      selfPlayHomeButton.type = "button";
      selfPlayHomeButton.className = maiaHomeButton.className;
      selfPlayHomeButton.textContent = "Self Play";
      selfPlayHomeButton.addEventListener("click", () => openMaiaGame("self-play"));
    }
    if (selfPlayHomeButton.parentElement !== computerButton.parentElement || selfPlayHomeButton.previousElementSibling !== maiaHomeButton) {
      computerButton.parentElement.insertBefore(selfPlayHomeButton, maiaHomeButton.nextSibling);
    }
    if (!deploymentHomeButton) {
      deploymentHomeButton = document.createElement("button");
      deploymentHomeButton.type = "button";
      deploymentHomeButton.className = maiaHomeButton.className;
      deploymentHomeButton.textContent = "Platzierschach";
      deploymentHomeButton.onclick = openDeploymentGame;
    }
    if (deploymentHomeButton.parentElement !== computerButton.parentElement || deploymentHomeButton.previousElementSibling !== selfPlayHomeButton) {
      computerButton.parentElement.insertBefore(deploymentHomeButton, selfPlayHomeButton.nextSibling);
    }
  }

  function openDeploymentGame() {
    openMaiaGame("deploymentchess");
  }

  function syncLocalGameTiles(lobby) {
    const pools = hideUserGames && lobby?.querySelector(".lobby__app__content.lpools:not(.lfs-local-game-tiles)");
    if (!pools) {
      localGameTiles?.remove();
      return;
    }
    if (!localGameTiles) {
      localGameTiles = document.createElement("div");
      localGameTiles.className = "lobby__app__content lpools lfs-local-game-tiles";
      for (const [mode, title, variant, subtitle] of [
        ["maia", "Maia", "standard", "Schach"],
        ["nova", "Nova", "standard", "Schach"],
        ["lc0", "odds", "standard", "Schach"],
        ["lc0", "Fischer random odds", "chess960", "Chess960"],
        ["self-play", "Self Play"],
        ["deploymentchess", "Platzierschach", "deploymentchess", "Gegen Fairy-Stockfish"],
      ]) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "lpool";
        const label = document.createElement("span");
        label.className = "lfs-local-game-title";
        label.textContent = title;
        button.append(label);
        if (subtitle) {
          const detail = document.createElement("span");
          detail.className = "lfs-local-game-variant";
          detail.textContent = subtitle;
          button.append(detail);
        } else {
          button.classList.add("lfs-local-game-self-play");
        }
        button.addEventListener("click", () => mode === "deploymentchess" ? openDeploymentGame() : openMaiaGame(mode, variant));
        localGameTiles.append(button);
      }
    }
    if (pools.nextElementSibling !== localGameTiles) pools.after(localGameTiles);
  }

  function openMaiaGame(mode, variant) {
    const selfPlay = mode === "self-play";
    const gameUrl = new URL(chrome.runtime.getURL(mode === "deploymentchess" ? "deployment-game.html" : "maia-game.html"));
    if (selfPlay) gameUrl.searchParams.set("mode", mode);
    else if (mode) gameUrl.searchParams.set("engine", mode);
    if (variant) gameUrl.searchParams.set("variant", variant);
    const userTag = document.querySelector("#user_tag");
    const account = userTag?.getAttribute("href")?.match(/^\/@\/([^/?#]+)/)?.[1] ?? userTag?.textContent.trim();
    if (!selfPlay && account) gameUrl.searchParams.set("player", account);
    if (maiaDialog && maiaFrame.src !== gameUrl.href) closeMaiaGame();
    localGameMode = mode;
    if (selfPlay && maiaFrame?.dataset.maiaLoaded === "true") {
      maiaFrame.contentWindow.postMessage({ type: "lfs-maia-restart-session" }, extensionOrigin());
    }
    if (!maiaDialog) {
      const title = selfPlay ? "Self Play" : "Spiel erstellen";
      maiaDialog = document.createElement("dialog");
      maiaDialog.className = "game-setup-dialog lfs-maia-game-dialog";
      maiaDialog.setAttribute("aria-label", title);
      const closeButton = document.createElement("button");
      closeButton.className = "close-button";
      closeButton.type = "button";
      closeButton.append(LichessIcons.create("close", 18));
      closeButton.setAttribute("aria-label", "Dialog schließen");
      closeButton.addEventListener("click", closeMaiaGame);
      maiaFrame = document.createElement("iframe");
      maiaFrame.className = "lfs-maia-game-frame";
      if (mode === "deploymentchess") maiaFrame.classList.add("lfs-deployment-frame");
      maiaFrame.title = title;
      maiaFrame.src = gameUrl.href;
      maiaFrame.addEventListener("load", () => {
        maiaFrame.dataset.maiaLoaded = "true";
        sendMaiaTheme();
        if (maiaBoard) maiaFrame.contentWindow.postMessage({ type: "lfs-maia-board-ready" }, extensionOrigin());
      });
      maiaDialog.append(closeButton);
      maiaDialog.append(maiaFrame);
      maiaDialog.addEventListener("click", event => {
        if (event.target === maiaDialog) maiaDialog.close();
      });
      document.body.append(maiaDialog);
      if (!maiaMessageListenerInstalled) {
        window.addEventListener("message", handleMaiaMessage);
        maiaMessageListenerInstalled = true;
      }
    }
    if (selfPlay) showMaiaGamePage();
    else if (!maiaDialog.open) maiaDialog.showModal();
    if (maiaFrame.dataset.maiaLoaded === "true") sendMaiaTheme();
  }

  function sendMaiaTheme(target = maiaFrame) {
    const themedElement = document.querySelector("main.lobby") ?? document.body;
    const computedStyle = window.getComputedStyle(themedElement);
    const variables = Object.fromEntries(maiaThemeProperties
      .map(name => [name, computedStyle.getPropertyValue(name).trim()])
      .filter(([, value]) => value));
    target.contentWindow.postMessage({
      type: "lfs-maia-theme",
      light: document.documentElement.classList.contains("light"),
      fontFamily: computedStyle.fontFamily,
      variables,
    }, chrome.runtime.getURL("").replace(/\/$/, ""));
  }

  function stepMaiaMove(key) {
    if (!maiaPage || !maiaTableState || maiaTaskActive || !["ArrowLeft", "ArrowRight"].includes(key)) return false;
    const delta = key === "ArrowLeft" ? -1 : 1;
    const { gameId, ply, moveCount } = maiaTableState;
    const action = localGameMode === "self-play"
      ? { action: "step", gameId, delta }
      : { action: "view", index: Math.max(0, Math.min(moveCount, ply + delta)) };
    maiaFrame.contentWindow.postMessage({ type: "lfs-maia-table-action", ...action }, extensionOrigin());
    return true;
  }

  function handleMaiaGameNavigation(event) {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
      || event.target?.isContentEditable || event.target?.closest?.("input, select, textarea, [role=textbox], [contenteditable='true']")) return;
    if (!stepMaiaMove(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation?.();
  }

  function renderMaiaBoardDetails(state) {
    // The board may defer an update until a previous flip has landed.
    // Trigger at application time, not when the iframe message arrives.
    if (typeof state.soundSan === "string") {
      const assignedOnly = !!(state.beforeFlip && localGameMode === "self-play" &&
        flipSettings.boardFlipEnabled && !flipSettings.disableAnimations && !document.hidden && !reducedMotion());
      document.dispatchEvent(new CustomEvent("lfs-local-sound", {
        detail: JSON.stringify({ san: state.soundSan, assignedOnly }),
      }));
    }
    const app = maiaPage?.querySelector(".round__app");
    if (app && typeof state.fen === "string") app.dataset.fen = state.fen;
    globalThis.LichessMovePreview?.setLocalPosition?.(state.previewGame, state.previewNode, (uci, commit) => {
      const from = uci.slice(0, 2), to = uci.slice(2, 4);
      if (!maiaFrame || maiaTaskActive || state.color !== state.turn || app?.dataset.fen !== state.fen ||
          !state.dests?.some(([key, targets]) => key === from && targets.includes(to))) return false;
      const promotion = ({ q: "queen", r: "rook", b: "bishop", n: "knight" })[uci[4]];
      if (commit) maiaFrame.contentWindow.postMessage({
        type: "lfs-maia-board-move", from, to, promotion,
        preview: { game: state.previewGame, node: state.previewNode, fen: state.fen }
      }, extensionOrigin());
      return true;
    });
    if (app && localGameMode === "self-play") {
      app.dataset.lfsSelfPlayTurn = state.turn === "black" ? "black" : "white";
      const face = app.querySelector("cg-container");
      if (face) face.style.color = `var(--lfs-${app.dataset.lfsSelfPlayTurn}-piece-color)`;
      document.dispatchEvent(new Event("lfs-self-play-turn-change"));
    }
    renderDeploymentTargets(state);
    maiaDropTargets = state.dropTargets ?? [];
    if (state.reserve && Object.values(state.reserve).some(side => side.some(piece => piece.count > 0))) {
      renderMaiaReserve(state.reserve, state.orientation);
    }
    else renderMaiaMaterial(state.fen, state.orientation);
    renderMaiaPromotionMenu(state.promotion, state.promotionPieces, state.promotionSquare, state.orientation);
    maiaPage?.removeAttribute("data-lfs-position-pending");
  }

  function setMaiaTaskView(hidden, showBoard) {
    maiaTaskActive = hidden;
    maiaTaskBoard = showBoard;
    renderMaiaTaskBoard();
    maiaPage?.toggleAttribute("data-lfs-maia-task", hidden);
    const side = maiaPage?.querySelector(".round__side");
    if (side) side.hidden = hidden;
    if (maiaTable) maiaTable.classList.toggle("lfs-maia-task-active", hidden);
    if (selfPlayZenActions) selfPlayZenActions.hidden = hidden;
    document.dispatchEvent(new Event("lfs-self-play-turn-change"));
    return showBoard ? maiaPage.querySelector(".lfs-maia-board-stack cg-container") : maiaFrame;
  }

  function handleMaiaMessage(event) {
    if (event.source !== maiaFrame?.contentWindow || event.origin !== extensionOrigin()) return;
    if (event.data?.type === "lfs-maia-game-clock" && localGameMode === "self-play") {
      showGameClocks(event.data.players);
    } else if (event.data?.type === "lfs-maia-timeout" && maiaPage) {
      const notice = document.createElement("div");
      notice.className = "lfs-clock-result";
      notice.setAttribute("role", "status");
      notice.textContent = event.data.message;
      document.body.append(notice);
      setTimeout(() => notice.remove(), 3500);
    } else if (event.data?.type === "lfs-maia-preview-end" && typeof event.data.game === "string") {
      globalThis.LichessMovePreview?.endGame?.(event.data.game);
    } else if (event.data?.type === "lfs-maia-preview-shortcut" && !maiaTaskActive) {
      if (!globalThis.LichessMovePreview?.handlePreviewShortcut(event.data)) stepMaiaMove(event.data.key);
    } else if (event.data?.type === "lfs-maia-board-state") {
      // Reveal and populate the board in one task. Never paint the previous
      // position between dismissing the variant picker and starting rotation.
      if (event.data.entering && maiaTaskActive) {
        maiaBoard?.cancelFlip();
        setMaiaTaskView(false, false);
      }
      if (maiaTaskActive) return;
      const state = maiaPage?.hasAttribute("data-lfs-position-pending") ? { ...event.data, instant: true } : event.data;
      maiaBoard?.update(state, renderMaiaBoardDetails,
        localGameMode === "self-play" ? { ...flipSettings, selfPlayTurnOutline: true } : flipSettings);
      boardVisibility?.update(event.data.clockId);
    }
    else if (event.data?.type === "lfs-maia-style-state") {
      const allowedKeys = new Set(["elo", "aggression", "defense", "sacrifice", "risk", "exchanges", "classical"]);
      const controls = Array.isArray(event.data.controls) ? event.data.controls.filter(control => allowedKeys.has(control?.key)) : [];
      if (JSON.stringify(controls) !== JSON.stringify(maiaStyleControls)) {
        maiaStylePanel?.remove();
        maiaStyleInputs.clear();
      }
      maiaStyleControls = controls;
      maiaStyle = Object.fromEntries(maiaStyleControls.map(({ key, min = 0, max = 100 }) => {
        const value = Number(event.data.style?.[key]);
        const fallback = key === "elo" ? 1420 : 50;
        return [key, Number.isFinite(value) ? Math.max(min, Math.min(max, Math.round(value))) : fallback];
      }));
      renderMaiaStylePanel();
    }
    else if (event.data?.type === "lfs-maia-table" && maiaTable) {
      const { status, moves, resign, choices, ply, pgn, undo, variations, canRemovePosition, sessionTimer } = event.data;
      setMaiaSessionTimer(sessionTimer);
      maiaTableState = { ply, moveCount: moves.length, gameId: event.data.gameId };
      const button = (label, action, index) => {
        const element = document.createElement("button");
        element.type = "button";
        element.className = "fbt";
        element.textContent = label;
        element.onclick = () => maiaFrame.contentWindow.postMessage({ type: "lfs-maia-table-action", action, index }, extensionOrigin());
        return element;
      };
      const iconButton = (label, icon, action, index) => {
        const element = button("", action, index);
        element.className = "fbt";
        element.append(LichessIcons.create(icon));
        element.title = label;
        element.setAttribute("aria-label", label);
        return element;
      };
      function createEndButton(host, action, gameId) {
        const draw = action === "draw";
        const icon = draw ? "draw" : "flag";
        const endButton = iconButton(draw ? "Partie remis beenden" : "Aufgeben", icon, action);
        endButton.classList.add(action);
        endButton.onclick = () => {
          // A change of intent cancels the other pending confirmation.
          host.querySelector(".act-confirm .no")?.click();
          const confirmation = document.createElement("div");
          confirmation.className = "act-confirm";
          const confirm = iconButton(draw ? "Remis bestätigen" : "Aufgeben bestätigen", icon, action);
          confirm.classList.add("yes");
          const cancel = iconButton("Abbrechen", "close");
          cancel.classList.add("no");
          const dismiss = () => {
            if (!confirmation.isConnected) return;
            const restoreFocus = confirmation.contains(document.activeElement);
            host.classList.remove("confirm");
            confirmation.replaceWith(endButton);
            if (restoreFocus) endButton.focus({ preventScroll: true });
          };
          const timer = setTimeout(dismiss, 3000);
          cancel.onclick = () => {
            clearTimeout(timer);
            dismiss();
          };
          confirmation.onkeydown = event => {
            if (event.key === "Escape") cancel.click();
          };
          confirm.onclick = () => {
            if (!confirmation.isConnected) return;
            clearTimeout(timer);
            dismiss();
            maiaFrame.contentWindow.postMessage({ type: "lfs-maia-table-action", action, gameId }, extensionOrigin());
          };
          confirmation.append(confirm, cancel);
          host.classList.add("confirm");
          endButton.replaceWith(confirmation);
          confirm.focus({ preventScroll: true });
        };
        return endButton;
      }
      function createRemoveButton() {
        const remove = iconButton("Stellung entfernen", "remove", "remove-position");
        remove.disabled = !canRemovePosition;
        return remove;
      }
      const replay = document.createElement("r7lv");
      const navigation = document.createElement("maxn");
      const spacer = document.createElement("div");
      spacer.className = "noop";
      navigation.append(spacer);
      for (const [label, icon, target] of [
        ["Erste Stellung", "first", 0], ["Vorheriger Zug", "previous", ply - 1],
        ["Nächster Zug", "next", ply + 1], ["Letzte Stellung", "last", moves.length]
      ]) {
        const control = iconButton(label, icon, "view", target);
        control.classList.add("repeatable");
        control.disabled = target < 0 || target > moves.length || target === ply;
        navigation.append(control);
      }
      navigation.append(spacer.cloneNode());
      const list = document.createElement("dv2x");
      for (const [index, san] of moves.entries()) {
        if (index % 2 === 0) {
          const number = document.createElement("ukxz");
          number.textContent = String(index / 2 + 1);
          list.append(number);
        }
        const move = document.createElement("aux8");
        move.classList.toggle("bfCf", ply === index + 1);
        const glyph = event.data.reviewData?.report?.symbols[index + 1];
        move.textContent = (san.startsWith("P") ? san.slice(1) : san) + (glyph?.symbol ?? "");
        if (glyph) {
          move.dataset.judgment = glyph.id;
          move.title = glyph.name;
        }
        move.tabIndex = 0;
        move.setAttribute("role", "button");
        move.setAttribute("aria-label", `Zug ${index + 1}: ${move.textContent}`);
        move.onclick = () => maiaFrame.contentWindow.postMessage({ type: "lfs-maia-table-action", action: "view", index: index + 1 }, extensionOrigin());
        move.onkeydown = event => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            move.click();
          }
        };
        list.append(move);
      }
      const info = document.createElement("p");
      info.className = "status";
      info.setAttribute("role", "status");
      info.textContent = status;
      const result = document.createElement("div");
      result.className = "result-wrap";
      result.append(info);
      const controls = document.createElement("div");
      controls.className = "follow-up";
      const selfPlay = localGameMode === "self-play";
      if (!selfPlay && !resign) {
        const setup = button("Neues Spiel", "back");
        setup.classList.add("new-opponent");
        controls.append(setup);
      }
      if (!selfPlay && typeof pgn === "string") {
        const analyse = button("Analyse", "");
        analyse.classList.add("lfs-bot-postgame-analysis");
        controls.classList.add("lfs-bot-postgame-actions");
        analyse.onclick = async () => {
          analyse.disabled = true;
          try {
            const session = await chrome.runtime.sendMessage({
              type: "lfs-bot-analysis-save", session: {
                pgn, color: event.data.color, endReason: event.data.endReason, names: event.data.names,
              },
            });
            if (!session?.id) throw new Error("Missing session");
            window.location.assign(`/analysis?lfs-bot-analysis=${session.id}`);
          } catch {
            info.textContent = "Die lokale Analyse konnte nicht geöffnet werden.";
            analyse.disabled = false;
          }
        };
        controls.append(analyse);
      }
      const actions = document.createElement("div");
      actions.className = "rcontrols";
      if (resign) {
        const icons = document.createElement("div");
        icons.className = "ricons";
        const takeback = iconButton("Rücknahme", "undo", "undo");
        takeback.classList.add("takeback-yes");
        takeback.disabled = !undo;
        const draw = iconButton("Remis anbieten", "draw", "");
        draw.classList.add("draw-yes");
        draw.disabled = true;
        icons.append(takeback, draw);
        icons.append(createEndButton(icons, "resign"));
        if (!selfPlay) icons.append(iconButton("Spiel-Erstellung", "setup", "back"));
        actions.append(icons);
      } else if (undo) controls.append(button("Rücknahme", "undo"));
      choices.forEach((label, index) => controls.append(button(label, "move", index)));
      if (event.data.deploymentReview) {
        const review = button(event.data.deploymentReview === "active" ? "Analyse schlie\u00dfen" : "Analyse", "deployment-review");
        review.classList.add("lfs-bot-postgame-analysis");
        controls.classList.add("lfs-bot-postgame-actions");
        controls.append(review);
        if (event.data.reviewData?.report && !event.data.reviewData.deep) {
          controls.append(button("Tiefer analysieren", "deployment-review-deep"));
        }
      }
      if (event.data.retry) controls.append(button("Erneut versuchen", "retry"));
      if (selfPlay || resign) {
        if (!selfPlayZenActions) {
          selfPlayZenActions = document.createElement("div");
          selfPlayZenActions.className = "lfs-self-play-zen-actions";
          globalThis.LichessBoardOverlay.getIconMenu().append(selfPlayZenActions);
        }
        selfPlayZenActions.hidden = maiaTaskActive;
        selfPlayZenActions.classList.remove("confirm");
        selfPlayZenActions.replaceChildren();
      } else {
        selfPlayZenActions?.remove();
        selfPlayZenActions = null;
      }
      if (selfPlay) {
        const remove = createRemoveButton();
        const addTask = button("Aufgabe hinzufügen", "add-task");
        addTask.onclick = openMaiaTaskDialog;
        addTask.classList.add("lfs-self-play-add-task");
        const openStatistics = () => {
          const dialog = document.createElement("dialog");
          dialog.className = "lfs-maia-task-dialog";
          dialog.style.cssText = "width:min(880px,94vw);padding:0;border:0;outline:0;border-radius:0;overflow:hidden";
          const frame = document.createElement("iframe");
          frame.title = "Self Play · Statistik";
          frame.src = chrome.runtime.getURL("self-play-stats.html");
          frame.style.cssText = "display:block;width:100%;height:min(86dvh,780px);border:0";
          frame.onload = () => sendMaiaTheme(frame);
          const close = button("", "dismiss");
          close.append(LichessIcons.create("close", 18));
          close.setAttribute("aria-label", "Statistik schließen");
          close.style.cssText = "position:absolute;top:15px;right:20px;border:0;background:transparent;color:inherit;opacity:.65;font-size:24px;cursor:pointer";
          close.onclick = () => dialog.close();
          dialog.onclose = () => dialog.remove();
          dialog.append(close, frame);
          document.body.append(dialog);
          dialog.showModal();
        };
        const statisticsButton = () => {
          const stats = button("", "statistics");
          stats.classList.add("lfs-self-play-statistics");
          stats.title = "Statistik";
          stats.setAttribute("aria-label", stats.title);
          stats.append(LichessIcons.create("stats"));
          stats.onclick = openStatistics;
          return stats;
        };
        controls.append(remove, addTask, statisticsButton(), button("Startseite", "close"));
        selfPlayZenActions.append(statisticsButton(), createRemoveButton());
      }
      if (resign) selfPlayZenActions.append(createEndButton(selfPlayZenActions, "resign"));
      if (selfPlay && resign) selfPlayZenActions.append(createEndButton(selfPlayZenActions, "draw", event.data.gameId));
      if (selfPlay && variations?.length) {
        const select = document.createElement("select");
        select.setAttribute("aria-label", "Gespeicherte Fortsetzungen");
        select.append(new Option("Fortsetzung ansehen", ""), ...variations.map(({ san, id }) => new Option(san, String(id))));
        select.onchange = () => {
          if (select.value) maiaFrame.contentWindow.postMessage({ type: "lfs-maia-table-action", action: "variation", index: Number(select.value) }, extensionOrigin());
        };
        controls.append(select);
      }
      const hadFocus = maiaTable.contains(document.activeElement);
      maiaTable.tabIndex = -1;
      const compact = document.createElement("div");
      compact.className = "col1-moves";
      const previous = iconButton("Vorheriger Zug", "previous", "view", ply - 1);
      const next = iconButton("Nächster Zug", "next", "view", ply + 1);
      previous.disabled = ply === 0;
      next.disabled = ply === moves.length;
      compact.append(previous, list, next);
      replay.append(navigation, compact);
      list.append(result);
      if (controls.children.length) actions.append(controls);
      const sessionClock = maiaSessionTimerConfig.enabled ? createMaiaSessionTimer() : null;
      if (localGameMode === "deploymentchess") {
        const graphSlot = maiaPage.querySelector(".lfs-deployment-graph-slot");
        if (!event.data.reviewData?.report) graphSlot.replaceChildren();
        const panel = document.createElement("section");
        panel.className = "lfs-deployment-review";
        const title = document.createElement("h2");
        title.textContent = "Fairy-Stockfish";
        panel.append(title, info);
        if (event.data.reviewData) {
          renderDeploymentReview(event.data.reviewData, panel, graphSlot, ply, moves, index => {
            maiaFrame.contentWindow.postMessage({ type: "lfs-maia-table-action", action: "view", index }, extensionOrigin());
          });
          panel.append(controls);
        }
        maiaStyleSide.replaceChildren(panel);
      }
      maiaTable.replaceChildren(...[gameClocks, sessionClock, replay, actions].filter(Boolean));
      updateMaiaSessionTimer();
      if (hadFocus) maiaTable.focus({ preventScroll: true });
      const active = list.querySelector(".bfCf");
      list.scrollTop = active ? active.offsetTop - list.offsetTop - list.clientHeight / 2 : 0;
      list.scrollLeft = active ? active.offsetLeft - list.offsetLeft - list.clientWidth / 2 : 0;
      maiaFrame.hidden = localGameMode !== "self-play";
    } else if (event.data?.type === "lfs-maia-sound") {
      const { san, name } = event.data;
      const synthOnly = !!(event.data.beforeFlip && localGameMode === "self-play" && maiaBoard &&
        flipSettings.boardFlipEnabled && !flipSettings.disableAnimations && !document.hidden && !reducedMotion());
      if (synthOnly && !globalThis.LichessSoundCatalog?.hasMoveSynth()) return;
      window.postMessage({ channel: "lfs-maia-sound", san, name, synthOnly }, location.origin);
    } else if (event.data?.type === "lfs-maia-task-saved") {
      if (!maiaTaskDialog?.open) return;
      if (!event.data.error) maiaTaskDialog.close();
      else {
        const status = maiaTaskDialog.querySelector('[role="status"]');
        status.textContent = event.data.error;
        status.hidden = false;
        maiaTaskDialog.querySelector('[type="submit"]').disabled = false;
      }
    } else if (event.data?.type === "lfs-maia-session-ended") {
      showMaiaSessionConfetti();
    } else if (event.data?.type === "lfs-maia-task-state") {
      const hidden = event.data.active === true;
      if (!hidden && !maiaTaskActive && !maiaPage?.querySelector("[data-lfs-self-play-flipping]")) return;
      const showBoard = hidden && event.data.showBoard === true;
      const swap = () => setMaiaTaskView(hidden, showBoard);
      if (hidden && event.data.flip && !maiaTaskActive && maiaBoard && maiaPage) {
        maiaBoard.transitionTo(swap, flipSettings, event.data.finishedTransition);
      } else {
        maiaBoard?.cancelFlip();
        swap();
      }
    } else if (event.data?.type === "lfs-maia-session-timer") {
      setMaiaSessionTimer(event.data.sessionTimer);
      maiaTable?.classList.toggle("lfs-maia-task-active", maiaTaskActive);
    } else if (event.data?.type === "lfs-maia-game-started") showMaiaGamePage();
    else if (event.data?.type === "lfs-maia-setup") {
      if (localGameMode !== "self-play" && document.documentElement.hasAttribute("data-lfs-zen-mode")) {
        document.dispatchEvent(new Event("lfs-maia-setup-open"));
      }
      restoreMaiaGamePage();
      maiaDialog.classList.remove("lfs-maia-game-dialog--playing");
      if (localGameMode !== "self-play" && !maiaDialog.open) maiaDialog.showModal();
    } else if (event.data?.type === "lfs-maia-close") closeMaiaGame();
  }

  function showMaiaGamePage() {
    if (maiaPage) return;
    const lobby = document.querySelector("main.lobby");
    if (!lobby || typeof lobby.moveBefore !== "function") {
      maiaDialog.classList.add("lfs-maia-game-dialog--playing");
      if (localGameMode === "self-play") maiaDialog.setAttribute("open", "");
      return;
    }
    if (maiaDialog.open) maiaDialog.close();
    maiaLobby = lobby;
    maiaPage = document.createElement("section");
    maiaPage.id = "lfs-maia-game-page";
    const variant = new URL(maiaFrame.src).searchParams.get("variant") || "standard";
    maiaPage.setAttribute("data-lfs-local-mode", (localGameMode || "maia") + ":" + variant);
    maiaPage.className = "lfs-maia-game-page";
    if (localGameMode !== "self-play") maiaPage.setAttribute("data-lfs-local-bot", "");
    else maiaPage.setAttribute("data-lfs-self-play", "");
    maiaPage.setAttribute("aria-label", localGameMode === "self-play" ? "Self Play" : "Lokale Partie");
    for (const child of maiaLobby.children) child.setAttribute("data-lfs-maia-game-hidden", "");
    maiaLobby.append(maiaPage);
    // Moving a connected iframe with append() reloads its document.
    maiaPage.moveBefore(maiaFrame, null);
    maiaPage.toggleAttribute("data-lfs-maia-task", maiaTaskActive);
    const page = maiaPage;
    const frame = maiaFrame;
    if (!page.prepend) return;
    const boardElement = document.createElement("div");
    boardElement.className = "round__app__board main-board";
    const ground = document.createElement("div");
    maiaPromotionMenu = document.createElement("div");
    maiaPromotionMenu.id = "promotion-choice";
    maiaPromotionMenu.className = "lfs-maia-promotion-menu";
    maiaPromotionMenu.hidden = true;
    boardElement.append(ground, maiaPromotionMenu);
    const boardStack = document.createElement("div");
    boardStack.className = "lfs-maia-board-stack";
    maiaMaterialTop = document.createElement("div");
    maiaMaterialTop.className = "material material-top";
    maiaMaterialBottom = document.createElement("div");
    maiaMaterialBottom.className = "material material-bottom";
    boardStack.append(maiaMaterialTop, boardElement, maiaMaterialBottom);
    void import(chrome.runtime.getURL("dist/maia-board.js")).then(({ createBoard }) => {
      if (maiaPage !== page) return;
      const side = document.createElement("aside");
      side.className = "round__side";
      maiaStyleSide = side;
      maiaStylePanel = null;
      maiaStyleInputs = new Map();
      renderMaiaStylePanel();
      const app = document.createElement("div");
      app.className = "round__app";
      maiaTable = document.createElement("div");
      maiaTable.className = "round__app__table";
      if (localGameMode !== "self-play") frame.classList.add("round__app__table");
      page.classList.add("round");
      page.setAttribute("data-lfs-maia-layout-pending", "");
      // Chessground initially mounts the standard position, even on resume.
      page.setAttribute("data-lfs-position-pending", "");
      document.dispatchEvent(new Event("lfs-maia-round-layout"));
      page.prepend(side, app);
      if (localGameMode === "deploymentchess") {
        const graphSlot = document.createElement("div");
        graphSlot.className = "lfs-deployment-graph-slot";
        boardStack.append(graphSlot);
      }
      app.append(boardStack, maiaTable);
      maiaBoardResize = new ResizeObserver(([entry]) => {
        if (entry.contentRect.height > 0) app.style.setProperty("--lfs-maia-table-height", `${entry.contentRect.height}px`);
      });
      maiaBoardResize.observe(boardStack);
      renderMaiaTaskBoard();
      maiaTable.classList.toggle("lfs-maia-task-active", maiaTaskActive);
      setMaiaSessionTimer(maiaSessionTimerConfig);
      if (localGameMode !== "self-play") app.moveBefore(frame, null);
      window.scrollTo({ top: 0, behavior: "instant" });
      maiaBoard = createBoard(ground, (from, to) => {
        frame.contentWindow.postMessage({ type: "lfs-maia-board-move", from, to }, extensionOrigin());
      }, square => {
        if (maiaDropTargets.includes(square)) frame.contentWindow.postMessage({ type: "lfs-maia-drop-square", square }, extensionOrigin());
      });
      renderMaiaTaskBoard();
      if (localGameMode === "self-play") {
        boardVisibility = watchPlayableBoard(boardElement, frame);
        prepareFlipSound();
      }
      frame.contentWindow.postMessage({ type: "lfs-maia-board-ready" }, extensionOrigin());
    }).catch(error => {
      boardElement.remove();
      console.error("Maia Chessground:", error);
    });
  }

  function renderMaiaPromotionMenu(labels, pieces, square, orientation) {
    if (!maiaPromotionMenu) return;
    maiaPromotionMenu.replaceChildren();
    const pieceLetters = { queen: "q", rook: "r", bishop: "b", knight: "n" };
    if (!Array.isArray(labels) || !labels.length || !Array.isArray(pieces) || pieces.length !== labels.length
      || pieces.some(role => !pieceLetters[role]) || !/^[a-h][18]$/.test(square ?? "")) {
      maiaPromotionMenu.hidden = true;
      return;
    }
    const file = square.charCodeAt(0) - 97;
    const rank = Number(square[1]);
    const color = rank === 8 ? "w" : "b";
    const column = orientation === "black" ? 7 - file : file;
    const row = orientation === "black" ? rank - 1 : 8 - rank;
    labels.forEach((label, index) => {
      const choice = document.createElement("button");
      choice.type = "button";
      choice.style.left = `${column * 12.5}%`;
      choice.style.top = `${(row + (row === 7 ? -index : index)) * 12.5}%`;
      choice.setAttribute("aria-label", `Umwandeln in ${label}`);
      choice.title = label;
      const rankAtChoice = rank === 8 ? rank - index : rank + index;
      choice.dataset.lfsPromotionTone = (file + rankAtChoice) % 2 === 0 ? "light" : "dark";
      const image = document.createElement("piece");
      image.className = `${color === "w" ? "white" : "black"} ${pieces[index]}`;
      image.setAttribute("aria-hidden", "true");
      choice.append(image);
      choice.onclick = () => maiaFrame.contentWindow.postMessage({
        type: "lfs-maia-table-action", action: "promotion", index,
      }, extensionOrigin());
      maiaPromotionMenu.append(choice);
    });
    maiaPromotionMenu.hidden = false;
  }

  const deploymentLetters = { king: "k", queen: "q", rook: "r", bishop: "b", knight: "n", pawn: "p" };

  function deploymentAsset(color, role) {
    return chrome.runtime.getURL(settings.getPieceAsset(pieceSettings, color[0], deploymentLetters[role]));
  }

  function renderDeploymentReview({ completed, total, report, error, deep }, panel, graphSlot, ply, moves, selectPly) {
    if (!report) {
      const progress = document.createElement("p");
      progress.textContent = error || (deep ? "Vertiefte Analyse" : "Schnellanalyse") + " \u00b7 " + completed + " / " + total + " Stellungen";
      panel.append(progress);
      return;
    }
    let canvas = graphSlot.querySelector("canvas");
    const data = JSON.stringify(report.scores.map((cp, index) => ({
      ply: index, san: moves[index - 1], eval: report.mates?.[index] == null ? { cp } : { mate: report.mates[index] },
      glyphs: report.symbols[index] ? [report.symbols[index]] : undefined,
    })));
    if (canvas?.dataset.nodes !== data) {
      graphSlot.replaceChildren();
      const container = document.createElement("div");
      container.id = "acpl-chart-container";
      container.className = "analysis-chart";
      canvas = document.createElement("canvas");
      canvas.id = "acpl-chart";
      canvas.dataset.nodes = data;
      canvas.addEventListener("lfs-deployment-chart-select", event => selectPly(event.detail));
      container.append(canvas);
      graphSlot.append(container);
      if (report.baseline) {
        const caption = document.createElement("p");
        caption.textContent = "Bewertung relativ zur Startvorgabe";
        graphSlot.append(caption);
      }
    }

    const summary = maiaStyleSide.querySelector(".advice-summary") ?? document.createElement("div");
    if (summary.dataset.report !== data) {
      summary.className = "advice-summary";
      summary.dataset.report = data;
      summary.replaceChildren();
      for (const [color, label] of [["white", "Wei\u00df"], ["black", "Schwarz"]]) {
        const side = report[color];
        const element = document.createElement("div");
        element.className = "advice-summary__side";
        const title = document.createElement("div");
        title.className = "advice-summary__player";
        const icon = document.createElement("icon");
        icon.className = "is color-icon text " + color;
        title.append(icon, label);
        const sections = document.createElement("div");
        sections.className = "advice-summary__sections";
        const losses = document.createElement("div");
        losses.className = "advice-summary__acpl";
        for (const [kind, symbol, singular, plural] of [
          ["inaccuracy", "?!", "Ungenauigkeit", "Ungenauigkeiten"],
          ["mistake", "?", "Fehler", "Fehler"], ["blunder", "??", "Patzer", "Patzer"],
        ]) {
          const count = side[kind];
          const row = reviewStat(losses, "advice-summary__error", count, count === 1 ? singular : plural);
          row.classList.add(...(count ? ["symbol", kind] : ["no-error"]));
          if (count) {
            row.dataset.symbol = symbol;
            row.dataset.color = color;
            row.onclick = () => {
              const candidates = report.symbols.flatMap((glyph, index) =>
                glyph?.symbol === symbol && index % 2 === Number(color === "white") ? [index] : []);
              selectPly(candidates.find(index => index > maiaTableState.ply) ?? candidates[0]);
            };
          }
        }
        reviewStat(losses, "", side.acpl, "\u00d8 Zentibauernverlust");
        const accuracy = document.createElement("div");
        accuracy.className = "advice-summary__accuracy";
        reviewStat(accuracy, "advice-summary__phase", side.accuracy == null ? "?" : side.accuracy + "%", "Genauigkeit");
        sections.append(losses, accuracy);
        element.append(title, sections);
        summary.append(element);
      }
    }
    panel.append(summary);
    canvas.dataset.ply = String(ply);
    // The native chart binds its advice highlights to the mounted summary.
    queueMicrotask(() => { if (canvas.isConnected) canvas.dispatchEvent(new Event("lfs-deployment-chart", { bubbles: true })); });
  }

  function reviewStat(container, className, value, label) {
    const row = document.createElement("div");
    row.className = className;
    const number = document.createElement("strong");
    number.textContent = value;
    const text = document.createElement("span");
    text.textContent = label;
    row.append(number, text);
    container.append(row);
    return row;
  }

  function renderDeploymentTargets({ reserve, orientation, turn, dropTargets }) {
    const board = maiaPage?.querySelector(".main-board cg-board");
    if (!board) return;
    board.querySelector(".lfs-drop-layer")?.remove();
    board.onpointermove = board.onpointerleave = null;
    const selected = reserve?.[turn]?.find(piece => piece.selected);
    if (!selected || !dropTargets?.length) return;

    const cells = dropTargets.map(square => {
      const file = square.charCodeAt(0) - 97;
      const rank = Number(square[1]) - 1;
      return orientation === "white" ? { row: 7 - rank, col: file } : { row: rank, col: 7 - file };
    });
    const allowed = new Set(cells.map(({ row, col }) => row * 8 + col));
    const layer = document.createElement("div");
    layer.className = "lfs-drop-layer";
    layer.setAttribute("aria-hidden", "true");
    const outline = globalThis.LichessSelectedPieceWedge?.createDropOutline?.(cells, turn[0]);
    if (outline) layer.append(outline);
    const ghost = document.createElement("span");
    ghost.style.maskImage = 'url("' + deploymentAsset(turn, selected.role) + '")';
    ghost.style.backgroundColor = "var(--lfs-" + turn + "-piece-color)";
    ghost.hidden = true;
    layer.append(ghost);
    board.append(layer);
    board.onpointermove = event => {
      const rect = board.getBoundingClientRect();
      const col = Math.floor(8 * (event.clientX - rect.left) / rect.width);
      const row = Math.floor(8 * (event.clientY - rect.top) / rect.height);
      ghost.hidden = col < 0 || col > 7 || !allowed.has(row * 8 + col);
      if (!ghost.hidden) ghost.style.transform = "translate(" + col * 100 + "%," + row * 100 + "%)";
    };
    board.onpointerleave = () => { ghost.hidden = true; };
  }

  function renderMaiaReserve(reserve, orientation) {
    for (const [element, color] of [[maiaMaterialBottom, orientation], [maiaMaterialTop, orientation === 'white' ? 'black' : 'white']]) {
      if (!element) continue;
      const buttons = reserve[color].map(piece => {
        const button = document.createElement('button');
        button.type = 'button';
        const icon = document.createElement("span");
        icon.style.maskImage = 'url("' + deploymentAsset(color, piece.role) + '")';
        icon.style.backgroundColor = "var(--lfs-" + color + "-piece-color)";
        button.dataset.reserveRole = piece.role;
        button.dataset.reserveColor = color;
        button.classList.toggle("empty", !piece.count);
        button.title = piece.label + " × " + piece.count;
        button.setAttribute("aria-label", button.title);
        button.append(icon, String(piece.count));
        button.disabled = !piece.enabled;
        button.setAttribute('aria-pressed', piece.selected);
        button.onclick = () => maiaFrame.contentWindow.postMessage({ type: 'lfs-maia-reserve-role', role: piece.role }, extensionOrigin());
        return button;
      });
      element.classList.add("lfs-deployment-reserve");
      element.replaceChildren(...buttons);
    }
  }

  function renderMaiaMaterial(fen, orientation) {
    maiaMaterialTop?.classList.remove("lfs-deployment-reserve");
    maiaMaterialBottom?.classList.remove("lfs-deployment-reserve");
    if (!maiaMaterialTop || !maiaMaterialBottom) return;
    globalThis.LichessMovePreviewBoard.renderMaterial(maiaMaterialTop, maiaMaterialBottom, fen, orientation === "black");
  }

  function extensionOrigin() {
    return chrome.runtime.getURL("").replace(/\/$/, "");
  }

  function renderMaiaStylePanel() {
    if (localGameMode === "self-play" || !maiaStyleSide || !maiaStyleControls.length) return;
    if (maiaStylePanel?.isConnected) {
      for (const [key, input] of maiaStyleInputs) {
        input.value = String(maiaStyle[key]);
        input.nextElementSibling.textContent = `${maiaStyle[key]}${key === "elo" ? " Elo" : "%"}`;
      }
      return;
    }

    maiaStylePanel = document.createElement("section");
    maiaStylePanel.className = "lfs-maia-style-panel";
    maiaStylePanel.setAttribute("aria-labelledby", "lfs-maia-style-title");
    const heading = document.createElement("h2");
    heading.id = "lfs-maia-style-title";
    heading.textContent = "Spielstil";
    const note = document.createElement("p");
    note.textContent = "50 entspricht einem neutralen Stil. Änderungen gelten für den nächsten Zug des Gegners.";
    maiaStylePanel.append(heading, note);

    const controls = document.createElement("div");
    controls.className = "lfs-maia-style-controls";
    for (const control of maiaStyleControls) {
      const label = document.createElement("label");
      label.className = "lfs-maia-style-control";
      const title = document.createElement("span");
      title.className = "lfs-maia-style-control-title";
      title.textContent = control.label;
      const input = document.createElement("input");
      input.type = "range";
      input.min = String(control.min ?? 0);
      input.max = String(control.max ?? 100);
      input.step = String(control.step ?? 1);
      input.value = String(maiaStyle[control.key]);
      input.setAttribute("aria-label", control.label);
      const value = document.createElement("output");
      const unit = control.key === "elo" ? " Elo" : "%";
      value.textContent = `${input.value}${unit}`;
      input.addEventListener("input", () => {
        maiaStyle[control.key] = Number(input.value);
        value.textContent = `${input.value}${unit}`;
        publishMaiaStyle();
      });
      input.addEventListener("change", () => publishMaiaStyle(true));
      const ends = document.createElement("span");
      ends.className = "lfs-maia-style-ends";
      const low = document.createElement("span");
      low.textContent = control.low;
      const high = document.createElement("span");
      high.textContent = control.high;
      ends.append(low, high);
      label.append(title, input, value, ends);
      controls.append(label);
      maiaStyleInputs.set(control.key, input);
    }
    maiaStylePanel.append(controls);
    maiaStyleSide.replaceChildren(maiaStylePanel);
  }

  function publishMaiaStyle(persist = false) {
    maiaFrame?.contentWindow.postMessage({ type: "lfs-maia-style-update", style: maiaStyle, persist }, extensionOrigin());
  }

  function restoreMaiaGamePage() {
    globalThis.LichessMovePreview?.setLocalPosition?.(null, null);
    maiaTaskDialog?.close();
    boardVisibility?.destroy();
    boardVisibility = null;
    gameClocks = null;
    maiaBoardResize?.disconnect();
    maiaBoardResize = null;
    clearInterval(maiaSessionTimerInterval);
    maiaSessionTimerInterval = undefined;
    maiaSessionTimerConfig = { enabled: false, startedAt: null, durationMs: 0 };
    maiaTaskActive = false;
    maiaTaskBoard = false;
    if (maiaPage && localGameMode === "self-play" && document.documentElement.hasAttribute?.("data-lfs-zen-mode")) {
      document.dispatchEvent(new Event("lfs-self-play-zen-end"));
    }
    selfPlayZenActions?.remove();
    selfPlayZenActions = null;
    maiaBoard?.destroy();
    maiaBoard = null;
    maiaDropTargets = [];
    maiaPromotionMenu = null;
    maiaMaterialTop = null;
    maiaMaterialBottom = null;
    maiaTable = null;
    maiaTableState = null;
    maiaStyleSide = null;
    maiaStylePanel = null;
    maiaStyleInputs = new Map();
    if (maiaPage) {
      maiaFrame.classList.remove("round__app__table");
      maiaFrame.hidden = false;
      maiaDialog.moveBefore(maiaFrame, null);
    }
    maiaPage?.remove();
    if (maiaPage) document.dispatchEvent(new Event("lfs-maia-round-layout-end"));
    maiaPage = null;
    maiaLobby?.querySelectorAll("[data-lfs-maia-game-hidden]").forEach(element => {
      element.removeAttribute("data-lfs-maia-game-hidden");
    });
    maiaLobby = null;
  }

  function closeMaiaGame() {
    restoreMaiaGamePage();
    if (maiaDialog?.open) maiaDialog.close();
    maiaDialog?.remove();
    maiaDialog = null;
    maiaFrame = null;
  }

  function handleSelfPlayHomeLink(event) {
    if (!maiaPage || localGameMode !== "self-play" || event.defaultPrevented || event.button !== 0
      || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.("a[href]");
    if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
    const destination = new URL(link.href, location.href);
    if (destination.origin !== location.origin || destination.search || destination.hash
      || !/^\/(?:[a-z]{2,3}(?:-[a-z0-9]+)*\/?)?$/i.test(destination.pathname)
      || (link.id !== "lfs-zen-home" && destination.pathname.replace(/\/$/, "") !== location.pathname.replace(/\/$/, ""))) return;
    event.preventDefault();
    maiaFrame.contentWindow.postMessage({ type: "lfs-maia-table-action", action: "close" }, extensionOrigin());
  }

  function renderPlaylistPage() {
    if (!playlistPage) return;
    const scrollTop = playlistPage.querySelector(".lfs-playlist-list")?.scrollTop ?? 0;
    const now = Date.now();
    scheduleDueRefresh(now);
    const dueCount = playlist.items.filter(item => item.state !== "new" && item.dueAt <= now).length;
    const newCount = playlist.items.filter(item => item.state === "new").length;
    const readyCount = dueCount + newCount;
    const solvedCount = playlist.items.reduce((total, item) => total + item.reps, 0);
    const attemptCount = playlist.items.reduce((total, item) => total + item.attempts, 0);
    const viewKey = JSON.stringify([playlist.items, playlist.activeQueue, playlist.activeIndex, dueCount, newCount]);
    if (renderedPlaylistKey === viewKey) return;
    renderedPlaylistKey = viewKey;

    const header = document.createElement("header");
    header.className = "lfs-playlist-page-header";
    const title = document.createElement("h1");
    title.textContent = "Rätsel-Playlist";
    header.append(title, makeButton("Startseite", "home", "lfs-playlist-quiet"));
    const score = document.createElement("div");
    score.className = "lfs-playlist-score";
    const scoreValue = document.createElement("strong");
    scoreValue.textContent = `${solvedCount} / ${attemptCount}`;
    const scoreLabel = document.createElement("small");
    scoreLabel.textContent = "Gelöst / Versuche";
    score.append(scoreValue, scoreLabel);
    header.insertBefore(score, header.lastElementChild);
    const summary = document.createElement("p");
    summary.className = "lfs-playlist-page-summary";
    summary.textContent = `${playlist.items.length} Rätsel · ${dueCount} fällig · ${newCount} neu`;
    playlistPage.replaceChildren(header, summary);

    if (!playlist.items.length) {
      const empty = document.createElement("p");
      empty.className = "lfs-playlist-empty";
      empty.textContent = "Speichere Rätsel über den Playlist-Button unter dem Spielfeld.";
      playlistPage.append(empty);
      return;
    }

    const list = document.createElement("ol");
    list.className = "lfs-playlist-list";
    list.tabIndex = 0;
    list.setAttribute("aria-label", "Gespeicherte Rätsel");
    playlist.items.forEach((entry, index) => {
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.href = trainingPath(entry.id);
      link.textContent = `Rätsel ${index + 1}`;
      link.dataset.action = "play";
      link.dataset.id = entry.id;
      const status = document.createElement("small");
      status.className = "lfs-playlist-item-status";
      status.textContent = dueLabel(entry, now);
      status.dataset.ready = String(isDue(entry, now));
      const score = document.createElement("span");
      score.className = "lfs-playlist-item-score";
      score.textContent = `${entry.reps} / ${entry.attempts}`;
      score.title = "Gelöst / Versuche";
      const remove = makeButton("", "remove", "lfs-playlist-remove");
      remove.append(LichessIcons.create("close", 16));
      remove.title = "Aus Playlist entfernen";
      remove.setAttribute("aria-label", `Rätsel ${index + 1} aus Playlist entfernen`);
      remove.dataset.id = entry.id;
      item.append(link, status, score, remove);
      list.append(item);
    });
    const actions = document.createElement("div");
    actions.className = "lfs-playlist-page-actions";
    actions.append(
      makeButton(`Trainieren (${readyCount})`, "start-due", "lfs-playlist-primary"),
      makeButton("Alle spielen", "start-all", "lfs-playlist-quiet"),
    );
    actions.querySelector('[data-action="start-due"]').disabled = readyCount === 0;
    playlistPage.append(actions, list);
    list.scrollTop = scrollTop;
  }

  function scheduleDueRefresh(now) {
    const nextDueAt = playlist.items
      .filter(item => item.state !== "new" && item.dueAt > now)
      .reduce((nearest, item) => Math.min(nearest, item.dueAt), Infinity);
    const target = Number.isFinite(nextDueAt) ? nextDueAt : null;
    if (target === dueRefreshAt) return;
    clearTimeout(dueRefreshTimer);
    dueRefreshAt = target;
    dueRefreshTimer = target === null ? null : setTimeout(() => {
      dueRefreshAt = null;
      dueRefreshTimer = null;
      render();
    }, Math.min(target - now, 2147483647));
  }

  function ensureHomeClickHandler() {
    if (!homePanel || homePanel.dataset.handlerBound) return;
    homePanel.dataset.handlerBound = "true";
    homePanel.addEventListener("click", event => {
      const control = event.target.closest("[data-action]");
      if (control?.dataset.action === "open") {
        const ready = dueItems();
        if (ready.length) startQueue(ready.map(item => item.id));
        else location.hash = "puzzle-playlist";
      } else if (control?.dataset.action === "blunders") {
        document.dispatchEvent(new CustomEvent("lfs-blunder-open"));
      }
    });
  }

  function ensurePlaylistPageClickHandler() {
    if (!playlistPage || playlistPage.dataset.handlerBound) return;
    playlistPage.dataset.handlerBound = "true";
    playlistPage.addEventListener("click", event => {
      const control = event.target.closest("[data-action]");
      if (!control) return;
      const id = control.dataset.id;
      if (control.dataset.action === "home") {
        location.hash = "";
      } else if (control.dataset.action === "start-due") {
        startQueue(dueItems().map(item => item.id));
      } else if (control.dataset.action === "start-all") {
        const ordered = [...playlist.items].sort((a, b) => {
          if (a.state === "new" && b.state !== "new") return 1;
          if (b.state === "new" && a.state !== "new") return -1;
          return a.dueAt - b.dueAt;
        });
        startQueue(ordered.map(item => item.id));
      } else if (control.dataset.action === "play") {
        event.preventDefault();
        const item = playlist.items.find(item => item.id === id);
        if (item) startQueue([item.id]);
      } else if (control.dataset.action === "remove") {
        removePlaylistItem(id);
      }
    });
  }

  function removePlaylistItem(removedId) {
    if (!playlist.items.some(item => item.id === removedId)) return;
    const items = playlist.items.filter(item => item.id !== removedId);
    const queueIndex = playlist.activeQueue.indexOf(removedId);
    const activeQueue = playlist.activeQueue.filter((id, index) => id !== removedId || index === playlist.activeIndex);
    let activeIndex = playlist.activeIndex;
    if (activeIndex !== null && queueIndex >= 0 && queueIndex < activeIndex) activeIndex--;
    savePlaylist({ ...playlist, items, activeQueue: activeIndex === null ? [] : activeQueue, activeIndex });
  }

  let lastIntroId, stopIntro, previousPuzzle, waitingForSize, unmeasuredBoard;
  let preparedHistory;

  // On the first puzzle there is no previous board to cover the page.
  // Mark the short interval before the controller mounts its Chessground too.
  function expectFirstPuzzle() {
    const root = document.documentElement;
    if (!root || lastIntroId || document.hidden || reducedMotion()) return;
    const pending = new AbortController();
    const clear = () => {
      if (root.getAttribute("data-lfs-puzzle-intro-active") === "pending") {
        root.removeAttribute("data-lfs-puzzle-intro-active");
      }
      pending.abort();
      clearTimeout(timer);
    };
    const timer = setTimeout(clear, 3000);
    root.setAttribute("data-lfs-puzzle-intro-active", "pending");
    for (const type of ["pointerdown", "keydown", "visibilitychange"]) {
      document.addEventListener(type, clear, { capture: true, signal: pending.signal });
    }
  }

  function preparePuzzleHistory(id, root) {
    if (preparedHistory?.id === id && preparedHistory.root === root) return preparedHistory;
    preparedHistory?.controller.abort();
    const controller = new AbortController();
    const { signal } = controller;
    const position = loadPuzzleBoard().then(async ({ puzzleHistory }) => {
      if (signal.aborted) return;
      let data;
      try { data = JSON.parse(document.querySelector("#page-init-data")?.textContent || "{}").data; }
      catch { /* An in-page puzzle can still provide the move list. */ }
      if (data?.puzzle?.id === id && data.game?.pgn) {
        const history = puzzleHistory(data.game.pgn, data.puzzle.initialPly);
        if (history) return history;
      }
      const moves = [...root.querySelectorAll(".puzzle__tools move, .puzzle__moves move, .puzzle__moves kwdb, .puzzle__tools san")]
        .filter(el => !el.querySelector("move, kwdb, san"));
      if (moves.length) {
        const history = puzzleHistory(moves.map(el => el.textContent.trim()).join(" "));
        if (history) return history;
      }
      if (/^[a-zA-Z0-9]{5}$/.test(id)) {
        const response = await fetch("/api/puzzle/" + id, { signal: AbortSignal.any([signal, AbortSignal.timeout(450)]) });
        if (response.ok) {
          const info = await response.json();
          if (info.puzzle?.id === id && info.game?.pgn) return puzzleHistory(info.game.pgn, info.puzzle.initialPly);
        }
      }
    }).catch(() => undefined); // A missing history falls back to the live face.
    return preparedHistory = { id, root, controller, position };
  }

  function paintedFaces(signal) {
    return new Promise(resolve => {
      let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(resolve); });
      signal.addEventListener("abort", () => { cancelAnimationFrame(frame); resolve(); }, { once: true });
    });
  }

  // The cover is already attached while Zen centers the new board. Prepare
  // the invisible replay there, including its pre-paint, in those same frames.
  function warmPuzzleFace(history, board, config) {
    const overlay = waitingBoard;
    const wrap = board.closest(".cg-wrap");
    if (!overlay || overlay.parentElement !== wrap || history.warming === overlay) return;
    history.warming = overlay;
    const { signal } = history.controller;
    Promise.all([history.position, loadPuzzleBoard()]).then(([position, api]) => {
      if (!position || signal.aborted || overlay !== waitingBoard || !board.isConnected || lastIntroId === history.id) return;
      const orientation = wrap.classList.contains("orientation-black") ? "black" : "white";
      const incoming = api.prepareIncomingFace(overlay, { orientation, ...position }, config, board);
      history.warm = { board, config, orientation, overlay, incoming, width: board.offsetWidth, painted: paintedFaces(signal) };
      signal.addEventListener("abort", () => incoming.face.parentElement?.remove(), { once: true });
      document.dispatchEvent(new Event("lfs-self-play-turn-change"));
    }).catch(() => {}); // The normal preparation route is still available.
  }

  let completedPuzzle;
  function capturePuzzleEnd(id) {
    const board = document.querySelector(livePuzzleSelector);
    const state = readPuzzleBoard(board);
    if (state) completedPuzzle = { id, state };
    return completedPuzzle?.id === id ? completedPuzzle?.state : undefined;
  }

  const puzzleRoles = { pawn: "P", knight: "N", bishop: "B", rook: "R", queen: "Q", king: "K" };
  const roleNames = Object.keys(puzzleRoles);

  function puzzlePieceAngle(piece, reversed) {
    if (!piece.hasAttribute?.("data-lfs-bounce-running")) return 0;
    const group = piece.querySelector(":scope > .lfs-king-movement-group");
    const transform = group ? getComputedStyle(group).transform : getComputedStyle(piece, "::before").transform;
    const matrix = new DOMMatrixReadOnly(transform);
    return Math.atan2(matrix.b, matrix.a) * 180 / Math.PI - (reversed && !group ? 180 : 0);
  }

  function readPuzzleBoard(board) {
    const wrap = board?.closest?.(".cg-wrap");
    const preview = globalThis.LichessMovePreviewBoard;
    if (!wrap || !preview) return;
    const rect = board.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const black = wrap.classList.contains("orientation-black");
    const squares = Array.from({ length: 8 }, () => Array(8).fill(""));
    const pieces = [];
    let validPlacement = true;
    const nodes = board.querySelectorAll(":scope > piece:not(.ghost):not(.fading):not(.lfs-move-preview-piece)");
    if (!nodes.length) return;
    for (const piece of nodes) {
      const role = roleNames.find(name => piece.classList.contains(name));
      if (!role) return;
      const isBlack = piece.classList.contains("black");
      const key = globalThis.LichessMoveAnimation?.getDestinationKey(piece) ?? piece.dataset.lfsMoveKey
        ?? (piece.getBoundingClientRect ? undefined : piece.dataset.key);
      let square = preview.parseSquare(key);
      let x, y;
      if (piece.getBoundingClientRect) {
        const bounds = piece.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return;
        x = (bounds.left + bounds.width / 2 - rect.left) * 8 / rect.width - .5;
        y = (bounds.top + bounds.height / 2 - rect.top) * 8 / rect.height - .5;
        const row = Math.round(y), col = Math.round(x);
        square ??= black ? { row: 7 - row, col: 7 - col } : { row, col };
      }
      if (!square) return;
      const { row, col } = square;
      // In flight, two centers can occupy the same square. Retain both
      // visual positions even when a FEN cannot describe that instant.
      if (row < 0 || row > 7 || col < 0 || col > 7 || squares[row][col]) validPlacement = false;
      else squares[row][col] = (isBlack ? "b" : "w") + puzzleRoles[role];
      pieces.push({ name: (isBlack ? "black " : "white ") + role,
        x: x ?? (black ? 7 - col : col), y: y ?? (black ? 7 - row : row),
        angle: puzzlePieceAngle(piece, black !== isBlack) });
    }
    const orientation = black ? "black" : "white";
    const { left, top, width, height } = rect;
    return { fen: validPlacement ? preview.getPlacement({ board: squares }) : undefined, bounds: { left, top, width, height },
      pieces, orientation, turn: wrap.dataset.lfsPuzzleTurn ?? orientation };
  }

  async function startPuzzleIntro(id, board, root) {
    if (lastIntroId === id || !board.closest?.(".cg-wrap") || !flipSettings.boardFlipEnabled || flipSettings.disableAnimations) return;
    if (unmeasuredBoard === board && !board.offsetWidth) return;
    waitingForSize?.disconnect();
    waitingForSize = null;
    unmeasuredBoard = null;
    if (!board.offsetWidth) {
      unmeasuredBoard = board;
      waitingForSize = new ResizeObserver(() => {
        if (board.offsetWidth) scheduleRender();
      });
      waitingForSize.observe(board);
      return;
    }
    if (document.hidden) return;
    const history = preparePuzzleHistory(id, root);
    if (document.documentElement.hasAttribute("data-lfs-zen-restore-pending") ||
        document.documentElement.hasAttribute("data-lfs-board-layout-pending")) {
      warmPuzzleFace(history, board, flipSettings);
      return;
    }
    lastIntroId = id;
    document.documentElement.removeAttribute("data-lfs-playlist-flip");
    delete board.closest(".cg-wrap").dataset.lfsPuzzleTurn;
    stopIntro?.();
    const config = flipSettings;
    document.documentElement.setAttribute("data-lfs-puzzle-intro-active", "");

    const controller = new AbortController();
    const { signal } = controller;
    const stop = stopIntro = () => {
      if (signal.aborted) return;
      releasePage();
      history.controller.abort();
      if (preparedHistory === history) preparedHistory = null;
      removeWaitingBoard();
      controller.abort();
    };
    signal.addEventListener("abort", () => {
      if (stopIntro === stop) stopIntro = null;
      document.documentElement.removeAttribute("data-lfs-puzzle-intro-active");
    }, { once: true });
    document.addEventListener("keydown", stop, { capture: true, signal });
    document.addEventListener("pointerdown", stop, { capture: true, signal });
    document.addEventListener("visibilitychange", stop, { signal });
    window.addEventListener("pagehide", stop, { signal });
    window.addEventListener("resize", stop, { signal });
    try {
      const { matchBoardLayer, prepareIncomingFace, playBoardTransition, canFlipBoard } = await loadPuzzleBoard();
      if (signal.aborted || !canFlipBoard(board, config)) return stop();
      const position = await history.position;
      if (signal.aborted || puzzleId() !== id || !pluginEnabled) return stop();
      // Loading history can outlive the board that requested it.
      if (!board.isConnected) board = document.querySelector(livePuzzleSelector);
      if (!board?.offsetWidth) {
        // Keep the cover and history until the mount/size observer retries.
        controller.abort();
        lastIntroId = null;
        scheduleRender();
        return;
      }
      const wrap = board.closest(".cg-wrap");
      const face = board.closest("cg-container");
      if (!wrap || !face) return stop();
      const related = savedFlip?.id === id ? savedFlip.state : previousPuzzle ??
        (completedPuzzle?.id !== id ? completedPuzzle?.state : undefined);
      savedFlip = null;
      const orientation = wrap.classList.contains("orientation-black") ? "black" : "white";
      const state = { orientation, turn: orientation, ...position };
      const previous = related ?? readPuzzleBoard(board);
      previousPuzzle = null;
      completedPuzzle = null;

      // Keep the outgoing layer attached throughout loading and rotation.
      const reuse = waitingBoard?.parentElement === wrap && !!related;
      const warm = history.warm;
      const ready = reuse && warm?.overlay === waitingBoard && warm.board === board &&
        warm.config === config && warm.orientation === orientation && warm.width === board.offsetWidth;
      if (!ready) warm?.incoming.face.parentElement?.remove();
      const overlay = reuse ? waitingBoard : createPuzzleLayer();
      let outgoing = reuse ? overlay.lastElementChild.querySelector("cg-container") : null;
      removeWaitingBoard(overlay);
      delete overlay.dataset.lfsPlaylistPrevious;
      if (position) wrap.dataset.lfsPuzzleTurn = position.turn;
      if (!reuse) wrap.append(overlay);
      const detachLayer = matchBoardLayer(overlay, face);
      const oldOpacity = face.style.opacity;
      signal.addEventListener("abort", () => {
        detachLayer();
        face.style.opacity = oldOpacity;
        overlay.remove();
        wrap.dispatchEvent(new Event("lfs-self-play-flip-end", { bubbles: true }));
      }, { once: true });

      const incoming = ready ? warm.incoming : prepareIncomingFace(overlay, state, config, board);
      face.style.opacity = "0";
      if (!reuse && previous?.pieces?.length) {
        outgoing = appendPreviousFace(overlay, previous);
      } else if (!reuse) {
        const fallback = previous ?? position?.replay[0] ?? state;
        outgoing = prepareIncomingFace(overlay, { orientation, ...fallback }, { boardFlipReplayMoves: 0 }, board).face;
        outgoing.style.opacity = "";
      }
      document.dispatchEvent(new Event("lfs-self-play-turn-change"));
      // Prepare the paused animations during the existing pre-paint. Keep the
      // previous page visible until both layers have had their paint pass.
      const waitForPaint = (ready ? warm.painted : paintedFaces(signal)).then(() => {
        if (signal.aborted || !face.isConnected || puzzleId() !== id) return stop();
      });
      const cancel = playBoardTransition(outgoing, incoming, config, stop, { waitForPaint });
      signal.addEventListener("abort", cancel, { once: true });
      await cancel.ready;
      if (!signal.aborted) {
        overlay.dataset.lfsPuzzlePlaying = "";
        releasePage();
      }
    } catch (error) {
      stop();
      if (error.name !== "AbortError" && error.name !== "TimeoutError") console.warn("Puzzle intro", error);
    }
  }

  // Lichess replaces the feedback area after moves. Resolve both controls
  // against the current puzzle also at click time. A streak's Skip is distinct.
  function puzzleHelpControls() {
    if (!document.documentElement?.hasAttribute?.("data-lfs-zen-mode")) return null;
    const group = document.querySelector(".puzzle .puzzle__feedback:not(.after) .view_solution:not(.skip)");
    const controls = group?.querySelectorAll?.(":scope > button");
    if (controls?.length !== 2) return null;
    return { controls, ready: group.classList.contains("show") };
  }

  function renderZenPuzzleActions() {
    const help = puzzleHelpControls();
    if (!help) {
      zenPuzzleActions?.remove();
      return;
    }
    if (!zenPuzzleActions) {
      zenPuzzleActions = document.createElement("div");
      zenPuzzleActions.className = "lfs-zen-puzzle-actions";
      for (const [index, icon, label] of [[0, "hint", "Hinweis anzeigen"], [1, "solution", "Lösung anzeigen"]]) {
        const button = document.createElement("button");
        button.type = "button";
        button.id = "lfs-zen-" + icon;
        button.title = label;
        button.setAttribute("aria-label", label);
        button.append(LichessIcons.create(icon));
        button.addEventListener("click", () => {
          const current = puzzleHelpControls();
          if (!current?.ready || current.controls[index].disabled) return;
          // The preview masks native move targets and the hint square.
          globalThis.LichessMovePreview?.restore();
          current.controls[index].click();
        });
        zenPuzzleActions.append(button);
      }
    }
    if (!zenPuzzleActions.isConnected) globalThis.LichessBoardOverlay.getIconMenu().append(zenPuzzleActions);
    for (const [index, control] of help.controls.entries()) {
      const button = zenPuzzleActions.children[index];
      button.disabled = !help.ready || control.disabled;
      if (!index) button.ariaPressed = String(!control.classList.contains("button-empty"));
    }
  }

  function renderPuzzleToolbar() {
    const id = puzzleId();
    const board = document.querySelector(livePuzzleSelector);
    const puzzleRoot = document.querySelector("main.puzzle") ?? board?.closest?.(".puzzle, main");
    if (id && board && puzzleRoot) {
      void startPuzzleIntro(id, board, puzzleRoot);
      if (flipSettings.boardFlipEnabled && !flipSettings.disableAnimations) prefetchNextPuzzle(id);
    }
    const toolbarParent = document.querySelector(".puzzle__session") ?? board?.closest(".puzzle") ?? puzzleRoot;
    if (!id || !toolbarParent || !puzzleRoot) {
      puzzleToolbar?.remove();
      puzzleToolbar = null;
      puzzleMenuSaveButton?.remove();
      puzzleMenuSaveButton = null;
      return;
    }

    const savedIndex = playlist.items.findIndex(item => item.id === id);
    const savedItem = savedIndex >= 0 ? playlist.items[savedIndex] : null;
    const zenMode = Boolean(document.documentElement?.hasAttribute?.("data-lfs-zen-mode"));
    const saveDescription = "Zu Playlist hinzufügen";

    if (!puzzleMenuSaveButton) {
      puzzleMenuSaveButton = makeButton(saveDescription, "menu-save");
      puzzleMenuSaveButton.addEventListener("click", toggleSavedPuzzle);
    }
    const isComplete = !!document.querySelector(".puzzle__feedback.after");
    if (isComplete && completedPuzzle?.id !== id && flipSettings.boardFlipEnabled && !flipSettings.disableAnimations) {
      capturePuzzleEnd(id);
    }
    const ratedThisVisit = Number.isFinite(savedItem?.lastReviewedAt) && savedItem.lastReviewedAt >= pageLoadedAt;
    if (!puzzleToolbar) {
      puzzleToolbar = document.createElement("div");
      puzzleToolbar.id = puzzleToolbarId;
      puzzleToolbar.className = "lfs-playlist-toolbar";
    }
    if (puzzleToolbar.parentElement !== toolbarParent) toolbarParent.append(puzzleToolbar);

    const viewKey = JSON.stringify([id, savedItem, playlist.activeQueue, playlist.activeIndex, isComplete, ratedThisVisit, zenMode, ratingMaxPosition, showRatingInterval]);
    if (puzzleToolbar.dataset.viewKey === viewKey) return;
    puzzleToolbar.removeAttribute("data-lfs-zen-toolbar-positioned");
    puzzleToolbar.dataset.viewKey = viewKey;
    puzzleToolbar.dataset.puzzleId = id;
    puzzleToolbar.dataset.solved = String(isComplete);
    puzzleMenuSaveButton.dataset.puzzleId = id;
    puzzleMenuSaveButton.textContent = saveDescription;
    puzzleMenuSaveButton.className = "lfs-playlist-button lfs-playlist-primary";
    puzzleToolbar.replaceChildren();

    if (isComplete && savedItem && !ratedThisVisit) {
      const ratings = document.createElement("div");
      ratings.className = "lfs-review-ratings";
      const easy = document.createElement("span");
      easy.className = "lfs-review-label lfs-review-label-easy";
      easy.textContent = "Selten";
      const slider = document.createElement("input");
      slider.className = "lfs-review-slider";
      slider.type = "range";
      slider.min = "0";
      slider.max = "1";
      slider.step = "any";
      slider.value = String((savedItem.lastRating ?? 0.5) * ratingMaxPosition);
      slider.style.setProperty("--lfs-review-max-position", `${ratingMaxPosition * 100}%`);
      slider.style.setProperty("--lfs-review-thumb-image", ratingThumbImage);
      slider.dataset.action = "rate";
      slider.setAttribute("aria-label", "Wiederholungshäufigkeit von selten bis häufig");
      const hard = document.createElement("span");
      hard.className = "lfs-review-label lfs-review-label-hard";
      hard.textContent = "Häufig";
      const interval = showRatingInterval ? document.createElement("span") : null;
      if (interval) {
        interval.className = "lfs-review-interval";
        interval.setAttribute("aria-live", "polite");
      }
      const updateSliderPosition = () => {
        slider.style.setProperty("--lfs-review-value", `${Number(slider.value) * 100}%`);
        if (!interval) return;
        const now = Date.now();
        const scheduled = scheduler.scheduleEase(savedItem, Number(slider.value), now, ratingMaxPosition);
        interval.textContent = `in ${formatInterval(Math.max(0, scheduled.dueAt - now))}`;
      };
      slider.addEventListener("input", updateSliderPosition);
      slider.addEventListener("click", () => ratePlaylistPuzzle(slider));
      updateSliderPosition();
      ratings.append(easy, slider, hard, ...(interval ? [interval] : []));
      puzzleToolbar.append(ratings);
    }
    if (!savedItem) {
      puzzleToolbar.append(puzzleMenuSaveButton);
      if (isComplete) {
        const nextButton = makeButton("Nächstes Rätsel", "native-next");
        nextButton.addEventListener("click", () => {
          if (puzzleToolbar.dataset.puzzleId !== puzzleId()) {
            render();
            return;
          }
          advanceNativePuzzle();
        });
        puzzleToolbar.append(nextButton);
      }
    }

    if (puzzleToolbar.dataset.handlerBound) return;
    puzzleToolbar.dataset.handlerBound = "true";
    puzzleToolbar.addEventListener("change", event => {
      const control = event.target.closest('[data-action="rate"]');
      if (control) ratePlaylistPuzzle(control);
    });
  }

  function ratePlaylistPuzzle(control) {
    const currentId = puzzleId();
    if (puzzleToolbar.dataset.puzzleId !== currentId) {
      render();
      return;
    }
    const index = playlist.items.findIndex(item => item.id === currentId);
    if (index < 0 || playlist.items[index].lastReviewedAt >= pageLoadedAt) return;
    const position = Number(control.value);
    if (!Number.isFinite(position)) return;
    const rating = Math.max(0, Math.min(1, position));
    const items = [...playlist.items];
    items[index] = scheduler.scheduleEase(items[index], rating, Date.now(), ratingMaxPosition);
    const next = { ...playlist, items };
    playlist = normalizePlaylist(next);
    const isActive = playlist.activeIndex !== null && playlist.activeQueue[playlist.activeIndex] === currentId;
    if (isActive && continuePlaylist(currentId)) return;
    savePlaylist(next, advanceNativePuzzle);
  }

  function advanceNativePuzzle() {
    document.querySelector(".puzzle__feedback.after .continue")?.click?.();
  }

  function continuePlaylist(currentId) {
    if (playlist.activeIndex === null || playlist.activeQueue[playlist.activeIndex] !== currentId) return false;
    const nextIndex = playlist.activeIndex + 1;
    const nextId = playlist.activeQueue[nextIndex];
    if (!nextId) {
      finishPlaylistSession();
      return true;
    }
    const items = playlist.items.map(item => item.id === nextId ? { ...item, attempts: item.attempts + 1 } : item);
    const finalState = flipSettings.boardFlipEnabled && !flipSettings.disableAnimations && !reducedMotion()
      ? capturePuzzleEnd(currentId) : null;
    puzzleToolbar?.setAttribute("aria-busy", "true");
    savePlaylist({ ...playlist, items, activeIndex: nextIndex }, () => {
      navigateToPlaylistPuzzle(nextId, finalState);
    }, true);
    return true;
  }

  function finishPlaylistSession() {
    savePlaylist({ ...playlist, activeQueue: [], activeIndex: null, activeStartedAt: null }, () => {
      location.assign("/#puzzle-playlist");
    });
  }

  function handleNativePuzzleContinue(event) {
    const control = event.target.closest(".puzzle__feedback.after .continue");
    if (!control) return;
    const id = puzzleId();
    if (playlist.activeIndex === null || playlist.activeQueue[playlist.activeIndex] !== id) {
      if (flipSettings.boardFlipEnabled && !flipSettings.disableAnimations && !reducedMotion()) {
        previousPuzzle = capturePuzzleEnd(id);
        holdPreviousBoard(previousPuzzle);
      }
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    continuePlaylist(playlist.activeQueue[playlist.activeIndex]);
  }

  function toggleSavedPuzzle(event) {
    const id = puzzleId();
    if (!id || event.currentTarget.dataset.puzzleId !== id) {
      render();
      return;
    }
    const index = playlist.items.findIndex(item => item.id === id);
    if ((event.currentTarget.getAttribute("aria-pressed") === "true") !== (index >= 0)) {
      render();
      return;
    }
    if (index >= 0) {
      removePlaylistItem(id);
      return;
    }
    const items = [...playlist.items];
    items.push({ id, state: "new", dueAt: 0, stability: 0, difficulty: 0, reps: 0, lapses: 0, lastReviewedAt: null, lastRating: null });
    savePlaylist({ ...playlist, items });
  }

  function teardown() {
    zenPuzzleActions?.remove();
    stopIntro?.();
    document.documentElement.removeAttribute("data-lfs-puzzle-intro-active");
    preparedHistory?.controller.abort();
    preparedHistory = null;
    waitingForSize?.disconnect();
    waitingForSize = null;
    unmeasuredBoard = null;
    removeWaitingBoard();
    previousPuzzle = savedFlip = null;
    lastIntroId = null;
    deploymentHomeButton?.remove();
    deploymentHomeButton = null;
    localGameTiles?.remove();
    puzzleObserver?.disconnect();
    observedPuzzle = null;
    puzzleToolbar?.remove();
    puzzleToolbar = null;
    puzzleMenuSaveButton?.remove();
    puzzleMenuSaveButton = null;
    restoreHomeSide();
    restorePlaylistPage();
  }

  function render() {
    if (!pluginEnabled) {
      teardown();
      return;
    }
    if (appendNewlyDueToSession()) return;
    scheduleDueRefresh(Date.now());
    observePuzzleState();
    syncHomePanel();
    ensureHomeClickHandler();
    ensurePlaylistPageClickHandler();
    renderZenPuzzleActions();
    renderPuzzleToolbar();
    scheduleZenToolbarPosition();
  }

  function positionZenToolbar() {
    if (!puzzleToolbar) return;
    const zenMode = Boolean(document.documentElement?.hasAttribute?.("data-lfs-zen-mode"));
    if (!zenMode || puzzleToolbar.dataset.solved !== "true") {
      for (const property of ["--lfs-zen-toolbar-left", "--lfs-zen-toolbar-top", "--lfs-zen-toolbar-width"]) {
        puzzleToolbar.style.removeProperty(property);
      }
      puzzleToolbar.removeAttribute("data-lfs-zen-toolbar-positioned");
      return;
    }
    const board = document.querySelector(livePuzzleSelector);
    const rect = board && (globalThis.LichessZenLayout?.rect(board) ?? board.getBoundingClientRect?.());
    if (!rect?.width || !rect?.height) {
      puzzleToolbar.removeAttribute("data-lfs-zen-toolbar-positioned");
      return;
    }
    const scale = Number.parseFloat(document.documentElement.style.getPropertyValue("--lfs-board-ui-scale")) || 1;
    const gap = 6 * scale;
    const height = puzzleToolbar.getBoundingClientRect().height;
    const top = Math.min(rect.bottom + gap, Math.max(gap, window.innerHeight - height - gap));
    puzzleToolbar.style.setProperty("--lfs-zen-toolbar-left", `${rect.left}px`);
    puzzleToolbar.style.setProperty("--lfs-zen-toolbar-top", `${top}px`);
    puzzleToolbar.style.setProperty("--lfs-zen-toolbar-width", `${rect.width}px`);
    puzzleToolbar.setAttribute("data-lfs-zen-toolbar-positioned", "");
  }

  function scheduleZenToolbarPosition() {
    if (!puzzleToolbar) return;
    cancelAnimationFrame(zenToolbarFrame);
    zenToolbarFrame = requestAnimationFrame(() => {
      zenToolbarFrame = requestAnimationFrame(positionZenToolbar);
    });
  }

  function observePuzzleState() {
    const puzzle = document.querySelector(".puzzle__board")?.closest(".puzzle");
    if (puzzle) {
      if (puzzle === observedPuzzle) return;
      puzzleObserver?.disconnect();
      observedPuzzle = puzzle;
      puzzleObserver = new MutationObserver(records => {
        if (records.some(record => {
          const target = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
          if (target?.closest("cg-board, [data-lfs-puzzle-intro]")) return false;
          const changed = [...record.addedNodes, ...record.removedNodes];
          return !changed.length || changed.some(node => !node.matches?.("[data-lfs-puzzle-intro]"));
        })) scheduleRender();
      });
      puzzleObserver.observe(puzzle, {
        attributes: true,
        attributeFilter: ["class", "href"],
        characterData: true,
        childList: true,
        subtree: true,
      });
      return;
    }
    // Lichess replaces the puzzle tree during a redraw (wrong move, then solving).
    // Keep watching the last tree while it is still connected instead of going
    // blind until the board is rebuilt.
    if (observedPuzzle?.isConnected) return;
    puzzleObserver?.disconnect();
    observedPuzzle = null;
    waitingForSize?.disconnect();
    waitingForSize = null;
    unmeasuredBoard = null;
  }

  function scheduleRender() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      render();
    });
  }

  function normalizePieceSettings(values) {
    const partial = {};
    if (values?.pieceSet !== undefined) partial.pieceSet = values.pieceSet;
    if (values?.complexPawn !== undefined) partial.complexPawn = values.complexPawn;
    return settings.normalize(partial);
  }

  chrome.storage.local.get([storageKey, ratingMaxPositionSetting, ratingIntervalSetting, "enabled", "pieceSet", "complexPawn", "hideUserGames", ...flipKeys], stored => {
    flipSettings = settings.normalize(Object.fromEntries(flipKeys.filter(key => key in stored).map(key => [key, stored[key]])));
    hideUserGames = stored.hideUserGames ?? settings.defaults.hideUserGames;
    pluginEnabled = stored.enabled !== false;
    if (!pluginEnabled || !flipSettings.boardFlipEnabled || flipSettings.disableAnimations) {
      releasePage();
      removeWaitingBoard();
      document.documentElement.removeAttribute("data-lfs-playlist-flip");
    }
    if (pluginEnabled && flipSettings.boardFlipEnabled && !flipSettings.disableAnimations && /^\/training(?:\/|$)/.test(location.pathname)) {
      void loadPuzzleBoard().catch(() => {});
      if (!savedFlip?.state) expectFirstPuzzle();
      prepareFlipSound();
    }
    pieceSettings = normalizePieceSettings(stored);
    ratingMaxPosition = settings.normalize({ [ratingMaxPositionSetting]: stored[ratingMaxPositionSetting] })[ratingMaxPositionSetting];
    showRatingInterval = normalizeRatingIntervalSetting(stored);
    const storedPlaylist = stored[storageKey];
    playlist = normalizePlaylist(storedPlaylist);
    if (storedPlaylist && storedPlaylist.ratingScaleVersion !== scheduler.ratingScaleVersion) {
      chrome.storage.local.set({ [storageKey]: playlist }, render);
      return;
    }
    render();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    let changed = false;
    if (Object.hasOwn(changes, "enabled")) {
      pluginEnabled = changes.enabled.newValue !== false;
      changed = true;
    }
    if (flipKeys.some(key => Object.hasOwn(changes, key))) {
      const next = { ...flipSettings };
      for (const key of flipKeys) if (changes[key]) next[key] = changes[key].newValue ?? settings.defaults[key];
      flipSettings = settings.normalize(next);
      if (localGameMode === "self-play" || /^\/training(?:\/|$)/.test(location.pathname)) prepareFlipSound();
      if (!flipSettings.boardFlipEnabled || flipSettings.disableAnimations) {
        stopIntro?.();
        document.documentElement.removeAttribute("data-lfs-puzzle-intro-active");
        preparedHistory?.controller.abort();
        preparedHistory = null;
        releasePage();
        removeWaitingBoard();
        document.documentElement.removeAttribute("data-lfs-playlist-flip");
      }
    }
    if (Object.hasOwn(changes, "hideUserGames")) {
      hideUserGames = changes.hideUserGames.newValue ?? settings.defaults.hideUserGames;
      changed = true;
    }
    if (Object.hasOwn(changes, storageKey)) {
      playlist = normalizePlaylist(changes[storageKey].newValue);
      changed = true;
    }
    if (Object.hasOwn(changes, ratingMaxPositionSetting)) {
      ratingMaxPosition = settings.normalize({ [ratingMaxPositionSetting]: changes[ratingMaxPositionSetting].newValue })[ratingMaxPositionSetting];
      changed = true;
    }
    if (Object.hasOwn(changes, ratingIntervalSetting)) {
      showRatingInterval = normalizeRatingIntervalSetting({ [ratingIntervalSetting]: changes[ratingIntervalSetting].newValue });
      changed = true;
    }
    if (Object.hasOwn(changes, "pieceSet") || Object.hasOwn(changes, "complexPawn")) {
      pieceSettings = normalizePieceSettings({
        pieceSet: changes.pieceSet?.newValue,
        complexPawn: changes.complexPawn?.newValue,
      });
      for (const element of timelinePieceElements.values()) delete element.dataset.asset;
      changed = true;
    }
    if (!changed) return;
    render();
  });

  new MutationObserver(records => {
    const atHome = /^\/(?:[a-z]{2,3}(?:-[a-z0-9]+)*\/?)?$/i.test(location.pathname);
    const onPuzzlePage = /^\/training(?:\/|$)/.test(location.pathname);
    if (!atHome && !onPuzzlePage) return;
    const selector = atHome ? "main.lobby, .lobby__side, .lobby__app, .lobby__app__content.lpools" : ".puzzle";
    const relevant = records.some(record => {
      const target = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
      if (onPuzzlePage && target?.closest?.("[data-lfs-puzzle-intro]")) return false;
      // Lichess swaps the feedback element itself (fail -> good -> after) on a
      // refutation/answer. Watching only ".puzzle" misses that transition, so
      // the rating slider never appears when a puzzle is solved after a wrong move.
      if (target?.closest?.(".puzzle__feedback, .puzzle__session, .puzzle__side__metas, .puzzle__moves")) return true;
      if (onPuzzlePage && record.type === "childList" && [...record.addedNodes].some(node =>
        !node.matches?.("[data-lfs-puzzle-intro]") && (node.matches?.("cg-board") || node.querySelector?.("cg-board")))) return true;
      if (atHome && target?.matches(selector)) return true;
      if (!atHome && target?.matches(".puzzle__feedback")) return true;
      return [...record.addedNodes, ...record.removedNodes].some(node => node.nodeType === Node.ELEMENT_NODE
        && (node.matches(selector) || node.matches(".puzzle__feedback") || node.querySelector(selector) || node.querySelector?.(".puzzle__feedback")));
    });
    if (relevant) scheduleRender();
  }).observe(document, { attributes: true, attributeFilter: ["class", "href"], characterData: true, childList: true, subtree: true });
  if (document.documentElement) {
    new MutationObserver(scheduleRender).observe(document.documentElement, { attributes: true, attributeFilter: ["data-lfs-zen-mode", "data-lfs-zen-restore-pending", "data-lfs-board-layout-pending"] });
  }
  document.addEventListener("visibilitychange", scheduleRender);
  window.addEventListener("load", scheduleRender);
  window.addEventListener("pageshow", () => puzzleToolbar?.removeAttribute("aria-busy"));
  window.addEventListener("popstate", scheduleRender);
  window.addEventListener("hashchange", scheduleRender);
  window.addEventListener("resize", scheduleZenToolbarPosition);
  window.visualViewport?.addEventListener("resize", scheduleZenToolbarPosition);
  document.addEventListener("fullscreenchange", scheduleZenToolbarPosition);
  document.addEventListener("scroll", scheduleZenToolbarPosition, true);
  document.addEventListener("lfs-board-layout", scheduleZenToolbarPosition);
  document.addEventListener("keydown", handleMaiaGameNavigation, true);
  document.addEventListener("lfs-preview-panel", event => {
    if (maiaPage) maiaFrame.contentWindow.postMessage({ type: "lfs-maia-preview-panel", active: event.detail }, extensionOrigin());
  });
  document.addEventListener("click", handleSelfPlayHomeLink, true);
  document.addEventListener("click", handleNativePuzzleContinue, true);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && homePanel) updateHomeTimeline(Date.now());
  });
  window.addEventListener("focus", () => {
    if (homePanel) updateHomeTimeline(Date.now());
  });
})();
});
