const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");
const { test } = require("node:test");

const source = readFileSync(join(__dirname, "round-guard.js"), "utf8");

function loadGuard(url) {
  const document = { body: null, querySelector: () => null };
  let onMutation;
  const context = {
    location: new URL(url, "https://lichess.org"),
    document,
    MutationObserver: class {
      constructor(callback) {
        onMutation = callback;
      }
      observe() {}
      disconnect() {
        onMutation = undefined;
      }
    }
  };
  runInNewContext(source, context);
  return {
    context,
    setPlaying(playing) {
      document.body = { classList: { contains: name => name === "playing" && playing } };
      onMutation?.();
    }
  };
}

test("regular and custom analysis can start before the document body exists", () => {
  for (const url of ["/analysis", "/analysis?lfs-bot-analysis=local-game", "/analysis/standard"]) {
    const { context } = loadGuard(url);
    assert.equal(context.LichessFigurensetsWhenAllowed, undefined, url);
  }
});

test("possible game pages keep scripts queued while the player is in a live game", () => {
  const { context, setPlaying } = loadGuard("/AbCd1234");
  let starts = 0;
  context.LichessFigurensetsWhenAllowed(() => starts++);
  setPlaying(true);
  assert.equal(starts, 0);
  setPlaying(false);
  assert.equal(starts, 1);
  assert.equal(context.LichessFigurensetsWhenAllowed, undefined);
});
