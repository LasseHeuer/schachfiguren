import test from "node:test";
import assert from "node:assert/strict";
import { applyFigureOdds } from "./lc0-game.mjs";
import { createChess960Fen, getLegalMoves, positionFromFen } from "./maia-chess.mjs";
import { encodeLc0, lc0MoveIndex } from "./lc0-inference.mjs";
import { searchLc0 } from "./lc0-search.mjs";
import { moveToUci } from "./maia-chess.mjs";

test("a better defence beats the policy favourite near a saturated loss", async () => {
  const fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1";
  const board = positionFromFen(fen);
  const pick = await searchLc0(board, [fen], async (path, position, moves) => {
    const root = path.length === 1;
    const improves = !root && positionFromFen(path[1]).board.getRole(27) === "pawn";
    const value = root ? -0.999 : improves ? -0.99 : -0.9999;
    return {
      value: position.turn === "white" ? value : -value,
      moves: moves.map(moveToUci).map(uci => ({
        uci, probability: root ? ({ e2e4: 0.7, d2d4: 0.3 }[uci] ?? 0) : 1 / moves.length,
      })).sort((a, b) => b.probability - a.probability),
    };
  }, 0);
  assert.equal(pick, "d2d4");
});

test("Odds takes mate and rejects g4 allowing Qh4 mate", async () => {
  const fen = "rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2";
  const board = positionFromFen(fen);
  const pick = await searchLc0(board, [fen], async (path, position, moves) => {
    if (path.length === 1) assert(!moves.some(m => moveToUci(m) === "g2g4"));
    return { value: 0, moves: moves.map(m => ({ uci: moveToUci(m), probability: 1 / moves.length })) };
  }, 0);
  assert.notEqual(pick, "g2g4");
  board.play(getLegalMoves(board).find(m => moveToUci(m) === "g2g4"));
  assert.equal(await searchLc0(board, [], assert.fail), "d8h4");
});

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
