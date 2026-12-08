import test from "node:test";
import assert from "node:assert/strict";
import { applyFigureOdds } from "./lc0-game.mjs";
import { createChess960Fen, getLegalMoves, positionFromFen } from "./maia-chess.mjs";
import { encodeLc0, lc0MoveIndex } from "./lc0-inference.mjs";

test("figure odds remove only the bot pieces and clear rights for missing rooks", () => {
  const { fen } = createChess960Fen(0);
  const position = positionFromFen(applyFigureOdds(fen, "white", { queen: 1, rook: 1, knight: 2 }));
  assert.equal(position.board.pieces("white", "queen").size(), 0);
  assert.equal(position.board.pieces("white", "knight").size(), 0);
  assert.equal(position.board.pieces("black", "queen").size(), 1);
  assert.equal(position.castles.rook.white.h, undefined);
  assert.equal(position.castles.castlingRights.size(), 3);
});

test("Fischer Random uses rook squares for policy and castling input", () => {
  const position = positionFromFen("1r1k3r/8/8/8/8/8/8/1R1K3R w HBhb - 0 1");
  const planes = encodeLc0(position, [{ position }], true);
  assert.equal(planes[104 * 64 + 1], 1);
  assert.equal(planes[104 * 64 + 57], 1);
  assert.equal(planes[105 * 64 + 7], 1);
  assert.equal(planes[105 * 64 + 63], 1);
  assert.equal(planes[105 * 64 + 6], 0);
  const castle = getLegalMoves(position).find(move => move.from === 3 && move.to === 7);
  assert(Number.isInteger(lc0MoveIndex(castle, false)));
});
