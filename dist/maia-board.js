// chessground-resize.mjs
var observers = /* @__PURE__ */ new WeakMap();
function disconnectChessgroundResize(element) {
  observers.get(element)?.disconnect();
  observers.delete(element);
}
var ChessgroundResizeObserver = class {
  constructor(callback) {
    this.observer = new globalThis.ResizeObserver(callback);
  }
  observe(element) {
    disconnectChessgroundResize(element);
    this.observer.observe(element);
    observers.set(element, this.observer);
  }
};

// node_modules/chessground/dist/types.js
var colors = ["white", "black"];
var files = ["a", "b", "c", "d", "e", "f", "g", "h"];
var ranks = ["1", "2", "3", "4", "5", "6", "7", "8"];

// node_modules/chessground/dist/util.js
var invRanks = [...ranks].reverse();
var allKeys = Array.prototype.concat(...files.map((c) => ranks.map((r) => c + r)));
var pos2key = (pos) => allKeys[8 * pos[0] + pos[1]];
var key2pos = (k) => [k.charCodeAt(0) - 97, k.charCodeAt(1) - 49];
var allPos = allKeys.map(key2pos);
function memo(f) {
  let v;
  const ret = () => {
    if (v === void 0)
      v = f();
    return v;
  };
  ret.clear = () => {
    v = void 0;
  };
  return ret;
}
var timer = () => {
  let startAt;
  return {
    start() {
      startAt = performance.now();
    },
    cancel() {
      startAt = void 0;
    },
    stop() {
      if (!startAt)
        return 0;
      const time = performance.now() - startAt;
      startAt = void 0;
      return time;
    }
  };
};
var opposite = (c) => c === "white" ? "black" : "white";
var distanceSq = (pos1, pos2) => {
  const dx = pos1[0] - pos2[0], dy = pos1[1] - pos2[1];
  return dx * dx + dy * dy;
};
var samePiece = (p1, p2) => p1.role === p2.role && p1.color === p2.color;
var posToTranslate = (bounds) => (pos, asWhite) => [
  (asWhite ? pos[0] : 7 - pos[0]) * bounds.width / 8,
  (asWhite ? 7 - pos[1] : pos[1]) * bounds.height / 8
];
var translate = (el, pos) => {
  el.style.transform = `translate(${pos[0]}px,${pos[1]}px)`;
};
var translateAndScale = (el, pos, scale = 1) => {
  el.style.transform = `translate(${pos[0]}px,${pos[1]}px) scale(${scale})`;
};
var setVisible = (el, v) => {
  el.style.visibility = v ? "visible" : "hidden";
};
var eventPosition = (e) => {
  var _a;
  if (e.clientX || e.clientX === 0)
    return [e.clientX, e.clientY];
  if ((_a = e.targetTouches) === null || _a === void 0 ? void 0 : _a[0])
    return [e.targetTouches[0].clientX, e.targetTouches[0].clientY];
  return;
};
var isRightButton = (e) => e.button === 2;
var createEl = (tagName, className) => {
  const el = document.createElement(tagName);
  if (className)
    el.className = className;
  return el;
};
function computeSquareCenter(key, asWhite, bounds) {
  const pos = key2pos(key);
  if (!asWhite) {
    pos[0] = 7 - pos[0];
    pos[1] = 7 - pos[1];
  }
  return [
    bounds.left + bounds.width * pos[0] / 8 + bounds.width / 16,
    bounds.top + bounds.height * (7 - pos[1]) / 8 + bounds.height / 16
  ];
}

// node_modules/chessground/dist/premove.js
var diff = (a, b) => Math.abs(a - b);
var pawn = (color) => (x1, y1, x2, y2) => diff(x1, x2) < 2 && (color === "white" ? (
  // allow 2 squares from first two ranks, for horde
  y2 === y1 + 1 || y1 <= 1 && y2 === y1 + 2 && x1 === x2
) : y2 === y1 - 1 || y1 >= 6 && y2 === y1 - 2 && x1 === x2);
var knight = (x1, y1, x2, y2) => {
  const xd = diff(x1, x2);
  const yd = diff(y1, y2);
  return xd === 1 && yd === 2 || xd === 2 && yd === 1;
};
var bishop = (x1, y1, x2, y2) => {
  return diff(x1, x2) === diff(y1, y2);
};
var rook = (x1, y1, x2, y2) => {
  return x1 === x2 || y1 === y2;
};
var queen = (x1, y1, x2, y2) => {
  return bishop(x1, y1, x2, y2) || rook(x1, y1, x2, y2);
};
var king = (color, rookFiles, canCastle) => (x1, y1, x2, y2) => diff(x1, x2) < 2 && diff(y1, y2) < 2 || canCastle && y1 === y2 && y1 === (color === "white" ? 0 : 7) && (x1 === 4 && (x2 === 2 && rookFiles.includes(0) || x2 === 6 && rookFiles.includes(7)) || rookFiles.includes(x2));
function rookFilesOf(pieces, color) {
  const backrank = color === "white" ? "1" : "8";
  const files2 = [];
  for (const [key, piece] of pieces) {
    if (key[1] === backrank && piece.color === color && piece.role === "rook") {
      files2.push(key2pos(key)[0]);
    }
  }
  return files2;
}
function premove(pieces, key, canCastle) {
  const piece = pieces.get(key);
  if (!piece)
    return [];
  const pos = key2pos(key), r = piece.role, mobility = r === "pawn" ? pawn(piece.color) : r === "knight" ? knight : r === "bishop" ? bishop : r === "rook" ? rook : r === "queen" ? queen : king(piece.color, rookFilesOf(pieces, piece.color), canCastle);
  return allPos.filter((pos2) => (pos[0] !== pos2[0] || pos[1] !== pos2[1]) && mobility(pos[0], pos[1], pos2[0], pos2[1])).map(pos2key);
}

// node_modules/chessground/dist/board.js
function callUserFunction(f, ...args) {
  if (f)
    setTimeout(() => f(...args), 1);
}
function toggleOrientation(state) {
  state.orientation = opposite(state.orientation);
  state.animation.current = state.draggable.current = state.selected = void 0;
}
function setPieces(state, pieces) {
  for (const [key, piece] of pieces) {
    if (piece)
      state.pieces.set(key, piece);
    else
      state.pieces.delete(key);
  }
}
function setCheck(state, color) {
  state.check = void 0;
  if (color === true)
    color = state.turnColor;
  if (color)
    for (const [k, p] of state.pieces) {
      if (p.role === "king" && p.color === color) {
        state.check = k;
      }
    }
}
function setPremove(state, orig, dest, meta) {
  unsetPredrop(state);
  state.premovable.current = [orig, dest];
  callUserFunction(state.premovable.events.set, orig, dest, meta);
}
function unsetPremove(state) {
  if (state.premovable.current) {
    state.premovable.current = void 0;
    callUserFunction(state.premovable.events.unset);
  }
}
function setPredrop(state, role, key) {
  unsetPremove(state);
  state.predroppable.current = { role, key };
  callUserFunction(state.predroppable.events.set, role, key);
}
function unsetPredrop(state) {
  const pd = state.predroppable;
  if (pd.current) {
    pd.current = void 0;
    callUserFunction(pd.events.unset);
  }
}
function tryAutoCastle(state, orig, dest) {
  if (!state.autoCastle)
    return false;
  const king2 = state.pieces.get(orig);
  if (!king2 || king2.role !== "king")
    return false;
  const origPos = key2pos(orig);
  const destPos = key2pos(dest);
  if (origPos[1] !== 0 && origPos[1] !== 7 || origPos[1] !== destPos[1])
    return false;
  if (origPos[0] === 4 && !state.pieces.has(dest)) {
    if (destPos[0] === 6)
      dest = pos2key([7, destPos[1]]);
    else if (destPos[0] === 2)
      dest = pos2key([0, destPos[1]]);
  }
  const rook2 = state.pieces.get(dest);
  if (!rook2 || rook2.color !== king2.color || rook2.role !== "rook")
    return false;
  state.pieces.delete(orig);
  state.pieces.delete(dest);
  if (origPos[0] < destPos[0]) {
    state.pieces.set(pos2key([6, destPos[1]]), king2);
    state.pieces.set(pos2key([5, destPos[1]]), rook2);
  } else {
    state.pieces.set(pos2key([2, destPos[1]]), king2);
    state.pieces.set(pos2key([3, destPos[1]]), rook2);
  }
  return true;
}
function baseMove(state, orig, dest) {
  const origPiece = state.pieces.get(orig), destPiece = state.pieces.get(dest);
  if (orig === dest || !origPiece)
    return false;
  const captured = destPiece && destPiece.color !== origPiece.color ? destPiece : void 0;
  if (dest === state.selected)
    unselect(state);
  callUserFunction(state.events.move, orig, dest, captured);
  if (!tryAutoCastle(state, orig, dest)) {
    state.pieces.set(dest, origPiece);
    state.pieces.delete(orig);
  }
  state.lastMove = [orig, dest];
  state.check = void 0;
  callUserFunction(state.events.change);
  return captured || true;
}
function baseNewPiece(state, piece, key, force) {
  if (state.pieces.has(key)) {
    if (force)
      state.pieces.delete(key);
    else
      return false;
  }
  callUserFunction(state.events.dropNewPiece, piece, key);
  state.pieces.set(key, piece);
  state.lastMove = [key];
  state.check = void 0;
  callUserFunction(state.events.change);
  state.movable.dests = void 0;
  state.turnColor = opposite(state.turnColor);
  return true;
}
function baseUserMove(state, orig, dest) {
  const result = baseMove(state, orig, dest);
  if (result) {
    state.movable.dests = void 0;
    state.turnColor = opposite(state.turnColor);
    state.animation.current = void 0;
  }
  return result;
}
function userMove(state, orig, dest) {
  if (canMove(state, orig, dest)) {
    const result = baseUserMove(state, orig, dest);
    if (result) {
      const holdTime = state.hold.stop();
      unselect(state);
      const metadata = {
        premove: false,
        ctrlKey: state.stats.ctrlKey,
        holdTime
      };
      if (result !== true)
        metadata.captured = result;
      callUserFunction(state.movable.events.after, orig, dest, metadata);
      return true;
    }
  } else if (canPremove(state, orig, dest)) {
    setPremove(state, orig, dest, {
      ctrlKey: state.stats.ctrlKey
    });
    unselect(state);
    return true;
  }
  unselect(state);
  return false;
}
function dropNewPiece(state, orig, dest, force) {
  const piece = state.pieces.get(orig);
  if (piece && (canDrop(state, orig, dest) || force)) {
    state.pieces.delete(orig);
    baseNewPiece(state, piece, dest, force);
    callUserFunction(state.movable.events.afterNewPiece, piece.role, dest, {
      premove: false,
      predrop: false
    });
  } else if (piece && canPredrop(state, orig, dest)) {
    setPredrop(state, piece.role, dest);
  } else {
    unsetPremove(state);
    unsetPredrop(state);
  }
  state.pieces.delete(orig);
  unselect(state);
}
function selectSquare(state, key, force) {
  callUserFunction(state.events.select, key);
  if (state.selected) {
    if (state.selected === key && !state.draggable.enabled) {
      unselect(state);
      state.hold.cancel();
      return;
    } else if ((state.selectable.enabled || force) && state.selected !== key) {
      if (userMove(state, state.selected, key)) {
        state.stats.dragged = false;
        return;
      }
    }
  }
  if ((state.selectable.enabled || state.draggable.enabled) && (isMovable(state, key) || isPremovable(state, key))) {
    setSelected(state, key);
    state.hold.start();
  }
}
function setSelected(state, key) {
  state.selected = key;
  if (isPremovable(state, key)) {
    if (!state.premovable.customDests) {
      state.premovable.dests = premove(state.pieces, key, state.premovable.castle);
    }
  } else
    state.premovable.dests = void 0;
}
function unselect(state) {
  state.selected = void 0;
  state.premovable.dests = void 0;
  state.hold.cancel();
}
function isMovable(state, orig) {
  const piece = state.pieces.get(orig);
  return !!piece && (state.movable.color === "both" || state.movable.color === piece.color && state.turnColor === piece.color);
}
var canMove = (state, orig, dest) => {
  var _a, _b;
  return orig !== dest && isMovable(state, orig) && (state.movable.free || !!((_b = (_a = state.movable.dests) === null || _a === void 0 ? void 0 : _a.get(orig)) === null || _b === void 0 ? void 0 : _b.includes(dest)));
};
function canDrop(state, orig, dest) {
  const piece = state.pieces.get(orig);
  return !!piece && (orig === dest || !state.pieces.has(dest)) && (state.movable.color === "both" || state.movable.color === piece.color && state.turnColor === piece.color);
}
function isPremovable(state, orig) {
  const piece = state.pieces.get(orig);
  return !!piece && state.premovable.enabled && state.movable.color === piece.color && state.turnColor !== piece.color;
}
function canPremove(state, orig, dest) {
  var _a, _b;
  const validPremoves = (_b = (_a = state.premovable.customDests) === null || _a === void 0 ? void 0 : _a.get(orig)) !== null && _b !== void 0 ? _b : premove(state.pieces, orig, state.premovable.castle);
  return orig !== dest && isPremovable(state, orig) && validPremoves.includes(dest);
}
function canPredrop(state, orig, dest) {
  const piece = state.pieces.get(orig);
  const destPiece = state.pieces.get(dest);
  return !!piece && (!destPiece || destPiece.color !== state.movable.color) && state.predroppable.enabled && (piece.role !== "pawn" || dest[1] !== "1" && dest[1] !== "8") && state.movable.color === piece.color && state.turnColor !== piece.color;
}
function isDraggable(state, orig) {
  const piece = state.pieces.get(orig);
  return !!piece && state.draggable.enabled && (state.movable.color === "both" || state.movable.color === piece.color && (state.turnColor === piece.color || state.premovable.enabled));
}
function playPremove(state) {
  const move3 = state.premovable.current;
  if (!move3)
    return false;
  const orig = move3[0], dest = move3[1];
  let success = false;
  if (canMove(state, orig, dest)) {
    const result = baseUserMove(state, orig, dest);
    if (result) {
      const metadata = { premove: true };
      if (result !== true)
        metadata.captured = result;
      callUserFunction(state.movable.events.after, orig, dest, metadata);
      success = true;
    }
  }
  unsetPremove(state);
  return success;
}
function playPredrop(state, validate) {
  const drop2 = state.predroppable.current;
  let success = false;
  if (!drop2)
    return false;
  if (validate(drop2)) {
    const piece = {
      role: drop2.role,
      color: state.movable.color
    };
    if (baseNewPiece(state, piece, drop2.key)) {
      callUserFunction(state.movable.events.afterNewPiece, drop2.role, drop2.key, {
        premove: false,
        predrop: true
      });
      success = true;
    }
  }
  unsetPredrop(state);
  return success;
}
function cancelMove(state) {
  unsetPremove(state);
  unsetPredrop(state);
  unselect(state);
}
function stop(state) {
  state.movable.color = state.movable.dests = state.animation.current = void 0;
  cancelMove(state);
}
function getKeyAtDomPos(pos, asWhite, bounds) {
  let file = Math.floor(8 * (pos[0] - bounds.left) / bounds.width);
  if (!asWhite)
    file = 7 - file;
  let rank = 7 - Math.floor(8 * (pos[1] - bounds.top) / bounds.height);
  if (!asWhite)
    rank = 7 - rank;
  return file >= 0 && file < 8 && rank >= 0 && rank < 8 ? pos2key([file, rank]) : void 0;
}
function getSnappedKeyAtDomPos(orig, pos, asWhite, bounds) {
  const origPos = key2pos(orig);
  const validSnapPos = allPos.filter((pos2) => queen(origPos[0], origPos[1], pos2[0], pos2[1]) || knight(origPos[0], origPos[1], pos2[0], pos2[1]));
  const validSnapCenters = validSnapPos.map((pos2) => computeSquareCenter(pos2key(pos2), asWhite, bounds));
  const validSnapDistances = validSnapCenters.map((pos2) => distanceSq(pos, pos2));
  const [, closestSnapIndex] = validSnapDistances.reduce((a, b, index) => a[0] < b ? a : [b, index], [validSnapDistances[0], 0]);
  return pos2key(validSnapPos[closestSnapIndex]);
}
var whitePov = (s) => s.orientation === "white";

// node_modules/chessground/dist/fen.js
var initial = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
var roles = {
  p: "pawn",
  r: "rook",
  n: "knight",
  b: "bishop",
  q: "queen",
  k: "king"
};
var letters = {
  pawn: "p",
  rook: "r",
  knight: "n",
  bishop: "b",
  queen: "q",
  king: "k"
};
function read(fen) {
  if (fen === "start")
    fen = initial;
  const pieces = /* @__PURE__ */ new Map();
  let row = 7, col = 0;
  for (const c of fen) {
    switch (c) {
      case " ":
      case "[":
        return pieces;
      case "/":
        --row;
        if (row < 0)
          return pieces;
        col = 0;
        break;
      case "~": {
        const piece = pieces.get(pos2key([col - 1, row]));
        if (piece)
          piece.promoted = true;
        break;
      }
      default: {
        const nb = c.charCodeAt(0);
        if (nb < 57)
          col += nb - 48;
        else {
          const role = c.toLowerCase();
          pieces.set(pos2key([col, row]), {
            role: roles[role],
            color: c === role ? "black" : "white"
          });
          ++col;
        }
      }
    }
  }
  return pieces;
}
function write(pieces) {
  return invRanks.map((y) => files.map((x) => {
    const piece = pieces.get(x + y);
    if (piece) {
      let p = letters[piece.role];
      if (piece.color === "white")
        p = p.toUpperCase();
      if (piece.promoted)
        p += "~";
      return p;
    } else
      return "1";
  }).join("")).join("/").replace(/1{2,}/g, (s) => s.length.toString());
}

// node_modules/chessground/dist/config.js
function applyAnimation(state, config) {
  if (config.animation) {
    deepMerge(state.animation, config.animation);
    if ((state.animation.duration || 0) < 70)
      state.animation.enabled = false;
  }
}
function configure(state, config) {
  var _a, _b, _c;
  if ((_a = config.movable) === null || _a === void 0 ? void 0 : _a.dests)
    state.movable.dests = void 0;
  if ((_b = config.drawable) === null || _b === void 0 ? void 0 : _b.autoShapes)
    state.drawable.autoShapes = [];
  deepMerge(state, config);
  if (config.fen) {
    state.pieces = read(config.fen);
    state.drawable.shapes = ((_c = config.drawable) === null || _c === void 0 ? void 0 : _c.shapes) || [];
  }
  if ("check" in config)
    setCheck(state, config.check || false);
  if ("lastMove" in config && !config.lastMove)
    state.lastMove = void 0;
  else if (config.lastMove)
    state.lastMove = config.lastMove;
  if (state.selected)
    setSelected(state, state.selected);
  applyAnimation(state, config);
  if (!state.movable.rookCastle && state.movable.dests) {
    const rank = state.movable.color === "white" ? "1" : "8", kingStartPos = "e" + rank, dests = state.movable.dests.get(kingStartPos), king2 = state.pieces.get(kingStartPos);
    if (!dests || !king2 || king2.role !== "king")
      return;
    state.movable.dests.set(kingStartPos, dests.filter((d) => !(d === "a" + rank && dests.includes("c" + rank)) && !(d === "h" + rank && dests.includes("g" + rank))));
  }
}
function deepMerge(base, extend) {
  for (const key in extend) {
    if (key === "__proto__" || key === "constructor" || !Object.prototype.hasOwnProperty.call(extend, key))
      continue;
    if (Object.prototype.hasOwnProperty.call(base, key) && isPlainObject(base[key]) && isPlainObject(extend[key]))
      deepMerge(base[key], extend[key]);
    else
      base[key] = extend[key];
  }
}
function isPlainObject(o) {
  if (typeof o !== "object" || o === null)
    return false;
  const proto = Object.getPrototypeOf(o);
  return proto === Object.prototype || proto === null;
}

// node_modules/chessground/dist/anim.js
var anim = (mutation, state) => state.animation.enabled ? animate(mutation, state) : render(mutation, state);
function render(mutation, state) {
  const result = mutation(state);
  state.dom.redraw();
  return result;
}
var makePiece = (key, piece) => ({
  key,
  pos: key2pos(key),
  piece
});
var closer = (piece, pieces) => pieces.sort((p1, p2) => distanceSq(piece.pos, p1.pos) - distanceSq(piece.pos, p2.pos))[0];
function computePlan(prevPieces, current) {
  const anims = /* @__PURE__ */ new Map(), animedOrigs = [], fadings = /* @__PURE__ */ new Map(), missings = [], news = [], prePieces = /* @__PURE__ */ new Map();
  let curP, preP, vector;
  for (const [k, p] of prevPieces) {
    prePieces.set(k, makePiece(k, p));
  }
  for (const key of allKeys) {
    curP = current.pieces.get(key);
    preP = prePieces.get(key);
    if (curP) {
      if (preP) {
        if (!samePiece(curP, preP.piece)) {
          missings.push(preP);
          news.push(makePiece(key, curP));
        }
      } else
        news.push(makePiece(key, curP));
    } else if (preP)
      missings.push(preP);
  }
  for (const newP of news) {
    preP = closer(newP, missings.filter((p) => samePiece(newP.piece, p.piece)));
    if (preP) {
      vector = [preP.pos[0] - newP.pos[0], preP.pos[1] - newP.pos[1]];
      anims.set(newP.key, vector.concat(vector));
      animedOrigs.push(preP.key);
    }
  }
  for (const p of missings) {
    if (!animedOrigs.includes(p.key))
      fadings.set(p.key, p.piece);
  }
  return {
    anims,
    fadings
  };
}
function step(state, now) {
  const cur = state.animation.current;
  if (cur === void 0) {
    if (!state.dom.destroyed)
      state.dom.redrawNow();
    return;
  }
  const rest = 1 - (now - cur.start) * cur.frequency;
  if (rest <= 0) {
    state.animation.current = void 0;
    state.dom.redrawNow();
  } else {
    const ease = easing(rest);
    for (const cfg of cur.plan.anims.values()) {
      cfg[2] = cfg[0] * ease;
      cfg[3] = cfg[1] * ease;
    }
    state.dom.redrawNow(true);
    requestAnimationFrame((now2 = performance.now()) => step(state, now2));
  }
}
function animate(mutation, state) {
  const prevPieces = new Map(state.pieces);
  const result = mutation(state);
  const plan = computePlan(prevPieces, state);
  if (plan.anims.size || plan.fadings.size) {
    const alreadyRunning = state.animation.current && state.animation.current.start;
    state.animation.current = {
      start: performance.now(),
      frequency: 1 / state.animation.duration,
      plan
    };
    if (!alreadyRunning)
      step(state, performance.now());
  } else {
    state.dom.redraw();
  }
  return result;
}
var easing = (t) => t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1;

