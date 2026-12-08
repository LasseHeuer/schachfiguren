(globalThis.LichessFigurensetsWhenAllowed ?? (start => start()))(() => {
(() => {
  const namespace = "http://www.w3.org/2000/svg";
  const boardSelector = "body[data-board] .is2d .cg-wrap cg-board, .mini-game .is2d cg-board";
  let settings;
  let activeBoard;
  let cursorSvg;
  let cursorPaths;
  let cursorDot;
  let cursorGapMask;
  let cursorGapMaskBackground;
  let cursorGapMaskCuts = new Map();
  let cursorGapMaskBaseKey;
  let cursorState;
  let boardObserver;
  let boardObserverObserved = false;
  let highlightLineObserver;
  let observedHighlightLineSvg;
  let cursorResizeObserver;
  let boardRect;
  let boardRectDirty = false;
  let frame = 0;
  let lastFrameTime = 0;
  let piecePointer = null;
  let pieceDragStarted = false;

  function findBoard(target) {
    if (!(target instanceof Element)) return null;
    const board = target.closest(boardSelector);
    return board && board.id !== "lfs-pv-preview" && board.id !== "lfs-move-preview" ? board : null;
  }

  function createSvgElement(name, className) {
    const element = document.createElementNS(namespace, name);
    element.classList.add(className);
    element.setAttribute("fill", "none");
    element.setAttribute("stroke-linecap", "round");
    element.setAttribute("stroke-linejoin", "round");
    element.setAttribute("vector-effect", "non-scaling-stroke");
    return element;
  }

  function setCursorStyle() {
    if (!cursorSvg || !settings) return;
    cursorSvg.style.setProperty("--lfs-board-cursor-color", settings.boardCursorColor);
    cursorSvg.style.setProperty("--lfs-board-cursor-width", `${settings.boardCursorWidthPx}px`);
    cursorSvg.style.setProperty("--lfs-board-cursor-opacity", String(settings.boardCursorOpacity / 100));
    cursorSvg.style.setProperty("--lfs-board-cursor-highlight-opacity", String(settings.boardCursorOpacity / 100 * 0.34));
    cursorSvg.style.setProperty("--lfs-board-cursor-glow-opacity", String(settings.boardCursorGlowPercent / 100 * 0.3));
    cursorSvg.style.setProperty("--lfs-board-cursor-glow-blur", `${settings.boardCursorGlowPercent / 100 * 2.5}px`);
    cursorSvg.style.setProperty("--lfs-board-cursor-glow-width", `${settings.boardCursorWidthPx * 4}px`);
  }

  function hasCursorVisual() {
    return Boolean(settings.boardCursorOutlineEnabled || settings.boardCursorPointerDotEnabled);
  }

  function createCursor(board) {
    const svg = document.createElementNS(namespace, "svg");
    svg.classList.add("lfs-board-cursor");
    svg.setAttribute("viewBox", "0 0 8 8");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("data-lfs-cursor-visible", "");
    const glow = createSvgElement("path", "lfs-board-cursor-glow");
    const outline = createSvgElement("path", "lfs-board-cursor-outline");
    const highlight = createSvgElement("path", "lfs-board-cursor-highlight");
    const dot = document.createElementNS(namespace, "ellipse");
    dot.classList.add("lfs-board-cursor-pointer-dot");
    dot.setAttribute("fill", "currentColor");
    dot.setAttribute("vector-effect", "non-scaling-stroke");
    const defs = document.createElementNS(namespace, "defs");
    const mask = document.createElementNS(namespace, "mask");
    mask.setAttribute("id", "lfs-board-cursor-highlight-gap-mask");
    mask.setAttribute("maskUnits", "userSpaceOnUse");
    mask.setAttribute("maskContentUnits", "userSpaceOnUse");
    mask.setAttribute("x", "0");
    mask.setAttribute("y", "0");
    mask.setAttribute("width", "8");
    mask.setAttribute("height", "8");
    mask.style.setProperty("mask-type", "luminance");
    defs.append(mask);
    svg.append(glow, outline, highlight, defs, dot);
    cursorGapMask = mask;
    board.setAttribute("data-lfs-board-cursor-board", "");
    board.append(svg);
    activeBoard = board;
    cursorSvg = svg;
    cursorPaths = [glow, outline, highlight];
    cursorDot = dot;
    setCursorStyle();
    svg.toggleAttribute("data-lfs-cursor-outline", Boolean(settings.boardCursorOutlineEnabled));
    svg.toggleAttribute("data-lfs-cursor-dot", Boolean(settings.boardCursorPointerDotEnabled));
    boardRect = board.getBoundingClientRect();
    if (settings.boardCursorOutlineEnabled) {
      syncHighlightGapMask(boardRect);
      observeHighlightLines(board);
    }
    if (typeof ResizeObserver === "function") {
      cursorResizeObserver = new ResizeObserver(refreshBoardRect);
      cursorResizeObserver.observe(board);
    }
  }

  function clearCursor() {
    if (frame) cancelAnimationFrame(frame);
    stopHighlightObservers();
    cursorResizeObserver?.disconnect();
    cursorResizeObserver = null;
    boardRect = null;
    boardRectDirty = false;
    frame = 0;
    lastFrameTime = 0;
    activeBoard?.removeAttribute("data-lfs-board-cursor-board");
    cursorSvg?.remove();
    activeBoard = null;
    cursorSvg = null;
    cursorPaths = null;
    cursorDot = null;
    cursorGapMask = null;
    cursorGapMaskBackground = null;
    cursorGapMaskCuts = new Map();
    cursorGapMaskBaseKey = null;
    cursorState = null;
  }

  function stopHighlightObservers() {
    boardObserver?.disconnect();
    highlightLineObserver?.disconnect();
    boardObserver = null;
    boardObserverObserved = false;
    highlightLineObserver = null;
    observedHighlightLineSvg = null;
  }

  function disableCursorOutline() {
    if (!boardObserver && !highlightLineObserver && !cursorGapMaskBackground
      && !cursorGapMaskCuts.size && cursorGapMaskBaseKey == null) return;
    stopHighlightObservers();
    cursorGapMask?.replaceChildren();
    cursorGapMaskBackground = null;
    cursorGapMaskCuts.clear();
    cursorGapMaskBaseKey = null;
    for (const path of cursorPaths ?? []) path.removeAttribute("mask");
  }

  function measureBoardRect() {
    if (!activeBoard) return;
    const nextRect = activeBoard.getBoundingClientRect();
    if (!nextRect.width || !nextRect.height) {
      clearCursor();
      return;
    }
    const dimensionsChanged = !boardRect || nextRect.width !== boardRect.width || nextRect.height !== boardRect.height;
    boardRect = nextRect;
    boardRectDirty = false;
    if (dimensionsChanged && settings.boardCursorOutlineEnabled) syncHighlightGapMask(nextRect);
    return true;
  }

  function refreshBoardRect() {
    if (!measureBoardRect()) return;
    scheduleRender();
  }

  function observeHighlightLines(board) {
    if (typeof MutationObserver !== "function") return;
    const lineSvg = board.querySelector('svg[data-lfs-highlight-lines]');
    if (lineSvg !== observedHighlightLineSvg) {
      highlightLineObserver?.disconnect();
      observedHighlightLineSvg = lineSvg;
      if (lineSvg) {
        highlightLineObserver ??= new MutationObserver(() => {
          if (board !== activeBoard || !settings.boardCursorOutlineEnabled) return;
          syncHighlightGapMask(boardRect, true);
        });
        highlightLineObserver.observe(lineSvg, {
          attributes: true,
          attributeFilter: ["d", "stroke-dasharray", "stroke-dashoffset", "stroke-opacity", "visibility", "stroke-width"],
          subtree: true
        });
      }
    }
    boardObserver ??= new MutationObserver(mutations => {
      const changed = mutations.some(mutation => {
        if (mutation.target.closest?.('svg[data-lfs-highlight-lines]')) return true;
        return [...mutation.addedNodes, ...mutation.removedNodes].some(node =>
          node.matches?.('svg[data-lfs-highlight-lines]') || node.querySelector?.('svg[data-lfs-highlight-lines]'));
      });
      if (!changed) return;
      if (board !== activeBoard || !settings.boardCursorOutlineEnabled) return;
      observeHighlightLines(board);
      syncHighlightGapMask(boardRect, true);
    });
    if (!boardObserverObserved) {
      boardObserver.observe(board, { childList: true, subtree: true });
      boardObserverObserved = true;
    }
  }

  function syncHighlightGapMask(rect, force = false) {
    if (!cursorGapMask) return;
    const enabled = Boolean(settings.boardCursorHighlightGapsEnabled);
    const baseKey = `${enabled}:${settings.boardCursorWidthPx}:${settings.boardCursorHighlightGapWidthPx}:${rect.width}:${rect.height}`;
    if (!force && baseKey === cursorGapMaskBaseKey) return;
    cursorGapMaskBaseKey = baseKey;
    for (const path of cursorPaths) {
      if (enabled) path.setAttribute("mask", "url(#lfs-board-cursor-highlight-gap-mask)");
      else path.removeAttribute("mask");
    }
    if (!cursorGapMask.replaceChildren) return;
    if (!enabled) {
      cursorGapMask.replaceChildren();
      cursorGapMaskBackground = null;
      cursorGapMaskCuts.clear();
      return;
    }

    if (!cursorGapMaskBackground) {
      cursorGapMaskBackground = document.createElementNS(namespace, "rect");
      cursorGapMaskBackground.setAttribute("x", "0");
      cursorGapMaskBackground.setAttribute("y", "0");
      cursorGapMaskBackground.setAttribute("width", "8");
      cursorGapMaskBackground.setAttribute("height", "8");
      cursorGapMaskBackground.setAttribute("fill", "white");
      cursorGapMask.append(cursorGapMaskBackground);
    }
    const lineScale = Math.min(rect.width, rect.height) / 8;
    const gapWidth = settings.boardCursorWidthPx + settings.boardCursorHighlightGapWidthPx;
    const sources = typeof activeBoard.querySelectorAll === "function"
      ? new Set(activeBoard.querySelectorAll('svg[data-lfs-highlight-lines] path[data-lfs-highlight-line]'))
      : new Set();
    for (const source of sources) {
      let path = cursorGapMaskCuts.get(source);
      if (!path) {
        path = document.createElementNS(namespace, "path");
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", "black");
        path.setAttribute("stroke-opacity", "1");
        path.setAttribute("opacity", "1");
        path.setAttribute("stroke-linecap", "round");
        path.setAttribute("vector-effect", "non-scaling-stroke");
        cursorGapMaskCuts.set(source, path);
        cursorGapMask.append(path);
      }
      for (const name of ["d", "stroke-dasharray", "stroke-dashoffset", "visibility", "mask"]) {
        const value = source.getAttribute(name);
        if (value === null) path.removeAttribute(name);
        else if (path.getAttribute(name) !== value) path.setAttribute(name, value);
      }
      const lineWidth = Number(source.getAttribute("stroke-width")) * lineScale || 0;
      const strokeWidth = String(lineWidth + gapWidth);
      if (path.getAttribute("stroke-width") !== strokeWidth) path.setAttribute("stroke-width", strokeWidth);
    }
    for (const [source, path] of cursorGapMaskCuts) {
      if (sources.has(source)) continue;
      path.remove();
      cursorGapMaskCuts.delete(source);
    }
  }

  function smoothstep(value) {
    const amount = Math.max(0, Math.min(1, value));
    return amount * amount * (3 - 2 * amount);
  }

  function bezierCoordinate(first, second, progress) {
    const inverse = 1 - progress;
    return 3 * inverse * inverse * progress * first
      + 3 * inverse * progress * progress * second
      + progress * progress * progress;
  }

  function easingProgress(progress, curve) {
    const target = Math.max(0, Math.min(1, progress));
    const [time1, value1, time2, value2] = curve;
    let low = 0;
    let high = 1;
    for (let index = 0; index < 16; index++) {
      const parameter = (low + high) / 2;
      if (bezierCoordinate(time1, time2, parameter) < target) low = parameter;
      else high = parameter;
    }
    return bezierCoordinate(value1 / -90, value2 / -90, (low + high) / 2);
  }

  function advanceFieldTransition(timestamp) {
    const transition = cursorState.fieldTransition;
    if (!transition) return;
    const progress = Math.max(0, Math.min(1, (timestamp - transition.startTime) / transition.duration));
    const eased = easingProgress(progress, transition.curve);
    cursorState.fieldX = mix(transition.startX, transition.targetX, eased);
    cursorState.fieldY = mix(transition.startY, transition.targetY, eased);
    if (progress === 1) {
      cursorState.fieldX = transition.targetX;
      cursorState.fieldY = transition.targetY;
      cursorState.fieldTransition = null;
    }
  }

  function advanceSpring(positionKey, velocityKey, target, seconds, responseMs = settings.boardCursorResponseMs) {
    const omega = 4.6 / (responseMs / 1000);
    const displacement = cursorState[positionKey] - target;
    const velocity = cursorState[velocityKey];
    const response = velocity + omega * displacement;
    const decay = Math.exp(-omega * seconds);
    const nextDisplacement = (displacement + response * seconds) * decay;
    const nextVelocity = (velocity - omega * response * seconds) * decay;
    cursorState[positionKey] = target + nextDisplacement;
    cursorState[velocityKey] = nextVelocity;
    if (Math.abs(nextDisplacement) < 0.0005 && Math.abs(nextVelocity) < 0.01) {
      cursorState[positionKey] = target;
      cursorState[velocityKey] = 0;
    }
  }

  function updateFieldTarget(col, row, timestamp) {
    if (col === cursorState.col && row === cursorState.row) return;
    const targetX = col + 0.5;
    const targetY = row + 0.5;
    if (cursorState.col < 0 || cursorState.row < 0) {
      cursorState.fieldX = targetX;
      cursorState.fieldY = targetY;
    } else {
      advanceFieldTransition(timestamp);
      cursorState.fieldTransition = {
        startX: cursorState.fieldX,
        startY: cursorState.fieldY,
        targetX,
        targetY,
        startTime: timestamp,
        duration: settings.boardCursorResponseMs,
        curve: [...settings.boardCursorCurve]
      };
    }
    cursorState.col = col;
    cursorState.row = row;
  }

  function mix(start, end, amount) {
    return start + (end - start) * amount;
  }

  function curveCorner(startX, startY, endX, endY, roundControl1, roundControl2, curve, deform) {
    const start = deform(startX, startY);
    const end = deform(endX, endY);
    const lineControl1 = [mix(start[0], end[0], 1 / 3), mix(start[1], end[1], 1 / 3)];
    const lineControl2 = [mix(start[0], end[0], 2 / 3), mix(start[1], end[1], 2 / 3)];
    const round1 = deform(roundControl1[0], roundControl1[1]);
    const round2 = deform(roundControl2[0], roundControl2[1]);
    const control1 = [mix(lineControl1[0], round1[0], curve), mix(lineControl1[1], round1[1], curve)];
    const control2 = [mix(lineControl2[0], round2[0], curve), mix(lineControl2[1], round2[1], curve)];
    return `C${control1[0]} ${control1[1]} ${control2[0]} ${control2[1]} ${end[0]} ${end[1]}`;
  }

  function morphFieldPath(centerX, centerY, width, height, amount, rect) {
    const x = centerX - width / 2;
    const y = centerY - height / 2;
    const inset = settings.boardCursorInsetPercent / 100;
    const endRadius = Math.max(0, settings.boardCursorRoundnessPercent / 200 - inset);
    const endRadiusX = endRadius;
    const endRadiusY = endRadius;
    const endCurve = 1;

    const radiusX = Math.min(width / 2, mix(cursorState.circleWidth / 2, endRadiusX, amount));
    const radiusY = Math.min(height / 2, mix(cursorState.circleHeight / 2, endRadiusY, amount));
    const curve = mix(1, endCurve, amount);
    const k = 0.5522847498;
    const directionLength = Math.min(1, Math.hypot(cursorState.trailX, cursorState.trailY));
    const directionX = directionLength ? cursorState.trailX / directionLength : 0;
    const directionY = directionLength ? cursorState.trailY / directionLength : 0;
    const movement = cursorState.trailAmount
      * (1 - amount) * directionLength;
    const extension = settings.boardCursorTrailLengthPx * movement;
    const exponent = mix(1.5, 6, settings.boardCursorTrailTension / 100);
    const deform = (pointX, pointY) => {
      if (!extension) return [pointX, pointY];
      const offsetX = (pointX - centerX) * rect.width / 8;
      const offsetY = (pointY - centerY) * rect.height / 8;
      const distance = Math.hypot(offsetX, offsetY);
      if (!distance) return [pointX, pointY];
      const unitX = offsetX / distance;
      const unitY = offsetY / distance;
      const trailing = Math.max(0, -(unitX * directionX + unitY * directionY));
      const bulge = extension * trailing ** exponent;
      return [pointX + unitX * bulge / rect.width * 8, pointY + unitY * bulge / rect.height * 8];
    };
    const move = deform(x + radiusX, y);
    const topRight = deform(x + width - radiusX, y);
    const rightLower = deform(x + width, y + height - radiusY);
    const bottomRight = deform(x + width - radiusX, y + height);
    const bottomLeft = deform(x + radiusX, y + height);
    const leftUpper = deform(x, y + radiusY);
    return `M${move[0]} ${move[1]}L${topRight[0]} ${topRight[1]}`
      + curveCorner(x + width - radiusX, y, x + width, y + radiusY,
        [x + width - radiusX + k * radiusX, y], [x + width, y + radiusY - k * radiusY], curve, deform)
      + `L${rightLower[0]} ${rightLower[1]}`
      + curveCorner(x + width, y + height - radiusY, x + width - radiusX, y + height,
        [x + width, y + height - radiusY + k * radiusY], [x + width - radiusX + k * radiusX, y + height], curve, deform)
      + `L${bottomLeft[0]} ${bottomLeft[1]}`
      + curveCorner(x + radiusX, y + height, x, y + height - radiusY,
        [x + radiusX - k * radiusX, y + height], [x, y + height - radiusY + k * radiusY], curve, deform)
      + `L${leftUpper[0]} ${leftUpper[1]}`
      + curveCorner(x, y + radiusY, x + radiusX, y,
        [x, y + radiusY - k * radiusY], [x + radiusX - k * radiusX, y], curve, deform)
      + "Z";
  }

  function render(timestamp) {
    frame = 0;
    if (!activeBoard || !cursorSvg || !cursorState) return;
    if (boardRectDirty && !measureBoardRect()) return;
    const rect = boardRect;
    if (!rect.width || !rect.height) {
      clearCursor();
      return;
    }
    const pointerX = (cursorState.clientX - rect.left) / rect.width * 8;
    const pointerY = (cursorState.clientY - rect.top) / rect.height * 8;
    const col = Math.floor(pointerX);
    const row = Math.floor(pointerY);
    if (col < 0 || col > 7 || row < 0 || row > 7) {
      clearCursor();
      return;
    }
    if (!settings.boardCursorOutlineEnabled) {
      if (settings.boardCursorPointerDotEnabled) {
        const dotRadius = settings.boardCursorPointerDotSizePx / 2;
        cursorDot.setAttribute("cx", String(pointerX));
        cursorDot.setAttribute("cy", String(pointerY));
        cursorDot.setAttribute("rx", String(dotRadius / rect.width * 8));
        cursorDot.setAttribute("ry", String(dotRadius / rect.height * 8));
      }
      lastFrameTime = 0;
      return;
    }
    updateFieldTarget(col, row, timestamp);

    const seconds = Math.min(0.05, lastFrameTime ? (timestamp - lastFrameTime) / 1000 : 1 / 60);
    lastFrameTime = timestamp;
    const speedDecaySeconds = Math.max(0.025, settings.boardCursorResponseMs / 1000 * 0.45);
    cursorState.speed *= Math.exp(-seconds / speedDecaySeconds);
    const speedThreshold = Math.max(1, settings.boardCursorSpeedThresholdPxPerSecond);
    const targetMorph = 1 - smoothstep(cursorState.speed / speedThreshold);
    const targetTrailAmount = smoothstep(cursorState.speed / speedThreshold);
    advanceSpring("morph", "vMorph", targetMorph, seconds);
    if (cursorState.morph < 0) {
      cursorState.morph = 0;
      cursorState.vMorph = 0;
    } else if (cursorState.morph > 1) {
      cursorState.morph = 1;
      cursorState.vMorph = 0;
    }
    advanceFieldTransition(timestamp);
    const trailResponseMs = mix(220, 40, settings.boardCursorTrailTension / 100);
    advanceSpring("trailX", "vTrailX", cursorState.targetTrailX, seconds, trailResponseMs);
    advanceSpring("trailY", "vTrailY", cursorState.targetTrailY, seconds, trailResponseMs);
    advanceSpring("trailAmount", "vTrailAmount", targetTrailAmount, seconds,
      Math.max(35, settings.boardCursorResponseMs * 0.55));

    const morph = cursorState.morph;
    const centerX = mix(pointerX, cursorState.fieldX, morph);
    const centerY = mix(pointerY, cursorState.fieldY, morph);
    const diameter = settings.boardCursorDiameterPx / 100 * Math.min(rect.width, rect.height) / 8;
    const circleWidth = diameter / rect.width * 8;
    const circleHeight = diameter / rect.height * 8;
    cursorState.circleWidth = circleWidth;
    cursorState.circleHeight = circleHeight;
    const inset = settings.boardCursorInsetPercent / 100;
    const width = mix(circleWidth, 1 - inset * 2, morph);
    const height = mix(circleHeight, 1 - inset * 2, morph);
    const path = morphFieldPath(centerX, centerY, width, height, morph, rect);
    for (const node of cursorPaths) node.setAttribute("d", path);
    if (settings.boardCursorPointerDotEnabled) {
      const dotRadius = settings.boardCursorPointerDotSizePx / 2;
      cursorDot.setAttribute("cx", String(pointerX));
      cursorDot.setAttribute("cy", String(pointerY));
      cursorDot.setAttribute("rx", String(dotRadius / rect.width * 8));
      cursorDot.setAttribute("ry", String(dotRadius / rect.height * 8));
    }
    const settled = cursorState.speed < 1
      && Math.abs(cursorState.morph - targetMorph) < 0.002 && Math.abs(cursorState.vMorph) < 0.01
      && !cursorState.fieldTransition
      && Math.abs(cursorState.targetTrailX - cursorState.trailX) < 0.002
      && Math.abs(cursorState.targetTrailY - cursorState.trailY) < 0.002
      && Math.abs(cursorState.vTrailX) < 0.01 && Math.abs(cursorState.vTrailY) < 0.01
      && Math.abs(targetTrailAmount - cursorState.trailAmount) < 0.002
      && Math.abs(cursorState.vTrailAmount) < 0.01;
    if (!settled) frame = requestAnimationFrame(render);
    else lastFrameTime = 0;
  }

  function scheduleRender() {
    if (!frame && activeBoard) frame = requestAnimationFrame(render);
  }

  function createCursorState(event) {
    return {
      clientX: event.clientX,
      clientY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      lastPointerTime: event.timeStamp,
      speed: settings.boardCursorSpeedThresholdPxPerSecond * 1.5,
      morph: 0,
      vMorph: 0,
      circleWidth: 0,
      circleHeight: 0,
      trailX: 0,
      trailY: 0,
      vTrailX: 0,
      vTrailY: 0,
      targetTrailX: 0,
      targetTrailY: 0,
      trailAmount: 0,
      vTrailAmount: 0,
      fieldX: 0,
      fieldY: 0,
      fieldTransition: null,
      row: -1,
      col: -1
    };
  }

  function matchesPointer(event, pointerId) {
    return pointerId == null || event.pointerId == null || event.pointerId === pointerId;
  }

  function onPointerDown(event) {
    if (!settings?.enabled || !settings.boardCursorEnabled || !hasCursorVisual() || ![0, 2].includes(event.button)) return;
    const board = findBoard(event.target);
    const piece = event.target instanceof Element ? event.target.closest("piece") : null;
    if (!board || !piece || !board.contains(piece)) return;
    piecePointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    pieceDragStarted = false;
  }

  function onPointerMove(event) {
    if (event.pointerType === "touch") {
      clearCursor();
      return;
    }
    if (piecePointer && matchesPointer(event, piecePointer.id)) {
      const distance = Math.hypot(event.clientX - piecePointer.x, event.clientY - piecePointer.y);
      if (!pieceDragStarted && distance > 3) {
        pieceDragStarted = true;
        clearCursor();
      }
      if (pieceDragStarted) return;
    }
    if (!settings?.enabled || !settings.boardCursorEnabled || !hasCursorVisual()) {
      if (activeBoard) clearCursor();
      return;
    }
    const board = findBoard(event.target);
    if (!board) {
      if (activeBoard) clearCursor();
      return;
    }
    if (activeBoard !== board) {
      clearCursor();
      createCursor(board);
      cursorState = createCursorState(event);
    } else {
      const elapsedMs = Math.max(1, event.timeStamp - cursorState.lastPointerTime);
      const moveX = event.clientX - cursorState.lastX;
      const moveY = event.clientY - cursorState.lastY;
      const distance = Math.hypot(moveX, moveY);
      const speed = distance / elapsedMs * 1000;
      cursorState.speed = Math.min(10000, speed);
      if (distance > 0) {
        cursorState.targetTrailX = moveX / distance;
        cursorState.targetTrailY = moveY / distance;
      }
      cursorState.clientX = event.clientX;
      cursorState.clientY = event.clientY;
      cursorState.lastX = event.clientX;
      cursorState.lastY = event.clientY;
      cursorState.lastPointerTime = event.timeStamp;
      boardRectDirty = true;
    }
    scheduleRender();
  }

  function onPointerUp(event) {
    if (!piecePointer || !matchesPointer(event, piecePointer.id)) return;
    const wasDragging = pieceDragStarted;
    piecePointer = null;
    pieceDragStarted = false;
    if (wasDragging) onPointerMove(event);
  }

  document.addEventListener("pointerdown", onPointerDown, true);
  document.addEventListener("pointermove", onPointerMove, { passive: true, capture: true });
  document.addEventListener("pointerup", onPointerUp, true);
  document.addEventListener("pointercancel", onPointerUp, true);
  document.addEventListener("pointerout", event => {
    const board = findBoard(event.target);
    if (board && board === activeBoard && findBoard(event.relatedTarget) !== board) clearCursor();
  }, true);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clearCursor();
  });
  window.addEventListener("blur", clearCursor);
  window.addEventListener("resize", refreshBoardRect);
  window.addEventListener("scroll", refreshBoardRect, true);

  function update(nextSettings) {
    settings = nextSettings;
    const enabled = Boolean(settings.enabled && settings.boardCursorEnabled);
    document.documentElement.toggleAttribute("data-lfs-board-cursor-enabled", enabled);
    if (!enabled) {
      clearCursor();
      return;
    }
    if (!hasCursorVisual()) {
      clearCursor();
      return;
    }
    setCursorStyle();
    cursorSvg?.toggleAttribute("data-lfs-cursor-outline", Boolean(settings.boardCursorOutlineEnabled));
    cursorSvg?.toggleAttribute("data-lfs-cursor-dot", Boolean(settings.boardCursorPointerDotEnabled));
    if (activeBoard && settings.boardCursorOutlineEnabled) {
      observeHighlightLines(activeBoard);
      syncHighlightGapMask(boardRect);
    } else {
      disableCursorOutline();
    }
    if (activeBoard) scheduleRender();
  }

  globalThis.LichessBoardCursor = { update };
})();
});
