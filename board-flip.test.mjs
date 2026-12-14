import { test } from "node:test";
import assert from "node:assert/strict";
import "./colors.js";
import "./settings.js";
import { boardFlipFrames, animateBoardFlip } from "./board-flip.mjs";

const { defaults, normalize } = globalThis.LichessSettings;

test("popup and full board share timing, angles and relative perspective", () => {
  const preview = boardFlipFrames(defaults, 168);
  const board = boardFlipFrames(defaults, 800);
  for (const phase of ["outgoing", "incoming"]) {
    assert.equal(preview[phase].duration, board[phase].duration);
    const angles = frame => frame.transform.split(" rotateZ")[1];
    assert.deepEqual(preview[phase].frames.map(angles), board[phase].frames.map(angles));
  }
  assert.equal(board.outgoing.duration + board.incoming.duration, 510);
  assert.match(board.outgoing.frames.at(-1).transform, /rotateY\(90deg\)/);
  assert.match(board.incoming.frames[0].transform, /rotateY\(-90deg\)/);
  assert.equal(board.incoming.frames.at(-1).transform, board.outgoing.frames[0].transform);
});

test("zero wobble removes settling frames and flip inputs are bounded", () => {
  const settings = normalize({ boardFlipDurationMs: 2000, boardFlipWobblePercent: -1,
    boardFlipShrinkPercent: 70, boardFlipTiltDeg: 20, boardFlipPerspectivePercent: 0 });
  const { outgoing, incoming } = boardFlipFrames(settings, 400);
  assert.equal(incoming.frames.length, 2);
  assert.equal(incoming.duration, 900);
  assert.equal(outgoing.duration, 900);
  assert.match(outgoing.frames[1].transform, /rotateZ\(-10deg\).*scale\(0.6\)/);
  assert.doesNotMatch(outgoing.frames[1].transform, /Infinity|NaN/);
});

test("swap uses the replacement board and cancellation cannot replay a stale move", () => {
  const face = () => ({ offsetWidth: 400, animate() {
    this.animation = { cancel() {} };
    return this.animation;
  } });
  const first = face(), second = face();
  let swaps = 0, finishes = 0;
  const start = () => animateBoardFlip(first, defaults, () => { swaps++; return second; }, () => finishes++);
  const cancel = start();
  cancel();
  assert.equal(first.animation.onfinish, null);
  assert.equal(swaps, 0);
  start();
  first.animation.onfinish();
  assert.equal(swaps, 1);
  second.animation.onfinish();
  assert.equal(finishes, 2);
});

test("asymmetric curves switch faces at half progress and preserve the total time", () => {
  const early = normalize({ boardFlipCurve: [.1, -70, .5, -90], boardFlipSettlePercent: 0 });
  const late = normalize({ boardFlipCurve: [.5, 0, .9, -20], boardFlipSettlePercent: 0 });
  const a = boardFlipFrames(early, 500);
  const b = boardFlipFrames(late, 500);
  assert.ok(a.outgoing.duration < 255);
  assert.ok(b.outgoing.duration > 255);
  assert.ok(Math.abs(a.outgoing.duration - b.incoming.duration) < .001);
  assert.equal(a.incoming.frames.length, 2);
  assert.equal(a.incoming.duration + a.outgoing.duration, early.boardFlipDurationMs);
  assert.deepEqual(normalize({ boardFlipCurve: [.7, 45, .2, -180] }).boardFlipCurve, [.7, 0, .7, -90]);
});

test("wobble timing, count, damping, tilt and zoom can be set independently", () => {
  const settings = normalize({ boardFlipSwings: 4, boardFlipSettlePercent: 30, boardFlipDecayPercent: 50,
    boardFlipReverse: true, boardFlipPulsePercent: 2, boardFlipRollDeg: 1.5, boardFlipPitchDeg: -6 });
  const { outgoing, incoming } = boardFlipFrames(settings, 600);
  assert.match(outgoing.frames[1].transform, /rotateX\(-6deg\) rotateY\(-90deg\)/);
  assert.equal(incoming.frames.length, 6);
  assert.match(incoming.frames[1].transform, /rotateZ\(1.5deg\).*rotateY\(-4deg\) scale\(1.02\)/);
  assert.match(incoming.frames[2].transform, /rotateZ\(-0.75deg\).*rotateY\(2deg\) scale\(0.99\)/);
  const tail = incoming.duration * (1 - incoming.frames[1].offset);
  assert.ok(Math.abs(tail - settings.boardFlipDurationMs * .3) < .001);
});
