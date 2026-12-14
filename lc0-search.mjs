import { getLegalMoves, moveToUci, positionToFen } from "./maia-chess.mjs";

function after(position, move) {
  const next = position.clone();
  next.play(move);
  return next;
}

function mates(position, move) {
  const next = after(position, move);
  return next.isCheck() && next.isCheckmate();
}

export async function searchLc0(position, history, evaluate, budget = 2400) {
  const deadline = performance.now() + budget;
  const moves = getLegalMoves(position);
  const mate = moves.find(move => mates(position, move));
  if (mate) return moveToUci(mate);
  const safe = moves.filter(move => {
    const reply = after(position, move);
    return !getLegalMoves(reply).some(answer => mates(reply, answer));
  });
  const candidates = safe.length ? safe : moves;
  if (candidates.length === 1) return moveToUci(candidates[0]);

  // Shift log odds once for the entire tree. Keep the same reference
  // on both sides of a move, including when scoring a forced draw.
  let offset;
  function relative(raw, board) {
    const logOdds = Math.atanh(Math.max(-0.999999, Math.min(0.999999, raw)));
    offset ??= Math.min(0, logOdds + 0.55);
    return Math.tanh(logOdds - (board.turn === position.turn ? offset : -offset));
  }
  async function expand(board, path, legal) {
    const { moves: policy, value } = await evaluate(path, board, legal);
    if (!Number.isFinite(value)) throw new Error("Ungültige Lc0-Stellungsbewertung");
    const byUci = new Map(legal.map(move => [moveToUci(move), move]));
    const children = policy.map(({ uci, probability }) => ({
      move: byUci.get(uci), prior: probability, visits: 0, total: 0,
    }));
    return { children, value: relative(value, board), visits: 0 };
  }

  async function visit(node, board, path, forced) {
    const exploration = 1.8 * Math.sqrt(++node.visits);
    const score = edge => (edge.visits ? edge.total / edge.visits : node.value - 0.15)
      + exploration * edge.prior / (1 + edge.visits);
    const edge = forced ?? node.children.reduce((a, b) => score(b) > score(a) ? b : a);
    const next = after(board, edge.move);
    const fen = positionToFen(next);
    const key = fen.split(" ").slice(0, 4).join(" ");
    const line = [...path, fen];
    let value;
    if (edge.child) value = -await visit(edge.child, next, line);
    else if (next.isCheckmate()) value = 1;
    else if (next.isEnd() || next.halfmoves >= 100 ||
      path.filter(item => item.startsWith(key + " ")).length >= 2) value = relative(0, board);
    else {
      edge.child = await expand(next, line, getLegalMoves(next));
      value = -edge.child.value;
    }
    edge.visits++;
    edge.total += value;
    return value;
  }

  const root = await expand(position, history, candidates);
  // Compare the leading proposals after the opponent's preferred reply.
  for (const edge of root.children.slice(0, 4)) {
    await visit(root, position, history, edge);
    if (edge.child) await visit(root, position, history, edge);
  }
  while (root.visits < 512 && (root.visits < 12 || performance.now() < deadline)) {
    await visit(root, position, history);
  }
  const mean = edge => edge.total / edge.visits;
  return moveToUci(root.children.reduce((a, b) =>
    b.visits > a.visits || (b.visits === a.visits && mean(b) > mean(a)) ? b : a).move);
}
