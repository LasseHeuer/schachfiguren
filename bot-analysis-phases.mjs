import { parseFen } from "chessops/fen";

// Position criteria from scalachess's Divider (lichess-org/scalachess).
const mixednessScores = [
  [() => 0, rank => 1 + rank, rank => rank < 6 ? 8 - rank : 0,
    rank => 10 - rank, rank => 10 - rank],
  [rank => 9 - rank, rank => 5 + Math.abs(4 - rank), rank => 11 - rank, rank => 12 - rank],
  [rank => rank > 2 ? rank : 0, rank => 3 + rank, () => 7],
  [rank => rank > 1 ? 2 + rank : 0, rank => 4 + rank],
  [rank => rank > 1 ? 2 + rank : 0],
];

function mixedness(board) {
  const colors = Array.from({ length: 64 }, (_, square) => board.get(square)?.color);
  let score = 0;
  for (let rank = 0; rank < 7; rank++) {
    for (let file = 0; file < 7; file++) {
      const start = rank * 8 + file;
      const region = [colors[start], colors[start + 1], colors[start + 8], colors[start + 9]];
      const white = region.filter(color => color === "white").length;
      const black = region.filter(color => color === "black").length;
      score += mixednessScores[white][black]?.(rank + 1) ?? 0;
    }
  }
  return score;
}

export function gameDivision(nodes) {
  let middle;
  let end;
  for (const { fen, ply } of nodes) {
    const { board } = parseFen(fen).unwrap();
    const reserve = fen.match(/\[([^\]]*)\]/)?.[1];
    if (reserve && /[kqrbn]/i.test(reserve)) continue;
    const pieces = board.occupied.diff(board.king.union(board.pawn)).size();
    if (pieces <= 6) {
      end = ply;
      break;
    }
    if (middle !== undefined) continue;
    const backrankCount = (squares, rank) =>
      Array.from(squares).filter(square => (square >> 3) === rank).length;
    if (pieces <= 10 || backrankCount(board.white, 0) < 4 ||
        backrankCount(board.black, 7) < 4 || mixedness(board) > 150) middle = ply;
  }
  return { middle, end, plies: nodes.at(-1)?.ply ?? 0 };
}

export function gamePhase(ply, { middle, end }) {
  if (end !== undefined && ply >= end) return "endgame";
  if (middle !== undefined && ply >= middle) return "middlegame";
  return "opening";
}
