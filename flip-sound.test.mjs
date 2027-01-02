import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import "./flip-sound.js";
import "./colors.js";
import "./settings.js";
import { animateBoardFlip, animateBufferedBoardFlip } from "./board-flip.mjs";

const synth = globalThis.LichessFlipSound;
// These clock checks need two equal 255 ms halves with no settling motion.
const defaults = { ...globalThis.LichessSettings.defaults, boardFlipDurationMs: 510, boardFlipSound: {},
  boardFlipReverse: false, boardFlipWobblePercent: 0, boardFlipCurve: [.42, 0, .58, -90] };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-4, a + " != " + b);

test("automation shares one bounded, logarithmic curve between editor and audio", () => {
  const shape = { high: [[0, 10000], [.5, 100], [1, 10000]] };
  const patch = synth.normalize({ points: shape, linear: { high: true } });
  for (const [t, value] of [[0, 10000], [.25, 1000], [.5, 100], [.75, 1000], [1, 10000]]) {
    near(synth.sample(patch, "high", t), value);
  }
  patch.linear.high = false;
  assert.ok(synth.sample(patch, "high", .125) > Math.sqrt(1000 * 10000));
  for (const preset of Object.keys(synth.presets)) {
    const value = synth.normalize({ preset });
    assert.deepEqual(synth.normalize(value), value);
    for (const [key, { min, max }] of Object.entries(synth.lanes)) {
      for (let i = 0; i <= 256; i++) {
        const sample = synth.sample(value, key, i / 256);
        assert.ok(sample >= min - .0001 && sample <= max + .0001);
      }
    }
  }
});

test("loop normalization closes all lanes without mutating the source or the presets", () => {
  for (const preset of Object.keys(synth.presets)) {
    const original = synth.normalize({ preset });
    const loop = synth.normalize({ ...original, loop: true });
    assert.equal(loop.loop, true);
    for (const [key, list] of Object.entries(loop.points)) {
      assert.deepEqual(list.at(-1), [1, list[0][1]]);
      near(synth.sample(loop, key, 0), synth.sample(loop, key, 1));
      assert.deepEqual(list.slice(0, -1), original.points[key].slice(0, -1));
    }
    assert.deepEqual(synth.normalize(loop), loop);
    assert.deepEqual(synth.normalize({ preset }), original);
  }
  assert.equal(synth.normalize({ loop: "false" }).loop, false);
});

test("malformed points, oversized curves and invalid sources cannot poison playback", () => {
  const bad = synth.normalize({ preset: "__proto__", noise: "unknown", duration: -50, volume: Infinity,
    points: { high: [[0, 100], [0, 888], [1, 200]], pan: [[0, -900], [1, 500]],
      pitch: [null, 3], low: [[0, 0], [.61, NaN], [1, 2]], level: Array(400).fill([0, 50]) } });
  const clean = synth.normalize();
  assert.equal(bad.duration, 80);
  assert.equal(bad.volume, clean.volume);
  assert.equal(bad.noise, clean.noise);
  assert.deepEqual(bad.points, { ...clean.points, pan: [[0, -100], [1, 100]] });
});

function audioContext() {
  const sources = [], curves = [];
  const param = () => ({
    events: [],
    setValueAtTime(v, t) { this.events.push(["set", v, t]); return this; },
    linearRampToValueAtTime(v, t) { this.events.push(["ramp", v, t]); return this; },
    cancelAndHoldAtTime(t) { this.events.push(["hold", t]); }, cancelScheduledValues() {},
    setValueCurveAtTime(samples, start, duration) { curves.push({ samples, start, duration }); },
  });
  const node = () => ({
    connect(to) { this.output = to; return to; }, disconnect() {}, gain: param(), Q: param(), frequency: param(), pan: param(),
    start(t, offset) { sources.push(this); this.startTime = t; this.offset = offset; }, stop(t) { this.endTime = t; },
  });
  return { currentTime: 10, state: "running", sources, curves, sampleRate: 44100, destination: node(),
    createGain: node, createOscillator: node, createBiquadFilter: node, createBufferSource: node, createStereoPanner: node,
    createBuffer: (_, length) => ({ getChannelData: () => new Float32Array(length) }) };
}

