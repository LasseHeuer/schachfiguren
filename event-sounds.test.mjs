import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import "./flip-sound.js";

const script = file => readFileSync(new URL(file, import.meta.url), "utf8");

function fixture() {
  const calls = [], prepared = [], attrs = new Set();
  const document = Object.assign(new EventTarget(), {
    hidden: false, documentElement: { hasAttribute: key => attrs.has(key) },
  });
  const location = { origin: "https://lichess.org", pathname: "/analysis" };
  const window = new EventTarget();
  window.postMessage = data => window.dispatchEvent(Object.assign(new Event("message"), {
    source: window, origin: location.origin, data,
  }));
  const sound = {
    theme: "standard", getVolume: () => .6, resolvePath: () => null,
    play(name, volume) { calls.push(["original", name, volume]); },
    move(options) { calls.push(["native", options.san, options.volume]); },
    url: path => "https://lichess.org/" + path,
    load: (name, url) => calls.push(["load", name, url]),
  };
  window.site = { sound };
  const fx = {
    prepare(patch, site, duration, reverse, key) { prepared.push([key, patch.preset, duration]); },
    play(patch, start, duration, reverse, site, options) {
      assert.equal(site, sound);
      calls.push([options.channel, patch.preset, options.volume, duration, start]);
    },
    cancel(key) { calls.push(["cancel", key]); },
    cancelAll() { calls.push(["cancelAll"]); },
  };
  // The catalog only exists in the isolated world.
  const isolated = { document, CustomEvent };
  vm.runInNewContext(script("sound-catalog.js"), isolated);
  const catalog = isolated.LichessSoundCatalog;
  vm.runInNewContext(script("sounds-main.js"), { document, window, location, CustomEvent, URL, console,
    performance: { now: () => 100 }, LichessFlipSound: fx });
  const configure = (saved, enabled = true) => {
    const settings = catalog.configure(saved, { defenseHighlightDurationMs: 480, moveAnimationDuration: 210 });
    window.postMessage({ channel: "lfs-sound-settings", enabled, settings, files: { "test.wav": "chrome-extension://fixture/test.wav" } });
    return settings;
  };
  return { document, window, sound, catalog, configure, calls, prepared, attrs, location, fx };
}
const synth = { source: "synth" };

test("hidden tabs and visible unfocused local games discard moves, results, replay and delayed files", async () => {
  for (const hidden of [true, false]) {
    const { document, window, configure, catalog, sound, calls, fx } = fixture();
    const file = Promise.withResolvers();
    let focused = true;
    document.hasFocus = () => focused;
    document.getElementById = id => id === "lfs-maia-game-page" ? {} : null;
    sound.load = () => file.promise;
    fx.play = (_, start, duration, reverse, site, options) => {
      calls.push(options?.channel ?? "flip");
      return () => calls.push("stop");
    };
    configure({ move:synth, capture:{ source:"custom:test.wav" }, victory:synth, movereplay:synth,
      genericnotify:synth, select:synth });
    const send = detail => document.dispatchEvent(new CustomEvent("lfs-local-sound", {detail:JSON.stringify(detail)}));
    const local = data => window.postMessage({channel:"lfs-maia-sound", ...data});
    const flip = () => document.dispatchEvent(new CustomEvent("lfs-flip-sound", {
      detail:JSON.stringify({id:1, start:100, duration:500, patch:{}}),
    }));
    send({san:"e4"});
    catalog.playReplay(2000, 100);
    flip();
    const loading = sound.play("capture");
    assert.deepEqual(calls.splice(0), ["move","movereplay","flip"]);
    focused = false;
    document.hidden = hidden;
    if (hidden) document.dispatchEvent(new Event("visibilitychange"));
    else window.dispatchEvent(new Event("blur"));
    assert.deepEqual(calls.splice(0), ["stop","stop",["cancelAll"]]);
    for (let i = 0; i < 3; i++) {
      send({san:"d4"});
      local({san:"e5"});
      local({name:"victory"});
      await sound.move({san:"Nf6"});
      await sound.play("check");
      await sound.play("genericNotify");
      catalog.emit("select");
      catalog.playReplay(800, 100);
      flip();
    }
    focused = true;
    document.hidden = false;
    window.dispatchEvent(new Event("focus"));
    file.resolve({buffer:{}});
    await loading;
    assert.deepEqual(calls, [], "no playback or catch-up after returning");
    send({san:"d4"});
    local({name:"victory"});
    assert.deepEqual(calls, ["move","victory"]);
  }
});

