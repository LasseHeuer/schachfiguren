// Optional integration test. Start a temporary Chromium profile with the unpacked
// extension. The board and site sound calls are local fixtures, never a live game.
const { launchExtension } = require("./extension-fixture.cjs");
const assert = require("node:assert/strict");

const board = `<!doctype html><meta charset="utf-8">
<style>cg-board, cg-container, .cg-wrap, .main-board {display:block;position:relative;width:560px;height:560px}
piece, square {display:block;position:absolute;width:12.5%;height:12.5%}</style>
<body class="is2d" data-board><main class="analyse"><div class="main-board analyse__board">
<div class="cg-wrap orientation-white"><cg-container><cg-board class="turn-white">
<piece class="white pawn" style="transform:translate(400%,600%)"></piece>
<piece class="white bishop" style="transform:translate(500%,700%)"></piece>
<piece class="white king" style="transform:translate(400%,700%)"></piece>
<piece class="black king" style="transform:translate(400%,0%)"></piece>
</cg-board></cg-container></div></div></main></body>`;

(async () => {
  const ctx = await launchExtension();
  const errors = [];
  ctx.on("page", page => page.on("pageerror", e => errors.push(e.stack)));
  ctx.setDefaultTimeout(5000);
  try {
    const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker");
    // Exercise activating events from a pre-existing, unassigned profile.
    await worker.evaluate(() => chrome.storage.local.set({ soundSettings: {}, boardFlipSound: {}, analysisEnabled: true }));
    const popup = await ctx.newPage();
    await popup.setViewportSize({ width: 340, height: 600 });
    await popup.goto(new URL("popup.html", worker.url()).href);
    await popup.click("#tab-sounds");
    await popup.waitForSelector(".sound-select-trigger");
    const choose = key => popup.selectOption("#sound-event", key);
    const activate = async key => {
      await choose(key);
      await popup.click(".sound-actions [aria-pressed=false]");
    };
    const storage = () => popup.evaluate(async () => (await chrome.storage.local.get("soundSettings")).soundSettings);
    await popup.click(".sound-select-trigger");
    await popup.locator(".sound-option", { hasText: "Klangmodul" }).hover();
    await popup.click(".sound-select-trigger");
    assert.equal((await storage())?.hover, undefined, "auditioning a source must not apply it");
    await activate("hover");
    await popup.waitForSelector("#event-synth-preset option", { state: "attached" });
    assert.equal(await popup.inputValue("#event-synth-preset"), "shimmer");
    assert.equal(await popup.isChecked("#event-synth-sync"), true);
    assert.equal(await popup.locator("#event-synth-ms").textContent(), "700 ms");
    await popup.click("#event-synth-add");
    const edited = (await storage()).hover.patch;
    await popup.selectOption("#event-synth-preset", "air");
    await popup.selectOption("#event-synth-preset", "shimmer");
    assert.deepEqual((await storage()).hover.patch.points, edited.points);
    await popup.click('#sound-editor [data-lane="pitch"]');
    await popup.locator("#event-synth-spread").press("ArrowRight");
    await popup.locator("#event-synth-spread").press("PageUp");
    assert.ok(await popup.locator("#sound-editor .synth-band").getAttribute("d"));
    await popup.click("#event-synth-variation");
    await popup.click("#event-synth-add");
    await popup.fill("#event-synth-value", "0");
    await popup.press("#event-synth-value", "Enter");
    const spread = (await storage()).hover.patch.spread.pitch;
    assert.ok(spread.amount > 0);
    assert.deepEqual(spread.points, [[0,100],[.5,0],[1,100]]);
    assert.deepEqual((await storage()).hover.patch.points, edited.points);
    assert.ok(await popup.locator("#sound-editor .synth-depth").getAttribute("d"));
    await popup.click("#event-synth-variation");
    await popup.click('#sound-editor [data-lane="high"]');
    assert.equal(await popup.inputValue("#event-synth-spread"), "0");
    await popup.click('#sound-editor [data-lane="pitch"]');
    assert.equal(await popup.inputValue("#event-synth-spread"), String(spread.amount));
    if (process.env.SOUND_SCREENSHOT) await popup.screenshot({path:process.env.SOUND_SCREENSHOT});
    assert.ok(await popup.evaluate(() => document.documentElement.scrollWidth <= 340));
    assert.equal(await popup.isVisible("#event-synth-loop"), false);
    await popup.click('#sound-editor [data-lane="level"]');
    await activate("movereplay");
    await popup.uncheck("#event-synth-sync");
    await popup.check("#event-synth-loop");
    assert.ok(await popup.isChecked("#event-synth-sync") && await popup.isDisabled("#event-synth-sync"));
    assert.equal(await popup.textContent("#event-synth-ms"), "320 ms");
    await popup.locator("#replay-attack").press("ArrowRight");
    await popup.locator("#replay-release").press("ArrowLeft");
    assert.deepEqual((await storage()).movereplay.envelope, { attackMs:6, releaseMs:4 });
    const curve = popup.locator("#sound-editor .synth-graph");
    await curve.press("ArrowUp");
    const { points } = (await storage()).movereplay.patch;
    assert.ok(Object.values(points).every(list => list[0][1] === list.at(-1)[1]));
    assert.ok(points.level[0][1] > 0);
    for (let i = 1; i < points.level.length; i++) await curve.press("PageDown");
    await popup.fill("#event-synth-value", "62");
    await popup.press("#event-synth-value", "Enter");
    assert.equal((await storage()).movereplay.patch.points.level[0][1], 62);
    await popup.uncheck("#event-synth-loop");
    assert.equal(await popup.isChecked("#event-synth-sync"), false);
    await curve.press("ArrowDown");
    assert.notEqual((await storage()).movereplay.patch.points.level.at(-1)[1], 62);
    await popup.check("#event-synth-loop");
    await activate("move");
    await popup.selectOption("#sound-copy", "movereplay");
    assert.ok(!(await storage()).move.patch.loop);
    assert.equal(await popup.isVisible("#event-synth-loop"), false);
    await popup.selectOption("#sound-copy", "hover");
    assert.deepEqual((await storage()).move.patch.points, edited.points);
    assert.deepEqual((await storage()).move.patch.spread.pitch, spread);
    await popup.selectOption("#event-synth-preset", "wood");
    await popup.click(".sound-select-trigger");
    await popup.getByRole("option", {name:/choose.wav/}).click();
    assert.equal((await storage()).move.source, "custom:choose.wav");
    await activate("move");
    assert.equal(await popup.inputValue("#event-synth-preset"), "wood");
    await popup.click(".sound-actions [aria-pressed=true]");
    assert.equal((await storage()).move.source, "custom:choose.wav");
    await activate("move");
    await activate("capture");
    await activate("check");
    assert.equal(await popup.locator("#event-synth-sync").isVisible(), false);
    await popup.click("#open-flip-synth");
    await popup.waitForSelector("#synth-preset option", { state: "attached" });
    assert.equal(await popup.inputValue("#synth-preset"), "air");
    await popup.click("#tab-sounds");
    await popup.reload();
    await popup.waitForSelector(".sound-select-trigger");
    await choose("hover");
    assert.deepEqual((await storage()).hover.patch.points, edited.points);
    assert.ok((await storage()).hover.patch.variants.air);
    console.log("Popup, patch editing, presets, copy, file switch, reload and independent flip passed");
    await popup.click("#sound-room-page");
    await popup.waitForSelector("#room-response[aria-label]");
    await popup.getByRole("button", {name:"Saal", exact:true}).click();
    await popup.locator("#room-mix").press("ArrowRight");
    await popup.locator("#room-decay").press("ArrowRight");
    await popup.waitForSelector('#room-response[aria-label*="2,16 s"]');
    await popup.click("#room-play");
    if (process.env.SOUND_SCREENSHOT) await popup.screenshot({path:process.env.SOUND_SCREENSHOT.replace(".png", "-room.png")});
    assert.ok(await popup.evaluate(() => document.documentElement.scrollWidth <= 340));
    const ir = await popup.evaluate(async () => {
      const room = LichessReverb, { soundReverb } = await chrome.storage.local.get("soundReverb");
      const dry = await room.response({enabled:false});
      const wet = await room.response(soundReverb);
      const samples = wet.getChannelData(0), right = wet.getChannelData(1);
      const power = data => data.reduce((p,x) => p+x*x, 0);
      return { soundReverb, dry: power(dry.getChannelData(0)), direct:samples[0],
        silence:power(samples.subarray(1,1250)), wet:power(samples.subarray(1400)),
        early:power(samples.subarray(5000,10000)), late:power(samples.subarray(75000,80000)),
        stereo:power(samples.map((v,i) => v-right[i])) };
    });
    console.log("Impulse response", ir);
    assert.deepEqual(ir.soundReverb, {enabled:true, mix:24, decay:2160, predelay:27, damping:37});
    assert.equal(ir.dry, 1);
    assert.ok(ir.direct > .9 && ir.direct < 1 && ir.silence < 1e-10);
    assert.ok(ir.wet > .005 && ir.stereo > .005 && ir.early > 100 * ir.late && ir.late > 0);
    await popup.click("#room-enabled");
    await popup.waitForSelector('#room-response[aria-label*="kein Hall"]');
    await popup.reload();
    await popup.click("#sound-room-page");
    await popup.waitForSelector('#room-response[aria-label*="kein Hall"]');
    assert.equal(await popup.isChecked("#room-enabled"), false);
    assert.equal(await popup.inputValue("#room-mix"), "24");
    await popup.click("#room-enabled");
    await popup.click("#sound-events-page");
    const levels = await popup.evaluate(async () => {
      const fx = LichessFlipSound;
      const levels = {};
      for (const preset of Object.keys(fx.presets)) {
        const c = new OfflineAudioContext(2, 24000, 48000);
        fx.synthesize(c, fx.normalize({preset}), 0, .5);
        const waveform = (await c.startRendering()).getChannelData(0);
        levels[preset] = Math.max(...waveform.map(Math.abs));
      }
      return levels;
    });
    console.log("Rendered sample peaks", levels);
    assert.ok(Object.values(levels).every(level => level > .001 && level < 1));
    const page = await ctx.newPage();
    await page.route("https://**/*", route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: "text/html", body: board }) : route.abort());
    await page.goto("https://lichess.org/analysis");
    await page.waitForSelector("html[data-lfs-ready]", {state:"attached"});
    await page.evaluate(() => {
      window.calls = [];
      const synth = LichessFlipSound;
      const original = synth.play;
      synth.play = (...args) => {
        const voice = original(...args);
        calls.push([args[5]?.channel, args[2], !!voice]);
        return voice;
      };
      const ctx = new AudioContext();
      const convolver = ctx.createConvolver.bind(ctx);
      window.rooms = 0;
      ctx.createConvolver = () => { rooms++; return convolver(); };
      const node = ctx.createGain(), connect = node.connect.bind(node);
      node.connect(ctx.destination);
      window.siteConnections = 0;
      node.connect = dest => {
        if (dest === LichessReverb.input(ctx)) siteConnections++;
        return connect(dest);
      };
      window.fileLoads = [];
      const sample = { node, buffer: ctx.createBuffer(1, ctx.sampleRate / 5, ctx.sampleRate) };
      window.site = { sound: { ctx, ctxPromise:Promise.resolve(ctx), getVolume:()=>.65, theme:"standard",
        load: async name => { fileLoads.push(name); return sample; },
        resolvePath:()=>null, play:name => calls.push(["original", name]), move:opts => calls.push(["native move",opts.san]) } };
    });
    await page.mouse.click(10, 10);
    await page.locator("cg-board > piece.pawn").first().hover();
    await page.waitForFunction(() => window.calls.length > 0);
    await page.waitForSelector("piece[data-lfs-defense-highlight]", {state: "attached"});
    await page.locator("cg-board > piece.pawn").first().hover();
    await page.evaluate(async () => {
      await site.sound.move({san:"exd5+"});
      await site.sound.move({san:"e4"});
    });
    const calls = await page.evaluate(() => window.calls);
    console.log("Board", calls);
    assert.deepEqual(calls.map(c=>c[0]), ["hover","capture","check","move"]);
    assert.ok(calls.every(c => c[2]));
    assert.equal(calls[0][1], 700);
    await page.locator("cg-board > piece.black.king").hover();
    await page.waitForFunction(() => calls.filter(c => c[0] === "hover").length === 2);
    await page.mouse.move(10, 10);
    await popup.evaluate(() => chrome.storage.local.set({ disableAnimations: true }));
    await page.waitForSelector("html[data-lfs-disable-animations]", { state: "attached" });
    await page.locator("cg-board > piece.pawn").hover();
    await page.waitForFunction(() => calls.filter(c => c[0] === "hover").length === 3);
    await page.mouse.move(10, 10);
    console.log("Unconnected pieces and hover with animations disabled passed");
    await page.evaluate(() => {
      window.configured = new Promise(resolve => {
        window.addEventListener("message", e => {
          if (e.data?.channel === "lfs-sound-settings" && e.data.settings.genericnotify) resolve(true);
        });
      });
      window.calls.length = 0;
    });
    await popup.evaluate(async () => {
      const { soundSettings } = await chrome.storage.local.get("soundSettings");
      for (const key of ["select", "previewon", "previewmove", "snapshotsave", "snapshotload", "genericnotify"]) {
        soundSettings[key] = { source: "synth" };
      }
      await chrome.storage.local.set({ soundSettings });
    });
    await page.waitForFunction(() => window.configured);
    await page.evaluate(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", {
        bubbles: true, cancelable: true, code: "AltRight", key: "AltGraph", ctrlKey: true, altKey: true,
      }));
    });
    await page.waitForFunction(() => calls.some(([key]) => key === "previewon"));
    const bounds = await page.locator("cg-board.turn-white").first().boundingBox();
    const clickSquare = async row => page.mouse.click(bounds.x + bounds.width * 4.5 / 8,
      bounds.y + bounds.height * (row + .5) / 8);
    await clickSquare(6);
    await clickSquare(4);
    await page.waitForFunction(() => calls.some(([key]) => key === "previewmove"));
    await page.keyboard.press("1");
    await page.keyboard.press("s");
    await page.locator("#lfs-preview-snapshots [data-base]").evaluate(button => button.click());
    await page.locator("#lfs-preview-snapshots [data-slot]").evaluate(button => button.click());
    const preview = await page.evaluate(() => calls.map(([key]) => key));
    console.log("Preview", preview);
    assert.deepEqual(preview.filter(key => key !== "select"), ["previewon", "previewmove", "snapshotsave", "snapshotload", "snapshotload"]);
    const notified = await page.evaluate(() => site.sound.play("genericNotify"));
    assert.equal(notified, true);
    console.log("Across-navigation notification accepted");

    const burst = await page.evaluate(async () => {
      const fx = LichessFlipSound, original = fx.play;
      const voices = [], starts = [];
      fx.play = (...args) => {
        const voice = original(...args);
        voices.push(voice);
        starts.push(args[1]);
        return voice;
      };
      const emit = (key, data) => document.dispatchEvent(new CustomEvent(key, {detail:JSON.stringify(data)}));
      emit("lfs-flip-prime", {patch:{preset:"air"},duration:510,reverse:false,primeId:7});
      await new Promise(resolve => setTimeout(resolve, 120));
      calls.length = starts.length = voices.length = 0;
      emit("lfs-board-sound", { key:"select" });
      emit("lfs-local-sound", { san:"exd5+", assignedOnly:true });
      emit("lfs-local-sound", { san:"Qxf7+", assignedOnly:true });
      emit("lfs-flip-sound", {id:123, primeId:7, start:performance.now(), duration:510, reverse:false});
      const completed = [];
      voices.forEach((v,i) => v.finished.then(() => completed.push(i)));
      await Promise.resolve();
      const early = completed.slice();
      fx.play = original;
      const keys = calls.map(c=>c[0] ?? "flip");
      const scheduled = voices.map(v=>v.startTime);
      await Promise.all(voices.map(v=>v.finished));
      await site.sound.load("victory");
      await site.sound.load("victory");
      return { keys, early, scheduled, starts, rooms, siteConnections };
    });
    console.log("Rapid board voices", burst);
    assert.deepEqual(burst.keys, ["select","capture","check","capture","check","flip"]);
    assert.deepEqual(burst.early, []);
    assert.ok(burst.scheduled.every(Number.isFinite));
    assert.equal(burst.starts[1], burst.starts[2]);
    assert.equal(burst.starts[3], burst.starts[4]);
    assert.equal(burst.rooms, 1);
    assert.equal(burst.siteConnections, 1);

    await popup.evaluate(async () => {
      const { soundSettings } = await chrome.storage.local.get("soundSettings");
      soundSettings.move = { source:"custom:choose.wav", volume:50 };
      await chrome.storage.local.set({soundSettings});
    });
    await page.waitForFunction(() => fileLoads.some(name => name.includes("choose.wav")));
    const samples = await page.evaluate(async () => {
      calls.length = 0;
      await Promise.all([site.sound.play("move"), site.sound.play("move")]);
      return [calls, fileLoads.filter(name=>name.includes("choose.wav")).length, rooms];
    });
    assert.deepEqual(samples, [[["move",0,true],["move",0,true]],1,1]);
    const file = await popup.evaluate(() => chrome.runtime.sendMessage({
      type:"lfs-audio-play", url:chrome.runtime.getURL("sounds/choose.wav"), volume:.1,
    }));
    assert.equal(file.ok, true);
    console.log("Native output, cached file voices and offscreen playback passed");

    const archives = () => popup.evaluate(async () =>
      Object.keys(await chrome.storage.session.get(null)).filter(key => key.startsWith("previewSnapshots:")));
    assert.equal((await archives()).length, 1);
    await page.reload();
    await page.waitForSelector("#lfs-preview-snapshots [data-slot]");
    await page.locator("#lfs-preview-snapshots [data-slot]").evaluate(button => button.click());
    assert.match(await page.getAttribute("#lfs-move-preview", "data-position"), /4P3.* b$/);
    await page.close();
    for (let i = 0; i < 50 && (await archives()).length; i++) await popup.waitForTimeout(20);
    assert.deepEqual(await archives(), []);
    console.log("Snapshot reload and tab cleanup passed");
    assert.deepEqual(errors, []);
  } finally {
    if (errors.length) console.error(errors);
    await ctx.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
