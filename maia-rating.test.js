const test = require("node:test");
const assert = require("node:assert/strict");
const { createState, normalizeState, profileForVariant, recordResult, setPlayerRating } = require("./maia-rating.js");

test("Maia ratings begin at a slightly weaker continuous target", () => {
  const state = createState(1500);
  const profile = profileForVariant(state, "standard");
  assert.equal(profile.playerRating, 1500);
  assert.equal(profile.botRating, 1420);
  assert.deepEqual(profile.history[0], { game: 0, playerRating: 1500, botRating: 1420, event: "start" });
});

test("results adjust both saved ratings and append graph points", () => {
  const initial = createState(1500);
  const win = recordResult(initial, "win", "standard");
  const standard = profileForVariant(win, "standard");
  assert.ok(standard.playerRating > profileForVariant(initial, "standard").playerRating);
  assert.equal(standard.botRating, standard.playerRating - 80);
  assert.equal(standard.games, 1);
  assert.equal(standard.results[0].variant, "standard");
  assert.equal(standard.history.at(-1).playerRating, standard.playerRating);
  assert.equal(profileForVariant(win, "chess960").games, 0);

  const loss = recordResult(initial, "loss", "chess960");
  const chess960 = profileForVariant(loss, "chess960");
  assert.ok(chess960.playerRating < profileForVariant(initial, "chess960").playerRating);
  assert.equal(chess960.botRating, chess960.playerRating - 80);
  assert.equal(profileForVariant(loss, "standard").games, 0);
});

test("rating controls are clamped and invalid stored data is normalized", () => {
  const adjusted = setPlayerRating(createState(1500), 4000, "chess960");
  assert.equal(profileForVariant(adjusted, "chess960").playerRating, 2600);
  assert.equal(profileForVariant(adjusted, "chess960").botRating, 2520);
  assert.equal(profileForVariant(adjusted, "standard").playerRating, 1500);
  assert.equal(profileForVariant(normalizeState({ playerRating: 0 }), "standard").playerRating, 600);
});

test("unsupported results are rejected without changing the input state", () => {
  const state = createState(1500);
  assert.throws(() => recordResult(state, "aborted"), /Result must be/);
  assert.equal(profileForVariant(state, "standard").games, 0);
});