// node_modules/chessground/dist/draw.js
var brushes = ["green", "red", "blue", "yellow"];
function start(state, e) {
  if (e.touches && e.touches.length > 1)
    return;
  e.stopPropagation();
  e.preventDefault();
  e.ctrlKey ? unselect(state) : cancelMove(state);
  const pos = eventPosition(e), orig = getKeyAtDomPos(pos, whitePov(state), state.dom.bounds());
  if (!orig)
    return;
  state.drawable.current = {
    orig,
    pos,
    brush: eventBrush(e),
    snapToValidMove: state.drawable.defaultSnapToValidMove
  };
  processDraw(state);
}
function processDraw(state) {
  requestAnimationFrame(() => {
    const cur = state.drawable.current;
    if (cur) {
      const keyAtDomPos = getKeyAtDomPos(cur.pos, whitePov(state), state.dom.bounds());
      if (!keyAtDomPos) {
        cur.snapToValidMove = false;
      }
      const mouseSq = cur.snapToValidMove ? getSnappedKeyAtDomPos(cur.orig, cur.pos, whitePov(state), state.dom.bounds()) : keyAtDomPos;
      if (mouseSq !== cur.mouseSq) {
        cur.mouseSq = mouseSq;
        cur.dest = mouseSq !== cur.orig ? mouseSq : void 0;
        state.dom.redrawNow();
      }
      processDraw(state);
    }
  });
}
function move(state, e) {
  if (state.drawable.current)
    state.drawable.current.pos = eventPosition(e);
}
function end(state) {
  const cur = state.drawable.current;
  if (cur) {
    if (cur.mouseSq)
      addShape(state.drawable, cur);
    cancel(state);
  }
}
function cancel(state) {
  if (state.drawable.current) {
    state.drawable.current = void 0;
    state.dom.redraw();
  }
}
function clear(state) {
  if (state.drawable.shapes.length) {
    state.drawable.shapes = [];
    state.dom.redraw();
    onChange(state.drawable);
  }
}
function eventBrush(e) {
  var _a;
  const modA = (e.shiftKey || e.ctrlKey) && isRightButton(e);
  const modB = e.altKey || e.metaKey || ((_a = e.getModifierState) === null || _a === void 0 ? void 0 : _a.call(e, "AltGraph"));
  return brushes[(modA ? 1 : 0) + (modB ? 2 : 0)];
}
function addShape(drawable, cur) {
  const sameShape = (s) => s.orig === cur.orig && s.dest === cur.dest;
  const similar = drawable.shapes.find(sameShape);
  if (similar)
    drawable.shapes = drawable.shapes.filter((s) => !sameShape(s));
  if (!similar || similar.brush !== cur.brush)
    drawable.shapes.push({
      orig: cur.orig,
      dest: cur.dest,
      brush: cur.brush
    });
  onChange(drawable);
}
function onChange(drawable) {
  if (drawable.onChange)
    drawable.onChange(drawable.shapes);
}

// node_modules/chessground/dist/drag.js
function start2(s, e) {
  if (!(s.trustAllEvents || e.isTrusted))
    return;
  if (e.buttons !== void 0 && e.buttons > 1)
    return;
  if (e.touches && e.touches.length > 1)
    return;
  const bounds = s.dom.bounds(), position = eventPosition(e), orig = getKeyAtDomPos(position, whitePov(s), bounds);
  if (!orig)
    return;
  const piece = s.pieces.get(orig);
  const previouslySelected = s.selected;
  if (!previouslySelected && s.drawable.enabled && (s.drawable.eraseOnClick || !piece || piece.color !== s.turnColor))
    clear(s);
  if (e.cancelable !== false && (!e.touches || s.blockTouchScroll || piece || previouslySelected || pieceCloseTo(s, position)))
    e.preventDefault();
  else if (e.touches)
    return;
  const hadPremove = !!s.premovable.current;
  const hadPredrop = !!s.predroppable.current;
  s.stats.ctrlKey = e.ctrlKey;
  if (s.selected && canMove(s, s.selected, orig)) {
    anim((state) => selectSquare(state, orig), s);
  } else {
    selectSquare(s, orig);
  }
  const stillSelected = s.selected === orig;
  const element = pieceElementByKey(s, orig);
  if (piece && element && stillSelected && isDraggable(s, orig)) {
    s.draggable.current = {
      orig,
      piece,
      origPos: position,
      pos: position,
      started: s.draggable.autoDistance && s.stats.dragged,
      element,
      previouslySelected,
      originTarget: e.target,
      keyHasChanged: false
    };
    element.cgDragging = true;
    element.classList.add("dragging");
    const ghost = s.dom.elements.ghost;
    if (ghost) {
      ghost.className = `ghost ${piece.color} ${piece.role}`;
      translate(ghost, posToTranslate(bounds)(key2pos(orig), whitePov(s)));
      setVisible(ghost, true);
    }
    processDrag(s);
  } else {
    if (hadPremove)
      unsetPremove(s);
    if (hadPredrop)
      unsetPredrop(s);
  }
  s.dom.redraw();
}
function pieceCloseTo(s, pos) {
  const asWhite = whitePov(s), bounds = s.dom.bounds(), radiusSq = Math.pow(bounds.width / 8, 2);
  for (const key of s.pieces.keys()) {
    const center = computeSquareCenter(key, asWhite, bounds);
    if (distanceSq(center, pos) <= radiusSq)
      return true;
  }
  return false;
}
function dragNewPiece(s, piece, e, force) {
  const key = "a0";
  s.pieces.set(key, piece);
  s.dom.redraw();
  const position = eventPosition(e);
  s.draggable.current = {
    orig: key,
    piece,
    origPos: position,
    pos: position,
    started: true,
    element: () => pieceElementByKey(s, key),
    originTarget: e.target,
    newPiece: true,
    force: !!force,
    keyHasChanged: false
  };
  processDrag(s);
}
function processDrag(s) {
  requestAnimationFrame(() => {
    var _a;
    const cur = s.draggable.current;
    if (!cur)
      return;
    if ((_a = s.animation.current) === null || _a === void 0 ? void 0 : _a.plan.anims.has(cur.orig))
      s.animation.current = void 0;
    const origPiece = s.pieces.get(cur.orig);
    if (!origPiece || !samePiece(origPiece, cur.piece))
      cancel2(s);
    else {
      if (!cur.started && distanceSq(cur.pos, cur.origPos) >= Math.pow(s.draggable.distance, 2))
        cur.started = true;
      if (cur.started) {
        if (typeof cur.element === "function") {
          const found = cur.element();
          if (!found)
            return;
          found.cgDragging = true;
          found.classList.add("dragging");
          cur.element = found;
        }
        const bounds = s.dom.bounds();
        translate(cur.element, [
          cur.pos[0] - bounds.left - bounds.width / 16,
          cur.pos[1] - bounds.top - bounds.height / 16
        ]);
        cur.keyHasChanged || (cur.keyHasChanged = cur.orig !== getKeyAtDomPos(cur.pos, whitePov(s), bounds));
      }
    }
    processDrag(s);
  });
}
function move2(s, e) {
  if (s.draggable.current && (!e.touches || e.touches.length < 2)) {
    s.draggable.current.pos = eventPosition(e);
  }
}
function end2(s, e) {
  const cur = s.draggable.current;
  if (!cur)
    return;
  if (e.type === "touchend" && e.cancelable !== false)
    e.preventDefault();
  if (e.type === "touchend" && cur.originTarget !== e.target && !cur.newPiece) {
    s.draggable.current = void 0;
    return;
  }
  unsetPremove(s);
  unsetPredrop(s);
  const eventPos = eventPosition(e) || cur.pos;
  const dest = getKeyAtDomPos(eventPos, whitePov(s), s.dom.bounds());
  if (dest && cur.started && cur.orig !== dest) {
    if (cur.newPiece)
      dropNewPiece(s, cur.orig, dest, cur.force);
    else {
      s.stats.ctrlKey = e.ctrlKey;
      if (userMove(s, cur.orig, dest))
        s.stats.dragged = true;
    }
  } else if (cur.newPiece) {
    s.pieces.delete(cur.orig);
  } else if (s.draggable.deleteOnDropOff && !dest) {
    s.pieces.delete(cur.orig);
    callUserFunction(s.events.change);
  }
  if ((cur.orig === cur.previouslySelected || cur.keyHasChanged) && (cur.orig === dest || !dest))
    unselect(s);
  else if (!s.selectable.enabled)
    unselect(s);
  removeDragElements(s);
  s.draggable.current = void 0;
  s.dom.redraw();
}
function cancel2(s) {
  const cur = s.draggable.current;
  if (cur) {
    if (cur.newPiece)
      s.pieces.delete(cur.orig);
    s.draggable.current = void 0;
    unselect(s);
    removeDragElements(s);
    s.dom.redraw();
  }
}
function removeDragElements(s) {
  const e = s.dom.elements;
  if (e.ghost)
    setVisible(e.ghost, false);
}
function pieceElementByKey(s, key) {
  let el = s.dom.elements.board.firstChild;
  while (el) {
    if (el.cgKey === key && el.tagName === "PIECE")
      return el;
    el = el.nextSibling;
  }
  return;
}

// node_modules/chessground/dist/explosion.js
function explosion(state, keys) {
  state.exploding = { stage: 1, keys };
  state.dom.redraw();
  setTimeout(() => {
    setStage(state, 2);
    setTimeout(() => setStage(state, void 0), 120);
  }, 120);
}
function setStage(state, stage) {
  if (state.exploding) {
    if (stage)
      state.exploding.stage = stage;
    else
      state.exploding = void 0;
    state.dom.redraw();
  }
}

// node_modules/chessground/dist/api.js
function start3(state, redrawAll) {
  function toggleOrientation2() {
    toggleOrientation(state);
    redrawAll();
  }
  return {
    set(config) {
      if (config.orientation && config.orientation !== state.orientation)
        toggleOrientation2();
      applyAnimation(state, config);
      (config.fen ? anim : render)((state2) => configure(state2, config), state);
    },
    state,
    getFen: () => write(state.pieces),
    toggleOrientation: toggleOrientation2,
    setPieces(pieces) {
      anim((state2) => setPieces(state2, pieces), state);
    },
    selectSquare(key, force) {
      if (key)
        anim((state2) => selectSquare(state2, key, force), state);
      else if (state.selected) {
        unselect(state);
        state.dom.redraw();
      }
    },
    move(orig, dest) {
      anim((state2) => baseMove(state2, orig, dest), state);
    },
    newPiece(piece, key) {
      anim((state2) => baseNewPiece(state2, piece, key), state);
    },
    playPremove() {
      if (state.premovable.current) {
        if (anim(playPremove, state))
          return true;
        state.dom.redraw();
      }
      return false;
    },
    playPredrop(validate) {
      if (state.predroppable.current) {
        const result = playPredrop(state, validate);
        state.dom.redraw();
        return result;
      }
      return false;
    },
    cancelPremove() {
      render(unsetPremove, state);
    },
    cancelPredrop() {
      render(unsetPredrop, state);
    },
    cancelMove() {
      render((state2) => {
        cancelMove(state2);
        cancel2(state2);
      }, state);
    },
    stop() {
      render((state2) => {
        stop(state2);
        cancel2(state2);
      }, state);
    },
    explode(keys) {
      explosion(state, keys);
    },
    setAutoShapes(shapes) {
      render((state2) => state2.drawable.autoShapes = shapes, state);
    },
    setShapes(shapes) {
      render((state2) => state2.drawable.shapes = shapes, state);
    },
    getKeyAtDomPos(pos) {
      return getKeyAtDomPos(pos, whitePov(state), state.dom.bounds());
    },
    redrawAll,
    dragNewPiece(piece, event, force) {
      dragNewPiece(state, piece, event, force);
    },
    destroy() {
      stop(state);
      state.dom.unbind && state.dom.unbind();
      state.dom.destroyed = true;
    }
  };
}

// node_modules/chessground/dist/state.js
function defaults() {
  return {
    pieces: read(initial),
    orientation: "white",
    turnColor: "white",
    coordinates: true,
    coordinatesOnSquares: false,
    ranksPosition: "right",
    autoCastle: true,
    viewOnly: false,
    disableContextMenu: false,
    addPieceZIndex: false,
    blockTouchScroll: false,
    pieceKey: false,
    trustAllEvents: false,
    highlight: {
      lastMove: true,
      check: true
    },
    animation: {
      enabled: true,
      duration: 200
    },
    movable: {
      free: true,
      color: "both",
      showDests: true,
      events: {},
      rookCastle: true
    },
    premovable: {
      enabled: true,
      showDests: true,
      castle: true,
      events: {}
    },
    predroppable: {
      enabled: false,
      events: {}
    },
    draggable: {
      enabled: true,
      distance: 3,
      autoDistance: true,
      showGhost: true,
      deleteOnDropOff: false
    },
    dropmode: {
      active: false
    },
    selectable: {
      enabled: true
    },
    stats: {
      // on touchscreen, default to "tap-tap" moves
      // instead of drag
      dragged: !("ontouchstart" in window)
    },
    events: {},
    drawable: {
      enabled: true,
      // can draw
      visible: true,
      // can view
      defaultSnapToValidMove: true,
      eraseOnClick: true,
      shapes: [],
      autoShapes: [],
      brushes: {
        green: { key: "g", color: "#15781B", opacity: 1, lineWidth: 10 },
        red: { key: "r", color: "#882020", opacity: 1, lineWidth: 10 },
        blue: { key: "b", color: "#003088", opacity: 1, lineWidth: 10 },
        yellow: { key: "y", color: "#e68f00", opacity: 1, lineWidth: 10 },
        paleBlue: { key: "pb", color: "#003088", opacity: 0.4, lineWidth: 15 },
        paleGreen: { key: "pg", color: "#15781B", opacity: 0.4, lineWidth: 15 },
        paleRed: { key: "pr", color: "#882020", opacity: 0.4, lineWidth: 15 },
        paleGrey: {
          key: "pgr",
          color: "#4a4a4a",
          opacity: 0.35,
          lineWidth: 15
        },
        purple: { key: "purple", color: "#68217a", opacity: 0.65, lineWidth: 10 },
        pink: { key: "pink", color: "#ee2080", opacity: 0.5, lineWidth: 10 },
        white: { key: "white", color: "white", opacity: 1, lineWidth: 10 }
      },
      prevSvgHash: ""
    },
    hold: timer()
  };
}

// node_modules/chessground/dist/svg.js
var hilites = {
  hilitePrimary: { key: "hilitePrimary", color: "#3291ff", opacity: 1, lineWidth: 1 },
  hiliteWhite: { key: "hiliteWhite", color: "#ffffff", opacity: 1, lineWidth: 1 }
};
function createDefs() {
  const defs = createElement("defs");
  const filter = setAttributes(createElement("filter"), { id: "cg-filter-blur" });
  filter.appendChild(setAttributes(createElement("feGaussianBlur"), { stdDeviation: "0.019" }));
  defs.appendChild(filter);
  return defs;
}
function renderSvg(state, shapesEl, customsEl) {
  var _a;
  const d = state.drawable, curD = d.current, cur = curD && curD.mouseSq ? curD : void 0, dests = /* @__PURE__ */ new Map(), bounds = state.dom.bounds(), nonPieceAutoShapes = d.autoShapes.filter((autoShape) => !autoShape.piece);
  for (const s of d.shapes.concat(nonPieceAutoShapes).concat(cur ? [cur] : [])) {
    if (!s.dest)
      continue;
    const sources = (_a = dests.get(s.dest)) !== null && _a !== void 0 ? _a : /* @__PURE__ */ new Set(), from = pos2user(orient(key2pos(s.orig), state.orientation), bounds), to = pos2user(orient(key2pos(s.dest), state.orientation), bounds);
    sources.add(moveAngle(from, to));
    dests.set(s.dest, sources);
  }
  const shapes = d.shapes.concat(nonPieceAutoShapes).map((s) => {
    return {
      shape: s,
      current: false,
      hash: shapeHash(s, isShort(s.dest, dests), false, bounds)
    };
  });
  if (cur)
    shapes.push({
      shape: cur,
      current: true,
      hash: shapeHash(cur, isShort(cur.dest, dests), true, bounds)
    });
  const fullHash = shapes.map((sc) => sc.hash).join(";");
  if (fullHash === state.drawable.prevSvgHash)
    return;
  state.drawable.prevSvgHash = fullHash;
  const defsEl = shapesEl.querySelector("defs");
  syncDefs(d, shapes, defsEl);
  syncShapes(shapes, shapesEl.querySelector("g"), customsEl.querySelector("g"), (s) => renderShape(state, s, d.brushes, dests, bounds));
}
function syncDefs(d, shapes, defsEl) {
  var _a;
  const brushes2 = /* @__PURE__ */ new Map();
  let brush;
  for (const s of shapes.filter((s2) => s2.shape.dest && s2.shape.brush)) {
    brush = makeCustomBrush(d.brushes[s.shape.brush], s.shape.modifiers);
    if ((_a = s.shape.modifiers) === null || _a === void 0 ? void 0 : _a.hilite)
      brushes2.set(hilite(brush).key, hilite(brush));
    brushes2.set(brush.key, brush);
  }
  const keysInDom = /* @__PURE__ */ new Set();
  let el = defsEl.firstElementChild;
  while (el) {
    keysInDom.add(el.getAttribute("cgKey"));
    el = el.nextElementSibling;
  }
  for (const [key, brush2] of brushes2.entries()) {
    if (!keysInDom.has(key))
      defsEl.appendChild(renderMarker(brush2));
  }
}
function syncShapes(syncables, shapes, customs, renderShape3) {
  const hashesInDom = /* @__PURE__ */ new Map();
  for (const sc of syncables)
    hashesInDom.set(sc.hash, false);
  for (const root of [shapes, customs]) {
    const toRemove = [];
    let el = root.firstElementChild, elHash;
    while (el) {
      elHash = el.getAttribute("cgHash");
      if (hashesInDom.has(elHash))
        hashesInDom.set(elHash, true);
      else
        toRemove.push(el);
      el = el.nextElementSibling;
    }
    for (const el2 of toRemove)
      root.removeChild(el2);
  }
  for (const sc of syncables.filter((s) => !hashesInDom.get(s.hash))) {
    for (const svg of renderShape3(sc)) {
      if (svg.isCustom)
        customs.appendChild(svg.el);
      else
        shapes.appendChild(svg.el);
    }
  }
}
function shapeHash({ orig, dest, brush, piece, modifiers, customSvg, label }, shorten, current, bounds) {
  var _a, _b;
  return [
    bounds.width,
    bounds.height,
    current,
    orig,
    dest,
    brush,
    shorten && "-",
    piece && pieceHash(piece),
    modifiers && modifiersHash(modifiers),
    customSvg && `custom-${textHash(customSvg.html)},${(_b = (_a = customSvg.center) === null || _a === void 0 ? void 0 : _a[0]) !== null && _b !== void 0 ? _b : "o"}`,
    label && `label-${textHash(label.text)}`
  ].filter((x) => x).join(",");
}
function pieceHash(piece) {
  return [piece.color, piece.role, piece.scale].filter((x) => x).join(",");
}
function modifiersHash(m) {
  return [m.lineWidth, m.hilite && "*"].filter((x) => x).join(",");
}
function textHash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h << 5) - h + s.charCodeAt(i) >>> 0;
  }
  return h.toString();
}
function renderShape(state, { shape, current, hash: hash2 }, brushes2, dests, bounds) {
  var _a, _b;
  const from = pos2user(orient(key2pos(shape.orig), state.orientation), bounds), to = shape.dest ? pos2user(orient(key2pos(shape.dest), state.orientation), bounds) : from, brush = shape.brush && makeCustomBrush(brushes2[shape.brush], shape.modifiers), slots = dests.get(shape.dest), svgs = [];
  if (brush) {
    const el = setAttributes(createElement("g"), { cgHash: hash2 });
    svgs.push({ el });
    if (from[0] !== to[0] || from[1] !== to[1])
      el.appendChild(renderArrow(shape, brush, from, to, current, isShort(shape.dest, dests)));
    else
      el.appendChild(renderCircle(brushes2[shape.brush], from, current, bounds));
  }
  if (shape.label) {
    const label = shape.label;
    (_a = label.fill) !== null && _a !== void 0 ? _a : label.fill = shape.brush && brushes2[shape.brush].color;
    const corner = shape.brush ? void 0 : "tr";
    svgs.push({ el: renderLabel(label, hash2, from, to, slots, corner), isCustom: true });
  }
  if (shape.customSvg) {
    const on = (_b = shape.customSvg.center) !== null && _b !== void 0 ? _b : "orig";
    const [x, y] = on === "label" ? labelCoords(from, to, slots).map((c) => c - 0.5) : on === "dest" ? to : from;
    const el = setAttributes(createElement("g"), { transform: `translate(${x},${y})`, cgHash: hash2 });
    el.innerHTML = `<svg width="1" height="1" viewBox="0 0 100 100">${shape.customSvg.html}</svg>`;
    svgs.push({ el, isCustom: true });
  }
  return svgs;
}
function renderCircle(brush, at, current, bounds) {
  const widths = circleWidth(), radius = (bounds.width + bounds.height) / (4 * Math.max(bounds.width, bounds.height));
  return setAttributes(createElement("circle"), {
    stroke: brush.color,
    "stroke-width": widths[current ? 0 : 1],
    fill: "none",
    opacity: opacity(brush, current),
    cx: at[0],
    cy: at[1],
    r: radius - widths[1] / 2
  });
}
function hilite(brush) {
  return ["#ffffff", "#fff", "white"].includes(brush.color) ? hilites["hilitePrimary"] : hilites["hiliteWhite"];
}
function renderArrow(s, brush, from, to, current, shorten) {
  var _a;
  function renderLine(isHilite) {
    var _a2;
    const m = arrowMargin(shorten && !current), dx = to[0] - from[0], dy = to[1] - from[1], angle = Math.atan2(dy, dx), xo = Math.cos(angle) * m, yo = Math.sin(angle) * m;
    return setAttributes(createElement("line"), {
      stroke: isHilite ? hilite(brush).color : brush.color,
      "stroke-width": lineWidth(brush, current) + (isHilite ? 0.04 : 0),
      "stroke-linecap": "round",
      "marker-end": `url(#arrowhead-${isHilite ? hilite(brush).key : brush.key})`,
      opacity: ((_a2 = s.modifiers) === null || _a2 === void 0 ? void 0 : _a2.hilite) ? 1 : opacity(brush, current),
      x1: from[0],
      y1: from[1],
      x2: to[0] - xo,
      y2: to[1] - yo
    });
  }
  if (!((_a = s.modifiers) === null || _a === void 0 ? void 0 : _a.hilite))
    return renderLine(false);
  const g = createElement("g");
  const blurred = setAttributes(createElement("g"), { filter: "url(#cg-filter-blur)" });
  blurred.appendChild(filterBox(from, to));
  blurred.appendChild(renderLine(true));
  g.appendChild(blurred);
  g.appendChild(renderLine(false));
  return g;
}
function renderMarker(brush) {
  const marker = setAttributes(createElement("marker"), {
    id: "arrowhead-" + brush.key,
    orient: "auto",
    overflow: "visible",
    markerWidth: 4,
    markerHeight: 4,
    refX: brush.key.startsWith("hilite") ? 1.86 : 2.05,
    refY: 2
  });
  marker.appendChild(setAttributes(createElement("path"), {
    d: "M0,0 V4 L3,2 Z",
    fill: brush.color
  }));
  marker.setAttribute("cgKey", brush.key);
  return marker;
}
function renderLabel(label, hash2, from, to, slots, corner) {
  var _a;
  const labelSize = 0.4, fontSize = labelSize * 0.75 ** label.text.length, at = labelCoords(from, to, slots), cornerOff = corner === "tr" ? 0.4 : 0, g = setAttributes(createElement("g"), {
    transform: `translate(${at[0] + cornerOff},${at[1] - cornerOff})`,
    cgHash: hash2
  });
  g.appendChild(setAttributes(createElement("circle"), {
    r: labelSize / 2,
    "fill-opacity": corner ? 1 : 0.8,
    "stroke-opacity": corner ? 1 : 0.7,
    "stroke-width": 0.03,
    fill: (_a = label.fill) !== null && _a !== void 0 ? _a : "#666",
    stroke: "white"
  }));
  const labelEl = setAttributes(createElement("text"), {
    "font-size": fontSize,
    "font-family": "Noto Sans",
    "text-anchor": "middle",
    fill: "white",
    y: 0.13 * 0.75 ** label.text.length
  });
  labelEl.innerHTML = label.text;
  g.appendChild(labelEl);
  return g;
}
function orient(pos, color) {
  return color === "white" ? pos : [7 - pos[0], 7 - pos[1]];
}
function isShort(dest, dests) {
  return true === (dest && dests.has(dest) && dests.get(dest).size > 1);
}
function createElement(tagName) {
  return document.createElementNS("http://www.w3.org/2000/svg", tagName);
}
function setAttributes(el, attrs) {
  for (const key in attrs) {
    if (Object.prototype.hasOwnProperty.call(attrs, key))
      el.setAttribute(key, attrs[key]);
  }
  return el;
}
function makeCustomBrush(base, modifiers) {
  return !modifiers ? base : {
    color: base.color,
    opacity: Math.round(base.opacity * 10) / 10,
    lineWidth: Math.round(modifiers.lineWidth || base.lineWidth),
    key: [base.key, modifiers.lineWidth].filter((x) => x).join("")
  };
}
function circleWidth() {
  return [3 / 64, 4 / 64];
}
function lineWidth(brush, current) {
  return (brush.lineWidth || 10) * (current ? 0.85 : 1) / 64;
}
function opacity(brush, current) {
  return (brush.opacity || 1) * (current ? 0.9 : 1);
}
function arrowMargin(shorten) {
  return (shorten ? 20 : 10) / 64;
}
function pos2user(pos, bounds) {
  const xScale = Math.min(1, bounds.width / bounds.height);
  const yScale = Math.min(1, bounds.height / bounds.width);
  return [(pos[0] - 3.5) * xScale, (3.5 - pos[1]) * yScale];
}
function filterBox(from, to) {
  const box = {
    from: [Math.floor(Math.min(from[0], to[0])), Math.floor(Math.min(from[1], to[1]))],
    to: [Math.ceil(Math.max(from[0], to[0])), Math.ceil(Math.max(from[1], to[1]))]
  };
  return setAttributes(createElement("rect"), {
    x: box.from[0],
    y: box.from[1],
    width: box.to[0] - box.from[0],
    height: box.to[1] - box.from[1],
    fill: "none",
    stroke: "none"
  });
}
function moveAngle(from, to, asSlot = true) {
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0]) + Math.PI;
  return asSlot ? (Math.round(angle * 8 / Math.PI) + 16) % 16 : angle;
}
function dist(from, to) {
  return Math.sqrt([from[0] - to[0], from[1] - to[1]].reduce((acc, x) => acc + x * x, 0));
}
function labelCoords(from, to, slots) {
  let mag = dist(from, to);
  const angle = moveAngle(from, to, false);
  if (slots) {
    mag -= 33 / 64;
    if (slots.size > 1) {
      mag -= 10 / 64;
      const slot = moveAngle(from, to);
      if (slots.has((slot + 1) % 16) || slots.has((slot + 15) % 16)) {
        if (slot & 1)
          mag -= 0.4;
      }
    }
  }
  return [from[0] - Math.cos(angle) * mag, from[1] - Math.sin(angle) * mag].map((c) => c + 0.5);
}

