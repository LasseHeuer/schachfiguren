import assert from "node:assert/strict";
import test from "node:test";
import { addSelfPlayTask, chooseSelfPlayTurn, editSelfPlayTask, finishSelfPlayTask, loadSelfPlay, playSelfPlayMove, removeSelfPlayPosition, selfPlayContinuations, selfPlayGameCount, selfPlayLine, selfPlaySettings, startSelfPlay } from "./self-play.mjs";

function play(state, uci, now = 1000, nodeId = state.active.nodeId) {
  return playSelfPlayMove(state, state.active.gameId, nodeId, uci, now);
}

test("starts with ten games and prefers alternating colors once available", () => {
  const state = loadSelfPlay();
  assert.equal(state.settings.poolSize, 10);
  startSelfPlay(state, {}, 1000);
  assert.equal(state.games.length, 10);
  assert.equal(state.settings.maxGames, 90);
  play(state, "e2e4");
  assert.deepEqual(state.active, { gameId: 2, nodeId: 0 });
  play(state, "d2d4");
  assert.deepEqual(state.active, { gameId: 1, nodeId: 1 });
  play(state, "e7e5");
  assert.deepEqual(state.active, { gameId: 3, nodeId: 0 });
});

test("revisits an earlier position without replacing its existing line", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 3 }, 1000);
  for (const uci of ["e2e4", "e7e5", "g1f3"]) {
    state.active = { gameId: 1, nodeId: state.games[0].nodes.length - 1 };
    play(state, uci);
  }
  assert.equal(chooseSelfPlayTurn({ ...state, games: [state.games[0]], step: 10 }, 1000).nodeId, 0);
  state.active = { gameId: 1, nodeId: 0 };
  play(state, "d2d4");
  const game = state.games[0];
  const reloaded = loadSelfPlay(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(reloaded, state);
  assert.deepEqual(selfPlayContinuations(game, 0, selfPlayLine(game, 0).history[0].position), [{ id: 1, san: "e4" }, { id: 4, san: "d4" }]);
  assert.deepEqual(selfPlayLine(game, 3).moves.map(move => move.san), ["e4", "e5", "Nf3"]);
  assert.deepEqual(selfPlayLine(game, 4).moves.map(move => move.san), ["d4"]);
  assert.equal(startSelfPlay(reloaded, reloaded.settings, 2000), reloaded.active);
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

test("checkmate retires a game without deleting its moves", () => {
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
  assert.equal(selfPlayGameCount(state), 2);
  assert.equal(state.active.gameId, 2);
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
  assert.deepEqual(snapshot.captures, { white: [], black: [] });
  assert.deepEqual(snapshot.lastMove, { from: 4, to: 6 });
});

test("settings clamp invalid values and adding a party preserves the existing trees", () => {
  const settings = selfPlaySettings({ poolSize: -4, reviewEvery: "bad", minuteInterval: 2000, growth: 1.74, taskPercent: 80, sessionMinutes: 3, sessionTimer: true });
  assert.equal(settings.poolSize, 2);
  assert.equal(settings.reviewEvery, 3);
  assert.equal(settings.minuteInterval, 1440);
  assert.equal(settings.growth, 1.7);
  assert.equal(settings.taskPercent, 50);
  assert.equal(settings.sessionMinutes, 5);
  assert.equal(settings.sessionTimer, true);
  assert.equal(selfPlaySettings().taskPercent, 10);
  assert.equal(selfPlaySettings().sessionMinutes, 30);
  assert.equal(selfPlaySettings().sessionTimer, false);
  assert.equal(selfPlaySettings({ taskPercent: -1 }).taskPercent, 0);
  assert.equal(selfPlaySettings({ sessionMinutes: 90 }).sessionMinutes, 60);
  const timed = loadSelfPlay();
  timed.settings.sessionTimer = true;
  timed.sessionStartedAt = 1234;
  assert.equal(loadSelfPlay(JSON.parse(JSON.stringify(timed))).sessionStartedAt, 1234);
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
  assert.equal(state.games.length, 3);
  assert.deepEqual(state.active, { gameId: 1, nodeId: 1 });
  play(state, "e7e5");
  play(state, "c2c4");
  assert.equal(state.games.length, 4);
});

test("adds only one game at a time when the collection already has twenty games", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 20, newGameEvery: 1 }, 1000);
  play(state, "e2e4");
  assert.equal(state.games.length, 21);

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
  assert.equal(state.games.length, 2);
});

