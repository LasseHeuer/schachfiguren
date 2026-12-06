import assert from "node:assert/strict";
import test from "node:test";
import { chooseSelfPlayTurn, loadSelfPlay, playSelfPlayMove, removeSelfPlayPosition, selfPlayContinuations, selfPlayLine, selfPlaySettings, startSelfPlay } from "./self-play.mjs";

function play(state, uci, now = 1000, nodeId = state.active.nodeId) {
  return playSelfPlayMove(state, state.active.gameId, nodeId, uci, now);
}

test("starts with ten games by default and visits all ten before returning to the first", () => {
  const state = loadSelfPlay();
  assert.equal(state.settings.poolSize, 10);
  startSelfPlay(state, {}, 1000);
  assert.equal(state.games.length, 10);
  for (let gameId = 1; gameId <= 10; gameId += 1) {
    assert.deepEqual(state.active, { gameId, nodeId: 0 });
    play(state, "e2e4");
  }
  assert.deepEqual(state.active, { gameId: 1, nodeId: 1 });
});

test("cycles A/B/C and both colors, then revisits an earlier position without replacing its existing line", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 3 }, 1000);
  for (const [nodeId, uci, color] of [[0, "e2e4", "white"], [1, "e7e5", "black"], [2, "g1f3", "white"]]) {
    for (const gameId of [1, 2, 3]) {
      assert.deepEqual(state.active, { gameId, nodeId });
      assert.equal(selfPlayLine(state.games[gameId - 1], nodeId).history.at(-1).position.turn, color);
      play(state, uci);
    }
  }
  assert.deepEqual(state.active, { gameId: 1, nodeId: 0 });
  play(state, "d2d4");
  const game = state.games[0];
  const reloaded = loadSelfPlay(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(reloaded, state);
  assert.deepEqual(selfPlayContinuations(game, 0, selfPlayLine(game, 0).history[0].position), [{ id: 1, san: "e4" }, { id: 4, san: "d4" }]);
  assert.deepEqual(selfPlayLine(game, 3).moves.map(move => move.san), ["e4", "e5", "Nf3"]);
  assert.deepEqual(selfPlayLine(game, 4).moves.map(move => move.san), ["d4"]);
  assert.equal(startSelfPlay(reloaded, reloaded.settings, 2000), reloaded.active);
  assert.deepEqual(reloaded.active, { gameId: 2, nodeId: 0 });
  play(reloaded, "d2d4", 2000);
  assert.deepEqual(reloaded.active, { gameId: 3, nodeId: 0 });
  assert.deepEqual(reloaded.games[0], game);
});

test("review intervals grow on replay, can become due by time, and reuse the recorded branch", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2, reviewEvery: 1, moveInterval: 200, minuteInterval: 1, growth: 3 }, 1000);
  play(state, "e2e4");
  assert.equal(chooseSelfPlayTurn({ ...state, games: [state.games[0]] }, 60_999).nodeId, 1);
  play(state, "d2d4", 61_000);
  assert.deepEqual(state.active, { gameId: 1, nodeId: 0 });
  play(state, "e2e4", 61_000);
  const game = state.games[0];
  assert.equal(game.nodes.length, 2);
  assert.equal(game.nodes[0].reviews, 1);
  assert.equal(chooseSelfPlayTurn({ ...state, games: [game] }, 240_999).nodeId, 1);
  assert.equal(chooseSelfPlayTurn({ ...state, games: [game] }, 241_000).nodeId, 0);
});

test("checkmate closes only its branch and scheduled turns remain playable", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2 }, 1000);
  for (const [nodeId, uci] of ["f2f3", "e7e5", "g2g4", "d8h4"].entries()) {
    assert.equal(state.active.gameId, 1);
    play(state, uci, 1000, nodeId);
    play(state, "d2d4", 1000, 0);
  }
  const game = state.games[0];
  assert.equal(game.nodes[4].terminal, true);
  assert.equal(selfPlayLine(game, 4).winner, "black");
  assert.notEqual(state.active.nodeId, 4);
  assert.throws(() => play(state, "e2e4", 1000, 4), /nicht möglich/);
  play(state, "g1h3", 1000, 2);
  assert.equal(selfPlayLine(game, 5).ended, false);
  assert.equal(selfPlayLine(game, 4).endReason, "mate");
});

test("castling replays from storage and alternative encodings do not create duplicate branches", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2 }, 1000);
  for (const [nodeId, uci] of ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6", "e1g1"].entries()) {
    play(state, uci, 1000, nodeId);
    play(state, "d2d4", 1000, 0);
  }
  assert.equal(play(state, "e1h1", 1000, 6), "O-O");
  const game = loadSelfPlay(JSON.parse(JSON.stringify(state))).games[0];
  assert.equal(game.nodes.length, 8);
  assert.equal(game.nodes.at(-1).uci, "e1h1");
  const snapshot = selfPlayLine(game, 7).history.at(-1);
  assert.equal(snapshot.position.board.kingOf("white"), 6);
  assert.deepEqual(snapshot.lastMove, { from: 4, to: 6 });
});

