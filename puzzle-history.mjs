import { Chess } from "chessops/chess";
import { parseSan } from "chessops/san";
import { makeFen } from "chessops/fen";
import { makeSquare } from "chessops/util";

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