test("random lanes share editor bounds, keep loop seams and sanitize malformed depths", () => {
  const shape = [[0,100],[.5,0],[1,75]];
  for (const [key, lane] of Object.entries(synth.lanes)) {
    const patch = synth.normalize({ loop:true, spread:{ [key]:{ amount:140, points:shape } } });
    assert.deepEqual(patch.spread[key].points, [[0,100],[.5,0],[1,100]]);
    assert.equal(patch.spread[key].amount, 100);
    assert.equal(shape[2][1], 75);
    assert.deepEqual(synth.normalize(patch), patch);
    for (let i = 0; i <= 100; i++) {
      const t = i / 100, value = synth.toUnit(lane, synth.sample(patch, key, t));
      const [lo, hi] = synth.bounds(patch, key, t);
      assert.ok(lo >= 0 && hi <= 1 && lo <= value + 1e-8 && hi >= value - 1e-8);
      if (i === 50) near(lo, hi);
    }
  }
  const bad = synth.normalize({spread:{pan:{amount:Infinity, points:[[0,1],[0,2],[1,3]]}}});
  assert.deepEqual(bad.spread.pan, {amount:0, linear:false, points:[[0,100],[1,100]]});
});

test("live preview draws again on each trigger without re-rendering clips or mutating the base", () => {
  const ctx = audioContext();
  const draws = [0, 1, .5];
  const isolated = { document:{ hidden:false, addEventListener() {} }, performance:{ now:() => 5 },
    Math:Object.assign(Object.create(Math), { random:() => draws.shift() }),
    OfflineAudioContext: class { constructor() { assert.fail("live preview must not render a fixed clip"); } } };
  vm.runInNewContext(readFileSync(new URL("./flip-sound.js", import.meta.url), "utf8"), isolated);
  const fx = isolated.LichessFlipSound;
  const patch = { tone:"sine", points:{pitch:[[0,440],[1,440]], mix:[[0,100],[1,100]]},
    spread:{pitch:{amount:100, points:[[0,100],[.5,0],[1,100]]}} };
  fx.prepare(patch, undefined, 180, false, "preview");
  for (const hz of [220,880,440]) {
    const stop = fx.play(patch, 5, 180, false, {ctx}, {channel:"preview"});
    const pitch = ctx.curves.at(-1).samples;
    near(pitch[0], hz);
    near(pitch[128], 440);
    near(pitch[256], hz);
    stop();
  }
  assert.equal(draws.length, 0);
  assert.deepEqual(patch.points.pitch, [[0,440],[1,440]]);
});

test("prepared hover and loop choices stay bounded and never repeat consecutively", async () => {
  for (const loop of [false, true]) {
    const ctx = audioContext(), rendered = [];
    const isolated = { document:{ hidden:false, addEventListener() {} }, performance:{ now:() => 5 },
      OfflineAudioContext: class {
        constructor(channels, length, sampleRate) {
          const offline = audioContext();
          const buffer = { length, sampleRate, getChannelData: () => new Float32Array(length) };
          return { ...offline, startRendering: async () => {
            rendered.push(buffer);
            return buffer;
          } };
        }
      } };
    vm.runInNewContext(readFileSync(new URL("./flip-sound.js", import.meta.url), "utf8"), isolated);
    const fx = isolated.LichessFlipSound, channel = loop ? "movereplay" : "hover";
    const patch = { duration:150, loop, spread:{pitch:{amount:50}} };
    fx.prepare(patch, undefined, 150, false, channel);
    await new Promise(setImmediate);
    assert.equal(rendered.length, 8);
    let previous;
    for (let i = 0; i < 80; i++) {
      const stop = fx.play(patch, 5, 150, false, {ctx}, {channel});
      const source = ctx.sources.at(-1);
      assert.ok(rendered.includes(source.buffer));
      assert.notEqual(source.buffer, previous);
      assert.equal(!!source.loop, loop);
      previous = source.buffer;
      source.onended();
      await stop.finished;
    }
    assert.equal(rendered.length, 8);
    assert.equal(ctx.curves.length, 0);
  }
});

test("voices have common start/stop times, bounded automation and reusable noise", () => {
  const ctx = audioContext();
  for (const noise of ["white", "pink", "brown"]) {
    for (const preset of ["air", "chime", "sparkle"]) {
      ctx.sources.length = ctx.curves.length = 0;
      const patch = synth.normalize({ noise, preset });
      const stop = synth.synthesize(ctx, patch, 10.1, .9);
      assert.ok(ctx.sources.length >= 2 && ctx.sources.length <= 8);
      assert.ok(ctx.sources.every(source => source.startTime === 10.1 && source.endTime === 11));
      assert.ok(ctx.curves.every(c => c.start === 10.1 && c.duration === .9 && c.samples.every(Number.isFinite)));
      stop();
      assert.ok(ctx.sources.every(source => source.endTime === 10.004));
      if (preset === "air") {
        const buffer = ctx.sources[0].buffer;
        synth.synthesize(ctx, patch, 11, 1);
        assert.equal(ctx.sources[2].buffer, buffer);
      }
    }
  }
});

