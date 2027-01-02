import assert from "node:assert/strict";
import test from "node:test";
import { chooseSelfPlayTurn, loadSelfPlay, selfPlaySettings, startSelfPlay } from "./self-play.mjs";
import { POLICY_SETTINGS, boardProbabilities, preferOldestBranch, reviewSpacing } from "./self-play-policy.mjs";
import { trainingExample } from "./self-play-preview.mjs";

function board(id, depth, age, capturesCount = 0) {
  const nodes = Array.from({ length: depth + 1 }, (_, i) => ({
    parent: i ? i - 1 : null, uci: i ? "e2e4" : null, lastStep: i === depth ? -1 : 601 - age - depth + i,
    lastAt: 1000, terminal: false, reviews: 0, capturesCount: i === depth ? capturesCount : 0
  }));
  return { id, nodes, lastStep: 600 - age, turns: depth };
}

function position(games, settings = {}) {
  return { ...loadSelfPlay(), step: 600, games, settings: selfPlaySettings(settings) };
}

test("all advanced controls clamp, survive reload and produce deterministic, distinct examples", () => {
  const state = position([board(1, 10, 4)]);
  state.active = { gameId: 1, nodeId: 4 };
  const old = structuredClone(state);
  const counts = { active: 20, tasks: 0, elapsed: 0 };
  for (const [key, { min, max, initial }] of Object.entries(POLICY_SETTINGS)) {
    assert.equal(selfPlaySettings({ [key]: NaN })[key], initial);
    assert.equal(selfPlaySettings({ [key]: min - 10 })[key], min);
    assert.equal(selfPlaySettings({ [key]: max + 10 })[key], max);
    const example = value => trainingExample(key, Object.freeze({ ...state.settings, [key]: value }), counts, initial);
    assert.deepEqual(example(max), example(max));
    assert.notDeepEqual(example(min), example(max));
    assert.doesNotMatch(JSON.stringify(example(max)), /null|undefined|NaN/);
    delete old.settings[key];
    startSelfPlay(state, { ...state.settings, [key]: max }, 2000);
    assert.equal(loadSelfPlay(structuredClone(state)).settings[key], max);
  }
  assert.deepEqual(loadSelfPlay(old).settings, selfPlaySettings());
  assert.deepEqual(state.games, old.games);
  assert.deepEqual(state.active, old.active);
});

test("underplayed boards and material endgames have independent priorities", () => {
  const state = position([board(1, 2, 8), board(2, 24, 10)]);
  assert.equal(chooseSelfPlayTurn(state, 1000).gameId, 2);
  state.settings.exploration = 2;
  assert.equal(chooseSelfPlayTurn(state, 1000).gameId, 1);
  state.settings.exploration = 0;
  state.games.push(board(3, 32, 5, 20));
  assert.equal(chooseSelfPlayTurn(state, 1000).gameId, 3);
  state.settings.endgameWeight = 0;
  assert.equal(chooseSelfPlayTurn(state, 1000).gameId, 2);
});

test("temperature changes the distribution only among eligible boards and zero consumes no randomness", () => {
  assert.deepEqual(boardProbabilities([10, 10, 5], 0), [1, 0, 0]);
  const weights = boardProbabilities([1000000, 999999, 5], 2);
  assert.ok(weights[0] > weights[1] && weights[1] > 0 && weights[2] === 0);
  assert.ok(Math.abs(weights.reduce((a, b) => a + b) - 1) < 1e-10);
  const state = position([board(1, 10, 8), board(2, 10, 7), board(3, 70, 1),
    { ...board(4, 10, 20), finished: true }, board(5, 40, 30)]);
  state.active = { gameId: 5, nodeId: 40 };
  assert.equal(chooseSelfPlayTurn(state, 1000, undefined, () => assert.fail()).gameId, 1);
  state.settings.temperature = 8;
  assert.equal(chooseSelfPlayTurn(state, 1000, undefined, () => 0).gameId, 1);
  assert.equal(chooseSelfPlayTurn(state, 1000, undefined, () => .99).gameId, 2);
  state.settings.boardGap = 1;
  assert.equal(chooseSelfPlayTurn(state, 1000, undefined, () => .99).gameId, 3);
});

test("branch cadence agrees with the tree example, including 0 and 100 percent", () => {
  const game = board(1, 5, 2);
  game.nodes.push({ ...game.nodes[5], parent: 1 });
  const state = position([game]);
  for (let percent = 0; percent <= 100; percent += 5) {
    state.settings.oldestBranchPercent = percent;
    let oldest = 0;
    for (let i = 0; i < 20; i++) {
      game.turns = i;
      const tip = chooseSelfPlayTurn(state, 1000).nodeId;
      assert.equal(tip, preferOldestBranch(i, percent) ? 6 : 5);
      if (tip === 6) oldest++;
    }
    assert.equal(oldest, percent / 5);
  }
});

test("the error and tactical bonuses change due reviews independently of board temperature", () => {
  const state = position([board(1, 9, 15, 1)], { temperature: 8 });
  state.reviewProgress = 99;
  const pick = () => chooseSelfPlayTurn(state, 1000, (_, id) => id === 6 ? 65 : 100, () => assert.fail()).nodeId;
  assert.equal(pick(), 6);
  state.settings.tacticalWeight = 4;
  assert.equal(pick(), 8);
  state.settings.mistakeWeight = 3;
  assert.equal(pick(), 6);
  state.settings.mistakeWeight = 0;
  assert.equal(pick(), 8);
});

test("the earlier of elapsed time and other moves triggers eligibility, with bounded growth", () => {
  const game = board(1, 7, 9);
  const state = position([game], { reviewMoves: 10, reviewMinutes: 5 });
  state.reviewProgress = 99;
  const pick = ms => chooseSelfPlayTurn(state, 1000 + ms).nodeId;
  assert.equal(pick(299999), 7);
  assert.equal(pick(300000), 6);
  state.settings.reviewMoves = 9;
  assert.equal(pick(0), 6);
  game.nodes[6].reviews = 1;
  assert.equal(pick(0), 7);
  state.settings.reviewGrowth = 1;
  assert.equal(pick(0), 6);
  state.settings.reviewGrowth = 3;
  assert.equal(reviewSpacing(state.settings, 50, 0), 32);
  assert.equal(reviewSpacing(state.settings, 1, 1), 1.5);
});
