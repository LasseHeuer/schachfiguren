import test from "node:test";
import assert from "node:assert/strict";
import { castlingSide } from "chessops/chess";
import { parseSquare } from "chessops/util";
import { chooseMaiaMove, createChess960Fen, DEFAULT_MAIA_STYLE, getLegalMoves, moveDestination, movePolicyIndex, normalizeMaiaStyle, parseUciMove, positionFromFen } from "./maia-chess.mjs";

test("Maia style settings are clamped and neutral settings preserve move sampling", () => {
  assert.deepEqual(normalizeMaiaStyle({ aggression: -5, defense: 140, sacrifice: "invalid", risk: 25 }), {
    aggression: 0, defense: 100, sacrifice: 50, risk: 25, exchanges: 50,
  });

  const position = positionFromFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
  const logits = new Float32Array(4352);
  const random = () => 0.42;
  assert.deepEqual(
    chooseMaiaMove(position, logits, random, DEFAULT_MAIA_STYLE),
    chooseMaiaMove(position, logits, random),
  );
});

test("risk setting changes Maia move sampling temperature", () => {
  const position = positionFromFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
  const [first, second] = getLegalMoves(position);
  const logits = new Float32Array(4352).fill(-100);
  logits[movePolicyIndex(position, first)] = 0;
  logits[movePolicyIndex(position, second)] = -0.5;

  const safe = chooseMaiaMove(position, logits, () => 0.6, { ...DEFAULT_MAIA_STYLE, risk: 0 });
  const varied = chooseMaiaMove(position, logits, () => 0.6, { ...DEFAULT_MAIA_STYLE, risk: 100 });
  assert.deepEqual(safe, first);
  assert.deepEqual(varied, second);
});

test("exchange preference does not mistake a Chess960 castle for a capture", () => {
  const position = positionFromFen("r3k2r/8/8/8/8/8/8/R3K2R w AHah - 0 1");
  const logits = new Float32Array(4352);
  const random = () => 0.42;
  assert.deepEqual(
    chooseMaiaMove(position, logits, random, { ...DEFAULT_MAIA_STYLE, exchanges: 100 }),
    chooseMaiaMove(position, logits, random),
  );
});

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
