const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");

const script = readFileSync(require.resolve("./current-games-main.js"), "utf8");

test("replaces finished games in place and initializes new live boards", async () => {
  const games = [];
  const main = { querySelectorAll: () => games };
  const makeGame = (id, finished = false) => ({
    dataset: { live: id },
    querySelector: () => finished ? {} : null,
    parentElement: main,
    replaceWith(replacement) { games[games.indexOf(this)] = replacement; }
  });
  const ongoing = makeGame("aaaaaaaa");
  const firstFinished = makeGame("bbbbbbbb", true);
  const secondFinished = makeGame("cccccccc", true);
  const firstNew = makeGame("dddddddd");
  const secondNew = makeGame("eeeeeeee");
  games.push(firstFinished, ongoing, secondFinished);

  const initializations = [];
  let scheduled;
  let fresh = [makeGame("aaaaaaaa"), firstFinished, firstNew];
  runInNewContext(script, {
    window: {
      location: { pathname: "/games", href: "https://lichess.org/games" },
      lichess: { initializeDom: container => initializations.push(container) },
      setTimeout: callback => { scheduled = callback; }
    },
    document: {
      querySelector: () => main,
      documentElement: { hasAttribute: () => false }
    },
    fetch: async () => ({ ok: true, text: async () => "fresh HTML" }),
    DOMParser: class {
      parseFromString() { return { querySelectorAll: () => fresh }; }
    }
  });

  await scheduled();
  assert.deepEqual(games, [firstNew, ongoing, secondFinished]);
  assert.deepEqual(initializations, [main]);

  fresh = [firstNew, secondNew];
  await scheduled();
  assert.deepEqual(games, [firstNew, ongoing, secondNew]);
  assert.deepEqual(initializations, [main, main]);
});