test("caps both automatic and manual additions at 100 and permits disabling automatic additions", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 99, maxGames: 100, newGameEvery: 1 }, 1000);
  play(state, "e2e4");
  assert.equal(state.games.length, 99);
  play(state, "d2d4");
  assert.equal(state.games.length, 100);
  const active = state.active;
  startSelfPlay(state, { poolSize: 120, maxGames: 100, newGameEvery: 1 }, 1000, true);
  assert.equal(state.settings.poolSize, 100);
  assert.equal(state.games.length, 100);
  assert.equal(state.active, active);

  const disabled = loadSelfPlay();
  startSelfPlay(disabled, { poolSize: 2, newGameEvery: 0 }, 1000);
  play(disabled, "e2e4");
  play(disabled, "d2d4");
  assert.equal(disabled.games.length, 2);
});

test("keeps an unrestricted task fund while showing one task after every nine games", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 20, maxGames: 20 }, 1000);
  assert.equal(selfPlayGameCount(state), 20);
  const tasks = Array.from({ length: 15 }, (_, index) => addSelfPlayTask(state, `Aufgabe ${index + 1}`, 60_000));
  const [first, second] = tasks;
  assert.equal(state.tasks.length, 15);

  const rootMoves = ["e2e4", "d2d4", "c2c4", "g1f3", "b1c3", "f2f4", "b2b3", "g2g3", "e2e3"];
  for (let index = 0; index < 9; index += 1) {
    state.active = { gameId: 1, nodeId: 0 };
    play(state, rootMoves[index], 10_000 + index, 0);
  }
  assert.deepEqual(state.active, { taskId: first.id, startedAt: 10_008 });
  assert.deepEqual(loadSelfPlay(JSON.parse(JSON.stringify(state))).active, state.active);
  const original = state.active;
  assert.throws(() => editSelfPlayTask(state, original, " ", 120_000, true, 10_500));
  assert.equal(state.active, original);
  assert.deepEqual(editSelfPlayTask(state, original, " Neue Aufgabe ", 120_000, true, 10_500), {
    taskId: first.id, startedAt: 10_500,
  });
  assert.equal(editSelfPlayTask(state, original, "Veraltete Bearbeitung", 60_000, false, 10_600), null);
  const restored = loadSelfPlay(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(restored.tasks[0], { id: first.id, text: "Neue Aufgabe", durationMs: 120_000, showBoard: true });
  assert.deepEqual(restored.active, state.active);
  assert.ok(finishSelfPlayTask(state, first.id, 11_000));

  for (let index = 0; index < 9; index += 1) {
    state.active = { gameId: 1, nodeId: 0 };
    play(state, rootMoves[index], 20_000 + index, 0);
  }
  assert.deepEqual(state.active, { taskId: second.id, startedAt: 20_008 });

  finishSelfPlayTask(state, second.id, 21_000);
  state.settings.taskPercent = 50;
  state.taskScheduleProgress = 0;
  state.active = { gameId: 1, nodeId: 0 };
  play(state, "e2e4", 30_000, 0);
  assert.equal(state.active.taskId, tasks[2].id);

  finishSelfPlayTask(state, tasks[2].id, 31_000);
  state.settings.taskPercent = 0;
  state.taskScheduleProgress = 0;
  for (let index = 0; index < 9; index += 1) {
    state.active = { gameId: 1, nodeId: 0 };
    play(state, rootMoves[index], 40_000 + index, 0);
    assert.equal(state.active.taskId, undefined);
  }

  state.settings.taskPercent = 15;
  state.taskScheduleProgress = 0;
  let shownTasks = 0;
  for (let index = 0; index < 17; index += 1) {
    state.active = { gameId: 1, nodeId: 0 };
    play(state, rootMoves[index % rootMoves.length], 50_000 + index, 0);
    if (state.active.taskId) {
      shownTasks += 1;
      if (index < 16) finishSelfPlayTask(state, state.active.taskId, 51_000 + index);
    }
  }
  assert.equal(shownTasks, 3);
});

