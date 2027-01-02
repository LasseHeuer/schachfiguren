import assert from "node:assert/strict";
import test from "node:test";
import { turnClock, clockText } from "./self-play-clock.mjs";
import { createSelfPlayLineReader, readSelfPlayUpdate } from "./self-play.mjs";
import { timeoutSelfPlayGame, selectSelfPlayVariant, addSelfPlayTask, chooseSelfPlayTurn, editSelfPlayTask, finishSelfPlayTask, loadSelfPlay, playSelfPlayMove, removeSelfPlayPosition, resignSelfPlayGame, drawSelfPlayGame, selfPlayContinuations, selfPlayGameCount, selfPlayLine, selfPlaySettings, startSelfPlay as startMixedSelfPlay } from "./self-play.mjs";

// These scheduler fixtures replay historical standard-chess collections.
function startSelfPlay(state, settings, now, resume) {
  const fresh = state.games.length === 0;
  const active = startMixedSelfPlay(state, settings, now, resume);
  if (fresh) {
    for (const game of state.games) {
      delete game.awaitingVariant;
      delete game.fen;
    }
  }
  return active;
}

function play(state, uci, now = 1000, nodeId = state.active.nodeId) {
  return playSelfPlayMove(state, state.active.gameId, nodeId, uci, now);
}

test("cached lines extend without changing the displayed position and reject changed ancestors", () => {
  const state = loadSelfPlay(), read = createSelfPlayLineReader();
  startSelfPlay(state, { maxGames: 1 }, 0);
  const game = state.games[0];
  for (const [i, move] of ["e2e4", "d7d5", "e4d5", "d8d5"].entries()) {
    const before = read(game, i);
    playSelfPlayMove(state, 1, i, move, i + 1, read);
    assert.deepEqual(before, selfPlayLine(game, i));
    const extended = read(structuredClone(game), i + 1);
    assert.equal(extended.history[0], before.history[0]);
    assert.deepEqual(extended, selfPlayLine(game, i + 1));
    assert.equal(read(structuredClone(game), i + 1), extended);
  }
  const changed = structuredClone(game);
  changed.nodes[1].uci = "a2a3";
  assert.throws(() => read(changed, 4), /ungültigen Zug/);
  assert.deepEqual(read(changed, 2), selfPlayLine(changed, 2));
  assert.deepEqual(read(game, 2), selfPlayLine(game, 2));
});

test("a move checks the saved revision under lock and isolates uncommitted changes", async () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2 }, 0);
  const original = structuredClone(state), calls = [];
  const stored = { localSelfPlay: original, localSelfPlayRevision: "same" };
  const storage = { get: async key => { calls.push(key); return { [key]: structuredClone(stored[key]) }; } };
  const update = await readSelfPlayUpdate(storage, "localSelfPlay", state, "same");
  assert.deepEqual(calls, ["localSelfPlayRevision"]);
  assert.equal(update.games[1], state.games[1]);
  play(update, "e2e4");
  assert.deepEqual(state, original);
  stored.localSelfPlay = update;
  stored.localSelfPlayRevision = "other tab";
  const next = await readSelfPlayUpdate(storage, "localSelfPlay", state, "same");
  assert.deepEqual(next, update);
  assert.equal(calls.at(-1), "localSelfPlay");
  delete stored.localSelfPlayRevision;
  assert.deepEqual(await readSelfPlayUpdate(storage, "localSelfPlay", state, "same"), update);
});

test("a game clock spends only visible time and adds one increment for the mover", () => {
  const state = loadSelfPlay();
  startMixedSelfPlay(state, { poolSize: 2, newGameEvery: 0 }, 0);
  selectSelfPlayVariant(state, 1, "standard", { initialMs: 180_000, incrementMs: 2000 });
  const a = state.games[0].clock;
  let now = 0;
  const white = turnClock(a, "white", () => now);
  now = 5000; // Opening animation
  assert.equal(white.read(), 180_000);
  white.start();
  now += 4580;
  white.start();
  assert.equal(white.pause(), 175_420);
  now += 120_000; // Hidden tab
  assert.equal(white.pause(), 175_420);
  white.start();
  now += 420;
  white.pause();
  play(state, "e2e4", now);
  assert.deepEqual([a.white, a.black], [177_000, 180_000]);
  selectSelfPlayVariant(state, 2, "deploymentchess", { initialMs: 30_000, incrementMs: 1000 });
  play(state, "K@e1", now += 10_000);
  assert.equal(state.games[1].clock.white, 31_000);
  assert.equal(state.active.gameId, 1);
  const resumed = loadSelfPlay(structuredClone(state));
  const black = turnClock(resumed.games[0].clock, "black", () => now);
  black.start();
  now += 8000;
  black.pause();
  play(resumed, "e7e5", now);
  assert.deepEqual(resumed.games.map(({ clock }) => [clock.white, clock.black]), [[177_000, 174_000], [31_000, 30_000]]);
});

