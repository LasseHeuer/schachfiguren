import { makeFen, parseFen } from "chessops/fen";

export { LC0_MODELS } from "./lc0-game-models.mjs";

export const ODDS_ROLES = { queen: ["Dame", 1], rook: ["Turm", 2], knight: ["Springer", 2], bishop: ["Läufer", 2], pawn: ["Bauer", 8] };

export function applyFigureOdds(fen, color, odds) {
  const setup = parseFen(fen).unwrap();
  for (const [role, [, max]] of Object.entries(ODDS_ROLES)) {
    const count = Math.max(0, Math.min(max, Math.trunc(Number(odds[role])) || 0));
    const squares = [...setup.board.pieces(color, role)];
    if (color === "white") squares.reverse();
    for (const square of squares.slice(0, count)) {
      setup.board.take(square);
      setup.castlingRights = setup.castlingRights.without(square);
    }
  }
  return makeFen(setup);
}