test("focus loss clears early local moves but keeps lobby alerts, popup auditions and disabled-site audio", async () => {
  const { document, window, sound, configure, calls } = fixture();
  window.postMessage({channel:"lfs-maia-sound", san:"Nf6"});
  document.hasFocus = () => false;
  window.dispatchEvent(new Event("blur"));
  configure({move:synth, genericnotify:synth});
  window.addEventListener("message", ({data}) => {
    if (data.channel === "lfs-audio-play") {
      calls.push("pairing");
      window.postMessage({channel:"lfs-audio-result", id:data.id, ok:true});
    }
  });
  await sound.play("genericNotify");
  window.postMessage({channel:"lfs-sound-preview", name:"move", source:"website"});
  assert.deepEqual(calls.splice(0), [["cancelAll"], "pairing", ["original","move",1]]);
  configure({}, false);
  await sound.move({san:"c5"});
  assert.deepEqual(calls, [["cancelAll"],["native","c5",undefined]]);
});


test("every sound has a valid independent template and a working playback route", async () => {
  const { catalog, configure, sound, calls, window } = fixture();
  const keys = catalog.events.map(event => event.key);
  assert.equal(new Set(keys).size, keys.length);
  const saved = Object.fromEntries(keys.map(key => [key, synth]));
  configure(saved);
  window.addEventListener("message", ({ data }) => {
    if (data.channel !== "lfs-audio-play") return;
    assert.equal(data.url, null);
    assert.equal(data.volume, .6);
    calls.push(["genericnotify"]);
    window.postMessage({ channel: "lfs-audio-result", id: data.id, ok: true });
  });
  for (const event of catalog.events) {
    assert.equal(LichessFlipSound.normalize(event.patch).preset, event.patch.preset);
    if (event.kind === "board") catalog.emit(event.key);
    else await sound.play(event.id);
    assert.deepEqual(calls.splice(0).map(call => call[0]), [event.key]);
  }
});

test("hover follows the glow duration, keeping inactive presets out of the page", () => {
  const { catalog, configure, prepared, calls, document, attrs, location, sound } = fixture();
  const saved = { hover: { source: "synth", patch: { preset: "tick", variants: { air: {} } } } };
  const active = configure(saved);
  assert.equal(active.hover.patch.variants, undefined);
  assert.ok(saved.hover.patch.variants.air);
  assert.deepEqual(prepared, [["hover", "tick", 480]]);
  catalog.emit("hover", 530);
  catalog.emit("select");
  assert.deepEqual(calls.splice(0), [["hover", "tick", 1, 530, 100]]);
  document.hidden = true;
  catalog.emit("hover");
  document.hidden = false;
  sound.theme = "silent";
  catalog.emit("hover");
  sound.theme = "standard";
  attrs.add("data-lfs-disabled");
  catalog.emit("hover");
  attrs.clear();
  location.pathname = "/training/test";
  attrs.add("data-lfs-puzzle-intro-active");
  catalog.emit("hover");
  attrs.clear();
  for (const detail of ["bad", "null", '{"key":"move"}', '{"key":"unknown"}']) {
    document.dispatchEvent(new CustomEvent("lfs-board-sound", {detail}));
  }
  assert.deepEqual(calls, []);
  configure({hover:{source:"off"}});
  catalog.emit("hover");
  assert.deepEqual(calls, [["cancel", "hover"]]);
});