test("zero on a clock takes precedence over a late move and never adds increment", () => {
  const state = loadSelfPlay();
  startMixedSelfPlay(state, { poolSize: 2, newGameEvery: 0 }, 0);
  selectSelfPlayVariant(state, 1, "standard", { initialMs: 1000, incrementMs: 2000 });
  const first = state.games[0];
  assert.throws(() => timeoutSelfPlayGame(state, 1, 0, 0), /noch nicht/);
  let now = 0;
  const timer = turnClock(first.clock, "white", () => now);
  timer.start();
  now += 1300;
  assert.equal(timer.pause(), 0);
  play(state, "e2e4", now);
  assert.deepEqual(state.lastResult, { gameId: 1, winner: "black", reason: "outoftime" });
  assert.equal(first.clock.white, 0);
  assert.equal(first.nodes.length, 1);
  assert.equal(first.finalNode, 0);
  assert.ok(first.finished);
  assert.equal(state.active.gameId, 2);
  assert.throws(() => timeoutSelfPlayGame(state, 1, 0, now));
  selectSelfPlayVariant(state, 2, "chess960", { initialMs: 5000, incrementMs: 0 });
  state.games[1].clock.white = 0;
  timeoutSelfPlayGame(state, 2, 0, now);
  assert.equal(state.active, null);
  assert.ok(loadSelfPlay(structuredClone(state)).games.every(game => game.finished));
});

test("the picker accepts untimed games, rejects invalid budgets and formats tenths near zero", () => {
  const state = loadSelfPlay();
  startMixedSelfPlay(state, { poolSize: 2 }, 0);
  for (const [initialMs, incrementMs] of [[0, 0], [3000, -1], [1e9, 0], [NaN, 0]]) {
    assert.throws(() => selectSelfPlayVariant(state, 1, "standard", { initialMs, incrementMs }));
    assert.ok(state.games[0].awaitingVariant);
  }
  selectSelfPlayVariant(state, 1, "standard");
  assert.equal(state.games[0].clock, undefined);
  play(state, "e2e4");
  selectSelfPlayVariant(state, 2, "chess960", { initialMs: 123000, incrementMs: 4000 });
  state.games[1].clock.black = -1;
  assert.throws(() => loadSelfPlay(state));
  assert.deepEqual([60_000, 10_000, 9850, 1, 0].map(clockText), ["01:00", "00:10", "00:09,9", "00:00,1", "00:00,0"]);
});

test("starts with ten games and spaces out recently played games", () => {
  const state = loadSelfPlay();
  assert.equal(state.settings.poolSize, 10);
  startSelfPlay(state, {}, 1000);
  assert.equal(state.games.length, 10);
  assert.equal(state.settings.maxGames, 90);
  const recent = [];
  for (let i = 0; i < 20; i++) {
    const id = state.active.gameId;
    assert.ok(!recent.slice(-4).includes(id));
    recent.push(id);
    const game = state.games[id - 1];
    play(state, ["e2e4", "e7e5", "g1f3", "b8c6"][game.nodes.length - 1]);
  }
});

test("allows manual branching without replacing its existing line", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 3 }, 1000);
  for (const uci of ["e2e4", "e7e5", "g1f3"]) {
    state.active = { gameId: 1, nodeId: state.games[0].nodes.length - 1 };
    play(state, uci);
  }
  assert.equal(chooseSelfPlayTurn({ ...state, games: [state.games[0]], step: 10 }, 1000).nodeId, 3);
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
  reloaded.active = { gameId: 1, nodeId: 0 };
  assert.deepEqual(startSelfPlay(reloaded, reloaded.settings, 2000, true), { gameId: 1, nodeId: 0 });
});

