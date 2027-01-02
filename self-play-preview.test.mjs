import assert from "node:assert/strict";
import test from "node:test";
import { exampleTurns, trainingExample } from "./self-play-preview.mjs";
import { createSelfPlayFeedback } from "./self-play-feedback.mjs";
import { selfPlaySettings, loadSelfPlay, startSelfPlay, selectSelfPlayVariant, playSelfPlayMove } from "./self-play.mjs";

test("the sample shows all available review and task rates using the real scheduler", () => {
  for (const [key, type, max] of [["reviewPercent", "review", 40], ["taskPercent", "task", 50]]) {
    for (let percent = 0; percent <= max; percent++) {
      const turns = exampleTurns(key, percent);
      assert.equal(turns.length, 20);
      assert.equal(turns.filter(t => t[type]).length, Math.floor(20 * percent / 100));
      assert.ok(turns.every((t, i) => !t[type] || !turns[i - 1]?.[type]));
      assert.deepEqual(exampleTurns(key, percent), turns);
    }
  }
});

test("preview respects occupied slots, refill delays and disabled settings without modifying a save", () => {
  const values = Object.freeze(selfPlaySettings({ maxGames: 8, newGameEvery: 20 }));
  const counts = Object.freeze({ active: 8, elapsed: 3, tasks: 0 });
  const preview = (key, value, overrides) => trainingExample(key, { ...values, [key]: value }, { ...counts, ...overrides });
  assert.equal(preview("newGameEvery", 20).delay, 16);
  assert.equal(preview("newGameEvery", 1).delay, 0);
  assert.equal(preview("newGameEvery", 0).delay, null);
  assert.equal(preview("newGameEvery", 20, { active: 1 }).delay, 0);
  assert.equal(preview("newGameEvery", 20, { active: 9 }).delay, null);
  assert.match(preview("maxGames", 5).text, /4 Abschlüssen/);
  assert.match(preview("sessionMinutes", 12).text, /Timer aus.*12 Minuten/);
  assert.doesNotMatch(preview("sessionMinutes", 12).text, /undefined/);
  assert.match(preview("taskPercent", 20).text, /noch keine Aufgaben/);
  assert.match(preview("reviewPercent", 0).text, /aus/);
});

test("analysis uses the most recent attempt at the parent, with a matching event and variant", async () => {
  const state = loadSelfPlay();
  startSelfPlay(state, { maxGames: 1 }, 0);
  selectSelfPlayVariant(state, 1, "standard");
  playSelfPlayMove(state, 1, 0, "e2e4", 100);
  playSelfPlayMove(state, 1, 1, "e7e5", 200);
  const game = state.games[0];
  const row = { variant: "standard", engine: "Stockfish 19", id: 1, moves: [
    { ...game.played[0], accuracy: 80 }, { ...game.played[1], accuracy: 20 },
  ] };
  let reads = 0;
  const feedback = createSelfPlayFeedback(key => {
    reads++;
    assert.equal(key, "moves:100:1");
    return row;
  });
  const old = structuredClone(state);
  await feedback.refresh(game);
  assert.equal(feedback.accuracy(game, 1), 20);
  assert.equal(feedback.accuracy(game, 2), undefined);
  await feedback.refresh(game);
  assert.equal(reads, 1);
  assert.deepEqual(state, old);
  playSelfPlayMove(state, 1, 1, "c7c5", 300);
  assert.equal(feedback.accuracy(game, 1), undefined);
  row.moves.push({ ...game.played[2], accuracy: 99 });
  row.variant = "chess960";
  await feedback.refresh(game);
  assert.equal(feedback.accuracy(game, 1), undefined);
  row.variant = "standard";
  row.moves[2].nodeId = 2;
  await feedback.refresh(game);
  assert.equal(feedback.accuracy(game, 1), undefined);
  row.moves[2].nodeId = game.played[2].nodeId;
  await feedback.refresh(game);
  assert.equal(feedback.accuracy(game, 1), 99);
});