test("capture history belongs to the displayed line, including en passant and equal exchanges", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2 }, 1000);
  for (const [nodeId, uci] of ["e2e4", "a7a6", "e4e5", "d7d5", "e5d6", "c7d6"].entries()) {
    state.active = { gameId: 1, nodeId };
    play(state, uci);
  }
  const [first, second] = state.games;
  const { history } = selfPlayLine(first, 6);
  assert.deepEqual(history[4].captures, { white: [], black: [] });
  assert.deepEqual(history[5].captures, { white: ["pawn"], black: [] });
  assert.deepEqual(history[6].captures, { white: ["pawn"], black: ["pawn"] });
  assert.deepEqual(selfPlayLine(second, 0).history[0].captures, { white: [], black: [] });
});

test("reopening at the limit resumes a played game instead of an unused starting position", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2, maxGames: 2 }, 1000);
  play(state, "e2e4");
  assert.deepEqual(state.active, { gameId: 2, nodeId: 0 });
  assert.deepEqual(startSelfPlay(state, state.settings, 2000, false, true), { gameId: 1, nodeId: 1 });
  assert.equal(state.games.length, 2);
});

test("removing a position switches games when another game is playable", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2 }, 1000);
  play(state, "e2e4");
  play(state, "d2d4");
  assert.deepEqual(state.active, { gameId: 1, nodeId: 1 });

  removeSelfPlayPosition(state, 1, 0, 1000);
  assert.equal(state.active.gameId, 2);
  removeSelfPlayPosition(state, 2, 0, 1000);
  removeSelfPlayPosition(state, 1, 1, 1000);
  assert.equal(state.active.gameId, 2);
  assert.deepEqual(selfPlayContinuations(state.games[0], 0, selfPlayLine(state.games[0], 0).history[0].position), []);
  play(state, "d7d5");
  assert.equal(state.active.gameId, 2);
});

test("lowering the target preserves games and raising it adds only one per interval", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 3, maxGames: 3, newGameEvery: 1 }, 1000);
  const active = state.active;
  startSelfPlay(state, { ...state.settings, maxGames: 2 }, 1000);
  assert.equal(state.active, active);
  play(state, "e2e4");
  assert.equal(selfPlayGameCount(state), 3);
  startSelfPlay(state, { ...state.settings, maxGames: 5 }, 1000);
  assert.equal(selfPlayGameCount(state), 3);
  play(state, "d2d4");
  assert.equal(selfPlayGameCount(state), 4);
});

test("a finished game still occupies a slot for automatic and manual additions", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2, maxGames: 2, newGameEvery: 2 }, 1000);
  for (const [nodeId, uci] of ["f2f3", "e7e5", "g2g4", "d8h4"].entries()) {
    state.active = { gameId: 1, nodeId };
    play(state, uci);
  }
  assert.equal(state.games[0].finished, true);
  assert.equal(selfPlayGameCount(state), 2);
  assert.equal(state.games.length, 2);
  play(state, "e2e4");
  assert.equal(state.games.length, 2);
  play(state, "e7e5");
  assert.equal(selfPlayGameCount(state), 2);
  startSelfPlay(state, state.settings, 2000, true);
  assert.equal(state.games.length, 2);
});

test("unplayable but unfinished games still occupy a slot at the limit", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2, maxGames: 2, newGameEvery: 1 }, 1000);
  removeSelfPlayPosition(state, 1, 0, 1000);
  play(state, "e2e4");
  assert.equal(state.games.length, 2);
  assert.equal(selfPlayGameCount(state), 2);
  removeSelfPlayPosition(state, 2, 0, 1000);
  removeSelfPlayPosition(state, 2, 1, 1000);
  assert.equal(startSelfPlay(state, state.settings, 2000), null);
  assert.equal(state.games.length, 2);
});

test("cycles through opening, middlegame and endgame and prefers the opposite color", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 4, moveInterval: 200 }, 1000);
  for (const [game, depth] of state.games.map((game, index) => [game, [0, 20, 21, 60][index]])) {
    for (let id = 1; id <= depth; id += 1) game.nodes.push({ ...game.nodes[0], parent: id - 1 });
  }
  for (const [lastDepth, gameId, nodeId] of [[0, 3, 21], [21, 4, 60], [60, 1, 0]]) {
    state.lastDepth = lastDepth;
    state.active = chooseSelfPlayTurn(state, 1000);
    assert.deepEqual(state.active, { gameId, nodeId });
  }
});
