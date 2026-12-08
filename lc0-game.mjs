import { makeFen, parseFen } from "chessops/fen";

export const LC0_MODELS = {
  "11258-96x8-se": "Präzise Taktik, solides Positionsspiel · ca. 2150–2250 Elo",
  "evilgyal-6": "Chaotisch, gambitfreudig · ca. 1700–1800 Elo",
  "mean-girl-8": "Aggressiv, ungewöhnliche Opfer · ca. 1200–1400 Elo",
  "tiny-gyal": "Anfängerfreundlich, macht viele Fehler · ca. 800–1000 Elo",
  "t70-703810": "Klassisches Leela-Selbstspiel · ca. 2200–2350 Elo",
  t42850: "Strategisch, tiefes Positionsspiel · ca. 2525–2581 STS",
  "t71-frc": "Fischer Random · ca. 2500 Elo",
};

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