const opening = "e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7 f1e1 b7b5 a4b3 d7d6 c2c3 e8g8 h2h3 c6b8 d2d4 b8d7 b1d2".split(" ");

test("reviews become due midgame, survive reload and cannot build up into a burst", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { maxGames: 1, reviewPercent: 40 }, 1000);
  for (const [index, move] of opening.slice(0, 15).entries()) {
    assert.equal(state.active.nodeId, index);
    play(state, move);
  }
  assert.equal(state.active.nodeId, 6);
  assert.equal(state.reviewProgress, 99);
  const saved = loadSelfPlay(structuredClone(state));
  const copy = structuredClone(saved);
  assert.deepEqual(startSelfPlay(saved, saved.settings, 61000, true), { gameId: 1, nodeId: 6 });
  assert.deepEqual(saved, copy);
  play(saved, opening[6], 61000);
  assert.equal(saved.games[0].nodes.length, 16);
  assert.equal(saved.games[0].nodes[6].reviews, 1);
  assert.equal(saved.active.nodeId, 15);
  assert.equal(saved.reviewProgress, 39);
  assert.equal(chooseSelfPlayTurn(saved, 9999999).nodeId, 15);
  assert.throws(() => loadSelfPlay({ ...saved, reviewProgress: 100 }), /nicht gelesen/);
});

test("difficult decisions outrank routine moves, excluding removed positions and archived games", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { maxGames: 1, reviewPercent: 0 }, 1000);
  opening.forEach(move => play(state, move));
  state.settings.reviewPercent = 20;
  state.reviewProgress = 80;
  const accuracy = (game, id) => id === 3 ? 5 : 99;
  assert.equal(chooseSelfPlayTurn(state, 1000, accuracy).nodeId, 3);
  assert.ok(chooseSelfPlayTurn(state, 1000).nodeId >= 6);
  state.games[0].nodes[3].excluded = true;
  assert.notEqual(chooseSelfPlayTurn(state, 1000, accuracy).nodeId, 3);
  state.games[0].finished = true;
  assert.equal(chooseSelfPlayTurn(state, 1000, accuracy), null);
});

test("successful decisions get longer intervals and time can unlock a review independently of moves", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { maxGames: 1, reviewPercent: 0 }, 1000);
  opening.slice(0, 7).forEach(move => play(state, move));
  state.games[0].nodes[6].reviews = 1;
  state.settings.reviewPercent = 25;
  state.reviewProgress = 75;
  assert.equal(chooseSelfPlayTurn(state, 1000 + 30 * 60000 - 1).nodeId, 7);
  assert.equal(chooseSelfPlayTurn(state, 1000 + 30 * 60000).nodeId, 6);
  assert.equal(chooseSelfPlayTurn(state, 1000 + 20 * 60000, (_, id) => id === 6 ? 0 : 100).nodeId, 6);
  assert.equal(chooseSelfPlayTurn({ ...state, step: 7 + 16 }, 1000).nodeId, 6);
  state.settings.reviewPercent = 0;
  assert.equal(chooseSelfPlayTurn(state, 1000 + 40 * 60000).nodeId, 7);
});

test("an old collection resumes pending branches, task clocks and pending replacements without writes to its trees", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2, maxGames: 2, newGameEvery: 1 }, 1000);
  addSelfPlayTask(state, "Zählen", 5000);
  play(state, "e2e4");
  const old = structuredClone(state);
  delete old.settings.reviewPercent;
  delete old.reviewProgress;
  old.games[1].finished = true;
  old.reviewPending = true;
  old.replacements = 0;
  old.active = { gameId: 1, nodeId: 0 };
  for (const active of [old.active, { taskId: 1, startedAt: 1234 }]) {
    const source = structuredClone({ ...old, active });
    const resumed = loadSelfPlay(source);
    assert.deepEqual(startSelfPlay(resumed, resumed.settings, 5555, true), active);
    assert.equal(resumed.settings.reviewPercent, 15);
    assert.deepEqual(resumed.games, old.games);
    assert.equal(resumed.replacements, 0);
    assert.equal(resumed.step, old.step);
    assert.deepEqual(resumed.tasks, old.tasks);
    assert.deepEqual(source, { ...old, active });
  }
});