test("one replay cue follows the actual duration, including puzzle intros and interrupted runs", () => {
  const { catalog, configure, calls, fx, attrs, location, sound } = fixture();
  const play = fx.play;
  fx.play = (...args) => { play(...args); return () => calls.push(["stop"]); };
  configure({});
  assert.equal(catalog.playReplay(200, 150), undefined);
  const active = configure({ movereplay:synth });
  assert.equal(active.movereplay.patch.sync, true);
  assert.equal(catalog.playReplay(0, 150), undefined);
  location.pathname = "/training/example";
  attrs.add("data-lfs-puzzle-intro-active");
  const stop = catalog.playReplay(5200, 355);
  const other = catalog.playReplay(43, 400);
  stop();
  other();
  assert.deepEqual(calls.splice(0), [["movereplay","air",1,5200,355], ["stop"],
    ["movereplay","air",1,43,400], ["stop"]]);
  configure({ movereplay:{ ...synth, patch:{ preset:"tick", sync:false, duration:110 } } });
  catalog.playReplay(3500, 500);
  assert.deepEqual(calls.splice(0), [["movereplay","tick",1,110,500]]);
  sound.theme = "silent";
  catalog.playReplay(200, 550);
  assert.deepEqual(calls, [["stop"]]);
});

test("a loop uses the actual run length even when the previous setting was one-shot", () => {
  const { catalog, configure, calls, fx } = fixture();
  const patch = { loop:true, sync:false, duration:210 };
  const envelope = { attackMs:25, releaseMs:125 };
  const active = configure({ movereplay:{ ...synth, patch, envelope }, move:{ ...synth, patch } });
  assert.equal(active.move.patch.loop, undefined);
  fx.play = (value, start, ms, reverse, site, options) => {
    calls.push([value.loop, value.duration, ms, { ...options.envelope }]);
  };
  catalog.playReplay(7100, 150);
  catalog.playReplay(35, 155);
  assert.deepEqual(calls, [[true,210,7100,envelope], [true,210,35,envelope]]);
});

test("a late file load cannot resurrect a cancelled replay and file sync follows the entire run", async () => {
  const { catalog, configure, calls, fx, sound } = fixture();
  const pending = Promise.withResolvers();
  sound.load = () => pending.promise;
  const envelope = { attackMs:12, releaseMs:50 };
  fx.play = (_, start, ms, reverse, site, options) =>
    calls.push([options.channel, options.volume, options.loopMs, start, { ...options.envelope }]);
  configure({ movereplay:{ source:"custom:test.wav", volume:40, sync:true, envelope } });
  const cancel = catalog.playReplay(1234, 150);
  cancel();
  pending.resolve({ buffer:{} });
  await new Promise(setImmediate);
  assert.deepEqual(calls, []);
  catalog.playReplay(4321, 200);
  await new Promise(setImmediate);
  assert.deepEqual(calls, [["movereplay",.4,4321,200,envelope]]);
});

test("SAN overrides keep checks and mates separate and special moves inherit unless configured", async () => {
  const { calls, configure, sound } = fixture();
  const base = { move:synth, capture:synth, check:synth, checkmate:synth };
  configure(base);
  await sound.move({san:"exd5+", volume:.42});
  assert.deepEqual(calls.splice(0), [["capture","impact",.42,210,100],["check","chime",.42,350,100]]);
  await sound.move({san:"O-O-O"});
  await sound.move({san:"fxg8=Q#"});
  await sound.move({san:"N@d5"});
  assert.deepEqual(calls.splice(0).map(c=>c[0]), ["move","capture","checkmate","move"]);
  configure({...base, castle:synth, promotion:synth, drop:synth});
  for (const san of ["O-O+", "0-0-0", "fxg8=Q#", "d1N", "N@d5", "Nxe5", "e4"]) await sound.move({san});
  assert.deepEqual(calls.splice(0).map(c=>c[0]), ["castle","check","castle","promotion","checkmate","promotion","drop","capture","move"]);
  await sound.move({name:"check",san:"Nxe5+"});
  assert.deepEqual(calls.map(c=>c[0]), ["check"]);
});

