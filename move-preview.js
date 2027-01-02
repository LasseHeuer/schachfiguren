(globalThis.LichessFigurensetsWhenAllowed ?? (start => start()))(() => {
(() => {
  const previewBoardId = "lfs-move-preview";
  const baseBoardSelector = ".round__app .main-board cg-board, .analyse__board cg-board, .bot-game__board cg-board, .puzzle__board cg-board, .study__board cg-board";
  const pieceTypes = { pawn: "P", knight: "N", bishop: "B", rook: "R", queen: "Q", king: "K" };
  const pieceNames = Object.keys(pieceTypes);
  const typeNames = { P: "pawn", N: "knight", B: "bishop", R: "rook", Q: "queen", K: "king" };
  const svgNamespace = "http://www.w3.org/2000/svg";
  const boardLogic = globalThis.LichessMovePreviewBoard;
  let settings = null;
  let active = null;
  let analysisMode = false;

  function previewMove(state, from, to, promotion) {
    if (!analysisMode) return boardLogic.applyMove(state, from, to, promotion);
    const board = state.board.map(rank => [...rank]);
    board[to.row][to.col] = board[from.row][from.col];
    board[from.row][from.col] = "";
    return { ...state, board, enPassant: null, castling: new Set() };
  }
  let pending = null;
  let pendingPromotion = null;
  let mutationObserver = null;
  let orientationObserver = null;
  let documentObserver = null;
  let resizeObserver = null;
  let pageDataText = null;
  const pageDataFens = new Map();
  let pageVariantKey = "standard";
  let pageGameId;
  let mainFenInfo = null;

  function getWrapper(board) {
    return board?.closest(".cg-wrap") ?? null;
  }

  // All preview layers are absolutely positioned siblings. Measure once before
  // inserting them so that no subsequent layer forces a style/layout flush.
  function measureLayers(board, wrapper, boardRect = board.getBoundingClientRect()) {
    if (!wrapper) return null;
    const tint = active?.mixOverlay ?? idleMix?.mixOverlay;
    let parent = tint?.parentElement === wrapper && tint.offsetParent;
    if (!parent) {
      const style = getComputedStyle(wrapper);
      parent = style.position === "static" && style.transform === "none" ? wrapper.offsetParent : wrapper;
    }
    if (!parent) return null;
    const { offsetWidth, offsetHeight, clientWidth, clientHeight, clientLeft, clientTop } = parent;
    if (!offsetWidth || !offsetHeight || !clientWidth || !clientHeight) return null;
    const rect = parent.getBoundingClientRect();
    const scaleX = rect.width / offsetWidth;
    const scaleY = rect.height / offsetHeight;
    if (!scaleX || !scaleY) return null;
    return {
      left: ((boardRect.left - rect.left) / scaleX - clientLeft) / clientWidth * 100 + "%",
      top: ((boardRect.top - rect.top) / scaleY - clientTop) / clientHeight * 100 + "%",
      width: boardRect.width / (scaleX * clientWidth) * 100 + "%",
      height: boardRect.height / (scaleY * clientHeight) * 100 + "%"
    };
  }

  function alignPreviewLayer(layer, bounds) {
    if (!layer || !bounds) return;
    for (const [key, value] of Object.entries(bounds)) {
      const property = "--lfs-preview-" + key;
      if (layer.style.getPropertyValue(property) !== value) layer.style.setProperty(property, value);
    }
  }

  function alignSessionLayers(session) {
    const rect = session.board.getBoundingClientRect();
    session.bounds = measureLayers(session.board, session.wrapper, rect);
    for (const layer of [session.overlay, session.mixOverlay, session.playButton, pending?.layer, pendingPromotion?.layer]) {
      alignPreviewLayer(layer, session.bounds);
    }
    if (session.snapshotPanel) alignSnapshotPanel(session, rect);
  }

  function getSquareAtPoint(board, x, y, rect = board.getBoundingClientRect()) {
    if (!rect.width || !rect.height || x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom) return null;
    const blackOrientation = getWrapper(board)?.classList.contains("orientation-black") ?? false;
    let row = Math.floor((y - rect.top) / rect.height * 8);
    let col = Math.floor((x - rect.left) / rect.width * 8);
    if (blackOrientation) ({ row, col } = { row: 7 - row, col: 7 - col });
    return { row, col };
  }

  function getPieceSquare(board, element, blackOrientation, boardRect = board.getBoundingClientRect()) {
    const key = (globalThis.LichessMoveAnimation?.getDestinationKey(element)
      ?? element.dataset.lfsMoveKey ?? element.dataset.key ?? element.dataset.square)?.toLowerCase();
    const keyedSquare = boardLogic.parseSquare(key);
    if (keyedSquare) return keyedSquare;
    const rect = element.getBoundingClientRect();
    if (!boardRect.width || !boardRect.height || !rect.width || !rect.height) return null;
    let row = Math.floor((rect.top + rect.height / 2 - boardRect.top) / boardRect.height * 8);
    let col = Math.floor((rect.left + rect.width / 2 - boardRect.left) / boardRect.width * 8);
    if (blackOrientation) ({ row, col } = { row: 7 - row, col: 7 - col });
    return row >= 0 && row < 8 && col >= 0 && col < 8 ? { row, col } : null;
  }

  function parsePiecePosition(board, rect = board.getBoundingClientRect()) {
    if (!board?.closest(".is2d")) return null;
    const position = Array.from({ length: 8 }, () => Array(8).fill(""));
    const blackOrientation = getWrapper(board)?.classList.contains("orientation-black") ?? false;
    let whiteKings = 0, blackKings = 0;
    for (const element of board.querySelectorAll(":scope > piece")) {
      if (element.classList.contains("ghost") || element.classList.contains("fading") || element.classList.contains("lfs-move-preview-piece")) continue;
      const color = element.classList.contains("white") ? "w" : element.classList.contains("black") ? "b" : null;
      const type = pieceNames.find(name => element.classList.contains(name));
      const square = getPieceSquare(board, element, blackOrientation, rect);
      if (!color || !type || !square) return null;
      if (position[square.row][square.col]) return null;
      position[square.row][square.col] = color + pieceTypes[type];
      if (type === "king") {
        if (color === "w") whiteKings++;
        else blackKings++;
      }
    }
    if (whiteKings !== 1 || blackKings !== 1) return null;
    return { position, blackOrientation };
  }

  function getTurn(board, position, lastMove) {
    for (const element of [board, getWrapper(board)]) {
      if (element?.classList.contains("turn-white")) return "w";
      if (element?.classList.contains("turn-black")) return "b";
    }
    if (lastMove?.to) {
      const piece = position[lastMove.to.row]?.[lastMove.to.col];
      if (piece) return piece[0] === "w" ? "b" : "w";
    }
    return null;
  }

  function readLastMove(board, position, blackOrientation, boardRect = board.getBoundingClientRect()) {
    if (!boardRect.width || !boardRect.height) return null;
    const squares = [...board.querySelectorAll(":scope > square.last-move")]
      .map(square => {
        const key = (square.dataset.lfsMoveKey ?? square.dataset.key ?? square.dataset.square)?.toLowerCase();
        if (/^[a-h][1-8]$/.test(key ?? "")) return boardLogic.parseSquare(key);
        const rect = square.getBoundingClientRect();
        if (!rect.width || !rect.height) return null;
        const screen = {
          row: Math.floor((rect.top + rect.height / 2 - boardRect.top) / boardRect.height * 8),
          col: Math.floor((rect.left + rect.width / 2 - boardRect.left) / boardRect.width * 8)
        };
        if (screen.row < 0 || screen.row > 7 || screen.col < 0 || screen.col > 7) return null;
        return blackOrientation ? { row: 7 - screen.row, col: 7 - screen.col } : screen;
      }).filter(Boolean);
    if (squares.length !== 2) return null;
    const empty = squares.filter(square => !position[square.row][square.col]);
    const occupied = squares.filter(square => position[square.row][square.col]);
    if (empty.length === 1 && occupied.length === 1) {
      const from = empty[0];
      const to = occupied[0];
      const piece = position[to.row][to.col];
      return { from, to, ...(piece?.[1] === "P" && Math.abs(from.row - to.row) === 2 ? { doublePawn: true } : {}) };
    }
    for (const from of squares) {
      for (const to of squares) {
        if (from === to) continue;
        const piece = position[to.row][to.col];
        if (piece?.[1] === "P" && Math.abs(from.row - to.row) === 2 && from.col === to.col) return { from, to, doublePawn: true };
      }
    }
    return { from: squares[0], to: squares[1], doublePawn: false };
  }

  function fenPlacement(value) {
    if (typeof value !== "string") return null;
    const placement = /^\s*([pnbrqkPNBRQK1-8/]+)\s+[wb]\s+[-KQkq]+\s+[-a-h][1-8]?\s+\d+\s+\d+/.exec(value)?.[1];
    if (!placement) return null;
    // The parser also accepts split runs of empty squares.
    if (!/\d\d/.test(placement)) return placement;
    const state = boardLogic.parseFen(value);
    return state && boardLogic.getPlacement(state);
  }

  function readPageDataFens() {
    const script = document.getElementById("page-init-data");
    if (!script) return pageDataFens;
    const text = script?.textContent ?? "";
    if (text === pageDataText) return pageDataFens;
    pageDataText = text;
    pageDataFens.clear();
    if (!text) return pageDataFens;
    try {
      const data = JSON.parse(text);
      pageGameId = data?.cfg?.data?.game?.id ?? data?.data?.game?.id ?? data?.game?.id;
      pageVariantKey = data?.cfg?.data?.game?.variant?.key ?? data?.data?.game?.variant?.key
        ?? data?.game?.variant?.key ?? pageVariantKey;
      const collect = (value, depth = 0) => {
        if (!value || typeof value !== "object" || depth > 10) return;
        if (Array.isArray(value)) {
          for (const item of value) collect(item, depth + 1);
          return;
        }
        const placement = fenPlacement(value.fen);
        if (placement) {
          if (!pageDataFens.has(placement)) pageDataFens.set(placement, new Set());
          pageDataFens.get(placement).add(value.fen.trim());
        }
        for (const [key, item] of Object.entries(value)) {
          if (key !== "fen") collect(item, depth + 1);
        }
      };
      collect(data);
    } catch {
      pageDataFens.clear();
    }
    return pageDataFens;
  }

  const pageDataObserver = new MutationObserver(() => {
    if (!document.getElementById("page-init-data")) return;
    readPageDataFens();
    pageDataObserver.disconnect();
  });
  pageDataObserver.observe(document, { childList: true, subtree: true });
  if (document.getElementById("page-init-data")) {
    readPageDataFens();
    pageDataObserver.disconnect();
  } else {
    document.addEventListener("DOMContentLoaded", () => pageDataObserver.disconnect(), { once: true });
  }

  window.addEventListener("message", event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.channel !== "lfs-move-preview-fen") return;
    if (localPosition) return;
    const identity = typeof event.data.identity === "string" ? event.data.identity : null;
    const variant = typeof event.data.variant === "string" ? event.data.variant : null;
    const state = mainFenInfo && mainFenInfo.fen === event.data.fen ? mainFenInfo.state : boardLogic.parseFen(event.data.fen);
    if (!state) return;
    const changedNode = identity !== mainFenInfo?.identity;
    mainFenInfo = {
      fen: event.data.fen,
      variant, identity, state, placement: boardLogic.getPlacement(state)
    };
    if (event.data.finished === true && identity && gameKey() === "game:" + identity.split(":", 1)[0]) endGame();
    const rightsKey = value => `${[...value.castling].sort().join("")}|${value.enPassant ? `${value.enPassant.row},${value.enPassant.col}` : "-"}`;
    const stateChanged = base => (mainFenInfo.identity && base.identity !== mainFenInfo.identity)
      || mainFenInfo.placement !== boardLogic.getPlacement(base)
      || state.turn !== base.turn || rightsKey(state) !== rightsKey(base);
    if (active && stateChanged(active.baseState)) restore();
    if (pendingPromotion && !active && stateChanged(pendingPromotion.state)) cancelPromotion();
    if (changedNode && locked && !active && snapshotGames.size && snapshotGames.has(gameKey())) requestAnimationFrame(() => reopenSnapshots());
    if (pending && !active) {
      const refreshed = readBaseState(pending.board);
      if (refreshed && boardLogic.getPlacement(refreshed) === boardLogic.getPlacement(pending.state)) pending.state = refreshed;
    }
  });

  function requestMainFen() {
    window.postMessage({ channel: "lfs-move-preview-state-request", fenOnly: true }, location.origin);
  }

  function getFenCandidates(board, placement) {
    const fens = new Set();
    const collect = value => {
      if (fenPlacement(value) === placement) fens.add(value.trim());
    };
    for (const element of [board, getWrapper(board), board.closest(".analyse__board, .round__app, .puzzle__board, .study__board")]) {
      collect(element?.dataset?.fen);
    }
    for (const element of document.querySelectorAll(".analyse__moves [data-fen], .round__app [data-fen], .pv_box[data-fen]")) {
      collect(element.dataset.fen);
    }
    for (const move of document.querySelectorAll(".analyse__moves [data-board], .pv-san[data-board]")) {
      collect(move.dataset.board?.split("|", 1)[0]);
    }
    for (const fen of readPageDataFens().get(placement) ?? []) fens.add(fen);
    const candidates = [];
    for (const fen of fens) {
      const state = boardLogic.parseFen(fen);
      if (state) candidates.push({ fen, state });
    }
    return candidates;
  }

  function makeFallbackFen(placement, turn, lastMove) {
    let ep = "-";
    if (lastMove?.doublePawn) {
      const row = (lastMove.from.row + lastMove.to.row) / 2;
      ep = boardLogic.squareKey({ row, col: lastMove.from.col });
    }
    return `${placement} ${turn} - ${ep} 0 1`;
  }

  function readBaseState(board, boardRect = board.getBoundingClientRect()) {
    const parsed = parsePiecePosition(board, boardRect);
    if (!parsed) return null;
    const lastMove = readLastMove(board, parsed.position, parsed.blackOrientation, boardRect);
    const displayedTurn = getTurn(board, parsed.position, lastMove);
    const placement = boardLogic.getPlacement({ board: parsed.position });
    // The current analysis node already has authoritative turn, castling and en passant rights.
    if (localPosition) {
      const fen = board.closest(".round__app")?.dataset.fen;
      if (fenPlacement(fen) === placement) {
        const state = boardLogic.parseFen(fen);
        if (state) return { ...state, board: parsed.position, blackOrientation: parsed.blackOrientation, lastMove, identity: null };
      }
    }
    const mainMatches = !localPosition && mainFenInfo?.placement === placement && (!displayedTurn || mainFenInfo.state.turn === displayedTurn);
    if (mainMatches) {
      if (!mainFenInfo.variant) readPageDataFens();
      if (!["standard", "fromPosition"].includes(getVariantKey())) return null;
      return { ...mainFenInfo.state, board: parsed.position, blackOrientation: parsed.blackOrientation, lastMove,
        identity: mainFenInfo.identity };
    }
    const positionCandidates = getFenCandidates(board, placement);
    const candidateTurns = new Set(positionCandidates.map(({ state }) => state.turn));
    const turn = displayedTurn ?? (candidateTurns.size === 1 ? positionCandidates[0].state.turn : null);
    const candidates = positionCandidates.filter(({ state }) => state.turn === turn);
    const explicit = candidates.find(({ fen }) => [board, getWrapper(board)].some(element => element?.dataset?.fen === fen));
    let state = explicit?.state ?? null;
    if (!state && candidates.length) {
      state = {
        ...candidates[0].state,
        board: candidates[0].state.board.map(rank => [...rank]),
        castling: new Set(candidates[0].state.castling),
        enPassant: candidates[0].state.enPassant ? { ...candidates[0].state.enPassant } : null
      };
      for (const candidate of candidates.slice(1)) {
        state.castling = new Set([...state.castling].filter(right => candidate.state.castling.has(right)));
        if (!state.enPassant || !candidate.state.enPassant
          || state.enPassant.row !== candidate.state.enPassant.row || state.enPassant.col !== candidate.state.enPassant.col) {
          state.enPassant = null;
        }
      }
    }
    state ??= boardLogic.parseFen(makeFallbackFen(placement, turn ?? "w", lastMove));
    if (!state || !["standard", "fromPosition"].includes(getVariantKey())) return null;
    return { ...state, board: parsed.position, blackOrientation: parsed.blackOrientation, lastMove,
      identity: null };
  }

  function getVariantKey() {
    if (!localPosition && mainFenInfo?.variant) return mainFenInfo.variant;
    const match = location.pathname.match(/^\/analysis\/([^/]+)/);
    return match?.[1] === "standard" || match?.[1] === "fromPosition" ? match[1] : pageVariantKey;
  }

  function createSvgElement(name, attributes = {}) {
    const element = document.createElementNS(svgNamespace, name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
    return element;
  }

  function getArrowAttributes(color, dashed = settings.userArrowDashed) {
    const width = Number(settings.userArrowWidthPercent ?? 3);
    const opacity = Number(settings.userArrowOpacity ?? 100);
    const attributes = {
      fill: "none",
      stroke: color === "w" ? settings.whitePieceColor : settings.blackPieceColor,
      "stroke-width": (Number.isFinite(width) ? width : 3) * 0.125,
      "stroke-opacity": Math.max(0, Math.min(100, Number.isFinite(opacity) ? opacity : 100)) / 100,
      "stroke-linecap": "butt",
      "stroke-linejoin": "miter"
    };
    if (dashed) {
      const dash = Number(settings.userArrowDashLengthPercent ?? 5);
      const gap = Number(settings.userArrowDashGapPercent ?? 3);
      attributes["stroke-dasharray"] = `${(Number.isFinite(dash) ? dash : 5) * 0.125} ${(Number.isFinite(gap) ? gap : 3) * 0.125}`;
    }
    return attributes;
  }

  function updateArrowPath(path, points, blackOrientation) {
    const radiusPercent = Number(settings.userArrowCornerRadiusPercent ?? 25);
    path.setAttribute("d", getPathPointsData(points, blackOrientation,
      Number.isFinite(radiusPercent) ? radiusPercent : 25));
  }

  function createDragVisual(drag, bounds, boardRect) {
    const layer = document.createElement("div");
    layer.id = "lfs-move-preview-drag";
    layer.setAttribute("aria-hidden", "true");
    const pieceCode = drag.state.board[drag.source.row][drag.source.col];
    const blackOrientation = getWrapper(drag.board)?.classList.contains("orientation-black") ?? false;
    layer.dataset.lfsSelectedPieceColor = settings.moveDotsPlayerColor ? pieceCode[0] : "";
    drag.targetSquares = [];
    for (const key of analysisMode ? [] : drag.legalTargets) {
      const target = boardLogic.parseSquare(key);
      const occupied = target && drag.state.board[target.row][target.col];
      const square = addSquare(layer, target, `move-dest${occupied ? " oc" : ""}`, blackOrientation);
      drag.targetSquares.push({ ...target, square });
    }
    const piece = document.createElement("piece");
    piece.className = `${pieceCode[0] === "w" ? "white" : "black"} ${typeNames[pieceCode[1]]} lfs-move-preview-drag-piece`;
    const sourceBoard = active?.board === drag.board ? active.overlay ?? drag.board : drag.board;
    drag.sourceElement = sourceBoard !== drag.board
      ? sourceBoard.querySelector(`:scope > piece[data-key="${boardLogic.squareKey(drag.source)}"]`)
      : [...sourceBoard.querySelectorAll(":scope > piece")]
      .find(element => {
        const square = getPieceSquare(sourceBoard, element, blackOrientation, boardRect);
        return square?.row === drag.source.row && square?.col === drag.source.col;
      }) ?? null;
    const sourceStyle = drag.sourceElement && getComputedStyle(drag.sourceElement);
    if (sourceStyle) {
      piece.style.background = sourceStyle.background;
      piece.style.backgroundImage = sourceStyle.backgroundImage;
      piece.style.backgroundSize = sourceStyle.backgroundSize;
      piece.style.backgroundPosition = sourceStyle.backgroundPosition;
      piece.style.backgroundRepeat = sourceStyle.backgroundRepeat;
      piece.style.mask = sourceStyle.mask;
      piece.style.webkitMask = sourceStyle.webkitMask;
      if (!drag.board.closest(".lfs-maia-game-page")) piece.style.filter = sourceStyle.filter;
    }
    const svg = createSvgElement("svg", { viewBox: "0 0 100 100", "aria-hidden": "true" });
    svg.classList.add("lfs-move-preview-drag-paths");
    const path = createSvgElement("path", getArrowAttributes(pieceCode[0]));
    if (!analysisMode && settings.movePreviewLinesEnabled) svg.append(path);
    layer.append(svg, piece);
    alignPreviewLayer(layer, bounds);
    drag.layer = layer;
    drag.piece = piece;
    drag.path = path;
    drag.blackOrientation = blackOrientation;
    drag.origin = screenSquare(drag.source, blackOrientation);
    piece.style.left = (drag.origin.col + 0.5) * 12.5 + "%";
    piece.style.top = (drag.origin.row + 0.5) * 12.5 + "%";
    drag.previewOpacity = 1;
    drag.outlineEntry = {};
    renderDragMoveOutline(drag);
    updateArrowPath(path, [drag.source, drag.source], blackOrientation);
    if (pieceCode[1] === "K") {
      globalThis.LichessKingMovementFields?.renderDragPreview(
        piece, drag.state.board, drag.source, blackOrientation);
    }
    // An active preview already hides both the live board and its candidate.
    // Changing the live piece's class would also invalidate every analysis layer.
    if (!active) drag.sourceElement?.classList.add("lfs-move-preview-drag-source");
    const wrapper = getWrapper(drag.board);
    const tint = active?.mixOverlay ?? idleMix?.mixOverlay;
    wrapper.insertBefore(layer, tint?.parentElement === wrapper ? tint : null);
  }

  function renderDragMoveOutline(drag) {
    if (!drag?.layer) return;
    globalThis.LichessSelectedPieceWedge?.renderDragOutline(
      drag.layer, drag.outlineEntry, settings.moveDotsPlayerColor ? drag.state.board[drag.source.row][drag.source.col][0] : null,
      screenSquare(drag.source, drag.blackOrientation), drag.targetSquares.map(target => screenSquare(target, drag.blackOrientation)));
  }

  function dispatchPreviewPointerMove(drag, x, y) {
    const board = active?.board === drag.board ? active.overlay : null;
    if (!board) return;
    document.dispatchEvent(new CustomEvent("lfs-move-preview-pointermove", {
      detail: { board, clientX: x, clientY: y }
    }));
  }

  function drawDragPiece(drag, offset) {
    // Translation percentages refer to the piece, which is exactly one square.
    drag.piece.style.translate = `${offset.x * 100}% ${offset.y * 100}%`;
  }

  function hoverDestinations(drag) {
    const squares = analysisMode
      ? Array.from({ length: 64 }, (_, i) => ({ col: i % 8, row: Math.floor(i / 8) }))
      : [drag.origin, ...drag.targetSquares.map(target => screenSquare(target, drag.blackOrientation))];
    return squares.map(square => ({ x: square.col - drag.origin.col, y: square.row - drag.origin.row }));
  }

  function hoverDestination(drag, square, point, blackOrientation) {
    // Bridge diagonal corners only for hover. A click or drop always uses
    // the actual pointer square, including when a knight gap is being held.
    const previous = drag.target ?? drag.source;
    if (square && globalThis.LichessMovePreviewMotion.holdsSquare(point, previous, blackOrientation, settings)) {
      globalThis.LichessThreatCoding?.clearKnightHoverGap(drag);
      return previous;
    }
    const threat = globalThis.LichessThreatCoding;
    if (!threat || analysisMode) return square;
    if (!square || boardLogic.squareKey(square) === boardLogic.squareKey(drag.source)
      || drag.legalTargets.has(boardLogic.squareKey(square))) {
      threat.clearKnightHoverGap(drag);
      return square;
    }
    const knight = drag.state.board[drag.source.row][drag.source.col][1] === "N";
    const target = threat.getHoverCorridorTarget(point, drag.targetSquares, blackOrientation, drag.target, knight);
    if (!target || !knight || drag.state.board[square.row][square.col]) {
      threat.clearKnightHoverGap(drag);
      return target;
    }
    const expired = threat.knightGapExpired(drag, drag.source, square, () => {
      if (pending === drag && drag.waiting) updateDragVisual(drag, drag.clientX, drag.clientY);
    });
    return expired ? null : target;
  }

  function updateDragVisual(drag, x, y, rect = drag.board.getBoundingClientRect(), timeStamp) {
    if (!rect.width || !rect.height) return;
    const blackOrientation = getWrapper(drag.board)?.classList.contains("orientation-black") ?? false;
    let pointerX = (x - rect.left) / rect.width * 8;
    let pointerY = (y - rect.top) / rect.height * 8;
    const square = getSquareAtPoint(drag.board, x, y, rect);
    const target = drag.waiting
      ? hoverDestination(drag, square, { x: pointerX, y: pointerY }, blackOrientation)
      : square;
    const targetKey = target && boardLogic.squareKey(target);
    const sourceKey = boardLogic.squareKey(drag.source);
    const legal = targetKey && (analysisMode ? targetKey !== sourceKey : drag.legalTargets.has(targetKey));
    const source = drag.origin;
    const changed = drag.targetKey !== (legal ? targetKey : null);
    const motion = globalThis.LichessMovePreviewMotion;
    if (drag.waiting) {
      const square = screenSquare(legal ? target : drag.source, blackOrientation);
      const key = legal ? targetKey : sourceKey;
      motion.samplePointer(drag, pointerX, pointerY, sourceKey, key, settings, timeStamp);
      if (drag.previewTargetKey !== key || (drag.previewPointerMotion.follow && !drag.previewAnimation?.tracking)) {
        drag.previewDestinations ??= hoverDestinations(drag);
        motion.setTarget(drag, source, square, key, drag.previewDestinations, settings, drawDragPiece);
      }
      if (!changed) return;
      pointerX = square.col + 0.5;
      pointerY = square.row + 0.5;
      x = rect.left + pointerX * rect.width / 8;
      y = rect.top + pointerY * rect.height / 8;
    } else {
      if (drag.previewAnimation) motion.cancel(drag);
      drag.previewTranslation = { x: pointerX - source.col - 0.5, y: pointerY - source.row - 0.5 };
      drawDragPiece(drag, drag.previewTranslation);
    }
    if (!analysisMode) {
      drag.path.setAttribute("d", `M ${source.col * 12.5 + 6.25} ${source.row * 12.5 + 6.25} L ${pointerX * 12.5} ${pointerY * 12.5}`);
    }
    if (!changed) return;
    drag.target = legal ? target : null;
    drag.targetKey = legal ? targetKey : null;
    const draggedPiece = drag.state.board[drag.source.row][drag.source.col];
    if (draggedPiece?.[1] === "K") {
      const previewState = legal ? previewMove(drag.state, drag.source, target) : drag.state;
      globalThis.LichessKingMovementFields?.renderDragPreview(
        drag.piece, previewState.board, legal ? target : drag.source, blackOrientation);
    }
    updateSessionDragPreview(drag, drag.target);
    dispatchPreviewPointerMove(drag, x, y);
  }

  function scheduleDragVisual(drag, event) {
    drag.clientX = event.clientX;
    drag.clientY = event.clientY;
    drag.timeStamp = event.timeStamp;
    if (drag.frame) return;
    drag.frame = requestAnimationFrame(() => {
      drag.frame = 0;
      if (pending === drag) updateDragVisual(drag, drag.clientX, drag.clientY, drag.board.getBoundingClientRect(), drag.timeStamp);
    });
    if (drag.waiting) globalThis.LichessMovePreviewMotion.afterPointer(drag);
  }

  function clearDragVisual(drag) {
    if (!drag) return;
    if (drag.frame) cancelAnimationFrame(drag.frame);
    drag.frame = 0;
    if (drag.sourceElement?.classList.contains("lfs-move-preview-drag-source")) {
      drag.sourceElement.classList.remove("lfs-move-preview-drag-source");
    }
    globalThis.LichessMovePreviewMotion.cancel(drag);
    globalThis.LichessThreatCoding?.clearKnightHoverGap(drag);
    drag.layer?.remove();
    drag.sourceElement = null;
    drag.layer = null;
    drag.piece = null;
  }

  function showPromotionChoice(drag) {
    const panel = document.createElement("div");
    panel.id = "lfs-move-promotion-choice";
    panel.setAttribute("role", "group");
    panel.setAttribute("aria-label", "Umwandlungsfigur wählen");
    const blackOrientation = getWrapper(drag.board)?.classList.contains("orientation-black") ?? false;
    const screen = screenSquare(drag.target, blackOrientation);
    const direction = screen.row === 7 ? -1 : 1;
    panel.dataset.direction = direction < 0 ? "up" : "down";
    for (const [index, type] of ["Q", "R", "B", "N"].entries()) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.promotion = type;
      button.setAttribute("aria-label", type);
      const squareRow = screen.row + direction * index;
      button.dataset.lfsPromotionTone = (screen.col + squareRow) % 2 === 0 ? "light" : "dark";
      const piece = document.createElement("piece");
      piece.className = `${drag.state.turn === "w" ? "white" : "black"} ${typeNames[type]}`;
      piece.setAttribute("aria-hidden", "true");
      button.append(piece);
      panel.append(button);
    }
    drag.layer.append(panel);
    drag.promotionPanel = panel;
    panel.style.left = `${screen.col * 12.5}%`;
    panel.style.top = direction < 0 ? "50%" : "0%";
  }

  function clearPromotionChoice(drag) {
    clearDragVisual(drag);
    drag?.promotionPanel?.remove();
    if (drag) drag.promotionPanel = null;
  }

  function completePromotion(type) {
    if (!pendingPromotion) return;
    const drag = pendingPromotion;
    pendingPromotion = null;
    clearPromotionChoice(drag);
    makeMove(drag.board, drag.source, drag.target, drag.state, type);
  }

  function cancelPromotion() {
    if (!pendingPromotion) return;
    const drag = pendingPromotion;
    pendingPromotion = null;
    clearPromotionChoice(drag);
    resetSessionDragPreview(drag);
  }

  function ensureOverlay(session) {
    if (session.overlay?.isConnected) return session.overlay;
    const overlay = document.createElement("cg-board");
    overlay.id = previewBoardId;
    overlay.setAttribute("aria-hidden", "true");
    overlay.dataset.position = "";
    session.overlay = overlay;
    return overlay;
  }

  function screenSquare(square, blackOrientation) {
    return blackOrientation ? { row: 7 - square.row, col: 7 - square.col } : square;
  }

  function addSquare(board, square, className, blackOrientation) {
    if (!square) return;
    const screen = screenSquare(square, blackOrientation);
    const element = document.createElement("square");
    element.className = className;
    element.dataset.key = boardLogic.squareKey(square);
    element.style.left = `${screen.col * 12.5}%`;
    element.style.top = `${screen.row * 12.5}%`;
    board.append(element);
    return element;
  }

  function getPathPointsData(points, blackOrientation, cornerRadiusPercent, { first = true, last = true } = {}) {
    const screenPoints = points.map(point => {
      const screen = screenSquare(point, blackOrientation);
      return { x: screen.col * 12.5 + 6.25, y: screen.row * 12.5 + 6.25 };
    });
    if (screenPoints.length < 2) return "";
    // Adjacent rounded turns meet halfway along their shared move.
    const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const start = first ? screenPoints[0] : midpoint(screenPoints[0], screenPoints[1]);
    let data = `M ${start.x} ${start.y}`;
    const configuredRadius = Number(cornerRadiusPercent ?? 25);
    const radiusPercent = Number.isFinite(configuredRadius) ? configuredRadius : 25;
    const radiusFactor = Math.max(0, Math.min(100, radiusPercent)) / 100 * 0.5;
    for (let index = 1; index < screenPoints.length - 1; index++) {
      const previous = screenPoints[index - 1];
      const corner = screenPoints[index];
      const next = screenPoints[index + 1];
      const incomingLength = Math.hypot(corner.x - previous.x, corner.y - previous.y);
      const outgoingLength = Math.hypot(next.x - corner.x, next.y - corner.y);
      const radius = Math.min(incomingLength, outgoingLength) * radiusFactor;
      if (!radius) {
        data += ` L ${corner.x} ${corner.y}`;
        continue;
      }
      const incomingX = (corner.x - previous.x) / incomingLength;
      const incomingY = (corner.y - previous.y) / incomingLength;
      const outgoingX = (next.x - corner.x) / outgoingLength;
      const outgoingY = (next.y - corner.y) / outgoingLength;
      data += ` L ${corner.x - incomingX * radius} ${corner.y - incomingY * radius}`
        + ` Q ${corner.x} ${corner.y} ${corner.x + outgoingX * radius} ${corner.y + outgoingY * radius}`;
    }
    const end = last ? screenPoints.at(-1) : midpoint(screenPoints.at(-2), screenPoints.at(-1));
    return `${data} L ${end.x} ${end.y}`;
  }

  function routeColor(color, tint) {
    const base = color === "w" ? settings.whitePieceColor : settings.blackPieceColor;
    const amount = tint * (settings.routeColorVariationPercent ?? 18) / 100;
    if (!amount) return base;
    const original = LichessColors.parse(base);
    if (!original) return base;
    const { l, h } = original;
    // Keep near-white and near-black piece sets distinguishable as well.
    const delta = amount > 0 ? 1 - l : l;
    return LichessColors.format(LichessColors.toGamut({
      ...original, l: l + delta * amount, h: h + amount * 120
    }));
  }

  // Number destinations in play order, including captures and return visits.
  // Keep the paths behind pieces and put the labels on a separate layer.
  function renderMoveNumbers(session, pieceIds, moves) {
    if (!moves.length && !session.numberLayer) return;
    if (!session.numberLayer) {
      session.numberLayer = createSvgElement("svg", { viewBox: "0 0 100 100", "aria-hidden": "true" });
      session.numberLayer.classList.add("lfs-move-preview-numbers");
      session.overlay.append(session.numberLayer);
      session.numbers = [];
    }
    const { numberLayer, numbers } = session;
    const scale = (settings.previewNumberSizePercent ?? 100) / 100;
    // Keep earlier labels connected during each drag or replay step. Only
    // new visits, changed occupancy and a board flip can alter their layout.
    while (numbers.length > moves.length) {
      const { disc, label } = numbers.pop();
      disc.remove();
      label.remove();
    }
    const visits = new Uint32Array(64), seen = new Uint32Array(64);
    for (const { to } of moves) visits[to.row * 8 + to.col]++;
    for (const [i, move] of moves.entries()) {
      const { to, color } = move;
      const key = to.row * 8 + to.col;
      const count = visits[key], slot = seen[key]++;
      const occupied = !!pieceIds[to.row][to.col];
      const prior = numbers[i];
      if (prior?.move === move && prior.occupied === occupied && prior.count === count &&
          prior.black === session.blackOrientation && prior.settings === settings) continue;
      const { row, col } = screenSquare(to, session.blackOrientation);
      const columns = Math.ceil(count / 2);
      const corner = row === 0 && col === 7;
      const radius = Math.min((corner ? 1.55 : 1.85) * scale, 5.7 / columns);
      const inset = corner ? 3.35 + Math.max(0, scale - 1) * 1.2 : Math.max(2, radius + .15);
      // A single intermediate stop sits on the path. On occupied squares
      // use the corners, distributing repeated visits along the edges.
      const horizontal = columns === 1 ? Number(occupied) : 1 - 2 * (slot % columns) / (columns - 1);
      const x = col * 12.5 + 6.25 + horizontal * (6.25 - inset);
      const y = row * 12.5 + 6.25 + (count === 1 && !occupied ? 0 : (slot < columns ? -1 : 1) * (6.25 - inset));
      const tone = !settings.monochromeBoard && (row + col) % 2 ? "dark" : "light";
      const disc = createSvgElement("circle", { cx: x, cy: y, r: radius, fill: `var(--lfs-board-${tone}-active)` });
      const value = String(i + 1);
      const label = createSvgElement("text", {
        x, y, "text-anchor": "middle", dy: "0.35em",
        fill: color === "w" ? settings.whitePieceColor : settings.blackPieceColor,
        "font-size": radius * Math.min(1.64, 2.64 / value.length),
        "data-square": boardLogic.squareKey(to), "data-move-step": value
      });
      label.textContent = value;
      if (prior) {
        prior.disc.replaceWith(disc);
        prior.label.replaceWith(label);
      } else numberLayer.append(disc, label);
      numbers[i] = { move, occupied, count, black: session.blackOrientation, settings, disc, label };
    }
  }

  function renderMoves(session, overlay, pieceIds, state, moves) {
    const lastMove = session.dragPreview ?? moves.at(-1) ?? session.baseState.lastMove;
    if (analysisMode) {
      const { svg, blackOrientation } = session;
      const latest = new Map();
      if (session.dragPreview) moves.push(session.dragPreview);
      for (const move of moves) latest.set(move.pieceId, move);
      const entries = [];
      const highlighted = new Set();
      if (session.routeState !== state) {
        session.routeState = state;
        session.routes = new Map();
      }
      for (const { pieceId, captured, color, to } of latest.values()) {
        // A later placement can replace the piece on its destination.
        if (pieceIds[to.row][to.col] !== pieceId) continue;
        if (!session.routes.has(pieceId)) {
          session.routes.set(pieceId, routesFromOrigin(session, state, pieceId, to, captured));
        }
        const routes = session.routes.get(pieceId);
        if (!routes) continue;
        for (const square of routes.threats ?? []) {
          const key = boardLogic.squareKey(square);
          if (highlighted.has(key)) continue;
          if (!highlighted.size) {
            const glow = createSvgElement("filter", { id: "lfs-route-threat-glow", x: "-25%", y: "-25%", width: "150%", height: "150%" });
            glow.append(createSvgElement("feGaussianBlur", { stdDeviation: 0.48 }));
            svg.append(glow);
          }
          highlighted.add(key);
          const screen = screenSquare(square, blackOrientation);
          svg.prepend(createSvgElement("rect", {
            "data-threat": key, x: screen.col * 12.5 + 0.8, y: screen.row * 12.5 + 0.8,
            width: 10.9, height: 10.9, rx: 2, fill: "none",
            stroke: "var(--lfs-threat-pinned-outline-active, #ed3636)", "stroke-width": 0.8,
            "stroke-opacity": 0.65, filter: "url(#lfs-route-threat-glow)"
          }));
        }
        entries.push({ pieceId, color, to, routes });
      }
      const { segments, stops } = boardLogic.layoutPreviewRoutes(entries, blackOrientation, settings.userArrowCornerRadiusPercent);
      const palette = new Map();
      const shade = (color, tint) => {
        const key = color + tint;
        if (!palette.has(key)) palette.set(key, routeColor(color, tint));
        return palette.get(key);
      };
      for (const { b, d, tint } of segments) {
        svg.append(createSvgElement("path", {
          ...getArrowAttributes(b.color, true), stroke: shade(b.color, tint), d,
          "data-route-piece": b.pieceId, "data-route-step": b.number
        }));
      }
      const scale = (settings.previewNumberSizePercent ?? 100) / 100;
      for (const stop of stops) {
        const { key, pieceId, number, square, color, tint } = stop;
        const value = Number.isFinite(number) ? String(number) : "\u221e";
        const isTarget = pieceIds[square.row][square.col] === pieceId;
        let { x, y, radius } = stop;
        radius *= scale;
        if (isTarget) {
          // Offset only the label, leaving the route aimed at the piece.
          const { row, col } = screenSquare(square, blackOrientation);
          const corner = row === 0 && col === 7;
          radius = (corner ? 1.65 : 1.9) * scale;
          const inset = corner ? 3.45 + Math.max(0, scale - 1) * 1.2 : Math.max(1.95, radius + .05);
          x = (col + 1) * 12.5 - inset;
          y = row * 12.5 + inset;
        }
        const tone = !settings.monochromeBoard && (square.row + square.col) % 2 ? "dark" : "light";
        svg.append(createSvgElement("circle", {
          cx: x, cy: y, r: radius, fill: `var(--lfs-board-${tone}-active)`
        }));
        const label = createSvgElement("text", {
          x, y, "text-anchor": "middle", dy: "0.35em",
          fill: shade(color, tint),
          "font-size": radius * (value.length > 1 ? 1.26 : 1.64),
          "data-route-piece": pieceId, "data-square": key, "data-route-step": value
        });
        if (isTarget) label.dataset.routeEnd = "";
        label.textContent = value;
        svg.append(label);
      }
      svg.style.setProperty("z-index", "4", "important");
      return;
    }
    renderMoveNumbers(session, pieceIds, moves);
    if (lastMove && !session.replay?.closing) {
      addSquare(overlay, lastMove.from, "last-move", session.blackOrientation);
      addSquare(overlay, lastMove.to, "last-move", session.blackOrientation);
    }
    if (!settings.movePreviewLinesEnabled) return;
    const pathsByPiece = new Map();
    for (const move of moves) {
      let path = pathsByPiece.get(move.pieceId);
      if (!path) {
        path = { color: move.color, points: [move.from, move.to] };
        pathsByPiece.set(move.pieceId, path);
      } else path.points.push(move.to);
    }
    for (const path of pathsByPiece.values()) {
      const element = createSvgElement("path", getArrowAttributes(path.color));
      element.dataset.pieceColor = path.color;
      updateArrowPath(element, path.points, session.blackOrientation);
      session.svg.append(element);
    }
  }

  function createVariationPathSvg(baseFen, moves, blackOrientation) {
    if (!settings || !Array.isArray(moves)) return null;
    const stateFen = String(baseFen ?? "").replace(/\[[^\]]*\]/, "");
    let state = boardLogic.parseFen(stateFen);
    if (!state) return null;
    let pieceIds = createPieceIds(state.board);
    const pathsByPiece = new Map();
    for (const uci of moves) {
      const match = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/i.exec(uci ?? "");
      if (!match) break;
      const from = boardLogic.parseSquare(match[1]);
      const to = boardLogic.parseSquare(match[2]);
      const pieceId = pieceIds[from.row][from.col];
      const piece = state.board[from.row][from.col];
      const nextState = boardLogic.applyMove(state, from, to, match[3]?.toUpperCase() ?? "Q");
      if (!pieceId || !piece || !nextState) break;
      let path = pathsByPiece.get(pieceId);
      if (!path) {
        path = { color: piece[0], points: [from, to] };
        pathsByPiece.set(pieceId, path);
      } else path.points.push(to);
      pieceIds = movePieceIds(state, pieceIds, from, to);
      state = nextState;
    }
    if (!pathsByPiece.size) return null;
    const svg = createSvgElement("svg", { viewBox: "0 0 100 100", "aria-hidden": "true" });
    svg.classList.add("lfs-move-preview-paths");
    for (const path of pathsByPiece.values()) {
      const element = createSvgElement("path", getArrowAttributes(path.color, settings.pvPreviewDashed));
      element.dataset.pieceColor = path.color;
      updateArrowPath(element, path.points, blackOrientation);
      svg.append(element);
    }
    return svg;
  }

  function restoreMaterial(session) {
    for (const { element, original, preview } of session.material ?? []) {
      // A newer live board update takes precedence over the saved nodes.
      if (element.childNodes.length === preview.length && preview.every((node, i) => element.childNodes[i] === node)) {
        element.replaceChildren(...original);
      }
    }
    session.material = null;
  }

  function previewMaterial(session, placement) {
    const root = session.board.closest(".round__app, .analyse, .bot-game, .puzzle, .study__main, main") ?? session.board.closest(".analyse__board");
    const rows = [...(root?.querySelectorAll(".material") ?? [])];
    const top = rows.find(row => row.classList.contains("material-top")) ?? rows[0];
    const bottom = rows.find(row => row !== top && row.classList.contains("material-bottom")) ?? rows.find(row => row !== top);
    // A non-capturing move normally leaves both material rows unchanged.
    if (!session.material && (!top || !bottom)) return;
    const materialKey = placement.split(" ", 1)[0].replace(/[^a-z]/gi, "").split("").sort().join("") + session.blackOrientation;
    if (session.materialKey === materialKey && session.material?.every(({ element, preview }, index) =>
      element === (index === 0 ? top : bottom) && element.childNodes.length === preview.length
      && preview.every((node, i) => element.childNodes[i] === node))) return;
    restoreMaterial(session);
    if (!top || !bottom || [top, bottom].some(row => row.classList.contains("lfs-deployment-reserve"))) return;
    session.material = [top, bottom].map(element => ({ element, original: [...element.childNodes] }));
    session.materialKey = materialKey;
    boardLogic.renderMaterial(top, bottom, placement, session.blackOrientation);
    // Pick up the site's actual material typeface once, including a score
    // override on the first capture. Avoid style reads on replay frames.
    if (!session.scoreFont) {
      const score = bottom.querySelector("score") ?? top.querySelector("score");
      if (score || !session.materialFont) {
        const style = getComputedStyle(score ?? bottom);
        session.overlay.style.setProperty("--lfs-score-font", style.fontFamily);
        session.overlay.style.setProperty("--lfs-score-weight", style.fontWeight);
        session.materialFont = true;
        session.scoreFont = !!score;
      }
    }
    for (const entry of session.material) entry.preview = [...entry.element.childNodes];
  }

  function visibleLine(session) {
    return session.replay?.current ?? session.hoverSnapshot ?? session;
  }

  // During short plies keep a single set of piece nodes. No paths, material
  // rows, analysis or layout reads are necessary between the two positions.
  function renderRapidStep(session, line, index, ms) {
    const { overlay, replay, blackOrientation } = session;
    const state = line.states[index], ids = line.pieceIdStates[index];
    if (!replay.pieces) {
      overlay.setAttribute("data-lfs-rapid-replay", !replay.closing && !settings.previewRewindOverlapPercent ? "numbers" : "pieces");
      overlay.style.removeProperty("--lfs-replay-time");
      replay.pieces = new Map();
      for (const piece of overlay.querySelectorAll(":scope > piece")) {
        replay.pieces.set(piece.dataset.previewPieceId, {
          piece, square: (8 - Number(piece.dataset.key[1])) * 8 + piece.dataset.key.charCodeAt(0) - 97,
          x: parseFloat(piece.style.left) / 12.5,
          y: parseFloat(piece.style.top) / 12.5
        });
      }
    }
    const pieces = replay.pieces;
    const fade = ms > 0 && globalThis.LichessCaptureAnimation?.enabled(settings);
    for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
      const id = ids[row][col];
      if (!id) continue;
      let entry = pieces.get(id);
      const square = row * 8 + col;
      if (entry?.square === square) continue;
      const code = state.board[row][col];
      const { row: y, col: x } = screenSquare({ row, col }, blackOrientation);
      if (!entry) {
        const piece = document.createElement("piece");
        piece.dataset.previewPieceId = id;
        entry = { piece };
        pieces.set(id, entry);
      }
      const { piece } = entry;
      if (!piece.classList.contains(typeNames[code[1]])) {
        piece.className = (code[0] === "w" ? "white " : "black ") + typeNames[code[1]] + " lfs-move-preview-piece";
      }
      if (entry.square == null) {
        // Undoing a capture. Keep the piece behind the departing one until
        // it has cleared the middle of the square.
        entry.fade?.cancel();
        entry.x = x;
        entry.y = y;
        piece.style.removeProperty("transition");
        piece.style.removeProperty("translate");
        piece.style.removeProperty("opacity");
        piece.style.left = x * 12.5 + "%";
        piece.style.top = y * 12.5 + "%";
        if (!piece.parentNode) overlay.append(piece);
        if (fade) entry.fade = globalThis.LichessCaptureAnimation.fade(piece, ms, true);
      } else {
        piece.style.setProperty("transition", "translate " + ms + "ms ease-in-out", "important");
        piece.style.translate = (x - entry.x) * 100 + "% " + (y - entry.y) * 100 + "%";
        entry.moved = true;
      }
      entry.square = square;
      piece.dataset.key = boardLogic.squareKey({ row, col });
    }
    for (const [id, entry] of pieces) {
      if (entry.square == null || ids[entry.square >> 3][entry.square & 7] === id) continue;
      entry.square = null;
      entry.fade?.cancel();
      entry.piece.style.opacity = "0";
      if (fade) entry.fade = globalThis.LichessCaptureAnimation.fade(entry.piece, ms, false);
    }
    // Preserve step numbers for individually timed (non-overlapping) slots.
    if (!replay.closing && !settings.previewRewindOverlapPercent) {
      renderMoveNumbers(session, ids, line.moves.slice(0, index));
    }
    overlay.dataset.position = boardLogic.getPlacement(state) + " " + state.turn;
    session.board.dataset.lfsMovePreviewTurn = state.turn === "w" ? "white" : "black";
  }

  function endRapidSteps(session) {
    const { replay, overlay } = session;
    if (!replay?.pieces) return;
    for (const { piece, fade, square, moved } of replay.pieces.values()) {
      fade?.cancel();
      if (square == null) piece.remove();
      else if (moved) piece.style.removeProperty("transition");
    }
    replay.pieces = null;
    overlay.removeAttribute("data-lfs-rapid-replay");
  }

  function captureStep(previous, line, index, ms) {
    if (!ms || !globalThis.LichessCaptureAnimation?.enabled(settings)) return;
    const reverse = previous.index === index + 1;
    if ((!reverse && previous.index !== index - 1) || previous.states[previous.index] !== line.states[previous.index]) return;
    const ply = reverse ? index : index - 1;
    const move = line.moves[ply];
    if (!move) return;
    const { from, to, pieceId } = move;
    const ids = line.pieceIdStates[ply];
    const row = move.captured ? to.row : from.row;
    const victimId = ids[row][to.col];
    // En passant removes the pawn beside the source, not at the destination.
    if (!victimId || victimId === pieceId || line.pieceIdStates[ply + 1][row][to.col] === victimId) return;
    return { pieceId, victimId, row, from, to, reverse, ms };
  }

  function render(session, capture) {
    if (active !== session || !session.board.isConnected || !session.wrapper.isConnected) return;
    if (session.replay?.pieces) {
      endRapidSteps(session);
      session.replay.rapid = false;
    }
    // Hover changes only the rendered line. The working variation and its
    // wheel position stay intact, even when it has no snapshot of its own.
    const { states, index, pieceIdStates, moves } = visibleLine(session);
    const state = session.dragPreview?.state ?? states[index];
    const overlay = ensureOverlay(session);
    session.blackOrientation = getWrapper(session.board)?.classList.contains("orientation-black") ?? false;
    if (overlay.className !== "cg-board") overlay.className = "cg-board";
    overlay.toggleAttribute("data-lfs-move-preview-dragging", pending?.board === session.board);
    // Keep pieces (and their king fields) connected across drag target changes.
    const pieces = new Map([...overlay.querySelectorAll(":scope > piece")]
      .map(piece => [piece.dataset.previewPieceId, piece]));
    for (const child of [...overlay.children]) {
      if (child !== session.numberLayer && !child.matches("piece, [data-lfs-board-overlay]")) child.remove();
    }
    const pieceIds = session.dragPreview?.pieceIds ?? pieceIdStates[index];
    const mover = capture && pieces.get(capture.pieceId);
    let victim = capture && pieces.get(capture.victimId);
    // Single steps commit the position immediately. Keep just the visible
    // motion when a user reverses direction halfway through a capture.
    const manual = mover && !session.replay;
    // A settled move already has exact board coordinates. Measure only
    // when an unfinished animation reverses under the pointer.
    const origin = manual && session.stepMotion && mover.getBoundingClientRect();
    if (session.stepMotion) {
      session.stepMotion.cancel();
      session.stepMotion = null;
      globalThis.LichessCaptureAnimation?.clear(overlay);
    }
    session.svg = createSvgElement("svg", { viewBox: "0 0 100 100", "aria-hidden": "true" });
    session.svg.classList.add("lfs-move-preview-paths");
    overlay.append(session.svg);
    renderMoves(session, overlay, pieceIds, state, moves.slice(0, index));

    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        if (state.board[row][col] === `${state.turn}K`
          && boardLogic.isSquareAttacked(state.board, { row, col }, state.turn === "w" ? "b" : "w")) {
          addSquare(overlay, { row, col }, "check", session.blackOrientation);
        }
      }
    }

    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const piece = state.board[row][col];
        if (!piece) continue;
        const screen = screenSquare({ row, col }, session.blackOrientation);
        const pieceId = pieceIds[row][col];
        let element = pieces.get(pieceId);
        pieces.delete(pieceId);
        if (!element) {
          element = document.createElement("piece");
          element.dataset.previewPieceId = pieceId;
          overlay.append(element);
        }
        if (capture && pieceId === capture.victimId) victim = element;
        const className = `${piece[0] === "w" ? "white" : "black"} ${typeNames[piece[1]]} lfs-move-preview-piece`;
        if (!element.classList.contains(typeNames[piece[1]])) element.className = className;
        const dragSquare = session.dragPreview?.to ?? (pending?.board === session.board ? pending.source : null);
        element.classList.toggle("lfs-move-preview-candidate-piece", dragSquare?.row === row && dragSquare.col === col);
        const key = boardLogic.squareKey({ row, col });
        if (element.dataset.key !== key) element.dataset.key = key;
        if (session.replay && element.style.left) {
          // Keep the original layout box fixed. CSS interpolates the offset,
          // including a second move of the same piece during an overlap.
          const dx = screen.col * 100 - parseFloat(element.style.left) * 8;
          const dy = screen.row * 100 - parseFloat(element.style.top) * 8;
          if (dx || dy || element.style.translate) element.style.translate = dx + "% " + dy + "%";
        } else {
          if (element.style.translate) element.style.removeProperty("translate");
          const left = screen.col * 12.5 + "%", top = screen.row * 12.5 + "%";
          if (element.style.left !== left) element.style.left = left;
          if (element.style.top !== top) element.style.top = top;
        }
      }
    }
    if (mover && victim) {
      const field = screenSquare({ row: capture.row, col: capture.to.col }, session.blackOrientation);
      const target = screenSquare(capture.to, session.blackOrientation);
      let start;
      if (manual) {
        const source = screenSquare(capture.from, session.blackOrientation);
        const dest = capture.reverse ? source : target;
        start = capture.reverse ? [target.col, target.row] : [source.col, source.row];
        if (origin?.width && origin.height) {
          const bounds = overlay.getBoundingClientRect();
          start = [(origin.left - bounds.left) / origin.width, (origin.top - bounds.top) / origin.height];
        }
        const x = start[0] - dest.col, y = start[1] - dest.row;
        const motion = session.stepMotion = mover.animate([
          { translate: x * 100 + "% " + y * 100 + "%" }, { translate: "0% 0%" }
        ], { duration: capture.ms, easing: "ease-in-out" });
        motion.onfinish = () => { if (session.stepMotion === motion) session.stepMotion = null; };
      }
      globalThis.LichessCaptureAnimation.start(overlay, mover, victim, settings, capture.ms,
        capture.reverse, field.col, field.row, 0, target.row - field.row, start);
    }
    for (const element of pieces.values()) element.remove();
    const baseKey = `${boardLogic.getPlacement(state)} ${state.turn}`;
    if (overlay.dataset.position !== baseKey) overlay.dataset.position = baseKey;
    previewMaterial(session, baseKey);
    const turn = state.turn === "w" ? "white" : "black";
    if (session.board.dataset.lfsMovePreviewTurn !== turn) session.board.dataset.lfsMovePreviewTurn = turn;
    if (!session.board.hasAttribute("data-lfs-move-preview-active")) session.board.dataset.lfsMovePreviewActive = "";
    if (!overlay.isConnected) {
      alignPreviewLayer(overlay, session.bounds);
      session.wrapper.insertBefore(overlay, session.mixOverlay?.parentElement === session.wrapper ? session.mixOverlay : null);
    }
    ensurePreviewMix(session);
    syncPlayButton(session);
    if (!session.provisional && !pending && !pendingPromotion) syncSnapshotPanel(session);
    document.dispatchEvent(new CustomEvent("lfs-hover-preview-change", { detail: overlay }));
  }

  // Keep the tint in the same stacking order while switching between idle,
  // locked and dragging. Reuse the same layer when the Zen board slides.
  let idleMix = null;
  function syncIdleMix(board, previous) {
    if (active || !isPreviewEnabled()) board = null;
    const wrapper = board && getWrapper(board);
    if (idleMix && (idleMix.board !== board || idleMix.wrapper !== wrapper)) {
      idleMix.observer.disconnect();
      idleMix.mixOverlay.remove();
      idleMix = null;
    }
    if (previous && previous.wrapper !== wrapper) previous.mixOverlay?.remove();
    if (!wrapper) {
      if (!active) clearIdleOrigin();
      return;
    }
    if (!idleMix) {
      const observer = new ResizeObserver(() => {
        if (idleMix?.board !== board) return;
        if (!board.isConnected || getWrapper(board) !== wrapper) {
          syncModeButton();
          return;
        }
        idleMix.bounds = measureLayers(board, wrapper);
        alignPreviewLayer(idleMix.mixOverlay, idleMix.bounds);
        syncIdleOrigin();
      });
      idleMix = { board, wrapper, observer, mixOverlay: previous?.wrapper === wrapper ? previous.mixOverlay : null };
      observer.observe(board);
      observer.observe(wrapper);
    }
    idleMix.bounds = measureLayers(board, wrapper);
    ensurePreviewMix(idleMix);
    syncIdleOrigin();
  }

  function showTint(layer, visible) {
    if (visible && !layer.id) layer.id = "lfs-move-preview-mix";
    else if (!visible && layer.id) layer.removeAttribute("id");
  }

  function syncTintVisibility(session) {
    const closing = session.replay?.closing && settings.movePreviewTintBackground &&
      document.documentElement.hasAttribute("data-lfs-zen-mode");
    showTint(session.mixOverlay, locked || (session === active && !closing));
  }

  function ensurePreviewMix(session) {
    if (!session.mixOverlay) {
      session.mixOverlay = document.createElement("div");
      session.mixOverlay.className = "lfs-preview-tint";
      session.mixOverlay.setAttribute("aria-hidden", "true");
    }
    const background = settings.movePreviewTintBackground;
    syncTintVisibility(session);
    session.mixOverlay.style.setProperty("--lfs-preview-fade", settings.zenPreviewFadeMs + "ms");
    session.mixOverlay.toggleAttribute("data-background", background);
    session.mixOverlay.style.color = settings.movePreviewBackgroundColor;
    session.mixOverlay.style.backgroundColor = background ? "transparent" : settings.movePreviewMixColor;
    session.mixOverlay.style.opacity = String((background ? settings.movePreviewBackgroundPercent : settings.movePreviewMixPercent) / 100);
    alignPreviewLayer(session.mixOverlay, session.bounds);
    if (session.wrapper.lastElementChild !== session.mixOverlay) session.wrapper.append(session.mixOverlay);
  }

  function stopObservers() {
    mutationObserver?.disconnect();
    orientationObserver?.disconnect();
    documentObserver?.disconnect();
    resizeObserver?.disconnect();
    resizeObserver = null;
    mutationObserver = null;
    orientationObserver = null;
    documentObserver = null;
  }

  function restore() {
    const session = active;
    active = null;
    clearDragVisual(pending);
    pending = null;
    cancelPromotion();
    if (!session) return;
    clearTimeout(session.gapTimer);
    stopReplay(session);
    session.stepMotion?.cancel();
    if (session.overlay) globalThis.LichessCaptureAnimation?.clear(session.overlay);
    stopObservers();
    restoreMaterial(session);
    session.overlay?.remove();
    session.diagramObserver?.disconnect();
    if (session.diagramFrame) cancelAnimationFrame(session.diagramFrame);
    session.snapshotPanel?.remove();
    session.playButton?.remove();
    if (session.snapshotPanel) document.dispatchEvent(new CustomEvent("lfs-preview-panel", { detail: false }));
    session.board.removeAttribute("data-lfs-move-preview-active");
    session.board.removeAttribute("data-lfs-move-preview-turn");
    syncIdleMix(isPreviewEnabled() ? getCurrentMainBoard() : null, session);
    if (!locked && session.placed) syncZenPreview(session.board);
    document.dispatchEvent(new CustomEvent("lfs-hover-preview-change", { detail: session.board }));
  }

  function getCurrentMainBoard() {
    const visible = board => board.isConnected && board.id !== previewBoardId && board.id !== "lfs-pv-preview"
      && !board.hasAttribute("data-lfs-puzzle-buffer") && board.closest(".is2d") && board.getBoundingClientRect().width > 0;
    const first = document.querySelector(baseBoardSelector);
    if (!first || visible(first)) return first;
    return [...document.querySelectorAll(baseBoardSelector)].find(visible) ?? null;
  }

  function isRelevantPositionMutation(record, board) {
    if (record.type === "childList") {
      if (record.target !== board) return false;
      return [...record.addedNodes, ...record.removedNodes].some(node =>
        node.nodeType === Node.ELEMENT_NODE && (node.matches("piece") || node.querySelector("piece")));
    }
    const target = record.target;
    if (record.attributeName === "style") {
      return target.matches("piece") && !target.matches("piece.anim, piece.dragging, piece.ghost, piece.fading");
    }
    if (record.attributeName === "data-key" || record.attributeName === "data-lfs-move-key") return target.matches("piece");
    if (record.attributeName !== "class") return false;
    if (target === board) {
      const oldTurn = (record.oldValue ?? "").match(/(?:^|\s)turn-(?:white|black)(?:\s|$)/)?.[0] ?? "";
      const newTurn = [...target.classList].find(name => name === "turn-white" || name === "turn-black") ?? "";
      return oldTurn.trim() !== newTurn;
    }
    if (target.matches("piece")) {
      const transient = new Set(["anim", "dragging", "ghost", "fading", "lfs-move-preview-drag-source"]);
      const stableClasses = value => (value ?? "").split(/\s+/).filter(name => name && !transient.has(name)).sort().join(" ");
      if (stableClasses(record.oldValue) !== stableClasses(target.className)) return true;
      const oldClasses = new Set((record.oldValue ?? "").split(/\s+/));
      // Motion class additions are visual; removal triggers one final position check.
      return ["anim", "dragging", "ghost", "fading"].some(name => oldClasses.has(name) && !target.classList.contains(name));
    }
    if (target.matches("square")) {
      const hadLastMove = (record.oldValue ?? "").split(/\s+/).includes("last-move");
      return hadLastMove !== target.classList.contains("last-move");
    }
    return false;
  }

  function monitorSession(session) {
    stopObservers();
    mutationObserver = new MutationObserver(records => {
      if (active !== session) return;
      if (!records.some(record => isRelevantPositionMutation(record, session.board))) return;
      if (!session.board.isConnected || !session.wrapper.isConnected || getCurrentMainBoard() !== session.board) {
        restore();
        return;
      }
      const current = parsePiecePosition(session.board);
      const lastMove = current ? readLastMove(session.board, current.position, current.blackOrientation) : null;
      const turn = current ? getTurn(session.board, current.position, lastMove) ?? session.baseState.turn : null;
      const moveKey = move => move ? `${move.from.row},${move.from.col}:${move.to.row},${move.to.col}` : "";
      if (!current || JSON.stringify(current.position) !== JSON.stringify(session.baseState.board)
        || turn !== session.baseState.turn || moveKey(lastMove) !== moveKey(session.baseState.lastMove)) restore();
    });
    mutationObserver.observe(session.board, {
      subtree: true, childList: true, attributes: true,
      attributeFilter: ["class", "data-key", "data-lfs-move-key", "style"], attributeOldValue: true
    });
    const wrapper = getWrapper(session.board);
    orientationObserver = new MutationObserver(() => {
      if (active !== session) return;
      alignSessionLayers(session);
      render(session);
    });
    orientationObserver.observe(wrapper, { attributes: true, attributeFilter: ["class"] });
    resizeObserver = new ResizeObserver(() => alignSessionLayers(session));
    resizeObserver.observe(session.board);
    resizeObserver.observe(wrapper);
    documentObserver = new MutationObserver(records => {
      if (active !== session) return;
      if (!session.board.isConnected || !session.wrapper.isConnected || getWrapper(session.board) !== session.wrapper) {
        restore();
        return;
      }
      // The board observer owns piece changes. Only another real board can
      // supersede this connected board when the page mounts siblings.
      const newBoard = records.some(record => !session.board.contains(record.target) && !session.overlay?.contains(record.target)
        && [...record.addedNodes].some(node => node.nodeType === Node.ELEMENT_NODE && node !== session.overlay
          && node.id !== "lfs-pv-preview" && (node.matches(baseBoardSelector) || node.querySelector(baseBoardSelector))));
      if (newBoard && getCurrentMainBoard() !== session.board) restore();
    });
    documentObserver.observe(document.documentElement, { childList: true, subtree: true });
  }

  // Only moves and tree edges survive a preview. The session owns all DOM
  // nodes, board arrays, observers and animations, never the archive.
  const snapshotGames = new Map();
  let localPosition = null, loaded = false;
  const changedDuringLoad = new Set();

  // Spectator rounds can end while the preview is closed. Observe only a
  // round with saved positions and stop as soon as the result arrives.
  let watchedRound;
  function watchRound() {
    if (watchedRound && !watchedRound.round.isConnected) unwatchRound(watchedRound.game);
    if (watchedRound || localPosition || !snapshotGames.size) return;
    const game = gameKey();
    if (!game.startsWith("game:") || !snapshotGames.has(game)) return;
    const round = document.querySelector(".round__app");
    const result = ".result-wrap, .follow-up .new-opponent";
    if (!round || round.querySelector(result)) return;
    const observer = new MutationObserver(records => {
      for (const record of records) {
        if (!record.addedNodes.length || record.target.closest(".main-board")) continue;
        if (round.querySelector(result)) endGame(game);
        break;
      }
    });
    watchedRound = { game, observer, round };
    observer.observe(round, { childList: true, subtree: true });
  }

  function unwatchRound(game) {
    if (watchedRound?.game !== game) return;
    watchedRound.observer.disconnect();
    watchedRound = null;
  }

  function gameKey() {
    if (localPosition) return localPosition.game;
    const id = mainFenInfo?.identity?.split(":", 1)[0] || pageGameId;
    const route = location.pathname.match(/^\/(?:game\/)?(\w{8})(?:\w{4}|[wb])?(?:\/(?:white|black))?\/?$/);
    return id && id !== "synthetic" ? "game:" + id : route ? "game:" + route[1] : "page:" + location.pathname;
  }

  function positionKey(state) {
    return JSON.stringify([analysisMode, localPosition?.node ?? state.identity, state.fullmove,
      boardLogic.getPlacement(state), state.turn, [...state.castling].sort().join(""),
      state.enPassant && boardLogic.squareKey(state.enPassant)]);
  }

  function archiveRequest(action, data = {}) {
    if (!globalThis.chrome?.runtime?.id || !chrome.runtime.sendMessage) return Promise.resolve(null);
    return chrome.runtime.sendMessage({ type: "lfs-preview-archive", action, ...data }).catch(error => {
      console.warn("Snapshot-Sitzung nicht verfügbar", error);
      return null;
    });
  }

  function saveSnapshots(session) {
    const { game, position } = session;
    const nodes = [], slots = [], ids = new Map([[session.baseState, 0]]);
    // A shared prefix is encoded once, including any promotion choice.
    const stack = session.snapshotBase.children.slice().reverse();
    while (stack.length) {
      const line = stack.pop();
      const key = line.tile.dataset.slot;
      for (let i = line.children.length - 1; i >= 0; i--) stack.push(line.children[i]);
      let fork = line.index;
      while (fork > 0 && !ids.has(line.states[fork])) fork--;
      for (let i = fork + 1; i <= line.index; i++) {
        const { from, to } = line.moves[i - 1];
        const role = line.states[i].board[to.row][to.col][1];
        const promotion = line.states[i - 1].board[from.row][from.col][1] === "P" && role !== "P" ? role : "";
        ids.set(line.states[i], nodes.push([ids.get(line.states[i - 1]), boardLogic.squareKey(from) + boardLogic.squareKey(to) + promotion]));
      }
      slots.push([key, ids.get(line.states[line.index]), line.parent.tile.dataset.slot ?? null]);
    }
    const value = slots.length ? { nodes, slots } : null;
    const positions = snapshotGames.get(game) ?? new Map();
    if (value) positions.set(position, value);
    else positions.delete(position);
    if (positions.size) {
      snapshotGames.set(game, positions);
      watchRound();
    } else {
      snapshotGames.delete(game);
      unwatchRound(game);
    }
    if (!loaded) changedDuringLoad.add(JSON.stringify([game, position]));
    void archiveRequest("put", { game, position, value });
  }

  function addSnapshot(session, key, line, parent, deferDiagram = false) {
    session.snapshots.set(key, line);
    session.snapshotByState.set(line.states[line.index], line);
    line.tile = createSnapshotTile(session, key, line, deferDiagram);
    line.parent = parent;
    // A snapshot saved after stepping back splits an existing edge. Keep
    // sibling order, and move only strict continuations of this exact ply.
    const state = line.states[line.index];
    const continues = child => child.index > line.index && child.states[line.index] === state;
    const first = parent.children.findIndex(continues);
    if (first < 0) parent.children.push(line);
    else {
      line.children = parent.children.filter(continues);
      for (const child of line.children) child.parent = line;
      parent.children = parent.children.filter(child => child.parent === parent);
      parent.children.splice(first, 0, line);
    }
    session.snapshotList.append(line.tile);
  }

  function readSnapshots(session) {
    const saved = snapshotGames.get(session.game)?.get(session.position);
    if (!saved) return;
    // Replay each edge just once. Reference identity is used by fork
    // detection and the highlight of the nearest saved ancestor.
    const tree = [{ state: session.baseState, pieceIds: session.pieceIdStates[0] }];
    for (const [parent, uci] of saved.nodes) {
      const prev = tree[parent];
      const from = boardLogic.parseSquare(uci.slice(0, 2)), to = boardLogic.parseSquare(uci.slice(2, 4));
      if (!prev || !from || !to || !prev.state.board[from.row][from.col]) return;
      const state = previewMove(prev.state, from, to, uci[4] ?? "Q");
      if (!state) return;
      const pieceIds = movePieceIds(prev.state, prev.pieceIds, from, to, analysisMode);
      tree.push({ state, pieceIds, prev, move: { from, to, pieceId: prev.pieceIds[from.row][from.col],
        color: prev.state.board[from.row][from.col][0], captured: prev.state.board[to.row][to.col] } });
    }
    // Opening a wide tree should cost only as much as its visible diagrams.
    // The tiles and edges have fixed geometry even before the pieces arrive.
    const deferDiagrams = session.snapshotPanel.dataset.side === "tree" && saved.slots.length > 4;
    if (deferDiagrams) {
      const pendingTiles = new Set();
      function drawTiles() {
        session.diagramFrame = 0;
        if (session !== active) return;
        // Spread the first paint over the quiet start of the fade. Wheel
        // navigation and opening without motion must show the tiles immediately.
        const sliding = pendingTiles.size > 3 && session.snapshotList.getAnimations().length;
        let budget = sliding ? 3 : Infinity;
        for (const tile of pendingTiles) {
          pendingTiles.delete(tile);
          session.diagramObserver.unobserve(tile);
          const line = session.snapshots.get(tile.dataset.slot);
          if (line?.tile !== tile || tile.firstChild) continue;
          tile.append(snapshotDiagram(line.states[line.index]));
          if (!--budget) break;
        }
        if (pendingTiles.size) session.diagramFrame = requestAnimationFrame(drawTiles);
      }
      session.diagramObserver = new IntersectionObserver(entries => {
        if (session !== active) return;
        for (const { target, isIntersecting } of entries) {
          if (isIntersecting) pendingTiles.add(target);
          else pendingTiles.delete(target);
        }
        if (!session.diagramFrame) drawTiles();
      }, { root: session.snapshotList, rootMargin: "32px" });
    }
    for (const [key, id, parentKey] of saved.slots) {
      const path = [];
      for (let node = tree[id]; node; node = node.prev) path.push(node);
      if (path.length < 2) continue;
      path.reverse();
      const line = { index: path.length - 1, children: [], states: path.map(node => node.state),
        pieceIdStates: path.map(node => node.pieceIds), moves: path.slice(1).map(node => node.move) };
      addSnapshot(session, key, line, session.snapshots.get(parentKey) ?? session.snapshotBase, deferDiagrams);
    }
    layoutSnapshotTree(session);
  }

  function reopenSnapshots(board = getCurrentMainBoard()) {
    if (!locked || active || pending || pendingPromotion || !board || !isPreviewEnabled()) return;
    const saved = snapshotGames.get(gameKey());
    if (!saved) return;
    const state = readBaseState(board);
    if (!state || !saved.has(positionKey(state))) return;
    const session = startSession(board, state);
    if (session) render(session);
  }

  function endGame(game = gameKey()) {
    unwatchRound(game);
    if (active?.game === game || ((pending || pendingPromotion) && game === gameKey())) restore();
    if (!loaded) changedDuringLoad.add(game);
    if (snapshotGames.delete(game) || !loaded) void archiveRequest("end", { game });
  }

  function setLocalPosition(game, node, play) {
    if (!game && !localPosition) return;
    if (game && localPosition?.game === game && localPosition.node === node) {
      localPosition.play = play;
      if (active) syncPlayButton(active);
      return;
    }
    if (active || pending || pendingPromotion) restore();
    const previous = localPosition?.game;
    localPosition = game ? { game, node, play } : null;
    if (previous?.startsWith("bot:") && previous !== game) endGame(previous);
    if (locked && snapshotGames.has(game)) requestAnimationFrame(() => reopenSnapshots());
  }

  function loadArchive() {
    void archiveRequest("get").then(games => {
      for (const [game, rows] of games ?? []) {
        if (changedDuringLoad.has(game)) continue;
        const positions = snapshotGames.get(game) ?? new Map();
        for (const [key, data] of rows) {
          if (!changedDuringLoad.has(JSON.stringify([game, key]))) positions.set(key, data);
        }
        if (positions.size) snapshotGames.set(game, positions);
      }
      loaded = true;
      changedDuringLoad.clear();
      watchRound();
      if (active?.snapshotPanel && !active.snapshots.size && !active.replay?.closing) {
        readSnapshots(active);
        syncSnapshotPanel(active);
      } else if (locked && settings && snapshotGames.size) reopenSnapshots();
    });
  }

  function startSession(board, baseState, bounds) {
    const wrapper = getWrapper(board);
    if (!wrapper) return null;
    const session = {
      board, wrapper, bounds: bounds ?? measureLayers(board, wrapper), baseState, states: [baseState], moves: [], index: 0,
      pieceIdStates: [createPieceIds(baseState.board)], snapshots: new Map(),
      blackOrientation: baseState.blackOrientation, game: gameKey(), position: positionKey(baseState),
      provisional: false, placed: false, dragPreview: null, dragPreviewKey: null,
      overlay: null, svg: null, wheelDelta: 0
    };
    active = session;
    if (idleMix?.board === board && idleMix.wrapper === wrapper) {
      idleMix.observer.disconnect();
      session.mixOverlay = idleMix.mixOverlay;
      idleMix = null;
    }
    syncIdleMix();
    monitorSession(session);
    return session;
  }

  function createPieceIds(board) {
    return board.map((rank, row) => rank.map((piece, col) => piece ? `${piece[0]}-${row}-${col}` : ""));
  }

  function movePieceIds(state, pieceIds, from, to, placement = false) {
    const next = pieceIds.map(rank => [...rank]);
    const piece = state.board[from.row][from.col];
    const pieceId = next[from.row][from.col];
    if (!pieceId) return next;
    if (!placement && piece[1] === "P" && state.enPassant?.row === to.row && state.enPassant.col === to.col
      && !state.board[to.row][to.col] && from.col !== to.col) next[from.row][to.col] = "";
    if (!placement && piece[1] === "K" && Math.abs(to.col - from.col) === 2) {
      const rookFrom = to.col > from.col ? 7 : 0;
      const rookTo = to.col > from.col ? 5 : 3;
      next[from.row][rookTo] = next[from.row][rookFrom];
      next[from.row][rookFrom] = "";
    }
    next[to.row][to.col] = pieceId;
    next[from.row][from.col] = "";
    return next;
  }

  function routesFromOrigin(session, state, pieceId, target, captured) {
    const ids = session.pieceIdStates[0];
    const row = ids.findIndex(rank => rank.includes(pieceId));
    if (row < 0) return null;
    const origin = { row, col: ids[row].indexOf(pieceId) };
    // Undo only this placement. Keep every other piece at its preview square,
    // including blockers and attackers. Restore the victim for pawn captures.
    const board = state.board.map(rank => [...rank]);
    const piece = board[target.row][target.col];
    board[target.row][target.col] = captured;
    board[origin.row][origin.col] = piece;
    return boardLogic.previewRoutes({ board }, origin, target);
  }

  function updateSessionDragPreview(drag, target) {
    const session = active;
    if (!session || session.board !== drag.board) return;
    const targetKey = target ? boardLogic.squareKey(target) : null;
    if (session.dragPreviewKey === targetKey) return;
    session.dragPreviewKey = targetKey;
    if (!target) {
      session.dragPreview = null;
      render(session);
      return;
    }
    const state = session.states[session.index];
    const pieceIds = session.pieceIdStates[session.index];
    const nextState = previewMove(state, drag.source, target);
    if (!nextState) {
      session.dragPreview = null;
      session.dragPreviewKey = null;
      render(session);
      return;
    }
    session.dragPreview = {
      from: drag.source,
      to: target,
      color: state.board[drag.source.row][drag.source.col][0],
      captured: state.board[target.row][target.col],
      pieceId: pieceIds[drag.source.row][drag.source.col],
      pieceIds: movePieceIds(state, pieceIds, drag.source, target, analysisMode),
      state: nextState
    };
    render(session);
  }

  function resetSessionDragPreview(drag) {
    const session = active;
    if (!session || session.board !== drag?.board) return;
    session.dragPreview = null;
    session.dragPreviewKey = null;
    if (session.provisional) restore();
    else render(session);
  }

  function getDragPreviewState(board) {
    const session = active;
    if (!session || session.overlay !== board) return null;
    const drag = pending?.board === session.board ? pending : null;
    const preview = session.dragPreview;
    const source = preview?.from ?? drag?.source;
    if (!source) return null;
    const state = session.states[session.index];
    return {
      position: preview?.state.board ?? state.board,
      source,
      target: preview?.to ?? source,
      color: state.board[source.row][source.col][0],
      pieceId: session.pieceIdStates[session.index][source.row][source.col],
      basePosition: state.board,
      blackOrientation: session.blackOrientation,
      legalTargets: drag?.targetSquares ?? null,
      legal: Boolean(preview),
      isHoverPreview: false,
      isDragging: Boolean(drag || preview)
    };
  }

  function makeMove(board, from, to, baseState, promotion = "Q") {
    const startsSession = !active || active.board !== board;
    const initial = startsSession ? (baseState ?? readBaseState(board)) : null;
    if (startsSession && !initial) return false;
    const state = startsSession ? initial : active.states[active.index];
    const currentPieceIds = startsSession ? createPieceIds(state.board) : active.pieceIdStates[active.index];
    const pieceId = currentPieceIds[from.row][from.col];
    const nextState = previewMove(state, from, to, promotion);
    if (!nextState) return false;
    const nextPieceIds = movePieceIds(state, currentPieceIds, from, to, analysisMode);
    if (startsSession) {
      restore();
      if (!startSession(board, initial)) return false;
    }
    const session = active;
    session.provisional = false;
    session.dragPreview = null;
    session.dragPreviewKey = null;
    session.moves.length = session.index;
    session.states.length = session.index + 1;
    session.pieceIdStates.length = session.index + 1;
    session.moves.push({ from, to, color: state.board[from.row][from.col][0], pieceId, captured: state.board[to.row][to.col] });
    session.states.push(nextState);
    session.pieceIdStates.push(nextPieceIds);
    session.index++;
    renderPlacedPosition(session);
    const capture = state.board[to.row][to.col] || (!analysisMode &&
      state.board[from.row][from.col][1] === "P" && from.col !== to.col);
    globalThis.LichessSoundCatalog?.emit(capture ? "previewcapture" : "previewmove");
    return true;
  }

  function stepBy(session, delta) {
    if (active !== session) return;
    const nextIndex = Math.max(0, Math.min(session.moves.length, session.index + delta));
    if (nextIndex === session.index && !session.hoverSnapshot && !pending?.waiting) return;
    if (pending?.waiting) {
      clearDragVisual(pending);
      pending = null;
      session.dragPreview = null;
      session.dragPreviewKey = null;
    }
    const ms = delta < 0 ? settings.boardFlipRewindPlyMs : settings.boardFlipReplayPlyMs;
    const capture = !session.hoverSnapshot && !session.replay && captureStep(session, session, nextIndex, ms);
    resetSnapshotHover(session);
    session.index = nextIndex;
    render(session, capture);
  }

  // Moves, positions and piece IDs are immutable per ply. Only the history
  // arrays are truncated in place when a new variation branches off.
  function copyPreviewLine({ moves, states, pieceIdStates, index }, end = index) {
    return {
      index: end, moves: moves.slice(0, end), states: states.slice(0, end + 1),
      pieceIdStates: pieceIdStates.slice(0, end + 1)
    };
  }

  // Control can save the displayed position before a second click confirms
  // the move. Keep the candidate and its turn together, leaving the working line intact.
  function copyVisibleLine(session) {
    const line = copyPreviewLine(visibleLine(session));
    if (session.dragPreview) {
      const { state, pieceIds, ...move } = session.dragPreview;
      line.moves.push(move);
      line.states.push(state);
      line.pieceIdStates.push(pieceIds);
      line.index++;
    }
    return line;
  }

  function markSnapshot(session, snapshot) {
    if (session.highlightedSnapshot === snapshot) return;
    session.highlightedSnapshot?.tile.removeAttribute("data-previewing");
    session.highlightedSnapshot = snapshot;
    snapshot?.tile.setAttribute("data-previewing", "");
  }

  function resetSnapshotHover(session) {
    stopReplay(session);
    session.hoverSnapshot = null;
    markSnapshot(session, null);
  }

  function clearSnapshotHover(session) {
    if (!session?.hoverSnapshot || active !== session) return;
    playPreview(session, session);
  }

  // A state object belongs to one exact ply of one variation. A transposition
  // on a different line must not connect the two branches.
  function snapshotAncestor(session, index, states = session.states) {
    for (let i = index; i > 0; i--) {
      const saved = session.snapshotByState.get(states[i]);
      if (saved) return saved;
    }
    return session.snapshotBase;
  }

  function snapshotForStep(session, direction) {
    const { snapshotByState, snapshotBase, hoverSnapshot } = session;
    const index = hoverSnapshot?.index ?? session.index;
    const otherBranch = hoverSnapshot && session.states[index] !== hoverSnapshot.states[index];
    const states = otherBranch ? hoverSnapshot.states : session.states;
    const current = hoverSnapshot ?? (index === 0 ? snapshotBase : snapshotByState.get(states[index]));
    if (direction < 0) {
      if (!current) return snapshotAncestor(session, index);
      // Keep the hovered continuation for the trip back down through a fork.
      if (otherBranch && current.parent) {
        Object.assign(session, copyPreviewLine(hoverSnapshot));
      }
      return current.parent;
    }

    // Follow the retained moves across shared ancestors. A fresh selection
    // without forward moves can only descend into its own subtree.
    for (let i = index + 1; i < states.length; i++) {
      const saved = snapshotByState.get(states[i]);
      if (saved) return saved;
    }
    if (index === states.length - 1) return current?.children[0];
  }

  function layoutSnapshotTree(session) {
    const root = session.snapshotBase;
    const order = session.snapshotOrder = [root];
    let columns = 0;
    // The first continuation shares its parent's row. Each sibling starts
    // below the entire previous subtree, leaving room for nested forks.
    let row = 1;
    function place(parent, column) {
      let previousRow;
      for (const child of parent.children) {
        order.push(child);
        const tile = child.tile;
        tile.style.gridColumn = column;
        tile.style.gridRow = row;
        columns = Math.max(columns, column);
        if (parent === root) delete tile.dataset.parent;
        else if (tile.dataset.parent !== parent.tile.dataset.slot) tile.dataset.parent = parent.tile.dataset.slot;
        const fork = column > 1 && previousRow !== undefined;
        tile.classList.toggle("lfs-snapshot-fork", fork);
        if (fork) tile.style.setProperty("--lfs-fork-rows", row - previousRow);
        previousRow = row;
        if (child.children.length) place(child, column + 1);
        else row++;
      }
    }
    place(root, 1);
    session.snapshotGrid = { columns, rows: row - 1 };
    session.treeLayout = null;
    fitSnapshots(session);
  }

  // Merge the outlines of sibling subtrees one level at a time. Two branches
  // only need a full tile's separation where both actually have descendants.
  // Coordinates are in tile pitches, independent of the current window size.
  function packSnapshotTree(order, origin) {
    // Pin each fork on the selected line to x=0. Only reorder the layout
    // copies, never the saved tree.
    const branch = new Map();
    for (let child = origin; child.parent; child = child.parent) branch.set(child.parent, child);
    const nodes = new Map();
    for (let i = order.length - 1; i >= 0; i--) {
      const line = order[i];
      const children = line.children.map(child => nodes.get(child));
      const node = { x: 0, depth: 0, children };
      nodes.set(line, node);
      if (children.length === 1) {
        // Store the deepest level first so extending long lines is constant time.
        node.levels = children[0].levels;
        children[0].levels = null;
        node.levels.push([0, 0]);
        continue;
      }
      const selected = nodes.get(branch.get(line));
      if (selected) {
        const index = children.indexOf(selected);
        // For an even fork use the nearer of the two middle lanes.
        const half = (children.length - 1) / 2;
        const middle = index < half ? Math.floor(half) : Math.ceil(half);
        children.splice(index, 1);
        children.splice(middle, 0, selected);
      }
      const levels = [];
      for (const child of children) {
        const shape = child.levels;
        child.levels = null;
        for (let j = 0; j < Math.min(shape.length, levels.length); j++) {
          child.x = Math.max(child.x, levels[j][1] + 1 - shape.at(-1 - j)[0]);
        }
        for (let j = 0; j < shape.length; j++) {
          const [left, right] = shape.at(-1 - j);
          if (levels[j]) levels[j][1] = right + child.x;
          else levels.push([left + child.x, right + child.x]);
        }
      }
      const center = selected?.x ?? (children.at(-1)?.x ?? 0) / 2;
      for (const child of children) child.x -= center;
      for (const bounds of levels) {
        bounds[0] -= center;
        bounds[1] -= center;
      }
      node.levels = levels.reverse();
      node.levels.push([0, 0]);
    }
    let radius = 0, depth = 0;
    for (const line of order) {
      const node = nodes.get(line);
      for (const child of node.children) {
        child.x += node.x;
        child.depth = node.depth + 1;
      }
      radius = Math.max(radius, Math.abs(node.x));
      depth = Math.max(depth, node.depth);
      node.levels = node.children = null;
    }
    return { nodes, radius, depth, origin, branch };
  }

  // Keep the list as the native scroller for trackpads, wheels and touch.
  // The wide, transparent hit target stays fixed in thickness during a drag.
  function createTreeGrip(session, vertical) {
    const { snapshotPanel: panel, snapshotList: list } = session;
    const grip = document.createElement("div");
    const axis = vertical ? "vertical" : "horizontal";
    const offset = vertical ? "scrollTop" : "scrollLeft";
    const pointer = vertical ? "clientY" : "clientX";
    grip.className = "lfs-tree-grip";
    grip.setAttribute("role", "scrollbar");
    grip.setAttribute("aria-label", vertical ? "Snapshot-Baum vertikal scrollen" : "Snapshot-Baum horizontal scrollen");
    grip.setAttribute("aria-controls", list.id);
    grip.setAttribute("aria-orientation", axis);
    grip.tabIndex = 0;
    let drag;
    let ratio = 1;
    grip.addEventListener("pointerdown", event => {
      if (event.button !== 0 || drag) return;
      stopEvent(event);
      grip.setPointerCapture(event.pointerId);
      list.scrollTo({ left: list.scrollLeft, top: list.scrollTop, behavior: "instant" });
      drag = { id: event.pointerId, start: event[pointer], scroll: list[offset], ratio };
      grip.toggleAttribute("data-dragging", true);
    });
    grip.addEventListener("pointermove", event => {
      if (event.pointerId === drag?.id) list[offset] = drag.scroll + (event[pointer] - drag.start) * drag.ratio;
    });
    grip.addEventListener("lostpointercapture", () => {
      drag = null;
      grip.removeAttribute("data-dragging");
    });
    grip.addEventListener("keydown", event => {
      const page = vertical ? list.clientHeight : list.clientWidth;
      const next = { Home: 0, End: list[vertical ? "scrollHeight" : "scrollWidth"],
        PageDown: list[offset] + page, PageUp: list[offset] - page,
        [vertical ? "ArrowDown" : "ArrowRight"]: list[offset] + 40,
        [vertical ? "ArrowUp" : "ArrowLeft"]: list[offset] - 40 }[event.key];
      if (next == null) return;
      stopEvent(event);
      list[offset] = next;
    });
    panel.insertBefore(grip, panel.lastElementChild);
    return {
      grip,
      sync() {
        const extent = vertical ? list.scrollHeight : list.scrollWidth;
        const size = vertical ? list.clientHeight : list.clientWidth;
        const range = extent - size;
        grip.hidden = range <= 1 || size <= 0;
        if (grip.hidden) return;
        const length = Math.min(size - 1, Math.max(32, size * size / extent));
        ratio = range / (size - length);
        const pos = list[offset];
        grip.style[vertical ? "height" : "width"] = length + "px";
        // The panel's entrance animation owns transform until the slide ends.
        grip.style.translate = vertical ? `0 ${pos / ratio}px` : `${pos / ratio}px 0`;
        grip.setAttribute("aria-valuenow", Math.round(100 * pos / range));
      }
    };
  }

  function syncTreeScroll(session) {
    alignTreeStem(session);
    const list = session.snapshotList;
    if (list.hasAttribute("data-wide")) session.treeGripX.sync();
    if (list.hasAttribute("data-tall")) session.treeGripY.sync();
  }

  // Only the shared connector needs to follow the scroll position.
  function alignTreeStem(session) {
    const { treeStem, snapshotList, treeLayout } = session;
    if (!treeStem) return;
    const x = snapshotList.scrollLeft + snapshotList.clientWidth / 2 - treeLayout.center;
    treeLayout.stemX = x;
    const { stemLeft, stemRight, stemY: y } = treeLayout;
    const path = `M${x} 0 V${y} M${Math.min(stemLeft, x)} ${y} H${Math.max(stemRight, x)}`;
    if (treeStem.getAttribute("d") !== path) {
      treeStem.setAttribute("d", path);
      if (session.treeProgress) syncTreeProgress(session);
    }
  }

  function fitSnapshotTree(session, origin = snapshotAncestor(session, session.index)) {
    const { snapshotPanel: panel, snapshotList: list, snapshotBase: root, snapshotRoom: room } = session;
    const order = session.snapshotOrder ?? [root];
    // Between saved plies, pin the complete interval under the root. Only
    // follow states on the working line, never a sibling at the same depth.
    if (session.snapshots.size && origin.index < session.index) {
      for (let i = session.index + 1; i < session.states.length; i++) {
        const next = session.snapshotByState.get(session.states[i]);
        if (next) {
          origin = next;
          break;
        }
      }
    }
    if (session.treeLayout?.origin !== origin) session.treeLayout = packSnapshotTree(order, origin);
    const layout = session.treeLayout;
    const { nodes, radius, depth } = layout;
    if (layout.width === room.width && layout.height === room.height && layout.limit === session.snapshotMaxWidth) {
      syncTreeProgress(session);
      return;
    }
    Object.assign(layout, { width: room.width, height: room.height, limit: session.snapshotMaxWidth });
    const span = 2 * radius;
    const fit = Math.floor(Math.min((room.width - 16 - span * 14) / (span + 1),
      (room.height - 8) / Math.max(1, depth) - 20));
    const size = Math.max(40, Math.min(session.snapshotMaxWidth, fit));
    const minWidth = size + span * (size + 14) + 16;
    const gap = Math.min(56, Math.max(36, size * .5));
    const stepY = Math.max(size + 20, Math.min(size + gap, (room.height - 8) / (depth || 1)));
    const height = Math.ceil(depth * stepY) + 8;
    // Leave matching space opposite a vertical scrollbar. On wide forks fit
    // an odd number of full columns with the selected one in the middle.
    const tall = height > room.height - (minWidth > room.width ? 14 : 0);
    const available = room.width - (tall ? 24 : 0);
    const wide = minWidth > available && span > 0;
    const columns = 1 + 2 * Math.max(0, Math.floor((available - size - 16) / (2 * (size + 14))));
    const stepX = Math.min(size * 1.75, wide ? Math.max(size + 14, available / columns)
      : (available - size - 16) / (span || 1));
    const width = wide ? Math.ceil(span * stepX + size + 16) : available;
    panel.style.setProperty("--lfs-snapshot-width", size + "px");
    list.toggleAttribute("data-overflow", tall || wide);
    list.toggleAttribute("data-tall", tall);
    list.toggleAttribute("data-wide", wide);
    if (wide) session.treeGripX ??= createTreeGrip(session, false);
    else if (session.treeGripX) session.treeGripX.grip.hidden = true;
    if (tall) session.treeGripY ??= createTreeGrip(session, true);
    else if (session.treeGripY) session.treeGripY.grip.hidden = true;
    if (!session.treeLines) {
      session.treeLines = document.createElementNS(svgNamespace, "svg");
      session.treeLines.setAttribute("class", "lfs-snapshot-lines");
      session.treeLines.setAttribute("aria-hidden", "true");
      list.prepend(session.treeLines);
    }
    const svg = session.treeLines;
    if (wide) {
      if (!session.treeStem) {
        session.treeStem = document.createElementNS(svgNamespace, "path");
        session.treeStem.classList.add("lfs-snapshot-stem");
        svg.prepend(session.treeStem);
      }
    } else {
      session.treeStem?.remove();
      session.treeStem = null;
    }
    // Animate relative to the center so adding columns on either side
    // cannot make the active line jump when the scroll range grows.
    layout.center = width / 2;
    layout.stemLeft = layout.stemRight = 0;
    layout.stemY = (stepY - size) / 2;
    list.style.setProperty("--lfs-tree-center", layout.center + "px");
    svg.setAttribute("width", width);
    svg.setAttribute("height", height);
    svg.setAttribute("viewBox", `${-layout.center} 0 ${width} ${height}`);
    for (const line of order) {
      const node = nodes.get(line);
      node.cx = node.x * stepX;
      node.bottom = node.depth * stepY;
      if (line === root) continue;
      const parent = nodes.get(line.parent);
      const top = node.top = node.bottom - size;
      const mid = (parent.bottom + top) / 2;
      if (line.parent === root) {
        layout.stemLeft = Math.min(layout.stemLeft, node.cx);
        layout.stemRight = Math.max(layout.stemRight, node.cx);
      }
      const path = session.treeStem && line.parent === root
        ? `M${node.cx} ${mid} V${top}`
        : `M${parent.cx} ${parent.bottom} C${parent.cx} ${mid} ${node.cx} ${mid} ${node.cx} ${top}`;
      if (!line.edge) {
        line.edge = document.createElementNS(svgNamespace, "path");
        svg.append(line.edge);
      }
      if (line.edge.getAttribute("d") !== path) line.edge.setAttribute("d", path);
      line.edge.toggleAttribute("data-current", layout.branch.get(line.parent) === line);
      line.tile.style.translate = `${node.cx - size / 2}px ${top}px`;
    }
    centerSnapshotBranch(session);
    syncTreeProgress(session);
  }

  // A zero-length dash with round caps is a dot. Normalizing the path length
  // lets the browser interpolate its position without measuring SVG geometry.
  function syncTreeProgress(session) {
    const { treeLayout, index } = session;
    const next = treeLayout.origin;
    const previous = next.parent;
    if (!previous || index <= previous.index || index >= next.index) {
      session.treeProgress?.remove();
      session.treeProgress = null;
      return;
    }
    const ratio = (index - previous.index) / (next.index - previous.index);
    let dot = session.treeProgress;
    if (!dot) {
      dot = session.treeProgress = createSvgElement("path", { class: "lfs-tree-progress", pathLength: 100 });
      session.treeLines.append(dot);
    }
    let path = next.edge.getAttribute("d");
    if (session.treeStem && previous === session.snapshotBase) {
      const node = treeLayout.nodes.get(next);
      path = `M${treeLayout.stemX} 0 V${treeLayout.stemY} H${node.cx} V${node.top}`;
    }
    if (dot.getAttribute("d") !== path) dot.setAttribute("d", path);
    dot.style.strokeDashoffset = String(-100 * ratio);
  }

  function centerSnapshotBranch(session) {
    const { snapshotList: list, treeLayout: layout } = session;
    if (!layout || !list.hasAttribute("data-overflow")) {
      session.treeScrollCenter = 0;
      return;
    }
    const node = layout.nodes.get(layout.origin);
    const left = Math.max(0, layout.center - list.clientWidth / 2);
    const top = node.depth ? Math.min(node.top - 4, Math.max(list.scrollTop, node.bottom + 4 - list.clientHeight)) : 0;
    const manual = session.treeScrollCenter > 0 && Math.abs(list.scrollLeft - session.treeScrollCenter) > 2;
    const smooth = manual && !settings.disableAnimations && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollTo({ left, top, behavior: smooth ? "smooth" : "instant" });
    session.treeScrollCenter = left;
    syncTreeScroll(session);
  }

  function deleteSnapshot(session, key, snapshot) {
    if (session !== active || session.replay?.closing || session.snapshots.get(key) !== snapshot) return;
    const { parent, children, tile, states, index } = snapshot;
    const fade = !settings.disableAnimations && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rect = fade && tile.getBoundingClientRect();
    session.snapshots.delete(key);
    if (session.snapshotByState.get(states[index]) === snapshot) {
      // Multiple slots can point to the exact same ply.
      const other = [...session.snapshots.values()].findLast(line => line.states[line.index] === states[index]);
      if (other) session.snapshotByState.set(states[index], other);
      else session.snapshotByState.delete(states[index]);
    }
    parent.children.splice(parent.children.indexOf(snapshot), 1, ...children);
    for (const child of children) child.parent = parent;
    snapshot.edge?.remove();
    session.diagramObserver?.unobserve(tile);
    tile.remove();
    saveSnapshots(session);
    layoutSnapshotTree(session);
    if (session.hoverSnapshot) clearSnapshotHover(session);
    else syncSnapshotPanel(session);
    if (fade) {
      // Take the old tile out of the grid and hit testing immediately.
      const panel = session.snapshotPanel, bounds = panel.getBoundingClientRect();
      delete tile.dataset.slot;
      delete tile.dataset.parent;
      tile.removeAttribute("aria-current");
      tile.setAttribute("aria-hidden", "true");
      tile.inert = true;
      Object.assign(tile.style, { position: "absolute", pointerEvents: "none", zIndex: "2", translate: "none",
        left: rect.left - bounds.left + "px", top: rect.top - bounds.top + "px", width: rect.width + "px" });
      panel.insertBefore(tile, panel.lastElementChild);
      const effect = tile.animate({ opacity: [1, 0], scale: [1, .84] }, { duration: 150, easing: "ease-out" });
      effect.oncancel = effect.onfinish = () => tile.remove();
    }
  }

  function useSnapshot(session, key) {
    if (active !== session || session.replay?.closing) return;
    const snapshot = session.snapshots.get(key);
    if (key === "+") {
      if (pendingPromotion || (pending && !pending.waiting)) return;
      const line = { ...copyVisibleLine(session), children: [] };
      if (!line.index) return;
      if (!session.snapshotPanel) createSnapshotPanel(session);
      session.provisional = false;
      let id = 1;
      while (session.snapshots.has(String(id))) id++;
      key = String(id);
      const parent = snapshotAncestor(session, line.index - 1, line.states);
      addSnapshot(session, key, line, parent);
      saveSnapshots(session);
      layoutSnapshotTree(session);
      syncSnapshotPanel(session);
      globalThis.LichessSoundCatalog?.emit("snapshotsave");
      return;
    }

    // Drop a selection or an unfinished move before changing the underlying line.
    resetSnapshotHover(session);
    clearDragVisual(pending);
    pending = null;
    clearPromotionChoice(pendingPromotion);
    pendingPromotion = null;
    session.dragPreview = null;
    session.dragPreviewKey = null;
    session.wheelDelta = 0;
    const index = snapshot?.index ?? 0;
    if (snapshot) session.snapshotByState.set(snapshot.states[index], snapshot);
    if (snapshot && session.states[index] !== snapshot.states[index]) {
      Object.assign(session, copyPreviewLine(snapshot));
    } else {
      // Keep forward wheel navigation when jumping along the same variation.
      session.index = index;
    }
    const reselected = (snapshot ?? session.snapshotBase) === session.snapshotOrigin;
    renderPlacedPosition(session);
    if (reselected && session.treeLayout) centerSnapshotBranch(session);
    globalThis.LichessSoundCatalog?.emit("snapshotload");
  }

  // A drag already owns a provisional session. Wait until the first legal
  // drop (or a saved line is loaded) so the target cannot move under the pointer.
  function renderPlacedPosition(session) {
    const entered = !session.placed && session.index > 0;
    if (entered) session.placed = true;
    render(session);
    if (entered && !locked) syncZenPreview(session.board);
  }

  function syncZenPreview(board) {
    if (!board?.isConnected || !document.documentElement.hasAttribute("data-lfs-zen-mode")) return;
    if (idleMix) syncIdleOrigin();
    // A snapshot saved with Ctrl during selection can already have a compact panel.
    if (active?.snapshotPanel && active.snapshotPanel.dataset.side !== "tree" && !active.replay?.closing) {
      alignSnapshotPanel(active, board.getBoundingClientRect());
    }
    board.dispatchEvent(new Event("lfs-preview-layout-change", { bubbles: true }));
  }

  function zenLayout(board, rect) {
    if (!locked && (active?.board !== board || !active.placed)) return null;
    if (!isPreviewEnabled() || !document.documentElement.hasAttribute("data-lfs-zen-mode") ||
        !board.matches(baseBoardSelector) || !board.closest("[data-lfs-zen-board]") || board.closest("[data-lfs-maia-task-board]")) return null;
    const viewport = window.visualViewport;
    const width = viewport?.width ?? innerWidth;
    const free = width - rect.width;
    const margin = Math.max(80, Math.min(148, Math.round(width * .08)));
    const travel = Math.max(0, free / 2 - margin);
    const shift = Math.min(travel, Math.round(travel * settings.zenPreviewShiftPercent / 100));
    const left = free / 2 + shift;
    // Keep an 8px gap on both sides of the 32px save button. The tree
    // stays centered unless the opposite margin is needed for a narrow window.
    const gap = 48;
    if (left < gap + 60 || rect.height < 180) return null;
    const outer = Math.min(gap, left - gap - 56);
    return { shift, gap, width: left - gap - outer, height: rect.height - 36 };
  }

  function alignTreePanel(panel, layout, bounds) {
    alignPreviewLayer(panel, bounds);
    if (panel.dataset.side !== "tree") panel.dataset.side = "tree";
    panel.style.setProperty("--lfs-snapshot-gap", layout.gap + "px");
    panel.style.setProperty("--lfs-snapshot-room", layout.width + "px");
  }

  // The lock can be on before a single move is played. Show its root without
  // cloning the live pieces or starting a preview session on the real board.
  let idleOrigin;
  function clearIdleOrigin() {
    idleOrigin?.remove();
    idleOrigin = null;
  }

  function syncIdleOrigin() {
    if (!idleMix || !locked || !document.documentElement.hasAttribute("data-lfs-zen-mode")) return clearIdleOrigin();
    const { board, wrapper, bounds, mixOverlay } = idleMix;
    const layout = zenLayout(board, board.getBoundingClientRect());
    if (!layout) return clearIdleOrigin();
    if (!idleOrigin) {
      idleOrigin = document.createElement("div");
      idleOrigin.id = "lfs-preview-snapshots";
      const button = createOriginButton();
      button.ariaCurrent = "true";
      button.tabIndex = -1;
      button.setAttribute("aria-disabled", "true");
      idleOrigin.append(button);
    }
    alignTreePanel(idleOrigin, layout, bounds);
    if (idleOrigin.parentElement !== wrapper) wrapper.insertBefore(idleOrigin, mixOverlay);
  }

  function alignSnapshotPanel(session, rect) {
    const panel = session.snapshotPanel;
    const width = settings.previewSnapshotWidthPx;
    session.snapshotMaxWidth = width;
    session.snapshotShift = settings.zenPreviewShiftPercent;
    session.snapshotZoom = settings.previewSnapshotHoverScale;
    const layout = zenLayout(session.board, rect);
    if (layout) {
      alignTreePanel(panel, layout, session.bounds);
      session.snapshotRoom = layout;
      fitSnapshots(session);
      return;
    }
    if (session.treeLines) {
      session.treeLines.remove();
      session.treeLines = null;
      session.treeStem = null;
      session.treeProgress = null;
      session.treeLayout = null;
      session.treeScrollCenter = 0;
      session.snapshotList.removeAttribute("data-tall");
      session.snapshotList.removeAttribute("data-wide");
      session.treeGripX?.grip.remove();
      session.treeGripY?.grip.remove();
      session.treeGripX = session.treeGripY = null;
      session.snapshotList.style.removeProperty("--lfs-tree-center");
      for (const line of session.snapshots.values()) {
        line.edge = null;
        line.tile.style.removeProperty("translate");
      }
    }
    alignPreviewLayer(panel, session.bounds);
    const gap = 32;
    const left = rect.left, right = innerWidth - rect.right, bottom = innerHeight - rect.bottom;
    const side = left >= width + gap ? "left" : right >= width + gap ? "right"
      : Math.max(left, right) > Math.max(rect.top, bottom) ? (left >= right ? "left" : "right")
      : rect.top > bottom ? "above" : "below";
    // Leave room for the play button without shifting the tiles on every undo.
    const distance = side === "below" && session.playButton ? 56 : gap;
    const horizontal = side === "above" || side === "below";
    const room = (side === "left" ? left : right) - gap;
    const height = (side === "above" ? rect.top : bottom) - distance;
    if (panel.dataset.side !== side) panel.dataset.side = side;
    // The start and add controls take 28 + 32 px plus two 6 px gaps.
    session.snapshotRoom = {
      width: Math.max(28, Math.floor(horizontal ? rect.width - 72 : room)),
      height: Math.max(28, Math.floor(horizontal ? height : rect.height - 72))
    };
    panel.style.setProperty("--lfs-snapshot-gap", distance + "px");
    panel.style.setProperty("--lfs-snapshot-room", session.snapshotRoom.width + "px");
    panel.style.setProperty("--lfs-snapshot-height", session.snapshotRoom.height + "px");
    fitSnapshots(session);
    revealSnapshotTile(session);
  }

  // Fit the whole grid from its row and column counts. Keep scrolling as a
  // fallback once another reduction would make the targets hard to hit.
  function fitSnapshots(session) {
    if (session.snapshotPanel.dataset.side === "tree") return fitSnapshotTree(session);
    const { width, height } = session.snapshotRoom;
    const { columns, rows } = session.snapshotGrid ?? { columns: 0, rows: 0 };
    const panel = session.snapshotPanel;
    const fit = (space, count, gap) => count ? Math.floor((space - (count - 1) * gap) / count) : Infinity;
    const branchGap = fit(width, columns, 16) < 48 ? 8 : 16;
    const rowGap = fit(height, rows, 6) < 48 ? 4 : 6;
    const size = Math.min(session.snapshotMaxWidth, fit(width, columns || 1, branchGap), fit(height, rows || 1, rowGap));
    panel.style.setProperty("--lfs-snapshot-width", Math.max(28, size) + "px");
    panel.style.setProperty("--lfs-branch-gap", branchGap + "px");
    panel.style.setProperty("--lfs-row-gap", rowGap + "px");
    session.snapshotList.toggleAttribute("data-overflow", size < 28);
    const hovered = session.snapshotList.querySelector("button[data-slot]:hover");
    if (hovered) positionSnapshotZoom(hovered);
  }

  // Only scroll the snapshot list, leaving the page and board in place.
  function revealSnapshotTile(session) {
    const tile = session.snapshotOrigin?.tile;
    if (!tile?.dataset.slot || !tile.isConnected) return;
    const list = tile.parentElement;
    const { offsetTop, offsetWidth, offsetHeight } = tile;
    // On the left of the board the RTL grid puts the scrollbar on the left.
    const left = tile.offsetLeft - list.clientLeft;
    list.scrollTop = Math.min(offsetTop, Math.max(list.scrollTop, offsetTop + offsetHeight - list.clientHeight));
    list.scrollLeft = Math.min(left, Math.max(list.scrollLeft, left + offsetWidth - list.clientWidth));
  }

  // The thumbnail uses the current piece set, but isn't a Chessground surface.
  // Keep the coordinates fixed and turn the whole diagram with the live board.
  function snapshotDiagram(state) {
    const diagram = document.createElement("span");
    diagram.className = "lfs-snapshot-board";
    diagram.setAttribute("aria-hidden", "true");
    globalThis.LichessThreatCoding?.prepareSnapshot?.(diagram, state.board);
    for (const [row, rank] of state.board.entries()) {
      for (const [col, piece] of rank.entries()) {
        if (!piece) continue;
        const figure = document.createElement("piece");
        figure.className = (piece[0] === "w" ? "white " : "black ") + typeNames[piece[1]];
        figure.dataset.key = boardLogic.squareKey({ row, col });
        figure.style.left = col * 12.5 + "%";
        figure.style.top = row * 12.5 + "%";
        diagram.append(figure);
      }
    }
    return diagram;
  }

  // Only the hovered tile needs a viewport correction. The button and the
  // grid never move, so growing the diagram cannot trigger another hover.
  function positionSnapshotZoom(button) {
    const rect = button.getBoundingClientRect();
    if (!rect.width) return;
    const list = button.parentElement;
    const clip = list.hasAttribute("data-overflow") || list.parentElement.dataset.side === "tree" ? list.getBoundingClientRect() : null;
    const zen = document.documentElement.hasAttribute("data-lfs-zen-mode");
    const right = clip?.right ?? innerWidth - (zen ? 48 : 0);
    const scale = Math.max(1, Math.min(settings.previewSnapshotHoverScale,
      (clip?.width ?? right) / rect.width, (clip?.height ?? innerHeight) / rect.height));
    const extra = rect.width * (scale - 1) / 2;
    const top = clip?.top ?? (!zen && rect.right + extra > innerWidth - 96 ? 50 : 0);
    const dx = Math.max(-extra, (clip?.left ?? 0) + extra - rect.left, Math.min(0, right - rect.right - extra));
    const dy = Math.min(extra, Math.max(top + extra - rect.top, Math.min(0, (clip?.bottom ?? innerHeight) - rect.bottom - extra)));
    button.style.setProperty("--lfs-snapshot-zoom", scale);
    button.style.setProperty("--lfs-zoom-offset", scale === 1 ? "0 0" : dx + "px " + dy + "px");
  }

  function createOriginButton() {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.base = "";
    button.setAttribute("aria-label", "Zur Ausgangsstellung der Vorschau");
    button.append(LichessIcons.create("snapshotStart", 16), LichessIcons.create("snapshotReturn", 19));
    return button;
  }

  function createSnapshotTile(session, key, snapshot, deferDiagram = false) {
    const button = key === "base" ? createOriginButton() : document.createElement("button");
    button.type = "button";
    const state = snapshot.states[snapshot.index];
    button.style.setProperty("--lfs-snapshot-turn", state.turn === "w" ? "var(--lfs-white-piece-color)" : "var(--lfs-black-piece-color)");
    if (key !== "base") {
      button.dataset.slot = key;
      button.setAttribute("aria-label", "Snapshot " + key + " wiederherstellen");
      button.setAttribute("aria-description", "Rechtsklick löscht diesen Snapshot und behält seine Fortsetzungen.");
      if (deferDiagram) session.diagramObserver.observe(button);
      else button.append(snapshotDiagram(state));
      button.addEventListener("pointerenter", () => positionSnapshotZoom(button));
      button.addEventListener("contextmenu", event => {
        stopEvent(event);
        deleteSnapshot(session, key, snapshot);
      });
    }
    button.addEventListener("click", event => {
      // Otherwise the next arrow key revives :focus-visible on the last
      // mouse selection, even after the working line has moved on.
      if (event.detail) button.blur();
      useSnapshot(session, key);
    });
    // Adding a branch can move another tile under a stationary pointer.
    // Only a pointer movement should switch the displayed variation.
    button.addEventListener("pointermove", event => {
      if (event.pointerType === "touch" || session !== active || session.replay?.closing || pending || pendingPromotion) return;
      if (session.hoverSnapshot === snapshot) return;
      playPreview(session, snapshot);
    });
    return button;
  }

  function createSnapshotPanel(session) {
    clearIdleOrigin();
    const panel = document.createElement("div");
    panel.id = "lfs-preview-snapshots";
    panel.setAttribute("role", "group");
    panel.setAttribute("aria-label", "Snapshots der Vorschau");
    panel.setAttribute("aria-keyshortcuts", "ArrowUp ArrowDown");
    panel.setAttribute("aria-description", "Pfeil hoch lädt den vorherigen Snapshot, Pfeil runter den nächsten.");
    // Bridge narrow gaps on the way to another tile. Resting over an empty
    // grid cell has the same effect as leaving the panel.
    panel.addEventListener("pointerover", event => {
      clearTimeout(session.gapTimer);
      if (session.hoverSnapshot && !event.target.closest("button")) {
        session.gapTimer = setTimeout(() => clearSnapshotHover(session), 120);
      }
    });
    panel.addEventListener("pointerleave", () => {
      clearTimeout(session.gapTimer);
      clearSnapshotHover(session);
    });
    const list = document.createElement("div");
    list.className = "lfs-snapshot-list";
    list.id = "lfs-snapshot-list";
    list.addEventListener("scroll", () => syncTreeScroll(session), { passive: true });
    list.addEventListener("wheel", event => {
      if (!session.treeStem || event.ctrlKey || event.shiftKey || event.deltaX || !event.deltaY ||
          list.scrollHeight > list.clientHeight) return;
      event.preventDefault();
      list.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 16 : 1);
    }, { passive: false });
    const add = document.createElement("button");
    add.type = "button";
    add.className = "lfs-snapshot-add";
    add.title = "Aktuelle Stellung als Snapshot speichern (Strg)";
    add.setAttribute("aria-keyshortcuts", "Control");
    add.setAttribute("aria-label", add.title);
    add.append(LichessIcons.create("plus", 18), LichessIcons.create("snapshotAdd", 17));
    add.addEventListener("pointerenter", () => clearSnapshotHover(session));
    add.addEventListener("click", () => useSnapshot(session, "+"));
    const base = { ...copyPreviewLine(session, 0), children: [] };
    base.tile = createSnapshotTile(session, "base", base);
    panel.append(base.tile, list, add);
    session.snapshotBase = base;
    session.snapshotByState = new WeakMap();
    session.snapshotPanel = panel;
    session.snapshotList = list;
    alignSnapshotPanel(session, session.board.getBoundingClientRect());
    session.wrapper.insertBefore(panel, session.mixOverlay);
    readSnapshots(session);
    document.dispatchEvent(new CustomEvent("lfs-preview-panel", { detail: true }));
  }

  function syncSnapshotPanel(session) {
    if (!session.snapshotPanel) createSnapshotPanel(session);
    const panel = session.snapshotPanel;
    if (panel.hidden !== Boolean(session.replay?.closing)) panel.hidden = Boolean(session.replay?.closing);
    if (panel.hidden) return;
    panel.style.setProperty("--lfs-snapshot-tint", settings.movePreviewTintBackground ? "transparent" :
      `color-mix(in srgb, ${settings.movePreviewMixColor} ${settings.movePreviewMixPercent}%, transparent)`);
    if (session.snapshotMaxWidth !== settings.previewSnapshotWidthPx ||
        session.snapshotShift !== settings.zenPreviewShiftPercent ||
        session.snapshotZoom !== settings.previewSnapshotHoverScale) {
      alignSnapshotPanel(session, session.board.getBoundingClientRect());
    }
    panel.lastElementChild.disabled = !session.index;
    const origin = snapshotAncestor(session, session.index);
    const changed = session.snapshotOrigin !== origin;
    if (changed) {
      if (session.snapshotOrigin) session.snapshotOrigin.tile.ariaCurrent = "false";
      session.snapshotOrigin = origin;
      origin.tile.ariaCurrent = "true";
    }
    if (panel.dataset.side === "tree") fitSnapshotTree(session, origin);
    else if (changed) revealSnapshotTile(session);
  }

  function isPreviewEnabled() {
    return settings?.enabled !== false && settings?.userArrowMode === "rightClickPreview";
  }

  function firstMove(session) {
    if (analysisMode || !session.index || session.provisional || session.hoverSnapshot ||
        session.replay || pending || pendingPromotion) return null;
    const { from, to, color } = session.moves[0];
    if (color !== session.baseState.turn) return null;
    const pawn = session.baseState.board[from.row][from.col][1] === "P";
    const role = session.states[1].board[to.row][to.col][1];
    return boardLogic.squareKey(from) + boardLogic.squareKey(to) + (pawn && role !== "P" ? role.toLowerCase() : "");
  }

  function requestMove(session, uci, commit = false) {
    const { board, baseState } = session;
    if (!board.isConnected || board.closest("[inert], [data-lfs-self-play-flipping], [data-lfs-maia-task]")) return false;
    if (localPosition) return localPosition.play?.(uci, commit);
    const detail = JSON.stringify({ uci, commit, placement: boardLogic.getPlacement(baseState),
      turn: baseState.turn, identity: baseState.identity });
    return !board.dispatchEvent(new CustomEvent("lfs-preview-move", { detail, bubbles: true, cancelable: true }));
  }

  function syncPlayButton(session) {
    const uci = firstMove(session);
    if (!uci || !requestMove(session, uci)) {
      if (session.playButton) session.playButton.hidden = true;
      return;
    }
    let button = session.playButton;
    if (!button) {
      button = session.playButton = document.createElement("button");
      button.id = "lfs-preview-play";
      button.type = "button";
      button.append(LichessIcons.create("confirmMove", 24));
      button.addEventListener("click", () => {
        const move = firstMove(session);
        if (active !== session || !move || button.hidden || button.dataset.uci !== move || !requestMove(session, move)) return;
        button.hidden = true;
        if (locked) toggleLock(session.board, move);
        else rewind(session, move);
      });
      alignPreviewLayer(button, session.bounds);
      session.wrapper.append(button);
      if (session.snapshotPanel?.dataset.side === "below") session.snapshotMaxWidth = null;
    }
    if (button.dataset.uci !== uci) {
      button.dataset.uci = uci;
      const promotion = ({ q: "=D", r: "=T", b: "=L", n: "=S" })[uci[4]] ?? "";
      button.ariaLabel = button.title = uci.slice(0, 2) + "–" + uci.slice(2, 4) + promotion + " spielen";
    }
    button.hidden = false;
  }

  async function finishConfirmedMove(session, replay, move) {
    // Even an instantaneous rewind can be followed by a Zen slide in
    // this same task. Keep the position observers alive until both land.
    await Promise.resolve();
    await globalThis.LichessZenLayout?.waitForSlide?.(session.board);
    if (settings.previewMovePauseMs > 0) {
      await new Promise(resolve => setTimeout(resolve, settings.previewMovePauseMs));
    }
    if (active !== session || session.replay !== replay) return;
    const current = readBaseState(session.board);
    const valid = isPreviewEnabled() && !document.hidden && current && getCurrentMainBoard() === session.board &&
      session.game === gameKey() && session.position === positionKey(current);
    stopReplay(session, true);
    restore();
    if (valid) requestMove(session, move, true);
  }

  let modeButton, lockButton;
  const lockKey = "lfs-preview-lock";
  let locked = sessionStorage.getItem(lockKey) === "1";
  function toggleLock(board, move) {
    locked = !locked;
    globalThis.LichessSoundCatalog?.emit(locked ? "previewon" : "previewoff");
    sessionStorage.setItem(lockKey, locked ? "1" : "0");
    if (locked && active?.replay?.closing) {
      stopReplay(active);
      render(active);
    } else if (!locked) {
      cancelPromotion();
      if (pending) {
        const drag = pending;
        pending = null;
        clearDragVisual(drag);
        resetSessionDragPreview(drag);
      }
    }
    if (locked && !active && snapshotGames.size) reopenSnapshots(board);
    if (!active && board && idleMix?.board === board && idleMix.wrapper === getWrapper(board)
      && idleMix.mixOverlay.parentElement === idleMix.wrapper && lockButton?.isConnected) {
      showTint(idleMix.mixOverlay, locked);
      lockButton.ariaPressed = String(locked);
    } else syncModeButton(board);
    if (!locked && active) rewind(active, move);
    else syncZenPreview(board);
  }

  function syncModeButton(board = isPreviewEnabled() ? getCurrentMainBoard() : null) {
    syncIdleMix(board);
    if (!isPreviewEnabled() || !board) {
      modeButton?.remove();
      lockButton?.remove();
      return;
    }
    if (!modeButton) {
      lockButton = document.createElement("button");
      lockButton.type = "button";
      lockButton.id = lockKey;
      lockButton.title = "Dauerhafte Vorschau (AltGr)";
      lockButton.setAttribute("aria-label", lockButton.title);
      lockButton.addEventListener("click", () => toggleLock(getCurrentMainBoard()));
      lockButton.append(LichessIcons.create("eye"));
      modeButton = document.createElement("button");
      modeButton.type = "button";
      modeButton.id = "lfs-preview-mode";
      modeButton.setAttribute("aria-keyshortcuts", "P");
      modeButton.addEventListener("click", toggleMode);
    }
    const mode = analysisMode ? "Wegeanalyse" : "Zugvorschau";
    if (modeButton.dataset.mode !== mode) {
      modeButton.dataset.mode = mode;
      modeButton.title = mode + " (P) - Modus wechseln";
      modeButton.setAttribute("aria-label", modeButton.title);
      modeButton.replaceChildren(LichessIcons.create(analysisMode ? "paths" : "preview"));
    }
    if (lockButton.ariaPressed !== String(locked)) lockButton.ariaPressed = String(locked);
    if (!modeButton.isConnected || !lockButton.isConnected) globalThis.LichessBoardOverlay.getIconMenu().prepend(modeButton, lockButton);
  }

  function toggleMode() {
    restore();
    analysisMode = !analysisMode;
    const notice = document.createElement("div");
    notice.setAttribute("role", "status");
    notice.style.cssText = "position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:99999;background:var(--c-bg-box,#262626);color:var(--c-font,#eee);padding:8px 14px;pointer-events:none";
    notice.textContent = analysisMode ? "P \u00b7 Wegeanalyse" : "P \u00b7 Zugvorschau";
    document.body.append(notice);
    setTimeout(() => notice.remove(), 1000);
    syncModeButton();
    if (locked && snapshotGames.size) reopenSnapshots();
  }

  let replayModule;

  function stopReplay(session, completed = false, retarget = false) {
    const replay = session.replay;
    if (!replay) return;
    endRapidSteps(session);
    session.replay = null;
    globalThis.LichessCaptureAnimation?.clear(session.overlay);
    cancelAnimationFrame(replay.frame);
    if (!completed) replay.stopSound?.();
    if (!retarget) {
      session.snapshotPanel?.removeAttribute("aria-busy");
      session.overlay.style.removeProperty("--lfs-replay-time");
    }
  }

  function rewind(session, move) {
    // Return the board while the moves rewind. restore() may run immediately
    // or at the end of the replay and must not restart this slide.
    session.placed = false;
    if (session.playButton) session.playButton.hidden = true;
    if (analysisMode || !session.index || session.replay?.closing || pending) restore();
    else {
      playPreview(session, null, move);
      if (session.replay?.closing) syncTintVisibility(session);
    }
    syncZenPreview(session.board);
  }

  // The target follows the pointer, while the cursor follows the plies.
  // A new hover starts at that cursor without changing the editable line.
  async function playPreview(session, snapshot, move) {
    const from = visibleLine(session);
    if (session.stepMotion) {
      session.stepMotion.cancel();
      session.stepMotion = null;
      globalThis.LichessCaptureAnimation?.clear(session.overlay);
    }
    // Returning from hover targets the editable cursor, even when it is
    // between saved positions or on a different branch.
    const returning = snapshot === session;
    const to = snapshot ?? session.snapshotBase;
    const requested = performance.now();
    const interval = snapshot && !returning && session.hoverSnapshot && (session.replay || session.fastHover)
      ? requested - session.hoverTime : Infinity;
    session.hoverTime = requested;
    session.fastHover = interval < 180;
    stopReplay(session, false, true);
    session.hoverSnapshot = returning ? null : snapshot;
    function finish() {
      if (!snapshot && move) return finishConfirmedMove(session, replay, move);
      stopReplay(session, true);
      if (!snapshot) return restore();
      markSnapshot(session, session.hoverSnapshot);
      render(session);
    }
    const replay = session.replay = { current: from, closing: !snapshot };
    if (!to || settings.disableAnimations || document.hidden ||
      matchMedia("(prefers-reduced-motion: reduce)").matches) return finish();
    if (snapshot && !session.snapshotPanel.hasAttribute("aria-busy")) session.snapshotPanel.setAttribute("aria-busy", "true");
    // Only the latest target gets a frame. Skip even the path calculation
    // while sweeping across tiles faster than a short ply can be seen.
    if (interval < 75 || from.states[from.index] === to.states[to.index]) {
      replay.frame = requestAnimationFrame(() => { if (session.replay === replay) finish(); });
      return;
    }
    if (!snapshot) session.snapshotPanel.hidden = true;
    function showStep({ line, index }, ms) {
      const { states, moves, pieceIdStates } = line;
      const capture = !replay.rapid && captureStep(replay.current, line, index, ms);
      replay.current = { states, moves, pieceIdStates, index };
      if (snapshot) markSnapshot(session, states[index] === to.states[to.index] ? session.hoverSnapshot : snapshotAncestor(session, index, states));
      if (replay.rapid) return renderRapidStep(session, line, index, ms);
      if (ms > 0) session.overlay.style.setProperty("--lfs-replay-time", ms + "ms");
      else session.overlay.style.removeProperty("--lfs-replay-time");
      render(session, capture);
    }
    try {
      replayModule ??= await import(chrome.runtime.getURL("board-flip.mjs"));
      if (session.replay !== replay) return;
      let start, steps, duration, index = 0;
      function tick(now) {
        if (session.replay !== replay) return;
        if (!steps) {
          const timing = snapshot ? replayModule.snapshotTiming(settings) : settings;
          const fast = session.fastHover;
          if (fast) timing.boardFlipReplayMaxMs = Math.min(150, timing.boardFlipReplayMaxMs || Infinity);
          steps = replayModule.previewReplaySchedule(timing, from, to, fast ? 8 : Infinity);
          duration = steps.at(-1)?.end;
          if (!duration) return finish();
          replay.rapid = !analysisMode && globalThis.LichessCaptureAnimation?.rapid(duration / steps.length);
          // Establish an instantaneous rewind before the first forward frame.
          while (steps[index].end === 0) index++;
          if (index) {
            showStep(steps[index - 1], 0);
            replay.frame = requestAnimationFrame(tick);
            return;
          }
        }
        if (start == null) {
          start = now;
          replay.stopSound = globalThis.LichessSoundCatalog?.playReplay?.(duration, start);
        }
        const elapsed = now - start;
        if (elapsed >= duration) return finish();
        if (index < steps.length && elapsed >= steps[index].start) {
          while (index + 1 < steps.length && elapsed >= steps[index + 1].start) index++;
          const step = steps[index++];
          showStep(step, Math.max(1, step.end - elapsed));
        }
        replay.frame = requestAnimationFrame(tick);
      }
      replay.frame = requestAnimationFrame(tick);
    } catch (error) {
      if (session.replay === replay) finish();
      console.warn("Preview replay unavailable", error);
    }
  }

  function getBoardFromEvent(event) {
    return event.target?.closest?.(baseBoardSelector) ?? null;
  }

  function stopEvent(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  document.addEventListener("pointerdown", event => {
    if (lockButton?.contains(event.target) || active?.snapshotPanel?.contains(event.target) ||
        active?.playButton?.contains(event.target)) return;
    clearSnapshotHover(active);
    if (pendingPromotion) {
      const choice = event.target?.closest?.("#lfs-move-promotion-choice [data-promotion]");
      if (event.button === 0 && choice) {
        stopEvent(event);
        completePromotion(choice.dataset.promotion);
        return;
      }
      if (event.button === 0 && getBoardFromEvent(event) === pendingPromotion.board) {
        stopEvent(event);
        cancelPromotion();
        if (active) restore();
        return;
      }
      if (event.button === 2) cancelPromotion();
    }
    const previewClick = event.button === 0 && (event.altKey || locked);
    if (event.button === 0 && !previewClick && active && getBoardFromEvent(event) === active.board) {
      stopEvent(event);
      rewind(active);
      return;
    }
    if (event.button === 0 && active && !active.snapshots.size && getBoardFromEvent(event) !== active.board) restore();
    if ((event.button !== 2 && !previewClick) || !isPreviewEnabled()) return;
    const board = getBoardFromEvent(event);
    if (!board || !getWrapper(board) || board.id === "lfs-pv-preview" || board.id === previewBoardId) return;
    if (active?.replay?.closing) restore();
    if (active?.replay && !active.hoverSnapshot) {
      stopReplay(active);
      render(active);
    }
    requestMainFen();
    stopEvent(event);
    if (active && active.board !== board) restore();
    const boardRect = board.getBoundingClientRect();
    let source = getSquareAtPoint(board, event.clientX, event.clientY, boardRect);
    if (pending?.waiting) {
      const selection = pending;
      const key = source && boardLogic.squareKey(source);
      const same = key === boardLogic.squareKey(selection.source);
      if (previewClick && board === selection.board && key && !same && (analysisMode || selection.legalTargets.has(key))) {
        if (selection.frame) cancelAnimationFrame(selection.frame);
        selection.frame = 0;
        selection.waiting = false;
        globalThis.LichessThreatCoding?.clearKnightHoverGap(selection);
        selection.secondClick = true;
        selection.pointerId = event.pointerId;
        updateDragVisual(selection, event.clientX, event.clientY);
        return;
      }
      pending = null;
      clearDragVisual(selection);
      resetSessionDragPreview(selection);
      if (previewClick && same && board === selection.board) return;
    }
    const state = active?.board === board ? active.states[active.index] : readBaseState(board, boardRect);
    // Only the live position can inherit Chessground's normal left-click selection.
    // Route the destination through the same drag/release path, including promotion.
    const selected = !active && previewClick && source && state && board.querySelector(":scope > square.selected");
    let secondClick = false;
    if (selected) {
      const origin = getPieceSquare(board, selected, state.blackOrientation, boardRect);
      const piece = origin && state.board[origin.row][origin.col];
      if (piece && (analysisMode || piece[0] === state.turn)
        && (origin.row !== source.row || origin.col !== source.col) && previewMove(state, origin, source, "Q")) {
        source = origin;
        secondClick = true;
      }
    }
    if (!source || !state?.board[source.row]?.[source.col] || (!analysisMode && state.board[source.row][source.col][0] !== state.turn)) {
      pending = null;
      return;
    }
    const legalTargets = new Set(analysisMode ? [] : boardLogic.getLegalMoves(state, source).map(move => boardLogic.squareKey(move)));
    const bounds = measureLayers(board, getWrapper(board), boardRect);
    pending = { board, source, state, legalTargets, secondClick, pointerId: event.pointerId, button: event.button };
    if (!active && (analysisMode || legalTargets.size)) {
      const session = startSession(board, state, bounds);
      if (session) session.provisional = true;
    }
    createDragVisual(pending, bounds, boardRect);
    updateDragVisual(pending, event.clientX, event.clientY, boardRect);
    if (active?.board === board && !active.dragPreview) render(active);
  }, true);

  document.addEventListener("pointermove", event => {
    if (pending?.waiting && event.pointerType === "mouse" && !event.buttons) {
      scheduleDragVisual(pending, event);
      return;
    }
    if (!pending || event.pointerId !== pending.pointerId) return;
    stopEvent(event);
    scheduleDragVisual(pending, event);
  }, true);

  document.addEventListener("pointerup", event => {
    if (!pending || event.button !== pending.button || event.pointerId !== pending.pointerId) return;
    stopEvent(event);
    const drag = pending;
    if (drag.frame) cancelAnimationFrame(drag.frame);
    drag.frame = 0;
    pending = null;
    updateDragVisual(drag, event.clientX, event.clientY);
    const { target, targetKey, board, source, state } = drag;
    const release = getSquareAtPoint(board, event.clientX, event.clientY);
    if (drag.button === 0 && !drag.secondClick && active?.board === board
      && (analysisMode || drag.legalTargets.size) && release?.row === source.row && release.col === source.col) {
      drag.waiting = true;
      drag.pointerId = null;
      pending = drag;
      const rect = board.getBoundingClientRect();
      const square = screenSquare(source, drag.blackOrientation);
      updateDragVisual(drag, rect.left + (square.col + 0.5) * rect.width / 8,
        rect.top + (square.row + 0.5) * rect.height / 8);
      return;
    }
    if (!target || !targetKey) {
      clearDragVisual(drag);
      resetSessionDragPreview(drag);
      return;
    }
    const piece = state.board[source.row][source.col];
    const promotionRow = piece[0] === "w" ? 0 : 7;
    if (!analysisMode && piece[1] === "P" && target.row === promotionRow) {
      const screen = screenSquare(target, getWrapper(board)?.classList.contains("orientation-black") ?? false);
      drawDragPiece(drag, { x: screen.col - drag.origin.col, y: screen.row - drag.origin.row });
      pendingPromotion = drag;
      showPromotionChoice(drag);
      return;
    }
    clearDragVisual(drag);
    if (!makeMove(board, source, target, state)) resetSessionDragPreview(drag);
  }, true);

  document.addEventListener("pointercancel", event => {
    if (!pending || event.pointerId !== pending.pointerId) return;
    const drag = pending;
    clearDragVisual(drag);
    pending = null;
    resetSessionDragPreview(drag);
  }, true);

  function snapshotSession() {
    return isPreviewEnabled() && (active?.snapshotPanel || active?.dragPreview) && !active.replay?.closing &&
      !pendingPromotion && (!pending || pending.waiting) ? active : null;
  }

  globalThis.LichessSnapshotShortcut(snapshotSession, () => useSnapshot(active, "+"));

  function handlePreviewShortcut(event) {
    if (event.isComposing || !isPreviewEnabled()) return false;
    const altGr = event.key === "AltGraph" || event.code === "AltRight" ||
      (event.key === "Alt" && event.location === 2);
    const plain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
    const key = event.key?.toLowerCase();
    const vertical = key === "arrowup" || key === "arrowdown";
    if (plain && active && (vertical || key === "arrowleft" || key === "arrowright") &&
        !event.target?.closest?.("select, input[type=range], input[type=radio], .lfs-tree-grip")) {
      // Consume both ends of the line too, so Self Play and Lichess stay put.
      if (!active.replay?.closing && !active.provisional && !pendingPromotion && (!pending || pending.waiting)) {
        active.wheelDelta = 0;
        if (!vertical) stepBy(active, key === "arrowleft" ? -1 : 1);
        else if (!active.snapshots.size) {
          if (active.index || pending?.waiting) useSnapshot(active, "base");
        } else {
          const next = snapshotForStep(active, key === "arrowup" ? -1 : 1);
          if (next) useSnapshot(active, next.tile.dataset.slot ?? "base");
        }
      }
      return true;
    }
    if (key === "control" && event.type === "lfs-maia-preview-shortcut" && snapshotSession()) {
      useSnapshot(active, "+");
      return true;
    }
    if (!altGr && !(plain && key === "p")) return false;
    const board = getCurrentMainBoard();
    if (!board) return false;
    if (!event.repeat) {
      if (altGr) toggleLock(board);
      else toggleMode();
    }
    return true;
  }

  // Capture before the page or a focused Chessground control consumes AltGr.
  window.addEventListener("keydown", event => {
    if (event.target?.isContentEditable || event.target?.closest?.(
      'textarea, [role=textbox], input:not([type=button],[type=submit],[type=checkbox],[type=radio],[type=range])')) return;
    if (handlePreviewShortcut(event)) stopEvent(event);
  }, true);

  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !event.repeat && active && !pendingPromotion) return restore();
    if (!pendingPromotion) return;
    const promotion = ({ q: "Q", r: "R", b: "B", n: "N" })[event.key.toLowerCase()];
    if (promotion) {
      stopEvent(event);
      completePromotion(promotion);
    } else if (event.key === "Escape") {
      stopEvent(event);
      cancelPromotion();
    }
  }, true);

  document.addEventListener("lfs-board-layout", () => {
    syncModeButton();
    if (active) alignSessionLayers(active);
  });

  const observeZen = () => new MutationObserver(() => {
    if (!locked && !active?.placed) return;
    if (idleMix || idleOrigin) syncIdleOrigin();
    if (active?.snapshotPanel) alignSessionLayers(active);
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-lfs-zen-mode"] });
  if (document.documentElement) observeZen();
  else document.addEventListener("DOMContentLoaded", observeZen, { once: true });

  window.addEventListener("resize", () => {
    if (active?.snapshotPanel) alignSnapshotPanel(active, active.board.getBoundingClientRect());
  });

  document.addEventListener("contextmenu", event => {
    if (!isPreviewEnabled() || !getBoardFromEvent(event)) return;
    stopEvent(event);
  }, true);

  document.addEventListener("wheel", event => {
    if (pending && getBoardFromEvent(event) === pending.board) {
      stopEvent(event);
      return;
    }
    if (pendingPromotion && getBoardFromEvent(event) === pendingPromotion.board) {
      stopEvent(event);
      return;
    }
    if (!active || !isPreviewEnabled() || getBoardFromEvent(event) !== active.board || (!event.altKey && !locked)) return;
    stopEvent(event);
    if (active.replay?.closing) return;
    active.wheelDelta += event.deltaY;
    // A single wheel event may cover multiple plies. Only the last one
    // can reach the screen before the browser paints again.
    const steps = Math.trunc(active.wheelDelta / 90);
    if (steps) {
      active.wheelDelta -= steps * 90;
      stepBy(active, steps);
    }
  }, { capture: true, passive: false });

  window.addEventListener("blur", () => {
    clearSnapshotHover(active);
    const drag = pending;
    clearDragVisual(drag);
    pending = null;
    if (drag) resetSessionDragPreview(drag);
  });
  window.addEventListener("hashchange", restore);
  window.addEventListener("popstate", restore);

  function update(nextSettings) {
    settings = nextSettings;
    globalThis.LichessCaptureAnimation?.update(settings);
    syncModeButton();
    if (pendingPromotion) cancelPromotion();
    if (!isPreviewEnabled()) {
      restore();
      return;
    }
    if (pending) {
      renderDragMoveOutline(pending);
      if (!analysisMode && pending.path) {
        if (settings.movePreviewLinesEnabled) pending.layer.querySelector(".lfs-move-preview-drag-paths").append(pending.path);
        else pending.path.remove();
      }
    }
    if (active) render(active);
    else if (locked && snapshotGames.size) reopenSnapshots();
  }

  loadArchive();
  globalThis.LichessMovePreview = {
    zenLayout,
    endGame,
    setLocalPosition,
    handlePreviewShortcut,
    syncBoard() {
      if (snapshotGames.size) watchRound();
      if (!active && isPreviewEnabled() && (!idleMix?.board.isConnected || getWrapper(idleMix.board) !== idleMix.wrapper)) {
        syncModeButton();
        if (locked && snapshotGames.size) reopenSnapshots();
      }
    },
    update,
    restore,
    isActive: () => Boolean(active),
    getOverlayBoard: board => active?.board === board ? active.overlay : null,
    getDragPreviewState,
    createVariationPathSvg
  };
})();
});