test("the scheduler revisits short side lines without erasing deeper continuations", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { maxGames: 1, reviewPercent: 0 }, 1000);
  play(state, "d2d4");
  play(state, "e2e4", 1000, 0);
  play(state, "e7e5", 1000, 2);
  assert.equal(state.active.nodeId, 1);
  play(state, "d7d5");
  assert.deepEqual(selfPlayLine(state.games[0], 3).moves.map(move => move.san), ["e4", "e5"]);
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
  assert.equal(selfPlayGameCount(state), 1);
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

test("settings clamp invalid values and reopening preserves the existing trees", () => {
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
  assert.deepEqual(startSelfPlay(state, settings, 1000), { gameId: 2, nodeId: 0 });
  assert.equal(state.games[0].nodes[1].uci, "e2e4");
  assert.throws(() => loadSelfPlay({ ...state, version: 2 }), /nicht gelesen/);
  assert.throws(() => loadSelfPlay({ ...state, active: { gameId: 3, nodeId: 2 } }), /nicht gelesen/);
});

test("elapsed intervals and a reload do not add games without a retirement", () => {
  let state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2, newGameEvery: 1 }, 1000);
  play(state, "e2e4");
  state = loadSelfPlay(JSON.parse(JSON.stringify(state)));
  play(state, "d2d4");
  assert.equal(state.games.length, 2);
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

test("clamps the pool limit and permits disabling automatic additions", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 99, maxGames: 100, newGameEvery: 1 }, 1000);
  play(state, "e2e4");
  assert.equal(state.games.length, 99);
  play(state, "d2d4");
  assert.equal(state.games.length, 99);
  const active = state.active;
  startSelfPlay(state, { poolSize: 120, maxGames: 100, newGameEvery: 1 }, 1000, true);
  assert.equal(state.settings.poolSize, 100);
  assert.equal(state.games.length, 99);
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
  assert.equal(first.nodes[6].capturesCount, 2);
  const { history } = selfPlayLine(first, 6);
  assert.deepEqual(history[4].captures, { white: [], black: [] });
  assert.deepEqual(history[5].captures, { white: ["pawn"], black: [] });
  assert.deepEqual(history[6].captures, { white: ["pawn"], black: ["pawn"] });
  assert.deepEqual(selfPlayLine(second, 0).history[0].captures, { white: [], black: [] });
});

test("reopening at the limit preserves the exact saved turn even at the starting position", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2, maxGames: 2 }, 1000);
  play(state, "e2e4");
  assert.deepEqual(state.active, { gameId: 2, nodeId: 0 });
  assert.deepEqual(startSelfPlay(state, state.settings, 2000, true), { gameId: 2, nodeId: 0 });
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

test("changing the target preserves all existing games", () => {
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
  assert.equal(selfPlayGameCount(state), 3);
});

test("retirement replaces one game and leaves the archived tree intact", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2, maxGames: 2, newGameEvery: 2 }, 1000);
  const oldGame = state.games[0];
  for (const [nodeId, uci] of ["f2f3", "e7e5", "g2g4", "d8h4"].entries()) {
    state.active = { gameId: 1, nodeId };
    play(state, uci);
  }
  assert.equal(oldGame.finished, true);
  assert.equal(selfPlayGameCount(state), 2);
  assert.equal(state.games.length, 3);
  assert.equal(state.games[2].awaitingVariant, true);
  assert.equal(selfPlayLine(oldGame, 4).winner, "black");
  state.active = { gameId: 3, nodeId: 0 };
  selectSelfPlayVariant(state, 3, "deploymentchess");
  play(state, "K@e1");
  const saved = loadSelfPlay(JSON.parse(JSON.stringify(state)));
  assert.equal(selfPlayLine(saved.games[2], 1).history.at(-1).position.board.kingOf("white"), 4);
  assert.equal(saved.games.length, 3);
});

