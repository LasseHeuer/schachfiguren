import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { makeUci, parseUci } from "chessops/util";
import Stockfish from "fairy-stockfish-nnue.wasm/stockfish.js";
import { Deployment, DEPLOYMENT_ROLES, DEPLOYMENT_START_FEN } from "./deployment-chess.mjs";
import { createDeploymentEngine } from "./deployment-engine.mjs";
import { selfPlayLine } from "./self-play.mjs";
import { getLegalMoves, positionToFen } from "./maia-chess.mjs";

function legal(position) {
  return [
    ...getLegalMoves(position),
    ...DEPLOYMENT_ROLES.flatMap(role => [...position.dropTargets(role)].map(to => ({ role, to }))),
  ];
}

function play(position, ...sequence) {
  for (const uci of sequence) {
    const move = parseUci(uci);
    assert.ok(position.isLegal(move), uci);
    position.play(move);
  }
  return position;
}

test("initial reserves and compulsory safe king placement", () => {
  const pos = Deployment.fromFen();
  assert.equal(pos.board.occupied.size(), 0);
  assert.equal(pos.pockets.white.size(), 16);
  assert.equal(pos.pockets.black.size(), 16);
  assert.equal(legal(pos).length, 32);
  assert.ok(!pos.isLegal(parseUci("Q@a1")));
  play(pos, "K@e4");
  assert.equal(pos.turn, "black");
  assert.equal(pos.pockets.white.king, 0);
  assert.equal(legal(pos).length, 29);
  assert.ok(!pos.isLegal(parseUci("K@d5")));
  assert.ok(!pos.isLegal(parseUci("K@a4")));
  play(pos, "K@a8");
  assert.ok(!pos.isLegal(parseUci("P@a1")));
  assert.ok(!pos.isLegal(parseUci("N@e4")));
  assert.ok(!pos.isLegal(parseUci("P@b5")));
  play(pos, "P@e2", "P@d7");
  assert.ok(!pos.isLegal(parseUci("e2e4")));
  play(pos, "e2e3", "d7d6");
  assert.equal(pos.epSquare, undefined);
});

test("checking drops, interposition, captures and reserves", () => {
  const pos = Deployment.fromFen("4k3/8/8/8/8/8/8/4K3[Rn] w - - 17 1");
  const original = positionToFen(pos);
  play(pos, "R@e2");
  assert.equal(pos.halfmoves, 0);
  assert.ok(pos.isCheck());
  assert.ok(!pos.isLegal(parseUci("N@d5")));
  play(pos, "N@e5", "e2e5");
  assert.equal(pos.pockets.black.knight, 0);
  assert.equal(pos.pockets.white.knight, 0);
  assert.ok(!pos.isInsufficientMaterial());
  assert.equal(positionToFen(Deployment.fromFen(original)), original);
  assert.equal(positionToFen(pos.clone()), positionToFen(pos));
});

test("optional rule excludes only direct checking drops and survives cloning", () => {
  const fen = "4k3/8/8/8/8/8/8/4K3[R] w - - 0 1";
  const pos = Deployment.fromFen(fen, true);
  assert.ok(!pos.isLegal(parseUci("R@e2")));
  assert.ok(pos.isLegal(parseUci("R@a2")));
  assert.ok(!pos.clone().isLegal(parseUci("R@e2")));
  assert.ok(Deployment.fromFen(fen).isLegal(parseUci("R@e2")));
});

