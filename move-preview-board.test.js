const { test } = require("node:test");
const assert = require("node:assert/strict");
require("./move-preview-board.js");

const chess = globalThis.LichessMovePreviewBoard;

test("material cancels matching pieces by role and counts extra promoted pieces", () => {
  assert.deepEqual(chess.materialDifference("4k3/pp3n2/8/8/8/8/PP3B2/4K3 w - - 0 1"), {
    white: [{ role: "bishop", count: 1 }],
    black: [{ role: "knight", count: 1 }],
    score: 0
  });
  assert.deepEqual(chess.materialDifference("q3k3/pp6/8/8/8/8/8/QQ2K3 b - - 0 1"), {
    white: [{ role: "queen", count: 1 }],
    black: [{ role: "pawn", count: 2 }],
    score: 7
  });
});

test("preview board applies ordinary moves without mutating its source", () => {
  const state = chess.parseFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
  const next = chess.applyMove(state, chess.parseSquare("e2"), "e4");

  assert.equal(state.board[6][4], "wP");
  assert.equal(next.board[4][4], "wP");
  assert.equal(next.turn, "b");
  assert.deepEqual(next.enPassant, { row: 5, col: 4 });
  assert.equal(chess.getPlacement(next), "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR");
});

test("standard opening move counts match legal chess positions", () => {
  const countMoves = state => state.board.flatMap((rank, row) => rank.flatMap((piece, col) =>
    piece ? chess.getLegalMoves(state, { row, col }) : [])).length;
  const start = chess.parseFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
  assert.equal(countMoves(start), 20);
  assert.equal(countMoves(chess.applyMove(start, chess.parseSquare("e2"), "e4")), 20);
});

test("legal move generation rejects self-check and handles castling rights", () => {
  const pinned = chess.parseFen("4r1k1/8/8/8/8/8/4B3/4K3 w - - 0 1");
  const bishopMoves = chess.getLegalMoves(pinned, chess.parseSquare("e2"));
  assert.ok(!bishopMoves.some(move => move.row === 5 && move.col === 3));

  const castling = chess.parseFen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  const kingMoves = chess.getLegalMoves(castling, chess.parseSquare("e1"));
  assert.ok(kingMoves.some(move => move.special === "castle-kingside"));
  assert.ok(kingMoves.some(move => move.special === "castle-queenside"));
  const afterCastle = chess.applyMove(castling, chess.parseSquare("e1"), "g1");
  assert.equal(afterCastle.board[7][6], "wK");
  assert.equal(afterCastle.board[7][5], "wR");
  assert.ok(!afterCastle.castling.has("K") && !afterCastle.castling.has("Q"));

  const attackedTransit = chess.parseFen("4k3/8/8/8/8/8/5r2/R3K2R w KQ - 0 1");
  const movesWhileAttacked = chess.getLegalMoves(attackedTransit, chess.parseSquare("e1"));
  assert.ok(!movesWhileAttacked.some(move => move.special === "castle-kingside"));
});

test("en passant and promotion are reflected in the resulting position", () => {
  const enPassant = chess.parseFen("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1");
  const capture = chess.applyMove(enPassant, chess.parseSquare("e5"), "d6");
  assert.equal(capture.board[2][3], "wP");
  assert.equal(capture.board[3][3], "");
  assert.ok(!capture.enPassant);

  const pinnedEnPassant = chess.parseFen("k3r3/8/8/3pP3/8/8/8/4K3 w - d6 0 1");
  assert.equal(chess.applyMove(pinnedEnPassant, chess.parseSquare("e5"), "d6"), null);

  const promotion = chess.parseFen("4k3/P7/8/8/8/8/8/4K3 w - - 0 1");
  const promoted = chess.applyMove(promotion, chess.parseSquare("a7"), "a8", "N");
  assert.equal(promoted.board[0][0], "wN");
});

test("malformed positions and illegal moves are rejected", () => {
  assert.equal(chess.parseFen("8/8/8/8/8/8/8/8 w - - 0 1"), null);
  const state = chess.parseFen("4k3/8/8/8/8/8/8/4K3 w - - 0 1");
  assert.equal(chess.applyMove(state, chess.parseSquare("e1"), "e3"), null);
});

test("route analysis includes both shortest rook paths without changing the position", () => {
  const state = chess.parseFen("4k3/8/8/8/8/8/8/R3K3 w - - 0 1");
  const original = chess.getPlacement(state);
  const routes = chess.shortestRoutes(state, chess.parseSquare("a1"), chess.parseSquare("c3"));
  assert.equal(routes.distance, 2);
  assert.deepEqual(routes.edges.map(edge => edge.map(chess.squareKey).join("")).sort(),
    ["a1a3", "a1c1", "a3c3", "c1c3"]);
  assert.equal(chess.getPlacement(state), original);
});

test("route analysis drops attacked stops and finds a longer safe detour", () => {
  const routes = pawns => chess.shortestRoutes(
    chess.parseFen("7k/8/8/8/" + pawns + "/8/8/R6K w - - 0 1"),
    chess.parseSquare("a1"), chess.parseSquare("d3"));
  const one = routes("1p6");
  assert.deepEqual(one.edges.map(edge => edge.map(chess.squareKey).join("")).sort(), ["a1d1", "d1d3"]);
  assert.equal(routes("1p2p3").distance, 4);
  const detour = chess.parseFen("7k/8/8/8/1p6/8/4p3/R6K w - - 0 1");
  const path = chess.shortestRoutes(detour, chess.parseSquare("a1"), chess.parseSquare("d3"));
  assert.equal(path.distance, 3);
  assert.ok(path.edges.every(([, to]) => !["a3", "d1"].includes(chess.squareKey(to))));
});

