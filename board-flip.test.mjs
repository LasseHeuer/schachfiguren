import { test } from "node:test";
import assert from "node:assert/strict";
import "./colors.js";
import "./settings.js";
import { boardFlipFrames, animateBoardFlip, animateBufferedBoardFlip, prepareBufferedFlip,
  rewindSettings, replayDistance, replaySchedule, replayTiming, previewReplaySchedule, snapshotTiming } from "./board-flip.mjs";

const { defaults, normalize } = globalThis.LichessSettings;

test("the clock expansion can be disabled or tuned independently of board rotation", () => {
  const off = normalize({ boardFlipClockDurationMs: 0, boardFlipClockEasePercent: -1 });
  assert.equal(off.boardFlipClockDurationMs, 0);
  assert.equal(off.boardFlipClockEasePercent, 0);
  const high = normalize({ boardFlipClockDurationMs: 3000, boardFlipClockEasePercent: 105 });
  assert.equal(high.boardFlipClockDurationMs, 1500);
  assert.equal(high.boardFlipClockEasePercent, 100);
  assert.deepEqual(high.boardFlipCurve, defaults.boardFlipCurve);
});

test("replay limit scales slowdown and overlap together only for longer sequences", () => {
  const settings = normalize({ boardFlipReplayPlyMs: 200, boardFlipReplaySlowdownPercent: 100,
    previewRewindOverlapPercent: 50 });
  const capped = normalize({ ...settings, boardFlipReplayMaxMs: 600 });
  assert.deepEqual(replaySchedule(capped, 2), replaySchedule(settings, 2));
  assert.deepEqual(replaySchedule(capped, 4), replaySchedule(settings, 4)
    .map(({ start, end }) => ({ start: start / 2, end: end / 2 })));
  assert.equal(replayTiming(capped, 4).duration, 600);
  assert.equal(replayTiming(capped, 4).boundary(1), 100);
});

test("snapshot playback uses the exact shared ply, independent speeds, overlap and a single time limit", () => {
  const root = {}, shared = {}, transposition = { turn: "b" };
  const makeLine = (states, distances) => ({ index: distances.length, states,
    moves: distances.map(col => ({ from:{row:0,col:0}, to:{row:0,col} })) });
  const a = makeLine([root, shared, {}, transposition], [1, 1, 6]);
  const b = makeLine([root, shared, {}, {...transposition}, {}], [1, 1, 6, 3]);
  const timing = normalize({ boardFlipReplayMaxMs: 0, boardFlipReplayPlyMs: 200, boardFlipRewindPlyMs: 300, boardFlipReplayMoves: 0,
    previewSnapshotSpeed: 2, previewRewindOverlapPercent: 35, moveAnimationTimeDistance: true,
    moveAnimationDistanceFactor: .4, boardFlipReplaySlowdownPercent: 100 });
  const fast = snapshotTiming(timing);
  const steps = previewReplaySchedule(fast, a, b);
  assert.deepEqual(steps.map(({line, index}) => [line === a ? "a" : "b", index]),
    [["a",2],["a",1],["b",2],["b",3],["b",4]]);
  const times = steps.map(({ start, end }) => ({ start, end }));
  assert.deepEqual(times.slice(0, 2), replaySchedule(rewindSettings(fast), 2, [6, 1]));
  assert.equal(steps[1].end, steps[2].start);
  assert.equal(steps[2].start, 450);
  assert.deepEqual(times.slice(2), replaySchedule(fast, 3, [1, 6, 3])
    .map(({start, end}) => ({start:start+450, end:end+450})));
  assert.equal(steps.at(-1).end, 900);
  assert.equal(previewReplaySchedule(timing, a, b).at(-1).end, 1800);
  assert.deepEqual(previewReplaySchedule(fast, a, b, 4), []);
  assert.deepEqual(previewReplaySchedule(fast, a, a), []);
  const capped = previewReplaySchedule({ ...fast, boardFlipReplayMaxMs: 600 }, a, b);
  assert.equal(capped[1].end, 300);
  assert.equal(capped.at(-1).end, 600);
  const instant = previewReplaySchedule({ ...fast, boardFlipRewindPlyMs: 0 }, a, b);
  assert.equal(instant[1].end, 0);
  assert.equal(instant.at(-1).end, 450);
  assert.equal(normalize({ previewSnapshotSpeed: 0 }).previewSnapshotSpeed, .25);
  assert.equal(normalize({ previewSnapshotHoverScale: 50 }).previewSnapshotHoverScale, 3);
});