test("deployment replay retains both reserves and target squares at every ply", () => {
  const state = loadSelfPlay();
  startMixedSelfPlay(state, { poolSize: 2 }, 1000);
  selectSelfPlayVariant(state, 1, "deploymentchess");
  for (const [nodeId, move] of ["K@e1", "K@e8", "P@d2"].entries()) {
    state.active = { gameId: 1, nodeId };
    play(state, move);
  }
  const { history } = selfPlayLine(state.games[0], 3);
  assert.deepEqual(history.map(({ position: { pockets }, lastMove }) => [
    pockets.white.king, pockets.black.king, pockets.white.pawn, lastMove?.to
  ]), [[1, 1, 8, undefined], [0, 1, 8, 4], [0, 0, 8, 60], [0, 0, 7, 11]]);
});

test("each new slot waits for an explicit, persistent choice on its first turn", () => {
  const state = loadSelfPlay();
  startMixedSelfPlay(state, { poolSize: 4 }, 1000);
  assert.ok(state.games.every(game => game.awaitingVariant && !game.variant));
  assert.equal(selectSelfPlayVariant(state, 2, "standard"), null);
  assert.equal(selectSelfPlayVariant(state, 1, "unknown"), null);
  assert.throws(() => play(state, "e2e4"), /Schachvariante/);
  for (const [index, variant] of ["standard", "chess960", "deploymentchess", "chess960"].entries()) {
    const id = index + 1;
    state.active = { gameId: id, nodeId: 0 };
    assert.deepEqual(selectSelfPlayVariant(state, id, variant), state.active);
    assert.equal(selectSelfPlayVariant(state, id, "standard"), null);
    const game = loadSelfPlay(structuredClone(state)).games[index];
    assert.equal(game.variant, variant);
    assert.equal(game.fen, state.games[index].fen);
    assert.equal(selfPlayLine(game, 0).history[0].position.board.occupied.size(), variant === "deploymentchess" ? 0 : 32);
  }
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

test("late boards stay familiar while waiting boards catch up", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 4 }, 1000);
  for (const [index, game] of state.games.entries()) {
    for (let id = 1; id <= [8, 24, 61, 60][index]; id++) game.nodes.push({ ...game.nodes[0], parent: id - 1 });
  }
  state.lastDepth = 60;
  const sequence = [];
  for (state.step = 100; state.step < 110; state.step++) {
    state.active = chooseSelfPlayTurn(state, 1000);
    sequence.push(state.active.gameId);
    state.games[state.active.gameId - 1].lastStep = state.step;
  }
  for (let i = 0; i < sequence.length; i++) {
    assert.ok(!sequence.slice(Math.max(0, i - 2), i).includes(sequence[i]));
  }
  assert.deepEqual(new Set(sequence), new Set([1, 2, 3, 4]));
});

test("mate archives the entire game even with a surviving side line", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2, newGameEvery: 0 }, 1000);
  play(state, "e2e4");
  for (const [nodeId, move] of [[0, "f2f3"], [2, "e7e5"], [3, "g2g4"], [4, "d8h4"]]) {
    state.active = { gameId: 1, nodeId };
    play(state, move);
  }
  assert.equal(state.games[0].finished, true);
  assert.equal(selfPlayLine(state.games[0], 1).moves[0].san, "e4");
  assert.equal(state.active.gameId, 2);
});

test("a material endgame can outrank a longer middlegame", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2 }, 1000);
  state.active = null;
  for (const game of state.games) {
    for (let id = 1; id <= game.id * 24; id++) game.nodes.push({ ...game.nodes[0], parent: id - 1 });
  }
  assert.equal(chooseSelfPlayTurn(state, 1000).gameId, 2);
  state.games[0].nodes.at(-1).capturesCount = 20;
  assert.equal(chooseSelfPlayTurn(state, 1000).gameId, 1);
});