test("engine reuses its variant and keeps search times short", async () => {
  const commands = [];
  const listeners = new Set();
  const raw = {
    FS: { writeFile() {} },
    addMessageListener: listener => listeners.add(listener),
    removeMessageListener: listener => listeners.delete(listener),
    postMessage(command) {
      commands.push(command);
      const answer = command === "uci" ? "uciok" : command === "isready" ? "readyok" :
        command.startsWith("go ") ? "bestmove K@e4" : null;
      if (answer) queueMicrotask(() => { for (const listener of listeners) listener(answer); });
    },
  };
  const engine = createDeploymentEngine(raw, "");
  await engine.initialize();
  commands.length = 0;
  await engine.bestMove(DEPLOYMENT_START_FEN, [], 1350, true);
  await engine.bestMove(DEPLOYMENT_START_FEN, [], 2850, true);
  assert.deepEqual(commands.filter(command => command.startsWith("go ")), ["go movetime 1000", "go movetime 1500"]);
  assert.deepEqual(commands.filter(command => command.startsWith("setoption name UCI_Variant")),
    ["setoption name UCI_Variant value deploymentnocheck"]);
  commands.length = 0;
  await engine.bestMove(DEPLOYMENT_START_FEN, [], 1350, false);
  assert.ok(commands.includes("setoption name UCI_Variant value deploymentchess"));
});

test("mate, stalemate, promotion and pocket-aware material", () => {
  assert.ok(Deployment.fromFen("7k/6Q1/6K1/8/8/8/8/8[n] b - - 0 1").isCheckmate());
  assert.ok(Deployment.fromFen("7k/5Q2/6K1/8/8/8/8/8[] b - - 0 1").isStalemate());
  assert.ok(!Deployment.fromFen("7k/5Q2/6K1/8/8/8/8/8[n] b - - 0 1").isStalemate());
  assert.ok(!Deployment.fromFen("7k/8/8/8/8/8/8/K7[P] w - - 0 1").isInsufficientMaterial());
  assert.ok(Deployment.fromFen("7k/8/8/8/8/8/8/K7[] w - - 0 1").isInsufficientMaterial());
  for (const [letter, role] of [["q", "queen"], ["r", "rook"], ["b", "bishop"], ["n", "knight"]]) {
    const promoted = play(Deployment.fromFen("7k/P7/8/8/8/8/8/K7[] w - - 0 1"), "a7a8" + letter);
    assert.equal(promoted.board.getRole(56), role);
    assert.equal(promoted.pockets.white[role], 0);
  }
});