test("popup and full board share timing, angles and relative perspective", () => {
  const preview = boardFlipFrames(defaults, 168);
  const board = boardFlipFrames(defaults, 800);
  for (const phase of ["outgoing", "incoming"]) {
    assert.equal(preview[phase].duration, board[phase].duration);
    // Both perspective and z are expressed in CSS pixels. Their ratios
    // to the board width must be identical across the two projections.
    const relative = (part, width) => part.edge.frames.map(({ offset, transform }) => ({
      offset, transform: transform.replace(/([-+.\de]+)px/g, (_, px) => (Number(px) / width).toFixed(9)),
    }));
    assert.deepEqual(relative(preview[phase], 168), relative(board[phase], 800));
    const angles = frame => frame.transform.split(" rotateZ")[1].replace(/translateX\([^)]+\) /, "");
    assert.deepEqual(preview[phase].frames.map(angles), board[phase].frames.map(angles));
    // Both sizes leave half a pixel of overlap on each side at the pivot.
    for (const [result, width] of [[preview, 168], [board, 800]]) {
      const pivot = phase === "outgoing" ? result[phase].frames.at(-1) : result[phase].frames[0];
      const offset = parseFloat(pivot.transform.split("translateX(")[1]) * width / 100;
      const sign = phase === "outgoing" ? -1 : 1;
      const scale = 1 - defaults.boardFlipShrinkPercent / 100;
      assert.ok(Math.abs(offset - sign * (width * defaults.boardFlipThicknessPercent / 100 - 1) * scale / 2) < 1e-6);
    }
  }
  assert.equal(board.outgoing.duration + board.incoming.duration, 1200);
  assert.match(board.outgoing.frames.at(-1).transform, /rotateY\(-90deg\)/);
  assert.match(board.incoming.frames[0].transform, /rotateY\(90deg\)/);
  assert.equal(board.incoming.frames.at(-1).transform, board.outgoing.frames[0].transform);
});

