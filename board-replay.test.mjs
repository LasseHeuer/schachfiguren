import { test } from "node:test";
import assert from "node:assert/strict";
import "./colors.js";
import "./settings.js";
import { prepareIncomingFace } from "./board-replay.mjs";
import { puzzleHistory } from "./puzzle-history.mjs";

function prepare(t, position, overrides) {
  const node = tag => ({
    tag, children: [], style: {}, dataset: {},
    classList: { contains(name) { return this.node.className.split(" ").includes(name); } },
    append(child) { child.classList.node = child; this.children.push(child); },
    prepend(child) { this.children.unshift(child); },
    querySelectorAll(selector) { return this.children.filter(child => selector === ":scope > " + child.tag); },
  });
  globalThis.document = { createElement: node };
  globalThis.KeyframeEffect = class {
    constructor(target, frames, options) { Object.assign(this, { target, frames, options }); }
  };
  t.after(() => { delete globalThis.document; delete globalThis.KeyframeEffect; });
  const { replay, drops, face } = prepareIncomingFace(node("div"), { orientation: "white", ...position },
    { ...LichessSettings.defaults, boardFlipReplayMoves: 10, ...overrides });
  for (const { frames } of replay) {
    const offsets = frames.map(frame => frame.offset ?? 0);
    assert.ok(offsets.every((o, i) => o >= 0 && o <= 1 && (!i || o >= offsets[i - 1])));
  }
  const track = (key, property = "transform") => replay.find(effect =>
    effect.target.cgKey === key && property in effect.frames[0])?.frames;
  return { track, drops, replay, board: face.children[0] };
}

test("the same face handles standard castling and en passant", t => {
  const castle = prepare(t, puzzleHistory("e4 e5 Nf3 Nc6 Bc4 Nf6 O-O"));
  assert.equal(castle.track("e1").at(-1).transform, "translate(600%, 700%)");
  assert.equal(castle.track("h1").at(-1).transform, "translate(500%, 700%)");
  const ep = prepare(t, puzzleHistory("e4 a6 e5 d5 exd6"));
  assert.equal(ep.track("e2").at(-1).transform, "translate(300%, 200%)");
  assert.equal(ep.track("d7", "opacity").at(-1).opacity, 0);
});

test("fast buffered captures fade on the existing timeline without a secondary loop", t => {
  const pos = puzzleHistory("e4 d5 exd5");
  const { replay, track } = prepare(t, pos, { boardFlipReplayPlyMs: 95, boardFlipReplaySlowdownPercent: 0 });
  assert.equal(replay.playCaptures, undefined);
  const frames = track("d7", "opacity");
  assert.equal(frames.at(-3).opacity, 1);
  assert.ok(frames.at(-3).offset < frames.at(-2).offset);
  assert.equal(frames.at(-2).opacity, 0);
  const off = prepare(t, pos, { captureStyle: "off", boardFlipReplayPlyMs: 95 });
  assert.equal(off.track("d7", "opacity").length, 3);
});

test("Chess960 keeps both tracks when king and rook exchange squares", t => {
  const { track } = prepare(t, { variant: "chess960", lastMove: ["f1", "g1"],
    replay: [{ fen: "4k3/8/8/8/8/8/8/5KR1" }], fen: "4k3/8/8/8/8/8/8/5RK1" });
  assert.equal(track("f1").at(-1).transform, "translate(600%, 700%)");
  assert.equal(track("g1").at(-1).transform, "translate(500%, 700%)");
});

test("a promotion changes the visible piece on contact and a drop appears on arrival", t => {
  const promotion = prepare(t, { lastMove: ["a7", "a8"], replay: [{ fen: "4k3/P7/8/8/8/8/8/4K3" }],
    fen: "Q3k3/8/8/8/8/8/8/4K3" });
  assert.equal(promotion.track("a7", "opacity").at(-1).opacity, 0);
  assert.equal(promotion.track("a8", "opacity").at(-1).opacity, 1);
  const drop = prepare(t, { lastMove: ["b3"], replay: [{ fen: "4k3/8/8/8/8/8/8/4K3" }],
    fen: "4k3/8/8/8/8/1N6/8/4K3" });
  assert.equal(drop.drops[0].piece.className, "white knight");
  assert.equal(drop.track("b3", "opacity")[0].opacity, 0);
  assert.equal(drop.track("b3", "opacity").at(-1).opacity, 1);
});

test("overlapping moves trim the prior cubic and zero replay time shows the final position", t => {
  const position = puzzleHistory("e4 d5 exd5 Qxd5");
  const { track } = prepare(t, position, { previewRewindOverlapPercent: 90 });
  const path = track("e2");
  assert.ok(path.length < 10);
  assert.equal(path.at(-1).transform, "translate(300%, 300%)");
  const { board, replay } = prepare(t, position, { boardFlipReplayPlyMs: 0 });
  assert.equal(replay.length, 0);
  assert.ok(board.children.some(piece => piece.className === "black queen" && piece.cgKey === "d5"));
});