test("the output clock compensates stale frames, display refresh and device latency without clipping attacks", t => {
  t.mock.method(performance, "now", () => 1000);
  const stamp = { contextTime: 9.94, performanceTime: 990 };
  const ctx = { currentTime: 10, sampleRate: 48000, baseLatency: .01, outputLatency: .03,
    getOutputTimestamp: () => stamp };
  for (const display of [0, 1000 / 60, 1000 / 144]) {
    for (const [requested, lead] of [[820, 0], [820, 27], [820, 90], [1700, 20]]) {
      const { when, offset, start } = synth.outputPlan(ctx, requested, lead, display);
      near(stamp.performanceTime + (when - offset - stamp.contextTime) * 1000, start + display);
      near(start, Math.max(1000, requested, 1050 + 128 / 48 - display - lead));
      assert.ok(when > ctx.currentTime && offset >= 0 && offset * 1000 <= lead + 1e-5);
      if (requested === 1700) assert.equal(offset, 0);
    }
  }
  stamp.performanceTime = 500;
  near(synth.outputPlan(ctx, 970).start, 1040 + 128 / 48);
  stamp.performanceTime = 999;
  stamp.contextTime = .00006;
  ctx.currentTime = .01;
  near(synth.outputPlan(ctx, 970).start, 1040 + 128 / 48);
  delete ctx.getOutputTimestamp;
  near(synth.outputPlan(ctx, 970).start, 1040 + 128 / 48);
});

test("the silent headroom ends before the first transient on either channel", () => {
  const data = [new Float32Array(400), new Float32Array(400)];
  const buffer = { length: 400, sampleRate: 1000, getChannelData: i => data[i] };
  assert.equal(synth.quietLead(buffer), 99);
  data[1][32] = -.005;
  assert.equal(synth.quietLead(buffer), 31);
  data[0][0] = .01;
  assert.equal(synth.quietLead(buffer), 0);
});

test("prepared playback only queues one stereo clip, reuses it and honours a late resume", async () => {
  const ctx = audioContext();
  ctx.outputLatency = .04;
  const site = { ctxPromise: Promise.resolve(ctx) };
  let renders = 0, now = 1000;
  const isolated = { document: { hidden: false, addEventListener() {} }, performance: { now: () => now },
    OfflineAudioContext: class {
      constructor(channels, length, sampleRate) {
        assert.equal(channels, 2);
        renders++;
        const samples = new Float32Array(length);
        samples[sampleRate * .025] = .02;
        return { ...audioContext(), sampleRate, startRendering: async () => ({ length, sampleRate, getChannelData: () => samples }) };
      }
    } };
  vm.runInNewContext(readFileSync(new URL("./flip-sound.js", import.meta.url), "utf8"), isolated);
  const fx = isolated.LichessFlipSound;
  fx.prepare({}, undefined, 510);
  fx.prepare({}, site, 510);
  await new Promise(setImmediate);
  const stop = fx.play({}, 909, 510, false, site);
  near(stop.startTime, 1040 + 128 / 44.1 - 24);
  assert.equal(ctx.sources.length, 1);
  near(ctx.sources[0].offset, .024);
  assert.equal(ctx.curves.length, 0);
  stop();
  near(ctx.sources[0].endTime, 10.004);
  ctx.state = "suspended";
  ctx.resume = async () => { ctx.state = "running"; };
  const next = fx.play({}, 998, 510, false, site);
  now += 10;
  await Promise.resolve();
  assert.equal(renders, 1);
  assert.equal(ctx.sources[1].buffer, ctx.sources[0].buffer);
  near(now + 40 + 128 / 44.1 - ctx.sources[1].offset * 1000, next.startTime);
  next();
  ctx.state = "suspended";
  fx.play({}, now, 510, false, site);
  now += 1000;
  await Promise.resolve();
  assert.equal(ctx.sources.length, 2);
});