test("the strip meets at the pivot, mirrors with direction and stays collapsed at rest", () => {
  const settings = normalize({ boardFlipPitchDeg: 12, boardFlipPerspectivePercent: 100, boardFlipTiltDeg: 10,
    boardFlipCurve: [.1, -70, .5, -90], boardFlipThicknessPercent: 7 });
  assert.equal(settings.boardFlipThicknessPercent, 5);
  const rim = { width: 1.08, height: .94 };
  const flip = reverse => boardFlipFrames({ ...settings, boardFlipReverse: reverse }, 480, 90, rim);
  const { outgoing, incoming } = flip(false);
  const reversed = flip(true);
  const front = outgoing.edge.frames, back = incoming.edge.frames;
  assert.equal(front.at(-1).transform, back[0].transform);
  assert.equal(front.at(-1).transform, reversed.incoming.edge.frames[0].transform);
  assert.match(front[0].transform, /scale\(0, /);
  assert.equal(back.at(-1).offset, 1);
  assert.match(back.at(-1).transform, /scale\(0, /);
  assert.match(front[16].transform, /translate3d\(-/);
  assert.match(reversed.outgoing.edge.frames[16].transform, /translate3d\(\d/);
  for (const frame of [...front, ...back]) assert.doesNotMatch(frame.transform, /NaN|Infinity/);
});

test("rounded and beveled rims meet without a contour jump at maximum perspective", () => {
  for (const rounded of [false, true]) {
    const rim = { width: 1.02, height: 1.02, radius: .07, rounded };
    const settings = normalize({ boardFlipPitchDeg: -12, boardFlipReverse: true,
      boardFlipThicknessPercent: 5, boardFlipShrinkPercent: 0, boardFlipPerspectivePercent: 100 });
    const { outgoing, incoming } = boardFlipFrames(settings, 720, 90, rim);
    const front = [outgoing.edge, ...outgoing.edge.caps], back = [incoming.edge, ...incoming.edge.caps];
    assert.equal(front.length, back.length);
    assert.ok(rounded ? front.length > 3 : front.length === 3);
    for (const [i, track] of front.entries()) {
      assert.equal(track.frames.at(-1).transform, back[i].frames[0].transform);
      assert.match(track.frames[0].transform, /scale\(0, /);
      assert.match(back[i].frames.at(-1).transform, /scale\(0, /);
      for (const side of [front, back]) {
        assert.deepEqual(side[i].frames.map(f => f.offset), side[0].frames.map(f => f.offset));
        for (const frame of side[i].frames) {
          assert.deepEqual(Object.keys(frame).sort(), ["offset", "transform"]);
          assert.doesNotMatch(frame.transform, /NaN|Infinity/);
        }
      }
    }
    const straight = boardFlipFrames(settings, 720, 90, { ...rim, radius: 0 });
    assert.equal(straight.outgoing.edge.caps.length, 0);
  }
});

test("thickness scales linearly and zero skips the strip without changing the timing", () => {
  const flip = value => boardFlipFrames(normalize({ boardFlipThicknessPercent: value }), 600);
  const thin = flip(1), thick = flip(2), flat = flip(-1);
  const edgeScale = part => Number(/scale\(([^,]+)/.exec(part.edge.frames.at(-1).transform)[1]);
  assert.equal(edgeScale(thick.outgoing), 2 * edgeScale(thin.outgoing));
  for (const phase of ["outgoing", "incoming"]) {
    assert.equal(flat[phase].edge, null);
    assert.equal(flat[phase].duration, thin[phase].duration);
    assert.ok(flat[phase].frames.every(frame => !frame.transform.includes("translateX")));
  }
});

test("a flip without wobble lands once without turning back", () => {
  for (const boardFlipReverse of [false, true]) {
    const { incoming } = boardFlipFrames({ ...defaults, boardFlipReverse, boardFlipWobblePercent: 0 }, 653);
    const angles = incoming.frames.map(frame => Math.abs(parseFloat(frame.transform.split("rotateY(")[1])));
    assert.ok(angles.every((angle, i) => !i || angle <= angles[i - 1]));
    assert.equal(angles.at(-1), 0);
    assert.equal(incoming.frames.at(-1).offset, 1);
  }
});

test("zero wobble removes settling frames and flip inputs are bounded", () => {
  const settings = normalize({ boardFlipDurationMs: 2000, boardFlipWobblePercent: -1, boardFlipReverse: false, boardFlipCurve: [.42, 0, .58, -90],
    boardFlipShrinkPercent: 70, boardFlipTiltDeg: 20, boardFlipPerspectivePercent: 0 });
  const { outgoing, incoming } = boardFlipFrames(settings, 400);
  assert.equal(incoming.frames.length, 33);
  assert.equal(incoming.duration, 900);
  assert.equal(outgoing.duration, 900);
  assert.match(outgoing.frames.at(-1).transform, /rotateZ\(-10deg\).*scale\(0.6\)/);
  assert.doesNotMatch(outgoing.frames.at(-1).transform, /Infinity|NaN/);
});

test("swap uses the replacement board and cancellation cannot replay a stale move", () => {
  const face = () => ({ offsetWidth: 400, animate(frames, options) {
    this.frames = frames;
    this.options = options;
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
  assert.equal(second.options.fill, "both");
  assert.match(second.frames[0].transform, /rotateY\(90deg\)/);
  second.animation.onfinish();
  assert.equal(finishes, 2);
});

test("the outgoing transform is released before measuring a reused face", () => {
  let edgeOn = false;
  const face = { offsetWidth: 480, animate() {
    edgeOn = true;
    return this.effect = { cancel() { edgeOn = false; } };
  } };
  const cancel = animateBoardFlip(face, defaults, () => {
    assert.equal(edgeOn, false);
    return face;
  }, () => {});
  face.effect.onfinish();
  assert.equal(edgeOn, true);
  cancel();
});

test("choosing a variant opens the new board directly from the edge", () => {
  let finished = 0;
  const animation = { cancel() {} };
  const next = { animate(frames, options) {
    assert.match(frames[0].transform, /rotateY\(90deg\)/);
    assert.equal(options.fill, "both");
    return animation;
  } };
  const cancel = animateBoardFlip({ offsetWidth: 400 }, defaults, () => next, () => finished++, null, false, true);
  animation.onfinish();
  cancel();
  assert.equal(finished, 1);
});

test("asymmetric curves switch faces at half progress and preserve the total time", () => {
  const early = normalize({ boardFlipCurve: [.1, -70, .5, -90], boardFlipSettlePercent: 0 });
  const late = normalize({ boardFlipCurve: [.5, 0, .9, -20], boardFlipSettlePercent: 0 });
  const a = boardFlipFrames(early, 500);
  const b = boardFlipFrames(late, 500);
  assert.ok(a.outgoing.duration < early.boardFlipDurationMs / 2);
  assert.ok(b.outgoing.duration > late.boardFlipDurationMs / 2);
  assert.ok(Math.abs(a.outgoing.duration - b.incoming.duration) < .001);
  assert.equal(a.incoming.frames.length, 33);
  assert.equal(a.incoming.duration + a.outgoing.duration, early.boardFlipDurationMs);
  assert.deepEqual(normalize({ boardFlipCurve: [.7, 45, .2, -180] }).boardFlipCurve, [.7, 0, .7, -90]);
});

test("wobble timing, count, damping, tilt and zoom can be set independently", () => {
  const settings = normalize({ boardFlipWobblePercent: 100, boardFlipSwings: 4, boardFlipSettlePercent: 30, boardFlipDecayPercent: 50,
    boardFlipReverse: true, boardFlipPulsePercent: 2, boardFlipRollDeg: 1.5, boardFlipPitchDeg: -6 });
  const { outgoing, incoming } = boardFlipFrames(settings, 600);
  assert.match(outgoing.frames.at(-1).transform, /rotateX\(-6deg\) rotateY\(-90deg\)/);
  assert.equal(incoming.frames.length, 113);
  assert.match(incoming.frames[48].transform, /rotateZ\(1.5deg\).*rotateY\(-4deg\) scale\(1.02\)/);
  assert.match(incoming.frames[64].transform, /rotateZ\(-0.75deg\).*rotateY\(2deg\) scale\(0.99\)/);
  const tail = incoming.duration * (1 - incoming.frames[32].offset);
  assert.ok(Math.abs(tail - settings.boardFlipDurationMs * .3) < .001);
});

test("the separate wobble curve changes the path and ends at rest", () => {
  const first = boardFlipFrames(normalize({ boardFlipWobblePercent: 100, boardFlipWobbleCurve: [.1, 0, .3, -90] }), 500).incoming.frames;
  const second = boardFlipFrames(normalize({ boardFlipWobblePercent: 100, boardFlipWobbleCurve: [.7, 0, .9, -90] }), 500).incoming.frames;
  assert.notEqual(first[40].transform, second[40].transform);
  assert.equal(first.at(-1).transform, boardFlipFrames(defaults, 500).outgoing.frames[0].transform);
  assert.deepEqual(normalize({ boardFlipWobbleCurve: [2, 20, -1, -200] }).boardFlipWobbleCurve, [1, 0, 1, -90]);
});

test("turn color blends continuously across the face swap", () => {
  const face = () => ({ offsetWidth: 400,
    querySelector(selector) {
      assert.equal(selector, ".lfs-self-play-turn-outline");
      return { animate: ({ color }) => {
        this.colors = color;
        return { cancel() {} };
      } };
    },
    animate(frames) {
      assert.ok(frames.every(frame => !("color" in frame)));
      return this.animation = { cancel() {} };
    }
  });
  const first = face(), second = face();
  animateBoardFlip(first, defaults, () => second, () => {}, { from: "red", to: "blue" });
  first.animation.onfinish();
  assert.equal(first.colors[1], second.colors[0]);
  assert.match(first.colors[1], /color-mix/);
  assert.equal(first.colors[0], "red");
  assert.equal(second.colors[1], "blue");
});

test("replay overlaps successive moves without extending the replay", () => {
  for (const count of [1, 2, 5, 12]) {
    for (const percent of [0, 35, 90]) {
      const moves = replaySchedule({ ...defaults, previewRewindOverlapPercent: percent }, count);
      const { duration, boundary } = replayTiming(defaults, count);
      assert.equal(moves[0].start, 0);
      assert.equal(moves.at(-1).end, duration);
      const average = moves.reduce((sum, move) => sum + move.end - move.start, 0) / count;
      moves.forEach(({ start, end }, i) => {
        if (!percent) assert.ok(Math.abs(start - boundary(i)) < 1e-8);
        if (percent && count > 1) assert.ok(end - start > boundary(i + 1) - boundary(i));
        if (i + 1 < count) assert.ok(Math.abs((end - moves[i + 1].start) / average - percent / 100) < 1e-8);
      });
    }
  }
});

test("slowdown increases ply duration linearly from the first to the last", () => {
  const settings = normalize({ boardFlipReplayPlyMs: 150, boardFlipReplaySlowdownPercent: 100,
    boardFlipReplayBaseMs: 600, boardFlipReplayFalloffPercent: 200 });
  const { duration, boundary } = replayTiming(settings, 3);
  assert.equal(duration, 675);
  assert.deepEqual([0, 1, 2, 3].map(boundary), [0, 150, 375, 675]);
  assert.equal(replayTiming(settings, 7).duration, 1575);
  const max = normalize({ boardFlipReplaySlowdownPercent: 350, boardFlipReplayPlyMs: 150 });
  assert.equal(max.boardFlipReplaySlowdownPercent, 300);
  assert.equal(replayTiming(max, 1).duration, 150);
  assert.deepEqual([0, 1, 2, 3].map(replayTiming(max, 3).boundary), [0, 150, 525, 1125]);
  assert.equal(replayTiming({ ...settings, boardFlipReplaySlowdownPercent: 0 }, 7).duration, 1050);
  assert.equal(replaySchedule(settings, 7).at(-1).end, 1575);
  assert.deepEqual(replaySchedule({ ...settings, boardFlipReplayPlyMs: 0 }, 1), [{ start: 0, end: 0 }]);
});

test("short plies can overlap multiple successors while slow plies separate smoothly", () => {
  const settings = normalize({ boardFlipReplayPlyMs: 150, boardFlipReplaySlowdownPercent: 100, previewRewindOverlapPercent: 50 });
  const moves = replaySchedule(settings, 7);
  assert.ok(moves[0].end > moves[2].start);
  assert.ok(moves[4].end < moves[6].start);
  const fractions = moves.slice(0, -1).map(({ start, end }, i) => (end - moves[i+1].start) / (end - start));
  assert.ok(fractions[0] > .5 && fractions.at(-1) < .5);
  assert.ok(fractions.every((fraction, i) => !i || fraction < fractions[i - 1]));
  assert.equal(moves.at(-1).end, 1575);
  assert.equal(normalize({ boardFlipReplayPlyMs: 1500 }).boardFlipReplayPlyMs, 500);
  assert.deepEqual(replaySchedule(settings, 0), []);
  const even = replaySchedule({ ...settings, boardFlipReplaySlowdownPercent: 0 }, 7);
  assert.equal(even[0].end, 2 * even[1].start);
});

test("replay uses geometric distance and transfers time without changing the budget", () => {
  const settings = normalize({ boardFlipReplayPlyMs: 200, boardFlipReplaySlowdownPercent: 0,
    moveAnimationTimeDistance: true, moveAnimationDistanceFactor: 0.5, previewRewindOverlapPercent: 0 });
  assert.equal(replayDistance(["a1", "h8"]), Math.hypot(7, 7));
  assert.equal(replayDistance(["g1", "f3"]), Math.hypot(1, 2));
  assert.equal(replayDistance(["e4"]), 0);
  assert.deepEqual(replaySchedule(settings, 2, [1, 7]), [{ start: 0, end: 100 }, { start: 100, end: 400 }]);
  assert.equal(replayTiming(settings, 2, [7, 1]).boundary(1), 300);
  for (const override of [{ moveAnimationTimeDistance: false }, { moveAnimationDistanceFactor: 0 }]) {
    assert.equal(replayTiming({ ...settings, ...override }, 2, [7, 1]).boundary(1), 200);
  }
});

test("distance combines with slowdown before overlap and respects the cap", () => {
  const settings = normalize({ boardFlipReplayPlyMs: 200, boardFlipReplaySlowdownPercent: 100,
    moveAnimationTimeDistance: true, moveAnimationDistanceFactor: 0.5, previewRewindOverlapPercent: 50,
    boardFlipReplayMaxMs: 300 });
  assert.deepEqual(replaySchedule(settings, 2, [3, 3]), replaySchedule(settings, 2));
  assert.equal(replayTiming(settings, 2, [4, 1]).boundary(1), 150);
  const moves = replaySchedule(settings, 2, [4, 1]);
  assert.equal(moves[1].end, 300);
  assert.ok(moves[1].start < moves[0].end);
});

test("rewind changes only the base time and keeps the same sequence limit", () => {
  const settings = normalize({ boardFlipReplayPlyMs: 100, boardFlipRewindPlyMs: 300,
    boardFlipReplaySlowdownPercent: 100, boardFlipReplayMaxMs: 500 });
  assert.deepEqual(rewindSettings(settings), { ...settings, boardFlipReplayPlyMs: 300 });
  assert.equal(replaySchedule(settings, 2, [1, 5]).at(-1).end, 300);
  assert.equal(replaySchedule(rewindSettings(settings), 2, [5, 1]).at(-1).end, 500);
  assert.equal(replayTiming(rewindSettings({ ...settings, boardFlipRewindPlyMs: 0 }), 2).duration, 0);
});

test("buffered flip schedules both faces at once and switches on the same timeline", t => {
  const first = { animate(frames, options) { return this.effect = { frames, options, cancel() {} }; } };
  const second = { ...first, offsetWidth: 400, style: { opacity: "" } };
  globalThis.document = { timeline: { currentTime: 123 } };
  t.after(() => { delete globalThis.document; });
  let finished = false;
  animateBufferedBoardFlip(first, second, defaults, () => { finished = true; });
  assert.equal(first.effect.startTime, 123);
  assert.equal(second.effect.startTime, 123);
  assert.equal(second.effect.options.delay, first.effect.options.duration);
  assert.equal(first.effect.frames.at(-1).opacity, 0);
  assert.match(second.effect.frames[0].transform, /rotateY\(90deg\)/);
  assert.equal(second.style.opacity, "0");
  assert.equal(first.effect.onfinish, undefined);
  second.effect.onfinish();
  assert.ok(finished);
  assert.equal(second.style.opacity, "");
});

test("idle preparation reuses detached effects only for matching, available tracks", t => {
  const parsed = [];
  globalThis.document = { timeline: { currentTime: 50 } };
  globalThis.getComputedStyle = face => ({ width: face.offsetWidth + "px" });
  globalThis.KeyframeEffect = class {
    constructor(target, frames, timing) {
      Object.assign(this, { target, frames, timing });
      parsed.push(this);
    }
  };
  globalThis.Animation = class {
    constructor(effect) { this.effect = effect; }
    cancel() {}
  };
  t.after(() => {
    for (const key of ["document", "getComputedStyle", "KeyframeEffect", "Animation"]) delete globalThis[key];
  });
  const face = () => ({
    offsetWidth: 536, style: { opacity: "" },
    animate(frames, timing) { return new Animation(new KeyframeEffect(this, frames, timing)); },
  });
  const settings = { ...defaults, boardFlipThicknessPercent: 0 };
  const front = face(), back = face();
  prepareBufferedFlip(front, settings);
  prepareBufferedFlip(front, settings);
  assert.deepEqual(parsed.map(effect => effect.target), [null, null]);
  const start = () => animateBufferedBoardFlip(front, back, settings, () => {});
  const first = start();
  assert.deepEqual(parsed.map(effect => effect.target), [front, back]);
  assert.equal(parsed[0].frames[0].opacity, 1);
  assert.equal(parsed[0].timing.duration, parsed[1].timing.delay);
  const other = animateBufferedBoardFlip(face(), face(), settings, () => {});
  assert.equal(parsed.length, 4);
  other();
  assert.equal(parsed[0].target, front);
  first();
  start()();
  assert.equal(parsed.length, 4);
  assert.ok(parsed.every(effect => effect.target === null));
  back.offsetWidth += 8;
  start()();
  assert.equal(parsed.length, 6);
  settings.boardFlipReverse = !settings.boardFlipReverse;
  start()();
  assert.equal(parsed.length, 8);
  assert.notEqual(parsed[4].frames.at(-1).transform, parsed[6].frames.at(-1).transform);
});