// node_modules/chessground/dist/wrap.js
function renderWrap(element, s) {
  element.innerHTML = "";
  element.classList.add("cg-wrap");
  for (const c of colors)
    element.classList.toggle("orientation-" + c, s.orientation === c);
  element.classList.toggle("manipulable", !s.viewOnly);
  const container = createEl("cg-container");
  element.appendChild(container);
  const board = createEl("cg-board");
  container.appendChild(board);
  let svg;
  let customSvg;
  let autoPieces;
  if (s.drawable.visible) {
    svg = setAttributes(createElement("svg"), {
      class: "cg-shapes",
      viewBox: "-4 -4 8 8",
      preserveAspectRatio: "xMidYMid slice"
    });
    svg.appendChild(createDefs());
    svg.appendChild(createElement("g"));
    customSvg = setAttributes(createElement("svg"), {
      class: "cg-custom-svgs",
      viewBox: "-3.5 -3.5 8 8",
      preserveAspectRatio: "xMidYMid slice"
    });
    customSvg.appendChild(createElement("g"));
    autoPieces = createEl("cg-auto-pieces");
    container.appendChild(svg);
    container.appendChild(customSvg);
    container.appendChild(autoPieces);
  }
  if (s.coordinates) {
    const orientClass = s.orientation === "black" ? " black" : "";
    const ranksPositionClass = s.ranksPosition === "left" ? " left" : "";
    if (s.coordinatesOnSquares) {
      const rankN = s.orientation === "white" ? (i) => i + 1 : (i) => 8 - i;
      files.forEach((f, i) => container.appendChild(renderCoords(ranks.map((r) => f + r), "squares rank" + rankN(i) + orientClass + ranksPositionClass)));
    } else {
      container.appendChild(renderCoords(ranks, "ranks" + orientClass + ranksPositionClass));
      container.appendChild(renderCoords(files, "files" + orientClass));
    }
  }
  let ghost;
  if (s.draggable.enabled && s.draggable.showGhost) {
    ghost = createEl("piece", "ghost");
    setVisible(ghost, false);
    container.appendChild(ghost);
  }
  return {
    board,
    container,
    wrap: element,
    ghost,
    svg,
    customSvg,
    autoPieces
  };
}
function renderCoords(elems, className) {
  const el = createEl("coords", className);
  let f;
  for (const elem of elems) {
    f = createEl("coord");
    f.textContent = elem;
    el.appendChild(f);
  }
  return el;
}

// node_modules/chessground/dist/drop.js
function drop(s, e) {
  if (!s.dropmode.active)
    return;
  unsetPremove(s);
  unsetPredrop(s);
  const piece = s.dropmode.piece;
  if (piece) {
    s.pieces.set("a0", piece);
    const position = eventPosition(e);
    const dest = position && getKeyAtDomPos(position, whitePov(s), s.dom.bounds());
    if (dest)
      dropNewPiece(s, "a0", dest);
  }
  s.dom.redraw();
}