test("repeated events overlap each other and the flip, and release independently", async () => {
  const ctx = audioContext();
  const isolated = { document: { hidden: false, addEventListener() {} }, performance: { now: () => 10 } };
  vm.runInNewContext(readFileSync(new URL("./flip-sound.js", import.meta.url), "utf8"), isolated);
  const fx = isolated.LichessFlipSound;
  const sound = { ctxPromise: Promise.resolve(ctx), getVolume: () => .5 };
  const play = channel => fx.play({ preset: "wood" }, 10, 300, false, sound, { channel, volume: .5 });
  const flip = play(undefined), check = play("check"), hover = play("hover");
  await Promise.resolve();
  const [a, b, c] = [ctx.sources[0], ctx.sources[2], ctx.sources[4]];
  const end = a.endTime;
  const next = play("hover");
  assert.equal(c.endTime, end, "retriggering does not truncate the previous voice");
  assert.equal(a.endTime, end);
  assert.equal(b.endTime, end);
  const d = ctx.sources[6];
  for (const source of ctx.sources.slice(2, 6)) source.onended();
  await Promise.all([check.finished, hover.finished]);
  fx.cancel();
  await flip.finished;
  assert.equal(a.endTime, 10.004);
  assert.equal(d.endTime, end, "the previous hover ending cannot cancel a new hover");
  fx.cancelAll();
  await next.finished;
  assert.equal(d.endTime, 10.004);
  assert.equal(b.endTime, end, "completed voices no longer receive cancellation");
});

test("audio unlock cannot replay a cancelled turn, and manual duration overrides sync", async t => {
  const ctx = audioContext();
  globalThis.document = { hidden: false };
  t.after(() => { delete globalThis.document; });
  const sound = { ctxPromise: Promise.resolve(ctx), getVolume: () => .5 };
  const start = performance.now() + 200;
  synth.play({}, start, 250, false, sound)();
  synth.play({ enabled: false }, start, 250, false, sound);
  synth.play({}, start, 250, false, { ...sound, theme: "silent" });
  await Promise.resolve();
  assert.equal(ctx.sources.length, 0);
  synth.play({ duration: 1100, sync: false }, start, 250, false, sound);
  await Promise.resolve();
  near(ctx.sources[0].endTime - ctx.sources[0].startTime, 1.1);
  synth.cancel();
});

test("buffered flip uses the visual clock only once, excluding long replays and victory fades", t => {
  const events = [];
  let cancelled = 0;
  globalThis.document = { timeline: { currentTime: 456 }, dispatchEvent() {} };
  globalThis.Animation = class { cancel() {} };
  t.mock.method(synth, "play", (...args) => { events.push(args); return () => cancelled++; });
  t.after(() => { delete globalThis.document; delete globalThis.Animation; });
  const face = () => ({ offsetWidth: 450, style: {}, animate() {
    return this.effect = { cancel() {}, effect: { getComputedTiming: () => ({ endTime: 1200 }) } };
  } });
  const a = face(), b = face();
  const config = { ...defaults, boardFlipThicknessPercent: 0 };
  const cancel = animateBufferedBoardFlip(a, b, config, () => {}, [{ getComputedTiming: () => ({ endTime: 5000 }) }]);
  assert.deepEqual(events[0], [{}, 456, 510, false]);
  cancel();
  assert.equal(cancelled, 1);
  animateBufferedBoardFlip(a, b, config, () => {}, [], { fade: true });
  assert.deepEqual(events[1], [{}, 1656, 255, false]);
  b.effect.onfinish();
  animateBoardFlip(b, config, () => b, () => {}, null, false, true);
  assert.deepEqual(events[2], [{}, 456, 255, false]);
  b.effect.onfinish();
  assert.equal(events.length, 3);
  assert.equal(cancelled, 1, "natural completion lets a longer custom sound finish");
});

test("only replay tracks trigger the sequence sound, starting at the edge for their precise duration", t => {
  const sounds = [];
  globalThis.document = { timeline: { currentTime: 100 } };
  globalThis.Animation = class { cancel() {} };
  globalThis.LichessSoundCatalog = {
    playReplay(duration, start) { sounds.push([duration, start]); return () => sounds.push("cancel"); }
  };
  t.after(() => { delete globalThis.LichessSoundCatalog; delete globalThis.Animation; delete globalThis.document; });
  const face = () => ({ offsetWidth: 450, style: {}, animate() { return this.effect = { cancel() {} }; } });
  const config = { ...defaults, boardFlipSound: {enabled:false}, boardFlipThicknessPercent: 0 };
  const run = durations => animateBufferedBoardFlip(face(), face(), config, () => {},
    durations.map(endTime => ({getComputedTiming: () => ({endTime})})));
  run([])();
  run([110, 110])();
  run([3200, 3200])();
  assert.deepEqual(sounds, [[110,355],"cancel",[3200,355],"cancel"]);
});

