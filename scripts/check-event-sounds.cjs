// Optional integration test. Start a temporary Chromium profile with the unpacked
// extension. The board and site sound calls are local fixtures, never a live game.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || "playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path");
const root = path.join(__dirname, "..");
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
  const ctx = await chromium.launchPersistentContext("", {
    executablePath: process.env.CHROME_PATH, headless: true,
    args: ["--disable-extensions-except=" + root, "--load-extension=" + root],
  });
  const errors = [];
  ctx.on("page", page => page.on("pageerror", e => errors.push(e.stack)));
  ctx.setDefaultTimeout(5000);
  try {
    const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker");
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
    if (process.env.SOUND_SCREENSHOT) await popup.screenshot({path:process.env.SOUND_SCREENSHOT});
    assert.ok(await popup.evaluate(() => document.documentElement.scrollWidth <= 340));
    await activate("move");
    await popup.selectOption("#sound-copy", "hover");
    assert.deepEqual((await storage()).move.patch.points, edited.points);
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
      window.site = { sound: { ctxPromise:Promise.resolve(ctx), getVolume:()=>.65, theme:"standard",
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
    await page.keyboard.press("1");
    const preview = await page.evaluate(() => calls.map(([key]) => key));
    console.log("Preview", preview);
    assert.deepEqual(preview.filter(key => key !== "select"), ["previewon", "previewmove", "snapshotsave", "snapshotload", "snapshotload"]);
    const notified = await page.evaluate(() => site.sound.play("genericNotify"));
    assert.equal(notified, true);
    console.log("Across-navigation notification accepted");

    assert.deepEqual(errors, []);
  } finally {
    if (errors.length) console.error(errors);
    await ctx.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
