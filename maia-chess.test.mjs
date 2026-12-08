import test from "node:test";
import assert from "node:assert/strict";
import { castlingSide } from "chessops/chess";
import { parseSquare } from "chessops/util";
import { boardMoveDestination, capturedPiece, chooseMaiaMove, createChess960Fen, DEFAULT_MAIA_STYLE, getLegalMoves, moveDestination, movePolicyIndex, moveToUci, normalizeMaiaStyle, parseUciMove, positionFromFen, positionToFen } from "./maia-chess.mjs";
import { endgameGlyphForColor, endgameGlyphSvg, endgameShapes } from "./maia-endgame-glyphs.mjs";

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
  assert.deepEqual(getLegalMoves(promotion)
    .filter(move => move.from === parseSquare("e7") && moveDestination(promotion, move) === parseSquare("d8"))
    .map(move => move.promotion)
    .sort(), ["bishop", "knight", "queen", "rook"]);
  for (const move of getLegalMoves(promotion).filter(move => move.from === parseSquare("e7") && move.to === parseSquare("d8"))) {
    const promoted = promotion.clone();
    promoted.play(move);
    assert.equal(promoted.board.get(parseSquare("d8")).role, move.promotion);
    assert.equal(promoted.board.get(parseSquare("e7")), undefined);
  }
  const capture = getLegalMoves(promotion).find(move => move.from === parseSquare("e7") && move.to === parseSquare("d8"));
  assert.equal(capturedPiece(promotion, capture).color, "black");
  assert.equal(capturedPiece(promotion, capture).role, "rook");

  const enPassant = positionFromFen("7k/8/8/3pP3/8/8/8/4K3 w - d6 0 1");
  const enPassantMove = getLegalMoves(enPassant).find(move => move.from === parseSquare("e5") && move.to === parseSquare("d6"));
  assert.equal(capturedPiece(enPassant, enPassantMove).color, "black");
  assert.equal(capturedPiece(enPassant, enPassantMove).role, "pawn");
});

test("Maia endgame glyphs match Lichess result glyphs on the correct kings", () => {
  const fen = "3rk3/4P3/8/8/8/8/8/4K3 w - - 0 1";
  const mate = { reason: "mate", winner: "white" };
  assert.deepEqual(endgameShapes(fen, mate).map(shape => shape.orig), ["e8"]);
  assert.equal(endgameGlyphForColor(mate, "white"), undefined);
  assert.equal(endgameGlyphForColor(mate, "black"), "mate");
  assert.match(endgameGlyphSvg("mate"), /fill="#df5353"/);
  assert.match(endgameGlyphSvg("mate"), /stroke-width="8"/);

  const stalemate = { reason: "stalemate", winner: "draw" };
  assert.deepEqual(endgameShapes(fen, stalemate).map(shape => shape.orig), ["e1", "e8"]);
  assert.equal(endgameGlyphForColor(stalemate, "white"), "stalemate");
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
  assert.equal(boardMoveDestination(position, kingSide, "standard"), parseSquare("g1"));
  assert.equal(boardMoveDestination(position, kingSide, "chess960"), parseSquare("g1"));
  assert.equal(moveDestination(position, kingSide), parseSquare("g1"));
  assert.equal(movePolicyIndex(position, kingSide), 4 * 64 + 6);
  position.play(kingSide);
  assert.equal(position.board.get(parseSquare("g1")).role, "king");
  assert.equal(position.board.get(parseSquare("f1")).role, "rook");
});

test("Chess960 board input uses the king destination and supports a stationary king", () => {
  const cases = [
    ["4k3/8/8/8/8/8/8/6KR w H - 0 1", "g1h1", "g1", "f1"],
    ["4k3/8/8/8/8/8/8/4KR2 w F - 0 1", "e1f1", "g1", "f1"],
    ["4k3/8/8/8/8/8/8/5KR1 w G - 0 1", "f1g1", "g1", "f1"],
    ["1rk5/8/8/8/8/8/8/4K3 b b - 0 1", "c8b8", "c8", "d8"],
    ["r3k3/8/8/8/8/8/8/R3K3 w A - 0 1", "e1a1", "c1", "d1"],
  ];
  for (const [fen, uci, kingTo, rookTo] of cases) {
    const position = positionFromFen(fen);
    const { from, to } = parseUciMove(uci);
    const matches = getLegalMoves(position).filter(move =>
      move.from === from && boardMoveDestination(position, move, "chess960") === (from === parseSquare(kingTo) ? to : parseSquare(kingTo)) && moveToUci(move) === uci);
    assert.deepEqual(matches.map(moveToUci), [uci]);

    // Bot requests serialize the position as FEN and return the selected move as UCI.
    const botPosition = positionFromFen(positionToFen(position));
    assert.ok(getLegalMoves(botPosition).some(move => moveToUci(move) === uci));
    const color = position.turn;
    position.play(matches[0]);
    assert.deepEqual(position.board.get(parseSquare(kingTo)), { role: "king", color, promoted: false });
    assert.deepEqual(position.board.get(parseSquare(rookTo)), { role: "rook", color, promoted: false });
  }
});

test("Chess960 distinguishes a normal king step from castling", () => {
  const position = positionFromFen("4k3/8/8/8/8/8/8/5K1R w H - 0 1");
  const kingMoves = getLegalMoves(position).filter(move => move.from === parseSquare("f1"));
  assert.deepEqual(kingMoves.filter(move => boardMoveDestination(position, move, "chess960") === parseSquare("g1")).map(moveToUci).sort(), ["f1g1", "f1h1"]);
});

test("Chess960 rejects castling with lost rights, blocked paths, or an exposed king", () => {
  const cases = [
    ["k7/8/8/8/8/8/8/4K2R w - - 0 1", "e1h1"],
    ["k7/8/8/8/8/8/8/4KB1R w H - 0 1", "e1h1"],
    ["k3r3/8/8/8/8/8/8/4K2R w H - 0 1", "e1h1"],
    ["1k1r4/8/8/8/8/8/8/R3K3 w A - 0 1", "e1a1"],
    ["k5r1/8/8/8/8/8/8/4K2R w H - 0 1", "e1h1"],
    ["4k3/8/8/8/8/8/8/rRK5 w B - 0 1", "c1b1"],
  ];
  for (const [fen, uci] of cases) {
    assert.ok(!getLegalMoves(positionFromFen(fen)).some(move => moveToUci(move) === uci), fen);
  }
});