// node_modules/chessground/dist/events.js
function bindBoard(s, onResize) {
  const boardEl = s.dom.elements.board;
  if ("ResizeObserver" in window)
    new ChessgroundResizeObserver(onResize).observe(s.dom.elements.wrap);
  if (s.disableContextMenu || s.drawable.enabled) {
    boardEl.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  if (s.viewOnly)
    return;
  const onStart = startDragOrDraw(s);
  boardEl.addEventListener("touchstart", onStart, {
    passive: false
  });
  boardEl.addEventListener("mousedown", onStart, {
    passive: false
  });
}
function bindDocument(s, onResize) {
  const unbinds = [];
  if (!("ResizeObserver" in window))
    unbinds.push(unbindable(document.body, "chessground.resize", onResize));
  if (!s.viewOnly) {
    const onmove = dragOrDraw(s, move2, move);
    const onend = dragOrDraw(s, end2, end);
    for (const ev of ["touchmove", "mousemove"])
      unbinds.push(unbindable(document, ev, onmove));
    for (const ev of ["touchend", "mouseup"])
      unbinds.push(unbindable(document, ev, onend));
    const onScroll = () => s.dom.bounds.clear();
    unbinds.push(unbindable(document, "scroll", onScroll, { capture: true, passive: true }));
    unbinds.push(unbindable(window, "resize", onScroll, { passive: true }));
  }
  return () => unbinds.forEach((f) => f());
}
function unbindable(el, eventName, callback, options) {
  el.addEventListener(eventName, callback, options);
  return () => el.removeEventListener(eventName, callback, options);
}
var startDragOrDraw = (s) => (e) => {
  if (s.draggable.current)
    cancel2(s);
  else if (s.drawable.current)
    cancel(s);
  else if (e.shiftKey || isRightButton(e)) {
    if (s.drawable.enabled)
      start(s, e);
  } else if (!s.viewOnly) {
    if (s.dropmode.active)
      drop(s, e);
    else
      start2(s, e);
  }
};
var dragOrDraw = (s, withDrag, withDraw) => (e) => {
  if (s.drawable.current) {
    if (s.drawable.enabled)
      withDraw(s, e);
  } else if (!s.viewOnly)
    withDrag(s, e);
};

// node_modules/chessground/dist/render.js
function render2(s) {
  const asWhite = whitePov(s), posToTranslate2 = posToTranslate(s.dom.bounds()), boardEl = s.dom.elements.board, pieces = s.pieces, curAnim = s.animation.current, anims = curAnim ? curAnim.plan.anims : /* @__PURE__ */ new Map(), fadings = curAnim ? curAnim.plan.fadings : /* @__PURE__ */ new Map(), curDrag = s.draggable.current, squares = computeSquareClasses(s), samePieces = /* @__PURE__ */ new Set(), sameSquares = /* @__PURE__ */ new Set(), movedPieces = /* @__PURE__ */ new Map(), movedSquares = /* @__PURE__ */ new Map();
  let k, el, pieceAtKey, elPieceName, anim2, fading, pMvdset, pMvd, sMvdset, sMvd;
  el = boardEl.firstChild;
  while (el) {
    k = el.cgKey;
    if (isPieceNode(el)) {
      pieceAtKey = pieces.get(k);
      anim2 = anims.get(k);
      fading = fadings.get(k);
      elPieceName = el.cgPiece;
      if (el.cgDragging && (!curDrag || curDrag.orig !== k)) {
        el.classList.remove("dragging");
        translate(el, posToTranslate2(key2pos(k), asWhite));
        el.cgDragging = false;
      }
      if (!fading && el.cgFading) {
        el.cgFading = false;
        el.classList.remove("fading");
      }
      if (pieceAtKey) {
        if (anim2 && el.cgAnimating && elPieceName === pieceNameOf(pieceAtKey)) {
          const pos = key2pos(k);
          pos[0] += anim2[2];
          pos[1] += anim2[3];
          el.classList.add("anim");
          translate(el, posToTranslate2(pos, asWhite));
        } else if (el.cgAnimating) {
          el.cgAnimating = false;
          el.classList.remove("anim");
          translate(el, posToTranslate2(key2pos(k), asWhite));
          if (s.addPieceZIndex)
            el.style.zIndex = posZIndex(key2pos(k), asWhite);
        }
        if (elPieceName === pieceNameOf(pieceAtKey) && (!fading || !el.cgFading)) {
          samePieces.add(k);
        } else {
          if (fading && elPieceName === pieceNameOf(fading)) {
            el.classList.add("fading");
            el.cgFading = true;
          } else {
            appendValue(movedPieces, elPieceName, el);
          }
        }
      } else {
        appendValue(movedPieces, elPieceName, el);
      }
    } else if (isSquareNode(el)) {
      const cn = el.className;
      if (squares.get(k) === cn)
        sameSquares.add(k);
      else
        appendValue(movedSquares, cn, el);
    }
    el = el.nextSibling;
  }
  for (const [sk, className] of squares) {
    if (!sameSquares.has(sk)) {
      sMvdset = movedSquares.get(className);
      sMvd = sMvdset && sMvdset.pop();
      const translation = posToTranslate2(key2pos(sk), asWhite);
      if (sMvd) {
        sMvd.cgKey = sk;
        translate(sMvd, translation);
      } else {
        const squareNode = createEl("square", className);
        squareNode.cgKey = sk;
        translate(squareNode, translation);
        boardEl.insertBefore(squareNode, boardEl.firstChild);
      }
    }
  }
  for (const [k2, p] of pieces) {
    anim2 = anims.get(k2);
    if (!samePieces.has(k2)) {
      pMvdset = movedPieces.get(pieceNameOf(p));
      pMvd = pMvdset && pMvdset.pop();
      if (pMvd) {
        pMvd.cgKey = k2;
        if (pMvd.cgFading) {
          pMvd.classList.remove("fading");
          pMvd.cgFading = false;
        }
        const pos = key2pos(k2);
        if (s.addPieceZIndex)
          pMvd.style.zIndex = posZIndex(pos, asWhite);
        if (anim2) {
          pMvd.cgAnimating = true;
          pMvd.classList.add("anim");
          pos[0] += anim2[2];
          pos[1] += anim2[3];
        }
        translate(pMvd, posToTranslate2(pos, asWhite));
      } else {
        const pieceName = pieceNameOf(p), pieceNode = createEl("piece", pieceName), pos = key2pos(k2);
        pieceNode.cgPiece = pieceName;
        pieceNode.cgKey = k2;
        if (anim2) {
          pieceNode.cgAnimating = true;
          pos[0] += anim2[2];
          pos[1] += anim2[3];
        }
        translate(pieceNode, posToTranslate2(pos, asWhite));
        if (s.addPieceZIndex)
          pieceNode.style.zIndex = posZIndex(pos, asWhite);
        boardEl.appendChild(pieceNode);
      }
    }
  }
  for (const nodes of movedPieces.values())
    removeNodes(s, nodes);
  for (const nodes of movedSquares.values())
    removeNodes(s, nodes);
}
function renderResized(s) {
  const asWhite = whitePov(s), posToTranslate2 = posToTranslate(s.dom.bounds());
  let el = s.dom.elements.board.firstChild;
  while (el) {
    if (isPieceNode(el) && !el.cgAnimating || isSquareNode(el)) {
      translate(el, posToTranslate2(key2pos(el.cgKey), asWhite));
    }
    el = el.nextSibling;
  }
}
function updateBounds(s) {
  var _a, _b;
  const bounds = s.dom.elements.wrap.getBoundingClientRect();
  const container = s.dom.elements.container;
  const ratio = bounds.height / bounds.width;
  const width = Math.floor(bounds.width * window.devicePixelRatio / 8) * 8 / window.devicePixelRatio;
  const height = width * ratio;
  container.style.width = width + "px";
  container.style.height = height + "px";
  s.dom.bounds.clear();
  (_a = s.addDimensionsCssVarsTo) === null || _a === void 0 ? void 0 : _a.style.setProperty("---cg-width", width + "px");
  (_b = s.addDimensionsCssVarsTo) === null || _b === void 0 ? void 0 : _b.style.setProperty("---cg-height", height + "px");
}
var isPieceNode = (el) => el.tagName === "PIECE";
var isSquareNode = (el) => el.tagName === "SQUARE";
function removeNodes(s, nodes) {
  for (const node of nodes)
    s.dom.elements.board.removeChild(node);
}
function posZIndex(pos, asWhite) {
  const minZ = 3;
  const rank = pos[1];
  const z = asWhite ? minZ + 7 - rank : minZ + rank;
  return `${z}`;
}
var pieceNameOf = (piece) => `${piece.color} ${piece.role}`;
function computeSquareClasses(s) {
  var _a, _b, _c;
  const squares = /* @__PURE__ */ new Map();
  if (s.lastMove && s.highlight.lastMove)
    for (const k of s.lastMove) {
      addSquare(squares, k, "last-move");
    }
  if (s.check && s.highlight.check)
    addSquare(squares, s.check, "check");
  if (s.selected) {
    addSquare(squares, s.selected, "selected");
    if (s.movable.showDests) {
      const dests = (_a = s.movable.dests) === null || _a === void 0 ? void 0 : _a.get(s.selected);
      if (dests)
        for (const k of dests) {
          addSquare(squares, k, "move-dest" + (s.pieces.has(k) ? " oc" : ""));
        }
      const pDests = (_c = (_b = s.premovable.customDests) === null || _b === void 0 ? void 0 : _b.get(s.selected)) !== null && _c !== void 0 ? _c : s.premovable.dests;
      if (pDests)
        for (const k of pDests) {
          addSquare(squares, k, "premove-dest" + (s.pieces.has(k) ? " oc" : ""));
        }
    }
  }
  const premove2 = s.premovable.current;
  if (premove2)
    for (const k of premove2)
      addSquare(squares, k, "current-premove");
  else if (s.predroppable.current)
    addSquare(squares, s.predroppable.current.key, "current-premove");
  const o = s.exploding;
  if (o)
    for (const k of o.keys)
      addSquare(squares, k, "exploding" + o.stage);
  if (s.highlight.custom) {
    s.highlight.custom.forEach((v, k) => {
      addSquare(squares, k, v);
    });
  }
  return squares;
}
function addSquare(squares, key, klass) {
  const classes = squares.get(key);
  if (classes)
    squares.set(key, `${classes} ${klass}`);
  else
    squares.set(key, klass);
}
function appendValue(map, key, value) {
  const arr = map.get(key);
  if (arr)
    arr.push(value);
  else
    map.set(key, [value]);
}

// node_modules/chessground/dist/sync.js
function syncShapes2(shapes, root, renderShape3) {
  const hashesInDom = /* @__PURE__ */ new Map(), toRemove = [];
  for (const sc of shapes)
    hashesInDom.set(sc.hash, false);
  let el = root.firstElementChild, elHash;
  while (el) {
    elHash = el.getAttribute("cgHash");
    if (hashesInDom.has(elHash))
      hashesInDom.set(elHash, true);
    else
      toRemove.push(el);
    el = el.nextElementSibling;
  }
  for (const el2 of toRemove)
    root.removeChild(el2);
  for (const sc of shapes) {
    if (!hashesInDom.get(sc.hash))
      root.appendChild(renderShape3(sc));
  }
}

// node_modules/chessground/dist/autoPieces.js
function render3(state, autoPieceEl) {
  const autoPieces = state.drawable.autoShapes.filter((autoShape) => autoShape.piece);
  const autoPieceShapes = autoPieces.map((s) => {
    return {
      shape: s,
      hash: hash(s),
      current: false
    };
  });
  syncShapes2(autoPieceShapes, autoPieceEl, (shape) => renderShape2(state, shape, state.dom.bounds()));
}
function renderResized2(state) {
  var _a;
  const asWhite = whitePov(state), posToTranslate2 = posToTranslate(state.dom.bounds());
  let el = (_a = state.dom.elements.autoPieces) === null || _a === void 0 ? void 0 : _a.firstChild;
  while (el) {
    translateAndScale(el, posToTranslate2(key2pos(el.cgKey), asWhite), el.cgScale);
    el = el.nextSibling;
  }
}
function renderShape2(state, { shape, hash: hash2 }, bounds) {
  var _a, _b, _c;
  const orig = shape.orig;
  const role = (_a = shape.piece) === null || _a === void 0 ? void 0 : _a.role;
  const color = (_b = shape.piece) === null || _b === void 0 ? void 0 : _b.color;
  const scale = (_c = shape.piece) === null || _c === void 0 ? void 0 : _c.scale;
  const pieceEl = createEl("piece", `${role} ${color}`);
  pieceEl.setAttribute("cgHash", hash2);
  pieceEl.cgKey = orig;
  pieceEl.cgScale = scale;
  translateAndScale(pieceEl, posToTranslate(bounds)(key2pos(orig), whitePov(state)), scale);
  return pieceEl;
}
var hash = (autoPiece) => {
  var _a, _b, _c;
  return [autoPiece.orig, (_a = autoPiece.piece) === null || _a === void 0 ? void 0 : _a.role, (_b = autoPiece.piece) === null || _b === void 0 ? void 0 : _b.color, (_c = autoPiece.piece) === null || _c === void 0 ? void 0 : _c.scale].join(",");
};

// node_modules/chessground/dist/chessground.js
function Chessground(element, config) {
  const maybeState = defaults();
  configure(maybeState, config || {});
  function redrawAll() {
    const prevUnbind = "dom" in maybeState ? maybeState.dom.unbind : void 0;
    const elements = renderWrap(element, maybeState), bounds = memo(() => elements.board.getBoundingClientRect()), redrawNow = (skipSvg) => {
      render2(state);
      if (elements.autoPieces)
        render3(state, elements.autoPieces);
      if (!skipSvg && elements.svg)
        renderSvg(state, elements.svg, elements.customSvg);
    }, onResize = () => {
      updateBounds(state);
      renderResized(state);
      if (elements.autoPieces)
        renderResized2(state);
    };
    const state = maybeState;
    state.dom = {
      elements,
      bounds,
      redraw: debounceRedraw(redrawNow),
      redrawNow,
      unbind: prevUnbind
    };
    state.drawable.prevSvgHash = "";
    updateBounds(state);
    redrawNow(false);
    bindBoard(state, onResize);
    if (!prevUnbind)
      state.dom.unbind = bindDocument(state, onResize);
    state.events.insert && state.events.insert(elements);
    return state;
  }
  return start3(redrawAll(), redrawAll);
}
function debounceRedraw(redrawNow) {
  let redrawing = false;
  return () => {
    if (redrawing)
      return;
    redrawing = true;
    requestAnimationFrame(() => {
      redrawNow();
      redrawing = false;
    });
  };
}

// maia-endgame-glyphs.mjs
var FILES = "abcdefgh";
var LOSER_GLYPHS = { mate: "mate", resign: "resign", timeout: "abandoned", outoftime: "outoftime" };
var DRAW_GLYPHS = { stalemate: "stalemate", draw: "draw", insufficientMaterialClaim: "draw", timeout: "draw", outoftime: "draw" };
var GLYPH_PATHS = {
  mate: ["#df5353", '<path fill="none" stroke="#fff" stroke-width="8" d="M38 18 33 82M62 18l-5 64M20 40h60M18 62h60"/>'],
  resign: ["#df5353", '<path fill="#fff" transform="translate(10 10) scale(.8)" d="M20 14h8v72h-8zm8 4h45c4 0 6 3 3 6l-9 19 9 19c3 3 1 6-3 6H28z"/>'],
  abandoned: ["#df5353", '<path fill="#fff" transform="translate(11 11) scale(.78)" d="M18 12h10v76H18zm10 0h28v10H28zm0 66h28v10H28zM47 42h25L62 32l7-7 23 24-23 24-7-7 10-10H47z"/>'],
  outoftime: ["#df5353", '<circle cx="50" cy="50" r="32" fill="none" stroke="#fff" stroke-width="8"/><path fill="#fff" d="M46 30h8v22h-8zm0 18h20v8H46z"/>'],
  unknown: ["#df5353", '<path fill="#fff" transform="translate(10 10) scale(.8)" d="M18 18h12l20 20 20-20h12v12L62 50l20 20v12H70L50 62 30 82H18V70l20-20L18 30z"/>'],
  draw: ["#82c2ef", '<path fill="#fff" transform="translate(10 10) scale(.8)" d="M18 27h64v12H18zm0 34h64v12H18z"/>'],
  stalemate: ["#82c2ef", '<path fill="none" stroke="#fff" stroke-width="9" d="M31 48v-9c0-11 8-19 19-19s19 8 19 19v9"/><path fill="#fff" d="M24 43h52v38H24z"/><circle cx="50" cy="59" r="4" fill="#82c2ef"/><path fill="#82c2ef" d="M47 60h6v12h-6z"/>']
};
function svgForGlyph(glyph) {
  const [fill, path] = GLYPH_PATHS[glyph] ?? GLYPH_PATHS.unknown;
  return `<defs><filter id="a"><feDropShadow dx="4" dy="7" flood-opacity=".5" stdDeviation="5"/></filter></defs><g transform="matrix(.4 0 0 .4 71 -12)"><circle cx="50" cy="50" r="50" fill="${fill}" filter="url(#a)"/>${path}</g>`;
}
function endgameGlyphForColor(endgame, color) {
  if (!endgame) return void 0;
  if (endgame.winner === "draw" || !endgame.winner) return DRAW_GLYPHS[endgame.reason];
  if (color === endgame.winner) return void 0;
  return LOSER_GLYPHS[endgame.reason] ?? "unknown";
}
function endgameShapes(fen, endgame) {
  if (!endgame || ["aborted", "noStart"].includes(endgame.reason)) return [];
  const colors2 = endgame.winner && endgame.winner !== "draw" ? [endgame.winner === "white" ? "black" : "white"] : ["white", "black"];
  return colors2.flatMap((color) => {
    const orig = findKingSquare(fen, color);
    const glyph = endgameGlyphForColor(endgame, color);
    return orig && glyph ? [{ orig, brush: "", customSvg: { html: svgForGlyph(glyph), center: "orig" } }] : [];
  });
}
function findKingSquare(fen, color) {
  const target = color === "white" ? "K" : "k";
  const rows = fen.split(" ")[0].split("/");
  for (let row = 0; row < rows.length; row += 1) {
    let file = 0;
    for (const piece of rows[row]) {
      const empty = Number(piece);
      if (empty) {
        file += empty;
      } else {
        if (piece === target) return `${FILES[file]}${8 - row}`;
        file += 1;
      }
    }
  }
  return void 0;
}

// board-flip.mjs
function splitFlipCurve([x1, v1, x2, v2]) {
  const y1 = v1 / -90, y2 = v2 / -90;
  let lo = 0, hi = 1;
  for (let i = 0; i < 32; i++) {
    const t2 = (lo + hi) / 2, u = 1 - t2;
    const y3 = t2 * (3 * u * u * y1 + t2 * (3 * u * y2 + t2));
    if (y3 === 0.5) {
      lo = hi = t2;
      break;
    }
    if (y3 < 0.5) lo = t2;
    else hi = t2;
  }
  const t = (lo + hi) / 2;
  function split(a, b) {
    const first = t * a, middle = a + t * (b - a), last = b + t * (1 - b);
    const left = first + t * (middle - first), right = middle + t * (last - middle);
    const cut = left + t * (right - left);
    return [first / cut, left / cut, (right - cut) / (1 - cut), (last - cut) / (1 - cut), cut];
  }
  const x = split(x1, x2), y = split(y1, y2);
  const easing2 = (i) => "cubic-bezier(" + [x[i], y[i], x[i + 1], y[i + 1]].join(",") + ")";
  return { cut: x[4], out: easing2(0), back: easing2(2) };
}
var stripWidth = 1 / 16;
function edgeFrame(side, angle, roll, pitch, size, offset, depth, perspective, rim, segments, width) {
  const overlap = 0.8 / width;
  const rad = Math.PI / 180;
  const sine = Math.abs(Math.sin(angle * rad));
  const cosine = Math.abs(angle) === 90 ? 0 : -side * Math.cos(angle * rad);
  const c = Math.cos(pitch * rad), s = Math.sin(pitch * rad);
  const scale = sine * size * depth / stripWidth;
  const radius = rim.radius || 0;
  function point(end3, inset, rise) {
    const u = size * (rim.width / 2 - inset * radius);
    const v = end3 * size * (rim.height / 2 - rise * radius);
    const z = sine * u;
    return { x: cosine * u, y: v * c - z * s, z: z * c + v * s };
  }
  function band(top2, bottom2, extendTop = 0, extendBottom = 0) {
    const height = bottom2.y - top2.y + extendBottom + extendTop;
    const rise = bottom2.z - top2.z;
    const length = Math.hypot(height, rise);
    const skew = Math.atan2(bottom2.x - top2.x, length);
    const tilt = Math.atan2(rise, height);
    const dx = (top2.x + bottom2.x) * 50 / stripWidth;
    const dy = (top2.y + bottom2.y + extendBottom - extendTop) * 50;
    const dz = (top2.z + bottom2.z) * width / 2;
    const transform2 = `perspective(${perspective}px) rotateZ(${roll}deg) translate3d(${dx}%, ${dy}%, ${dz}px) rotateX(${tilt}rad) skewX(${skew}rad) scale(${scale}, ${length})`;
    return { transform: transform2, offset };
  }
  if (!radius) return [band(point(-1, 0, 0), point(1, 0, 0))];
  function corner(end3) {
    if (!rim.rounded) return [point(end3, 0, 1), point(end3, 1, 0)];
    const k = sine * size * width / perspective;
    const a = c - k * (rim.width / 2 - radius);
    const b = end3 * sine * s - k * (rim.height / 2 - radius);
    const r = k * radius;
    const tangent = Math.atan2(b, a) + Math.acos(Math.min(1, r / Math.hypot(a, b)));
    const step2 = Math.max(0, Math.min(Math.PI / 2, tangent)) / segments;
    const points = [];
    for (let i = 0; i <= segments; i++) {
      points.push(point(end3, 1 - Math.cos(step2 * i), 1 - Math.sin(step2 * i)));
    }
    return points;
  }
  const top = corner(-1), bottom = corner(1);
  const bands = [band(top[0], bottom[0])];
  for (let i = 1; i < top.length; i++) {
    const seam = Math.max(0, Math.min(overlap, (top[i - 1].y - top[i].y) * 0.35, (bottom[i].y - bottom[i - 1].y) * 0.35));
    bands.push(band(top[i], top[i - 1], 0, seam), band(bottom[i - 1], bottom[i], seam, 0));
  }
  return bands;
}
function edgeTracks(rows) {
  if (!rows.length) return null;
  const [spine, ...caps] = rows[0].map((_, i) => ({ frames: rows.map((row) => row[i]) }));
  return { ...spine, caps };
}
function boardFlipFrames(settings, width, edgeAngle = 90, rim = { width: 1, height: 1 }) {
  width = Math.max(1, width);
  const duration = settings.boardFlipDurationMs;
  const curve = splitFlipCurve(settings.boardFlipCurve);
  const direction = settings.boardFlipReverse ? -1 : 1;
  const wobble = settings.boardFlipWobblePercent / 100;
  const tilt = settings.boardFlipTiltDeg;
  const scale = 1 - settings.boardFlipShrinkPercent / 100;
  const perspective = settings.boardFlipPerspectivePercent ? width * 112.5 / settings.boardFlipPerspectivePercent : 1e6;
  const depth = (settings.boardFlipThicknessPercent ?? 0) / 100;
  const faceDepth = Math.max(0, depth - (rim.radius ? 2 : 1) / width);
  const pose = (angle, roll, pitch, size, easing2 = "ease-in-out", shift = 0) => {
    const inset = depth ? "translateX(" + shift + "%) " : "";
    return {
      transform: `perspective(${perspective}px) rotateZ(${roll}deg) ${inset}rotateX(${pitch}deg) rotateY(${direction * angle}deg) scale(${size})`,
      easing: easing2
    };
  };
  const settle = wobble ? settings.boardFlipSettlePercent / 100 : 0;
  const away = duration * (1 - settle) * curve.cut;
  const landing = 1 - duration * settle / (duration - away);
  const bezier = (a, b, t) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;
  const progress = (time, control = settings.boardFlipCurve) => {
    const [x1, y1, x2, y2] = control;
    let lo = 0, hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (bezier(x1, x2, mid) < time) lo = mid;
      else hi = mid;
    }
    return bezier(y1 / -90, y2 / -90, (lo + hi) / 2);
  };
  const segments = rim.rounded ? Math.max(2, Math.min(16, Math.ceil(Math.sqrt(0.8 * width * rim.radius)))) : 1;
  const front = [], back = [];
  const mainPose = (angle, offset, edge) => {
    const envelope = Math.sin(Math.PI * Math.abs(angle) / 180);
    const roll = -tilt * envelope, pitch = settings.boardFlipPitchDeg * envelope;
    const size = 1 + (scale - 1) * envelope;
    if (depth) {
      const side = edge === front ? direction : -direction;
      edge.push(edgeFrame(side, angle, roll, pitch, size, offset, depth, perspective, rim, segments, width));
    }
    const shift = direction * Math.sign(angle) * faceDepth * size * envelope * 50;
    return { ...pose(angle, roll, pitch, size, "linear", shift), offset };
  };
  const samples = 32;
  const outgoing = Array.from({ length: samples + 1 }, (_, i) => {
    const offset = i / samples;
    return mainPose(i === 0 ? 0 : i === samples ? edgeAngle : 180 * progress(curve.cut * offset), offset, front);
  });
  const incoming = Array.from({ length: samples + 1 }, (_, i) => {
    const part = i / samples;
    const angle = i === 0 ? -edgeAngle : i === samples ? 0 : 180 * progress(curve.cut + (1 - curve.cut) * part) - 180;
    return mainPose(angle, landing * part, back);
  });
  if (settle) {
    const count = settings.boardFlipSwings;
    const wobbleCurve = settings.boardFlipWobbleCurve ?? [0.42, 0, 0.58, -90];
    const amplitude = (i) => i < 0 || i >= count ? 0 : wobble * (settings.boardFlipDecayPercent / 100 - 1) ** i;
    for (let segment = 0; segment <= count; segment++) {
      const start4 = amplitude(segment - 1), end3 = amplitude(segment);
      for (let i = 1; i <= 16; i++) {
        const time = i / 16;
        const p = i === 16 ? 1 : progress(time, wobbleCurve);
        const smooth = p * p * (3 - 2 * p);
        const amount = start4 + (end3 - start4) * smooth;
        incoming.push({
          ...pose(
            4 * amount,
            amount * settings.boardFlipRollDeg,
            0,
            1 + amount * settings.boardFlipPulsePercent / 100,
            "linear"
          ),
          offset: landing + (1 - landing) * (segment + time) / (count + 1)
        });
      }
    }
  }
  if (depth && landing < 1) back.push(back.at(-1).map((frame) => ({ ...frame, offset: 1 })));
  return {
    outgoing: { duration: away, frames: outgoing, edge: edgeTracks(front) },
    incoming: { duration: duration - away, frames: incoming, edge: edgeTracks(back) }
  };
}
var lastGeometry;
var lastFrames;
function rotationFrames(settings, width, face) {
  const depth = settings.boardFlipThicknessPercent;
  const bounds = depth && face.querySelector?.(".lfs-self-play-turn-outline")?.lfsFlipRim;
  let rim;
  if (bounds && width) {
    rim = {
      width: bounds.width / width,
      height: bounds.height / width,
      radius: (bounds.radius || 0) / width,
      rounded: bounds.rounded
    };
  } else if (depth && width && (face.classList?.contains("flip-board") || face.classList?.contains("maia-board"))) {
    const radius = getComputedStyle(face).borderTopLeftRadius;
    rim = {
      width: 1,
      height: 1,
      rounded: true,
      radius: parseFloat(radius) / (radius.endsWith("%") ? 100 : width)
    };
  }
  const key = JSON.stringify([
    width,
    depth,
    rim,
    settings.boardFlipDurationMs,
    settings.boardFlipCurve,
    settings.boardFlipReverse,
    settings.boardFlipWobblePercent,
    settings.boardFlipTiltDeg,
    settings.boardFlipShrinkPercent,
    settings.boardFlipPerspectivePercent,
    settings.boardFlipSettlePercent,
    settings.boardFlipPitchDeg,
    settings.boardFlipSwings,
    settings.boardFlipWobbleCurve,
    settings.boardFlipDecayPercent,
    settings.boardFlipRollDeg,
    settings.boardFlipPulsePercent
  ]);
  if (key !== lastGeometry) {
    lastFrames = boardFlipFrames(settings, width, depth ? 90 : 89.5, rim);
    lastGeometry = key;
  }
  return lastFrames;
}
function canFlipBoard(face, settings) {
  return Boolean(face?.animate && settings.boardFlipEnabled && !settings.disableAnimations && !document.hidden && !matchMedia("(prefers-reduced-motion: reduce)").matches);
}
function playPart(face, part, effects, timing = part.timing) {
  let animation;
  if (part.idle) {
    const effect = part.idle;
    part.idle = null;
    effect.target = face;
    animation = new Animation(effect, document.timeline);
  } else {
    animation = face.animate(part.frames, timing);
  }
  effects.push(() => {
    animation.cancel();
    if (animation.effect) {
      animation.effect.target = null;
      part.idle = animation.effect;
    }
  });
  return animation;
}
function bufferedFrames(geometry) {
  if (geometry.buffer) return geometry.buffer;
  const { outgoing, incoming } = geometry;
  const closing = outgoing.frames.at(-1), opening = incoming.frames[0];
  const duration = outgoing.duration + incoming.duration;
  const cut = outgoing.duration / duration;
  const timing = { duration, fill: "none" };
  const join = (first, second) => ({ timing, frames: [
    ...first.frames.map((frame) => ({ ...frame, offset: frame.offset * cut })),
    ...second.frames.slice(1).map((frame) => ({ ...frame, offset: cut + frame.offset * (1 - cut) }))
  ] });
  const edge = outgoing.edge && join(outgoing.edge, incoming.edge);
  if (edge) edge.caps = outgoing.edge.caps.map((cap, i) => join(cap, incoming.edge.caps[i]));
  return geometry.buffer = {
    edge,
    duration,
    outgoing: {
      timing: { duration: outgoing.duration, fill: "both" },
      frames: [
        { ...outgoing.frames[0], opacity: 1 },
        ...outgoing.frames.slice(1, -1),
        { ...closing, opacity: 1 },
        { ...closing, opacity: 0 }
      ]
    },
    incoming: {
      timing: { delay: outgoing.duration, duration: incoming.duration, fill: "forwards" },
      frames: [
        { ...opening, opacity: 1 },
        ...incoming.frames.slice(1, -1),
        { ...incoming.frames.at(-1), opacity: 1 }
      ]
    }
  };
}
function prepareBufferedFlip(face, settings) {
  const width = parseFloat(getComputedStyle(face).width);
  if (!width) return;
  const parts = bufferedFrames(rotationFrames(settings, width, face));
  const prepare = (track) => {
    track.idle ??= new KeyframeEffect(null, track.frames, track.timing);
  };
  prepare(parts.outgoing);
  prepare(parts.incoming);
  if (parts.edge) {
    prepare(parts.edge);
    parts.edge.caps.forEach(prepare);
  }
}
function outlineColors(colors2, outgoing, incoming) {
  if (!colors2 || colors2.from === colors2.to) return;
  const percent = 100 * incoming.duration / (outgoing.duration + incoming.duration);
  const edge = "color-mix(in oklab, " + colors2.from + " " + percent + "%, " + colors2.to + ")";
  return [[colors2.from, edge], [edge, colors2.to]];
}
function animateLine(face, color, duration, schedule, cleanup) {
  if (!color) return;
  const line = face.classList?.contains("flip-board") ? face : face.querySelector?.(".lfs-self-play-turn-outline");
  if (!line) return;
  const animation = line.animate({ color }, { duration, fill: "both" });
  schedule?.(animation);
  cleanup.push(() => animation.cancel());
}
function animateEdge(face, part, color, schedule, cleanup) {
  if (!part.edge || !face.parentElement || face.localName === "iframe") return;
  const layer = document.createElement("div");
  layer.className = "lfs-board-rim";
  layer.setAttribute("aria-hidden", "true");
  const width = face.style.width?.endsWith("px") ? face.style.width : "100%";
  const height = face.style.height?.endsWith("px") ? face.style.height : "100%";
  layer.style.cssText = "position:absolute;pointer-events:none;top:0;left:0;z-index:21;width:" + width + ";height:" + height;
  const line = face.querySelector?.(".lfs-self-play-turn-outline");
  const from = color?.[0] || line?.style.color || face.style.color || "var(--lfs-board-dark-active, #555)";
  const to = color?.at(-1) || from;
  const shade = (ink) => "color-mix(in srgb, " + ink + " 82%, black)";
  const targetPaint = from !== to && shade(to);
  layer.style.color = shade(from);
  const timing = part.edge.timing ?? { duration: part.duration, fill: schedule ? "none" : "both" };
  const style = `position:absolute;top:0;height:100%;background-color:currentColor;transform:scaleX(0);width:${stripWidth * 100}%;left:${(1 - stripWidth) * 50}%`;
  cleanup.push(() => {
    layer.remove();
    layer.replaceChildren();
  });
  for (const track of [part.edge, ...part.edge.caps]) {
    const strip = document.createElement("div");
    strip.className = track === part.edge ? "lfs-board-edge" : "lfs-board-edge-cap";
    strip.style.cssText = style;
    layer.append(strip);
    if (targetPaint) {
      const tint = document.createElement("div");
      tint.style.cssText = "position:absolute;inset:0;opacity:0";
      tint.style.backgroundColor = targetPaint;
      strip.append(tint);
      const fade = tint.animate({ opacity: [0, 1] }, timing);
      schedule?.(fade);
      cleanup.push(() => fade.cancel());
    }
    if (schedule) schedule(playPart(strip, track, cleanup, timing));
    else {
      const motion = strip.animate(track.frames, timing);
      cleanup.push(() => motion.cancel());
    }
  }
  face.parentElement.append(layer);
}
function fadeBoard(face, settings, fade, effects, highlighted) {
  let delay = 500;
  if (fade === "white" || fade === "black") {
    const pieces = [...face.querySelectorAll("cg-board > piece:not(.ghost):not(.fading)")];
    const rank = (p) => p.classList.contains("king") ? p.classList.contains(fade) ? 2 : 1 : 0;
    const diagonal = (p) => {
      const matrix = new DOMMatrixReadOnly(getComputedStyle(p).transform);
      return matrix.m41 + matrix.m42 * 0.83;
    };
    const order = new Map(pieces.map((p) => [p, diagonal(p)]));
    pieces.sort((a, b) => rank(a) - rank(b) || order.get(a) - order.get(b));
    const pulse = settings.defenseHighlightDurationMs ?? 700;
    const strength = settings.defenseHighlightWhiteMixPercent ?? 35;
    const mix = globalThis.LichessHighlightLinePreview?.getHighlightMix;
    const highlight = Array.from({ length: 33 }, (_, i) => {
      const amount = mix ? mix(i / 32, 0, strength, 0) : Math.sin(Math.PI * i / 32) * strength / 100;
      return { "--lfs-finale-mix": (100 * amount).toFixed(2) + "%" };
    });
    const stagger = Math.min(115, pulse * 0.32, 1450 / pieces.length);
    let start4 = 300;
    for (const piece of pieces) {
      const king2 = rank(piece);
      if (king2) start4 = Math.max(start4, delay - Math.min(230, pulse * 0.4));
      piece.setAttribute("data-lfs-finale", "");
      highlighted.push(piece);
      effects.push(piece.animate(highlight, { delay: start4, duration: pulse }));
      const duration = king2 === 2 ? 1650 : 1250;
      const fadeStart = start4 + pulse + (king2 === 2 ? 180 : 0);
      effects.push(piece.animate(
        [{ opacity: 1 }, { opacity: 0 }],
        { delay: fadeStart, duration, easing: "ease-in-out", fill: "forwards" }
      ));
      delay = fadeStart + duration;
      start4 += stagger;
    }
    for (const mark of face.querySelectorAll("cg-board > square, svg.cg-shapes, svg.cg-custom-svgs")) {
      effects.push(mark.animate([{ opacity: 1 }, { opacity: 0 }], { delay: 300, duration: 300, fill: "forwards" }));
    }
  }
  return face.animate(
    [{ opacity: 1 }, { opacity: 0 }],
    { delay, duration: settings.boardFlipEndFadeMs ?? 700, easing: "ease-in-out", fill: "both" }
  );
}
var soundSequence = 0;
function startFlipSound(settings, start4, duration, canDefer = false) {
  const patch = settings.boardFlipSound;
  if (!patch || patch.enabled === false || patch.volume === 0 || !globalThis.document?.dispatchEvent) return;
  const reverse = !!settings.boardFlipReverse;
  if (globalThis.LichessFlipSound) return LichessFlipSound.play(patch, start4, duration, reverse);
  const id = ++soundSequence;
  const primeId = globalThis.LichessSoundCatalog?.preparedFlipId(patch);
  const active = primeId ? void 0 : { ...patch, variants: void 0 };
  const stop2 = () => document.dispatchEvent(new CustomEvent("lfs-flip-cancel", { detail: id }));
  function clock(event) {
    if (typeof event.detail !== "string" || event.detail.length > 128) return;
    try {
      const reply = JSON.parse(event.detail);
      if (reply?.id === id && Number.isFinite(reply.start) && reply.start >= start4 && reply.start <= Math.max(performance.now(), start4) + 510) stop2.startTime = reply.start;
    } catch {
    }
  }
  document.addEventListener("lfs-flip-clock", clock);
  try {
    const request = new CustomEvent("lfs-flip-sound", {
      cancelable: canDefer,
      detail: JSON.stringify({ id, primeId, patch: active, start: start4, duration, reverse })
    });
    document.dispatchEvent(request);
    if (request.defaultPrevented) return false;
  } finally {
    document.removeEventListener("lfs-flip-clock", clock);
  }
  return stop2;
}
function animateBufferedBoardFlip(first, second, settings, finish, replay = [], { colors: colors2, onEdge, width, fade, waitForPaint } = {}) {
  const geometry = rotationFrames(settings, width ?? second.offsetWidth, second);
  const { outgoing, incoming } = geometry;
  const parts = bufferedFrames(geometry);
  const blend = outlineColors(colors2, outgoing, incoming);
  const cleanup = [];
  const opacity2 = second.style.opacity;
  second.style.opacity = "0";
  let away, cut = outgoing.duration;
  if (fade) {
    const effects = [], highlighted = [];
    away = fadeBoard(first, settings, fade, effects, highlighted);
    cut = away.effect.getComputedTiming().endTime;
    cleanup.push(() => {
      away.cancel();
      effects.forEach((effect) => effect.cancel());
      highlighted.forEach((piece) => piece.removeAttribute("data-lfs-finale"));
    });
  } else {
    away = playPart(first, parts.outgoing, cleanup);
  }
  const back = playPart(second, fade ? {
    frames: parts.incoming.frames,
    timing: { ...parts.incoming.timing, delay: cut }
  } : parts.incoming, cleanup);
  const tracks = [[away, 0], [back, 0]];
  const fromStart = (animation) => tracks.push([animation, 0]);
  const fromEdge = (animation) => tracks.push([animation, cut]);
  if (!fade) animateLine(first, blend?.[0], cut, fromStart, cleanup);
  animateLine(second, blend?.[1], incoming.duration, fromEdge, cleanup);
  const tint = blend && (fade ? blend[1] : [colors2.from, colors2.to]);
  animateEdge(second, fade ? incoming : parts, tint ?? (colors2 && [colors2.to]), fade ? fromEdge : fromStart, cleanup);
  let end3 = back;
  let replayDuration = 0;
  let duration = incoming.duration;
  for (const effect of replay) {
    const animation = new Animation(effect, document.timeline);
    fromEdge(animation);
    cleanup.push(() => animation.cancel());
    const length = effect.getComputedTiming().endTime;
    replayDuration = Math.max(replayDuration, length);
    if (length > duration) {
      end3 = animation;
      duration = length;
    }
  }
  let stopped = false, start4, stopSound, stopReplaySound;
  const cancel3 = (completed = false) => {
    if (stopped) return;
    stopped = true;
    if (!completed) {
      stopSound?.();
      stopReplaySound?.();
    }
    away.onfinish = null;
    end3.onfinish = null;
    for (const dispose of cleanup) dispose();
    second.style.opacity = opacity2;
  };
  if (onEdge) away.onfinish = () => {
    if (stopped) return;
    if (!fade) away.cancel();
    onEdge(start4 + cut);
  };
  end3.onfinish = () => {
    if (stopped) return;
    cancel3(true);
    finish();
  };
  const stop2 = () => cancel3();
  let deadline;
  function launch() {
    if (stopped) return;
    const epoch = document.timeline.currentTime;
    const delay = fade ? cut : 0;
    deadline ??= performance.now() + 32;
    const canDefer = waitForPaint && !fade && !document.hidden && performance.now() < deadline;
    const sound = startFlipSound(settings, epoch + delay, fade ? incoming.duration : parts.duration, canDefer);
    if (sound === false) return new Promise(requestAnimationFrame).then(launch);
    stopSound = sound;
    stop2.startTime = start4 = stopSound?.startTime == null ? epoch : stopSound.startTime - delay;
    for (const [motion, offset] of tracks) motion.startTime = start4 + offset;
    if (replay.playCaptures) cleanup.push(replay.playCaptures(start4 + cut));
    if (replayDuration) stopReplaySound = globalThis.LichessSoundCatalog?.playReplay?.(replayDuration, start4 + cut);
  }
  if (waitForPaint && !fade) {
    for (const [motion] of tracks) motion.pause();
    stop2.ready = Promise.all([away.ready, back.ready, waitForPaint]).then(launch, () => {
      if (!stopped) {
        cancel3();
        finish();
      }
    });
  } else launch();
  return stop2;
}
function animateBoardFlip(face, settings, swap, finish, colors2 = null, fade = false, entering = false) {
  const { outgoing, incoming } = rotationFrames(settings, face.offsetWidth, face);
  const blend = outlineColors(colors2, outgoing, incoming);
  const effects = [];
  const highlighted = [];
  const rimCleanup = [];
  function rotate(target, part, fill, start4) {
    const tint = blend?.[part === outgoing ? 0 : 1];
    const schedule = start4 == null ? null : (motion2) => {
      motion2.startTime = start4;
    };
    animateLine(target, tint, part.duration, schedule, rimCleanup);
    animateEdge(target, part, tint ?? (colors2 && [colors2.to]), schedule, rimCleanup);
    const motion = target.animate(part.frames, { duration: part.duration, fill });
    if (start4 != null) motion.startTime = start4;
    return motion;
  }
  function clearEffects() {
    rimCleanup.splice(0).forEach((dispose) => dispose());
    effects.splice(0).forEach((effect) => effect.cancel());
    highlighted.splice(0).forEach((piece) => piece.removeAttribute("data-lfs-finale"));
  }
  let stopSound;
  if (!entering && !fade) {
    stopSound = startFlipSound(settings, globalThis.document?.timeline?.currentTime, outgoing.duration + incoming.duration);
  }
  let animation = entering ? null : fade ? fadeBoard(face, settings, fade, effects, highlighted) : rotate(face, outgoing, "both", stopSound?.startTime);
  let finished = false;
  function cancel3(completed = false) {
    if (finished) return;
    finished = true;
    if (!completed) stopSound?.();
    clearEffects();
    if (animation) {
      animation.onfinish = null;
      animation.cancel();
    }
    finish();
  }
  function openFace() {
    try {
      animation?.cancel();
      animation = null;
      clearEffects();
      const next = swap(incoming.duration);
      if (entering || fade) stopSound = startFlipSound(settings, globalThis.document?.timeline?.currentTime, incoming.duration);
      const start4 = stopSound?.startTime == null ? null : stopSound.startTime + (entering || fade ? 0 : outgoing.duration);
      animation = rotate(next, incoming, "both", start4);
      animation.onfinish = () => cancel3(true);
    } catch (error) {
      cancel3();
      throw error;
    }
  }
  if (entering) openFace();
  else animation.onfinish = openFace;
  return () => cancel3();
}
function replayDistance(squares) {
  const [from, to] = squares ?? [];
  if (!from || !to) return 0;
  return Math.hypot(to.charCodeAt(0) - from.charCodeAt(0), Number(to[1]) - Number(from[1]));
}
function replayTiming(settings, count, distances) {
  const first = settings.boardFlipReplayPlyMs;
  const increase = count > 1 ? first * settings.boardFlipReplaySlowdownPercent / (100 * (count - 1)) : 0;
  const elapsed = (i) => i * first + i * (i - 1) / 2 * increase;
  const duration = elapsed(count);
  const limit = settings.boardFlipReplayMaxMs;
  const budget = limit > 0 ? Math.min(duration, limit) : duration;
  const factor = settings.moveAnimationTimeDistance && settings.moveAnimationDistanceFactor;
  if (budget && factor && distances?.length === count && distances.some((d) => d !== distances[0])) {
    const sums = [0];
    for (let i = 0; i < count; i++) {
      const weight = (first + i * increase) * (1 + factor * distances[i]);
      sums.push(sums[i] + weight);
    }
    return { duration: budget, boundary: (i) => sums[i] / sums[count] * budget };
  }
  return { duration: budget, boundary: budget === duration ? elapsed : (i) => elapsed(i) / duration * budget };
}
function replaySchedule(settings, count, distances) {
  const { duration, boundary } = replayTiming(settings, count, distances);
  if (!count) return [];
  const overlap = (settings.previewRewindOverlapPercent ?? 0) / 100;
  const windowMs = duration * overlap / (count * (1 - overlap) + overlap);
  const scale = duration ? (duration - windowMs) / duration : 1;
  return Array.from({ length: count }, (_, i) => ({
    start: boundary(i) * scale,
    end: i === count - 1 ? duration : boundary(i + 1) * scale + windowMs
  }));
}

