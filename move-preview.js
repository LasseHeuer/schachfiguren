(globalThis.LichessFigurensetsWhenAllowed ?? (start => start()))(() => {
(() => {
  const previewBoardId = "lfs-move-preview";
  const baseBoardSelector = ".round__app .main-board cg-board, .analyse__board cg-board, .bot-game__board cg-board, .puzzle__board cg-board, .study__board cg-board";
  const pieceTypes = { pawn: "P", knight: "N", bishop: "B", rook: "R", queen: "Q", king: "K" };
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
  let pageDataFens = [];
  let pageVariantKey = "standard";
  let mainFenInfo = null;

  function getWrapper(board) {
    return board?.closest(".cg-wrap") ?? null;
  }

  function alignPreviewLayer(board, layer, boardRect = board.getBoundingClientRect()) {
    const parent = layer.offsetParent;
    if (!parent?.offsetWidth || !parent.offsetHeight || !parent.clientWidth || !parent.clientHeight) return;
    const rect = parent.getBoundingClientRect();
    const scaleX = rect.width / parent.offsetWidth;
    const scaleY = rect.height / parent.offsetHeight;
    if (!scaleX || !scaleY) return;
    const left = ((boardRect.left - rect.left) / scaleX - parent.clientLeft) / parent.clientWidth;
    const top = ((boardRect.top - rect.top) / scaleY - parent.clientTop) / parent.clientHeight;
    layer.style.setProperty("--lfs-preview-left", (left * 100) + "%");
    layer.style.setProperty("--lfs-preview-top", (top * 100) + "%");
    layer.style.setProperty("--lfs-preview-width", (boardRect.width / (scaleX * parent.clientWidth) * 100) + "%");
    layer.style.setProperty("--lfs-preview-height", (boardRect.height / (scaleY * parent.clientHeight) * 100) + "%");
  }

  function alignSessionLayers(session) {
    const rect = session.board.getBoundingClientRect();
    for (const layer of [session.overlay, session.mixOverlay, pending?.layer, pendingPromotion?.layer]) {
      if (layer) alignPreviewLayer(session.board, layer, rect);
    }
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

  function parsePiecePosition(board) {
    if (!board?.closest(".is2d")) return null;
    const position = Array.from({ length: 8 }, () => Array(8).fill(""));
    const blackOrientation = getWrapper(board)?.classList.contains("orientation-black") ?? false;
    const rect = board.getBoundingClientRect();
    let count = 0;
    for (const element of board.querySelectorAll(":scope > piece")) {
      if (element.classList.contains("ghost") || element.classList.contains("fading") || element.classList.contains("lfs-move-preview-piece")) continue;
      const color = element.classList.contains("white") ? "w" : element.classList.contains("black") ? "b" : null;
      const type = Object.keys(pieceTypes).find(name => element.classList.contains(name));
      const square = getPieceSquare(board, element, blackOrientation, rect);
      if (!color || !type || !square) return null;
      if (position[square.row][square.col]) return null;
      position[square.row][square.col] = color + pieceTypes[type];
      count++;
    }
    if (!count || position.flat().filter(piece => piece === "wK").length !== 1
      || position.flat().filter(piece => piece === "bK").length !== 1) return null;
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

  function readLastMove(board, position, blackOrientation) {
    const boardRect = board.getBoundingClientRect();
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

  function addFen(value, output) {
    if (typeof value !== "string" || !/^[pnbrqkPNBRQK1-8/]+\s+[wb]\s+[-KQkq]+\s+[-a-h][1-8]?\s+\d+\s+\d+/.test(value.trim())) return;
    const parsed = boardLogic.parseFen(value);
    if (parsed) output.push({ fen: value.trim(), state: parsed });
  }

  function readPageDataFens() {
    const script = document.getElementById("page-init-data");
    if (!script) return pageDataFens;
    const text = script?.textContent ?? "";
    if (text === pageDataText) return pageDataFens;
    pageDataText = text;
    pageDataFens = [];
    if (!text) return pageDataFens;
    try {
      const data = JSON.parse(text);
      pageVariantKey = data?.cfg?.data?.game?.variant?.key ?? data?.data?.game?.variant?.key
        ?? data?.game?.variant?.key ?? pageVariantKey;
      const collect = (value, depth = 0) => {
        if (!value || typeof value !== "object" || depth > 10) return;
        if (Array.isArray(value)) {
          for (const item of value) collect(item, depth + 1);
          return;
        }
        addFen(value.fen, pageDataFens);
        for (const [key, item] of Object.entries(value)) {
          if (key !== "fen") collect(item, depth + 1);
        }
      };
      collect(data);
    } catch {
      pageDataFens = [];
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
    const state = boardLogic.parseFen(event.data.fen);
    if (!state) return;
    mainFenInfo = {
      fen: event.data.fen,
      variant: typeof event.data.variant === "string" ? event.data.variant : null,
      identity: typeof event.data.identity === "string" ? event.data.identity : null
    };
    const rightsKey = value => `${[...value.castling].sort().join("")}|${value.enPassant ? `${value.enPassant.row},${value.enPassant.col}` : "-"}`;
    const stateChanged = base => (mainFenInfo.identity && base.identity !== mainFenInfo.identity)
      || boardLogic.getPlacement(state) !== boardLogic.getPlacement(base)
      || state.turn !== base.turn || rightsKey(state) !== rightsKey(base);
    if (active && stateChanged(active.baseState)) restore();
    if (pendingPromotion && !active && stateChanged(pendingPromotion.state)) cancelPromotion();
    if (pending) {
      const refreshed = readBaseState(pending.board);
      if (refreshed && boardLogic.getPlacement(refreshed) === boardLogic.getPlacement(pending.state)) pending.state = refreshed;
    }
  });

  function requestMainFen() {
    window.postMessage({ channel: "lfs-move-preview-state-request" }, location.origin);
  }

  function getFenCandidates(board) {
    const candidates = [];
    for (const element of [board, getWrapper(board), board.closest(".analyse__board, .round__app, .puzzle__board, .study__board")]) {
      addFen(element?.dataset?.fen, candidates);
    }
    for (const element of document.querySelectorAll(".analyse__moves [data-fen], .round__app [data-fen], .pv_box[data-fen]")) {
      addFen(element.dataset.fen, candidates);
    }
    for (const move of document.querySelectorAll(".analyse__moves [data-board], .pv-san[data-board]")) {
      addFen(move.dataset.board?.split("|")[0], candidates);
    }
    candidates.push(...readPageDataFens());
    return candidates;
  }

  function makeFallbackFen(position, turn, lastMove) {
    const placement = position.map(rank => {
      let empty = 0;
      let output = "";
      for (const piece of rank) {
        if (!piece) empty++;
        else {
          if (empty) output += empty;
          empty = 0;
          output += piece[0] === "w" ? piece[1] : piece[1].toLowerCase();
        }
      }
      return output + (empty || "");
    }).join("/");
    let ep = "-";
    if (lastMove?.doublePawn) {
      const row = (lastMove.from.row + lastMove.to.row) / 2;
      ep = boardLogic.squareKey({ row, col: lastMove.from.col });
    }
    return `${placement} ${turn} - ${ep} 0 1`;
  }

  function readBaseState(board) {
    const parsed = parsePiecePosition(board);
    if (!parsed) return null;
    const lastMove = readLastMove(board, parsed.position, parsed.blackOrientation);
    const displayedTurn = getTurn(board, parsed.position, lastMove);
    const placement = parsed.position.map(rank => {
      let empty = 0;
      let output = "";
      for (const piece of rank) {
        if (!piece) empty++;
        else {
          if (empty) output += empty;
          empty = 0;
          output += piece[0] === "w" ? piece[1] : piece[1].toLowerCase();
        }
      }
      return output + (empty || "");
    }).join("/");
    const mainState = mainFenInfo ? boardLogic.parseFen(mainFenInfo.fen) : null;
    const positionCandidates = getFenCandidates(board).filter(({ state }) => boardLogic.getPlacement(state) === placement);
    const candidateTurns = new Set(positionCandidates.map(({ state }) => state.turn));
    const turn = displayedTurn ?? (mainState && boardLogic.getPlacement(mainState) === placement
      ? mainState.turn
      : candidateTurns.size === 1 ? positionCandidates[0].state.turn : null);
    const mainMatches = mainState && boardLogic.getPlacement(mainState) === placement
      && (!displayedTurn || mainState.turn === displayedTurn);
    const candidates = positionCandidates.filter(({ state }) => state.turn === turn);
    const explicit = candidates.find(({ fen }) => [board, getWrapper(board)].some(element => element?.dataset?.fen === fen));
    let state = mainMatches ? mainState : explicit?.state ?? null;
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
    state ??= boardLogic.parseFen(makeFallbackFen(parsed.position, turn ?? "w", lastMove));
    if (!state || !["standard", "fromPosition"].includes(getVariantKey())) return null;
    return { ...state, board: parsed.position, blackOrientation: parsed.blackOrientation, lastMove,
      identity: mainMatches ? mainFenInfo.identity : null };
  }

  function getVariantKey() {
    if (mainFenInfo?.variant) return mainFenInfo.variant;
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

  function createDragVisual(drag) {
    const layer = document.createElement("div");
    layer.id = "lfs-move-preview-drag";
    layer.setAttribute("aria-hidden", "true");
    const pieceCode = drag.state.board[drag.source.row][drag.source.col];
    const blackOrientation = getWrapper(drag.board)?.classList.contains("orientation-black") ?? false;
    layer.dataset.lfsSelectedPieceColor = settings.moveDotsPlayerColor ? pieceCode[0] : "";
    for (const key of analysisMode ? [] : drag.legalTargets) {
      const target = boardLogic.parseSquare(key);
      const occupied = target && drag.state.board[target.row][target.col];
      addSquare(layer, target, `move-dest${occupied ? " oc" : ""}`, blackOrientation);
    }
    const piece = document.createElement("piece");
    piece.className = `${pieceCode[0] === "w" ? "white" : "black"} ${typeNames[pieceCode[1]]} lfs-move-preview-drag-piece`;
    const sourceBoard = active?.board === drag.board ? active.overlay ?? drag.board : drag.board;
    const boardRect = sourceBoard?.getBoundingClientRect() ?? drag.board.getBoundingClientRect();
    drag.sourceElement = [...(sourceBoard?.querySelectorAll(":scope > piece") ?? [])]
      .find(element => {
        const square = getPieceSquare(sourceBoard, element, blackOrientation, boardRect);
        return square?.row === drag.source.row && square?.col === drag.source.col;
      }) ?? null;
    drag.sourceElement?.classList.add("lfs-move-preview-drag-source");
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
    if (!analysisMode) svg.append(path);
    layer.append(svg, piece);
    drag.board.closest(".cg-wrap").append(layer);
    alignPreviewLayer(drag.board, layer);
    drag.layer = layer;
    drag.piece = piece;
    drag.path = path;
    drag.blackOrientation = blackOrientation;
    drag.outlineEntry = {};
    renderDragMoveOutline(drag);
    updateArrowPath(path, [drag.source, drag.source], blackOrientation);
    if (pieceCode[1] === "K") {
      globalThis.LichessKingMovementFields?.renderDragPreview(
        piece, drag.state.board, drag.source, blackOrientation);
    }
  }

  function renderDragMoveOutline(drag) {
    if (!drag?.layer) return;
    const piece = drag.piece;
    piece?.classList.add("ghost");
    globalThis.LichessSelectedPieceWedge?.renderMoveOutline(
      drag.layer, drag.outlineEntry, settings.moveDotsPlayerColor ? drag.state.board[drag.source.row][drag.source.col][0] : null,
      screenSquare(drag.source, drag.blackOrientation));
    piece?.classList.remove("ghost");
  }

  function dispatchPreviewPointerMove(drag, x, y) {
    const board = active?.board === drag.board ? active.overlay : null;
    if (!board) return;
    document.dispatchEvent(new CustomEvent("lfs-move-preview-pointermove", {
      detail: { board, clientX: x, clientY: y }
    }));
  }

  function positionDragPiece(drag, rect, x, y) {
    const piece = drag.piece;
    const left = x + "%", top = y + "%";
    if (drag.waiting && piece.style.left === left && piece.style.top === top) return;
    const animate = drag.waiting && !settings.disableAnimations &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches;
    let origin;
    if (animate) {
      // Sample the running animation before retargeting it.
      const style = getComputedStyle(piece);
      origin = { left: parseFloat(style.left) / rect.width * 100, top: parseFloat(style.top) / rect.height * 100 };
    }
    drag.hoverAnimation?.cancel();
    drag.hoverAnimation = null;
    piece.style.left = left;
    piece.style.top = top;
    if (!origin) return;
    const distance = Math.hypot(x - origin.left, y - origin.top) / 12.5;
    if (distance < 0.005) return;
    const base = settings.moveAnimationLichessSpeed ? 250 : settings.moveAnimationDuration;
    const duration = base * (1 + (settings.moveAnimationTimeDistance ? distance * settings.moveAnimationDistanceFactor : 0));
    if (duration <= 0) return;
    const [t1, v1, t2, v2] = settings.moveAnimationCurve;
    drag.hoverAnimation = piece.animate([
      { left: origin.left + "%", top: origin.top + "%" }, { left, top }
    ], { duration, easing: "cubic-bezier(" + [t1, v1 / -90, t2, v2 / -90].join(",") + ")" });
  }

  function updateDragVisual(drag, x, y) {
    const rect = drag.board.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const target = getSquareAtPoint(drag.board, x, y, rect);
    const targetKey = target && boardLogic.squareKey(target);
    const legal = targetKey && (analysisMode ? targetKey !== boardLogic.squareKey(drag.source) : drag.legalTargets.has(targetKey));
    const blackOrientation = getWrapper(drag.board)?.classList.contains("orientation-black") ?? false;
    if (drag.waiting) {
      const square = screenSquare(legal ? target : drag.source, blackOrientation);
      x = rect.left + (square.col + 0.5) * rect.width / 8;
      y = rect.top + (square.row + 0.5) * rect.height / 8;
    }
    const pointerX = (x - rect.left) / rect.width * 100;
    const pointerY = (y - rect.top) / rect.height * 100;
    positionDragPiece(drag, rect, pointerX, pointerY);
    const source = screenSquare(drag.source, blackOrientation);
    drag.path.setAttribute("d", `M ${source.col * 12.5 + 6.25} ${source.row * 12.5 + 6.25} L ${pointerX} ${pointerY}`);
    if (drag.targetKey === (legal ? targetKey : null)) {
      return;
    }
    drag.target = legal ? target : null;
    drag.targetKey = legal ? targetKey : null;
    const draggedPiece = drag.state.board[drag.source.row][drag.source.col];
    if (draggedPiece?.[1] === "K") {
      const previewState = legal ? previewMove(drag.state, drag.source, target) : drag.state;
      const blackOrientation = getWrapper(drag.board)?.classList.contains("orientation-black") ?? false;
      globalThis.LichessKingMovementFields?.renderDragPreview(
        drag.piece, previewState.board, legal ? target : drag.source, blackOrientation);
    }
    updateSessionDragPreview(drag, drag.target);
    dispatchPreviewPointerMove(drag, x, y);
  }

  function scheduleDragVisual(drag, x, y) {
    drag.clientX = x;
    drag.clientY = y;
    if (drag.frame) return;
    drag.frame = requestAnimationFrame(() => {
      drag.frame = 0;
      if (pending === drag) updateDragVisual(drag, drag.clientX, drag.clientY);
    });
  }

  function clearDragVisual(drag) {
    if (!drag) return;
    if (drag.frame) cancelAnimationFrame(drag.frame);
    drag.frame = 0;
    drag.sourceElement?.classList.remove("lfs-move-preview-drag-source");
    drag.hoverAnimation?.cancel();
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
    session.wrapper.append(overlay);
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

  function renderMoves(session, overlay, pieceIds, state) {
    const moves = session.moves.slice(0, session.index);
    const lastMove = session.dragPreview ?? session.moves[session.index - 1]
      ?? (session.index === 0 ? session.baseState.lastMove : null);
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
      for (const stop of stops) {
        const { key, pieceId, number, square, color, tint } = stop;
        const value = Number.isFinite(number) ? String(number) : "\u221e";
        const isTarget = pieceIds[square.row][square.col] === pieceId;
        let { x, y, radius } = stop;
        if (isTarget) {
          // Offset only the label, leaving the route aimed at the piece.
          const { row, col } = screenSquare(square, blackOrientation);
          const corner = row === 0 && col === 7;
          const inset = corner ? 3.45 : 1.95;
          x = (col + 1) * 12.5 - inset;
          y = row * 12.5 + inset;
          radius = corner ? 1.65 : 1.9;
        }
        const tone = !settings.monochromeBoard && (square.row + square.col) % 2 ? "dark" : "light";
        svg.append(createSvgElement("circle", {
          cx: x, cy: y, r: radius, fill: `var(--lfs-board-${tone}-active)`
        }));
        const label = createSvgElement("text", {
          x, y, "text-anchor": "middle", dy: "0.35em",
          fill: shade(color, tint),
          "font-size": radius * (value.length > 1 ? 1.26 : 1.64),
          "font-weight": 800, "font-family": "Arial, sans-serif",
          "data-route-piece": pieceId, "data-square": key, "data-route-step": value
        });
        if (isTarget) label.dataset.routeEnd = "";
        label.textContent = value;
        svg.append(label);
      }
      svg.style.setProperty("z-index", "4", "important");
      return;
    }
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
    if (lastMove && !session.rewinding) {
      addSquare(overlay, lastMove.from, "last-move", session.blackOrientation);
      addSquare(overlay, lastMove.to, "last-move", session.blackOrientation);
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
    restoreMaterial(session);
    if (!top || !bottom || [top, bottom].some(row => row.classList.contains("lfs-deployment-reserve"))) return;
    session.material = [top, bottom].map(element => ({ element, original: [...element.childNodes] }));
    boardLogic.renderMaterial(top, bottom, placement, session.blackOrientation);
    for (const entry of session.material) entry.preview = [...entry.element.childNodes];
  }

  function render(session) {
    if (active !== session || !session.board.isConnected || !session.wrapper.isConnected) return;
    const state = session.dragPreview?.state ?? session.states[session.index];
    const overlay = ensureOverlay(session);
    session.blackOrientation = getWrapper(session.board)?.classList.contains("orientation-black") ?? false;
    overlay.className = "cg-board";
    overlay.toggleAttribute("data-lfs-move-preview-dragging", pending?.board === session.board);
    // Keep pieces (and their king fields) connected across drag target changes.
    const pieces = new Map([...overlay.querySelectorAll(":scope > piece")]
      .map(piece => [piece.dataset.previewPieceId, piece]));
    for (const child of [...overlay.children]) {
      if (!child.matches("piece, [data-lfs-board-overlay]")) child.remove();
    }
    const pieceIds = session.dragPreview
      ? movePieceIds(session.states[session.index], session.pieceIdStates[session.index],
        session.dragPreview.from, session.dragPreview.to, analysisMode)
      : session.pieceIdStates[session.index];
    session.svg = createSvgElement("svg", { viewBox: "0 0 100 100", "aria-hidden": "true" });
    session.svg.classList.add("lfs-move-preview-paths");
    overlay.append(session.svg);
    renderMoves(session, overlay, pieceIds, state);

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
        const className = `${piece[0] === "w" ? "white" : "black"} ${typeNames[piece[1]]} lfs-move-preview-piece`;
        if (!element.classList.contains(typeNames[piece[1]])) element.className = className;
        const dragSquare = session.dragPreview?.to ?? (pending?.board === session.board ? pending.source : null);
        element.classList.toggle("lfs-move-preview-candidate-piece", dragSquare?.row === row && dragSquare.col === col);
        const key = boardLogic.squareKey({ row, col });
        if (element.dataset.key !== key) element.dataset.key = key;
        if (session.rewinding && element.style.left) {
          // Keep the original layout box fixed. CSS interpolates the offset,
          // including a second move of the same piece during an overlap.
          const dx = screen.col * 100 - parseFloat(element.style.left) * 8;
          const dy = screen.row * 100 - parseFloat(element.style.top) * 8;
          if (dx || dy || element.style.translate) element.style.translate = dx + "% " + dy + "%";
        } else {
          if (element.style.translate) element.style.removeProperty("translate");
          element.style.left = screen.col * 12.5 + "%";
          element.style.top = screen.row * 12.5 + "%";
        }
      }
    }
    for (const element of pieces.values()) element.remove();
    const baseKey = `${boardLogic.getPlacement(state)} ${state.turn}`;
    overlay.dataset.position = baseKey;
    previewMaterial(session, baseKey);
    session.board.dataset.lfsMovePreviewTurn = state.turn === "w" ? "white" : "black";
    if (!session.board.hasAttribute("data-lfs-move-preview-active")) session.board.dataset.lfsMovePreviewActive = "";
    ensurePreviewMix(session);
    alignSessionLayers(session);
    document.dispatchEvent(new CustomEvent("lfs-hover-preview-change", { detail: overlay }));
  }

  // The lock can be visible before a position or a move has been selected.
  let idleMix = null;
  function syncIdleMix() {
    const board = locked && !active && isPreviewEnabled() ? getCurrentMainBoard() : null;
    const wrapper = board && getWrapper(board);
    if (idleMix && (idleMix.board !== board || idleMix.wrapper !== wrapper)) {
      idleMix.observer.disconnect();
      idleMix.mixOverlay.remove();
      idleMix = null;
    }
    if (!wrapper) return;
    if (!idleMix) {
      const observer = new ResizeObserver(() => {
        if (idleMix?.board === board) alignPreviewLayer(board, idleMix.mixOverlay);
      });
      idleMix = { board, wrapper, observer };
      observer.observe(board);
      observer.observe(wrapper);
    }
    ensurePreviewMix(idleMix);
    alignPreviewLayer(board, idleMix.mixOverlay);
  }

  function ensurePreviewMix(session) {
    if (!session.mixOverlay) {
      session.mixOverlay = document.createElement("div");
      session.mixOverlay.id = "lfs-move-preview-mix";
      session.mixOverlay.setAttribute("aria-hidden", "true");
    }
    session.mixOverlay.style.backgroundColor = settings.movePreviewMixColor;
    session.mixOverlay.style.opacity = String(settings.movePreviewMixPercent / 100);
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
    cancelAnimationFrame(session.rewindFrame);
    stopObservers();
    restoreMaterial(session);
    session.overlay?.remove();
    session.mixOverlay?.remove();
    syncIdleMix();
    session.board.removeAttribute("data-lfs-move-preview-active");
    session.board.removeAttribute("data-lfs-move-preview-turn");
    document.dispatchEvent(new CustomEvent("lfs-hover-preview-change", { detail: session.board }));
  }

  function getCurrentMainBoard() {
    return [...document.querySelectorAll(baseBoardSelector)].find(board =>
      board.isConnected && !board.hasAttribute("data-lfs-puzzle-buffer") && board.closest(".is2d") && board.getBoundingClientRect().width > 0) ?? null;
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
      if (active === session) render(session);
    });
    orientationObserver.observe(wrapper, { attributes: true, attributeFilter: ["class"] });
    resizeObserver = new ResizeObserver(() => alignSessionLayers(session));
    resizeObserver.observe(session.board);
    resizeObserver.observe(wrapper);
    documentObserver = new MutationObserver(records => {
      if (active !== session) return;
      const touchesBoard = records.some(record => session.board.contains(record.target)
        || record.target.contains?.(session.board)
        || [...record.addedNodes, ...record.removedNodes].some(node =>
          node === session.board || node.contains?.(session.board)));
      if (!touchesBoard) return;
      if (!session.board.isConnected || !session.wrapper.isConnected || getCurrentMainBoard() !== session.board) restore();
    });
    documentObserver.observe(document.documentElement, { childList: true, subtree: true });
  }

  function startSession(board, baseState) {
    const wrapper = getWrapper(board);
    if (!wrapper) return null;
    const session = {
      board, wrapper, baseState, states: [baseState], moves: [], index: 0,
      pieceIdStates: [createPieceIds(baseState.board)],
      blackOrientation: baseState.blackOrientation, baseIdentity: baseState.identity,
      provisional: false, dragPreview: null, dragPreviewKey: null,
      overlay: null, svg: null, wheelDelta: 0
    };
    active = session;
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
    const dragSquares = new Map([...(drag?.layer?.querySelectorAll(":scope > square.move-dest") ?? [])]
      .map(square => [square.dataset.key, square]));
    return {
      position: preview?.state.board ?? state.board,
      source,
      target: preview?.to ?? source,
      color: state.board[source.row][source.col][0],
      pieceId: session.pieceIdStates[session.index][source.row][source.col],
      basePosition: state.board,
      blackOrientation: session.blackOrientation,
      legalTargets: drag ? [...drag.legalTargets].map(key => {
        const target = boardLogic.parseSquare(key);
        return target ? { ...target, square: dragSquares.get(key) ?? null } : null;
      }).filter(Boolean) : null,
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
    render(session);
    return true;
  }

  function stepBy(session, delta) {
    if (active !== session) return;
    const nextIndex = Math.max(0, Math.min(session.moves.length, session.index + delta));
    if (nextIndex === session.index) return;
    session.index = nextIndex;
    render(session);
  }

  function isPreviewEnabled() {
    return settings?.enabled !== false && settings?.userArrowMode === "rightClickPreview";
  }

  let modeButton, lockButton;
  const lockKey = "lfs-preview-lock";
  let locked = sessionStorage.getItem(lockKey) === "1";

  function toggleLock() {
    locked = !locked;
    sessionStorage.setItem(lockKey, locked ? "1" : "0");
    if (locked && active?.rewinding) {
      cancelAnimationFrame(active.rewindFrame);
      active.index = active.rewinding.index;
      active.rewinding = null;
      active.overlay.style.removeProperty("--lfs-rewind-time");
      render(active);
    } else if (!locked) {
      cancelPromotion();
      if (pending) {
        const drag = pending;
        pending = null;
        clearDragVisual(drag);
        resetSessionDragPreview(drag);
      }
      if (active) rewind(active);
    }
    syncModeButton();
  }

  function syncModeButton() {
    syncIdleMix();
    if (!isPreviewEnabled() || !getCurrentMainBoard()) {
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
      lockButton.addEventListener("click", toggleLock);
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
  }

  async function rewind(session) {
    if (analysisMode || !session.index || session.rewinding || pending || settings.disableAnimations ||
      document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return restore();
    const rewindToken = session.rewinding = { index: session.index };
    try {
      const { replaySchedule, rewindSettings } = await import(chrome.runtime.getURL("board-flip.mjs"));
      if (active !== session || session.rewinding !== rewindToken) return;
      const count = session.index;
      const distances = session.moves.slice(0, count).reverse().map(({ from, to }) =>
        Math.hypot(to.col - from.col, to.row - from.row));
      const moves = replaySchedule(rewindSettings(settings), count, distances);
      const duration = moves.at(-1).end;
      let start, index = 0;
      function tick(now) {
        if (active !== session || session.rewinding !== rewindToken) return;
        start ??= now;
        const elapsed = now - start;
        if (elapsed >= duration) return restore();
        if (index < count && elapsed >= moves[index].start) {
          while (index + 1 < count && elapsed >= moves[index + 1].start) index++;
          const ms = Math.max(1, moves[index++].end - elapsed);
          session.index = count - index;
          session.overlay.style.setProperty("--lfs-rewind-time", ms + "ms");
          render(session);
        }
        session.rewindFrame = requestAnimationFrame(tick);
      }
      session.rewindFrame = requestAnimationFrame(tick);
    } catch (error) {
      if (active === session && session.rewinding === rewindToken) restore();
      console.warn("Preview rewind unavailable", error);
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
    if (lockButton?.contains(event.target)) return;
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
    if (event.button === 0 && active && getBoardFromEvent(event) !== active.board) restore();
    if ((event.button !== 2 && !previewClick) || !isPreviewEnabled()) return;
    const board = getBoardFromEvent(event);
    if (!board || board.id === "lfs-pv-preview" || board.id === previewBoardId) return;
    if (active?.rewinding) restore();
    requestMainFen();
    stopEvent(event);
    if (active && active.board !== board) restore();
    let source = getSquareAtPoint(board, event.clientX, event.clientY);
    if (pending?.waiting) {
      const selection = pending;
      const key = source && boardLogic.squareKey(source);
      const same = key === boardLogic.squareKey(selection.source);
      if (previewClick && board === selection.board && key && !same && (analysisMode || selection.legalTargets.has(key))) {
        if (selection.frame) cancelAnimationFrame(selection.frame);
        selection.frame = 0;
        selection.waiting = false;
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
    const state = active?.board === board ? active.states[active.index] : readBaseState(board);
    // Only the live position can inherit Chessground's normal left-click selection.
    // Route the destination through the same drag/release path, including promotion.
    const selected = !active && previewClick && source && state && board.querySelector(":scope > square.selected");
    let secondClick = false;
    if (selected) {
      const origin = getPieceSquare(board, selected, state.blackOrientation);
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
    pending = { board, source, state, legalTargets, secondClick, pointerId: event.pointerId, button: event.button };
    if (!active && (analysisMode || legalTargets.size)) {
      const session = startSession(board, state);
      if (session) session.provisional = true;
    }
    createDragVisual(pending);
    updateDragVisual(pending, event.clientX, event.clientY);
    if (active?.board === board) render(active);
  }, true);

  document.addEventListener("pointermove", event => {
    if (pending?.waiting && event.pointerType === "mouse" && !event.buttons) {
      scheduleDragVisual(pending, event.clientX, event.clientY);
      return;
    }
    if (!pending || event.pointerId !== pending.pointerId) return;
    stopEvent(event);
    scheduleDragVisual(pending, event.clientX, event.clientY);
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
      drag.piece.style.left = `${(screen.col + 0.5) * 12.5}%`;
      drag.piece.style.top = `${(screen.row + 0.5) * 12.5}%`;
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

  function handlePreviewShortcut(event) {
    const altGr = event.key === "AltGraph" || event.code === "AltRight" ||
      (event.key === "Alt" && event.location === 2);
    const mode = event.key?.toLowerCase() === "p" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
    if ((!altGr && !mode) || event.isComposing || !isPreviewEnabled() || !getCurrentMainBoard()) return false;
    if (!event.repeat) {
      if (altGr) toggleLock();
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
    if (event.key === "Escape" && active && !pendingPromotion) return restore();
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
    if (active.rewinding) return;
    active.wheelDelta += event.deltaY;
    while (active.wheelDelta >= 90) {
      stepBy(active, 1);
      active.wheelDelta -= 90;
    }
    while (active.wheelDelta <= -90) {
      stepBy(active, -1);
      active.wheelDelta += 90;
    }
  }, { capture: true, passive: false });

  window.addEventListener("blur", () => {
    const drag = pending;
    clearDragVisual(drag);
    pending = null;
    if (drag) resetSessionDragPreview(drag);
  });
  window.addEventListener("hashchange", restore);
  window.addEventListener("popstate", restore);

  function update(nextSettings) {
    settings = nextSettings;
    syncModeButton();
    if (pendingPromotion) cancelPromotion();
    if (!isPreviewEnabled()) {
      restore();
      return;
    }
    if (pending) renderDragMoveOutline(pending);
    if (active) render(active);
  }

  globalThis.LichessMovePreview = {
    handlePreviewShortcut,
    update,
    restore,
    isActive: () => Boolean(active),
    getOverlayBoard: board => active?.board === board ? active.overlay : null,
    getDragPreviewState,
    createVariationPathSvg
  };
})();
});