test("an agreed draw finishes the displayed Self Play line without playing a move", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2 }, 1000);
  play(state, "e2e4");
  play(state, "d2d4");
  const game = state.games[0];
  const played = structuredClone(game.played);
  assert.throws(() => drawSelfPlayGame(state, 2, 1, 1500));
  assert.equal(drawSelfPlayGame(state, 1, 1, 2000), true);
  assert.deepEqual(state.lastResult, { gameId: 1, winner: null, reason: "draw" });
  assert.equal(game.finished, true);
  assert.equal(game.finishedAt, 2000);
  assert.equal(game.finalNode, 1);
  assert.deepEqual(game.played, played);
  assert.notEqual(state.active.gameId, 1);
  const resumed = loadSelfPlay(structuredClone(state));
  assert.deepEqual(resumed.lastResult, state.lastResult);
  assert.throws(() => drawSelfPlayGame(resumed, 1, 1, 2100));
  const gameId = resumed.active.gameId;
  drawSelfPlayGame(resumed, gameId, 0, 2500);
  assert.deepEqual(resumed.lastResult, { gameId, winner: null, reason: "draw" });
  assert.equal(resumed.games[gameId - 1].finalNode, 0);
});

test("resignation finishes only the active game and awards the opponent of the displayed turn", () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { poolSize: 2 }, 1000);
  play(state, "e2e4");
  play(state, "d2d4");
  assert.throws(() => resignSelfPlayGame(state, 2, 1, 1500));
  resignSelfPlayGame(state, 1, 1, 2000);
  assert.deepEqual(state.lastResult, { gameId: 1, winner: "white", reason: "resign" });
  assert.equal(state.games[0].finished, true);
  assert.equal(state.games[0].nodes.length, 2);
  assert.notEqual(state.active.gameId, 1);
  assert.throws(() => resignSelfPlayGame(state, 1, 1, 2500));
  const resumed = loadSelfPlay(structuredClone(state));
  const { gameId } = resumed.active;
  resignSelfPlayGame(resumed, gameId, 0, 3000);
  assert.deepEqual(resumed.lastResult, { gameId, winner: "black", reason: "resign" });
});

import { analyzeGame, finishedGame } from "./self-play-analysis.mjs";
test("statistics recover the dated mating line and score both colors", async () => {
  const state = loadSelfPlay();
  startSelfPlay(state, {}, 1);
  for (const [nodeId, move] of ["f2f3", "e7e5", "g2g4", "d8h4"].entries()) {
    state.active = { gameId: 1, nodeId };
    play(state, move, 100 + nodeId);
  }
  const game = state.games[0];
  const info = finishedGame(game);
  assert.equal(info.engine, "Stockfish 19");
  assert.equal(finishedGame({ ...game, variant: "chess960" }).engine, "Fairy-Stockfish");
  assert.equal(info.finalNode, 4);
  assert.equal(info.date, 103);
  delete game.finishedAt;
  delete game.finalNode;
  assert.deepEqual(finishedGame(game), info);
  const scores = [0, 0, 0, 1000];
  const record = await analyzeGame(game, async () => ({ score: scores.shift(), unit: "cp" }));
  assert.equal(record.white.moves.length, 2);
  assert.equal(record.black.phases.opening, 100);
  assert.ok(record.white.accuracy < 50);
  assert.equal(record.black.phases.endgame, undefined);
});

import { analyzePlayed } from "./self-play-analysis.mjs";
import { dailyAccuracy, playedMoves } from "./self-play-days.mjs";

test("daily statistics retain repeated and branching moves across midnight while playing", async () => {
  const state = loadSelfPlay();
  startSelfPlay(state, {}, 1);
  const game = state.games[0];
  const midnight = new Date(2026, 11, 17).getTime();
  let calls = 0;
  const search = async () => ({ score: ++calls * 50, unit: "cp" });
  let saved;
  for (const [i, [nodeId, move]] of [[0, "e2e4"], [1, "e7e5"], [0, "d2d4"], [0, "e2e4"]].entries()) {
    state.active = { gameId: 1, nodeId };
    play(state, move, midnight + i - 1);
    saved = await analyzePlayed(game, playedMoves(game), search, saved);
  }
  assert.equal(calls, 4);
  const days = dailyAccuracy([{ id: 1, ...saved }]);
  assert.deepEqual(days.map(day => day.moves.length), [1, 3]);
  assert.equal(days[1].moves.filter(move => move.color === "black").length, 1);
  assert.equal(days[0].accuracy, days[1].moves[2].accuracy);
  assert.equal(days[1].accuracy, days[1].moves.reduce((n, m) => n + m.accuracy, 0) / 3);
});