// capture-animation.js
(() => {
  if (globalThis.LichessCaptureAnimation) return;
  const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  const enabled = (settings) => settings?.enabled && !settings.disableAnimations && !reduced?.matches && settings.captureStyle && settings.captureStyle !== "off";
  const clamp = (t) => Math.max(0, Math.min(1, t));
  function ease(t) {
    t = clamp(t);
    return t * t * (3 - 2 * t);
  }
  const roles2 = { pawn: "p", knight: "n", bishop: "b", rook: "r", queen: "q", king: "k" };
  function codeOf(piece) {
    const role = piece.className.split(" ").find((name) => Object.hasOwn(roles2, name));
    return (piece.classList.contains("white") ? "w" : "b") + roles2[role];
  }
  function radius(role, settings) {
    const set = settings.pieceSet;
    if (set.startsWith("system_rund")) {
      if (role === "k") return 0.5;
      if (role === "p") return { system_rund: 0.28, system_rund_2: 0.31, system_rund_3: 0.23 }[set] ?? 0.25;
      return set === "system_rund_4" ? 0.37 : 0.38;
    }
    if (set === "rund_comic") return role === "p" ? 0.28 : 0.43;
    if (set === "rund") return role === "p" ? 0.16 : 0.43;
    if (role === "p") return set === "cage" ? 0.37 : settings.complexPawn ? 0.31 : 0.16;
    return role === "k" ? 0.71 : role === "r" ? 0.39 : 0.52;
  }
  const images = /* @__PURE__ */ new Map(), sprites = /* @__PURE__ */ new Map();
  let profile = "";
  const size = 192;
  function tile() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    return canvas;
  }
  function prepare(settings) {
    const key = settings.pieceSet + Number(settings.complexPawn);
    if (profile === key) return;
    profile = key;
    sprites.clear();
    images.clear();
    for (const side of "wb") for (const role of "pnbrq") {
      const file = globalThis.LichessSettings.getPieceAsset(settings, side, role);
      if (images.has(file)) continue;
      const image = new Image();
      image.src = chrome.runtime.getURL(file);
      images.set(file, image);
    }
  }
  function imageFor(code, settings) {
    prepare(settings);
    return images.get(globalThis.LichessSettings.getPieceAsset(settings, code[0], code[1]));
  }
  function sprite(code, settings) {
    const source = imageFor(code, settings);
    if (!source?.complete || !source.naturalWidth) return null;
    const color = code[0] === "w" ? settings.whitePieceColor : settings.blackPieceColor;
    let item = sprites.get(code);
    if (!item) {
      item = { face: tile(), radius: radius(code[1], settings) };
      item.face.getContext("2d").drawImage(source, 0, 0, size, size);
      sprites.set(code, item);
    }
    if (item.color !== color) {
      for (const canvas of [item.face, item.outline]) {
        if (!canvas) continue;
        const ctx = canvas.getContext("2d");
        ctx.globalCompositeOperation = "source-in";
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, size, size);
      }
      item.color = color;
    }
    if (settings.captureStyle === "outline" && !item.outline) {
      item.outline = tile();
      const g = item.outline.getContext("2d");
      for (let i = 0; i < 24; i++) {
        const a = i * Math.PI / 12;
        g.drawImage(item.face, 4.2 * Math.cos(a), 4.2 * Math.sin(a));
      }
      g.globalCompositeOperation = "destination-out";
      g.drawImage(item.face, 0, 0);
    }
    return item;
  }
  function draw(ctx, item, dx, dy, moverRadius, style2) {
    const d = Math.hypot(dx, dy), r = item.radius;
    if (d < 1e-4) return;
    const free = d - moverRadius - Math.max(0, r - moverRadius) * (1 - ease(d / 0.5)) - 0.034;
    if (free >= r + 0.038) {
      ctx.drawImage(item.face, -0.5, -0.5, 1, 1);
      return;
    }
    const a = Math.atan2(dy, dx);
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.rect(-1, -1, 1 + free, 2);
    ctx.clip();
    function paint(width = 1, height = 1, center = 0, alpha = 1, source = item.face, spin = 0) {
      if (width <= 0 || height <= 0 || alpha <= 0) return;
      ctx.save();
      ctx.globalAlpha = clamp(alpha);
      ctx.translate(center, 0);
      ctx.scale(width, height);
      ctx.rotate(spin - a);
      ctx.drawImage(source, -0.5, -0.5, 1, 1);
      ctx.restore();
    }
    const t = clamp((free + r) / (2 * r)), u = clamp(free / (r + 0.035));
    switch (style2) {
      case "depth": {
        const s = Math.min(free / r, 1 - (1 - u) ** 1.5);
        paint(s, s, 0, ease(u * 1.65));
        break;
      }
      case "fold":
        paint(t, 1, -r * (1 - t));
        break;
      case "outline": {
        const fill = ease((t - 0.49) / 0.54);
        paint(1, 1, 0, (1 - fill) * ease(t * 4), item.outline);
        paint(1, 1, 0, fill);
        break;
      }
      case "drop": {
        const k = clamp((free + 0.28) / (r + 0.3)), s = k * k * (2 - k);
        const dot = (0.07 + 0.02 * k) * ease(d / 0.11);
        const cx = -0.27 * (1 - k) ** 2;
        ctx.globalAlpha = ease(d / 0.18) * (1 - ease((k - 0.35) / 0.31));
        ctx.beginPath();
        ctx.arc(Math.min(free - dot, cx), 0, dot, 0, Math.PI * 2);
        ctx.fillStyle = item.color;
        ctx.fill();
        paint(s, s, Math.min(free - r * s, cx), ease((k - 0.2) / 0.26));
        break;
      }
      case "ring": {
        const collapse = ease((d - 0.18) / (r + 0.2));
        const angle = Math.PI * (0.11 + 0.89 * ease(d / 0.51));
        ctx.strokeStyle = item.color;
        ctx.lineWidth = 0.039;
        ctx.lineCap = "round";
        ctx.globalAlpha = ease(d / 0.19) * (1 - ease((collapse - 0.5) * 2));
        ctx.beginPath();
        ctx.arc(0, 0, 0.451 - 0.411 * collapse, Math.PI - angle, Math.PI + angle);
        ctx.stroke();
        const scale = Math.min(1, free / r, ease(u * 1.08));
        paint(scale, scale, 0, ease(u * 2));
        break;
      }
      case "swirl": {
        const s = ease(t);
        paint(s, s, Math.min(0, free - r * s), ease(t * 3), item.face, (1 - s) * Math.PI * 0.72);
        break;
      }
      case "blinds": {
        ctx.beginPath();
        const half = 0.075 * ease(t);
        for (let i = -5; i <= 5; i++) ctx.rect(-1, 0.15 * i - half, 2, 2 * half);
        ctx.clip();
        paint();
        break;
      }
      case "mosaic": {
        ctx.beginPath();
        for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
          const side = 0.16 * ease((t - (i * 3 + j * 7 + 44) % 11 * 0.045) / 0.55);
          if (side) ctx.rect(0.16 * i - side / 2, 0.16 * j - side / 2, side, side);
        }
        ctx.clip();
        paint();
        break;
      }
      case "wave": {
        ctx.beginPath();
        ctx.moveTo(-1, -1);
        for (let i = -16; i <= 16; i++) {
          const front = free - 0.19 * Math.sin(Math.PI * t) * (1 + Math.cos(i * 0.6 + t * 7));
          ctx.lineTo(front, i / 16);
        }
        ctx.lineTo(-1, 1);
        ctx.clip();
        paint();
        break;
      }
      default:
        paint();
    }
    ctx.restore();
  }
  const pool = [];
  function inverted(board, piece) {
    const orientation = board.closest(".cg-wrap")?.classList;
    return orientation?.contains(piece.classList.contains("white") ? "orientation-black" : "orientation-white");
  }
  function layer(board, victim) {
    const canvas = pool.pop() ?? tile();
    canvas.dataset.lfsBoardOverlay = "capture";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:absolute;left:0;top:0;width:12.5%;height:12.5%;pointer-events:none;z-index:3";
    const ctx = canvas.getContext("2d");
    ctx.lfsDirection = victim && inverted(board, victim) ? -1 : 1;
    const scale = size * ctx.lfsDirection;
    ctx.setTransform(scale, 0, 0, scale, size / 2, size / 2);
    ctx.clearRect(-0.5, -0.5, 1, 1);
    board.append(canvas);
    return ctx;
  }
  function release(ctx) {
    ctx.canvas.remove();
    if (pool.length < 4) pool.push(ctx.canvas);
  }
  function paintFrame(ctx, item, x, y, dx, dy, radius2, style2) {
    const transform2 = "translate(" + x * 100 + "%, " + y * 100 + "%)";
    if (ctx.canvas.style.transform !== transform2) ctx.canvas.style.transform = transform2;
    ctx.clearRect(-0.5, -0.5, 1, 1);
    draw(ctx, item, dx * ctx.lfsDirection, dy * ctx.lfsDirection, radius2, style2);
  }
  const rapid = (duration) => duration <= 200;
  const handoff = [{ opacity: 0 }, { opacity: 0, offset: 0.52 }, { opacity: 1, offset: 0.74 }, { opacity: 1 }];
  function fade(piece, duration, reverse) {
    return piece.animate(handoff, { duration, direction: reverse ? "normal" : "reverse" });
  }
  const shortEffects = /* @__PURE__ */ new Map();
  function shortCapture(board, mover, victim, duration, reverse, x, y) {
    let target = victim;
    if (!reverse) {
      const code = codeOf(victim);
      if (victim.classList.contains("fading")) victim.setAttribute("data-lfs-capture-fade", "");
      target = document.createElement("i");
      target.dataset.lfsBoardOverlay = "capture";
      target.style.cssText = "position:absolute;width:12.5%;height:12.5%;pointer-events:none;z-index:3;left:" + x * 12.5 + "%;top:" + y * 12.5 + "%;background:var(--lfs-" + (code[0] === "w" ? "white" : "black") + "-piece-color);mask:var(--lfs-piece-" + code + ") center/contain no-repeat";
      if (inverted(board, victim)) target.style.rotate = "180deg";
      board.append(target);
    }
    const animation = fade(target, duration, reverse);
    function stop3() {
      animation.onfinish = animation.oncancel = null;
      animation.cancel();
      if (!reverse) target.remove();
      shortEffects.delete(victim);
    }
    shortEffects.set(victim, { board, mover, stop: stop3 });
    animation.onfinish = animation.oncancel = stop3;
  }
  const active = /* @__PURE__ */ new Set();
  let frame = 0;
  function stop2(job) {
    if (!active.delete(job)) return;
    if (job.reverse) job.victim.removeAttribute("data-lfs-capture-hidden");
    release(job.ctx);
    if (!active.size) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }
  function clear2(board, mover) {
    for (const job of active) {
      if ((!board || job.board === board) && (!mover || job.mover === mover)) stop2(job);
    }
    for (const effect of shortEffects.values()) {
      if ((!board || effect.board === board) && (!mover || effect.mover === mover)) effect.stop();
    }
  }
  function readPoint(piece, bounds, point) {
    const box = piece.getBoundingClientRect();
    point[0] = (box.left - bounds.left) * 8 / bounds.width;
    point[1] = (box.top - bounds.top) * 8 / bounds.height;
  }
  function tick(now) {
    frame = 0;
    let board, bounds;
    for (const job of active) {
      const { mover, victim, reverse } = job;
      if (now >= job.end || !job.board.isConnected || job.ctx.canvas.parentNode !== job.board || reverse && victim.parentNode !== job.board || reduced?.matches) {
        job.done = true;
        continue;
      }
      if (board !== job.board) {
        board = job.board;
        bounds = board.getBoundingClientRect();
      }
      if (!bounds.width || !bounds.height) {
        job.done = true;
        continue;
      }
      if (reverse) readPoint(victim, bounds, job.position);
      else if (job.tail) {
        const { from, start: start5, end: end3 } = job.tail;
        const remaining = clamp((end3 - now) / (end3 - start5)) ** 2;
        job.position[0] = job.x + (from[0] - job.x) * remaining;
        job.position[1] = job.y + (from[1] - job.y) * remaining;
      }
      if (mover.parentNode === board) readPoint(mover, bounds, job.moving);
      else if (!job.successor || !active.has(job.successor)) job.done = true;
    }
    for (const job of active) {
      if (job.done) {
        stop2(job);
        continue;
      }
      const [x, y] = job.position;
      const [mx, my] = job.successor?.position ?? job.moving;
      const dx = mx - x - job.offsetX, dy = my - y - job.offsetY;
      const full = dx * dx + dy * dy > (job.radius + job.item.radius + 0.08) ** 2;
      if (job.reverse && full) {
        stop2(job);
        continue;
      }
      if (job.lastX === x && job.lastY === y && (full && job.full || job.dx === dx && job.dy === dy)) continue;
      job.full = full;
      job.lastX = x;
      job.lastY = y;
      job.dx = dx;
      job.dy = dy;
      paintFrame(job.ctx, job.item, x, y, dx, dy, job.radius, job.style);
    }
    if (active.size) frame = requestAnimationFrame(tick);
  }
  function start4(board, mover, victim, settings, duration, reverse, x, y, offsetX = 0, offsetY = 0, origin) {
    if (!mover || !victim || document.hidden || !enabled(settings) || !(duration > 0) || !Number.isFinite(duration)) return;
    for (const [piece, effect] of shortEffects) {
      if (piece === victim || effect.mover === mover) effect.stop();
    }
    if (rapid(duration)) {
      for (const job2 of active) if (job2.mover === mover || job2.victim === victim) stop2(job2);
      return shortCapture(board, mover, victim, duration, reverse, x, y);
    }
    const item = sprite(codeOf(victim), settings);
    if (!item) return;
    const now = document.timeline.currentTime ?? performance.now();
    const job = {
      board,
      mover,
      victim,
      item,
      reverse,
      x,
      y,
      offsetX,
      offsetY,
      position: [x, y],
      moving: [0, 0],
      end: now + duration,
      radius: radius(codeOf(mover)[1], settings),
      style: settings.captureStyle
    };
    for (const prior of active) {
      if (prior.board !== board) continue;
      if (prior.victim === victim || prior.mover === mover) stop2(prior);
      else if (!reverse && prior.mover === victim) prior.successor = job;
    }
    if (!reverse && victim.parentNode === board && !victim.classList.contains("fading")) {
      const motion = victim.getAnimations().find((a) => a.transitionProperty === "translate");
      if (motion) {
        const { endTime, localTime } = motion.effect.getComputedTiming();
        if (endTime > localTime) {
          readPoint(victim, board.getBoundingClientRect(), job.position);
          job.tail = { from: job.position.slice(), start: now, end: now + endTime - localTime };
        }
      }
    }
    job.ctx = layer(board, victim);
    if (reverse) victim.setAttribute("data-lfs-capture-hidden", "");
    else if (victim.classList.contains("fading")) victim.setAttribute("data-lfs-capture-fade", "");
    if (origin || !reverse) {
      const [vx, vy] = job.position;
      const dx = origin ? origin[0] - vx - offsetX : 2;
      const dy = origin ? origin[1] - vy - offsetY : 0;
      paintFrame(job.ctx, item, vx, vy, dx, dy, job.radius, job.style);
    }
    active.add(job);
    if (!frame) frame = requestAnimationFrame(tick);
  }
  function chessground(board, mover, settings, duration, origin, destination) {
    if (!enabled(settings) || duration <= 0) return;
    const bounds = board.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const side = mover.classList.contains("white") ? "black" : "white";
    const col = (box) => (box.left - bounds.left) * 8 / bounds.width;
    const row = (box) => (box.top - bounds.top) * 8 / bounds.height;
    const from = [Math.round(col(origin)), Math.round(row(origin))];
    const to = [Math.round(col(destination)), Math.round(row(destination))];
    for (const victim of board.querySelectorAll(":scope > piece." + side + ":not(.ghost):not(.anim):not(.dragging)")) {
      const reverse = !victim.classList.contains("fading");
      const [x, y] = reverse ? from : to;
      const rect = victim.getBoundingClientRect();
      if (Math.abs(col(rect) - x) < 0.05 && Math.abs(row(rect) - y) < 0.05) {
        return start4(board, mover, victim, settings, duration, reverse, x, y, 0, 0, [col(origin), row(origin)]);
      }
    }
  }
  let style;
  function update(settings) {
    const next = enabled(settings) ? settings.captureStyle : "off";
    if (next !== style) clear2();
    style = next;
    if (next !== "off") prepare(settings);
    else {
      images.clear();
      sprites.clear();
      profile = "";
    }
  }
  globalThis.addEventListener?.("pagehide", () => clear2());
  globalThis.document?.addEventListener?.("visibilitychange", () => {
    if (document.hidden) clear2();
  });
  globalThis.LichessCaptureAnimation = {
    update,
    enabled,
    rapid,
    fade,
    prepare,
    imageFor,
    sprite,
    radius,
    codeOf,
    draw,
    layer,
    release,
    paintFrame,
    start: start4,
    clear: clear2,
    chessground
  };
})();

