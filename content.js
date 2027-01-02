(globalThis.LichessFigurensetsWhenAllowed ?? (start => start()))(() => {
(() => {
  const playlistZenModeStorageKey = "lfsPuzzlePlaylistZenMode";
  const boardSizeCapStorageKey = "lfsPuzzleBoardSizeCap";
  const fullscreenBoardSizeCapStorageKey = "lfsFullscreenBoardSizeCap";
  const zenOffsetStorageKey = "lfsPuzzleZenOffset";
  const zenRoundTransitionKey = "lfsZenRoundTransition";
  const zenRoundWasPending = Number(globalThis.sessionStorage?.getItem(zenRoundTransitionKey)) > Date.now();
  let restoreZenRound = zenRoundWasPending && /^\/(?:game\/)?[a-zA-Z0-9]{12}\/?$/.test(globalThis.location?.pathname ?? "");
  const playlistZenWasPending = globalThis.sessionStorage?.getItem(playlistZenModeStorageKey) === "true";
  let restorePlaylistZenMode = false;
  let pendingLayout;
  let revealFrame = 0;

  function preparePlaylistZenRestore(root) {
    if (!root || restorePlaylistZenMode) return;
    if (!restoreZenRound && !root.hasAttribute("data-lfs-zen-restore-pending")
      && globalThis.sessionStorage?.getItem(playlistZenModeStorageKey) !== "true") return;
    globalThis.sessionStorage?.removeItem(playlistZenModeStorageKey);
    root.setAttribute("data-lfs-zen-mode", "");
    root.setAttribute("data-lfs-zen-restore-pending", "");
    restorePlaylistZenMode = true;
  }

  function loadSavedBoardSizeCap(storageKey) {
    const saved = globalThis.sessionStorage?.getItem(storageKey);
    if (!saved) return null;
    const [width, height, boardWidth, boardHeight] = saved.split(",").map(Number);
    // Ignore collapsed Zen sizes saved while the board was edge-on.
    if (Number.isFinite(width) && width >= 8 && Number.isFinite(height) && height >= 8) {
      return {
        width,
        height,
        boardWidth: Number.isFinite(boardWidth) && boardWidth > 0 ? boardWidth : null,
        boardHeight: Number.isFinite(boardHeight) && boardHeight > 0 ? boardHeight : null
      };
    }
    globalThis.sessionStorage?.removeItem(storageKey);
    return null;
  }

  function isFullscreenWindow() {
    const screenHeight = globalThis.screen?.height ?? globalThis.screen?.availHeight;
    const screenWidth = globalThis.screen?.width;
    const viewport = globalThis.window;
    return Boolean(document.fullscreenElement)
      || Boolean(viewport?.matchMedia?.("(display-mode: fullscreen)").matches)
      || Number.isFinite(screenHeight) && screenHeight > 0
        && (Number.isFinite(viewport?.innerHeight) && Math.abs(viewport.innerHeight - screenHeight) <= 1
          || Number.isFinite(screenWidth) && screenWidth > 0 && viewport?.innerWidth > 0
            && Math.abs(viewport.outerHeight - screenHeight) <= 1 && Math.abs(viewport.outerWidth - screenWidth) <= 1
            && Math.abs(viewport.innerHeight * screenWidth / viewport.innerWidth - screenHeight) <= 2);
  }

  function persistBoardSizeCap() {
    const zenMode = document.documentElement?.hasAttribute("data-lfs-zen-mode");
    const fullscreenWindow = isFullscreenWindow();
    if (zenRoundWasPending && !restoreZenRound) return;
    if (zenMode && Number(globalThis.sessionStorage?.getItem(zenRoundTransitionKey)) > Date.now() && !restoreZenRound) {
      const current = findMainBoard();
      const board = !isFlippingBoard(current) && current?.getBoundingClientRect();
      if (board?.width && board.height) {
        globalThis.sessionStorage?.setItem(boardSizeCapStorageKey, `${board.width},${board.height},${board.width},${board.height}`);
        return;
      }
    }
    if (!boardSizeCap || (!fullscreenWindow && !zenMode)) {
      globalThis.sessionStorage?.removeItem(fullscreenBoardSizeCapStorageKey);
      globalThis.sessionStorage?.removeItem(boardSizeCapStorageKey);
      return;
    }
    const storageKey = zenMode ? boardSizeCapStorageKey : fullscreenBoardSizeCapStorageKey;
    const staleStorageKey = zenMode ? fullscreenBoardSizeCapStorageKey : boardSizeCapStorageKey;
    globalThis.sessionStorage?.setItem(storageKey,
      `${boardSizeCap.width},${boardSizeCap.height},${boardSizeCap.boardWidth ?? ""},${boardSizeCap.boardHeight ?? ""}`);
    globalThis.sessionStorage?.removeItem(staleStorageKey);
  }

  function loadSavedZenOffset() {
    const saved = globalThis.sessionStorage?.getItem(zenOffsetStorageKey);
    if (!saved) return null;
    const [x, y] = saved.split(",").map(Number);
    if (Number.isFinite(x) && Number.isFinite(y)) return { x, y };
    globalThis.sessionStorage?.removeItem(zenOffsetStorageKey);
    return null;
  }

  function persistZenOffset() {
    const zenMode = document.documentElement?.hasAttribute("data-lfs-zen-mode");
    if (zenRoundWasPending && !restoreZenRound) return;
    if (!zenMode || !zenBoard) {
      globalThis.sessionStorage?.removeItem(zenOffsetStorageKey);
      return;
    }
    const x = zenBoard.style.getPropertyValue("--lfs-zen-offset-x");
    const y = zenBoard.style.getPropertyValue("--lfs-zen-offset-y");
    if (x && y) globalThis.sessionStorage?.setItem(zenOffsetStorageKey, `${parseFloat(x)},${parseFloat(y)}`);
  }

  preparePlaylistZenRestore(document.documentElement);
  const restoreZenBoardSizeCap = zenRoundWasPending || playlistZenWasPending
    || document.documentElement?.hasAttribute("data-lfs-zen-mode")
    || document.documentElement?.hasAttribute("data-lfs-zen-restore-pending");
  if (!restoreZenBoardSizeCap) globalThis.sessionStorage?.removeItem(boardSizeCapStorageKey);
  if (!restoreZenBoardSizeCap) globalThis.sessionStorage?.removeItem(zenOffsetStorageKey);
  const restoredZenOffset = restoreZenBoardSizeCap ? loadSavedZenOffset() : null;
  const activeBoardSizeCapStorageKey = restoreZenBoardSizeCap ? boardSizeCapStorageKey : fullscreenBoardSizeCapStorageKey;
  const restoredBoardSizeCap = loadSavedBoardSizeCap(activeBoardSizeCapStorageKey);
  let discardRestoredBoardSizeCap = !isFullscreenWindow() && !restoreZenBoardSizeCap
    && !document.documentElement?.hasAttribute("data-lfs-zen-mode")
    && !document.documentElement?.hasAttribute("data-lfs-zen-restore-pending");
  let boardSizeCapWasFullscreen = isFullscreenWindow();

  function isAllowedSoundUrl(value) {
    if (typeof value !== "string") return false;
    if (value.startsWith("data:audio/") || value.startsWith(chrome.runtime.getURL("sounds/"))) return true;
    try {
      const url = new URL(value, location.href);
      return url.protocol === "https:" && (url.origin === location.origin || url.hostname === "lichess.org" || /^lichess\d+\.org$/.test(url.hostname));
    } catch {
      return false;
    }
  }

  window.addEventListener("message", event => {
    if (event.source !== window || event.origin !== location.origin) return;
    const message = event.data;
    if (!message || !["lfs-audio-play", "lfs-audio-preload"].includes(message.channel)) return;
    const patch = message.channel === "lfs-audio-play" && message.url === null ? notificationPatch : undefined;
    if (!patch && !isAllowedSoundUrl(message.url)) return;
    if (document.documentElement?.hasAttribute("data-lfs-disabled")) return;
    if (message.channel === "lfs-audio-preload") {
      chrome.runtime.sendMessage({ type: "lfs-audio-preload", url: message.url }, () => void chrome.runtime.lastError);
      return;
    }
    if (typeof message.id !== "string" || !Number.isFinite(message.volume)) return;
    chrome.runtime.sendMessage({ type: "lfs-audio-play", id: message.id, url: message.url, volume: message.volume, patch }, response => {
      window.postMessage({
        channel: "lfs-audio-result",
        id: message.id,
        ok: !chrome.runtime.lastError && response?.ok === true
      }, location.origin);
    });
  });

  const { defaults, normalize } = globalThis.LichessSettings;
  const mainBoardSelectors = [
    ".analyse__board cg-board",
    ".round__app .main-board cg-board",
    ".puzzle__board cg-board",
    ".bot-game cg-board",
    ".study__board cg-board",
    ".main-board cg-board",
    "main cg-board"
  ];
  const mainBoardSelector = mainBoardSelectors.join(", ");
  const primaryBoardSelector = mainBoardSelectors.slice(0, -1).join(", ");
  const liveBoardSelector = "cg-board:not([data-lfs-puzzle-buffer])";
  const findMainBoard = () => {
    let firstMatch = null;
    for (const selector of mainBoardSelectors) {
      let bestBoard = null;
      let bestArea = 0;
      for (const board of document.querySelectorAll(selector)) {
        if (board.dataset?.lfsPuzzleBuffer !== undefined) continue;
        firstMatch ??= board;
        const rect = board.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0 || rect.width * rect.height <= bestArea) continue;
        bestArea = rect.width * rect.height;
        bestBoard = board;
      }
      if (bestBoard) return bestBoard;
    }
    return firstMatch;
  };
  const pieceNames = ["wk", "wq", "wr", "wb", "wn", "wp", "bk", "bq", "br", "bb", "bn", "bp"];
  const analysisFeatures = [
    ["threatColoringEnabled", "Bedrohungsfarben"],
    ["selectedPieceWedgeEnabled", "Kandidatenzüge"],
    ["selectedPieceWedgeOnlySelected", "Keile nur für Auswahl", "selectedPieceWedgeEnabled"],
    ["wedgeShowAllForksEnabled", "Alle Gabeln anzeigen", "selectedPieceWedgeEnabled"],
    ["wedgeBasePiecePreviewEnabled", "Figur an Keilbasis", "selectedPieceWedgeEnabled"],
    ["highlightCascadesEnabled", "Highlights"],
    ["attackHighlightEnabled", "Angriffs-Highlight", "highlightCascadesEnabled"],
    ["defenseHighlightEnabled", "Verteidigungs-Highlight", "highlightCascadesEnabled"],
    ["highlightCascadeLinesEnabled", "Highlightlinien", "highlightCascadesEnabled"],
    ["highlightCascadeLinesHoldEnabled", "Linie halten", "highlightCascadeLinesEnabled"],
    ["highlightCascadeReverseEnabled", "Umgekehrte Richtung", "highlightCascadesEnabled"],
    ["threatenedPieceOutlineEnabled", "Angriffe"],
    ["pinnedPieceOutlineEnabled", "Fesselung"],
    ["kingMovementFieldsEnabled", "Königbewegungsfelder"],
    ["defenseCirclesEnabled", "Verteidigungen"],
    ["threatCenterOutlineEnabled", "Figurenkontur"],
    ["threatCenterHatchExchangeFilterEnabled", "Nur haltbare Schraffur", "threatCenterOutlineEnabled"],
    ["threatCenterHatchOnlySelectedCanCapture", "Nur durch ausgewählte Figur bedroht", "threatCenterOutlineEnabled"]
  ];
  let settings = { ...defaults };
  let analysisToolbar;
  let analysisEnabledInput;
  let zenToggle;
  let zenHome;
  let boardLayout;
  let zenBoard;
  let zenSlide;
  let autoZenPageKey = null;
  let zenModePreferences;
  let activeZenMode;
  let autoZenPath = globalThis.location?.pathname ?? "";
  let zenOrientationObserver;
  let zenOrientationBoard;
  let zenResizeObserver;
  let zenResizeFrame = 0;
  let viewportFrame = 0;
  let zenResizeTarget;
  let zenResizeBoard;
  let zenResizeSideElements = new Set();
  let boardAnchoredElementsFrame;
  let boardAnchoredElementsRect;
  let zenCenterFrame;
  let zenClockFrame;
  let zenClockProgressFrame;
  let zenSideFrame;
  let zenSideElements = [];
  let zenClockOverlay;
  let zenClockRows;
  let zenPuzzleOutline;
  let zenPuzzleOutlinePath;
  let zenClockSources = { top: null, bottom: null };
  let zenClockGame;
  let analysisClocks = null;
  const zenClockMaxTimes = new Map();
  const zenClockProgress = new Map();
  const miniTimelines = new Map();
  let miniClockSerial = 0;
  let miniClockFrame = 0;
  let miniClockResize;
  let miniClockVisibility;
  let normalRoundApp;
  let normalRoundSide;
  let normalRoundTable;
  let normalRoundFrame;
  let normalRoundLayoutTimer;
  let zenBoardMissingTimer;
  let boardSizeCapBoard;
  let boardSizeCap = restoredBoardSizeCap;
  let boardSizeCapWrappers = new Set();
  let lastLayoutPath = globalThis.location?.pathname ?? "";
  let fullscreenTransitioning = false;
  let viewportSettleTimer;
  let pvPreviewFrame;
  let pvAnimationPositionFrame;
  let pvAnimationInProgress = false;
  let pvPreview;
  let pvPreviewBoard;
  let pvPreviewSlider;
  let pvHoveredSlider;
  let pvPreviewFen;
  let pvPreviewSourceSlider;
  let pvPreviewSourceRow;
  let pvPreviewSourceFen;
  let pvPreviewSourceOrientation;
  let pvPreviewSourceIndex = -1;
  let pvPreviewSpeedSlider;
  let pvPreviewSpeedRow;
  let pvPreviewSpeedFen;
  let pvPreviewSpeedIndex = -1;
  let pvPreviewSpeedTime = 0;
  let pvPreviewStepDuration;
  const analysisInputs = new Map();
  const analysisRows = new Map();

  function observeZenBoardOrientation(board) {
    const nextOrientationBoard = board?.matches(".cg-wrap") ? board : board?.querySelector(".cg-wrap") ?? null;
    if (nextOrientationBoard === zenOrientationBoard) return;
    zenOrientationObserver?.disconnect();
    zenOrientationBoard = nextOrientationBoard;
    if (!zenOrientationBoard) return;

    zenOrientationObserver = new MutationObserver(() => {
      scheduleZenClockUpdate();
      if (document.documentElement.hasAttribute("data-lfs-zen-mode")) scheduleZenSideUpdate();
    });
    zenOrientationObserver.observe(zenOrientationBoard, { attributes: true, attributeFilter: ["class"] });
  }

  function clearBoardSizeCap() {
    for (const wrapper of boardSizeCapWrappers) {
      wrapper.removeAttribute("data-lfs-board-size-cap");
      wrapper.removeAttribute("data-lfs-board-size-fixed");
      wrapper.style.removeProperty("--lfs-board-size-cap-width");
      wrapper.style.removeProperty("--lfs-board-size-cap-height");
    }
    boardSizeCapWrappers.clear();
  }

  function isFlippingBoard(board) {
    return board?.closest?.("[data-lfs-self-play-flipping]");
  }

  function syncBoardSizeCap(board = findMainBoard()) {
    // The projected width approaches zero during a flip. Never feed it back into layout.
    if (isFlippingBoard(board)) return;
    // A provisional cap also constrains the next measurement. Leave a new
    // board free to grow or shrink until its natural layout has settled.
    if (pendingLayout?.measureNaturalSize) return;
    if (discardRestoredBoardSizeCap) {
      boardSizeCap = null;
      globalThis.sessionStorage?.removeItem(activeBoardSizeCapStorageKey);
      discardRestoredBoardSizeCap = false;
    }
    const wrapper = board?.closest(".cg-wrap") ?? null;
    if (board !== boardSizeCapBoard) {
      clearBoardSizeCap();
      boardSizeCapBoard = board;
    }
    const fullscreenWindow = isFullscreenWindow();
    const keepSize = settings.enabled && (fullscreenWindow
      || document.documentElement.hasAttribute("data-lfs-zen-mode"));
    // In windowed mode, let Lichess size the board and keep the latest size for F11.
    if (!keepSize) clearBoardSizeCap();
    if (!board || !wrapper) return;

    let capturedBoardSizeCap = false;
    if (!keepSize || !boardSizeCap) {
      // No new capture while a fullscreen switch is still settling: the
      // rect can be the transient transition size. Letting it become the
      // locked reference would permanently freeze a too-large or too-small
      // board for later games.
      if (fullscreenWindow && fullscreenTransitioning) return;
      const wrapperRect = wrapper.getBoundingClientRect();
      const boardRect = board.getBoundingClientRect();
      if (!wrapperRect.width || !wrapperRect.height || !boardRect.width || !boardRect.height) return;
      boardSizeCap = {
        width: wrapperRect.width,
        height: wrapperRect.height,
        boardWidth: boardRect.width,
        boardHeight: boardRect.height
      };
      capturedBoardSizeCap = true;
    }
    if (!keepSize) return;
    const localBoardStack = wrapper.closest(".lfs-maia-board-stack");
    if (localBoardStack && !fullscreenWindow && !fullscreenTransitioning) {
      // Zen can render the local board smaller than the size captured before entering it.
      const { width, height } = wrapper.getBoundingClientRect();
      if (width > 0 && height > 0 && (width < boardSizeCap.width || height < boardSizeCap.height)) {
        const boardRect = board.getBoundingClientRect();
        boardSizeCap = { width, height, boardWidth: boardRect.width, boardHeight: boardRect.height };
        capturedBoardSizeCap = true;
      }
    }
    const wrappers = new Set([...document.querySelectorAll(primaryBoardSelector)]
      .filter(candidate => candidate.dataset?.lfsPuzzleBuffer === undefined)
      .map(candidate => candidate.closest(".cg-wrap"))
      .filter(Boolean));
    wrappers.add(wrapper);
    if (localBoardStack) wrappers.add(localBoardStack);
    for (const previousWrapper of boardSizeCapWrappers) {
      if (wrappers.has(previousWrapper)) continue;
      previousWrapper.removeAttribute("data-lfs-board-size-cap");
      previousWrapper.removeAttribute("data-lfs-board-size-fixed");
      previousWrapper.style.removeProperty("--lfs-board-size-cap-width");
      previousWrapper.style.removeProperty("--lfs-board-size-cap-height");
    }
    for (const candidateWrapper of wrappers) {
      candidateWrapper.style.setProperty("--lfs-board-size-cap-width", `${boardSizeCap.width}px`);
      candidateWrapper.style.setProperty("--lfs-board-size-cap-height", `${boardSizeCap.height}px`);
      candidateWrapper.setAttribute("data-lfs-board-size-cap", "");
      if (fullscreenWindow) candidateWrapper.setAttribute("data-lfs-board-size-fixed", "");
      else candidateWrapper.removeAttribute("data-lfs-board-size-fixed");
    }
    boardSizeCapWrappers = wrappers;
    if ((!boardSizeCap.boardWidth || !boardSizeCap.boardHeight) && !(fullscreenWindow && fullscreenTransitioning)) {
      const boardRect = board.getBoundingClientRect();
      if (boardRect.width && boardRect.height) {
        boardSizeCap.boardWidth = boardRect.width;
        boardSizeCap.boardHeight = boardRect.height;
      }
    }
    if (capturedBoardSizeCap && (isFullscreenWindow() || document.documentElement.hasAttribute("data-lfs-zen-mode"))) {
      persistBoardSizeCap();
    }
  }

  window.addEventListener("pagehide", () => {
    persistBoardSizeCap();
    persistZenOffset();
  });

  function observeZenBoardSize(container, board) {
    if (container === zenResizeTarget && board === zenResizeBoard) return;
    zenResizeObserver?.disconnect();
    zenResizeTarget = container;
    zenResizeBoard = board;
    if (typeof ResizeObserver !== "function" || !container) return;

    zenResizeSideElements = new Set();
    zenResizeObserver = new ResizeObserver(() => {
      // The first nonzero resize is delivered before paint. Waiting another
      // frame here would expose the unconfigured board for exactly one paint.
      if (zenResizeTarget && zenResizeTarget !== zenBoard) {
        syncBoardLayout();
        return;
      }
      if (zenResizeFrame) return;
      zenResizeFrame = requestAnimationFrame(() => {
        zenResizeFrame = 0;
        if (pendingLayout) {
          scheduleBoardReveal();
          return;
        }
        syncBoardSizeCap();
        scheduleBoardAnchoredElements();
        scheduleZenClockUpdate();
        if (document.documentElement.hasAttribute("data-lfs-zen-mode")) {
          centerZenBoard();
        }
      });
    });
    zenResizeObserver.observe(container);
    if (board && board !== container) zenResizeObserver.observe(board);
    observeZenSideSizes(zenSideElements);
  }

  function observeZenSideSizes(elements) {
    const nextElements = new Set(elements);
    for (const element of zenResizeSideElements) {
      if (!nextElements.has(element)) zenResizeObserver?.unobserve(element);
    }
    if (zenResizeObserver) {
      for (const element of nextElements) {
        if (!zenResizeSideElements.has(element)) zenResizeObserver.observe(element);
      }
    }
    zenResizeSideElements = nextElements;
  }

  function removeAnalysisToolbar() {
    analysisToolbar?.remove();
    zenToggle?.remove();
    zenHome?.remove();
    zenHome = null;
    analysisToolbar = null;
    zenToggle = null;
    analysisEnabledInput = null;
    analysisInputs.clear();
    analysisRows.clear();
  }

  function syncAnalysisToolbar() {
    if (!settings.enabled) {
      removeAnalysisToolbar();
      return;
    }
    if (!analysisToolbar) {
      analysisToolbar = document.createElement("aside");
      analysisToolbar.id = "lfs-analysis-toolbar";
      analysisToolbar.setAttribute("aria-label", "Analyse-Schnellzugriff");

      const header = document.createElement("div");
      header.className = "lfs-analysis-toolbar-header";
      const title = document.createElement("button");
      title.type = "button";
      title.className = "lfs-analysis-toolbar-title";
      title.textContent = "Analyse";
      title.setAttribute("aria-label", "Analyseleiste ausklappen");
      title.setAttribute("aria-expanded", "false");
      const masterLabel = document.createElement("label");
      masterLabel.className = "lfs-analysis-toolbar-master";
      analysisEnabledInput = document.createElement("input");
      analysisEnabledInput.type = "checkbox";
      analysisEnabledInput.setAttribute("role", "switch");
      analysisEnabledInput.setAttribute("aria-label", "Alle Analysefunktionen aktivieren oder deaktivieren");
      analysisEnabledInput.addEventListener("click", event => {
        if (event.detail) setTimeout(() => analysisEnabledInput.blur(), 0);
      });
      analysisEnabledInput.addEventListener("change", () => {
        const value = analysisEnabledInput.checked;
        settings = normalize({ ...settings, analysisEnabled: value });
        apply(document.documentElement);
        chrome.storage.local.set({ analysisEnabled: value });
      });
      masterLabel.append(analysisEnabledInput);
      const featureList = document.createElement("div");
      featureList.className = "lfs-analysis-toolbar-features";
      featureList.hidden = true;
      header.addEventListener("click", event => {
        if (event.target.closest(".lfs-analysis-toolbar-master")) return;
        featureList.hidden = !featureList.hidden;
        title.setAttribute("aria-expanded", String(!featureList.hidden));
        title.setAttribute("aria-label", featureList.hidden ? "Analyseleiste ausklappen" : "Analyseleiste einklappen");
        if (event.detail) title.blur();
      });
      header.append(title, masterLabel);
      analysisToolbar.append(header, featureList);

      // Like the Lichess logo, use a real link so Self Play can intercept
      // a normal click and finish saving its position before returning home.
      zenHome = document.createElement("a");
      zenHome.id = "lfs-zen-home";
      zenHome.href = "/";
      zenHome.title = "Zur Lichess-Startseite";
      zenHome.setAttribute("aria-label", zenHome.title);
      zenHome.append(LichessIcons.create("home"));

      zenToggle = document.createElement("button");
      zenToggle.id = "lfs-zen-toggle";
      zenToggle.type = "button";
      zenToggle.append(LichessIcons.create("zen"));
      zenToggle.setAttribute("aria-label", "Zenmodus aktivieren");
      zenToggle.setAttribute("aria-pressed", "false");
      zenToggle.addEventListener("click", event => {
        if (!zenBoard) return;
        setZenMode(!document.documentElement.hasAttribute("data-lfs-zen-mode"), true);
        if (event.detail) zenToggle.blur();
      });

      for (const [key, labelText, parentKey] of analysisFeatures) {
        const label = document.createElement("label");
        label.className = parentKey ? "lfs-analysis-toolbar-feature lfs-analysis-toolbar-child" : "lfs-analysis-toolbar-feature";
        if (key === "highlightCascadeLinesEnabled") label.classList.add("lfs-analysis-toolbar-line-toggle");
        const input = document.createElement("input");
        input.type = "checkbox";
        input.setAttribute("role", "switch");
        input.addEventListener("click", event => {
          if (event.detail) setTimeout(() => input.blur(), 0);
        });
        input.addEventListener("change", () => {
          const value = input.checked;
          settings = normalize({ ...settings, [key]: value });
          apply(document.documentElement);
          syncAnalysisToolbar();
          chrome.storage.local.set({ [key]: value });
        });
        const text = document.createElement("span");
        text.textContent = labelText;
        label.append(input, text);
        featureList.append(label);
        analysisInputs.set(key, input);
        analysisRows.set(key, { label, parentKey });
      }

      document.documentElement.append(zenHome, zenToggle, analysisToolbar);
    }

    if (isAnalysisAutoDisabled()) {
      analysisToolbar.remove();
      return;
    }
    if (!analysisToolbar.isConnected) document.documentElement.append(analysisToolbar);

    analysisEnabledInput.checked = settings.analysisEnabled;
    for (const [key, input] of analysisInputs) {
      input.checked = settings[key];
    }

    for (const [key, { label, parentKey }] of analysisRows) label.hidden = Boolean(parentKey) && !settings[parentKey];
  }

  function autoEnableZenForSession(board) {
    const path = globalThis.location?.pathname ?? "";
    if (path !== autoZenPath) {
      autoZenPath = path;
      autoZenPageKey = null;
    }
    if (!board || !zenBoard || !settings.enabled || !zenModePreferences) return;
    const local = board.closest("[data-lfs-local-mode]")?.getAttribute("data-lfs-local-mode");
    const type = local || (/^\/training(?:\/|$)/i.test(path) || board.closest(".puzzle") ? "puzzle"
      : board.closest(".study__board") ? "study"
      : board.closest(".analyse__board") ? "analysis"
      : board.closest(".round__app, .bot-game") || /^\/(?:game\/)?[a-zA-Z0-9]{8,12}\/?$/.test(path) ? "game" : null);
    activeZenMode = type;
    if (!type) return;
    const pageKey = type + "@" + path;
    if (pageKey === autoZenPageKey) return;
    autoZenPageKey = pageKey;
    const saved = zenModePreferences[type];
    const enabled = saved ?? (settings.autoZenOnSessionStart && type !== "study" && type !== "analysis");
    if (saved === false || (!restorePlaylistZenMode && !restoreZenRound)) setZenMode(enabled);
  }

  function cancelBoardReveal() {
    if (!pendingLayout) return;
    cancelAnimationFrame(revealFrame);
    revealFrame = 0;
    pendingLayout = null;
    document.documentElement.removeAttribute("data-lfs-board-layout-pending");
  }

  function beginBoardReveal() {
    const measureNaturalSize = !(boardSizeCap && (restorePlaylistZenMode || isFullscreenWindow()));
    if (measureNaturalSize) {
      clearBoardSizeCap();
      boardSizeCap = null;
    }
    pendingLayout = { host: zenBoard, measureNaturalSize, matches: 0 };
    document.documentElement.setAttribute("data-lfs-board-layout-pending", "");
    scheduleBoardReveal();
  }

  function scheduleBoardReveal() {
    if (pendingLayout && !revealFrame) revealFrame = requestAnimationFrame(measureBoardLayout);
  }

  function measureBoardLayout() {
    revealFrame = 0;
    const state = pendingLayout;
    if (!state || !state.host.isConnected || state.host !== zenBoard) return cancelBoardReveal();
    const root = document.documentElement;
    const board = zenBoard.querySelector(liveBoardSelector);
    // Settings, load, the local host and the flip-end event resume this pass.
    // A buffered puzzle already has a cover and needn't wait for page images.
    if (!board || !zenModePreferences || isFlippingBoard(board) || document.readyState === "loading" ||
        (document.readyState !== "complete" && !root.hasAttribute("data-lfs-playlist-waiting")) ||
        board.closest("[data-lfs-maia-layout-pending], [data-lfs-position-pending]:not([data-lfs-maia-task-board])")) return;

    syncBoardSizeCap(board);
    const zen = root.hasAttribute("data-lfs-zen-mode");
    if (zen) {
      if (!centerZenBoard()) {
        state.snapshot = null;
        if (board.offsetWidth && board.offsetHeight) scheduleBoardReveal();
        return;
      }
    } else {
      syncBoardAnchoredElements();
      syncZenClockOverlayForBoard();
    }
    if (!board.offsetWidth || !board.offsetHeight) return; // ResizeObserver resumes a collapsed board.
    const sides = zen ? zenSideElements : boardLayout?.querySelectorAll(".material") ?? [];
    const snapshot = [Number(zen), innerWidth, innerHeight, ...[zenBoard, board.closest(".cg-wrap"), board, ...sides]
      .filter(Boolean).flatMap(element => {
        const { left, top, width, height } = element.getBoundingClientRect();
        return [left, top, width, height];
      })];
    const stable = state.board === board && state.snapshot?.length === snapshot.length &&
      snapshot.every((value, i) => Math.abs(value - state.snapshot[i]) < .1);
    state.board = board;
    state.matches = stable ? state.matches + 1 : 0;
    state.snapshot = snapshot;
    if (document.fonts?.status === "loading") {
      state.snapshot = null;
      void document.fonts.ready.then(scheduleBoardReveal);
      return;
    }
    if (fullscreenTransitioning || state.matches < 2) return scheduleBoardReveal();
    if (state.measureNaturalSize) {
      // Apply the cap only after three matching frames. Validate once more
      // after Chessground's resize pass, restarting if the cap moved anything.
      state.measureNaturalSize = false;
      syncBoardSizeCap(board);
      if (zen || isFullscreenWindow()) return scheduleBoardReveal();
    }
    if (restoreZenRound) {
      globalThis.sessionStorage?.removeItem(zenRoundTransitionKey);
      root.removeAttribute("data-lfs-zen-round-transition");
      restoreZenRound = false;
    }
    restorePlaylistZenMode = false;
    root.removeAttribute("data-lfs-zen-restore-pending");
    cancelBoardReveal();
  }

  window.addEventListener("load", scheduleBoardReveal, { once: true });
  document.addEventListener("DOMContentLoaded", scheduleBoardReveal, { once: true });

  function syncBoardLayout() {
    if (!settings.enabled) {
      document.documentElement.removeAttribute("data-lfs-zen-mode");
      document.documentElement.removeAttribute("data-lfs-zen-restore-pending");
      if (restoreZenRound) {
        globalThis.sessionStorage?.removeItem(zenRoundTransitionKey);
        document.documentElement.removeAttribute("data-lfs-zen-round-transition");
        restoreZenRound = false;
      }
      restorePlaylistZenMode = false;
      cancelBoardReveal();
      boardLayout?.removeAttribute("data-lfs-board-layout");
      boardLayout = null;
      if (zenBoard) {
        zenBoard.removeAttribute("data-lfs-zen-board");
        clearZenOffset(zenBoard);
        zenBoard = null;
      }
      clearBoardSizeCap();
      boardSizeCapBoard = null;
      boardSizeCap = null;
      zenOrientationObserver?.disconnect();
      zenOrientationObserver = null;
      zenOrientationBoard = null;
      zenResizeObserver?.disconnect();
      zenResizeObserver = null;
      zenResizeTarget = null;
      zenResizeBoard = null;
      clearTimeout(zenBoardMissingTimer);
      zenBoardMissingTimer = null;
      cancelAnimationFrame(zenCenterFrame);
      zenCenterFrame = 0;
      cancelAnimationFrame(zenSideFrame);
      zenSideFrame = 0;
      document.documentElement.style.removeProperty("--lfs-board-ui-scale");
      const rootChoice = document.querySelector("#promotion-choice");
      clearBoardAnchoredPromotion(rootChoice);
      boardAnchoredElementsRect = null;
      return;
    }
    const board = findMainBoard();
    if (pendingLayout && (!board || !pendingLayout.host.isConnected)) cancelBoardReveal();
    const layout = board?.closest(".lfs-maia-game-page.round")
      ?? board?.closest(".puzzle, .analyse, .round__app, .bot-game, .study__main, main") ?? null;
    const containers = [
      board?.closest(".round__app__board"),
      board?.closest(".puzzle__board"),
      board?.closest(".analyse__board"),
      board?.closest(".bot-game__board"),
      board?.closest(".study__board"),
      board?.closest(".main-board"),
      board?.closest(".cg-wrap")
    ];
    const nextZenBoard = containers.find(candidate => {
      const rect = candidate?.getBoundingClientRect();
      return rect?.width > 0 && rect?.height > 0;
    }) ?? null;
    if (board && !nextZenBoard && board.matches(primaryBoardSelector)) {
      // An initially collapsed Chessground may only become measurable after
      // its stylesheet loads. Its first resize must run the full mount path.
      observeZenBoardSize(containers.find(Boolean), board);
      return;
    }
    if (!nextZenBoard && document.documentElement.hasAttribute("data-lfs-zen-mode") && !restorePlaylistZenMode) {
      if (!zenBoardMissingTimer) {
        zenBoardMissingTimer = setTimeout(() => {
          zenBoardMissingTimer = null;
          if (!findMainBoard()) {
            if (zenBoard) setZenMode(false);
            else document.documentElement.removeAttribute("data-lfs-zen-mode");
          } else syncBoardLayout();
        }, 1000);
      }
      return;
    }
    clearTimeout(zenBoardMissingTimer);
    zenBoardMissingTimer = null;
    const zenBoardChanged = zenBoard !== nextZenBoard;
    const previousZenOffset = zenBoardChanged && zenBoard ? [
      zenBoard.style.getPropertyValue("--lfs-zen-offset-x"),
      zenBoard.style.getPropertyValue("--lfs-zen-offset-y")
    ] : null;
    // The zen offset belongs to the current page; replacing its board can retain it.
    const currentPath = globalThis.location?.pathname ?? "";
    const newGamePage = zenBoard && currentPath !== lastLayoutPath;
    if (currentPath !== lastLayoutPath) lastLayoutPath = currentPath;
    if (newGamePage) {
      globalThis.sessionStorage?.removeItem(zenOffsetStorageKey);
      clearZenOffset(zenBoard);
    }
    if (boardLayout && boardLayout !== layout) boardLayout.removeAttribute("data-lfs-board-layout");
    if (zenBoard && zenBoardChanged) {
      zenBoard.removeAttribute("data-lfs-zen-board");
      clearZenOffset(zenBoard);
    }
    boardLayout = layout;
    zenBoard = nextZenBoard;
    boardLayout?.toggleAttribute("data-lfs-board-layout", settings.boardTopGapPercent > 0);
    zenBoard?.toggleAttribute("data-lfs-zen-board", true);
    if (zenBoard && (zenBoardChanged || newGamePage) && (restorePlaylistZenMode || board.matches(primaryBoardSelector)) && !isFlippingBoard(board)) {
      beginBoardReveal();
    }
    autoEnableZenForSession(board);
    observeZenBoardOrientation(zenBoard);
    observeZenBoardSize(zenBoard, board);
    syncBoardSizeCap(board);
    if (!newGamePage && zenBoardChanged && zenBoard && previousZenOffset && document.documentElement.hasAttribute("data-lfs-zen-mode")) {
      if (previousZenOffset[0]) zenBoard.style.setProperty("--lfs-zen-offset-x", previousZenOffset[0]);
      if (previousZenOffset[1]) zenBoard.style.setProperty("--lfs-zen-offset-y", previousZenOffset[1]);
    } else if (restorePlaylistZenMode && zenBoardChanged && zenBoard && restoredZenOffset && document.documentElement.hasAttribute("data-lfs-zen-mode")) {
      zenBoard.style.setProperty("--lfs-zen-offset-x", `${restoredZenOffset.x}px`);
      zenBoard.style.setProperty("--lfs-zen-offset-y", `${restoredZenOffset.y}px`);
    }
    if (zenToggle) {
      zenToggle.hidden = !zenBoard;
      zenToggle.disabled = !zenBoard;
    }
    if (!zenBoard && !restorePlaylistZenMode && document.documentElement.hasAttribute("data-lfs-zen-mode")) {
      document.documentElement.removeAttribute("data-lfs-zen-mode");
      zenToggle?.setAttribute("aria-pressed", "false");
      zenToggle?.setAttribute("aria-label", "Zenmodus aktivieren");
    }
    if (restorePlaylistZenMode && zenBoard) {
      zenToggle?.setAttribute("aria-pressed", "true");
      zenToggle?.setAttribute("aria-label", "Zenmodus deaktivieren");
    }
    if (pendingLayout) scheduleBoardReveal();
    else if (zenBoard && document.documentElement.hasAttribute("data-lfs-zen-mode")) centerZenBoard();
    scheduleBoardAnchoredElements();
  }

  function setZenMode(enabled, remember = false) {
    if (!settings.enabled) return;
    if (!zenBoard) return;
    if (remember && activeZenMode) {
      zenModePreferences = { ...zenModePreferences, [activeZenMode]: enabled };
      chrome.storage.local.set({ lfsZenByMode: zenModePreferences });
    }
    if (enabled) syncBoardSizeCap();
    const root = document.documentElement;
    root.toggleAttribute("data-lfs-zen-mode", enabled);
    zenToggle?.setAttribute("aria-pressed", String(enabled));
    zenToggle?.setAttribute("aria-label", `Zenmodus ${enabled ? "deaktivieren" : "aktivieren"}`);
    if (enabled) {
      syncBoardSizeCap();
      persistBoardSizeCap();
      centerZenBoard();
      return;
    }

    if (restoreZenRound) {
      globalThis.sessionStorage?.removeItem(zenRoundTransitionKey);
      root.removeAttribute("data-lfs-zen-round-transition");
      restoreZenRound = false;
    }
    restorePlaylistZenMode = false;
    root.removeAttribute("data-lfs-zen-restore-pending");
    syncBoardSizeCap();
    persistBoardSizeCap();
    globalThis.sessionStorage?.removeItem(zenOffsetStorageKey);
    clearZenOffset(zenBoard);
    syncBoardAnchoredElements();
    syncNormalRoundLayout();
    scheduleZenClockUpdate();
  }

  // At the swap the new face is still flat. Later frames have projected bounds.
  document.addEventListener("lfs-self-play-reserve-layout", event => {
    centerZenBoard(event.target);
    syncZenSideElements(event.target);
  });

  document.addEventListener("lfs-self-play-board-shown", syncBoardLayout);

  document.addEventListener("lfs-self-play-flip-end", () => {
    syncBoardLayout();
    scheduleZenClockUpdate();
  });

  document.addEventListener("lfs-self-play-zen-start", () => {
    autoZenPageKey = null;
    syncBoardLayout();
  });
  document.addEventListener("lfs-maia-round-layout-end", () => {
    autoZenPageKey = null;
    activeZenMode = null;
  });
  document.addEventListener("lfs-self-play-zen-end", () => setZenMode(false));
  document.addEventListener("lfs-maia-setup-open", () => setZenMode(false));

  function handleZenShortcut(event) {
    if (!settings.enabled) return;
    const key = event.key?.toLowerCase();
    if (key !== "z" && key !== "a") return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    if (target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName)) return;
    if (key === "z") {
      if (!zenBoard) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) setZenMode(!document.documentElement.hasAttribute("data-lfs-zen-mode"), true);
      return;
    }
    if (isAnalysisAutoDisabled()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) {
      const value = !settings.analysisEnabled;
      settings = normalize({ ...settings, analysisEnabled: value });
      apply(document.documentElement);
      chrome.storage.local.set({ analysisEnabled: value });
    }
  }

  window.addEventListener("keydown", handleZenShortcut, true);

  function clearNormalRoundLayout() {
    cancelAnimationFrame(normalRoundFrame);
    if (normalRoundApp) {
      normalRoundApp.removeAttribute("data-lfs-normal-fit");
      normalRoundApp.style.removeProperty("--lfs-normal-app-height");
      for (const child of normalRoundApp.querySelectorAll("[data-lfs-normal-moves]")) child.removeAttribute("data-lfs-normal-moves");
    }
    if (normalRoundSide) {
      normalRoundSide.removeAttribute("data-lfs-normal-fit");
      normalRoundSide.style.removeProperty("--lfs-normal-side-offset");
    }
    if (normalRoundTable) {
      normalRoundTable.removeAttribute("data-lfs-normal-fit");
    }
    normalRoundApp = null;
    normalRoundSide = null;
    normalRoundTable = null;
    normalRoundFrame = 0;
  }

  function syncNormalRoundLayout(waitForReflow = false) {
    if (!settings.enabled) {
      clearNormalRoundLayout();
      clearTimeout(normalRoundLayoutTimer);
      normalRoundLayoutTimer = null;
      return;
    }
    if (document.documentElement.hasAttribute("data-lfs-zen-mode") || normalRoundLayoutTimer) return;
    cancelAnimationFrame(normalRoundFrame);
    const measureAfterFrame = () => {
      normalRoundFrame = requestAnimationFrame(() => {
        if (document.documentElement.hasAttribute("data-lfs-zen-mode")) return;
        const board = document.querySelector(".round:not(.lfs-maia-game-page) .round__app .main-board cg-board");
        const app = board?.closest(".round__app");
        const round = app?.closest(".round");
        const side = round?.querySelector(".round__side");
        const table = app?.querySelector(".round__app__table");
        if (!board || !app || !side || !table || !app.querySelector(".resign, .abort, .act-confirm")) {
          clearNormalRoundLayout();
          return;
        }

        const boardRect = board.getBoundingClientRect();
        const appRect = app.getBoundingClientRect();
        const sideRect = side.getBoundingClientRect();
        const wideLayout = boardRect.width > 0 && boardRect.height > 0 && sideRect.right <= boardRect.left && appRect.right > boardRect.right;
        if (!wideLayout) {
          clearNormalRoundLayout();
          return;
        }

        const changed = app !== normalRoundApp || side !== normalRoundSide || table !== normalRoundTable;
        if (changed && normalRoundApp) clearNormalRoundLayout();
        const appStyle = getComputedStyle(app);
        const appPadding = (parseFloat(appStyle.paddingTop) || 0) + (parseFloat(appStyle.paddingBottom) || 0);

        normalRoundApp = app;
        normalRoundSide = side;
        normalRoundTable = table;
        app.setAttribute("data-lfs-normal-fit", "");
        app.style.setProperty("--lfs-normal-app-height", `${boardRect.height + appPadding}px`);
        table.setAttribute("data-lfs-normal-fit", "");
        for (const child of app.children) {
          child.toggleAttribute("data-lfs-normal-moves", getComputedStyle(child).gridArea.split(" / ")[0] === "moves");
        }
        side.setAttribute("data-lfs-normal-fit", "");

        normalRoundFrame = requestAnimationFrame(() => {
          if (document.documentElement.hasAttribute("data-lfs-zen-mode") || app !== normalRoundApp) return;
          const currentBoard = board.getBoundingClientRect();
          const currentSide = side.getBoundingClientRect();
          const offset = parseFloat(side.style.getPropertyValue("--lfs-normal-side-offset")) || 0;
          const renderedOffset = Number.parseFloat(getComputedStyle(side).translate?.split(/\s+/).at(-1));
          const targetOffset = currentBoard.top - currentSide.top + (Number.isFinite(renderedOffset) ? renderedOffset : offset);
          if (Math.abs(targetOffset - offset) >= 0.01) {
            side.style.setProperty("--lfs-normal-side-offset", `${targetOffset}px`);
            document.dispatchEvent(new Event("scroll"));
          }
          schedulePvPreviewSync();
        });
      });
    };
    if (waitForReflow) normalRoundFrame = requestAnimationFrame(measureAfterFrame);
    else measureAfterFrame();
  }

  function scheduleZenCenter() {
    if (pendingLayout) return scheduleBoardReveal();
    cancelAnimationFrame(zenCenterFrame);
    zenCenterFrame = requestAnimationFrame(centerZenBoard);
  }

  // Lay out at the destination once. Clock ticks, observers and subsequent
  // centering passes must never feed the animated offset back into layout.
  function zenLayoutRect(element) {
    const rect = element.getBoundingClientRect();
    if (!zenSlide || !zenBoard.contains(element)) return rect;
    const progress = zenSlide.motion.effect.getComputedTiming().progress ?? 1;
    return new DOMRect(rect.left - zenSlide.dx * (1 - progress), rect.top, rect.width, rect.height);
  }

  globalThis.LichessZenLayout = {
    rect: zenLayoutRect,
    clockTarget(board) {
      if (!zenBoard?.contains(board)) return;
      syncZenClockOverlayForBoard();
      const { top, bottom } = zenClockRows ?? {};
      if (!top?.rim || top.row.hidden || bottom.row.hidden) return;
      return { ...top.rim, progress: [top.progress, bottom.progress] };
    },
    async waitForSlide(board) {
      while (zenSlide && zenBoard?.contains(board)) {
        const { motion } = zenSlide;
        // A resize can cancel or replace the slide before its finish event.
        await motion.finished.catch(() => {});
        if (zenSlide?.motion === motion) break;
      }
    }
  };

  function stopZenSlide() {
    if (!zenSlide) return;
    for (const effect of zenSlide.effects) effect.cancel();
    zenSlide = null;
  }

  function slideZenBoard(board, from, sides, previousDistance) {
    const rect = board.getBoundingClientRect();
    const dx = from - rect.left;
    if (Math.abs(dx) < .01 || !rect.width || settings.disableAnimations || document.hidden ||
        matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // A quick reversal starts from the painted subpixel position. Scale the
    // duration with the remaining distance to keep acceleration consistent.
    const distance = Math.max(Math.abs(dx), previousDistance);
    const duration = settings.zenPreviewSlideMs * Math.sqrt(Math.abs(dx) / distance);
    if (!duration) return;
    const [x1, y1, x2, y2] = settings.zenPreviewSlideCurve;
    const timing = { duration, easing: `cubic-bezier(${x1}, ${y1 / -90}, ${x2}, ${y2 / -90})` };
    // Finish layout reads before starting any effects. Let the browser start
    // them on the same fresh frame, even after an expensive first preview.
    const offsets = [];
    for (const [element, old] of sides) {
      if (!element.isConnected || zenBoard.contains(element)) continue;
      const next = element.getBoundingClientRect();
      offsets.push([element, old.left - next.left, old.top - next.top]);
    }
    const composite = getComputedStyle(zenBoard).transform === "none" ? "replace" : "add";
    const effects = [];
    const move = (element, frames, mode = "add") => {
      const effect = element.animate(frames, { ...timing, composite: mode });
      effects.push(effect);
      return effect;
    };
    const peers = [zenClockOverlay, document.querySelector("#promotion-choice[data-lfs-board-promotion-anchor]"),
      document.querySelector("#lfs-puzzle-playlist-toolbar[data-lfs-zen-toolbar-positioned]")];
    for (const element of peers) {
      if (!element || zenBoard.contains(element)) continue;
      if (element.id === "lfs-puzzle-playlist-toolbar") element.style.setProperty("--lfs-zen-toolbar-left", rect.left + "px");
      move(element, { translate: [dx + "px", "0px"] });
    }
    for (const [element, x, y] of offsets) {
      if (x || y) move(element, { translate: [`${x}px ${y}px`, "0px 0px"] });
    }
    const tree = zenBoard.querySelector('#lfs-preview-snapshots[data-side="tree"]:not([hidden])');
    if (tree) {
      // The tree travels half as far. Keep the save button on the board edge.
      for (const child of tree.children) {
        if (child.classList.contains("lfs-snapshot-add")) continue;
        move(child, { transform: [`translateX(${-dx / 2}px)`, "translateX(0px)"], opacity: [0, 1] }, "replace");
      }
    }
    const motion = move(zenBoard, { transform: [`translateX(${dx}px)`, "translateX(0px)"] }, composite);
    zenSlide = { motion, dx, effects, distance };
    motion.onfinish = () => {
      if (zenSlide?.motion !== motion) return;
      stopZenSlide();
      document.dispatchEvent(new Event("scroll"));
    };
  }

  document.addEventListener("lfs-preview-layout-change", event => {
    const board = event.target;
    if (!zenBoard?.contains(board) || !document.documentElement.hasAttribute("data-lfs-zen-mode")) return;
    const from = board.getBoundingClientRect().left;
    const previousDistance = zenSlide?.distance ?? 0;
    const sides = zenSideElements.map(element => [element, element.getBoundingClientRect()]);
    stopZenSlide();
    centerZenBoard();
    if (!pendingLayout && !isFlippingBoard(board)) slideZenBoard(board, from, sides, previousDistance);
  });

  function centerZenBoard(flatBoard) {
    if (!zenBoard || !document.documentElement.hasAttribute("data-lfs-zen-mode")) return;
    const board = zenBoard.querySelector(liveBoardSelector);
    if (!board || (board !== flatBoard && isFlippingBoard(board))) return;
    syncBoardAnchoredElements();
    syncZenSideElements(flatBoard);
    // Task cards deliberately keep the board in the grid next to the prompt.
    if (zenBoard.closest("[data-lfs-maia-task-board]")) return true;
    if (settings.disableAnimations) stopZenSlide();
    const boardRect = zenLayoutRect(board);
    if (!boardRect.width || !boardRect.height) return;
    const offsetX = parseFloat(zenBoard.style.getPropertyValue("--lfs-zen-offset-x")) || 0;
    const offsetY = parseFloat(zenBoard.style.getPropertyValue("--lfs-zen-offset-y")) || 0;
    const sideRects = zenSideElements.map(element => element.getBoundingClientRect())
      .filter(rect => rect.width > 0 && rect.height > 0);
    const viewport = window.visualViewport ?? { width: window.innerWidth, height: window.innerHeight, offsetLeft: 0, offsetTop: 0 };
    const preview = globalThis.LichessMovePreview?.zenLayout?.(board, boardRect);
    const deltaX = viewport.offsetLeft + viewport.width / 2 + (preview?.shift ?? 0) - boardRect.left - boardRect.width / 2;
    let centerY = viewport.offsetTop + viewport.height * (0.5 - settings.zenBoardUpPercent / 100);
    if (zenSideElements.some(element => element.classList.contains("lfs-deployment-reserve"))) {
      const margin = boardRect.height / 2 + Math.max(0, ...sideRects.map(rect => rect.height)) + 10;
      centerY = Math.max(viewport.offsetTop + margin, Math.min(centerY, viewport.offsetTop + viewport.height - margin));
    }
    const deltaY = centerY - boardRect.top - boardRect.height / 2;
    if (Math.abs(deltaX) >= 0.01 || Math.abs(deltaY) >= 0.01) {
      stopZenSlide();
      const x = Math.abs(deltaX) < .01 ? offsetX : offsetX + deltaX;
      const y = Math.abs(deltaY) < .01 ? offsetY : offsetY + deltaY;
      if (x !== offsetX) zenBoard.style.setProperty("--lfs-zen-offset-x", `${x}px`);
      if (y !== offsetY) zenBoard.style.setProperty("--lfs-zen-offset-y", `${y}px`);
      globalThis.sessionStorage?.setItem(zenOffsetStorageKey, `${x},${y}`);
      // Chessground clears its cached pointer bounds on scroll, not on CSS translation.
      document.dispatchEvent(new Event("scroll"));
    }
    syncBoardAnchoredElements();
    // Fixed material and clocks use the translated bounds in this same paint.
    if (Math.abs(deltaX) >= 0.01 || Math.abs(deltaY) >= 0.01) syncZenSideElements(flatBoard);
    schedulePvPreviewSync();
    return Math.abs(deltaX) < .5 && Math.abs(deltaY) < .5;
  }

  function clearBoardAnchoredPromotion(choice) {
    let changed = choice?.hasAttribute("data-lfs-board-promotion-anchor") ?? false;
    if (changed) choice.removeAttribute("data-lfs-board-promotion-anchor");
    for (const property of ["--lfs-board-anchor-top", "--lfs-board-anchor-left", "--lfs-board-anchor-width", "--lfs-board-anchor-height"]) {
      if (choice?.style.getPropertyValue(property)) {
        choice.style.removeProperty(property);
        changed = true;
      }
    }
    return changed;
  }

  function syncBoardAnchoredElements() {
    const root = document.documentElement;
    const board = zenBoard?.querySelector(liveBoardSelector);
    if (isFlippingBoard(board)) return;
    const choice = document.querySelector("#promotion-choice");
    const rect = board && zenLayoutRect(board);
    if (!rect?.width || !rect.height) {
      const scaleChanged = root.style.getPropertyValue("--lfs-board-ui-scale") !== "";
      root.style.removeProperty("--lfs-board-ui-scale");
      const promotionChanged = clearBoardAnchoredPromotion(choice);
      const boardChanged = Boolean(boardAnchoredElementsRect);
      boardAnchoredElementsRect = null;
      if (scaleChanged && root.hasAttribute("data-lfs-zen-mode")) scheduleZenSideUpdate();
      if (scaleChanged || promotionChanged || boardChanged) document.dispatchEvent(new Event("lfs-board-layout"));
      return;
    }

    const nextRect = [rect.left, rect.top, rect.width, rect.height];
    const boardChanged = !boardAnchoredElementsRect
      || nextRect.some((value, index) => Math.abs(value - boardAnchoredElementsRect[index]) >= 0.1);
    boardAnchoredElementsRect = nextRect;
    const scale = boardSizeCap?.boardWidth && boardSizeCap.boardHeight
      ? Math.min(rect.width / boardSizeCap.boardWidth, rect.height / boardSizeCap.boardHeight)
      : 1;
    const scaleValue = String(Math.round(scale * 1e6) / 1e6);
    const scaleChanged = root.style.getPropertyValue("--lfs-board-ui-scale") !== scaleValue;
    if (scaleChanged) {
      root.style.setProperty("--lfs-board-ui-scale", scaleValue);
      if (root.hasAttribute("data-lfs-zen-mode")) scheduleZenSideUpdate();
      scheduleZenClockUpdate();
    }
    if (!choice || zenBoard.contains(choice)) {
      const promotionChanged = clearBoardAnchoredPromotion(choice);
      if (boardChanged || scaleChanged || promotionChanged) document.dispatchEvent(new Event("lfs-board-layout"));
      return;
    }

    let promotionChanged = false;
    if (!choice.hasAttribute("data-lfs-board-promotion-anchor")) {
      choice.setAttribute("data-lfs-board-promotion-anchor", "");
      promotionChanged = true;
    }
    for (const [property, value] of [
      ["--lfs-board-anchor-top", `${rect.top}px`],
      ["--lfs-board-anchor-left", `${rect.left}px`],
      ["--lfs-board-anchor-width", `${rect.width}px`],
      ["--lfs-board-anchor-height", `${rect.height}px`]
    ]) {
      if (choice.style.getPropertyValue(property) === value) continue;
      choice.style.setProperty(property, value);
      promotionChanged = true;
    }
    if (boardChanged || scaleChanged || promotionChanged) document.dispatchEvent(new Event("lfs-board-layout"));
  }

  function scheduleBoardAnchoredElements() {
    cancelAnimationFrame(boardAnchoredElementsFrame);
    boardAnchoredElementsFrame = requestAnimationFrame(() => {
      boardAnchoredElementsFrame = 0;
      syncBoardAnchoredElements();
    });
  }

  function createClockRows(overlay, suffix = "") {
    const rows = {};
    for (const side of ["top", "bottom"]) {
      const row = document.createElement("div");
      row.className = "lfs-zen-clock";
      row.dataset.side = side;
      row.setAttribute("role", "timer");
      row.setAttribute("aria-label", side === "top" ? "Zeit des oberen Spielers" : "Zeit des unteren Spielers");
      const time = document.createElement("span");
      time.className = "lfs-zen-clock-time";
      const svgNamespace = "http://www.w3.org/2000/svg";
      const bar = document.createElementNS(svgNamespace, "svg");
      bar.setAttribute("class", "lfs-zen-clock-bar");
      bar.setAttribute("aria-hidden", "true");
      const defs = document.createElementNS(svgNamespace, "defs");
      const gradient = document.createElementNS(svgNamespace, "linearGradient");
      gradient.id = `lfs-zen-clock-end-${side}${suffix}`;
      gradient.setAttribute("gradientUnits", "userSpaceOnUse");
      for (const [offset, opacity] of [["0%", 0], [`${100 - settings.zenClockActiveEndBlendPercent}%`, 1], ["100%", 1]]) {
        const stop = document.createElementNS(svgNamespace, "stop");
        stop.setAttribute("offset", offset);
        stop.setAttribute("stop-color", "white");
        stop.setAttribute("stop-opacity", opacity);
        gradient.append(stop);
      }
      defs.append(gradient);
      const paths = ["fill", "warning", "active-end"].map(name => {
        const path = document.createElementNS(svgNamespace, "path");
        path.setAttribute("class", `lfs-zen-clock-${name}`);
        path.setAttribute("pathLength", "100");
        return path;
      });
      const [fill, warning, end] = paths;
      end.style.stroke = `url(#${gradient.id})`;
      bar.append(defs, ...paths);
      row.append(time, bar);
      overlay.append(row);
      rows[side] = { row, time, bar, fill, warning, end, gradient };
    }
    return rows;
  }

  function ensureZenClockOverlay() {
    if (zenClockOverlay) return;
    zenClockOverlay = document.createElement("div");
    zenClockOverlay.id = "lfs-zen-clock-overlay";
    zenClockRows = createClockRows(zenClockOverlay);
    const svgNamespace = "http://www.w3.org/2000/svg";
    zenPuzzleOutline = document.createElementNS(svgNamespace, "svg");
    zenPuzzleOutline.setAttribute("class", "lfs-zen-clock-bar lfs-zen-puzzle-outline");
    zenPuzzleOutline.setAttribute("aria-hidden", "true");
    zenPuzzleOutlinePath = document.createElementNS(svgNamespace, "path");
    zenPuzzleOutlinePath.setAttribute("class", "lfs-zen-puzzle-outline-path");
    zenPuzzleOutline.append(zenPuzzleOutlinePath);
    zenPuzzleOutline.toggleAttribute("hidden", true);
    zenClockOverlay.append(zenPuzzleOutline);
    document.documentElement.append(zenClockOverlay);
  }

  const clockTimePattern = /\d+(?::\d{1,2}){1,2}(?:[.,]\d+)?|\d+(?:[.,]\d+)?/;
  const clockFaceCache = new WeakMap();
  function getClockFace(clock) {
    const cached = clockFaceCache.get(clock);
    if (cached && clock.contains(cached)) return cached;
    const face = clock.matches(".clock") ? clock : clock.querySelector(".clock") ?? clock;
    clockFaceCache.set(clock, face);
    return face;
  }

  function clockSeconds(text) {
    const match = clockTimePattern.exec(text);
    if (!match) return null;
    return match[0].replace(",", ".").split(":").reduce((total, part) => total * 60 + Number(part), 0);
  }

  function zenClockColorForSide(side, board = zenBoard?.querySelector(liveBoardSelector)) {
    const blackOrientation = board?.closest(".cg-wrap")?.classList.contains("orientation-black") ?? false;
    return side === "top" ? (blackOrientation ? "white" : "black") : (blackOrientation ? "black" : "white");
  }

  function rememberZenClockMaximum(color, remaining = null, maxima = zenClockMaxTimes) {
    if (remaining === null) return null;
    const maximum = Math.max(maxima.get(color) ?? remaining, remaining);
    maxima.set(color, maximum);
    return { remaining, maximum };
  }

  function updateZenClock(side, source, now = performance.now(), timeline = null) {
    const clockRow = (timeline?.rows ?? zenClockRows)[side];
    const { row, time } = clockRow;
    if (row.hidden !== !source) row.hidden = !source;
    if (!source) {
      row.removeAttribute("data-running");
      row.removeAttribute("data-critical");
      return false;
    }

    const face = getClockFace(source);
    const nextText = face.textContent.trim();
    const reading = source.lfsTime ? source.lfsTime.remainingMs / 1000 : clockSeconds(nextText);
    // Key by player colour, not by DOM element: flipping the board (F) swaps or
    // recreates the clock elements, but the colour's maximum and sub-second
    // estimate must follow the player so the timeline keeps its ratio.
    const color = timeline ? row.dataset.playerColor : zenClockColorForSide(side);
    const clockTime = source.lfsTime ? { remaining: reading, maximum: source.lfsTime.maximumMs / 1000 }
      : rememberZenClockMaximum(color, reading, timeline?.maxima);
    const estimates = timeline?.progress ?? zenClockProgress;
    const running = face.matches(".running") || source.matches(".running")
      || (face !== source && Boolean(source.querySelector(".running")));
    let progress = estimates.get(color);
    if (reading !== null && (!progress || progress.reading !== reading || progress.running !== running)) {
      let remaining = reading;
      if (!source.lfsTime && running && progress?.running && reading <= progress.reading) {
        // Carry the sub-second estimate across displayed clock ticks to avoid visible steps.
        const predicted = progress.remaining - (now - progress.timestamp) / 1000;
        if (predicted >= reading && predicted - reading <= 1.1) remaining = predicted;
      }
      progress = { reading, remaining, timestamp: now, running };
      estimates.set(color, progress);
    }
    const remaining = reading === null ? null : running
      ? Math.max(0, progress.remaining - (now - progress.timestamp) / 1000)
      : reading;
    const criticalThreshold = clockTime
      ? clockTime.maximum * settings.zenClockWarningThresholdPercent / 100
      : 10;
    row.toggleAttribute("data-running", running);
    row.toggleAttribute("data-critical", remaining !== null && remaining <= criticalThreshold);
    const showTime = !timeline && (!settings.zenClockShowTimeOnlyWhenLow || remaining !== null && remaining <= 10);
    if (time.hidden !== !showTime) time.hidden = !showTime;
    if (showTime && time.textContent !== nextText) time.textContent = nextText;
    clockRow.progress = clockTime
      ? clockTime.maximum > 0 ? Math.max(0, Math.min(100, remaining / clockTime.maximum * 100)) : 0
      : 100;
    updateZenClockStroke(clockRow);
    return running;
  }

  function updateZenClockStroke(clockRow) {
    const { fill, warning, end, gradient, length, progress = 100 } = clockRow;
    if (Math.abs((clockRow.lastStrokeProgress ?? -1) - progress) < 0.01) return;
    clockRow.lastStrokeProgress = progress;
    fill.setAttribute("stroke-dasharray", `${progress} 100`);
    warning.setAttribute("stroke-dasharray", `${progress} 100`);
    if (!length) return;
    const endSize = Math.min(progress, settings.zenClockActiveEndSizePercent);
    end.setAttribute("stroke-dasharray", `${endSize} 100`);
    end.setAttribute("stroke-dashoffset", -(progress - endSize));
    const startPoint = fill.getPointAtLength((progress - endSize) * length / 100);
    const endPoint = fill.getPointAtLength(progress * length / 100);
    gradient.setAttribute("x1", startPoint.x);
    gradient.setAttribute("y1", startPoint.y);
    gradient.setAttribute("x2", endPoint.x);
    gradient.setAttribute("y2", endPoint.y);
  }

  function animateZenClockProgress() {
    zenClockProgressFrame = 0;
    if (document.hidden || !zenClockRows || !zenClockOverlay?.hasAttribute("data-active")) return;
    const now = performance.now();
    const topRunning = updateZenClock("top", zenClockSources.top, now);
    const bottomRunning = updateZenClock("bottom", zenClockSources.bottom, now);
    if (topRunning || bottomRunning) zenClockProgressFrame = requestAnimationFrame(animateZenClockProgress);
  }

  function scheduleZenClockProgress() {
    cancelAnimationFrame(zenClockProgressFrame);
    if (!document.hidden) zenClockProgressFrame = requestAnimationFrame(animateZenClockProgress);
  }

  function positionZenClock(side, boardRect, timeline = null) {
    const clockRow = (timeline?.rows ?? zenClockRows)[side];
    const { row, bar, fill, warning, end, gradient } = clockRow;
    if (row.hidden) return;
    const local = timeline || zenClockOverlay.hasAttribute("data-board-local");
    const scale = timeline?.scale ?? (Number.parseFloat(document.documentElement.style.getPropertyValue("--lfs-board-ui-scale")) || 1);
    const margin = settings.zenClockMarginPx * scale;
    const thickness = timeline?.thickness ?? Number.parseFloat(zenClockOverlay.style.getPropertyValue("--lfs-zen-clock-line-thickness"));
    const pixelRatio = window.devicePixelRatio || 1;
    // A one-pixel line would otherwise disappear behind the board after rounding.
    const overlap = thickness * pixelRatio <= 1 ? 0 : 0.5 / pixelRatio;
    const distance = margin + thickness / 2 - overlap;
    const padding = margin + thickness - overlap;
    // Align stroke edges to device pixels while keeping them inside the board edge.
    const barLeft = Math.ceil((boardRect.left - margin + overlap) * pixelRatio) / pixelRatio - thickness;
    const barTop = Math.ceil((boardRect.top - margin + overlap) * pixelRatio) / pixelRatio - thickness;
    const barRight = Math.floor((boardRect.left + boardRect.width + margin - overlap) * pixelRatio) / pixelRatio + thickness;
    const barBottom = Math.floor((boardRect.top + boardRect.height + margin - overlap) * pixelRatio) / pixelRatio + thickness;
    const width = barRight - barLeft;
    const height = barBottom - barTop;
    bar.style.left = `${barLeft}px`;
    bar.style.top = `${barTop}px`;
    bar.style.width = `${width}px`;
    bar.style.height = `${height}px`;
    bar.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const shapePercent = settings.boardFieldShape === "round" ? settings.boardRoundPercent : settings.boardBevelPercent;
    const corner = settings.boardBevelEnabled ? boardRect.width * shapePercent / 1600 : 0;
    const rounded = corner > 0 && settings.boardFieldShape === "round";
    // Slightly overlap the board to avoid an antialiasing gap.
    const radius = corner > 0 ? corner + distance * (rounded ? 1 : 2 - Math.SQRT2) : 0;
    if (!timeline && side === "top") {
      const scale = 1000 / boardRect.width;
      clockRow.rim = { halfWidth: (width - thickness) * scale / 2, halfHeight: (height - thickness) * scale / 2,
        corner: radius * scale, rounded, thickness: thickness * scale };
    }
    const left = thickness / 2;
    const right = width - left;
    const edge = side === "top" ? left : height - left;
    const direction = side === "top" ? 1 : -1;
    const middle = height / 2;
    const sweep = side === "top" ? 1 : 0;
    const path = `M ${left} ${middle} L ${left} ${edge + direction * radius} `
      + (rounded ? `A ${radius} ${radius} 0 0 ${sweep} ${left + radius} ${edge} ` : `L ${left + radius} ${edge} `)
      + `L ${right - radius} ${edge} `
      + (rounded ? `A ${radius} ${radius} 0 0 ${sweep} ${right} ${edge + direction * radius} ` : `L ${right} ${edge + direction * radius} `)
      + `L ${right} ${middle}`;
    if (fill.getAttribute("d") !== path) {
      for (const stroke of [fill, warning, end]) stroke.setAttribute("d", path);
      clockRow.length = fill.getTotalLength();
    }
    gradient.children[1].setAttribute("offset", `${100 - settings.zenClockActiveEndBlendPercent}%`);
    clockRow.lastStrokeProgress = -1;
    updateZenClockStroke(clockRow);
    if (local) return;
    const reserve = zenBoard?.closest(".lfs-maia-game-page[data-lfs-timed]")
      ?.querySelector(".lfs-deployment-reserve.material-" + side);
    const pocket = reserve?.getBoundingClientRect();
    if (pocket?.width && pocket.left > 0) {
      // Keep the reserve buttons stationary even when the low-time digits appear.
      const room = Math.max(1, pocket.left - 8);
      const size = Math.min(settings.zenClockFontSizePx * scale, room / 4.6, pocket.height * .8);
      row.style.setProperty("--lfs-zen-clock-font-size", size + "px");
      row.style.left = Math.max(0, room - size * 4.6) + "px";
      row.style.width = size * 4.6 + "px";
      row.style.top = (pocket.top + pocket.height / 2 - size * .55) + "px";
      return;
    }
    row.style.removeProperty("--lfs-zen-clock-font-size");
    row.style.left = `${boardRect.left}px`;
    row.style.width = `${boardRect.width}px`;
    const rowHeight = row.getBoundingClientRect().height;
    const top = side === "top"
      ? boardRect.top - padding - settings.zenClockLineGapPx * scale - rowHeight
      : boardRect.bottom + padding + settings.zenClockLineGapPx * scale;
    row.style.top = `${top}px`;
  }

  function setZenClockPlayerColors() {
    if (!zenClockRows || !zenBoard) return;
    const topColor = zenClockColorForSide("top");
    const bottomColor = zenClockColorForSide("bottom");
    if (zenClockRows.top.row.dataset.playerColor !== topColor) zenClockRows.top.row.dataset.playerColor = topColor;
    if (zenClockRows.bottom.row.dataset.playerColor !== bottomColor) zenClockRows.bottom.row.dataset.playerColor = bottomColor;
  }

  function visibleClocks(root) {
    const visible = element => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const clockSelector = root.matches(".mini-game") ? ".mini-game__clock" : ".rclock";
    let clocks = [...root.querySelectorAll(clockSelector)].filter(visible);
    if (!clocks.length) clocks = [...root.querySelectorAll(".clock")].filter(visible);
    return clocks;
  }

  function zenPuzzlePlayerColor() {
    const preview = document.querySelector(".puzzle__board cg-board[data-lfs-move-preview-active]")?.dataset.lfsMovePreviewTurn;
    if (preview === "white" || preview === "black") return preview;
    if (document.querySelector(".puzzle__feedback.after")) return null;
    const current = document.querySelector(".puzzle__board cg-board")?.closest(".cg-wrap")?.dataset.lfsPuzzleTurn;
    if (current === "white" || current === "black") return current;
    const pageData = document.querySelector("#page-init-data")?.textContent;
    if (pageData) {
      try {
        const color = JSON.parse(pageData)?.data?.puzzle?.color;
        if (color === "white" || color === "black") return color;
      } catch {
        // Fall through to the board orientation below.
      }
    }
    return zenClockColorForSide("bottom");
  }

  function positionZenPuzzleOutline(boardRect, outline = zenPuzzleOutline, outlinePath = zenPuzzleOutlinePath) {
    if (!outline || outline.hasAttribute("hidden")) return;
    const scale = Number.parseFloat(document.documentElement.style.getPropertyValue("--lfs-board-ui-scale")) || 1;
    const margin = settings.zenClockMarginPx * scale;
    const thickness = Number.parseFloat(zenClockOverlay.style.getPropertyValue("--lfs-zen-clock-line-thickness"));
    const pixelRatio = window.devicePixelRatio || 1;
    const overlap = 0.5 / pixelRatio;
    const distance = margin + thickness / 2 - overlap;
    const barLeft = Math.ceil((boardRect.left - margin + overlap) * pixelRatio) / pixelRatio - thickness;
    const barTop = Math.ceil((boardRect.top - margin + overlap) * pixelRatio) / pixelRatio - thickness;
    const barRight = Math.floor((boardRect.left + boardRect.width + margin - overlap) * pixelRatio) / pixelRatio + thickness;
    const barBottom = Math.floor((boardRect.top + boardRect.height + margin - overlap) * pixelRatio) / pixelRatio + thickness;
    const width = barRight - barLeft;
    const height = barBottom - barTop;
    outline.style.left = `${barLeft}px`;
    outline.style.top = `${barTop}px`;
    outline.style.width = `${width}px`;
    outline.style.height = `${height}px`;
    const viewBox = `0 0 ${width} ${height}`;
    if (outline.getAttribute("viewBox") !== viewBox) outline.setAttribute("viewBox", viewBox);
    const shapePercent = settings.boardFieldShape === "round" ? settings.boardRoundPercent : settings.boardBevelPercent;
    const corner = settings.boardBevelEnabled ? boardRect.width * shapePercent / 1600 : 0;
    const rounded = corner > 0 && settings.boardFieldShape === "round";
    const cornerFactor = rounded ? 1 : 2 - Math.SQRT2;
    const radius = corner > 0 ? corner + distance * cornerFactor : 0;
    // Let the strip overlap the line by half a device pixel to avoid a hairline gap.
    if (outline !== zenPuzzleOutline) outline.lfsFlipRim = {
      width: width - 2 * overlap, height, rounded, boardWidth: boardRect.width,
      radius: radius ? radius + (thickness / 2 - overlap) * cornerFactor : 0,
    };
    const left = thickness / 2;
    const top = thickness / 2;
    const right = width - left;
    const bottom = height - left;
    const path = radius === 0
      ? `M ${left} ${top} H ${right} V ${bottom} H ${left} Z`
      : rounded
        ? `M ${left + radius} ${top} H ${right - radius} A ${radius} ${radius} 0 0 1 ${right} ${top + radius} V ${bottom - radius} A ${radius} ${radius} 0 0 1 ${right - radius} ${bottom} H ${left + radius} A ${radius} ${radius} 0 0 1 ${left} ${bottom - radius} V ${top + radius} A ${radius} ${radius} 0 0 1 ${left + radius} ${top} Z`
        : `M ${left + radius} ${top} L ${right - radius} ${top} L ${right} ${top + radius} L ${right} ${bottom - radius} L ${right - radius} ${bottom} L ${left + radius} ${bottom} L ${left} ${bottom - radius} L ${left} ${top + radius} Z`;
    if (outlinePath.getAttribute("d") !== path) outlinePath.setAttribute("d", path);
  }

  function syncSelfPlayTurnOutline() {
    const page = document.querySelector(".lfs-maia-game-page[data-lfs-self-play]");
    syncTurnOutline(page?.querySelector(".round__app cg-container"));
    for (const face of document.querySelectorAll("[data-lfs-puzzle-intro] cg-container")) {
      syncTurnOutline(face, face.dataset.lfsPuzzleTurn);
    }
  }

  function syncTurnOutline(face, turn) {
    const board = face?.querySelector("cg-board");
    if (!board || !settings.enabled) return;
    // Read the flat dimensions before inserting or changing any SVG nodes.
    const width = board.clientWidth, height = board.clientHeight;
    const left = board.offsetLeft, top = board.offsetTop;
    let outline = face.querySelector(".lfs-self-play-turn-outline");
    if (!outline) {
      outline = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      outline.setAttribute("class", "lfs-self-play-turn-outline");
      outline.setAttribute("aria-hidden", "true");
      outline.append(document.createElementNS("http://www.w3.org/2000/svg", "path"));
      face.append(outline);
    }
    const previewTurn = board.dataset.lfsMovePreviewTurn ?? turn;
    outline.style.color = previewTurn === "white" || previewTurn === "black"
      ? `var(--lfs-${previewTurn}-piece-color)` : "";
    ensureZenClockOverlay();
    const ratio = window.devicePixelRatio || 1;
    const thickness = Math.max(1, Math.round(settings.zenClockLineThicknessPx * ratio)) / ratio;
    zenClockOverlay.style.setProperty("--lfs-zen-clock-line-thickness", `${thickness}px`);
    outline.style.setProperty("--lfs-self-play-outline-thickness", `${thickness}px`);
    if (width && height) positionZenPuzzleOutline({ left, top, width, height }, outline, outline.firstElementChild);
  }

  function syncZenClockOverlay(clocks, boardRect, analysis = null) {
    if (!settings.enabled) {
      if (zenClockOverlay) {
        zenClockOverlay.removeAttribute("data-active");
        for (const side of ["top", "bottom"]) zenClockRows?.[side]?.row && (zenClockRows[side].row.hidden = true);
        if (zenPuzzleOutline) zenPuzzleOutline.toggleAttribute("hidden", true);
      }
      zenClockSources = { top: null, bottom: null };
      cancelAnimationFrame(zenClockProgressFrame);
      return false;
    }
    const selfPlayPage = zenBoard?.closest(".lfs-maia-game-page[data-lfs-self-play]");
    const selfPlayColor = selfPlayPage && !selfPlayPage.hasAttribute("data-lfs-maia-task")
      ? selfPlayPage.querySelector(".round__app")?.dataset.lfsSelfPlayTurn : null;
    const isPuzzle = !analysis && !clocks.length && Boolean(zenBoard?.closest(".puzzle"));
    const isSelfPlay = Boolean(selfPlayPage);
    if (!boardRect?.width || !boardRect.height || (isSelfPlay && !selfPlayColor) ||
        (!clocks.length && !analysis && !isPuzzle && !selfPlayColor)) {
      if (zenClockOverlay) {
        zenClockOverlay.removeAttribute("data-active");
        for (const side of ["top", "bottom"]) zenClockRows[side].row.hidden = true;
        if (zenPuzzleOutline) zenPuzzleOutline.toggleAttribute("hidden", true);
      }
      zenClockSources = { top: null, bottom: null };
      cancelAnimationFrame(zenClockProgressFrame);
      return false;
    }

    ensureZenClockOverlay();
    zenClockOverlay.setAttribute("data-active", "");
    const scale = Number.parseFloat(document.documentElement.style.getPropertyValue("--lfs-board-ui-scale")) || 1;
    zenClockOverlay.style.setProperty("--lfs-zen-clock-font-size", `${settings.zenClockFontSizePx * scale}px`);
    const devicePixelRatio = window.devicePixelRatio || 1;
    const lineThickness = Math.max(1, Math.round(settings.zenClockLineThicknessPx * devicePixelRatio)) / devicePixelRatio;
    zenClockOverlay.style.setProperty("--lfs-zen-clock-line-thickness", `${lineThickness}px`);
    zenClockOverlay.style.setProperty("--lfs-zen-clock-line-gap", `${settings.zenClockLineGapPx * scale}px`);

    const flipping = isSelfPlay && isFlippingBoard(zenBoard.querySelector(liveBoardSelector));
    if (isPuzzle || (isSelfPlay && (!clocks.length || (flipping && !flipping.hasAttribute("data-lfs-clock-expanding"))))) {
      zenClockSources = { top: null, bottom: null };
      for (const side of ["top", "bottom"]) {
        const clockRow = zenClockRows[side];
        clockRow.row.hidden = true;
        clockRow.row.removeAttribute("data-running");
        clockRow.row.removeAttribute("data-critical");
      }
      if (isSelfPlay) {
        zenPuzzleOutline.toggleAttribute("hidden", true);
        return false;
      }
      const color = zenPuzzlePlayerColor();
      zenPuzzleOutline.toggleAttribute("hidden", !color);
      if (color) {
        if (zenPuzzleOutline.dataset.playerColor !== color) zenPuzzleOutline.dataset.playerColor = color;
        positionZenPuzzleOutline(boardRect);
      }
      return false;
    }
    zenPuzzleOutline.toggleAttribute("hidden", true);

    if (!analysis) {
      if (!isSelfPlay) clocks.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      const topClock = clocks[0];
      const bottomClock = clocks.length > 1 ? clocks.at(-1) : topClock.classList.contains("rclock-bottom") ? topClock : null;
      zenClockSources = { top: topClock === bottomClock ? null : topClock, bottom: bottomClock };
    } else zenClockSources = { top: null, bottom: null };
    setZenClockPlayerColors();
    let running = false;
    for (const side of ["top", "bottom"]) {
      if (analysis) {
        const clockRow = zenClockRows[side];
        const progress = analysis[clockRow.row.dataset.playerColor];
        clockRow.row.hidden = !Number.isFinite(progress) || progress < 0 || progress > 100;
        clockRow.row.removeAttribute("data-running");
        clockRow.row.removeAttribute("data-critical");
        clockRow.time.hidden = true;
        if (!clockRow.row.hidden) {
          clockRow.progress = progress;
          updateZenClockStroke(clockRow);
        }
      } else running = updateZenClock(side, zenClockSources[side]) || running;
      positionZenClock(side, boardRect);
    }
    if (running) scheduleZenClockProgress();
    return running;
  }

  // Use the board's scrolling coordinate system. Neither a scroll event nor a
  // new viewport measurement is needed to keep the bar attached to the board.
  function localClockRect(board, wrapper) {
    const rect = board.getBoundingClientRect();
    const host = wrapper.getBoundingClientRect();
    const left = rect.left - host.left - wrapper.clientLeft;
    const top = rect.top - host.top - wrapper.clientTop;
    return { left, top, width: rect.width, height: rect.height, bottom: top + rect.height };
  }

  function tickMiniClock(timeline, now, runningOnly = false) {
    // Clock mutations refresh both players. Between them only running clocks change.
    timeline.running = false;
    for (const side of ["top", "bottom"]) {
      if (runningOnly && !timeline.rows[side].row.hasAttribute("data-running")) continue;
      if (updateZenClock(side, timeline.sources[side], now, timeline)) timeline.running = true;
    }
  }

  function animateMiniClocks(now) {
    miniClockFrame = 0;
    if (document.hidden) return;
    let running = false;
    for (const timeline of miniTimelines.values()) {
      if (!timeline.visible || !timeline.running) continue;
      tickMiniClock(timeline, now, true);
      running ||= timeline.running;
    }
    if (running) miniClockFrame = requestAnimationFrame(animateMiniClocks);
  }

  function scheduleMiniClocks() {
    if (!miniClockFrame && !document.hidden) miniClockFrame = requestAnimationFrame(animateMiniClocks);
  }

  function removeMiniTimeline(game, timeline) {
    miniClockResize?.unobserve(timeline.board);
    miniClockVisibility?.unobserve(timeline.board);
    timeline.overlay.remove();
    miniTimelines.delete(game);
  }

  function syncMiniTimelines() {
    const enabled = settings.enabled && !document.documentElement.hasAttribute("data-lfs-zen-mode");
    const games = new Set(enabled ? document.querySelectorAll(".mini-game:has(.mini-game__clock, .clock)") : []);
    for (const [game, timeline] of miniTimelines) {
      if (!games.has(game) || !game.contains(timeline.board)) removeMiniTimeline(game, timeline);
    }
    if (!games.size) return;
    if (typeof ResizeObserver === "function") miniClockResize ??= new ResizeObserver(scheduleZenClockUpdate);
    if (typeof IntersectionObserver === "function") miniClockVisibility ??= new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        const timeline = miniTimelines.get(target.closest(".mini-game"));
        if (!timeline || timeline.board !== target) continue;
        timeline.visible = isIntersecting;
        if (isIntersecting && timeline.running) scheduleMiniClocks();
      }
    });
    const now = performance.now();
    const ratio = window.devicePixelRatio || 1;
    for (const game of games) {
      const board = game.querySelector(".cg-wrap cg-board");
      const wrapper = board?.closest(".cg-wrap");
      let timeline = miniTimelines.get(game);
      if (!wrapper || game.querySelector(".mini-game__result")) {
        if (timeline) removeMiniTimeline(game, timeline);
        continue;
      }
      if (!timeline) {
        const overlay = document.createElement("div");
        overlay.className = "lfs-mini-clock-overlay";
        overlay.setAttribute("aria-hidden", "true");
        timeline = {
          board, overlay, rows: createClockRows(overlay, "-" + ++miniClockSerial),
          maxima: new Map(), progress: new Map(), visible: true
        };
        miniTimelines.set(game, timeline);
        miniClockResize?.observe(board);
        miniClockVisibility?.observe(board);
      }
      const gameId = game.getAttribute("data-live") || game.pathname?.match(/^\/(?:game\/)?([a-z0-9]{8})/i)?.[1];
      if (gameId && timeline.gameId !== gameId) {
        timeline.gameId = gameId;
        timeline.maxima.clear();
        timeline.progress.clear();
      }
      const rect = localClockRect(board, wrapper);
      let clocks = visibleClocks(game).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      // Narrow layouts can hide the clock text but still publish both times in board order.
      if (clocks.length < 2) {
        const sources = game.querySelectorAll(".mini-game__clock");
        if (sources.length > clocks.length) clocks = [...sources];
      }
      timeline.sources = { top: clocks[0], bottom: clocks.length > 1 ? clocks.at(-1) : null };
      timeline.scale = Math.min(1, Math.max(0.6, rect.width / 480));
      timeline.thickness = Math.max(1, Math.round(settings.zenClockLineThicknessPx * timeline.scale * ratio)) / ratio;
      timeline.overlay.style.setProperty("--lfs-zen-clock-line-thickness", timeline.thickness + "px");
      if (timeline.overlay.parentElement !== wrapper) wrapper.append(timeline.overlay);
      for (const side of ["top", "bottom"]) {
        timeline.rows[side].row.dataset.playerColor = zenClockColorForSide(side, board);
      }
      tickMiniClock(timeline, now);
      if (rect.width && rect.height) {
        positionZenClock("top", rect, timeline);
        positionZenClock("bottom", rect, timeline);
      }
      if (timeline.running && timeline.visible) scheduleMiniClocks();
    }
  }

  function syncZenClockOverlayForBoard() {
    syncSelfPlayTurnOutline();
    const board = zenBoard?.isConnected ? zenBoard.querySelector(liveBoardSelector) : null;
    syncMiniTimelines();
    const miniGame = board?.closest(".mini-game");
    const zen = document.documentElement.hasAttribute("data-lfs-zen-mode");
    const local = !zen && !miniGame && settings.enabled && board?.closest(".cg-wrap");
    if (board) {
      // Featured games and live previews can change games on the same URL.
      const gameId = miniGame?.getAttribute("data-live")
        || miniGame?.pathname?.match(/^\/(?:game\/)?([a-z0-9]{8})(?:\/|$)/i)?.[1]
        || (miniGame && miniGame === zenClockGame?.miniGame ? zenClockGame.gameId : null);
      const gameKey = board.closest(".lfs-maia-game-page")?.lfsGameClocks || gameId || miniGame || globalThis.location?.pathname;
      if (gameKey !== zenClockGame?.key) {
        zenClockMaxTimes.clear();
        zenClockProgress.clear();
      }
      zenClockGame = { key: gameKey, miniGame, gameId };
    }
    const root = miniGame ?? zenBoard?.closest(".round__app, .analyse__board, .analyse, .bot-game, .puzzle, .study__main, .study, main")
      ?? zenBoard?.parentElement;
    const isAnalysis = Boolean(zenBoard?.closest(".analyse"));
    const clocks = board?.closest(".lfs-maia-game-page")?.lfsGameClocks ??
      (board && root && !isAnalysis && (!miniGame || zen) ? visibleClocks(root) : []);
    const host = local && (clocks.length || isAnalysis && analysisClocks) ? local : null;
    if (host) ensureZenClockOverlay();
    if (zenClockOverlay) {
      zenClockOverlay.toggleAttribute("data-board-local", Boolean(host));
      const parent = host || document.documentElement;
      if (zenClockOverlay.parentElement !== parent) parent.append(zenClockOverlay);
    }
    const boardRect = host ? localClockRect(board, host) : board && zenLayoutRect(board);
    return syncZenClockOverlay(clocks, boardRect, isAnalysis ? analysisClocks : null);
  }

  function scheduleZenClockUpdate() {
    if (zenClockFrame) return;
    cancelAnimationFrame(zenClockProgressFrame);
    zenClockFrame = requestAnimationFrame(() => {
      zenClockFrame = 0;
      syncZenClockOverlayForBoard();
    });
  }

  document.addEventListener("lfs-game-clock-change", scheduleZenClockUpdate);

  document.addEventListener("lfs-self-play-turn-change", () => {
    syncSelfPlayTurnOutline();
    scheduleZenClockUpdate();
  });

  document.addEventListener("lfs-hover-preview-change", event => {
    // Only puzzle and Self Play outlines depend on the preview turn. Other
    // clocks are driven by their own clock and layout events.
    if (event.detail?.closest?.(".puzzle, .lfs-maia-game-page[data-lfs-self-play], [data-lfs-puzzle-intro]")) {
      scheduleZenClockUpdate();
    }
  });

  window.addEventListener("message", event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.channel !== "lfs-analysis-clocks") return;
    const clocks = event.data.clocks && typeof event.data.clocks === "object" ? event.data.clocks : null;
    if (Boolean(clocks) === Boolean(analysisClocks) && clocks?.white === analysisClocks?.white
      && clocks?.black === analysisClocks?.black) return;
    analysisClocks = clocks;
    scheduleZenClockUpdate();
  });
  window.postMessage({ channel: "lfs-move-preview-state-request" }, location.origin);

  function scheduleZenSideUpdate() {
    cancelAnimationFrame(zenSideFrame);
    zenSideFrame = requestAnimationFrame(syncZenSideElements);
  }

  function syncZenSideElements(flatBoard) {
    if (!settings.enabled || !zenBoard || !document.documentElement.hasAttribute("data-lfs-zen-mode")) return;
    const board = zenBoard.querySelector(liveBoardSelector);
    if (!board || (board !== flatBoard && isFlippingBoard(board))) return;
    const root = zenBoard.closest(".round__app, .analyse__board, .analyse, .bot-game, .puzzle, .study__main, .study, main") ?? zenBoard.parentElement;
    if (!root) return;

    const boardRect = zenLayoutRect(board);
    const materials = [...root.querySelectorAll(".material")];
    let topMaterial = materials.find(element => element.classList.contains("material-top"));
    let bottomMaterial = materials.find(element => element.classList.contains("material-bottom"));
    if (!topMaterial && !bottomMaterial) {
      [topMaterial, bottomMaterial] = [materials[0] ?? null, materials[1] ?? null];
    } else {
      topMaterial ??= materials.find(element => element !== bottomMaterial) ?? null;
      bottomMaterial ??= materials.find(element => element !== topMaterial) ?? null;
    }
    const nextElements = [...new Set([topMaterial, bottomMaterial].filter(Boolean))];
    const nextSet = new Set(nextElements);
    for (const element of zenSideElements) {
      if (nextSet.has(element)) continue;
      element.removeAttribute("data-lfs-zen-side");
      element.style.removeProperty("--lfs-zen-side-left");
      element.style.removeProperty("--lfs-zen-side-top");
    }
    zenSideElements = nextElements;
    observeZenSideSizes(zenSideElements);
    for (const element of zenSideElements) {
      if (!element.hasAttribute("data-lfs-zen-side")) element.setAttribute("data-lfs-zen-side", "");
    }

    if (!boardRect.width || !boardRect.height) {
      syncZenClockOverlay([], boardRect);
      return;
    }
    const padding = 6;
    const viewport = window.visualViewport ?? { width: window.innerWidth, height: window.innerHeight, offsetLeft: 0, offsetTop: 0 };
    const materialLeft = boardRect.right + padding;
    const sideWidth = viewport.offsetLeft + viewport.width - materialLeft - padding;
    const maxMaterialWidth = Math.max(topMaterial?.getBoundingClientRect().width ?? 0, bottomMaterial?.getBoundingClientRect().width ?? 0);
    const besideBoard = sideWidth >= Math.max(48, maxMaterialWidth);
    const topMaterialRect = topMaterial?.getBoundingClientRect();
    const bottomMaterialRect = bottomMaterial?.getBoundingClientRect();
    const zenBoardRect = zenLayoutRect(zenBoard);

    const place = (element, left, top) => {
      if (!element) return;
      const insideZenBoard = zenBoard.contains(element);
      const originLeft = insideZenBoard ? zenBoardRect.left + zenBoard.clientLeft : 0;
      const originTop = insideZenBoard ? zenBoardRect.top + zenBoard.clientTop : 0;
      const leftValue = `${left - originLeft}px`;
      const topValue = `${top - originTop}px`;
      if (element.style.getPropertyValue("--lfs-zen-side-left") !== leftValue) {
        element.style.setProperty("--lfs-zen-side-left", leftValue);
      }
      if (element.style.getPropertyValue("--lfs-zen-side-top") !== topValue) {
        element.style.setProperty("--lfs-zen-side-top", topValue);
      }
    };
    const placeMaterial = (element, rect, top) => {
      if (!element || !rect) return;
      const reserve = element.classList.contains("lfs-deployment-reserve");
      const left = reserve ? boardRect.left + (boardRect.width - rect.width) / 2 : besideBoard ? materialLeft : boardRect.left;
      const y = !reserve && besideBoard ? (top ? boardRect.top : boardRect.bottom - rect.height)
        : (top ? boardRect.top - rect.height - padding : boardRect.bottom + padding);
      place(element, Math.max(viewport.offsetLeft + padding, Math.min(left, viewport.offsetLeft + viewport.width - rect.width - padding)),
        Math.max(viewport.offsetTop + padding, Math.min(y, viewport.offsetTop + viewport.height - rect.height - padding)));
    };
    placeMaterial(topMaterial, topMaterialRect, true);
    placeMaterial(bottomMaterial, bottomMaterialRect, false);

    syncZenClockOverlayForBoard();
  }

  function schedulePvPreviewSync() {
    if (pvPreviewFrame) return;
    pvPreviewFrame = requestAnimationFrame(() => {
      pvPreviewFrame = 0;
      syncPvPreview();
    });
  }

  function hasPvAnimationInProgress(board) {
    for (const piece of board.querySelectorAll(":scope > piece[data-lfs-pv-animation-source-square]")) {
      if (piece.getAnimations().some(animation => animation.playState === "running" || animation.playState === "pending")) {
        return true;
      }
    }
    return false;
  }

  function isHumanGame() {
    if (typeof document.querySelector !== "function" || typeof document.querySelectorAll !== "function") return false;
    if (document.querySelector(".lfs-maia-game-page[data-lfs-local-bot].round")) return false;
    if (document.querySelector(".lfs-maia-game-page[data-lfs-self-play].round")) return false;
    if (document.querySelector(".bot-game, .bot-game__board")) return false;
    if (!document.querySelector(".round__app")) return false;
    // Beendete Spiele erlauben die Analyse wieder.
    if (document.querySelector(".rcontrols .rematch, .game__meta__result, .round__app .game-over")) return false;
    // Laufende Spiele zeigen Aufgabe-/Abbruch-Steuerung.
    if (!document.querySelector(".round__app .resign, .round__app .abort, .round__app .act-confirm")) return false;
    return ![...document.querySelectorAll(".round__app .player")].some(player =>
      player.classList.contains("bot") || player.querySelector(".bot, [data-bot]"));
  }

  function isAnalysisAutoDisabled() {
    return isHumanGame();
  }

  let lastAnalysisAutoDisabled = false;

  function getMovePreviewSettings() {
    return lastAnalysisAutoDisabled ? { ...settings, userArrowMode: "normal" } : settings;
  }

  function hasPvAnimationAnalysis() {
    return settings.enabled && settings.analysisEnabled && !isAnalysisAutoDisabled() && (
      settings.kingMovementFieldsEnabled || settings.selectedPieceWedgeEnabled
      || settings.threatenedPieceOutlineEnabled || settings.pinnedPieceOutlineEnabled
      || settings.defenseCirclesEnabled || settings.threatCenterOutlineEnabled
      || settings.attackHighlightEnabled || settings.defenseHighlightEnabled || settings.highlightCascadesEnabled
      || settings.highlightCascadeLinesEnabled
    );
  }

  function schedulePvAnimationPositionTracking() {
    if (pvAnimationPositionFrame || !pvPreview || !hasPvAnimationAnalysis()) return;
    const board = pvPreview;
    pvAnimationPositionFrame = requestAnimationFrame(() => {
      pvAnimationPositionFrame = 0;
      if (board !== pvPreview || !board.isConnected) return;
      const animationInProgress = hasPvAnimationInProgress(board);
      if (animationInProgress !== pvAnimationInProgress) {
        const animationFinished = pvAnimationInProgress && !animationInProgress;
        pvAnimationInProgress = animationInProgress;
        if (animationFinished) document.dispatchEvent(new CustomEvent("lfs-pv-animation-position", { detail: board }));
      }
      if (animationInProgress && hasPvAnimationAnalysis()) schedulePvAnimationPositionTracking();
    });
  }

  function resetPvAnimationPositionTracking() {
    cancelAnimationFrame(pvAnimationPositionFrame);
    pvAnimationPositionFrame = 0;
    pvAnimationInProgress = false;
  }

  const pvMoveSelector = ":scope > :is(.pv-san, san[data-board])";

  function previewPvMove(slider, index, moves = [...(slider._lfsPvRow?.querySelectorAll(pvMoveSelector) ?? [])]) {
    if (isAnalysisAutoDisabled()) {
      clearPvPreview();
      return;
    }
    const row = slider._lfsPvRow;
    const move = moves[index];
    if (!move) return;

    const now = performance.now();
    const fen = row.closest(".pv_box")?.dataset.fen;
    const sameSpeedTrack = pvPreviewSpeedSlider === slider && pvPreviewSpeedRow === row && pvPreviewSpeedFen === fen;
    if (sameSpeedTrack && index !== pvPreviewSpeedIndex) {
      const steps = Math.abs(index - pvPreviewSpeedIndex);
      const elapsed = now - pvPreviewSpeedTime;
      if (elapsed > 0) {
        const measuredStepDuration = Math.max(16, Math.min(1000, elapsed / steps));
        pvPreviewStepDuration = pvPreviewStepDuration == null
          ? measuredStepDuration * 1.08
          : pvPreviewStepDuration * 0.3 + measuredStepDuration * 1.08 * 0.7;
      }
    } else if (!sameSpeedTrack) {
      pvPreviewStepDuration = undefined;
    }
    if (!sameSpeedTrack || index !== pvPreviewSpeedIndex) {
      pvPreviewSpeedSlider = slider;
      pvPreviewSpeedRow = row;
      pvPreviewSpeedFen = fen;
      pvPreviewSpeedIndex = index;
      pvPreviewSpeedTime = now;
    }

    slider.value = String(index);
    slider.setAttribute("aria-valuetext", move.textContent.trim());
    slider.style.setProperty("--lfs-pv-progress", `${moves.length > 1 ? index * 100 / (moves.length - 1) : 0}%`);
    pvPreviewSlider = slider;
    pvPreviewFen = row.closest(".pv_box")?.dataset.fen;
    schedulePvPreviewSync();
  }

  function previewPvMoveAtPointer(slider, clientX) {
    const moves = slider._lfsPvRow ? [...slider._lfsPvRow.querySelectorAll(pvMoveSelector)] : [];
    if (!moves.length) return;
    const rect = slider.getBoundingClientRect();
    const progress = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    previewPvMove(slider, Math.round(progress * (moves.length - 1)), moves);
  }

  function isPvSliderPointerWithinHoverRange(slider, event) {
    const rect = slider.getBoundingClientRect();
    const threshold = settings.pvSliderHoverThresholdPx;
    return event.clientX >= rect.left && event.clientX <= rect.right
      && event.clientY >= rect.top - threshold && event.clientY <= rect.bottom + threshold;
  }

  function beginPvSliderHover(slider, event) {
    if (event.pointerType === "touch" || isAnalysisAutoDisabled()) return;
    pvHoveredSlider = slider;
    previewPvMoveAtPointer(slider, event.clientX);
  }

  function handlePvSliderPointerMove(event) {
    if (isAnalysisAutoDisabled()) {
      pvHoveredSlider = null;
      clearPvPreview();
      return;
    }
    if (event.pointerType === "touch") return;
    const targetSlider = event.target?.closest?.('.pv_box[data-lfs-pv-sliders] input[type="range"]');
    if (targetSlider) pvHoveredSlider = targetSlider;
    if (!pvHoveredSlider) return;
    if (!isPvSliderPointerWithinHoverRange(pvHoveredSlider, event)) {
      pvHoveredSlider = null;
      clearPvPreview();
      return;
    }
    previewPvMoveAtPointer(pvHoveredSlider, event.clientX);
  }

  document.addEventListener("pointermove", handlePvSliderPointerMove);

  function syncPvLineSliders() {
    const slidersToPosition = [];
    for (const box of document.querySelectorAll(".pv_box")) {
      const rows = [...box.querySelectorAll(":scope > .pv")];
      let container = box.querySelector(":scope > [data-lfs-pv-slider-container]");
      if (!rows.length) {
        container?.remove();
        box.removeAttribute("data-lfs-pv-sliders");
        box.style.removeProperty("--lfs-pv-slider-area-height");
        continue;
      }

      box.setAttribute("data-lfs-pv-sliders", "");
      const sliderAreaHeight = `${settings.pvSliderAreaHeightPx}px`;
      if (box.style.getPropertyValue("--lfs-pv-slider-area-height") !== sliderAreaHeight) {
        box.style.setProperty("--lfs-pv-slider-area-height", sliderAreaHeight);
      }
      if (!container) {
        container = document.createElement("div");
        container.setAttribute("data-lfs-pv-slider-container", "");
        box.append(container);
      }

      while (container.children.length > rows.length) container.lastElementChild.remove();
      for (let index = 0; index < rows.length; index++) {
        const row = rows[index];
        let slider = container.children[index];
        if (!slider) {
          slider = document.createElement("input");
          slider.type = "range";
          slider.min = "0";
          slider.step = "1";
          slider.dir = "ltr";
          slider.setAttribute("aria-label", `Vorschau Kandidatenlinie ${index + 1}`);
          slider.addEventListener("pointerenter", event => beginPvSliderHover(slider, event));
          slider.addEventListener("pointerleave", event => {
            if (event.pointerType === "touch"
              || pvHoveredSlider === slider && !isPvSliderPointerWithinHoverRange(slider, event)) clearPvPreview();
          });
          slider.addEventListener("blur", clearPvPreview);
          slider.addEventListener("focus", () => {
            if (box.classList.contains("lfs-bot-analysis-candidates")) previewPvMove(slider, Number(slider.value));
          });
          slider.addEventListener("pointerdown", event => {
            event.stopPropagation();
            if (event.pointerType === "touch" && box.classList.contains("lfs-bot-analysis-candidates")) {
              previewPvMove(slider, Number(slider.value));
            }
          });
          slider.addEventListener("input", () => previewPvMove(slider, Number(slider.value)));
          container.append(slider);
        }

        const moves = [...row.querySelectorAll(pvMoveSelector)];
        slider._lfsPvRow = row;
        slider.max = String(Math.max(0, moves.length - 1));
        slider.disabled = !moves.length;
        slider.hidden = !moves.length;
        if (slider.dataset.moveCount !== String(moves.length)) {
          slider.value = "0";
          slider.dataset.moveCount = String(moves.length);
        }

        const score = row.querySelector(":scope > strong");
        slidersToPosition.push({ slider, row, box, score });
      }
    }

    const boxRects = new Map();
    const positions = slidersToPosition.map(({ slider, row, box, score }) => {
      let boxRect = boxRects.get(box);
      if (!boxRect) {
        boxRect = box.getBoundingClientRect();
        boxRects.set(box, boxRect);
      }
      const rowRect = row.getBoundingClientRect();
      const scoreRight = score?.getBoundingClientRect().right;
      const start = score ? scoreRight - boxRect.left + 6 : rowRect.left - boxRect.left + 8;
      const end = rowRect.right - boxRect.left - 8;
      const sliderAreaHeight = settings.pvSliderAreaHeightPx;
      return {
        slider,
        left: `${start}px`,
        top: `${rowRect.top - boxRect.top + rowRect.height / 2 - sliderAreaHeight / 2}px`,
        width: `${Math.max(24, end - start)}px`
      };
    });
    for (const { slider, left, top, width } of positions) {
      if (slider.style.left !== left) slider.style.left = left;
      if (slider.style.top !== top) slider.style.top = top;
      if (slider.style.width !== width) slider.style.width = width;
    }
  }

  function clearPvPreview() {
    cancelAnimationFrame(pvPreviewFrame);
    pvPreviewFrame = 0;
    pvHoveredSlider = null;
    resetPvAnimationPositionTracking();
    if (pvPreview) globalThis.LichessCaptureAnimation?.clear(pvPreview);
    pvPreview?.remove();
    pvPreviewBoard?.removeAttribute("data-lfs-pv-preview");
    pvPreview = null;
    pvPreviewBoard = null;
    pvPreviewSlider = null;
    pvPreviewFen = null;
    pvPreviewSourceSlider = null;
    pvPreviewSourceRow = null;
    pvPreviewSourceFen = null;
    pvPreviewSourceOrientation = null;
    pvPreviewSourceIndex = -1;
    pvPreviewSpeedSlider = null;
    pvPreviewSpeedRow = null;
    pvPreviewSpeedFen = null;
    pvPreviewSpeedIndex = -1;
    pvPreviewSpeedTime = 0;
    pvPreviewStepDuration = undefined;
  }

  function replacePvPreviewChildren(fragment, pieces) {
    const retainedPieces = new Set(pieces);
    for (const child of [...pvPreview.children]) {
      if (child.localName === "piece" ? !retainedPieces.has(child)
        : !child.hasAttribute("data-lfs-board-overlay")) child.remove();
    }
    const firstChild = pvPreview.firstChild;
    for (const child of [...fragment.childNodes]) pvPreview.insertBefore(child, firstChild);
    const abovePieces = [...pvPreview.children].find(child => child.dataset?.lfsBoardOverlay === "above-pieces");
    for (const piece of pieces) {
      if (piece.parentElement !== pvPreview) pvPreview.insertBefore(piece, abovePieces ?? null);
    }
  }

  function getPvPreviewPieces(fen, blackOrientation) {
    const placement = fen?.split(/\s+/)[0]?.split("[")[0];
    const ranks = placement?.split("/");
    if (ranks?.length !== 8) return null;

    const roles = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
    const pieces = [];
    for (const [rankIndex, rank] of ranks.entries()) {
      let file = 0;
      for (const symbol of rank) {
        if (symbol === "~") continue;
        if (/\d/.test(symbol)) {
          file += Number(symbol);
          continue;
        }
        const role = roles[symbol.toLowerCase()];
        if (!role || file >= 8) return null;
        const color = symbol === symbol.toUpperCase() ? "white" : "black";
        pieces.push({
          square: `${String.fromCharCode(97 + file)}${8 - rankIndex}`,
          piece: `${color} ${role}`,
          color,
          role,
          left: (blackOrientation ? 7 - file : file) * 12.5,
          top: (blackOrientation ? 7 - rankIndex : rankIndex) * 12.5
        });
        file++;
      }
      if (file !== 8) return null;
    }
    return pieces;
  }

  function preparePvPreviewAnalysis(board) {
    globalThis.LichessThreatCoding?.prepareCandidatePreview?.(board);
    globalThis.LichessKingMovementFields?.prepareCandidatePreview?.(board);
    globalThis.LichessSelectedPieceWedge?.prepareCandidatePreview?.(board);
  }

  function alignPvPreview(board, preview) {
    const parent = preview.offsetParent;
    if (!parent?.offsetWidth || !parent.offsetHeight || !parent.clientWidth || !parent.clientHeight) return;
    const parentRect = parent.getBoundingClientRect();
    const boardRect = board.getBoundingClientRect();
    const scaleX = parentRect.width / parent.offsetWidth;
    const scaleY = parentRect.height / parent.offsetHeight;
    const width = parent.clientWidth * scaleX;
    const height = parent.clientHeight * scaleY;
    if (!width || !height) return;
    const values = {
      "--lfs-pv-left": (boardRect.left - parentRect.left - parent.clientLeft * scaleX) / width * 100,
      "--lfs-pv-top": (boardRect.top - parentRect.top - parent.clientTop * scaleY) / height * 100,
      "--lfs-pv-width": boardRect.width / width * 100,
      "--lfs-pv-height": boardRect.height / height * 100
    };
    for (const [property, value] of Object.entries(values)) {
      const text = `${value}%`;
      if (preview.style.getPropertyValue(property) !== text) preview.style.setProperty(property, text);
    }
  }

  function syncPvPreview() {
    if (!settings.enabled || isAnalysisAutoDisabled()) {
      for (const box of document.querySelectorAll(".pv_box[data-lfs-pv-sliders]")) {
        box.removeAttribute("data-lfs-pv-sliders");
        box.style.removeProperty("--lfs-pv-slider-area-height");
        box.querySelector(":scope > [data-lfs-pv-slider-container]")?.remove();
      }
      clearPvPreview();
      return;
    }

    syncPvLineSliders();
    const row = pvPreviewSlider?._lfsPvRow;
    const previewMoves = row?.querySelectorAll(pvMoveSelector);
    const move = previewMoves?.[Number(pvPreviewSlider.value)];
    if (!pvPreviewSlider?.isConnected || !row?.isConnected || !move?.dataset.board
      || row.closest(".pv_box")?.dataset.fen !== pvPreviewFen) {
      clearPvPreview();
      return;
    }
    const boards = [...document.querySelectorAll(".round__app .main-board cg-board, .analyse__board cg-board, .bot-game__board cg-board, .puzzle__board cg-board, .study__board cg-board")];
    const board = boards.find(candidate => {
      if (candidate === pvPreview) return false;
      const { width, height } = candidate.getBoundingClientRect();
      return width > 0 && height > 0;
    });
    if (!board) {
      clearPvPreview();
      return;
    }

    const sameBoard = pvPreviewBoard === board;
    if (!sameBoard) {
      resetPvAnimationPositionTracking();
      pvPreview?.remove();
      pvPreview = null;
      pvPreviewBoard?.removeAttribute("data-lfs-pv-preview");
    }
    const blackOrientation = board.closest(".cg-wrap")?.classList.contains("orientation-black");
    const key = `${move.dataset.board}:${blackOrientation}:${JSON.stringify([
      settings.markLastMove, settings.lastMoveLineWidthPercent, settings.lastMoveLineOpacityPercent,
      settings.moveOutlineColor, settings.moveOutlineStraightDiagonals, settings.moveDotsPlayerColor,
      settings.whitePieceColor, settings.blackPieceColor, settings.boardBevelEnabled,
      settings.boardFieldShape, settings.boardBevelPercent, settings.boardRoundPercent
    ])}`;
    pvPreviewBoard = board;
    pvPreview ??= document.createElement("cg-board");
    pvPreview.id = "lfs-pv-preview";
    pvPreview.setAttribute("aria-hidden", "true");
    const wrapper = board.closest(".cg-wrap");
    if (!wrapper) {
      clearPvPreview();
      return;
    }
    const container = board.parentElement;
    if (!container) {
      clearPvPreview();
      return;
    }
    if (pvPreview.parentElement !== container) container.append(pvPreview);
    alignPvPreview(board, pvPreview);
    if (pvPreview.dataset.position === key) {
      board.setAttribute("data-lfs-pv-preview", "");
      return;
    }

    // Use Lichess's per-move FEN, not the mini-board's pixel-sized DOM.
    const [fen, uci] = move.dataset.board.split("|");
    const previewIndex = Number(pvPreviewSlider.value);
    const boardRect = board.getBoundingClientRect();
    const baseDuration = pvPreviewStepDuration ?? (settings.moveAnimationLichessSpeed ? 250 : settings.moveAnimationDuration);
    const initializingPreview = !pvPreview.dataset.position;
    let initialPositionSeeded = false;
    const canAnimateFirstMove = initializingPreview && previewIndex === 0
      && settings.enabled && !settings.disableAnimations && typeof Element.prototype.animate === "function"
      && baseDuration > 0 && boardRect.width > 0 && boardRect.height > 0;
    if (canAnimateFirstMove) {
      const initialFen = row.closest(".pv_box")?.dataset.fen;
      const initialPieces = getPvPreviewPieces(initialFen, blackOrientation);
      if (initialPieces) {
        pvPreview.replaceChildren(...initialPieces.map(target => {
          const piece = document.createElement("piece");
          piece.className = `lfs-pv-piece ${target.color} ${target.role}`;
          piece.dataset.piece = target.piece;
          piece.dataset.square = target.square;
          piece.style.left = `${target.left}%`;
          piece.style.top = `${target.top}%`;
          return piece;
        }));
        pvPreview.dataset.position = JSON.stringify(["initial", initialFen, blackOrientation]);
        pvPreviewSourceSlider = pvPreviewSlider;
        pvPreviewSourceRow = row;
        pvPreviewSourceFen = pvPreviewFen;
        pvPreviewSourceOrientation = blackOrientation;
        pvPreviewSourceIndex = -1;
        initialPositionSeeded = true;
        preparePvPreviewAnalysis(pvPreview);
      }
    }
    const samePreviewLine = pvPreviewSourceSlider === pvPreviewSlider && pvPreviewSourceRow === row
      && pvPreviewSourceFen === pvPreviewFen && pvPreviewSourceOrientation === blackOrientation;
    const adjacentPreview = samePreviewLine && Math.abs(previewIndex - pvPreviewSourceIndex) === 1;
    const transitionUci = previewIndex > pvPreviewSourceIndex
      ? uci
      : previewMoves[pvPreviewSourceIndex]?.dataset.board.split("|")[1];
    const targets = getPvPreviewPieces(fen, blackOrientation) ?? [];

    const existingPieces = [...pvPreview.querySelectorAll(":scope > piece.lfs-pv-piece")];
    const squareAtPoint = (x, y) => {
      if (!boardRect.width || !boardRect.height) return null;
      const screenCol = Math.max(0, Math.min(7, Math.floor(((x - boardRect.left) / boardRect.width) * 8)));
      const screenRow = Math.max(0, Math.min(7, Math.floor(((y - boardRect.top) / boardRect.height) * 8)));
      const row = blackOrientation ? 7 - screenRow : screenRow;
      const col = blackOrientation ? 7 - screenCol : screenCol;
      return `${String.fromCharCode(97 + col)}${8 - row}`;
    };
    const origins = new Map(existingPieces.map(piece => {
      if (!piece.dataset.lfsPvAnimationSourceSquare) {
        return [piece, {
          left: Number.parseFloat(piece.style.left) || 0,
          top: Number.parseFloat(piece.style.top) || 0,
          square: piece.dataset.square
        }];
      }
      const rect = piece.getBoundingClientRect();
      for (const animation of piece.getAnimations()) animation.cancel();
      piece.removeAttribute("data-lfs-pv-animation-source-square");
      return [piece, {
        left: boardRect.width ? (rect.left - boardRect.left) / boardRect.width * 100 : 0,
        top: boardRect.height ? (rect.top - boardRect.top) / boardRect.height * 100 : 0,
        square: squareAtPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
      }];
    }));
    const usedPieces = new Set();
    const reusedPieces = new Map();
    const reuse = (target, piece) => {
      if (!piece || usedPieces.has(piece)) return false;
      usedPieces.add(piece);
      reusedPieces.set(target, piece);
      return true;
    };

    for (const target of targets) {
      reuse(target, existingPieces.find(piece => piece.dataset.square === target.square && piece.dataset.piece === target.piece));
    }

    const moveSquares = adjacentPreview && transitionUci?.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/);
    if (moveSquares) {
      const [, from, to] = moveSquares;
      const movingBackwards = previewIndex < pvPreviewSourceIndex;
      const sourceSquare = movingBackwards ? to : from;
      const targetSquare = movingBackwards ? from : to;
      const movingPiece = existingPieces.find(piece => piece.dataset.square === sourceSquare && !usedPieces.has(piece));
      const destination = targets.find(target => target.square === targetSquare && target.color === movingPiece?.dataset.piece.split(" ")[0]);
      if (movingPiece && destination && !reusedPieces.has(destination)) reuse(destination, movingPiece);
    }

    for (const target of targets) {
      if (reusedPieces.has(target)) continue;
      const candidates = existingPieces.filter(piece => !usedPieces.has(piece) && piece.dataset.piece === target.piece);
      candidates.sort((first, second) => {
        const distance = piece => {
          const origin = origins.get(piece);
          return Math.hypot((origin.left - target.left) * boardRect.width / 100, (origin.top - target.top) * boardRect.height / 100);
        };
        return distance(first) - distance(second);
      });
      reuse(target, candidates[0]);
    }

    const fragment = document.createDocumentFragment();
    const previewMove = /^([a-h][1-8])([a-h][1-8])/.exec(uci);
    const movingColor = targets.find(target => target.square === previewMove?.[2])?.color[0];
    const lastMoveOutline = globalThis.LichessLastMoveLine.createPreviewLine(uci, blackOrientation, board, movingColor);
    if (lastMoveOutline) fragment.append(lastMoveOutline);
    const variationPaths = globalThis.LichessMovePreview?.createVariationPathSvg(
      pvPreviewFen,
      Array.from(previewMoves).slice(0, previewIndex + 1).map(candidate => candidate.dataset.board?.split("|")[1]),
      blackOrientation
    );
    if (variationPaths) fragment.append(variationPaths);
    const shouldAnimate = Boolean(pvPreview.dataset.position) && (sameBoard || initialPositionSeeded)
      && samePreviewLine && settings.enabled && !settings.disableAnimations
      && typeof Element.prototype.animate === "function" && boardRect.width > 0 && boardRect.height > 0;
    const renderedPieces = [];
    const reverse = previewIndex < pvPreviewSourceIndex;
    let captureMover, captureDuration;
    if (!moveSquares || !shouldAnimate) globalThis.LichessCaptureAnimation?.clear(pvPreview);
    for (const target of targets) {
      const piece = reusedPieces.get(target) ?? document.createElement("piece");
      const origin = origins.get(piece);
      const className = `lfs-pv-piece ${target.color} ${target.role}`;
      const left = `${target.left}%`;
      const top = `${target.top}%`;
      if (piece.className !== className) piece.className = className;
      if (piece.dataset.piece !== target.piece) piece.dataset.piece = target.piece;
      if (piece.dataset.square !== target.square) piece.dataset.square = target.square;
      if (piece.style.left !== left) piece.style.left = left;
      if (piece.style.top !== top) piece.style.top = top;
      if (shouldAnimate && origin && baseDuration > 0) {
        const moveX = target.left - origin.left;
        const moveY = target.top - origin.top;
        const distance = Math.hypot(moveX / 12.5, moveY / 12.5);
        const pixelDistance = Math.hypot(moveX * boardRect.width / 100, moveY * boardRect.height / 100);
        if (pixelDistance > 0.5) {
          const distanceFactor = pvPreviewStepDuration == null && settings.moveAnimationTimeDistance ? settings.moveAnimationDistanceFactor : 0;
          const duration = baseDuration + distance * distanceFactor * baseDuration;
          const easing = `cubic-bezier(${settings.moveAnimationCurve.map((value, index) => (index % 2 ? value / -90 : value)).join(", ")})`;
          if (origin.square) {
            piece.dataset.lfsPvAnimationSourceSquare = origin.square;
          }
          const animation = piece.animate([
            { left: `${origin.left}%`, top: `${origin.top}%` },
            { left: `${target.left}%`, top: `${target.top}%` }
          ], { duration, easing, fill: "forwards" });
          if (moveSquares && target.square === moveSquares[reverse ? 1 : 2]) {
            captureMover = piece;
            captureDuration = duration;
          }
          animation.onfinish = () => {
            if (piece.dataset.lfsPvAnimationSourceSquare === origin.square) {
              piece.removeAttribute("data-lfs-pv-animation-source-square");
            }
            animation.cancel();
          };
        }
      }
      renderedPieces.push(piece);
    }
    if (captureMover && globalThis.LichessCaptureAnimation?.enabled(settings)) {
      const [, from, to] = moveSquares;
      const candidates = reverse ? renderedPieces : existingPieces;
      const removed = square => candidates.find(piece => piece.dataset.square === square
        && (reverse ? !origins.has(piece) : !usedPieces.has(piece)));
      const victim = removed(to) ?? (captureMover.classList.contains("pawn") && from[0] !== to[0]
        ? removed(to[0] + from[1]) : null);
      if (victim) {
        const col = parseFloat(victim.style.left) / 12.5, row = parseFloat(victim.style.top) / 12.5;
        const targetRow = blackOrientation ? Number(to[1]) - 1 : 8 - Number(to[1]);
        const start = origins.get(captureMover);
        globalThis.LichessCaptureAnimation.start(pvPreview, captureMover, victim, settings,
          captureDuration, reverse, col, row, 0, targetRow - row, [start.left / 12.5, start.top / 12.5]);
      }
    }
    replacePvPreviewChildren(fragment, renderedPieces);
    if (initializingPreview && !initialPositionSeeded) preparePvPreviewAnalysis(pvPreview);
    board.setAttribute("data-lfs-pv-preview", "");
    pvPreview.dataset.position = key;
    pvPreviewSourceSlider = pvPreviewSlider;
    pvPreviewSourceRow = row;
    pvPreviewSourceFen = pvPreviewFen;
    pvPreviewSourceOrientation = blackOrientation;
    pvPreviewSourceIndex = previewIndex;
    schedulePvAnimationPositionTracking();
  }

  function clearZenOffset(board) {
    stopZenSlide();
    for (const property of ["--lfs-zen-offset-x", "--lfs-zen-offset-y"]) {
      board.style.removeProperty(property);
    }
    for (const element of zenSideElements) {
      element.removeAttribute("data-lfs-zen-side");
      element.style.removeProperty("--lfs-zen-side-left");
      element.style.removeProperty("--lfs-zen-side-top");
    }
    zenSideElements = [];
    observeZenSideSizes(zenSideElements);
    document.dispatchEvent(new Event("scroll"));
  }

  function apply(root) {
    if (!root) return;

    lastAnalysisAutoDisabled = isAnalysisAutoDisabled();
    root.toggleAttribute("data-lfs-disabled", !settings.enabled);
    root.toggleAttribute("data-lfs-hide-elo", settings.enabled && settings.hideEloRatings);
    if (!settings.enabled) {
      root.removeAttribute("data-lfs-zen-mode");
      root.removeAttribute("data-lfs-zen-restore-pending");
      restorePlaylistZenMode = false;
      globalThis.LichessLastMoveLine?.update(settings);
      globalThis.LichessBoardCursor?.update(settings);
      globalThis.LichessThreatCoding?.update({ ...settings, threatColoringEnabled: false, selectedPieceWedgeEnabled: false, threatenedPieceOutlineEnabled: false, pinnedPieceOutlineEnabled: false, kingMovementFieldsEnabled: false, defenseCirclesEnabled: false, highlightCascadesEnabled: false, threatCenterOutlineEnabled: false });
      globalThis.LichessKingMovementFields?.update({ ...settings, kingMovementFieldsEnabled: false });
      globalThis.LichessPieceBounce?.update(settings);
      globalThis.LichessMoveAnimation?.update(settings);
      globalThis.LichessSelectedPieceWedge?.update({ ...settings, selectedPieceWedgeEnabled: false });
      globalThis.LichessMovePreview?.update(getMovePreviewSettings());
      globalThis.LichessEloHide?.update(settings);
      globalThis.LichessZenNextOpponent?.update(settings);
      root.toggleAttribute("data-lfs-ready", true);
      syncAnalysisToolbar();
      syncBoardLayout();
      syncNormalRoundLayout();
      schedulePvPreviewSync();
      queuePlayTimeUpdate();
      scheduleZenClockUpdate();
      return;
    }
    root.toggleAttribute("data-lfs-square-move-dots", settings.squareMoveDots);
    root.toggleAttribute("data-lfs-move-outline-mode", settings.moveIndicatorMode === "outline");
    root.toggleAttribute("data-lfs-graph-colors-disabled", !settings.analysisGraphColors);
    root.toggleAttribute("data-lfs-remove-outlines", settings.removeOutlines);
    root.toggleAttribute("data-lfs-remove-glows", settings.removeGlows);
    root.toggleAttribute("data-lfs-remove-gradients", settings.removeGradients);
    root.toggleAttribute("data-lfs-remove-shadows", settings.removeShadows);
    root.toggleAttribute("data-lfs-remove-rounded-corners", settings.removeRoundedCorners);
    root.toggleAttribute("data-lfs-disable-animations", settings.disableAnimations);
    root.toggleAttribute("data-lfs-engine-arrow-outline", settings.enabled && settings.engineArrowOutlineEnabled);
    root.dataset.lfsEngineArrowOutlineWidth = settings.engineArrowOutlineWidthPercent;
    root.dataset.lfsEngineArrowHeadSize = settings.engineArrowHeadSizePercent;
    root.dataset.lfsEngineArrowShaftWidth = settings.engineArrowShaftWidthPercent;
    root.dataset.lfsEngineArrowStartOffset = settings.engineArrowStartOffsetPercent;
    root.dataset.lfsEngineArrowEndOffset = settings.engineArrowEndOffsetPercent;
    root.toggleAttribute("data-lfs-monochrome-board", settings.monochromeBoard);
    root.toggleAttribute("data-lfs-square-outline", settings.squareOutline);
    const boardShapePercent = settings.boardFieldShape === "round" ? settings.boardRoundPercent : settings.boardBevelPercent;
    root.toggleAttribute("data-lfs-board-bevel", settings.boardBevelEnabled && boardShapePercent > 0);
    root.toggleAttribute("data-lfs-rund-comic", settings.pieceSet === "rund_comic");
    const analysisSettings = settings.analysisEnabled && !lastAnalysisAutoDisabled ? settings : {
      ...settings,
      hoverPieceOnly: true,
      threatColoringEnabled: false,
      selectedPieceWedgeEnabled: false,
      threatenedPieceOutlineEnabled: false,
      pinnedPieceOutlineEnabled: false,
      kingMovementFieldsEnabled: false,
      defenseCirclesEnabled: false,
      highlightCascadesEnabled: false,
      defenseHighlightEnabled: false,
      attackHighlightEnabled: false,
      highlightCascadeLinesEnabled: false,
      threatCenterOutlineEnabled: false
    };
    globalThis.LichessLastMoveLine?.update(settings);
    globalThis.LichessBoardCursor?.update(settings);
    globalThis.LichessEloHide?.update(settings);
    globalThis.LichessZenNextOpponent?.update(settings);
    globalThis.LichessThreatCoding?.update(analysisSettings);
    globalThis.LichessKingMovementFields?.update(analysisSettings);
    globalThis.LichessPieceBounce?.update(settings);
    globalThis.LichessMoveAnimation?.update(settings);

    globalThis.LichessSelectedPieceWedge?.update(analysisSettings);
    schedulePvAnimationPositionTracking();

    // 100% bevel reaches halfway along each edge; 100% rounding makes a circle.
    const bevel = settings.boardBevelPercent / 2;
    const bevelPoints = `${bevel},0 ${100 - bevel},0 100,${bevel} 100,${100 - bevel} ${100 - bevel},100 ${bevel},100 0,${100 - bevel} 0,${bevel}`;
    const roundRadius = settings.boardRoundPercent / 2;
    const rounded = settings.boardFieldShape === "round";
    const outerCorner = (rounded ? settings.boardRoundPercent : settings.boardBevelPercent) / 16;
    const outerBoardClip = rounded
      ? `inset(0 round ${outerCorner}%)`
      : `polygon(${outerCorner}% 0, ${100 - outerCorner}% 0, 100% ${outerCorner}%, 100% ${100 - outerCorner}%, ${100 - outerCorner}% 100%, ${outerCorner}% 100%, 0 ${100 - outerCorner}%, 0 ${outerCorner}%)`;
    const bevelMaskShape = rounded
      ? `<rect width="100" height="100" rx="${roundRadius}" fill="white"/>`
      : `<polygon points="${bevelPoints}" fill="white"/>`;
    const bevelClip = rounded ? `inset(0 round ${roundRadius}%)`
      : `polygon(${bevelPoints.split(" ").map(point => point.split(",").map(value => `${value}%`).join(" ")).join(", ")})`;
    const bevelMask = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${bevelMaskShape}</svg>`;
    const variables = {
      "--lfs-board-bevel-mask": `url("data:image/svg+xml,${encodeURIComponent(bevelMask)}")`,
      "--lfs-board-bevel-clip": bevelClip,
      "--lfs-board-outer-clip": outerBoardClip,
      "--lfs-board-outer-radius": `${outerCorner}%`,
      "--lfs-board-corner-shape": rounded ? "round" : "bevel",
      "--lfs-idle-mix-percent": `${settings.idleMixPercent}%`,
      "--lfs-hover-mix-percent": `${settings.hoverMixPercent}%`,
      "--lfs-hover-desaturation-setting": `${settings.hoverDesaturation}%`,
      "--lfs-board-top-gap": `${settings.boardTopGapPercent}vh`,
      "--lfs-material-scale": settings.zenMaterialScalePercent / 100,
      "--lfs-primary-button-color": settings.primaryButtonColor,
      "--lfs-online-indicator-light": settings.onlineIndicatorLight,
      "--lfs-online-indicator-dark": settings.onlineIndicatorDark,
      "--lfs-button-background-light": settings.buttonBackgroundLight,
      "--lfs-button-background-dark": settings.buttonBackgroundDark,
      "--lfs-threat-pinned-outline-light": settings.threatPinnedOutlineLight,
      "--lfs-threat-pinned-outline-dark": settings.threatPinnedOutlineDark,
      "--lfs-move-dot-size": `${settings.moveDotSize}%`,

      "--lfs-move-preview-origin-opacity": settings.movePreviewOriginOpacity,
      "--lfs-white-piece-color": settings.whitePieceColor,
      "--lfs-black-piece-color": settings.blackPieceColor,
      "--lfs-board-light-light": settings.boardLightLight,
      "--lfs-board-gap-light": settings.boardGapLight,
      "--lfs-board-dark-light": settings.boardDarkLight,
      "--lfs-board-light-dark": settings.boardLightDark,
      "--lfs-board-gap-dark": settings.boardGapDark,
      "--lfs-board-dark-dark": settings.boardDarkDark,
      "--lfs-selected-light": settings.selectedLight,
      "--lfs-check-light": settings.checkSquareLight,
      "--lfs-engine-arrow-light": settings.engineArrowLight,
      "--lfs-engine-arrow-opacity": settings.engineArrowOpacity / 100,
      "--lfs-hover-mix-light": settings.hoverMixLight,
      "--lfs-selected-dark": settings.selectedDark,
      "--lfs-check-dark": settings.checkSquareDark,
      "--lfs-engine-arrow-dark": settings.engineArrowDark,
      "--lfs-hover-mix-dark": settings.hoverMixDark,
      "--lfs-zen-clock-blink-duration": `${1 / settings.zenClockBlinkFrequency}s`,
      "--lfs-zen-clock-end-blend": `${settings.zenClockActiveEndBlendPercent}%`
    };

    for (const [name, value] of Object.entries(variables)) root.style.setProperty(name, value);

    for (const piece of pieceNames) {
      const asset = globalThis.LichessSettings.getPieceAsset(settings, piece[0], piece[1]);
      root.style.setProperty(`--lfs-piece-${piece}`, `url("${chrome.runtime.getURL(asset)}")`);
    }

    globalThis.LichessMovePreview?.update(getMovePreviewSettings());
    root.toggleAttribute("data-lfs-ready", true);
    syncAnalysisToolbar();
    syncBoardLayout();
    syncNormalRoundLayout();
    schedulePvPreviewSync();
    queuePlayTimeUpdate();
    scheduleZenClockUpdate();
  }

  const dayPattern = /(\d[\d.,\s\u00a0]*)\s*(?:days?|tage?|jours?|d[ií]as?|giorni?|dias?|dagen?|dagar?|дн(?:я|ей|ь)?)/iu;
  const hourPattern = /(\d[\d.,\s\u00a0]*)\s*(?:hours?|stunden?|heures?|horas?|ore|uur|timm(?:e|ar)|ч(?:ас(?:а|ов)?)?)/iu;
  let playTimeTimer;

  function numericValue(match) {
    return match ? Number(match[1].replace(/\D/g, "")) : 0;
  }

  function formatPlayTime() {
    const timeElements = [...document.querySelectorAll("#us_profile .stats p[title]")];
    const timeLabels = /^(?:time spent playing|gesamtspielzeit|spielzeit|temps? de jeu|tiempo (?:de juego|jugando)|tempo (?:di gioco|de jogo))$/iu;

    for (const header of document.querySelectorAll(".perf-stat .counter th")) {
      if (timeLabels.test(header.textContent.trim()) && header.nextElementSibling) {
        timeElements.push(header.nextElementSibling);
      }
    }

    const numberFormat = new Intl.NumberFormat(document.documentElement.lang || "de-DE");
    for (const element of timeElements) {
      const originalText = element.dataset.lfsOriginalTimeText ?? element.textContent;
      const colon = originalText.indexOf(":");
      const prefix = colon < 0 ? "" : originalText.slice(0, colon + 1);
      const duration = colon < 0 ? originalText : originalText.slice(colon + 1);
      const days = dayPattern.exec(duration);

      if (!settings.enabled || !settings.showPlayTimeInHours) {
        if (element.dataset.lfsOriginalTimeText !== undefined) {
          element.textContent = element.dataset.lfsOriginalTimeText;
          if (element.dataset.lfsOriginalTimeHasTitle === "true") {
            element.title = element.dataset.lfsOriginalTimeTitle ?? "";
          } else {
            element.removeAttribute("title");
          }
          delete element.dataset.lfsOriginalTimeText;
          delete element.dataset.lfsOriginalTimeTitle;
          delete element.dataset.lfsOriginalTimeHasTitle;
        }
        continue;
      }

      if (!days) continue;

      const originalTitle = element.dataset.lfsOriginalTimeTitle ?? element.title;
      const titleHours = hourPattern.exec(originalTitle);
      const visibleHours = hourPattern.exec(duration);
      const totalHours = titleHours
        ? numericValue(titleHours)
        : numericValue(days) * 24 + numericValue(visibleHours);
      const formattedHours = numberFormat.format(totalHours);
      const formattedText = `${prefix}${prefix ? " " : ""}${formattedHours} Std.`;

      if (element.textContent !== formattedText) {
        element.dataset.lfsOriginalTimeText = originalText;
        element.dataset.lfsOriginalTimeTitle = originalTitle;
        element.dataset.lfsOriginalTimeHasTitle = String(element.hasAttribute("title"));
        element.textContent = formattedText;
        element.title = formattedText;
      }
    }
  }

  function queuePlayTimeUpdate() {
    clearTimeout(playTimeTimer);
    playTimeTimer = setTimeout(formatPlayTime, 80);
  }

  function applyPromotionSquareTheme() {
    for (const square of document.querySelectorAll("#promotion-choice square")) {
      const file = Number.parseFloat(square.style.left) / 12.5;
      const rank = Number.parseFloat(square.style.top) / 12.5;
      if (!Number.isFinite(file) || !Number.isFinite(rank)) continue;

      const tone = (Math.round(file) + Math.round(rank)) % 2 === 0 ? "light" : "dark";
      if (square.dataset.lfsPromotionTone !== tone) square.dataset.lfsPromotionTone = tone;
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "lfs-preview-sound" && typeof message.name === "string") {
      window.postMessage({
        channel: "lfs-sound-preview",
        name: message.name,
        source: message.source,
        volume: message.volume
      }, location.origin);
      sendResponse({ ok: true });
      return;
    }
    if (message?.type !== "lfs-status") return;

    const root = document.documentElement;
    const boards = [...document.querySelectorAll(".cg-wrap cg-board, .mini-game cg-board")];
    const board = boards.find(candidate => candidate.getBoundingClientRect().height > 0) ?? boards[0];
    sendResponse({
      ready: root?.hasAttribute("data-lfs-ready") ?? false,
      enabled: root ? !root.hasAttribute("data-lfs-disabled") : false,
      piecesLoaded: Boolean(root?.style.getPropertyValue("--lfs-piece-wk")),
      boardPresent: Boolean(board),
      boardHeight: Math.round(board?.getBoundingClientRect().height ?? 0),
      pieceCount: board?.querySelectorAll(":scope > piece:not(.ghost)").length ?? 0
    });
  });

  function applyWhenReady() {
    if (document.documentElement) {
      preparePlaylistZenRestore(document.documentElement);
      apply(document.documentElement);
      return;
    }

    new MutationObserver((_, observer) => {
      if (!document.documentElement) return;
      preparePlaylistZenRestore(document.documentElement);
      apply(document.documentElement);
      observer.disconnect();
    }).observe(document, { childList: true });
  }

  function isBoardTarget(target) {
    return target instanceof Element && target.closest("cg-board");
  }

  document.addEventListener("pointerover", event => {
    if (isBoardTarget(event.target)) document.documentElement?.setAttribute("data-lfs-board-hover", "");
  });

  document.addEventListener("pointerout", event => {
    if (!isBoardTarget(event.target) || isBoardTarget(event.relatedTarget)) return;
    document.documentElement?.removeAttribute("data-lfs-board-hover");
  });

  function handleViewportChange() {
    const fullscreenWindow = isFullscreenWindow();
    const fullscreenChanged = fullscreenWindow !== boardSizeCapWasFullscreen;
    boardSizeCapWasFullscreen = fullscreenWindow;
    if (fullscreenChanged) {
      fullscreenTransitioning = true;
      clearTimeout(viewportSettleTimer);
      viewportSettleTimer = setTimeout(() => {
        fullscreenTransitioning = false;
        syncBoardSizeCap();
        persistBoardSizeCap();
      }, 150);
    }
    syncBoardSizeCap();
    if (fullscreenChanged) persistBoardSizeCap();
    scheduleBoardAnchoredElements();
    if (document.documentElement.hasAttribute("data-lfs-zen-mode")) scheduleZenCenter();
    else if (fullscreenWindow) {
      clearTimeout(normalRoundLayoutTimer);
      normalRoundLayoutTimer = 0;
      syncNormalRoundLayout(true);
    } else {
      clearNormalRoundLayout();
      clearTimeout(normalRoundLayoutTimer);
      // Resize events arrive in bursts; apply the fitted layout only after the viewport settles.
      normalRoundLayoutTimer = setTimeout(() => {
        normalRoundLayoutTimer = 0;
        syncNormalRoundLayout(true);
      }, 100);
    }
    schedulePvPreviewSync();
    scheduleZenClockUpdate();
  }

  const scheduleViewportChange = () => {
    if (viewportFrame) return;
    viewportFrame = requestAnimationFrame(() => {
      viewportFrame = 0;
      handleViewportChange();
    });
  };
  window.addEventListener("resize", scheduleViewportChange);
  window.visualViewport?.addEventListener("resize", scheduleViewportChange);
  document.addEventListener("fullscreenchange", scheduleViewportChange);

  const refreshZenClock = () => {
    if (document.hidden) {
      cancelAnimationFrame(zenClockFrame);
      cancelAnimationFrame(zenClockProgressFrame);
      cancelAnimationFrame(miniClockFrame);
      zenClockFrame = miniClockFrame = 0;
      return;
    }
    scheduleZenClockUpdate();
  };
  document.addEventListener("visibilitychange", refreshZenClock);
  window.addEventListener("focus", refreshZenClock);
  window.addEventListener("pageshow", refreshZenClock);

  document.addEventListener("scroll", () => {
    scheduleBoardAnchoredElements();
    schedulePvPreviewSync();
    if (zenClockOverlay?.hasAttribute("data-active") && !zenClockOverlay.hasAttribute("data-board-local")) scheduleZenClockUpdate();
  }, true);
  window.visualViewport?.addEventListener("scroll", scheduleBoardAnchoredElements);

  const syncedCustomSoundFiles = new Set();
  let soundRevision = 0, notificationPatch;
  function syncSoundSettings() {
    const revision = ++soundRevision;
    chrome.storage.local.get("soundSettings", stored => {
      if (revision !== soundRevision) return;
      const soundSettings = globalThis.LichessSoundCatalog.configure(stored.soundSettings ?? defaults.soundSettings, settings);
      const notification = soundSettings.genericnotify;
      notificationPatch = notification?.source === "synth" ? notification.patch : undefined;
      const customNames = new Set(Object.values(soundSettings)
        .map(setting => setting?.source)
        .filter(source => typeof source === "string" && source.startsWith("custom:"))
        .map(source => source.slice("custom:".length)));
      const pendingNames = [...customNames].filter(name => !syncedCustomSoundFiles.has(name));
      const fileKeys = pendingNames.map(name => `lfsCustomSound:${name}`);
      const sendSettings = files => window.postMessage({
        channel: "lfs-sound-settings",
        enabled: settings.enabled,
        settings: soundSettings,
        reverb: settings.soundReverb,
        files: Object.fromEntries(pendingNames.flatMap(name => {
          const fileKey = `lfsCustomSound:${name}`;
          const source = files[fileKey] || (globalThis.LichessSoundCatalog.customFiles.includes(name)
            ? chrome.runtime.getURL(`sounds/${encodeURIComponent(name)}`)
            : undefined);
          return source ? [[name, source]] : [];
        }))
      }, location.origin);
      if (!fileKeys.length) {
        sendSettings({});
        return;
      }
      chrome.storage.local.get(fileKeys, files => {
        if (revision !== soundRevision) return;
        for (const name of pendingNames) {
          if (files[`lfsCustomSound:${name}`] || globalThis.LichessSoundCatalog.customFiles.includes(name)) syncedCustomSoundFiles.add(name);
        }
        sendSettings(files);
      });
    });
  }

  chrome.storage.local.get([...Object.keys(defaults), "lfsZenByMode"], stored => {
    const { lfsZenByMode, ...values } = stored;
    zenModePreferences = lfsZenByMode ?? {};
    settings = normalize(values);
    applyWhenReady();
    syncSoundSettings();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    // Self Play can be completed in another tab.
    const result = changes.localSelfPlay?.newValue?.lastResult;
    if (result && changes.localSelfPlay.oldValue?.lastResult?.gameId !== result.gameId) {
      globalThis.LichessMovePreview?.endGame?.("self:" + result.gameId);
    }
    if (changes.lfsZenByMode) zenModePreferences = changes.lfsZenByMode.newValue ?? {};
    const changedKeys = Object.keys(changes);
    if (changes.soundReverb) {
      settings.soundReverb = changes.soundReverb.newValue ?? defaults.soundReverb;
      window.postMessage({ channel: "lfs-reverb", reverb: settings.soundReverb }, location.origin);
    }
    if (changedKeys.some(key => ["soundSettings", "enabled", "moveAnimationDuration", "defenseHighlightDurationMs",
        "lfsCustomSoundFiles"].includes(key) || key.startsWith("lfsCustomSound:"))) {
      for (const key of changedKeys.filter(key => key.startsWith("lfsCustomSound:"))) {
        syncedCustomSoundFiles.delete(key.slice("lfsCustomSound:".length));
      }
      syncSoundSettings();
    }
    if (!changedKeys.some(key => key !== "soundSettings" && key !== "soundReverb" && key !== "boardFlipSound" && Object.prototype.hasOwnProperty.call(defaults, key))) return;
    for (const [key, change] of Object.entries(changes)) {
      if (Object.hasOwn(defaults, key)) settings[key] = change.newValue ?? defaults[key];
    }
    settings = normalize(settings);
    applyWhenReady();
    queuePlayTimeUpdate();
  });

  // One observer for both jobs; play time is only re-formatted while a profile page is present.
  const boardMountSelector = ".cg-wrap, .puzzle__board cg-board, .analyse__board cg-board, .main-board cg-board, .bot-game__board cg-board, .study__board cg-board, main cg-board";
  const profileSelector = "#us_profile, .perf-stat";
  const containsMatchingElement = (node, selector) => node.nodeType === Node.ELEMENT_NODE
    && (node.matches(selector) || Boolean(node.querySelector(selector)));

  const transientOverlayIds = new Set([
    "lfs-move-preview",
    "lfs-move-preview-drag",
    "lfs-move-preview-mix",
    "lfs-preview-snapshots",
    "lfs-move-promotion-choice",
    "lfs-pv-preview"
  ]);
  const isTransientOverlayNode = node => node.nodeType === Node.ELEMENT_NODE &&
    (transientOverlayIds.has(node.id) || node.classList?.contains("lfs-preview-tint") || node.hasAttribute?.("data-lfs-puzzle-intro"));
  const isInsideTransientOverlay = element => Boolean(element?.closest?.("#lfs-move-preview, #lfs-move-preview-drag, #lfs-move-preview-mix, #lfs-preview-snapshots, #lfs-move-promotion-choice, #lfs-pv-preview, [data-lfs-puzzle-intro]"));

  new MutationObserver(records => {
    if (pendingLayout && records.some(record => record.attributeName === "data-lfs-maia-layout-pending" ||
        record.attributeName === "data-lfs-position-pending")) scheduleBoardReveal();
    const targetElement = record => record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
    // Board graphics cannot change the page layout, game controls, clocks or profile.
    // Keep unrelated records delivered in the same batch, including real board mounts.
    records = records.filter(record => {
      const target = targetElement(record);
      if (target?.closest?.("cg-board, #lfs-move-preview-drag, [data-lfs-board-overlay]")) return false;
      if (record.type !== "childList") return true;
      return ![...record.addedNodes, ...record.removedNodes].every(isTransientOverlayNode);
    });
    if (!records.length) return;
    const isZenClockMutation = record => {
      const target = targetElement(record);
      if (record.attributeName === "data-live" || record.attributeName === "href") {
        return Boolean(target?.matches(".mini-game"));
      }
      return Boolean(target?.closest(".rclock, .clock, .mini-game__clock"));
    };
    const isZenMaterialMutation = record => Boolean(targetElement(record)?.closest(".material"));
    const isZenOverlayMutation = record => {
      const target = targetElement(record);
      if (target?.closest("#lfs-zen-clock-overlay, .lfs-mini-clock-overlay")) return true;
      const nodes = [...record.addedNodes, ...record.removedNodes];
      return nodes.length > 0 && nodes.every(node => node === zenClockOverlay
        || node.nodeType === Node.ELEMENT_NODE && (node.id === "lfs-zen-clock-overlay" || node.closest("#lfs-zen-clock-overlay, .lfs-mini-clock-overlay"))
        || node.parentElement?.closest("#lfs-zen-clock-overlay"));
    };
    const zenMode = document.documentElement.hasAttribute("data-lfs-zen-mode");
    const hasPreviewMutation = records.some(record => {
      const target = targetElement(record);
      if (isInsideTransientOverlay(target)) return false;
      if (target?.closest(".pv_box")) return true;
      if (record.type === "attributes" && record.attributeName === "class" && target?.matches(".cg-wrap")) return true;
      return [...record.addedNodes, ...record.removedNodes].some(node => !isTransientOverlayNode(node) && containsMatchingElement(node, `${boardMountSelector}, .pv_box`));
    });
    if (hasPreviewMutation) {
      globalThis.LichessMovePreview?.syncBoard?.();
      schedulePvPreviewSync();
    }
    const hasLayoutMutation = records.some(record => {
      const changedNodes = [...record.addedNodes, ...record.removedNodes];
      const classMutation = record.type === "attributes" && record.attributeName === "class";
      const target = targetElement(record);
      if ((record.type === "childList" || classMutation) && target?.closest("[data-lfs-normal-moves]")) return false;
      const layoutClassTarget = target?.matches(".puzzle, .analyse, .round__app, .round__app__table, .round__side, .bot-game, .study__main, .mini-game, main, .puzzle__board, .analyse__board, .bot-game__board, .study__board, .main-board, .cg-wrap")
        || target?.parentElement?.matches(".round__app");
      if (!changedNodes.length && (!classMutation || !layoutClassTarget)) return false;
      if ((changedNodes.length && changedNodes.every(isTransientOverlayNode)) || isInsideTransientOverlay(target)) return false;
      // Piece/preview updates inside the fixed-size board do not change its layout.
      if (target?.closest("cg-board")) return false;
      // The board resize observer handles size changes caused by engine output.
      if (zenResizeObserver && target?.closest(".pv_box")
        && !changedNodes.some(node => containsMatchingElement(node, boardMountSelector))) return false;
      const isBoardLayout = Boolean(target?.closest(".puzzle, .analyse, .round__app, .bot-game, .study__main, .mini-game, main"))
        || changedNodes.some(node => containsMatchingElement(node, boardMountSelector));
      return isBoardLayout && !isZenClockMutation(record) && !isZenOverlayMutation(record) && (!zenMode || !isZenMaterialMutation(record));
    });
    if (hasLayoutMutation) {
      syncBoardLayout();
      if (zenMode) scheduleZenCenter();
      else syncNormalRoundLayout();
      scheduleZenClockUpdate();
    }
    if (isAnalysisAutoDisabled() !== lastAnalysisAutoDisabled) apply(document.documentElement);
    if (!hasLayoutMutation) {
      const dirty = new Set();
      for (const record of records) {
        if (!isZenClockMutation(record)) continue;
        const game = targetElement(record)?.closest(".mini-game");
        const timeline = miniTimelines.get(game);
        if (!timeline || record.attributeName === "data-live" || record.attributeName === "href") {
          scheduleZenClockUpdate();
          break;
        }
        dirty.add(timeline);
      }
      for (const timeline of dirty) {
        tickMiniClock(timeline, performance.now());
        if (timeline.running && timeline.visible) scheduleMiniClocks();
      }
    }
    if (zenMode) {
      if (records.some(isZenMaterialMutation)) {
        if (restorePlaylistZenMode) scheduleZenCenter();
        else scheduleZenSideUpdate();
      }
    }
    const hasPlayTimeMutation = records.some(record => {
      const target = targetElement(record);
      if (target?.closest(profileSelector)) return true;
      return [...record.addedNodes, ...record.removedNodes].some(node => containsMatchingElement(node, profileSelector));
    });
    if (hasPlayTimeMutation) queuePlayTimeUpdate();
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        if (node.id === "promotion-choice" || node.querySelector("#promotion-choice")) {
          applyPromotionSquareTheme();
          scheduleBoardAnchoredElements();
          return;
        }
      }
    }
  }).observe(document, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class", "data-live", "href", "data-board", "data-fen", "data-lfs-maia-layout-pending", "data-lfs-position-pending"] });
})();
});
