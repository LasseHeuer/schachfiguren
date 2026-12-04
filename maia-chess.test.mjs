import test from "node:test";
import assert from "node:assert/strict";
import { castlingSide } from "chessops/chess";
import { parseSquare } from "chessops/util";
import { createChess960Fen, getLegalMoves, moveDestination, movePolicyIndex, parseUciMove, positionFromFen } from "./maia-chess.mjs";

test("Maia move policy indices match the official board and promotion layout", () => {
  const white = positionFromFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
  assert.equal(movePolicyIndex(white, parseUciMove("e2e4")), 796);
  assert.equal(movePolicyIndex(white, parseUciMove("g1f3")), 405);

  const black = positionFromFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1");
  assert.equal(movePolicyIndex(black, parseUciMove("g8f6")), 405);

  const promotion = positionFromFen("3rk3/4P3/8/8/8/8/8/4K3 w - - 0 1");
  assert.equal(movePolicyIndex(promotion, parseUciMove("e7d8r")), 4237);
});

test("standard positions expose the expected initial legal moves", () => {
  const position = positionFromFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
  assert.equal(getLegalMoves(position).length, 20);
});

test("every Chess960 start number creates a unique valid board", () => {
  const positions = new Set();
  for (let index = 0; index < 960; index += 1) {
    const { fen, index: actualIndex } = createChess960Fen(index);
    assert.equal(actualIndex, index);
    const position = positionFromFen(fen);
    const backRank = fen.split("/")[7].split(" ")[0];
    const kingFile = backRank.indexOf("K");
    const rookFiles = [...backRank].flatMap((piece, file) => piece === "R" ? [file] : []);
    assert.equal(rookFiles.length, 2);
    assert.ok(rookFiles[0] < kingFile && kingFile < rookFiles[1]);
    positions.add(backRank);
    const moves = getLegalMoves(position);
    assert.ok(moves.length >= 16);
    assert.ok(moves.every((move) => movePolicyIndex(position, move) >= 0 && movePolicyIndex(position, move) < 4352));
  }
  assert.equal(positions.size, 960);
});

test("Chess960 castling follows rook-file rights and maps to Maia king destinations", () => {
  const position = positionFromFen("r3k2r/8/8/8/8/8/8/R3K2R w AHah - 0 1");
  const castles = getLegalMoves(position).filter((move) => castlingSide(position, move));
  assert.equal(castles.length, 2);
  const kingSide = castles.find((move) => castlingSide(position, move) === "h");
  assert.equal(moveDestination(position, kingSide), parseSquare("g1"));
  assert.equal(movePolicyIndex(position, kingSide), 4 * 64 + 6);
  position.play(kingSide);
  assert.equal(position.board.get(parseSquare("g1")).role, "king");
  assert.equal(position.board.get(parseSquare("f1")).role, "rook");
});