// board-replay.mjs
function matchBoardLayer(layer, container) {
  const sync = (entries) => {
    const { width, height, left, right, top } = getComputedStyle(container);
    if (parseFloat(width) && parseFloat(height)) {
      const box = entries?.[0].borderBoxSize[0];
      layer.style.width = box ? box.inlineSize + "px" : width;
      layer.style.height = box ? box.blockSize + "px" : height;
      layer.style.left = right === "0px" ? "auto" : left;
      layer.style.top = top === "auto" ? "0px" : top;
    }
  };
  sync();
  const observer = new globalThis.ResizeObserver(sync);
  observer.observe(container);
  return () => observer.disconnect();
}
function prepareIncomingFace(overlay, position, settings, liveBoard) {
  const mount = document.createElement("div");
  mount.className = "cg-wrap orientation-" + position.orientation;
  const face = document.createElement("cg-container");
  face.dataset.lfsPuzzleTurn = position.turn ?? position.orientation;
  face.style.opacity = "0";
  const board = document.createElement("cg-board");
  board.dataset.lfsPuzzleBuffer = "";
  const count = settings.boardFlipReplayPlyMs && settings.boardFlipReplayMoves;
  const first = count && position.replay?.length ? position.replay.at(-count) ?? position.replay[0] : null;
  if (position.fen) {
    drawBoardFace(board, first ? { ...first, orientation: position.orientation, lastMove: [], check: false } : position);
  } else {
    for (const piece of liveBoard.querySelectorAll(":scope > piece:not(.ghost):not(.fading), :scope > square")) {
      board.append(piece.cloneNode(true));
    }
  }
  const drops = [];
  const replay = first ? prepareBoardReplay(board, position, settings, drops) : [];
  face.append(board);
  mount.append(face);
  overlay.prepend(mount);
  return { face, replay, drops, reserve: first?.reserve };
}
function playBoardTransition(outgoing, incoming, settings, finish, { previousTurn, ...options } = {}) {
  const turnColor = (turn) => "var(--lfs-" + (turn === "black" ? "black" : "white") + "-piece-color)";
  const from = previousTurn ?? outgoing.dataset.lfsPuzzleTurn;
  const to = incoming.face.dataset.lfsPuzzleTurn;
  const colors2 = from && to ? { from: turnColor(from), to: turnColor(to) } : null;
  return animateBufferedBoardFlip(
    outgoing,
    incoming.face,
    settings,
    finish,
    incoming.replay,
    { waitForPaint: true, ...options, colors: colors2 }
  );
}
function coordinates(orientation) {
  return (key) => {
    const x = key.charCodeAt(0) - 97, y = 8 - Number(key[1]);
    return orientation === "black" ? [7 - x, 7 - y] : [x, y];
  };
}
var transform = ([x, y]) => `translate(${x * 100}%, ${y * 100}%)`;
function drawBoardFace(board, frame) {
  const point = coordinates(frame.orientation);
  function add(tag, name, key) {
    const node = document.createElement(tag);
    node.className = name;
    node.cgKey = key;
    node.style.transform = transform(point(key));
    board.append(node);
  }
  for (const key of frame.lastMove ?? []) add("square", "last-move", key);
  for (const [key, piece] of read(frame.fen)) {
    if (frame.check && piece.role === "king" && piece.color === frame.turn) add("square", "check", key);
    add("piece", piece.color + " " + piece.role, key);
  }
}
function changedPieces(before, after) {
  const old = read(before), next = read(after);
  const same = (a, b) => a && b && a.color === b.color && a.role === b.role;
  const removed = [...old].filter(([key, piece]) => !same(piece, next.get(key)));
  const moves = [];
  for (const [to, piece] of next) {
    if (same(piece, old.get(to))) continue;
    const index = removed.findIndex(([, prior]) => same(piece, prior));
    if (index >= 0) moves.push([removed.splice(index, 1)[0][0], to]);
  }
  return moves;
}
function prepareBoardReplay(board, position, settings, drops = []) {
  const count = settings.boardFlipReplayMoves;
  const history = count ? position.replay?.slice(-count) : null;
  if (!history?.length) return [];
  const destinations = [...history.slice(1), position];
  const moves = replaySchedule(settings, history.length, destinations.map((frame) => replayDistance(frame.lastMove)));
  const duration = moves.at(-1).end;
  if (!duration) return [];
  const point = coordinates(position.orientation);
  const tracks = new Map([...board.querySelectorAll(":scope > piece")].map((piece) => [piece.cgKey, { piece, origin: point(piece.cgKey), segments: [] }]));
  const effects = [];
  const captures = [];
  const renderer = globalThis.LichessCaptureAnimation;
  const fastCaptures = renderer.enabled(settings) && renderer.rapid(duration / moves.length);
  const animateCaptures = !fastCaptures && renderer.enabled(settings) && globalThis.chrome?.runtime?.getURL && globalThis.LichessSettings;
  if (animateCaptures) renderer.prepare(settings);
  function effect(target, frames) {
    effects.push(new KeyframeEffect(target, frames, { duration, fill: "both" }));
  }
  const ease = (t) => t < 0.5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3;
  function location(segment, time) {
    const fraction = Math.min(1, (time - segment.start) / (segment.end - segment.start));
    return segment.from.map((value, i) => value + (segment.to[i] - value) * ease(fraction));
  }
  function movePiece(from, to, start4, end3, track = tracks.get(from)) {
    if (!track) return;
    const last = track.segments.at(-1);
    const origin = last && last.end > start4 ? location(last, start4) : point(from);
    if (last) last.until = Math.min(last.end, start4);
    track.segments.push({ start: start4, end: end3, until: end3, from: origin, to: point(to) });
    if (tracks.get(from) === track) tracks.delete(from);
    tracks.set(to, track);
    return track;
  }
  function hidePiece(key, time) {
    const track = tracks.get(key);
    if (!track) return;
    tracks.delete(key);
    track.hiddenAt = time;
  }
  const allTracks = [...tracks.values()];
  function addPiece(key, placed, visibleAt) {
    const piece = document.createElement("piece");
    piece.className = placed.color + " " + placed.role;
    piece.cgKey = key;
    piece.style.transform = transform(point(key));
    board.append(piece);
    const track = { piece, origin: point(key), segments: [], visibleAt };
    tracks.set(key, track);
    allTracks.push(track);
    return piece;
  }
  board.querySelectorAll(":scope > square").forEach((square) => square.remove());
  for (const [i, frame] of destinations.entries()) {
    const [from, to] = frame.lastMove ?? [];
    const move3 = moves[i];
    const { start: start4, end: end3 } = move3;
    const piece = tracks.get(from)?.piece;
    if (from && !to) {
      const placed2 = read(frame.fen).get(from);
      if (placed2) drops.push({ piece: addPiece(from, placed2, end3), placed: placed2, move: move3, reserve: frame.reserve });
      continue;
    }
    if (!from || position.variant === "chess960" && piece?.classList.contains("king")) {
      const changes = changedPieces(history[i].fen, frame.fen);
      const sources = changes.map(([key]) => tracks.get(key));
      for (const [key] of changes) tracks.delete(key);
      for (const [j, [source, dest]] of changes.entries()) {
        hidePiece(dest, start4 + 0.65 * (end3 - start4));
        movePiece(source, dest, start4, end3, sources[j]);
      }
      continue;
    }
    const target = tracks.get(to);
    const enPassant = piece?.classList.contains("pawn") && !target && from[0] !== to[0];
    const victim = target ?? (enPassant && tracks.get(to[0] + from[1]));
    const contact = Math.min(end3, moves[i + 1]?.start ?? end3, start4 + 0.65 * (end3 - start4));
    if (victim) {
      const hidden = fastCaptures ? Math.min(contact, start4 + 0.48 * (end3 - start4)) : contact;
      if (fastCaptures) victim.fadeAt = start4 + 0.55 * (hidden - start4);
      hidePiece(target ? to : to[0] + from[1], hidden);
    }
    const mover = movePiece(from, to, start4, end3);
    if (animateCaptures && mover && victim) {
      captures.push({
        victim,
        mover: mover.segments.at(-1),
        radius: renderer.radius(renderer.codeOf(piece)[1], settings),
        offsetY: enPassant ? point(to)[1] - point(from)[1] : 0
      });
    }
    if (piece?.classList.contains("king") && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2) {
      const kingSide = to[0] > from[0];
      movePiece((kingSide ? "h" : "a") + from[1], (kingSide ? "f" : "d") + from[1], start4, end3);
    }
    const placed = mover && piece.classList.contains("pawn") && (to[1] === "1" || to[1] === "8") ? read(frame.fen).get(to) : null;
    if (placed && placed.role !== "pawn") {
      hidePiece(to, end3);
      addPiece(to, placed, end3);
    }
  }
  for (const { piece, origin, segments, visibleAt, hiddenAt, fadeAt } of allTracks) {
    let add = function(time, point2, easing2 = "linear") {
      const offset = time / duration;
      const frame = { transform: transform(point2), offset, easing: easing2 };
      if (frames.at(-1)?.offset === offset) frames.pop();
      frames.push(frame);
    };
    if (visibleAt !== void 0 || hiddenAt !== void 0) {
      const frames2 = [{ opacity: visibleAt === void 0 ? 1 : 0, easing: "step-end" }];
      if (visibleAt !== void 0 && !(hiddenAt <= visibleAt)) {
        frames2.push({ opacity: 1, offset: visibleAt / duration, easing: "step-end" });
      }
      if (fadeAt !== void 0 && fadeAt >= (visibleAt ?? 0)) frames2.push({ opacity: 1, offset: fadeAt / duration });
      if (hiddenAt !== void 0) frames2.push({ opacity: 0, offset: hiddenAt / duration });
      frames2.push({ opacity: frames2.at(-1).opacity, offset: 1 });
      effect(piece, frames2);
    }
    if (!segments.length) continue;
    const frames = [];
    add(0, origin);
    for (const segment of segments) {
      const { start: start4, end: end3, until, from } = segment;
      const middle = (start4 + end3) / 2;
      add(start4, from, "cubic-bezier(.333333,0,.666667,0)");
      if (until > middle) {
        const u = (until - middle) / (end3 - middle);
        const scale = 1 / (3 - 3 * u + u * u);
        add(
          middle,
          location(segment, middle),
          "cubic-bezier(.333333," + scale + ",.666667," + (2 - u) * scale + ")"
        );
      }
      add(until, location(segment, until));
    }
    if (frames.at(-1).offset < 1) frames.push({ ...frames.at(-1), offset: 1 });
    effect(piece, frames);
  }
  if (captures.length) effects.playCaptures = (epoch) => {
    let index = 0, frame;
    const running = /* @__PURE__ */ new Set();
    function finish(entry) {
      entry.victim.piece.style.removeProperty("visibility");
      renderer.release(entry.ctx);
      entry.ctx = entry.item = null;
      running.delete(entry);
    }
    function tick(now) {
      if (!board.isConnected || !renderer.enabled(settings)) {
        for (const entry of running) finish(entry);
        return;
      }
      const time = now - epoch;
      while (index < captures.length && captures[index].mover.start <= time) {
        const entry = captures[index++];
        if (time >= entry.mover.until) continue;
        entry.item = renderer.sprite(renderer.codeOf(entry.victim.piece), settings);
        if (!entry.item) continue;
        entry.ctx = renderer.layer(board, entry.victim.piece);
        entry.victim.piece.style.setProperty("visibility", "hidden", "important");
        running.add(entry);
      }
      for (const entry of running) {
        const { victim, mover, ctx, item, radius, offsetY } = entry;
        if (time >= mover.until) {
          finish(entry);
          continue;
        }
        const previous = victim.segments.at(-1);
        const [x, y] = previous ? location(previous, time) : victim.origin;
        const [mx, my] = location(mover, time);
        renderer.paintFrame(ctx, item, x, y, mx - x, my - y - offsetY, radius, settings.captureStyle);
      }
      if (index < captures.length || running.size) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      for (const entry of running) finish(entry);
    };
  };
  return effects;
}

// clock-intro.mjs
function halfPath(x, y, radius, rounded, side) {
  const control = rounded ? radius * 0.55228475 : 0;
  const edge = y * side, bend = (y - radius) * side;
  const end3 = x - radius;
  return `M${-x} 0 L${-x} ${bend} C${-x} ${bend + side * control} ${-end3 - control} ${edge} ${-end3} ${edge} L${end3} ${edge} C${end3 + control} ${edge} ${x} ${bend + side * control} ${x} ${bend} L${x} 0`;
}
function createClockIntro(face, settings, orientation, preview = false) {
  const duration = settings.boardFlipClockDurationMs;
  if (!duration || settings.disableAnimations || document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const strength = settings.boardFlipClockEasePercent / 100;
  const x = 0.25 + 0.25 * strength, y = 0.25 * (1 - strength);
  const easing2 = `cubic-bezier(${x},${y},${1 - x},${1 - y})`;
  function node(parent, tag, attributes) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    parent.append(element);
    return element;
  }
  const svg = node(face, "svg", { class: "lfs-clock-intro", viewBox: "-500 -500 1000 1000", "aria-hidden": "true" });
  svg.style.cssText = "position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:2147483647";
  const color = (side) => preview ? settings[side + "PieceColor"] : `var(--lfs-${side}-piece-color, ${settings[side + "PieceColor"]})`;
  const opponent = orientation === "white" ? "black" : "white";
  const radius = preview ? 106 : 64;
  const scale = radius / 8;
  const details = node(svg, "g", {
    transform: `scale(${scale})`,
    fill: color(orientation),
    stroke: color(orientation),
    "stroke-width": ".65",
    "stroke-linejoin": "round"
  });
  node(details, "circle", { r: 8, fill: "var(--c-bg-box, #262626)", stroke: "none" });
  node(details, "path", {
    d: "M-3 -12H3L2 -10H.9V-8H-.9V-10H-2Z M5 -8L6.5 -9.5L9 -7L7.5 -5.5Z",
    fill: color(opponent),
    stroke: color(opponent)
  });
  node(details, "path", { d: "M-5.8 -.55H-4.3V.55H-5.8Z M-.55 4.3H.55V5.8H-.55Z M4.3 -.55H5.8V.55H4.3Z" });
  const hand = node(details, "path", { d: "M0 -6.2L1.1 .2L0 1.6L-1.1 .2Z" });
  hand.animate({ transform: ["rotate(-50deg)", "rotate(310deg)"] }, { duration: 1050, iterations: Infinity });
  const halves = [-1, 1].map((side) => node(svg, "path", {
    d: halfPath(radius, radius, radius, true, side),
    pathLength: 100,
    fill: "none",
    stroke: color(side < 0 ? opponent : orientation),
    "stroke-width": scale * 2
  }));
  let end3;
  function remove() {
    if (end3) end3.onfinish = end3.oncancel = null;
    for (const animation of svg.getAnimations({ subtree: true })) animation.cancel();
    svg.remove();
  }
  return {
    remove,
    expand(live, target, finish) {
      if (live !== face) live.append(svg);
      const {
        halfWidth = 495,
        halfHeight = 495,
        corner = settings.boardRoundPercent * 0.625,
        rounded = true,
        thickness = 10,
        progress = [100, 100]
      } = target ?? {};
      details.animate({ opacity: [1, 0] }, { duration: duration * 0.4, easing: "ease-out", fill: "forwards" });
      halves.forEach((path, i) => {
        const to = halfPath(halfWidth, halfHeight, corner, rounded, i ? 1 : -1);
        end3 = path.animate([
          { d: `path("${path.getAttribute("d")}")`, strokeWidth: scale * 2, strokeDasharray: "100 100" },
          { d: `path("${to}")`, strokeWidth: thickness, strokeDasharray: progress[i] + " 100" }
        ], { duration, easing: easing2, fill: "both" });
      });
      end3.onfinish = end3.oncancel = () => {
        remove();
        finish();
      };
    }
  };
}

// node_modules/@badrap/result/dist/mjs/index.mjs
var _Result = class {
  unwrap(ok, err) {
    const r = this._chain((value) => Result.ok(ok ? ok(value) : value), (error) => err ? Result.ok(err(error)) : Result.err(error));
    if (r.isErr) {
      throw r.error;
    }
    return r.value;
  }
  map(ok, err) {
    return this._chain((value) => Result.ok(ok(value)), (error) => Result.err(err ? err(error) : error));
  }
  chain(ok, err) {
    return this._chain(ok, err !== null && err !== void 0 ? err : ((error) => Result.err(error)));
  }
};
var _Ok = class extends _Result {
  constructor(value) {
    super();
    this.value = value;
    this.isOk = true;
    this.isErr = false;
  }
  _chain(ok, _err) {
    return ok(this.value);
  }
};
var _Err = class extends _Result {
  constructor(error) {
    super();
    this.error = error;
    this.isOk = false;
    this.isErr = true;
  }
  _chain(_ok, err) {
    return err(this.error);
  }
};
var Result;
(function(Result2) {
  function ok(value) {
    return new _Ok(value);
  }
  Result2.ok = ok;
  function err(error) {
    return new _Err(error || new Error());
  }
  Result2.err = err;
  function all(obj) {
    if (Array.isArray(obj)) {
      const res2 = [];
      for (let i = 0; i < obj.length; i++) {
        const item = obj[i];
        if (item.isErr) {
          return item;
        }
        res2.push(item.value);
      }
      return Result2.ok(res2);
    }
    const res = {};
    const keys = Object.keys(obj);
    for (let i = 0; i < keys.length; i++) {
      const item = obj[keys[i]];
      if (item.isErr) {
        return item;
      }
      res[keys[i]] = item.value;
    }
    return Result2.ok(res);
  }
  Result2.all = all;
})(Result || (Result = {}));

// node_modules/chessops/dist/squareSet.js
var popcnt32 = (n) => {
  n = n - (n >>> 1 & 1431655765);
  n = (n & 858993459) + (n >>> 2 & 858993459);
  return Math.imul(n + (n >>> 4) & 252645135, 16843009) >> 24;
};
var bswap32 = (n) => {
  n = n >>> 8 & 16711935 | (n & 16711935) << 8;
  return n >>> 16 & 65535 | (n & 65535) << 16;
};
var rbit32 = (n) => {
  n = n >>> 1 & 1431655765 | (n & 1431655765) << 1;
  n = n >>> 2 & 858993459 | (n & 858993459) << 2;
  n = n >>> 4 & 252645135 | (n & 252645135) << 4;
  return bswap32(n);
};
var SquareSet = class _SquareSet {
  constructor(lo, hi) {
    this.lo = lo | 0;
    this.hi = hi | 0;
  }
  static fromSquare(square) {
    return square >= 32 ? new _SquareSet(0, 1 << square - 32) : new _SquareSet(1 << square, 0);
  }
  static fromRank(rank) {
    return new _SquareSet(255, 0).shl64(8 * rank);
  }
  static fromFile(file) {
    return new _SquareSet(16843009 << file, 16843009 << file);
  }
  static empty() {
    return new _SquareSet(0, 0);
  }
  static full() {
    return new _SquareSet(4294967295, 4294967295);
  }
  static corners() {
    return new _SquareSet(129, 2164260864);
  }
  static center() {
    return new _SquareSet(402653184, 24);
  }
  static backranks() {
    return new _SquareSet(255, 4278190080);
  }
  static backrank(color) {
    return color === "white" ? new _SquareSet(255, 0) : new _SquareSet(0, 4278190080);
  }
  static lightSquares() {
    return new _SquareSet(1437226410, 1437226410);
  }
  static darkSquares() {
    return new _SquareSet(2857740885, 2857740885);
  }
  complement() {
    return new _SquareSet(~this.lo, ~this.hi);
  }
  xor(other) {
    return new _SquareSet(this.lo ^ other.lo, this.hi ^ other.hi);
  }
  union(other) {
    return new _SquareSet(this.lo | other.lo, this.hi | other.hi);
  }
  intersect(other) {
    return new _SquareSet(this.lo & other.lo, this.hi & other.hi);
  }
  diff(other) {
    return new _SquareSet(this.lo & ~other.lo, this.hi & ~other.hi);
  }
  intersects(other) {
    return this.intersect(other).nonEmpty();
  }
  isDisjoint(other) {
    return this.intersect(other).isEmpty();
  }
  supersetOf(other) {
    return other.diff(this).isEmpty();
  }
  subsetOf(other) {
    return this.diff(other).isEmpty();
  }
  shr64(shift) {
    if (shift >= 64)
      return _SquareSet.empty();
    if (shift >= 32)
      return new _SquareSet(this.hi >>> shift - 32, 0);
    if (shift > 0)
      return new _SquareSet(this.lo >>> shift ^ this.hi << 32 - shift, this.hi >>> shift);
    return this;
  }
  shl64(shift) {
    if (shift >= 64)
      return _SquareSet.empty();
    if (shift >= 32)
      return new _SquareSet(0, this.lo << shift - 32);
    if (shift > 0)
      return new _SquareSet(this.lo << shift, this.hi << shift ^ this.lo >>> 32 - shift);
    return this;
  }
  bswap64() {
    return new _SquareSet(bswap32(this.hi), bswap32(this.lo));
  }
  rbit64() {
    return new _SquareSet(rbit32(this.hi), rbit32(this.lo));
  }
  minus64(other) {
    const lo = this.lo - other.lo;
    const c = (lo & other.lo & 1) + (other.lo >>> 1) + (lo >>> 1) >>> 31;
    return new _SquareSet(lo, this.hi - (other.hi + c));
  }
  equals(other) {
    return this.lo === other.lo && this.hi === other.hi;
  }
  size() {
    return popcnt32(this.lo) + popcnt32(this.hi);
  }
  isEmpty() {
    return this.lo === 0 && this.hi === 0;
  }
  nonEmpty() {
    return this.lo !== 0 || this.hi !== 0;
  }
  has(square) {
    return (square >= 32 ? this.hi & 1 << square - 32 : this.lo & 1 << square) !== 0;
  }
  set(square, on) {
    return on ? this.with(square) : this.without(square);
  }
  with(square) {
    return square >= 32 ? new _SquareSet(this.lo, this.hi | 1 << square - 32) : new _SquareSet(this.lo | 1 << square, this.hi);
  }
  without(square) {
    return square >= 32 ? new _SquareSet(this.lo, this.hi & ~(1 << square - 32)) : new _SquareSet(this.lo & ~(1 << square), this.hi);
  }
  toggle(square) {
    return square >= 32 ? new _SquareSet(this.lo, this.hi ^ 1 << square - 32) : new _SquareSet(this.lo ^ 1 << square, this.hi);
  }
  last() {
    if (this.hi !== 0)
      return 63 - Math.clz32(this.hi);
    if (this.lo !== 0)
      return 31 - Math.clz32(this.lo);
    return;
  }
  first() {
    if (this.lo !== 0)
      return 31 - Math.clz32(this.lo & -this.lo);
    if (this.hi !== 0)
      return 63 - Math.clz32(this.hi & -this.hi);
    return;
  }
  withoutFirst() {
    if (this.lo !== 0)
      return new _SquareSet(this.lo & this.lo - 1, this.hi);
    return new _SquareSet(0, this.hi & this.hi - 1);
  }
  moreThanOne() {
    return this.hi !== 0 && this.lo !== 0 || (this.lo & this.lo - 1) !== 0 || (this.hi & this.hi - 1) !== 0;
  }
  singleSquare() {
    return this.moreThanOne() ? void 0 : this.last();
  }
  *[Symbol.iterator]() {
    let lo = this.lo;
    let hi = this.hi;
    while (lo !== 0) {
      const idx = 31 - Math.clz32(lo & -lo);
      lo ^= 1 << idx;
      yield idx;
    }
    while (hi !== 0) {
      const idx = 31 - Math.clz32(hi & -hi);
      hi ^= 1 << idx;
      yield 32 + idx;
    }
  }
  *reversed() {
    let lo = this.lo;
    let hi = this.hi;
    while (hi !== 0) {
      const idx = 31 - Math.clz32(hi);
      hi ^= 1 << idx;
      yield 32 + idx;
    }
    while (lo !== 0) {
      const idx = 31 - Math.clz32(lo);
      lo ^= 1 << idx;
      yield idx;
    }
  }
};

// node_modules/chessops/dist/types.js
var FILE_NAMES = ["a", "b", "c", "d", "e", "f", "g", "h"];
var RANK_NAMES = ["1", "2", "3", "4", "5", "6", "7", "8"];
var COLORS = ["white", "black"];
var ROLES = ["pawn", "knight", "bishop", "rook", "queen", "king"];
var CASTLING_SIDES = ["a", "h"];
var isDrop = (v) => "role" in v;

// node_modules/chessops/dist/util.js
var defined = (v) => v !== void 0;
var opposite2 = (color) => color === "white" ? "black" : "white";
var squareRank = (square) => square >> 3;
var squareFile = (square) => square & 7;
var squareFromCoords = (file, rank) => 0 <= file && file < 8 && 0 <= rank && rank < 8 ? file + 8 * rank : void 0;
var roleToChar = (role) => {
  switch (role) {
    case "pawn":
      return "p";
    case "knight":
      return "n";
    case "bishop":
      return "b";
    case "rook":
      return "r";
    case "queen":
      return "q";
    case "king":
      return "k";
  }
};
function charToRole(ch) {
  switch (ch.toLowerCase()) {
    case "p":
      return "pawn";
    case "n":
      return "knight";
    case "b":
      return "bishop";
    case "r":
      return "rook";
    case "q":
      return "queen";
    case "k":
      return "king";
    default:
      return;
  }
}
function parseSquare(str) {
  if (str.length !== 2)
    return;
  return squareFromCoords(str.charCodeAt(0) - "a".charCodeAt(0), str.charCodeAt(1) - "1".charCodeAt(0));
}
var makeSquare = (square) => FILE_NAMES[squareFile(square)] + RANK_NAMES[squareRank(square)];
var kingCastlesTo = (color, side) => color === "white" ? side === "a" ? 2 : 6 : side === "a" ? 58 : 62;
var rookCastlesTo = (color, side) => color === "white" ? side === "a" ? 3 : 5 : side === "a" ? 59 : 61;

