import { read } from "chessground/fen";
import "./capture-animation.js";
import { animateBufferedBoardFlip, replayDistance, replaySchedule } from "./board-flip.mjs";

// Chessground rounds its container down to a multiple of eight device pixels.
// Lichess aligns the result to the right of the wider wrapper. Use resolved
// CSS offsets so the buffer shares its origin even while the face rotates.
export function matchBoardLayer(layer, container) {
  const sync = entries => {
    const { width, height, left, right, top } = getComputedStyle(container);
    if (parseFloat(width) && parseFloat(height)) {
      // CSS strings can round a fractional pixel down a second time at zoom.
      const box = entries?.[0].borderBoxSize[0];
      layer.style.width = box ? box.inlineSize + "px" : width;
      layer.style.height = box ? box.blockSize + "px" : height;
      // Keep the right edge anchored when only the wrapper changes size.
      layer.style.left = right === "0px" ? "auto" : left;
      layer.style.top = top === "auto" ? "0px" : top;
    }
  };
  sync();
  const observer = new globalThis.ResizeObserver(sync);
  observer.observe(container);
  return () => observer.disconnect();
}

// Keep the incoming side independent of the live Chessground. A flip needs
// neither a second Chessground nor updates to the first one between frames.
export function prepareIncomingFace(overlay, position, settings, liveBoard) {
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

export function playBoardTransition(outgoing, incoming, settings, finish, { previousTurn, ...options } = {}) {
  const turnColor = turn => "var(--lfs-" + (turn === "black" ? "black" : "white") + "-piece-color)";
  const from = previousTurn ?? outgoing.dataset.lfsPuzzleTurn;
  const to = incoming.face.dataset.lfsPuzzleTurn;
  const colors = from && to ? { from: turnColor(from), to: turnColor(to) } : null;
  return animateBufferedBoardFlip(outgoing, incoming.face, settings, finish, incoming.replay,
    { waitForPaint: true, ...options, colors });
}

function coordinates(orientation) {
  return key => {
    const x = key.charCodeAt(0) - 97, y = 8 - Number(key[1]);
    return orientation === "black" ? [7 - x, 7 - y] : [x, y];
  };
}

const transform = ([x, y]) => `translate(${x * 100}%, ${y * 100}%)`;

// A snapshot needs no input handlers, resize observer or Chessground redraw.
export function drawBoardFace(board, frame) {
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

// A legacy history can lack lastMove. In Chess960 the king and rook can
// also swap places or one of them can stay on its original square.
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

export function prepareBoardReplay(board, position, settings, drops = []) {
  const count = settings.boardFlipReplayMoves;
  const history = count ? position.replay?.slice(-count) : null;
  if (!history?.length) return [];
  const destinations = [...history.slice(1), position];
  const moves = replaySchedule(settings, history.length, destinations.map(frame => replayDistance(frame.lastMove)));
  const duration = moves.at(-1).end;
  if (!duration) return [];

  const point = coordinates(position.orientation);
  const tracks = new Map([...board.querySelectorAll(":scope > piece")]
    .map(piece => [piece.cgKey, { piece, origin: point(piece.cgKey), segments: [] }]));
  const effects = [];
  const captures = [];
  const renderer = globalThis.LichessCaptureAnimation;
  const fastCaptures = renderer.enabled(settings) && renderer.rapid(duration / moves.length);
  const animateCaptures = !fastCaptures && renderer.enabled(settings) && globalThis.chrome?.runtime?.getURL && globalThis.LichessSettings;
  if (animateCaptures) renderer.prepare(settings);
  function effect(target, frames) {
    effects.push(new KeyframeEffect(target, frames, { duration, fill: "both" }));
  }
  const ease = t => t < .5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3;
  function location(segment, time) {
    const fraction = Math.min(1, (time - segment.start) / (segment.end - segment.start));
    return segment.from.map((value, i) => value + (segment.to[i] - value) * ease(fraction));
  }
  function movePiece(from, to, start, end, track = tracks.get(from)) {
    if (!track) return;
    const last = track.segments.at(-1);
    const origin = last && last.end > start ? location(last, start) : point(from);
    if (last) last.until = Math.min(last.end, start);
    track.segments.push({ start, end, until: end, from: origin, to: point(to) });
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
  board.querySelectorAll(":scope > square").forEach(square => square.remove());
  for (const [i, frame] of destinations.entries()) {
    const [from, to] = frame.lastMove ?? [];
    const move = moves[i];
    const { start, end } = move;
    const piece = tracks.get(from)?.piece;
    if (from && !to) {
      const placed = read(frame.fen).get(from);
      if (placed) drops.push({ piece: addPiece(from, placed, end), placed, move, reserve: frame.reserve });
      continue;
    }
    if (!from || (position.variant === "chess960" && piece?.classList.contains("king"))) {
      const changes = changedPieces(history[i].fen, frame.fen);
      const sources = changes.map(([key]) => tracks.get(key));
      for (const [key] of changes) tracks.delete(key);
      for (const [j, [source, dest]] of changes.entries()) {
        hidePiece(dest, start + .65 * (end - start));
        movePiece(source, dest, start, end, sources[j]);
      }
      continue;
    }
    const target = tracks.get(to);
    const enPassant = piece?.classList.contains("pawn") && !target && from[0] !== to[0];
    const victim = target ?? (enPassant && tracks.get(to[0] + from[1]));
    const contact = Math.min(end, moves[i + 1]?.start ?? end, start + .65 * (end - start));
    if (victim) {
      // A short fade fits into the existing opacity track with no extra clock.
      const hidden = fastCaptures ? Math.min(contact, start + .48 * (end - start)) : contact;
      if (fastCaptures) victim.fadeAt = start + .55 * (hidden - start);
      hidePiece(target ? to : to[0] + from[1], hidden);
    }
    const mover = movePiece(from, to, start, end);
    if (animateCaptures && mover && victim) {
      captures.push({ victim, mover: mover.segments.at(-1), radius: renderer.radius(renderer.codeOf(piece)[1], settings),
        offsetY: enPassant ? point(to)[1] - point(from)[1] : 0 });
    }

    if (piece?.classList.contains("king") && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2) {
      const kingSide = to[0] > from[0];
      movePiece((kingSide ? "h" : "a") + from[1], (kingSide ? "f" : "d") + from[1], start, end);
    }
    const placed = mover && piece.classList.contains("pawn") && (to[1] === "1" || to[1] === "8")
      ? read(frame.fen).get(to) : null;
    if (placed && placed.role !== "pawn") {
      hidePiece(to, end);
      addPiece(to, placed, end);
    }
  }
  for (const { piece, origin, segments, visibleAt, hiddenAt, fadeAt } of allTracks) {
    if (visibleAt !== undefined || hiddenAt !== undefined) {
      const frames = [{ opacity: visibleAt === undefined ? 1 : 0, easing: "step-end" }];
      if (visibleAt !== undefined && !(hiddenAt <= visibleAt)) {
        frames.push({ opacity: 1, offset: visibleAt / duration, easing: "step-end" });
      }
      if (fadeAt !== undefined && fadeAt >= (visibleAt ?? 0)) frames.push({ opacity: 1, offset: fadeAt / duration });
      if (hiddenAt !== undefined) frames.push({ opacity: 0, offset: hiddenAt / duration });
      frames.push({ opacity: frames.at(-1).opacity, offset: 1 });
      effect(piece, frames);
    }
    if (!segments.length) continue;
    // Each half of the cubic is exact with linear time controls. When a
    // second move interrupts the first, trim the curve at the contact time.
    const frames = [];
    function add(time, point, easing = "linear") {
      const offset = time / duration;
      const frame = { transform: transform(point), offset, easing };
      if (frames.at(-1)?.offset === offset) frames.pop();
      frames.push(frame);
    }
    add(0, origin);
    for (const segment of segments) {
      const { start, end, until, from } = segment;
      const middle = (start + end) / 2;
      add(start, from, "cubic-bezier(.333333,0,.666667,0)");
      if (until > middle) {
        const u = (until - middle) / (end - middle);
        const scale = 1 / (3 - 3 * u + u * u);
        add(middle, location(segment, middle),
          "cubic-bezier(.333333," + scale + ",.666667," + (2 - u) * scale + ")");
      }
      add(until, location(segment, until));
    }
    if (frames.at(-1).offset < 1) frames.push({ ...frames.at(-1), offset: 1 });
    effect(piece, frames);
  }
  // Sample the same cubic as the buffered pieces. The rotating face would
  // distort DOM rectangles, so these captures need no layout reads at all.
  if (captures.length) effects.playCaptures = epoch => {
    let index = 0, frame;
    const running = new Set();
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
        if (time >= mover.until) { finish(entry); continue; }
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
  // Only the live board shows the final move once the buffer is removed.
  return effects;
}
