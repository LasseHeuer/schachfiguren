const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");

function fixture() {
  const observers = new Set(), notifications = [], animations = [];
  const document = { addEventListener() {}, dispatchEvent(event) { notifications.push(event.detail); } };
  const context = {
    document, performance, console,
    CustomEvent: class { constructor(type, { detail }) { this.detail = detail; } },
    getComputedStyle: () => ({ transform: "translate(0px,600px)" }),
    MutationObserver: class {
      constructor(callback) { this.callback = callback; }
      observe(target, options) { this.options = options; observers.add(this); }
      disconnect() { observers.delete(this); }
    }
  };
  runInNewContext(readFileSync(join(__dirname, "move-animation.js"), "utf8"), context);
  const api = context.LichessMoveAnimation;
  const settings = { enabled: true, moveAnimationDuration: 250, moveAnimationCurve: [0.2, 0, 0.6, -90] };
  api.update(settings);
  const board = {
    isConnected: true, localName: "cg-board", closest: () => null, querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 800 })
  };
  const piece = {
    localName: "piece", parentElement: board, isConnected: true, dataset: { key: "a4" },
    closest(selector) { return selector === "cg-board" ? this.parentElement : null; },
    getAttribute: () => null, classList: new Set(),
    getBoundingClientRect: () => ({ left: 0, top: 600 }),
    animate() {
      let finish, abort;
      const animation = {
        finished: new Promise((resolve, reject) => { finish = resolve; abort = reject; }),
        playState: "running",
        finish() { this.playState = "finished"; finish(); },
        cancel() { this.playState = "idle"; abort({ name: "AbortError" }); }
      };
      animations.push(animation);
      return animation;
    }
  };
  piece.classList.contains = name => piece.classList.has(name);
  const emit = (type, record) => {
    for (const observer of [...observers]) if (observer.options[type]) observer.callback([record]);
  };
  const setMove = key => {
    const oldValue = [...piece.classList].join(" ");
    if (key) {
      piece.dataset.key = key;
      piece.classList.add("anim");
    } else piece.classList.delete("anim");
    emit("attributes", { target: piece, attributeName: oldValue && key ? "data-key" : "class", oldValue });
    return animations.at(-1);
  };
  const removed = () => emit("childList", { removedNodes: [board] });
  return { api, board, piece, notifications, setMove, removed, observers, settings };
}

test("board removal releases both running moves and moves holding their final frame", async () => {
  for (const finished of [false, true]) {
    const { api, board, piece, notifications, setMove, removed, observers } = fixture();
    const animation = setMove("a4");
    if (finished) animation.finish();
    await Promise.resolve();
    removed(); // Moving a connected board within the page must keep its animation.
    assert.equal(api.getDestinationKey(piece), "a4");
    piece.isConnected = board.isConnected = false;
    removed();
    await Promise.resolve();
    assert.equal(api.getDestinationKey(piece), null);
    assert.equal(animation.playState, "idle");
    assert.equal(observers.size, 1, "the removal observer is no longer needed");
    assert.deepEqual(notifications, [board]);
  }
});

test("an interrupted move cannot cancel or invalidate the replacement", async () => {
  const { api, piece, notifications, setMove } = fixture();
  const first = setMove("a4");
  const second = setMove("a5");
  await Promise.resolve();
  assert.equal(first.playState, "idle");
  assert.equal(second.playState, "running");
  assert.equal(api.getDestinationKey(piece), "a5");
  assert.equal(notifications.length, 2, "no extra refresh for the obsolete move");
  setMove(null);
  assert.equal(api.getDestinationKey(piece), "a5");
  second.finish();
  await Promise.resolve();
  assert.equal(api.getDestinationKey(piece), null);
});

test("clearing, disabling or reparenting a piece stops the old board's animation", async () => {
  for (const stop of ["clear", "disable", "reparent"]) {
    const { api, board, piece, removed, setMove, settings, observers } = fixture();
    const move = setMove("a4");
    if (stop === "clear") api.clearBoard(board);
    if (stop === "disable") api.update({ ...settings, disableAnimations: true });
    if (stop === "reparent") {
      piece.parentElement = { ...board };
      removed();
    }
    await Promise.resolve();
    assert.equal(move.playState, "idle");
    assert.equal(api.getDestinationKey(piece), null);
    assert.equal(observers.size, 1);
  }
});