// node_modules/chessops/dist/attacks.js
var computeRange = (square, deltas) => {
  let range = SquareSet.empty();
  for (const delta of deltas) {
    const sq = square + delta;
    if (0 <= sq && sq < 64 && Math.abs(squareFile(square) - squareFile(sq)) <= 2) {
      range = range.with(sq);
    }
  }
  return range;
};
var tabulate = (f) => {
  const table = [];
  for (let square = 0; square < 64; square++)
    table[square] = f(square);
  return table;
};
var KING_ATTACKS = tabulate((sq) => computeRange(sq, [-9, -8, -7, -1, 1, 7, 8, 9]));
var KNIGHT_ATTACKS = tabulate((sq) => computeRange(sq, [-17, -15, -10, -6, 6, 10, 15, 17]));
var PAWN_ATTACKS = {
  white: tabulate((sq) => computeRange(sq, [7, 9])),
  black: tabulate((sq) => computeRange(sq, [-7, -9]))
};
var kingAttacks = (square) => KING_ATTACKS[square];
var knightAttacks = (square) => KNIGHT_ATTACKS[square];
var pawnAttacks = (color, square) => PAWN_ATTACKS[color][square];
var FILE_RANGE = tabulate((sq) => SquareSet.fromFile(squareFile(sq)).without(sq));
var RANK_RANGE = tabulate((sq) => SquareSet.fromRank(squareRank(sq)).without(sq));
var DIAG_RANGE = tabulate((sq) => {
  const diag = new SquareSet(134480385, 2151686160);
  const shift = 8 * (squareRank(sq) - squareFile(sq));
  return (shift >= 0 ? diag.shl64(shift) : diag.shr64(-shift)).without(sq);
});
var ANTI_DIAG_RANGE = tabulate((sq) => {
  const diag = new SquareSet(270549120, 16909320);
  const shift = 8 * (squareRank(sq) + squareFile(sq) - 7);
  return (shift >= 0 ? diag.shl64(shift) : diag.shr64(-shift)).without(sq);
});
var hyperbola = (sq, range, occupied) => {
  const o = range.intersect(occupied);
  const fwd = o.minus64(SquareSet.fromSquare(sq));
  const rev = o.bswap64().minus64(SquareSet.fromSquare(56 ^ sq));
  return fwd.xor(rev.bswap64()).intersect(range);
};
var rankAttacks = (sq, occupied) => {
  const range = RANK_RANGE[sq];
  const o = range.intersect(occupied);
  const fwd = o.minus64(SquareSet.fromSquare(sq));
  const rev = o.rbit64().minus64(SquareSet.fromSquare(63 - sq));
  return fwd.xor(rev.rbit64()).intersect(range);
};
var bishopAttacks = (square, occupied) => {
  return hyperbola(square, DIAG_RANGE[square], occupied).xor(hyperbola(square, ANTI_DIAG_RANGE[square], occupied));
};
var rookAttacks = (square, occupied) => hyperbola(square, FILE_RANGE[square], occupied).xor(rankAttacks(square, occupied));
var queenAttacks = (square, occupied) => bishopAttacks(square, occupied).xor(rookAttacks(square, occupied));
var attacks = (piece, square, occupied) => {
  switch (piece.role) {
    case "pawn":
      return pawnAttacks(piece.color, square);
    case "knight":
      return knightAttacks(square);
    case "bishop":
      return bishopAttacks(square, occupied);
    case "rook":
      return rookAttacks(square, occupied);
    case "queen":
      return queenAttacks(square, occupied);
    case "king":
      return kingAttacks(square);
  }
};
var ray = (a, b) => {
  const other = SquareSet.fromSquare(b);
  if (RANK_RANGE[a].intersects(other))
    return RANK_RANGE[a].with(a);
  if (ANTI_DIAG_RANGE[a].intersects(other))
    return ANTI_DIAG_RANGE[a].with(a);
  if (DIAG_RANGE[a].intersects(other))
    return DIAG_RANGE[a].with(a);
  if (FILE_RANGE[a].intersects(other))
    return FILE_RANGE[a].with(a);
  return SquareSet.empty();
};
var between = (a, b) => ray(a, b).intersect(SquareSet.full().shl64(a).xor(SquareSet.full().shl64(b))).withoutFirst();

// node_modules/chessops/dist/board.js
var Board = class _Board {
  constructor() {
  }
  static default() {
    const board = new _Board();
    board.reset();
    return board;
  }
  /**
   * Resets all pieces to the default starting position for standard chess.
   */
  reset() {
    this.occupied = new SquareSet(65535, 4294901760);
    this.promoted = SquareSet.empty();
    this.white = new SquareSet(65535, 0);
    this.black = new SquareSet(0, 4294901760);
    this.pawn = new SquareSet(65280, 16711680);
    this.knight = new SquareSet(66, 1107296256);
    this.bishop = new SquareSet(36, 603979776);
    this.rook = new SquareSet(129, 2164260864);
    this.queen = new SquareSet(8, 134217728);
    this.king = new SquareSet(16, 268435456);
  }
  static empty() {
    const board = new _Board();
    board.clear();
    return board;
  }
  clear() {
    this.occupied = SquareSet.empty();
    this.promoted = SquareSet.empty();
    for (const color of COLORS)
      this[color] = SquareSet.empty();
    for (const role of ROLES)
      this[role] = SquareSet.empty();
  }
  clone() {
    const board = new _Board();
    board.occupied = this.occupied;
    board.promoted = this.promoted;
    for (const color of COLORS)
      board[color] = this[color];
    for (const role of ROLES)
      board[role] = this[role];
    return board;
  }
  getColor(square) {
    if (this.white.has(square))
      return "white";
    if (this.black.has(square))
      return "black";
    return;
  }
  getRole(square) {
    for (const role of ROLES) {
      if (this[role].has(square))
        return role;
    }
    return;
  }
  get(square) {
    const color = this.getColor(square);
    if (!color)
      return;
    const role = this.getRole(square);
    const promoted = this.promoted.has(square);
    return { color, role, promoted };
  }
  /**
   * Removes and returns the piece from the given `square`, if any.
   */
  take(square) {
    const piece = this.get(square);
    if (piece) {
      this.occupied = this.occupied.without(square);
      this[piece.color] = this[piece.color].without(square);
      this[piece.role] = this[piece.role].without(square);
      if (piece.promoted)
        this.promoted = this.promoted.without(square);
    }
    return piece;
  }
  /**
   * Put `piece` onto `square`, potentially replacing an existing piece.
   * Returns the existing piece, if any.
   */
  set(square, piece) {
    const old = this.take(square);
    this.occupied = this.occupied.with(square);
    this[piece.color] = this[piece.color].with(square);
    this[piece.role] = this[piece.role].with(square);
    if (piece.promoted)
      this.promoted = this.promoted.with(square);
    return old;
  }
  has(square) {
    return this.occupied.has(square);
  }
  *[Symbol.iterator]() {
    for (const square of this.occupied) {
      yield [square, this.get(square)];
    }
  }
  pieces(color, role) {
    return this[color].intersect(this[role]);
  }
  rooksAndQueens() {
    return this.rook.union(this.queen);
  }
  bishopsAndQueens() {
    return this.bishop.union(this.queen);
  }
  steppers() {
    return this.knight.union(this.pawn).union(this.king);
  }
  sliders() {
    return this.bishop.union(this.rook).union(this.queen);
  }
  /**
   * Finds the unique king of the given `color`, if any.
   */
  kingOf(color) {
    return this.pieces(color, "king").singleSquare();
  }
};

// node_modules/chessops/dist/chess.js
var IllegalSetup;
(function(IllegalSetup2) {
  IllegalSetup2["Empty"] = "ERR_EMPTY";
  IllegalSetup2["OppositeCheck"] = "ERR_OPPOSITE_CHECK";
  IllegalSetup2["PawnsOnBackrank"] = "ERR_PAWNS_ON_BACKRANK";
  IllegalSetup2["Kings"] = "ERR_KINGS";
  IllegalSetup2["Variant"] = "ERR_VARIANT";
})(IllegalSetup || (IllegalSetup = {}));
var PositionError = class extends Error {
};
var attacksTo = (square, attacker, board, occupied) => board[attacker].intersect(rookAttacks(square, occupied).intersect(board.rooksAndQueens()).union(bishopAttacks(square, occupied).intersect(board.bishopsAndQueens())).union(knightAttacks(square).intersect(board.knight)).union(kingAttacks(square).intersect(board.king)).union(pawnAttacks(opposite2(attacker), square).intersect(board.pawn)));
var Castles = class _Castles {
  constructor() {
  }
  static default() {
    const castles = new _Castles();
    castles.castlingRights = SquareSet.corners();
    castles.rook = {
      white: { a: 0, h: 7 },
      black: { a: 56, h: 63 }
    };
    castles.path = {
      white: { a: new SquareSet(14, 0), h: new SquareSet(96, 0) },
      black: { a: new SquareSet(0, 234881024), h: new SquareSet(0, 1610612736) }
    };
    return castles;
  }
  static empty() {
    const castles = new _Castles();
    castles.castlingRights = SquareSet.empty();
    castles.rook = {
      white: { a: void 0, h: void 0 },
      black: { a: void 0, h: void 0 }
    };
    castles.path = {
      white: { a: SquareSet.empty(), h: SquareSet.empty() },
      black: { a: SquareSet.empty(), h: SquareSet.empty() }
    };
    return castles;
  }
  clone() {
    const castles = new _Castles();
    castles.castlingRights = this.castlingRights;
    castles.rook = {
      white: { a: this.rook.white.a, h: this.rook.white.h },
      black: { a: this.rook.black.a, h: this.rook.black.h }
    };
    castles.path = {
      white: { a: this.path.white.a, h: this.path.white.h },
      black: { a: this.path.black.a, h: this.path.black.h }
    };
    return castles;
  }
  add(color, side, king2, rook2) {
    const kingTo = kingCastlesTo(color, side);
    const rookTo = rookCastlesTo(color, side);
    this.castlingRights = this.castlingRights.with(rook2);
    this.rook[color][side] = rook2;
    this.path[color][side] = between(rook2, rookTo).with(rookTo).union(between(king2, kingTo).with(kingTo)).without(king2).without(rook2);
  }
  static fromSetup(setup) {
    const castles = _Castles.empty();
    const rooks = setup.castlingRights.intersect(setup.board.rook);
    for (const color of COLORS) {
      const backrank = SquareSet.backrank(color);
      const king2 = setup.board.kingOf(color);
      if (!defined(king2) || !backrank.has(king2))
        continue;
      const side = rooks.intersect(setup.board[color]).intersect(backrank);
      const aSide = side.first();
      if (defined(aSide) && aSide < king2)
        castles.add(color, "a", king2, aSide);
      const hSide = side.last();
      if (defined(hSide) && king2 < hSide)
        castles.add(color, "h", king2, hSide);
    }
    return castles;
  }
  discardRook(square) {
    if (this.castlingRights.has(square)) {
      this.castlingRights = this.castlingRights.without(square);
      for (const color of COLORS) {
        for (const side of CASTLING_SIDES) {
          if (this.rook[color][side] === square)
            this.rook[color][side] = void 0;
        }
      }
    }
  }
  discardColor(color) {
    this.castlingRights = this.castlingRights.diff(SquareSet.backrank(color));
    this.rook[color].a = void 0;
    this.rook[color].h = void 0;
  }
};
var Position = class {
  constructor(rules) {
    this.rules = rules;
  }
  reset() {
    this.board = Board.default();
    this.pockets = void 0;
    this.turn = "white";
    this.castles = Castles.default();
    this.epSquare = void 0;
    this.remainingChecks = void 0;
    this.halfmoves = 0;
    this.fullmoves = 1;
  }
  setupUnchecked(setup) {
    this.board = setup.board.clone();
    this.board.promoted = SquareSet.empty();
    this.pockets = void 0;
    this.turn = setup.turn;
    this.castles = Castles.fromSetup(setup);
    this.epSquare = validEpSquare(this, setup.epSquare);
    this.remainingChecks = void 0;
    this.halfmoves = setup.halfmoves;
    this.fullmoves = setup.fullmoves;
  }
  // When subclassing overwrite at least:
  //
  // - static default()
  // - static fromSetup()
  // - static clone()
  //
  // - dests()
  // - isVariantEnd()
  // - variantOutcome()
  // - hasInsufficientMaterial()
  // - isStandardMaterial()
  kingAttackers(square, attacker, occupied) {
    return attacksTo(square, attacker, this.board, occupied);
  }
  playCaptureAt(square, captured) {
    this.halfmoves = 0;
    if (captured.role === "rook")
      this.castles.discardRook(square);
    if (this.pockets)
      this.pockets[opposite2(captured.color)][captured.promoted ? "pawn" : captured.role]++;
  }
  ctx() {
    const variantEnd = this.isVariantEnd();
    const king2 = this.board.kingOf(this.turn);
    if (!defined(king2)) {
      return { king: king2, blockers: SquareSet.empty(), checkers: SquareSet.empty(), variantEnd, mustCapture: false };
    }
    const snipers = rookAttacks(king2, SquareSet.empty()).intersect(this.board.rooksAndQueens()).union(bishopAttacks(king2, SquareSet.empty()).intersect(this.board.bishopsAndQueens())).intersect(this.board[opposite2(this.turn)]);
    let blockers = SquareSet.empty();
    for (const sniper of snipers) {
      const b = between(king2, sniper).intersect(this.board.occupied);
      if (!b.moreThanOne())
        blockers = blockers.union(b);
    }
    const checkers = this.kingAttackers(king2, opposite2(this.turn), this.board.occupied);
    return {
      king: king2,
      blockers,
      checkers,
      variantEnd,
      mustCapture: false
    };
  }
  clone() {
    var _a, _b;
    const pos = new this.constructor();
    pos.board = this.board.clone();
    pos.pockets = (_a = this.pockets) === null || _a === void 0 ? void 0 : _a.clone();
    pos.turn = this.turn;
    pos.castles = this.castles.clone();
    pos.epSquare = this.epSquare;
    pos.remainingChecks = (_b = this.remainingChecks) === null || _b === void 0 ? void 0 : _b.clone();
    pos.halfmoves = this.halfmoves;
    pos.fullmoves = this.fullmoves;
    return pos;
  }
  validate() {
    if (this.board.occupied.isEmpty())
      return Result.err(new PositionError(IllegalSetup.Empty));
    if (this.board.king.size() !== 2)
      return Result.err(new PositionError(IllegalSetup.Kings));
    if (!defined(this.board.kingOf(this.turn)))
      return Result.err(new PositionError(IllegalSetup.Kings));
    const otherKing = this.board.kingOf(opposite2(this.turn));
    if (!defined(otherKing))
      return Result.err(new PositionError(IllegalSetup.Kings));
    if (this.kingAttackers(otherKing, this.turn, this.board.occupied).nonEmpty()) {
      return Result.err(new PositionError(IllegalSetup.OppositeCheck));
    }
    if (SquareSet.backranks().intersects(this.board.pawn)) {
      return Result.err(new PositionError(IllegalSetup.PawnsOnBackrank));
    }
    return Result.ok(void 0);
  }
  dropDests(_ctx) {
    return SquareSet.empty();
  }
  dests(square, ctx) {
    ctx = ctx || this.ctx();
    if (ctx.variantEnd)
      return SquareSet.empty();
    const piece = this.board.get(square);
    if (!piece || piece.color !== this.turn)
      return SquareSet.empty();
    let pseudo, legal;
    if (piece.role === "pawn") {
      pseudo = pawnAttacks(this.turn, square).intersect(this.board[opposite2(this.turn)]);
      const delta = this.turn === "white" ? 8 : -8;
      const step2 = square + delta;
      if (0 <= step2 && step2 < 64 && !this.board.occupied.has(step2)) {
        pseudo = pseudo.with(step2);
        const canDoubleStep = this.turn === "white" ? square < 16 : square >= 64 - 16;
        const doubleStep = step2 + delta;
        if (canDoubleStep && !this.board.occupied.has(doubleStep)) {
          pseudo = pseudo.with(doubleStep);
        }
      }
      if (defined(this.epSquare) && canCaptureEp(this, square, ctx)) {
        legal = SquareSet.fromSquare(this.epSquare);
      }
    } else if (piece.role === "bishop")
      pseudo = bishopAttacks(square, this.board.occupied);
    else if (piece.role === "knight")
      pseudo = knightAttacks(square);
    else if (piece.role === "rook")
      pseudo = rookAttacks(square, this.board.occupied);
    else if (piece.role === "queen")
      pseudo = queenAttacks(square, this.board.occupied);
    else
      pseudo = kingAttacks(square);
    pseudo = pseudo.diff(this.board[this.turn]);
    if (defined(ctx.king)) {
      if (piece.role === "king") {
        const occ = this.board.occupied.without(square);
        for (const to of pseudo) {
          if (this.kingAttackers(to, opposite2(this.turn), occ).nonEmpty())
            pseudo = pseudo.without(to);
        }
        return pseudo.union(castlingDest(this, "a", ctx)).union(castlingDest(this, "h", ctx));
      }
      if (ctx.checkers.nonEmpty()) {
        const checker = ctx.checkers.singleSquare();
        if (!defined(checker))
          return SquareSet.empty();
        pseudo = pseudo.intersect(between(checker, ctx.king).with(checker));
      }
      if (ctx.blockers.has(square))
        pseudo = pseudo.intersect(ray(square, ctx.king));
    }
    if (legal)
      pseudo = pseudo.union(legal);
    return pseudo;
  }
  isVariantEnd() {
    return false;
  }
  variantOutcome(_ctx) {
    return;
  }
  hasInsufficientMaterial(color) {
    if (this.board[color].intersect(this.board.pawn.union(this.board.rooksAndQueens())).nonEmpty())
      return false;
    if (this.board[color].intersects(this.board.knight)) {
      return this.board[color].size() <= 2 && this.board[opposite2(color)].diff(this.board.king).diff(this.board.queen).isEmpty();
    }
    if (this.board[color].intersects(this.board.bishop)) {
      const sameColor = !this.board.bishop.intersects(SquareSet.darkSquares()) || !this.board.bishop.intersects(SquareSet.lightSquares());
      return sameColor && this.board.pawn.isEmpty() && this.board.knight.isEmpty();
    }
    return true;
  }
  // The following should be identical in all subclasses
  toSetup() {
    var _a, _b;
    return {
      board: this.board.clone(),
      pockets: (_a = this.pockets) === null || _a === void 0 ? void 0 : _a.clone(),
      turn: this.turn,
      castlingRights: this.castles.castlingRights,
      epSquare: legalEpSquare(this),
      remainingChecks: (_b = this.remainingChecks) === null || _b === void 0 ? void 0 : _b.clone(),
      halfmoves: Math.min(this.halfmoves, 150),
      fullmoves: Math.min(Math.max(this.fullmoves, 1), 9999)
    };
  }
  isInsufficientMaterial() {
    return COLORS.every((color) => this.hasInsufficientMaterial(color));
  }
  hasDests(ctx) {
    ctx = ctx || this.ctx();
    for (const square of this.board[this.turn]) {
      if (this.dests(square, ctx).nonEmpty())
        return true;
    }
    return this.dropDests(ctx).nonEmpty();
  }
  isLegal(move3, ctx) {
    if (isDrop(move3)) {
      if (!this.pockets || this.pockets[this.turn][move3.role] <= 0)
        return false;
      if (move3.role === "pawn" && SquareSet.backranks().has(move3.to))
        return false;
      return this.dropDests(ctx).has(move3.to);
    } else {
      if (move3.promotion === "pawn")
        return false;
      if (move3.promotion === "king" && this.rules !== "antichess")
        return false;
      if (!!move3.promotion !== (this.board.pawn.has(move3.from) && SquareSet.backranks().has(move3.to)))
        return false;
      const dests = this.dests(move3.from, ctx);
      return dests.has(move3.to) || dests.has(normalizeMove(this, move3).to);
    }
  }
  isCheck() {
    const king2 = this.board.kingOf(this.turn);
    return defined(king2) && this.kingAttackers(king2, opposite2(this.turn), this.board.occupied).nonEmpty();
  }
  isEnd(ctx) {
    if (ctx ? ctx.variantEnd : this.isVariantEnd())
      return true;
    return this.isInsufficientMaterial() || !this.hasDests(ctx);
  }
  isCheckmate(ctx) {
    ctx = ctx || this.ctx();
    return !ctx.variantEnd && ctx.checkers.nonEmpty() && !this.hasDests(ctx);
  }
  isStalemate(ctx) {
    ctx = ctx || this.ctx();
    return !ctx.variantEnd && ctx.checkers.isEmpty() && !this.hasDests(ctx);
  }
  outcome(ctx) {
    const variantOutcome = this.variantOutcome(ctx);
    if (variantOutcome)
      return variantOutcome;
    ctx = ctx || this.ctx();
    if (this.isCheckmate(ctx))
      return { winner: opposite2(this.turn) };
    else if (this.isInsufficientMaterial() || this.isStalemate(ctx))
      return { winner: void 0 };
    else
      return;
  }
  allDests(ctx) {
    ctx = ctx || this.ctx();
    const d = /* @__PURE__ */ new Map();
    if (ctx.variantEnd)
      return d;
    for (const square of this.board[this.turn]) {
      d.set(square, this.dests(square, ctx));
    }
    return d;
  }
  play(move3) {
    const turn = this.turn;
    const epSquare = this.epSquare;
    const castling = castlingSide(this, move3);
    this.epSquare = void 0;
    this.halfmoves += 1;
    if (turn === "black")
      this.fullmoves += 1;
    this.turn = opposite2(turn);
    if (isDrop(move3)) {
      this.board.set(move3.to, { role: move3.role, color: turn });
      if (this.pockets)
        this.pockets[turn][move3.role]--;
      if (move3.role === "pawn")
        this.halfmoves = 0;
    } else {
      const piece = this.board.take(move3.from);
      if (!piece)
        return;
      let epCapture;
      if (piece.role === "pawn") {
        this.halfmoves = 0;
        if (move3.to === epSquare) {
          epCapture = this.board.take(move3.to + (turn === "white" ? -8 : 8));
        }
        const delta = move3.from - move3.to;
        if (Math.abs(delta) === 16 && 8 <= move3.from && move3.from <= 55) {
          this.epSquare = move3.from + move3.to >> 1;
        }
        if (move3.promotion) {
          piece.role = move3.promotion;
          piece.promoted = !!this.pockets;
        }
      } else if (piece.role === "rook") {
        this.castles.discardRook(move3.from);
      } else if (piece.role === "king") {
        if (castling) {
          const rookFrom = this.castles.rook[turn][castling];
          if (defined(rookFrom)) {
            const rook2 = this.board.take(rookFrom);
            this.board.set(kingCastlesTo(turn, castling), piece);
            if (rook2)
              this.board.set(rookCastlesTo(turn, castling), rook2);
          }
        }
        this.castles.discardColor(turn);
      }
      if (!castling) {
        const capture = this.board.set(move3.to, piece) || epCapture;
        if (capture)
          this.playCaptureAt(move3.to, capture);
      }
    }
    if (this.remainingChecks) {
      if (this.isCheck())
        this.remainingChecks[turn] = Math.max(this.remainingChecks[turn] - 1, 0);
    }
  }
};
var Chess = class extends Position {
  constructor() {
    super("chess");
  }
  static default() {
    const pos = new this();
    pos.reset();
    return pos;
  }
  static fromSetup(setup) {
    const pos = new this();
    pos.setupUnchecked(setup);
    return pos.validate().map((_) => pos);
  }
  clone() {
    return super.clone();
  }
};
var validEpSquare = (pos, square) => {
  if (!defined(square))
    return;
  const epRank = pos.turn === "white" ? 5 : 2;
  const forward = pos.turn === "white" ? 8 : -8;
  if (squareRank(square) !== epRank)
    return;
  if (pos.board.occupied.has(square) || pos.board.occupied.has(square + forward))
    return;
  const pawn2 = square - forward;
  if (!pos.board.pawn.has(pawn2) || !pos.board[opposite2(pos.turn)].has(pawn2))
    return;
  return square;
};
var legalEpSquare = (pos) => {
  if (!defined(pos.epSquare))
    return;
  const ctx = pos.ctx();
  const ourPawns = pos.board.pieces(pos.turn, "pawn");
  const candidates = ourPawns.intersect(pawnAttacks(opposite2(pos.turn), pos.epSquare));
  for (const candidate of candidates) {
    if (pos.dests(candidate, ctx).has(pos.epSquare))
      return pos.epSquare;
  }
  return;
};
var canCaptureEp = (pos, pawnFrom, ctx) => {
  if (!defined(pos.epSquare))
    return false;
  if (!pawnAttacks(pos.turn, pawnFrom).has(pos.epSquare))
    return false;
  if (!defined(ctx.king))
    return true;
  const delta = pos.turn === "white" ? 8 : -8;
  const captured = pos.epSquare - delta;
  return pos.kingAttackers(ctx.king, opposite2(pos.turn), pos.board.occupied.toggle(pawnFrom).toggle(captured).with(pos.epSquare)).without(captured).isEmpty();
};
var castlingDest = (pos, side, ctx) => {
  if (!defined(ctx.king) || ctx.checkers.nonEmpty())
    return SquareSet.empty();
  const rook2 = pos.castles.rook[pos.turn][side];
  if (!defined(rook2))
    return SquareSet.empty();
  if (pos.castles.path[pos.turn][side].intersects(pos.board.occupied))
    return SquareSet.empty();
  const kingTo = kingCastlesTo(pos.turn, side);
  const kingPath = between(ctx.king, kingTo);
  const occ = pos.board.occupied.without(ctx.king);
  for (const sq of kingPath) {
    if (pos.kingAttackers(sq, opposite2(pos.turn), occ).nonEmpty())
      return SquareSet.empty();
  }
  const rookTo = rookCastlesTo(pos.turn, side);
  const after = pos.board.occupied.toggle(ctx.king).toggle(rook2).toggle(rookTo);
  if (pos.kingAttackers(kingTo, opposite2(pos.turn), after).nonEmpty())
    return SquareSet.empty();
  return SquareSet.fromSquare(rook2);
};
var castlingSide = (pos, move3) => {
  if (isDrop(move3))
    return;
  const delta = move3.to - move3.from;
  if (Math.abs(delta) !== 2 && !pos.board[pos.turn].has(move3.to))
    return;
  if (!pos.board.king.has(move3.from))
    return;
  return delta > 0 ? "h" : "a";
};
var normalizeMove = (pos, move3) => {
  const side = castlingSide(pos, move3);
  if (!side)
    return move3;
  const rookFrom = pos.castles.rook[pos.turn][side];
  return {
    from: move3.from,
    to: defined(rookFrom) ? rookFrom : move3.to
  };
};

