import { Chess } from "chessops/chess";
import { parseSan } from "chessops/san";
import { makeFen } from "chessops/fen";
import { makeSquare } from "chessops/util";
import { read } from "chessground/fen";
import { replayDistance, replaySchedule } from "./board-flip.mjs";

export function puzzleHistory(pgn, initialPly) {
  const pos = Chess.default();
  const frames = [];
  const save = lastMove => frames.push({
    fen: makeFen(pos.toSetup()), turn: pos.turn, check: pos.isCheck(), lastMove
  });
  const moves = pgn.replace(/\d+\.+/g, " ").trim().split(/\s+/);
  const count = Number.isInteger(initialPly) ? initialPly + 1 : moves.length;
  if (!count || count > moves.length) return;
  const firstFrame = Math.max(0, count - 10);
  if (!firstFrame) save([]);
  for (let i = 0; i < count; i++) {
    const token = moves[i];
    const move = parseSan(pos, token.replace(/[!?]+$/, ""));
    if (!move) return;
    const dest = token.startsWith("O-O") ? move.from + (token.startsWith("O-O-O") ? -2 : 2) : move.to;
    pos.play(move);
    if (i + 1 >= firstFrame) save([makeSquare(move.from), makeSquare(dest)]);
  }
  return { ...frames.pop(), replay: frames };
}

function coordinates(orientation) {
  return key => {
    const x = key.charCodeAt(0) - 97, y = 8 - Number(key[1]);
    return orientation === "black" ? [7 - x, 7 - y] : [x, y];
  };
}

const transform = ([x, y]) => `translate(${x * 100}%, ${y * 100}%)`;

// A snapshot needs no input handlers, resize observer or Chessground redraw.
export function drawPuzzleFace(board, frame) {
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

export function preparePuzzleReplay(board, position, settings) {
  const count = settings.boardFlipReplayMoves;
  const history = count ? position.replay.slice(-count) : [];
  if (!history.length) return [];
  const destinations = [...history.slice(1), position];
  const moves = replaySchedule(settings, history.length, destinations.map(frame => replayDistance(frame.lastMove)));
  const duration = moves.at(-1).end;
  if (!duration) return [];

  const point = coordinates(position.orientation);
  const tracks = new Map([...board.querySelectorAll(":scope > piece")]
    .map(piece => [piece.cgKey, { piece, origin: point(piece.cgKey), segments: [] }]));
  const effects = [];
  function effect(target, frames) {
    effects.push(new KeyframeEffect(target, frames, { duration, fill: "both" }));
  }
  const ease = t => t < .5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3;
  function location(segment, time) {
    const fraction = Math.min(1, (time - segment.start) / (segment.end - segment.start));
    return segment.from.map((value, i) => value + (segment.to[i] - value) * ease(fraction));
  }
  function movePiece(from, to, start, end) {
    const track = tracks.get(from);
    if (!track) return;
    const last = track.segments.at(-1);
    const origin = last && last.end > start ? location(last, start) : point(from);
    if (last) last.until = Math.min(last.end, start);
    track.segments.push({ start, end, until: end, from: origin, to: point(to) });
    tracks.delete(from);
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
  let before = read(history[0].fen);
  const highlights = [];
  board.querySelectorAll(":scope > square").forEach(square => square.remove());
  for (const [i, frame] of destinations.entries()) {
    const [from, to] = frame.lastMove;
    const after = read(frame.fen);
    const { start, end } = moves[i];
    const piece = before.get(from);
    const placed = after.get(to);
    const target = before.get(to);
    const enPassant = piece?.role === "pawn" && !target && from[0] !== to[0];
    const contact = Math.min(end, moves[i + 1]?.start ?? end, start + .65 * (end - start));
    if (target) hidePiece(to, contact);
    else if (enPassant) hidePiece(to[0] + from[1], contact);
    const mover = movePiece(from, to, start, end);

    if (piece?.role === "king" && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2) {
      const kingSide = to[0] > from[0];
      movePiece((kingSide ? "h" : "a") + from[1], (kingSide ? "f" : "d") + from[1], start, end);
    }
    if (mover && placed && piece?.role !== placed.role) {
      hidePiece(to, end);
      const promoted = document.createElement("piece");
      promoted.className = `${placed.color} ${placed.role}`;
      promoted.cgKey = to;
      promoted.style.transform = transform(point(to));
      board.append(promoted);
      const track = { piece: promoted, origin: point(to), segments: [] };
      tracks.set(to, track);
      allTracks.push(track);
      track.visibleAt = end;
    }
    highlights.push({ squares: frame.lastMove, start: target || enPassant ? contact : start });
    before = after;
  }
  for (const { piece, origin, segments, visibleAt, hiddenAt } of allTracks) {
    if (visibleAt !== undefined || hiddenAt !== undefined) {
      const frames = [{ opacity: visibleAt === undefined ? 1 : 0, easing: "step-end" }];
      if (visibleAt !== undefined) frames.push({ opacity: 1, offset: visibleAt / duration, easing: "step-end" });
      if (hiddenAt !== undefined) frames.push({ opacity: 0, offset: hiddenAt / duration });
      frames.push({ opacity: frames.at(-1).opacity, offset: 1 });
      effect(piece, frames);
    }
    if (!segments.length) continue;
    const frames = [{ transform: transform(origin), offset: 0 }];
    for (const segment of segments) {
      frames.push({ transform: transform(segment.from), offset: segment.start / duration });
      for (let i = 1; i <= 16; i++) {
        const time = segment.start + (segment.until - segment.start) * i / 16;
        frames.push({ transform: transform(location(segment, time)), offset: time / duration });
      }
    }
    frames.push({ ...frames.at(-1), offset: 1 });
    effect(piece, frames);
  }
  for (const [i, { squares, start }] of highlights.entries()) {
    const end = highlights[i + 1]?.start;
    for (const key of squares) {
      const square = document.createElement("square");
      square.className = "last-move";
      square.cgKey = key;
      square.style.transform = transform(point(key));
      square.style.opacity = "0";
      board.append(square);
      const frames = [{ opacity: 0, easing: "step-end" }, { opacity: 1, offset: start / duration, easing: "step-end" }];
      if (end !== undefined) frames.push({ opacity: 0, offset: end / duration });
      effect(square, frames);
    }
  }
  return effects;
}