test("original, muted, music-filtered and disabled events do not double-play", async () => {
  const { calls, configure, sound } = fixture();
  configure({ move:{source:"website",volume:30}, capture:{source:"off"}, check:synth });
  await sound.move({san:"e4"});
  await sound.play("move",.5);
  await sound.move({san:"Rxf7+"});
  await sound.move({san:"Rxf7+",filter:"music"});
  assert.deepEqual(calls.splice(0), [["native","e4",undefined],["original","move",.15],
    ["check","chime",1,350,100],["native","Rxf7+",undefined]]);
  sound.theme = "music";
  await sound.move({san:"Rxh7+",filter:"game"});
  await sound.move({san:"Rxh7+",filter:"music"});
  assert.deepEqual(calls.splice(0).map(c=>c[0]), ["native","check"]);
  configure({ move:synth }, false);
  await sound.play("move");
  await sound.move({san:"d4"});
  assert.deepEqual(calls.map(c=>c[0]), ["cancelAll","original","native"]);
});

test("a move resolves without waiting for a long or suspended voice", async () => {
  const { sound, configure, fx } = fixture();
  configure({ move: synth });
  const pending = Promise.withResolvers();
  fx.play = () => ({ finished: pending.promise });
  const result = await Promise.race([sound.move({ san: "e4" }).then(() => "scheduled"),
    new Promise(resolve => setImmediate(() => resolve("blocked")))]);
  pending.resolve();
  assert.equal(result, "scheduled");
});

test("custom files and pack volumes remain independent of inactive synth patches", async () => {
  const { calls, configure, sound, catalog } = fixture();
  configure({ hover:{source:"custom:test.wav", volume:40, patch:{preset:"chime"}},
    move:{source:"pack:standard",volume:20}, capture:synth });
  catalog.emit("hover");
  await new Promise(setImmediate);
  await sound.play("move", .5);
  assert.deepEqual(calls, [
    ["load","lfs:hover:custom:test.wav","chrome-extension://fixture/test.wav"],
    ["original","lfs:hover:custom:test.wav",.4],
    ["load","lfs:move:pack:standard","https://lichess.org/standard/Move.mp3"],
    ["original","lfs:move:pack:standard",.1],
  ]);
});

test("local captures use one synchronous timestamp, even when followed by a flip", () => {
  const { calls, configure, document, catalog, fx, prepared } = fixture();
  configure({capture:synth, check:synth});
  const capture = () => document.dispatchEvent(new CustomEvent("lfs-local-sound", {
    detail: JSON.stringify({san:"exd5+", assignedOnly:true}),
  }));
  capture();
  assert.deepEqual(calls.splice(0), [["capture","impact",1,210,100],["check","chime",1,350,100]]);
  configure({capture:{source:"website"}, check:synth});
  assert.deepEqual(calls.splice(0), [["cancel","capture"]]);
  capture();
  assert.deepEqual(calls.splice(0).map(call => call[0]), ["check"]);
  const patch = LichessFlipSound.normalize({preset:"wood"});
  catalog.primeFlip(patch, 510, false);
  assert.equal(prepared.at(-1)[1], "wood");
  const primeId = catalog.preparedFlipId(patch);
  assert.ok(primeId);
  assert.equal(catalog.preparedFlipId({...patch}), undefined);
  const play = id => document.dispatchEvent(new CustomEvent("lfs-flip-sound", {
    detail: JSON.stringify({id:3, primeId:id, start:100, duration:510, reverse:false}),
  }));
  const played = [];
  fx.play = value => { played.push(value.preset); };
  play(primeId);
  play(primeId + 1);
  assert.deepEqual(played, ["wood"]);
});

test("Self Play before a flip plays only assigned synth sounds, including queued results", () => {
  const { calls, configure, window, catalog } = fixture();
  const send = data => window.postMessage({channel:"lfs-maia-sound", ...data});
  assert.equal(catalog.hasMoveSynth(), false);
  send({san:"exd5+",synthOnly:true});
  send({name:"victory"});
  assert.deepEqual(calls, []);
  configure({check:synth, victory:synth});
  assert.ok(catalog.hasMoveSynth());
  send({san:"e4",synthOnly:true});
  send({san:"e4"});
  assert.deepEqual(calls.map(c=>c[0]), ["check","victory","native"]);
});
