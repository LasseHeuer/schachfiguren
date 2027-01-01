(globalThis.LichessFigurensetsWhenAllowed ?? (start => start()))(() => {
(() => {
  const boardSelector = "cg-board:not([data-lfs-puzzle-buffer])";
  const observedBoards = new Map();
  let settings = null;

  function scheduleRender(board) {
    const entry = observedBoards.get(board);
    if (!entry || entry.frame) return;
    entry.frame = requestAnimationFrame(() => {
      entry.frame = 0;
      renderBoard(board, entry);
    });
  }

  function renderBoard(board, entry) {
    const render = globalThis.LichessSelectedPieceWedge?.renderLastMoveOutline;
    if (render && !board.closest("[data-lfs-replaying]")) render(board, entry);
    else {
      entry.lastMoveOutlineSvg?.remove();
      entry.lastMoveOutlineSvg = null;
    }
  }

  function observeBoard(board) {
    if (observedBoards.has(board)) return;
    const entry = { lastMoveOutlineSvg: null, frame: 0 };
    observedBoards.set(board, entry);

    const boardObserver = new MutationObserver(mutations => {
      // Ignore our own SVG changes to avoid triggering a continuous render loop.
      if (mutations.some(mutation => mutation.type === "childList"
        ? [...mutation.addedNodes, ...mutation.removedNodes].some(node => node.matches?.("square.last-move"))
        : mutation.target === board ? mutation.attributeName === "class"
          : mutation.target.matches("square.last-move") || (mutation.attributeName === "class" && mutation.target.matches("square")))) {
        scheduleRender(board);
      }
    });
    boardObserver.observe(board, { attributes: true, attributeFilter: ["class", "style"], childList: true, subtree: true });
    entry.boardObserver = boardObserver;

    const wrapper = board.closest(".cg-wrap");
    if (wrapper) {
      const wrapperObserver = new MutationObserver(() => scheduleRender(board));
      wrapperObserver.observe(wrapper, { attributes: true, attributeFilter: ["class"] });
      entry.wrapperObserver = wrapperObserver;
    }

    if (typeof ResizeObserver === "function") {
      const resizeObserver = new ResizeObserver(() => scheduleRender(board));
      resizeObserver.observe(board);
      entry.resizeObserver = resizeObserver;
    }
    scheduleRender(board);
  }

  function containsBoard(node) {
    return node.nodeType === Node.ELEMENT_NODE && (node.matches(boardSelector) || Boolean(node.querySelector(boardSelector)));
  }

  function scanBoards() {
    const boards = new Set(document.querySelectorAll(boardSelector));
    for (const board of boards) observeBoard(board);
    for (const [board, entry] of observedBoards) {
      if (boards.has(board)) continue;
      entry.boardObserver.disconnect();
      entry.wrapperObserver?.disconnect();
      entry.resizeObserver?.disconnect();
      if (entry.frame) cancelAnimationFrame(entry.frame);
      entry.lastMoveOutlineSvg?.remove();
      observedBoards.delete(board);
    }
  }

  const documentObserver = new MutationObserver(mutations => {
    const shouldRefresh = mutations.some(mutation => [...mutation.addedNodes, ...mutation.removedNodes].some(containsBoard));
    if (!shouldRefresh) return;
    scanBoards();
  });
  documentObserver.observe(document, { childList: true, subtree: true });
  scanBoards();

  function scheduleAllBoards() {
    for (const board of observedBoards.keys()) scheduleRender(board);
  }

  globalThis.addEventListener?.("resize", scheduleAllBoards);
  globalThis.visualViewport?.addEventListener("resize", scheduleAllBoards);
  document.addEventListener("fullscreenchange", scheduleAllBoards);
  // Flush after Chessground has recycled its squares and set the orientation.
  // Waiting for the mutation observer would paint the previous path for one frame.
  function syncLastMove(board) {
    if (!board?.matches?.(boardSelector) || !board.isConnected) return;
    observeBoard(board);
    const entry = observedBoards.get(board);
    if (entry.frame) cancelAnimationFrame(entry.frame);
    entry.frame = 0;
    renderBoard(board, entry);
  }
  document.addEventListener("lfs-last-move-sync", event => syncLastMove(event.target));
  document.addEventListener("lfs-self-play-flip-end", event => syncLastMove(event.target.querySelector("cg-board")));

  globalThis.LichessLastMoveLine = {
    createPreviewLine(uci, blackOrientation, board, color) {
      if (!settings?.enabled || !settings.markLastMove) return null;
      return globalThis.LichessSelectedPieceWedge?.createLastMovePreview(board, uci, blackOrientation, color) ?? null;
    },
    update(nextSettings) {
      settings = nextSettings;
      scanBoards();
      for (const board of observedBoards.keys()) scheduleRender(board);
    }
  };
})();
});