test("a loop renders one cycle, joins both channels and shapes the entire run just once", async () => {
  const ctx = audioContext(), pending = Promise.withResolvers();
  let renders = 0;
  const isolated = { document: { hidden: false, addEventListener() {} }, performance: { now: () => 10 },
    OfflineAudioContext: class {
      constructor(channels, length, sampleRate) {
        renders++;
        const data = Array.from({ length: channels }, (_, i) => {
          const samples = new Float32Array(length);
          samples.fill(i + 1, sampleRate * .2);
          return samples;
        });
        return { ...audioContext(), sampleRate, startRendering: async () => {
          await pending.promise;
          return { length, sampleRate, getChannelData: ch => data[ch] };
        } };
      }
    } };
  vm.runInNewContext(readFileSync(new URL("./flip-sound.js", import.meta.url), "utf8"), isolated);
  const fx = isolated.LichessFlipSound, channel = "movereplay";
  const patch = { duration:200, loop:true, sync:true };
  const play = duration => fx.play(patch, 120, duration, false, { ctx },
    { channel, volume:.5, envelope:{attackMs:100, releaseMs:300} });
  const cancelled = play(520);
  cancelled();
  const long = play(7140);
  assert.equal(ctx.sources.length, 0);
  pending.resolve();
  await new Promise(setImmediate);
  assert.equal(ctx.sources.length, 1, "an obsolete hover stays silent even after preparation");
  const source = ctx.sources[0];
  const events = src => src.output.gain.events.map(([type,v,t]) => [type,v,Math.round((t-src.startTime)*1000)]);
  assert.equal(source.loop, true);
  near(source.loopEnd, .2);
  near(source.endTime - source.startTime, 7.14);
  assert.deepEqual(events(source), [["set",0,0],["ramp",.5,100],["set",.5,6840],["ramp",0,7140]]);
  assert.equal(source.buffer.length, 48000 * .206);
  for (let ch = 0; ch < 2; ch++) {
    const data = source.buffer.getChannelData(ch);
    near(data[0], ch + 1);
    near(data[144], (ch + 1) / 2);
    near(data[288], 0);
  }
  source.onended();
  await long.finished;
  const short = play(32);
  const next = ctx.sources[1];
  assert.equal(renders, 1);
  assert.equal(source.buffer, next.buffer);
  near(next.endTime - next.startTime, .032);
  assert.deepEqual(events(next), [["set",0,0],["ramp",.5,8],["ramp",0,32]]);
  ctx.currentTime = next.startTime + .002;
  short();
  assert.equal(next.output.gain.events.at(-2)[0], "hold", "cancellation never jumps to full volume");
  near(next.endTime, ctx.currentTime + .004);
  await short.finished;
});

test("a linked file repeats to the exact replay end and cancellation fades it immediately", t => {
  const ctx = audioContext();
  globalThis.document = { hidden: false };
  t.after(() => { delete globalThis.document; });
  const buffer = { duration: .12 };
  const stop = synth.play(undefined, performance.now(), 0, false, { ctx }, { channel:"movereplay", buffer, loopMs:4500 });
  assert.equal(ctx.sources[0].loop, true);
  near(ctx.sources[0].endTime - ctx.sources[0].startTime, 4.5);
  ctx.currentTime += .1;
  stop();
  near(ctx.sources[0].endTime, 10.104);
});