// node_modules/chessops/dist/san.js
var parseSan = (pos, san) => {
  const ctx = pos.ctx();
  const match = san.match(/^([NBRQK])?([a-h])?([1-8])?[-x]?([a-h][1-8])(?:=?([nbrqkNBRQK]))?[+#]?$/);
  if (!match) {
    let castlingSide2;
    if (san === "O-O" || san === "O-O+" || san === "O-O#")
      castlingSide2 = "h";
    else if (san === "O-O-O" || san === "O-O-O+" || san === "O-O-O#")
      castlingSide2 = "a";
    if (castlingSide2) {
      const rook2 = pos.castles.rook[pos.turn][castlingSide2];
      if (!defined(ctx.king) || !defined(rook2) || !pos.dests(ctx.king, ctx).has(rook2))
        return;
      return {
        from: ctx.king,
        to: rook2
      };
    }
    const match2 = san.match(/^([pnbrqkPNBRQK])?@([a-h][1-8])[+#]?$/);
    if (!match2)
      return;
    const move3 = {
      role: match2[1] ? charToRole(match2[1]) : "pawn",
      to: parseSquare(match2[2])
    };
    return pos.isLegal(move3, ctx) ? move3 : void 0;
  }
  const role = match[1] ? charToRole(match[1]) : "pawn";
  const to = parseSquare(match[4]);
  const promotion = match[5] ? charToRole(match[5]) : void 0;
  if (!!promotion !== (role === "pawn" && SquareSet.backranks().has(to)))
    return;
  if (promotion === "king" && pos.rules !== "antichess")
    return;
  let candidates = pos.board.pieces(pos.turn, role);
  if (role === "pawn" && !match[2])
    candidates = candidates.intersect(SquareSet.fromFile(squareFile(to)));
  else if (match[2])
    candidates = candidates.intersect(SquareSet.fromFile(match[2].charCodeAt(0) - "a".charCodeAt(0)));
  if (match[3])
    candidates = candidates.intersect(SquareSet.fromRank(match[3].charCodeAt(0) - "1".charCodeAt(0)));
  const pawnAdvance = role === "pawn" ? SquareSet.fromFile(squareFile(to)) : SquareSet.empty();
  candidates = candidates.intersect(pawnAdvance.union(attacks({ color: opposite2(pos.turn), role }, to, pos.board.occupied)));
  let from;
  for (const candidate of candidates) {
    if (pos.dests(candidate, ctx).has(to)) {
      if (defined(from))
        return;
      from = candidate;
    }
  }
  if (!defined(from))
    return;
  return {
    from,
    to,
    promotion
  };
};

// node_modules/chessops/dist/fen.js
var INITIAL_BOARD_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
var INITIAL_EPD = INITIAL_BOARD_FEN + " w KQkq -";
var INITIAL_FEN = INITIAL_EPD + " 0 1";
var EMPTY_BOARD_FEN = "8/8/8/8/8/8/8/8";
var EMPTY_EPD = EMPTY_BOARD_FEN + " w - -";
var EMPTY_FEN = EMPTY_EPD + " 0 1";
var InvalidFen;
(function(InvalidFen2) {
  InvalidFen2["Fen"] = "ERR_FEN";
  InvalidFen2["Board"] = "ERR_BOARD";
  InvalidFen2["Pockets"] = "ERR_POCKETS";
  InvalidFen2["Turn"] = "ERR_TURN";
  InvalidFen2["Castling"] = "ERR_CASTLING";
  InvalidFen2["EpSquare"] = "ERR_EP_SQUARE";
  InvalidFen2["RemainingChecks"] = "ERR_REMAINING_CHECKS";
  InvalidFen2["Halfmoves"] = "ERR_HALFMOVES";
  InvalidFen2["Fullmoves"] = "ERR_FULLMOVES";
})(InvalidFen || (InvalidFen = {}));
var makePiece2 = (piece) => {
  let r = roleToChar(piece.role);
  if (piece.color === "white")
    r = r.toUpperCase();
  if (piece.promoted)
    r += "~";
  return r;
};
var makeBoardFen = (board) => {
  let fen = "";
  let empty = 0;
  for (let rank = 7; rank >= 0; rank--) {
    for (let file = 0; file < 8; file++) {
      const square = file + rank * 8;
      const piece = board.get(square);
      if (!piece)
        empty++;
      else {
        if (empty > 0) {
          fen += empty;
          empty = 0;
        }
        fen += makePiece2(piece);
      }
      if (file === 7) {
        if (empty > 0) {
          fen += empty;
          empty = 0;
        }
        if (rank !== 0)
          fen += "/";
      }
    }
  }
  return fen;
};
var makePocket = (material) => ROLES.map((role) => roleToChar(role).repeat(material[role])).join("");
var makePockets = (pocket) => makePocket(pocket.white).toUpperCase() + makePocket(pocket.black);
var makeCastlingFen = (board, castlingRights) => {
  let fen = "";
  for (const color of COLORS) {
    const backrank = SquareSet.backrank(color);
    let king2 = board.kingOf(color);
    if (defined(king2) && !backrank.has(king2))
      king2 = void 0;
    const candidates = board.pieces(color, "rook").intersect(backrank);
    for (const rook2 of castlingRights.intersect(backrank).reversed()) {
      if (rook2 === candidates.first() && defined(king2) && rook2 < king2) {
        fen += color === "white" ? "Q" : "q";
      } else if (rook2 === candidates.last() && defined(king2) && king2 < rook2) {
        fen += color === "white" ? "K" : "k";
      } else {
        const file = FILE_NAMES[squareFile(rook2)];
        fen += color === "white" ? file.toUpperCase() : file;
      }
    }
  }
  return fen || "-";
};
var makeRemainingChecks = (checks) => `${checks.white}+${checks.black}`;
var makeFen = (setup, opts) => [
  makeBoardFen(setup.board) + (setup.pockets ? `[${makePockets(setup.pockets)}]` : ""),
  setup.turn[0],
  makeCastlingFen(setup.board, setup.castlingRights),
  defined(setup.epSquare) ? makeSquare(setup.epSquare) : "-",
  ...setup.remainingChecks ? [makeRemainingChecks(setup.remainingChecks)] : [],
  ...(opts === null || opts === void 0 ? void 0 : opts.epd) ? [] : [Math.max(0, Math.min(setup.halfmoves, 9999)), Math.max(1, Math.min(setup.fullmoves, 9999))]
].join(" ");

// puzzle-history.mjs
function puzzleHistory(pgn, initialPly) {
  const pos = Chess.default();
  const frames = [];
  const save = (lastMove) => frames.push({
    fen: makeFen(pos.toSetup()),
    turn: pos.turn,
    check: pos.isCheck(),
    lastMove
  });
  const moves = pgn.replace(/\d+\.+/g, " ").trim().split(/\s+/);
  const count = Number.isInteger(initialPly) ? initialPly + 1 : moves.length;
  if (!count || count > moves.length) return;
  const firstFrame = Math.max(0, count - 10);
  if (!firstFrame) save([]);
  for (let i = 0; i < count; i++) {
    const token = moves[i];
    const move3 = parseSan(pos, token.replace(/[!?]+$/, ""));
    if (!move3) return;
    const dest = token.startsWith("O-O") ? move3.from + (token.startsWith("O-O-O") ? -2 : 2) : move3.to;
    pos.play(move3);
    if (i + 1 >= firstFrame) save([makeSquare(move3.from), makeSquare(dest)]);
  }
  return { ...frames.pop(), replay: frames };
}

// maia-board.mjs
function replayDrops(stack, drops, startTime) {
  let frame, index = 0;
  const active = /* @__PURE__ */ new Set();
  function tick(now) {
    const elapsed = now - startTime;
    while (index < drops.length && drops[index].move.start <= elapsed) {
      const drop2 = drops[index++];
      const { color, role } = drop2.placed;
      const button = stack.querySelector('[data-reserve-color="' + color + '"][data-reserve-role="' + role + '"]');
      const item = drop2.reserve?.[color]?.find((piece) => piece.role === role);
      if (!button || !item) continue;
      const source = button.firstElementChild;
      drop2.rect = source.getBoundingClientRect();
      button.classList.toggle("empty", !item.count);
      button.lastChild.textContent = String(item.count);
      button.title = item.label + " \xD7 " + item.count;
      button.setAttribute("aria-label", button.title);
      if (!drop2.rect.width || elapsed >= drop2.move.end) continue;
      const icon = drop2.icon = source.cloneNode(false);
      drop2.inverted = !drop2.piece.closest(".cg-wrap").classList.contains("orientation-" + color);
      icon.className = "lfs-replay-drop";
      icon.setAttribute("aria-hidden", "true");
      icon.style.backgroundColor = getComputedStyle(source).backgroundColor;
      document.body.append(icon);
      active.add(drop2);
    }
    for (const drop2 of active) {
      const { icon, rect, move: move3 } = drop2;
      if (elapsed >= move3.end) {
        icon.remove();
        active.delete(drop2);
        continue;
      }
      const target = drop2.piece.getBoundingClientRect();
      const t = (elapsed - move3.start) / (move3.end - move3.start);
      const progress = t < 0.5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3;
      const mix = (a, b) => a + (b - a) * progress;
      const x = mix(rect.left, target.left), y = mix(rect.top, target.top);
      icon.style.transform = "translate(" + x + "px," + y + "px) scale(" + mix(rect.width, target.width) / 100 + "," + mix(rect.height, target.height) / 100 + ")" + (drop2.inverted ? " translate(100%,100%) rotate(180deg)" : "");
    }
    if (active.size || index < drops.length) frame = requestAnimationFrame(tick);
  }
  tick(document.timeline.currentTime);
  return () => {
    cancelAnimationFrame(frame);
    for (const drop2 of active) drop2.icon.remove();
  };
}
function createBoard(element, onMove, onSelect) {
  const board = Chessground(element, {
    coordinates: false,
    events: { select: onSelect },
    movable: { free: false, rookCastle: false, events: { after: onMove } },
    premovable: { enabled: false }
  });
  const stack = element.closest(".lfs-maia-board-stack") ?? element;
  let stopFlip;
  let restoreBounds;
  let pendingUpdate;
  let releasePieces;
  let prepareFrame;
  let committedMotion;
  function cancelPreparation() {
    if (prepareFrame == null) return;
    cancelIdleCallback(prepareFrame);
    prepareFrame = null;
  }
  function prepareNextFlip(settings) {
    if (!settings.selfPlayTurnOutline || !globalThis.requestIdleCallback || !canFlipBoard(element, settings)) return;
    prepareFrame = requestIdleCallback(() => {
      prepareFrame = null;
      if (!stopFlip && element.isConnected) prepareBufferedFlip(board.state.dom.elements.container, settings);
    });
  }
  function freezeOutgoing() {
    const { dom, animation } = board.state;
    const surface = dom.elements.board;
    const paused = surface.getAnimations({ subtree: true }).filter((effect) => effect.playState === "running");
    for (const effect of paused) {
      const time = effect.currentTime;
      effect.pause();
      effect.currentTime = time;
    }
    const moving = [...surface.querySelectorAll(":scope > piece.anim")].map((piece) => [piece, getComputedStyle(piece).transform]);
    const pins = moving.map(([piece, transform2]) => piece.animate([{ transform: transform2 }, { transform: transform2 }], { duration: 1, fill: "both" }));
    animation.current = void 0;
    releasePieces = (replacing = false) => {
      if (replacing) {
        globalThis.LichessPieceBounce?.clearBoard?.(surface);
        globalThis.LichessMoveAnimation?.clearBoard?.(surface);
      }
      releasePieces = null;
      for (const pin of pins) pin.cancel();
      for (const effect of paused) if (effect.playState === "paused") effect.play();
    };
  }
  function useFlatBounds() {
    const { dom } = board.state;
    const original = dom.bounds;
    dom.bounds = memo(() => {
      const { left, top } = element.getBoundingClientRect();
      const { width, height } = getComputedStyle(dom.elements.board);
      return new DOMRect(left, top, parseFloat(width), parseFloat(height));
    });
    restoreBounds = () => {
      dom.bounds = original;
      original.clear();
    };
  }
  function cancelFlip() {
    stopFlip?.();
  }
  function waitForCommittedMove(proceed) {
    if (!committedMotion) return false;
    committedMotion = false;
    const surface = board.state.dom.elements.board;
    const moving = () => board.state.animation.current || globalThis.LichessMoveAnimation?.isMoving?.(surface);
    if (!moving()) return false;
    stack.inert = true;
    element.setAttribute("data-lfs-self-play-flipping", "");
    let frame = requestAnimationFrame(check);
    function check() {
      if (moving() && surface.isConnected) frame = requestAnimationFrame(check);
      else {
        stopFlip = null;
        stack.inert = false;
        element.removeAttribute("data-lfs-self-play-flipping");
        proceed();
      }
    }
    stopFlip = () => {
      cancelAnimationFrame(frame);
      finishFlip();
    };
    return true;
  }
  function syncLastMove() {
    board.state.dom.elements.board.dispatchEvent(new Event("lfs-last-move-sync", { bubbles: true }));
  }
  function openBoard(state, settings) {
    const root = document.documentElement;
    const page = element.closest(".lfs-maia-game-page");
    const pending = () => root.hasAttribute("data-lfs-board-layout-pending") || page?.hasAttribute("data-lfs-maia-layout-pending");
    stack.inert = true;
    if (pending()) {
      const observer = new MutationObserver(() => {
        if (pending()) return;
        observer.disconnect();
        openBoard(state, settings);
      });
      observer.observe(root, { attributes: true, attributeFilter: ["data-lfs-board-layout-pending"] });
      if (page) observer.observe(page, { attributes: true, attributeFilter: ["data-lfs-maia-layout-pending"] });
      stopFlip = () => {
        observer.disconnect();
        finishFlip();
      };
      return;
    }
    const face = board.state.dom.elements.container;
    if (!face.offsetWidth || !canFlipBoard(face, settings)) return finishFlip();
    element.setAttribute("data-lfs-self-play-flipping", "");
    useFlatBounds();
    let intro = state.clockId && createClockIntro(face, settings, state.orientation);
    const stop2 = animateBoardFlip(face, settings, () => face, () => {
      finishFlip(intro);
      prepareNextFlip(settings);
    }, null, false, true);
    stopFlip = () => {
      intro?.remove();
      intro = null;
      stop2();
    };
  }
  function finishFlip(intro) {
    if (intro) {
      element.setAttribute("data-lfs-clock-expanding", "");
      stopFlip = () => {
        intro.remove();
        finishFlip();
      };
      const { container, board: surface } = board.state.dom.elements;
      intro.expand(container, globalThis.LichessZenLayout?.clockTarget?.(surface), finishFlip);
      return;
    }
    stopFlip = null;
    releasePieces?.();
    stack.inert = false;
    element.removeAttribute("data-lfs-clock-expanding");
    element.removeAttribute("data-lfs-self-play-flipping");
    restoreBounds?.();
    restoreBounds = null;
    element.dispatchEvent(new Event("lfs-self-play-flip-end", { bubbles: true }));
    const pending = pendingUpdate;
    pendingUpdate = null;
    if (pending) apply(pending.state, pending.onPosition);
  }
  function apply(state, onPosition, buffered = false) {
    const update = {
      orientation: state.orientation,
      turnColor: state.turn,
      check: state.check,
      lastMove: state.lastMove,
      movable: { color: state.color, dests: new Map(state.dests), rookCastle: state.variant === "chess960" },
      drawable: { autoShapes: endgameShapes(state.fen, state.endgame) }
    };
    if (!state.pendingPromotion) update.fen = state.fen;
    if (state.flip || state.instant) {
      const current = board.state;
      current.animation.current = void 0;
      const reverse = state.orientation && state.orientation !== current.orientation;
      delete update.orientation;
      configure(current, update);
      if (reverse && buffered) {
        toggleOrientation(current);
        element.classList.toggle("orientation-white", current.orientation === "white");
        element.classList.toggle("orientation-black", current.orientation === "black");
        current.dom.bounds.clear();
        if (current.drawable.prevSvgHash) {
          current.dom.elements.svg.querySelector("g").replaceChildren();
          current.dom.elements.customSvg.querySelector("g").replaceChildren();
          current.drawable.prevSvgHash = "";
        }
        current.dom.redrawNow();
        renderResized(current);
      } else if (reverse) board.toggleOrientation();
      else current.dom.redrawNow();
    } else board.set(update);
    committedMotion = Boolean(state.beforeFlip && board.state.animation.current);
    onPosition?.(state);
  }
  function bufferedUpdate(state, onPosition, settings) {
    const outgoing = board.state.dom.elements.container;
    const layer = document.createElement("div");
    layer.dataset.lfsPuzzleIntro = "";
    layer.dataset.lfsLiveOutgoing = "";
    layer.inert = true;
    layer.setAttribute("aria-hidden", "true");
    const detachLayer = matchBoardLayer(layer, outgoing);
    const width = parseFloat(layer.style.width) || element.clientWidth;
    const hadReserve = !!stack.querySelector(".lfs-deployment-reserve");
    const incoming = prepareIncomingFace(layer, state, settings);
    const intro = state.clockId && createClockIntro(incoming.face, settings, state.orientation);
    const outline = settings.selfPlayTurnOutline && outgoing.querySelector(".lfs-self-play-turn-outline");
    const reuseOutline = outline?.lfsFlipRim && outline.lfsFlipRim.boardWidth === board.state.dom.elements.board.clientWidth;
    if (reuseOutline) {
      const copy = outline.cloneNode(true);
      copy.lfsFlipRim = outline.lfsFlipRim;
      copy.style.color = "var(--lfs-" + incoming.face.dataset.lfsPuzzleTurn + "-piece-color)";
      incoming.face.append(copy);
    }
    stack.inert = true;
    element.setAttribute("data-lfs-self-play-flipping", "");
    element.append(layer);
    if (settings.selfPlayTurnOutline) {
      document.dispatchEvent(new Event(reuseOutline ? "lfs-game-clock-change" : "lfs-self-play-turn-change"));
    }
    let stopDrops, committed = false;
    function commit(startTime) {
      if (committed) return;
      committed = true;
      releasePieces(true);
      delete layer.dataset.lfsLiveOutgoing;
      apply(state, null, true);
      const showReserve = startTime !== void 0 && incoming.drops.length && incoming.reserve;
      onPosition?.(showReserve ? { ...state, reserve: incoming.reserve, dropTargets: [] } : state);
      if (hadReserve || stack.querySelector(".lfs-deployment-reserve")) {
        updateBounds(board.state);
        renderResized(board.state);
      }
      board.state.dom.elements.board.dispatchEvent(new Event("lfs-self-play-reserve-layout", { bubbles: true }));
      syncLastMove();
      if (showReserve) stopDrops = replayDrops(stack, incoming.drops, startTime);
    }
    function finish(completed) {
      try {
        if (completed) commit();
        if (stopDrops) {
          stopDrops();
          onPosition?.(state);
        }
      } finally {
        detachLayer();
        layer.remove();
        if (!completed) intro?.remove();
        finishFlip(completed && intro);
      }
    }
    const cancel3 = playBoardTransition(outgoing, incoming, settings, () => finish(true), {
      previousTurn: settings.selfPlayTurnOutline ? board.state.turnColor : null,
      onEdge: commit,
      width,
      fade: state.finishedTransition
    });
    stopFlip = () => {
      cancel3();
      finish(false);
    };
  }
  return {
    transitionTo(swap, settings = globalThis.LichessSettings.defaults, fade = false) {
      cancelFlip();
      const face = board.state.dom.elements.container;
      if (!canFlipBoard(face, settings)) {
        swap();
        return;
      }
      if (waitForCommittedMove(() => this.transitionTo(swap, settings, fade))) return;
      stack.inert = true;
      element.setAttribute("data-lfs-self-play-flipping", "");
      useFlatBounds();
      freezeOutgoing();
      let cancel3;
      cancel3 = animateBoardFlip(face, settings, () => {
        stopFlip = null;
        releasePieces(true);
        const next = swap();
        restoreBounds();
        useFlatBounds();
        if (next === board.state.dom.elements.container) board.state.dom.redrawNow();
        stopFlip = cancel3;
        return next;
      }, () => {
        finishFlip();
      }, null, fade);
      stopFlip = cancel3;
    },
    update(state, onPosition, settings = globalThis.LichessSettings.defaults) {
      cancelPreparation();
      if (stopFlip && !state.flip) {
        pendingUpdate = { state, onPosition };
        return;
      }
      cancelFlip();
      if (state.entering) {
        apply(state, onPosition);
        updateBounds(board.state);
        element.dispatchEvent(new Event("lfs-self-play-board-shown", { bubbles: true }));
        updateBounds(board.state);
        renderResized(board.state);
        board.state.dom.redrawNow();
        syncLastMove();
        if (canFlipBoard(element, settings)) openBoard(state, settings);
        return;
      }
      if (!state.flip || !canFlipBoard(element, settings)) {
        apply(state, onPosition);
        if (!state.beforeFlip) prepareNextFlip(settings);
        return;
      }
      if (waitForCommittedMove(() => this.update(state, onPosition, settings))) return;
      useFlatBounds();
      freezeOutgoing();
      bufferedUpdate(state, onPosition, settings);
    },
    cancelFlip,
    destroy() {
      pendingUpdate = null;
      cancelFlip();
      cancelPreparation();
      disconnectChessgroundResize(element);
      board.destroy();
    }
  };
}
export {
  animateBoardFlip,
  animateBufferedBoardFlip,
  canFlipBoard,
  createBoard,
  drawBoardFace as drawPuzzleFace,
  matchBoardLayer,
  playBoardTransition,
  prepareIncomingFace,
  prepareBoardReplay as preparePuzzleReplay,
  puzzleHistory
};