test("Fairy-Stockfish UCI search and perft agree with the plugin", { timeout: 30000 }, async () => {
  const path = new URL("./node_modules/fairy-stockfish-nnue.wasm/stockfish.wasm", import.meta.url);
  const raw = await Stockfish({ wasmBinary: await readFile(path) });
  const engine = createDeploymentEngine(raw, await readFile(new URL("deploymentchess.ini", import.meta.url)));
  function command(lines, done) {
    return new Promise((resolve, reject) => {
      const result = [];
      const timer = setTimeout(() => {
        raw.removeMessageListener(listener);
        reject(new Error(result.join("\n")));
      }, 5000);
      function listener(line) {
        result.push(line);
        if (!done(line)) return;
        clearTimeout(timer);
        raw.removeMessageListener(listener);
        resolve(result);
      }
      raw.addMessageListener(listener);
      for (const line of lines) raw.postMessage(line);
    });
  }
  try {
    await engine.initialize();
    const restrictedFen = "4k3/8/8/8/8/8/8/4K3[RQBNP] w - - 0 1";
    const restricted = Deployment.fromFen(restrictedFen, true);
    const restrictedOutput = await command(["setoption name UCI_Variant value deploymentnocheck", "position fen " + restrictedFen, "go perft 1"], line => line.includes("Nodes searched"));
    const restrictedMoves = restrictedOutput.flatMap(line => [...line.matchAll(/^([A-Za-z0-9@]+): 1$/gm)].map(match => match[1])).sort();
    assert.deepEqual(restrictedMoves, legal(restricted).map(makeUci).sort());
    const restrictedBest = await engine.bestMove(restrictedFen, [], 900, true);
    assert.ok(restricted.isLegal(parseUci(restrictedBest)));
    await command(["setoption name UCI_Variant value deploymentchess", "isready"], line => line === "readyok");
    for (const sequence of [[], ["K@e4"], ["K@e4", "K@a8"], ["K@e4", "K@a8", "R@a1"]]) {
      const pos = play(Deployment.fromFen(), ...sequence);
      const output = await command(["position fen " + positionToFen(pos), "go perft 1"], line => line.includes("Nodes searched"));
      const actual = output.flatMap(line => [...line.matchAll(/^([A-Za-z0-9@]+): 1$/gm)].map(match => match[1])).sort();
      assert.deepEqual(actual, legal(pos).map(makeUci).sort(), sequence.join(" "));
    }
    const perft = await command(["position startpos", "go perft 2"], line => line.includes("Nodes searched"));
    const start = Deployment.fromFen();
    const nodes = legal(start).reduce((sum, move) => {
      const child = start.clone();
      child.play(move);
      return sum + legal(child).length;
    }, 0);
    assert.equal(nodes, 1002);
    assert.ok(perft.some(line => line.includes("Nodes searched: " + nodes)));
    const counter = await command(["position fen 4k3/8/8/8/8/8/8/4K3[Rn] w - - 17 1 moves R@e2", "d"],
      line => line.includes("Fen:"));
    assert.ok(counter.some(line => line.includes("4k3/8/8/8/8/8/4R3/4K3[n] b - - 0 1")));
    for (const variant of ["standard", "chess960", "deploymentchess"]) {
      const fen = variant === "deploymentchess" ? DEPLOYMENT_START_FEN :
        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
      const quick = await engine.analyze(fen, [], false, false, variant);
      assert.ok(Number.isFinite(quick.score), variant);
    }
    const review = await engine.analyze(DEPLOYMENT_START_FEN, []);
    assert.match(review.bestMove, /^K@[a-h][1-4]$/);
    assert.ok(review.depth > 0 && review.pv.length > 0);
    const history = [];
    for (let ply = 0; ply < 12; ply += 1) {
      const move = await engine.bestMove(DEPLOYMENT_START_FEN, history, 900);
      play(start, move);
      history.push(move);
    }
    await command(["setoption name UCI_Variant value chess", "position startpos", "go perft 2"], line => {
      if (!line.includes("Nodes searched")) return false;
      assert.ok(line.includes("400"));
      return true;
    });
  } finally {
    raw.postMessage("quit");
  }
});

test("repetition includes the side to move and the remaining reserve", () => {
  const fen = "7k/8/8/8/8/8/8/K7[N] w - - 0 1";
  const cycle = ["a1a2", "h8h7", "a2a1", "h7h8"];
  const game = { variant: "deploymentchess", fen, nodes: [{ parent: null },
    ...[...cycle, ...cycle].map((uci, parent) => ({ uci, parent }))] };
  assert.equal(selfPlayLine(game, 4).ended, false);
  assert.equal(selfPlayLine(game, 8).endReason, "draw");
  const keys = selfPlayLine(game, 8).repetition;
  assert.equal(keys.get("7k/8/8/8/8/8/8/K7[N] w - -"), 3);
  assert.equal(keys.get("7k/8/8/8/8/8/8/K7[] w - -"), undefined);
});

test("three seeded games run to completion through the Self Play rules", () => {
  let seed = 101;
  for (let gameIndex = 0; gameIndex < 3; gameIndex += 1) {
    const position = Deployment.fromFen();
    const game = { variant: "deploymentchess", fen: DEPLOYMENT_START_FEN, nodes: [{ parent: null }] };
    const seen = new Map();
    for (let ply = 0; ply < 500; ply += 1) {
      const key = positionToFen(position).split(" ").slice(0, 4).join(" ");
      seen.set(key, (seen.get(key) ?? 0) + 1);
      if (position.outcome() || position.halfmoves >= 100 || seen.get(key) >= 3) break;
      const available = legal(position);
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const move = available[seed % available.length];
      assert.ok(position.isLegal(move));
      game.nodes.push({ parent: ply, uci: makeUci(move) });
      position.play(move);
    }
    const line = selfPlayLine(game, game.nodes.length - 1);
    assert.equal(line.ended, true);
    assert.equal(positionToFen(line.history.at(-1).position), positionToFen(position));
  }
});