test("settings clamp invalid values and adding a party preserves the existing trees", () => {
  const settings = selfPlaySettings({ poolSize: -4, reviewEvery: "bad", minuteInterval: 2000, growth: 1.74 });
  assert.equal(settings.poolSize, 2);
  assert.equal(settings.reviewEvery, 3);
  assert.equal(settings.minuteInterval, 1440);
  assert.equal(settings.growth, 1.7);
  const state = loadSelfPlay();
  startSelfPlay(state, settings, 1000);
  play(state, "e2e4");
  assert.deepEqual(startSelfPlay(state, settings, 1000, true), { gameId: 3, nodeId: 0 });
  assert.equal(state.games[0].nodes[1].uci, "e2e4");
  assert.throws(() => loadSelfPlay({ ...state, version: 2 }), /nicht gelesen/);
  assert.throws(() => loadSelfPlay({ ...state, active: { gameId: 3, nodeId: 2 } }), /nicht gelesen/);
});

test("adds a new game at each configured interval across reloads, then returns to older games", () => {
  let state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2, newGameEvery: 2 }, 1000);
  play(state, "e2e4");
  state = loadSelfPlay(JSON.parse(JSON.stringify(state)));
  play(state, "d2d4");
  assert.deepEqual(state.active, { gameId: 3, nodeId: 0 });
  play(state, "c2c4");
  assert.deepEqual(state.active, { gameId: 1, nodeId: 1 });
  play(state, "e7e5");
  assert.deepEqual(state.active, { gameId: 4, nodeId: 0 });
});

test("adds only one game at a time when the collection already has twenty games", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 20, newGameEvery: 1 }, 1000);
  play(state, "e2e4");
  assert.equal(state.games.length, 21);
  assert.deepEqual(state.active, { gameId: 21, nodeId: 0 });

  startSelfPlay(state, { poolSize: 10, newGameEvery: 1 }, 1000, true);
  assert.equal(state.games.length, 22);
  assert.deepEqual(state.active, { gameId: 22, nodeId: 0 });
});

test("changing the insertion interval starts a fresh delay instead of adding a game immediately", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2, newGameEvery: 3 }, 1000);
  play(state, "e2e4");
  play(state, "d2d4");
  play(state, "e7e5");
  assert.equal(state.games.length, 3);
  assert.equal(state.lastNewGameStep, 3);

  startSelfPlay(state, { ...state.settings, newGameEvery: 2 }, 1000);
  play(state, "e2e4");
  assert.equal(state.games.length, 3);
  play(state, "e7e5");
  assert.equal(state.games.length, 4);
  assert.equal(state.lastNewGameStep, 5);
});

test("resuming never fills a saved collection up to the configured starting size", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2 }, 1000);
  play(state, "e2e4");
  const saved = loadSelfPlay(JSON.parse(JSON.stringify(state)));
  const active = saved.active;
  startSelfPlay(saved, { poolSize: 10 }, 2000);
  assert.equal(saved.games.length, 2);
  assert.equal(saved.active, active);
  assert.equal(saved.games[0].nodes[1].uci, "e2e4");
});

test("older saved games resume with the insertion interval anchored to the saved step", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2, newGameEvery: 20 }, 1000);
  play(state, "e2e4");
  const saved = JSON.parse(JSON.stringify(state));
  delete saved.lastNewGameStep;
  const reloaded = loadSelfPlay(saved);
  assert.equal(reloaded.lastNewGameStep, reloaded.step);
});

test("removed positions stay out of rotation after reload without deleting continuations", () => {
  let state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2, moveInterval: 1, reviewEvery: 1 }, 1000);
  play(state, "e2e4");
  removeSelfPlayPosition(state, 2, 0, 1000);
  assert.deepEqual(state.active, { gameId: 1, nodeId: 1 });
  removeSelfPlayPosition(state, 1, 0, 1000);
  state = loadSelfPlay(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(state.active, { gameId: 1, nodeId: 1 });
  assert.equal(selfPlayLine(state.games[0], 1).moves[0].san, "e4");
  removeSelfPlayPosition(state, 1, 1, 1000);
  assert.equal(state.active, null);
  assert.equal(startSelfPlay(state, state.settings, 2000), null);
  assert.deepEqual(startSelfPlay(state, state.settings, 2000, true), { gameId: 3, nodeId: 0 });
});

test("caps both automatic and manual additions at 100 and permits disabling automatic additions", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 99, newGameEvery: 1 }, 1000);
  play(state, "e2e4");
  assert.deepEqual(state.active, { gameId: 100, nodeId: 0 });
  play(state, "d2d4");
  assert.deepEqual(state.active, { gameId: 2, nodeId: 0 });
  startSelfPlay(state, { poolSize: 120, newGameEvery: 1 }, 1000, true);
  assert.equal(state.settings.poolSize, 100);
  assert.equal(state.games.length, 100);
  assert.deepEqual(state.active, { gameId: 2, nodeId: 0 });

  const disabled = loadSelfPlay();
  startSelfPlay(disabled, { poolSize: 2, newGameEvery: 0 }, 1000);
  play(disabled, "e2e4");
  play(disabled, "d2d4");
  assert.equal(disabled.games.length, 2);
});
