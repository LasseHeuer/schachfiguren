(globalThis.LichessFigurensetsWhenAllowed ?? (start => start()))(() => {
(() => {
  const boardSelector = ":is(body[data-board] .cg-wrap, .mini-game) cg-board:not([data-lfs-puzzle-buffer]), cg-board#lfs-pv-preview, cg-board#lfs-move-preview";
  const svgNamespace = "http://www.w3.org/2000/svg";
  const roundPieceSets = new Set(["system_rund", "system_rund_2", "system_rund_3", "system_rund_4"]);
  const kingRingInnerRadius = 5 / 14;
  const sectorAngle = Math.PI / 4;
  const pieceTypes = ["pawn", "knight", "bishop", "rook", "queen", "king"];
  const pieceCodes = { pawn: "P", knight: "N", bishop: "B", rook: "R", queen: "Q", king: "K" };
  const observedBoards = new Map();
  const renderedOverlayKeys = new WeakMap();
  let settings = null;
  let documentObserver = null;

  document.addEventListener("lfs-hover-preview-change", event => scheduleRender(event.detail));
  document.addEventListener("lfs-pv-animation-position", event => {
    if (event.detail?.id === "lfs-pv-preview") scheduleRender(event.detail);
  });

  function isInside(row, col) {
    return row >= 0 && row < 8 && col >= 0 && col < 8;
  }

  function isBlackOrientation(board) {
    return Boolean(board.closest(".cg-wrap")?.classList.contains("orientation-black"));
  }

  function logicalToScreen(square, blackOrientation) {
    return blackOrientation
      ? { row: 7 - square.row, col: 7 - square.col }
      : square;
  }

  function getLogicalSquareAtPoint(board, x, y, blackOrientation, boardRect = board.getBoundingClientRect()) {
    if (!boardRect.width || !boardRect.height) return null;
    // Flooring each normalized axis selects the nearest center on this uniform grid.
    const screenCol = Math.floor(((x - boardRect.left) / boardRect.width) * 8);
    const screenRow = Math.floor(((y - boardRect.top) / boardRect.height) * 8);
    if (!isInside(screenRow, screenCol)) return null;
    return logicalToScreen({ row: screenRow, col: screenCol }, blackOrientation);
  }

  function parseSquare(key) {
    const match = /^([a-h])([1-8])$/.exec(key?.toLowerCase() ?? "");
    return match ? { row: 8 - Number(match[2]), col: match[1].charCodeAt(0) - 97 } : null;
  }

  function getPreviewAnimationState(element) {
    if (!element.dataset.lfsPvAnimationSourceSquare) return null;
    const animations = element.getAnimations?.() ?? [];
    if (animations.some(animation => animation.playState === "running")) return "running";
    return animations.some(animation => animation.playState === "pending") ? "pending" : null;
  }

  function getLogicalSquare(element, board, blackOrientation, animationState = getPreviewAnimationState(element), boardRect = null) {
    const key = (element.cgKey ?? globalThis.LichessMoveAnimation?.getDestinationKey(element)
      ?? element.dataset.lfsMoveKey ?? element.dataset.key ?? element.dataset.square)?.toLowerCase();
    const target = parseSquare(key);
    if (target && (animationState === "pending" || (animationState === "running" && board.id === "lfs-pv-preview"))) {
      return parseSquare(element.dataset.lfsPvAnimationSourceSquare) ?? target;
    }
    if (target && animationState === "running") {
      const rect = element.getBoundingClientRect();
      const square = getLogicalSquareAtPoint(board, rect.left + rect.width / 2, rect.top + rect.height / 2, blackOrientation, boardRect ?? undefined);
      if (square) return square;
    }
    if (target) return target;
    const rect = element.getBoundingClientRect();
    return getLogicalSquareAtPoint(board, rect.left + rect.width / 2, rect.top + rect.height / 2, blackOrientation, boardRect ?? undefined);
  }

  function readPosition(board) {
    if (!board.closest(".is2d")) return null;
    const blackOrientation = isBlackOrientation(board);
    const boardRect = board.getBoundingClientRect();
    const isCandidatePreview = board.id === "lfs-pv-preview" || board.id === "lfs-move-preview";
    const position = Array.from({ length: 8 }, () => Array(8).fill(""));
    const occupants = Array.from({ length: 8 }, () => Array(8).fill(null));
    const kings = [];
    let complete = true;
    const preview = globalThis.LichessThreatCoding?.getInteractionPreview(board);

    for (const element of board.querySelectorAll(preview ? ":scope > piece.king" : ":scope > piece")) {
      if (element.classList.contains("ghost") || element.classList.contains("fading")) continue;
      if (!preview && element.classList.contains("dragging")) {
        complete = false;
        continue;
      }
      const side = element.classList.contains("white") ? "w" : element.classList.contains("black") ? "b" : "";
      const type = pieceTypes.find(name => element.classList.contains(name));
      if (!side || !type) {
        complete = false;
        continue;
      }
      if (preview && type !== "king") continue;
      const animationState = getPreviewAnimationState(element);
      let square;
      if (preview) {
        const row = preview.position.findIndex(rank => rank.includes(`${side}K`));
        square = row < 0 ? null : { row, col: preview.position[row].indexOf(`${side}K`) };
      } else {
        square = getLogicalSquare(element, board, blackOrientation, animationState, boardRect);
      }
      const positioned = square && isInside(square.row, square.col);
      if (type === "king") {
        kings.push({
          row: positioned ? square.row : null,
          col: positioned ? square.col : null,
          color: side,
          element
        });
      }
      if (!positioned) {
        complete = false;
        continue;
      }
      if (preview) continue;
      if (position[square.row][square.col]) {
        if (!isCandidatePreview) {
          complete = false;
          continue;
        }
        const previous = occupants[square.row][square.col];
        const replace = type === "king"
          || (previous.type !== "king" && previous.animating && !animationState);
        if (replace) {
          position[square.row][square.col] = side + pieceCodes[type];
          occupants[square.row][square.col] = { type, animating: Boolean(animationState) };
        }
        continue;
      }
      position[square.row][square.col] = side + pieceCodes[type];
      occupants[square.row][square.col] = { type, animating: Boolean(animationState) };
    }

    return { position: preview?.position ?? position, kings, blackOrientation, complete };
  }

  function attacksSquare(position, piece, source, target) {
    const rowDelta = target.row - source.row;
    const colDelta = target.col - source.col;
    const absRow = Math.abs(rowDelta);
    const absCol = Math.abs(colDelta);

    if (piece[1] === "P") {
      return rowDelta === (piece[0] === "w" ? -1 : 1) && absCol === 1;
    }
    if (piece[1] === "N") return (absRow === 2 && absCol === 1) || (absRow === 1 && absCol === 2);
    if (piece[1] === "K") return Math.max(absRow, absCol) === 1;

    const diagonal = absRow === absCol && absRow > 0;
    const straight = (rowDelta === 0) !== (colDelta === 0);
    if ((piece[1] === "B" && !diagonal)
      || (piece[1] === "R" && !straight)
      || (piece[1] === "Q" && !diagonal && !straight)) return false;

    const stepRow = Math.sign(rowDelta);
    const stepCol = Math.sign(colDelta);
    let row = source.row + stepRow;
    let col = source.col + stepCol;
    while (row !== target.row || col !== target.col) {
      if (position[row][col]) return false;
      row += stepRow;
      col += stepCol;
    }
    return true;
  }

  function getAttackers(position, attackerColor) {
    const attackers = [];
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const piece = position[row][col];
        if (piece?.[0] === attackerColor) attackers.push({ piece, source: { row, col } });
      }
    }
    return attackers;
  }

  function isSquareAttacked(position, target, attackerColor, attackers = null) {
    for (const { piece, source } of attackers ?? getAttackers(position, attackerColor)) {
      if (attacksSquare(position, piece, source, target)) return true;
    }
    return false;
  }

  function getDestinationState(position, king, target, nextPosition = null, attackers = null) {
    if (!isInside(target.row, target.col)) return "edge";
    const occupant = position[target.row][target.col];
    if (occupant && (occupant[0] === king.color || occupant[1] === "K")) return "piece";

    const candidatePosition = nextPosition ?? position.map(row => [...row]);
    if (!nextPosition) candidatePosition[king.row][king.col] = "";
    candidatePosition[target.row][target.col] = `${king.color}K`;
    const attacked = isSquareAttacked(candidatePosition, target, king.color === "w" ? "b" : "w", occupant ? null : attackers);
    if (nextPosition) candidatePosition[target.row][target.col] = occupant;
    return attacked ? "threat" : "open";
  }

  function createSvgElement(name, attributes = {}) {
    const element = document.createElementNS(svgNamespace, name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
    return element;
  }

  function createOverlay(kingElement) {
    const group = document.createElement("span");
    group.classList.add("lfs-king-movement-group");
    const svg = createSvgElement("svg", { viewBox: "0 0 1 1", "aria-hidden": "true" });
    svg.classList.add("lfs-king-movement-fields");
    kingElement.setAttribute("data-lfs-king-movement-fields", "");
    group.append(svg);
    kingElement.append(group);
    return { group, svg };
  }

  function removeOverlays(entry) {
    for (const [piece, overlay] of entry.overlays) {
      overlay.group.remove();
      piece.removeAttribute("data-lfs-king-movement-fields");
    }
    entry.overlays.clear();
  }

  function appendCell(paths, rowOffset, colOffset, state) {
    if (state === "open") return;
    if (roundPieceSets.has(settings.pieceSet)) {
      // The SVG ring's inner radius is 5/14 of the piece width.
      const radius = kingRingInnerRadius;
      const angle = Math.atan2(rowOffset, colOffset);
      const start = angle - Math.PI / 8;
      const end = angle + Math.PI / 8;
      const x1 = 0.5 + radius * Math.cos(start);
      const y1 = 0.5 + radius * Math.sin(start);
      const x2 = 0.5 + radius * Math.cos(end);
      const y2 = 0.5 + radius * Math.sin(end);
      paths.push(`M0.5 0.5L${x1} ${y1}A${radius} ${radius} 0 0 1 ${x2} ${y2}Z`);
      return;
    }
    const edges = [0.14, 0.38, 0.62, 0.86];
    const x = colOffset + 1;
    const y = rowOffset + 1;
    paths.push(`M${edges[x]} ${edges[y]}H${edges[x + 1]}V${edges[y + 1]}H${edges[x]}Z`);
  }

  function roundedFreeSectors(blocked, rounding) {
    if (!blocked.some(Boolean)) return [];
    // Include the same overlap with the piece's ring as the original 0.02 stroke.
    const radius = kingRingInnerRadius + 0.01;
    const trim = radius * 0.2 * rounding;
    const point = (angle, distance = radius) =>
      `${0.5 + distance * Math.cos(angle)} ${0.5 + distance * Math.sin(angle)}`;
    const paths = [`M${point(0)}A${radius} ${radius} 0 0 1 ${point(Math.PI)}A${radius} ${radius} 0 0 1 ${point(0)}Z`];
    for (let index = 0; index < blocked.length; index++) {
      if (blocked[index] || !blocked[(index + 7) % 8]) continue;
      // Round the outline of each connected opening, including across sector 7 to 0.
      let endIndex = index + 1;
      while (!blocked[endIndex % 8]) endIndex++;
      const start = (index - 0.5) * sectorAngle;
      const end = (endIndex - 0.5) * sectorAngle;
      const arcStart = start + trim / radius;
      const arcEnd = end - trim / radius;
      const largeArc = Number(arcEnd - arcStart > Math.PI);
      paths.push(`M${point(start, trim)}L${point(start, radius - trim)}Q${point(start)} ${point(arcStart)}`
        + `A${radius} ${radius} 0 ${largeArc} 1 ${point(arcEnd)}Q${point(end)} ${point(end, radius - trim)}`
        + `L${point(end, trim)}Q0.5 0.5 ${point(start, trim)}Z`);
    }
    return paths;
  }

  function fillOverlay(svg, position, king, blackOrientation) {
    const round = roundPieceSets.has(settings.pieceSet);
    const rounding = round ? settings.kingMovementCornerRadiusPercent / 100 : 0;
    const blocked = rounding ? Array(8).fill(false) : null;
    let paths = [];
    const orientationSign = blackOrientation ? -1 : 1;
    const candidatePosition = position.map(row => [...row]);
    candidatePosition[king.row][king.col] = "";
    const attackers = getAttackers(position, king.color === "w" ? "b" : "w");
    for (let rowOffset = -1; rowOffset <= 1; rowOffset++) {
      for (let colOffset = -1; colOffset <= 1; colOffset++) {
        if (!rowOffset && !colOffset) continue;
        const target = { row: king.row + rowOffset, col: king.col + colOffset };
        const row = rowOffset * orientationSign;
        const col = colOffset * orientationSign;
        const state = getDestinationState(position, king, target, candidatePosition, attackers);
        if (blocked) {
          const index = Math.round(Math.atan2(row, col) / sectorAngle);
          blocked[(index + 8) % 8] = state !== "open";
        } else {
          appendCell(paths, row, col, state);
        }
      }
    }
    if (blocked) paths = roundedFreeSectors(blocked, rounding);
    const pathData = paths.join("");
    const color = paths.length ? (king.color === "w" ? settings.whitePieceColor : settings.blackPieceColor) : "";
    const renderKey = JSON.stringify([pathData, color, settings.pieceSet]);
    if (renderedOverlayKeys.get(svg) === renderKey) return;
    renderedOverlayKeys.set(svg, renderKey);
    let path = svg.firstElementChild;
    if (paths.length) {
      const attributes = {
        d: pathData,
        fill: color,
        stroke: color,
        "stroke-width": rounding ? "0" : "0.02",
        "stroke-linejoin": "miter",
        "fill-rule": rounding ? "evenodd" : "nonzero",
        "shape-rendering": round ? "geometricPrecision" : "crispEdges"
      };
      if (!path) {
        path = createSvgElement("path");
        svg.append(path);
      }
      for (const [name, value] of Object.entries(attributes)) {
        if (path.getAttribute(name) !== value) path.setAttribute(name, value);
      }
    } else path?.remove();
  }

  function renderPreview(group, preview, highlightFilterId) {
    let svg = group.querySelector(":scope > svg.lfs-king-preview-fields");
    if (!settings?.enabled || !settings.kingMovementFieldsEnabled) {
      svg?.remove();
      return;
    }
    const piece = preview.position[preview.target.row][preview.target.col];
    if (piece?.[1] !== "K") {
      svg?.remove();
      return;
    }
    const source = logicalToScreen(preview.source, preview.blackOrientation);
    if (!svg) {
      svg = createSvgElement("svg", { viewBox: "0 0 1 1", "aria-hidden": "true", "pointer-events": "none" });
      svg.classList.add("lfs-king-preview-fields");
      group.append(svg);
    }
    const attributes = { x: source.col, y: source.row, width: 1, height: 1 };
    for (const [name, value] of Object.entries(attributes)) {
      const stringValue = String(value);
      if (svg.getAttribute(name) !== stringValue) svg.setAttribute(name, stringValue);
    }
    fillOverlay(svg, preview.position, { ...preview.target, color: piece[0] }, preview.blackOrientation);
    const filter = highlightFilterId ? `url(#${highlightFilterId})` : null;
    if (svg.getAttribute("filter") !== filter) {
      if (filter) svg.setAttribute("filter", filter);
      else svg.removeAttribute("filter");
    }
  }

  function renderDragPreview(pieceElement, position, target, blackOrientation) {
    let group = pieceElement.querySelector(":scope > span.lfs-king-movement-group");
    let svg = group?.querySelector(":scope > svg.lfs-king-movement-fields");
    const piece = target && position?.[target.row]?.[target.col];
    if (!settings?.enabled || !settings.kingMovementFieldsEnabled || piece?.[1] !== "K") {
      group?.remove();
      pieceElement.removeAttribute("data-lfs-king-movement-fields");
      return;
    }
    if (!group) {
      group = document.createElement("span");
      group.classList.add("lfs-king-movement-group");
      pieceElement.append(group);
      pieceElement.setAttribute("data-lfs-king-movement-fields", "");
    }
    if (!svg) {
      svg = createSvgElement("svg", {
        viewBox: "0 0 1 1", "aria-hidden": "true", "pointer-events": "none"
      });
      svg.classList.add("lfs-king-movement-fields");
      group.append(svg);
    }
    fillOverlay(svg, position, { ...target, color: piece[0] }, blackOrientation);
  }

  function renderBoard(board, entry) {
    if (board.dataset?.lfsRapidReplay) return;
    if (!settings?.enabled || !settings.kingMovementFieldsEnabled || !board.closest(".is2d")) {
      removeOverlays(entry);
      return;
    }
    const parsed = readPosition(board);
    if (!parsed) return;
    if (!parsed.complete) {
      removeOverlays(entry);
      return;
    }
    if (!parsed.kings.length) {
      removeOverlays(entry);
      return;
    }
    const currentKings = new Set(parsed.kings.map(king => king.element));
    for (const [piece, overlay] of entry.overlays) {
      if (!parsed.complete || currentKings.has(piece)) continue;
      overlay.group.remove();
      piece.removeAttribute("data-lfs-king-movement-fields");
      entry.overlays.delete(piece);
    }

    for (const king of parsed.kings) {
      let overlay = entry.overlays.get(king.element);
      if (!overlay) {
        overlay = createOverlay(king.element);
        entry.overlays.set(king.element, overlay);
      } else if (overlay.group.parentNode !== king.element) {
        king.element.append(overlay.group);
      }
      if (!king.element.hasAttribute?.("data-lfs-king-movement-fields")) king.element.setAttribute("data-lfs-king-movement-fields", "");
      fillOverlay(overlay.svg, parsed.position, king, parsed.blackOrientation);
    }
  }

  function scheduleRender(board) {
    const entry = observedBoards.get(board);
    if (!entry || entry.frame) return;
    entry.frame = requestAnimationFrame(() => {
      entry.frame = 0;
      renderBoard(board, entry);
    });
  }

  function isRelevantMutation(mutation) {
    if (mutation.type === "attributes") {
      if (mutation.target.matches("cg-board, .cg-wrap")) return mutation.attributeName === "class";
      if (mutation.target.matches("square")) return true;
      if (!mutation.target.matches("piece")) return false;
      return !(mutation.attributeName === "style" && mutation.target.matches(".anim, .dragging, [data-lfs-defense-highlight]"));
    }
    return [...mutation.addedNodes, ...mutation.removedNodes].some(node =>
      node.nodeType === Node.ELEMENT_NODE && (node.matches("piece, square") || node.querySelector("piece, square"))
    );
  }

  function observeBoards(boards) {
    const currentBoards = new Set(boards);
    for (const [board, entry] of observedBoards) {
      if (currentBoards.has(board)) continue;
      entry.observer.disconnect();
      entry.orientationObserver?.disconnect();
      entry.resizeObserver?.disconnect();
      if (entry.frame) cancelAnimationFrame(entry.frame);
      removeOverlays(entry);
      observedBoards.delete(board);
    }

    for (const board of boards) {
      if (observedBoards.has(board)) continue;
      const entry = { overlays: new Map(), frame: 0, observer: null, orientationObserver: null, resizeObserver: null };
      entry.observer = new MutationObserver(mutations => {
        if (!board.dataset?.lfsRapidReplay && mutations.some(isRelevantMutation)) scheduleRender(board);
      });
      entry.observer.observe(board, {
        attributes: true,
        attributeFilter: ["class", "data-key", "data-lfs-move-key", "style"],
        childList: true,
        subtree: true
      });

      const wrapper = board.closest(".cg-wrap");
      if (wrapper) {
        entry.orientationObserver = new MutationObserver(() => scheduleRender(board));
        entry.orientationObserver.observe(wrapper, { attributes: true, attributeFilter: ["class"] });
      }
      if (typeof ResizeObserver !== "undefined") {
        entry.resizeObserver = new ResizeObserver(() => scheduleRender(board));
        entry.resizeObserver.observe(board);
      }
      observedBoards.set(board, entry);
      scheduleRender(board);
    }
  }

  function initialize() {
    observeBoards([...document.querySelectorAll(boardSelector)]);
    if (!documentObserver) {
      documentObserver = new MutationObserver(mutations => {
        const boardChanged = mutations.some(mutation => [...mutation.addedNodes, ...mutation.removedNodes].some(node =>
          node.nodeType === Node.ELEMENT_NODE && (node.matches("cg-board:not([data-lfs-puzzle-buffer])") || node.querySelector("cg-board:not([data-lfs-puzzle-buffer])"))
        ));
        if (boardChanged) observeBoards([...document.querySelectorAll(boardSelector)]);
      });
      documentObserver.observe(document, { childList: true, subtree: true });
    }
    for (const board of observedBoards.keys()) scheduleRender(board);
  }

  function update(nextSettings) {
    settings = nextSettings;
    initialize();
  }

  globalThis.LichessKingMovementFields = {
    update, renderPreview, renderDragPreview,
    prepareCandidatePreview(board) {
      if (!settings || !board?.isConnected) return;
      observeBoards([...document.querySelectorAll(boardSelector)]);
      const entry = observedBoards.get(board);
      if (!entry) return;
      if (entry.frame) cancelAnimationFrame(entry.frame);
      entry.frame = 0;
      renderBoard(board, entry);
    }
  };
})();
});
