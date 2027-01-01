const { test } = require("node:test");
const assert = require("node:assert/strict");
const { runInNewContext } = require("node:vm");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
require("./colors.js");
require("./settings.js");

function simulate(options, reduced = false) {
  let now = 0, id = 0;
  const frames = new Map();
  const context = {
    performance: { now: () => now },
    matchMedia: () => ({ matches: reduced }),
    requestAnimationFrame: callback => { frames.set(++id, callback); return id; },
    cancelAnimationFrame: id => frames.delete(id)
  };
  runInNewContext(readFileSync(join(__dirname, "move-preview-motion.js"), "utf8"), context);
  const motion = context.LichessMovePreviewMotion;
  const settings = globalThis.LichessSettings.normalize({ movePreviewAnticipationPercent: 40, ...options });
  const entry = { previewTranslation: { x: 0, y: 0 }, previewOpacity: 1, previewTargetKey: "0" };
  const destinations = Array.from({ length: 8 }, (_, x) => ({ x, y: 0 }));
  const origin = { row: 0, col: 0 };
  return {
    entry, frames,
    pointer(x, y = 0) {
      const previous = { row: 0, col: Number(entry.previewTargetKey) };
      const col = motion.holdsSquare({ x: x + 0.5, y: y + 0.5 }, previous, false, settings)
        ? previous.col : Math.round(x);
      motion.samplePointer(entry, x + 0.5, y + 0.5, "a4", String(col), settings);
      motion.setTarget(entry, origin, { row: 0, col }, String(col), destinations, settings, () => {});
      assert.ok(frames.size <= 1, "one active frame per moving piece");
    },
    step(ms) {
      now += ms;
      for (const [key, frame] of [...frames]) {
        frames.delete(key);
        frame(now);
      }
      return entry.previewTranslation.x;
    },
    cancel() { motion.cancel(entry); }
  };
}

test("sustained hover tracks a rook across square boundaries and settles exactly at several refresh rates", () => {
  for (const hz of [60, 120, 144, 240]) {
    const { entry, pointer, step, frames } = simulate({});
    const interval = 1000 / hz;
    let previous = 0;
    for (let frame = 0; frame < 0.6 * hz; frame++) {
      const col = frame * interval / 100;
      pointer(col);
      const x = step(interval);
      if (col > 2.5) {
        assert.ok(Math.abs(x - col) < 0.25, `${hz} Hz, pointer ${col}, piece ${x}`);
        assert.ok(x > previous && x - previous < 2 * interval / 100, "no stalls or jumps at a field edge");
      }
      previous = x;
    }
    pointer(6);
    assert.equal(step(500), 6);
    assert.equal(entry.previewAnimation, null);
    assert.equal(frames.size, 0);
  }
});

test("small hand tremors after a sweep settle on a single field, even at its boundary", () => {
  for (const hz of [60, 120, 144, 240]) for (const end of [3.23, 3.5]) {
    const { entry, pointer, step, frames } = simulate({});
    const dt = 1000 / hz;
    for (let t = 0; t <= end / 0.006; t += dt) {
      pointer(t * 0.006);
      step(dt);
    }
    for (let n = 0; n < hz; n++) {
      pointer(end + 0.02 * Math.sin(n * 0.8), 0.02 * Math.sin(n * 1.65));
      const center = step(dt);
      assert.equal(entry.previewTargetKey, "3");
      if (n * dt > 350) {
        assert.equal(center, 3, "the resting piece must ignore small pointer noise");
        assert.equal(frames.size, 0, "noise must not restart the animation loop");
      }
    }
    pointer(3.56);
    assert.equal(entry.previewTargetKey, "4", "an intentional crossing still acts immediately");
  }
});

test("noisy movement along a file remains smooth without jumping to a new heading", () => {
  const { entry, pointer, step } = simulate({});
  let previous = 0;
  for (let n = 0; n <= 144; n++) {
    const col = n / 24;
    pointer(col + 0.018 * Math.sin(n * 1.77), 0.02 * Math.sin(n * 2.7));
    const x = step(1000 / 144);
    if (col > 1.5) {
      assert.ok(x > previous && x - previous < 0.08);
      assert.ok(Math.abs(x - col) < 0.15);
      assert.equal(entry.previewTranslation.y, 0);
    }
    previous = x;
  }
});

test("a reversal follows the pointer inside the same field, then a pause recenters the piece", () => {
  const { entry, pointer, step, frames } = simulate({});
  for (let frame = 0; frame <= 70; frame++) {
    pointer(frame / 10);
    step(10);
  }
  const turning = entry.previewTranslation.x;
  for (const x of [6.9, 6.8, 6.7, 6.6]) {
    pointer(x);
    step(10);
  }
  assert.equal(entry.previewPointerMotion.confidence, 0);
  assert.ok(entry.previewTranslation.x < turning, "no need to wait for the next field to change direction");
  assert.ok(entry.previewTranslation.x >= 6.6, "prediction must stop at a reversal");
  assert.equal(step(500), 7);
  assert.equal(frames.size, 0);
});

test("rapid retargets preserve position and velocity without anticipating a reversal", () => {
  const { entry, pointer, step, frames, cancel } = simulate({});
  pointer(1);
  const first = step(65);
  assert.ok(first > 0 && first < 1);
  pointer(2);
  assert.ok(Math.abs(entry.previewTranslation.x - first) < 1e-10);
  assert.ok(entry.previewAnimation.velocity.x > 0);
  const moving = step(16);
  assert.ok(moving > first && moving < 2);
  pointer(0);
  assert.equal(entry.previewPointerMotion.confidence, 0);
  assert.equal(entry.previewTranslation.x, moving);
  assert.ok(step(32) < moving);
  cancel();
  assert.equal(frames.size, 0);
  assert.equal(entry.previewAnimation, null);
});

test("field-only hover retains the configured timing and respects both motion switches", () => {
  const { entry, pointer, step } = simulate({ movePreviewAnticipationPercent: 0,
    moveAnimationDuration: 200, moveAnimationDistanceFactor: 0.25 });
  pointer(2);
  assert.equal(entry.previewAnimation.duration, 300);
  const midway = step(100);
  pointer(1);
  assert.equal(entry.previewTranslation.x, midway);
  assert.ok(!entry.previewAnimation.tracking);
  assert.equal(step(300), 1);
  for (const [options, reduced] of [[{ disableAnimations: true }], [{ moveAnimationDuration: 0 }], [{}, true]]) {
    const direct = simulate(options, reduced);
    direct.pointer(4);
    assert.equal(direct.entry.previewTranslation.x, 4);
    assert.equal(direct.frames.size, 0);
  }
});