test("game waits for both faces, then applies the MAIN audio reply to the entire buffered turn", async t => {
  const document = globalThis.document = Object.assign(new EventTarget(), { timeline: { currentTime: 820 } });
  document.documentElement = { hasAttribute: () => false };
  delete globalThis.LichessFlipSound;
  const replay = [];
  globalThis.Animation = class { constructor() { replay.push(this); } pause() {} cancel() {} };
  t.after(() => { delete globalThis.Animation; delete globalThis.document; globalThis.LichessFlipSound = synth; });
  const calls = [];
  const sound = { play() {}, move() {}, resolvePath: () => null };
  let warming = false;
  const context = { window: { site: { sound }, addEventListener() {} }, document, CustomEvent, performance,
    LichessFlipSound: {
      warming: () => warming,
      prepare(patch, site, duration, reverse) { calls.push([patch.preset, site === sound, duration, reverse]); },
      play(patch, start, duration, reverse, site) {
        calls.push([patch.preset, start, duration, reverse, site === sound]);
        return Object.assign(() => calls.push("cancel"), { startTime: 1055 });
      },
    } };
  vm.runInNewContext(readFileSync(new URL("./sounds-main.js", import.meta.url), "utf8"), context);
  const config = { ...defaults, boardFlipThicknessPercent: 0, boardFlipSound: { preset: "chime" } };
  document.dispatchEvent(new CustomEvent("lfs-flip-prime", {
    detail: JSON.stringify({ patch: config.boardFlipSound, duration: 510, reverse: false }),
  }));
  const face = () => ({ offsetWidth: 512, style: {}, animate() {
    const { promise, resolve } = Promise.withResolvers();
    return this.motion = { ready: promise, resolve, pause() { this.paused = true; }, cancel() {} };
  } });
  const a = face(), b = face();
  let edge;
  const paint = Promise.withResolvers();
  const start = () => animateBufferedBoardFlip(a, b, config, () => {}, [{ getComputedTiming: () => ({ endTime: 220 }) }],
    { waitForPaint: paint.promise, onEdge: time => { edge = time; } });
  const cancel = start();
  assert.ok(a.motion.paused && b.motion.paused);
  a.motion.resolve();
  await Promise.resolve();
  assert.deepEqual(calls, [["chime", true, 510, false]]);
  document.timeline.currentTime = 1000;
  b.motion.resolve();
  await new Promise(setImmediate);
  assert.equal(calls.length, 1, "the previous page still covers the board");
  paint.resolve();
  await cancel.ready;
  assert.deepEqual(calls[1], ["chime", 1000, 510, false, true]);
  assert.equal(a.motion.startTime, 1055);
  assert.equal(b.motion.startTime, 1055);
  assert.equal(replay[0].startTime, 1310);
  a.motion.onfinish();
  assert.equal(edge, 1310);
  cancel();
  assert.equal(calls[2], "cancel");
  const early = start();
  early();
  a.motion.resolve();
  b.motion.resolve();
  await early.ready;
  assert.equal(calls.length, 3, "an aborted paint never starts sound");

  // An audio device stuck at zero latency must not keep the board frozen.
  warming = true;
  let now = 1000, frames = 0;
  t.mock.method(performance, "now", () => now);
  globalThis.requestAnimationFrame = callback => {
    frames++;
    document.timeline.currentTime = now += 16;
    callback(now);
  };
  t.after(() => { delete globalThis.requestAnimationFrame; });
  const delayed = start();
  a.motion.resolve();
  b.motion.resolve();
  await delayed.ready;
  assert.equal(frames, 2);
  assert.deepEqual(calls[3], ["chime", 1032, 510, false, true]);
  assert.equal(calls.length, 4);
  delayed();
});

test("puzzle move suppression is scoped to the intro and leaves result and normal move sounds alone", async () => {
  const calls = [], events = {}, attrs = new Set();
  const sound = { play: name => calls.push(name), move: data => calls.push(data.san),
    resolvePath: () => null };
  const document = { documentElement: { hasAttribute: key => attrs.has(key) },
    addEventListener(name, fn) { events[name] = fn; } };
  const location = { pathname: "/training/Ab123" };
  const context = { window: { site: { sound }, addEventListener() {} }, location, document, console, URL,
    performance, LichessFlipSound: { play() { calls.push("flip"); return () => calls.push("stop"); } } };
  vm.runInNewContext(readFileSync(new URL("./sounds-main.js", import.meta.url), "utf8"), context);
  for (const key of ["data-lfs-playlist-flip", "data-lfs-playlist-waiting", "data-lfs-puzzle-intro-active"]) {
    attrs.add(key);
    await sound.move({ san: "exd5+" });
    await sound.play("check");
    await sound.play("capture");
    await sound.play("move");
    attrs.delete(key);
  }
  await sound.move({ san: "Nf3" });
  attrs.add("data-lfs-puzzle-intro-active");
  await sound.play("victory");
  location.pathname = "/";
  await sound.play("move");
  events["lfs-flip-sound"]({ detail: JSON.stringify({ id: 8, start: performance.now(), duration: 400 }) });
  events["lfs-flip-cancel"]({ detail: 7 });
  events["lfs-flip-cancel"]({ detail: 8 });
  assert.deepEqual(calls, ["Nf3", "victory", "move", "flip", "stop"]);
});