test("vacating the origin exposes attacks, and captured attackers stay removed", () => {
  const route = (fen, from, to) => chess.shortestRoutes(chess.parseFen(fen),
    chess.parseSquare(from), chess.parseSquare(to));
  assert.equal(route("7k/8/8/8/8/8/4P3/4r2K w - - 0 1", "e2", "e4").distance, Infinity);
  assert.equal(route("7k/8/8/8/4p3/8/8/R6K w - - 0 1", "a1", "d3").distance, 4);
  assert.equal(route("7k/8/8/8/2p5/8/1P6/7K b - - 0 1", "c4", "c3").distance, Infinity);
});

test("route preview highlights risky stops only when safe routes are unavailable", () => {
  const preview = (fen, from, to) => chess.previewRoutes(chess.parseFen(fen),
    chess.parseSquare(from), chess.parseSquare(to));
  const capture = preview("4k3/4r3/8/8/8/8/4R3/7K w - - 0 1", "e2", "e7");
  assert.equal(capture.distance, 1);
  assert.deepEqual(capture.threats.map(chess.squareKey), ["e7"]);
  const pawn = preview("7k/8/8/2p5/8/8/3P4/7K w - - 0 1", "d2", "d5");
  assert.equal(pawn.distance, 2);
  assert.deepEqual(pawn.threats.map(chess.squareKey), ["d4"]);
  const detour = preview("7k/8/8/8/1p6/8/4p3/R6K w - - 0 1", "a1", "d3");
  assert.equal(detour.distance, 3);
  assert.deepEqual(detour.threats, []);
});

test("a defended destination does not excuse extra attacked stops", () => {
  const route = rank2 => chess.previewRoutes(
    chess.parseFen("8/8/8/8/1p2k3/8/" + rank2 + "/R6K w - - 0 1"),
    chess.parseSquare("a1"), chess.parseSquare("d3"));
  const direct = route("8");
  assert.deepEqual(direct.threats.map(chess.squareKey), ["d3"]);
  assert.deepEqual(direct.edges.map(edge => edge.map(chess.squareKey).join("")).sort(), ["a1d1", "d1d3"]);
  assert.deepEqual(direct.turns.map(turn => turn.points.map(chess.squareKey)), [["a1", "d1", "d3"]]);
  const detour = route("4p3");
  assert.equal(detour.distance, 3);
  assert.deepEqual(detour.threats.map(chess.squareKey), ["d3"]);
});

test("numbered route segments retain both alternatives and merge the final stop", () => {
  const state = chess.parseFen("7k/8/8/8/8/8/8/R6K w - - 0 1");
  const to = chess.parseSquare("e5");
  const routes = chess.previewRoutes(state, chess.parseSquare("a1"), to);
  const entry = { pieceId: "w-7-0", color: "w", to, routes };
  const { stops, segments } = chess.layoutPreviewRoutes([entry], false);
  assert.deepEqual(stops.map(p => p.key + ":" + p.number).sort(), ["a5:1", "e1:1", "e5:2"]);
  assert.equal(segments.length, 4);
  const [first, second] = stops.filter(stop => stop.number === 1);
  assert.notEqual(first.tint, second.tint);
  assert.equal(stops.find(stop => stop.key === "e5").tint, 0);
  for (const { a, b, d, tint } of segments) {
    assert.equal(tint, a.number === 0 ? b.tint : a.tint);
    assert.equal(b.number, a.number + 1);
    assert.ok(!d.includes("NaN"));
    assert.notEqual(d.split(" ").slice(-2).join(" "), b.x + " " + b.y);
  }
  const flipped = chess.layoutPreviewRoutes([entry], true);
  for (const p of stops) {
    const other = flipped.stops.find(q => q.key === p.key);
    assert.equal(p.x + other.x, 100);
    assert.equal(p.y + other.y, 100);
  }
});

test("shared squares separate opposing routes, reused stops and parallel segments", () => {
  const points = ["d1", "d2", "d3", "d4"].map(chess.parseSquare);
  const steps = points.slice(1).map((to, i) => ({ from: points[i], to, number: i + 1 }));
  const entries = ["w", "b"].map(color => ({
    pieceId: color + "-1", color, to: points[3], routes: { distance: 3, steps }
  }));
  const { stops, segments } = chess.layoutPreviewRoutes(entries, false);
  const shared = stops.filter(p => p.key === "d2");
  assert.equal(shared.length, 2);
  assert.ok(Math.abs(shared[0].x - shared[1].x) > shared[0].radius + shared[1].radius);
  assert.equal(new Set(segments.map(s => s.d)).size, 6);
  assert.ok(segments.every(s => s.d.includes(" C ")));
  const again = [...steps, { from: points[3], to: points[1], number: 4 }];
  const revisit = chess.layoutPreviewRoutes([{ ...entries[0], routes: { distance: 4, steps: again } }], false);
  assert.deepEqual(revisit.stops.filter(p => p.key === "d2").map(p => p.number), [1, 4]);
});

test("an unreachable square has an infinity marker and no invented path", () => {
  const state = chess.parseFen("7k/8/8/8/8/8/8/B6K w - - 0 1");
  const to = chess.parseSquare("a2");
  const routes = chess.previewRoutes(state, chess.parseSquare("a1"), to);
  const { stops, segments } = chess.layoutPreviewRoutes([{ pieceId: "w-7-0", color: "w", to, routes }], true);
  assert.equal(segments.length, 0);
  assert.deepEqual(stops.map(p => [p.key, p.number]), [["a2", Infinity]]);
});
