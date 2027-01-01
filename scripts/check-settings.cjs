// Run with an optional original profile filename for a full equality check.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { launchExtension } = require("./extension-fixture.cjs");

(async () => {
  const ctx = await launchExtension();
  const errors = [];
  ctx.on("page", page => page.on("pageerror", error => errors.push(error.message)));
  ctx.setDefaultTimeout(5000);
  try {
    const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker");
    const storage = () => worker.evaluate(() => chrome.storage.local.get(null));
    const defaults = await worker.evaluate(() => LichessSettings.defaults);
    if (process.argv[2]) assert.deepEqual(defaults, JSON.parse(readFileSync(process.argv[2], "utf8")).settings);
    const open = async name => {
      const page = await ctx.newPage();
      await page.goto(new URL(name + ".html", worker.url()).href);
      await page.waitForFunction(() => document.querySelector('[data-setting="pieceSet"]').value === LichessSettings.defaults.pieceSet);
      if (name === "popup") {
        await page.waitForSelector(".sound-select-trigger", { state: "attached" });
        // Capture the real button payloads without writing downloads or the clipboard.
        await page.evaluate(() => {
          chrome.downloads.download = async ({ url }) => {
            window.captured = decodeURIComponent(url.slice(url.indexOf(",") + 1));
            return 1;
          };
          navigator.clipboard.writeText = async text => { window.captured = text; };
        });
      }
      return page;
    };
    const popup = await open("popup");
    const options = await open("options");
    const capture = async (id = "export-settings") => {
      await popup.evaluate(id => {
        window.captured = null;
        document.getElementById(id).click();
      }, id);
      await popup.waitForFunction(() => !!window.captured);
      return popup.evaluate(() => JSON.parse(window.captured));
    };
    assert.deepEqual((await capture()).settings, defaults);
    assert.deepEqual(await storage(), {});
    console.log("Empty storage and built-in profile match", Object.keys(defaults).length, "keys");
    const reset = async page => {
      await page.evaluate(() => document.getElementById("reset-settings").click());
      await page.waitForFunction(() => document.getElementById("save-status").textContent.startsWith("Standardwerte"));
      assert.deepEqual((await capture()).settings, defaults);
    };
    for (const page of [popup, options]) {
      const result = await page.evaluate(() => {
        const controls = [...document.querySelectorAll("[data-setting]")];
        const expected = {}, mismatches = [];
        for (const field of controls) {
          const key = field.dataset.setting, value = LichessSettings.defaults[key];
          const display = field.type === "checkbox" ? field.checked : field.type === "color" ? field.value
            : typeof value === "number" ? Number(field.value) : field.value;
          const original = field.type === "color" ? LichessColors.toHex(LichessColors.toGamut(LichessColors.parse(value))) : value;
          if (display !== original) mismatches.push([key, display, original]);
        }
        for (const field of controls) {
          const key = field.dataset.setting;
          if (field.type === "checkbox") expected[key] = field.checked = !LichessSettings.defaults[key];
          else if (field.type === "range") {
            field.value = Number(field.min) === LichessSettings.defaults[key] ? field.max : field.min;
            expected[key] = field.valueAsNumber;
          } else if (field.type === "color") {
            field.value = "#123456";
            expected[key] = LichessColors.toOklch(field.value);
          } else {
            const option = [...field.options].find(o => o.value !== String(LichessSettings.defaults[key]));
            if (!option) throw Error(key);
            field.value = option.value;
            expected[key] = typeof LichessSettings.defaults[key] === "number" ? Number(field.value) : field.value;
          }
          field.dispatchEvent(new Event(["range","color"].includes(field.type) ? "input" : "change", { bubbles: true }));
        }
        return { count: controls.length, expected, mismatches };
      });
      assert.deepEqual(result.mismatches, []);
      if (page === options) await options.waitForTimeout(220);
      for (const id of ["export-settings", "copy-settings"]) {
        const { settings } = await capture(id);
        for (const [key, value] of Object.entries(result.expected)) assert.deepEqual(settings[key], value, key);
      }
      console.log(page === popup ? "Popup" : "Options", result.count, "controls checked through both buttons");
      await reset(page);
    }
    await popup.click("#tab-sounds");
    await popup.selectOption("#sound-event", "movereplay");
    await popup.waitForSelector("#event-synth-volume");
    await popup.evaluate(() => {
      window.editRange = (selector, value) => {
        const input = document.querySelector(selector);
        input.value = value;
        for (const type of ["input", "change"]) input.dispatchEvent(new Event(type, { bubbles: true }));
      };
      editRange("#replay-attack", 82);
      editRange("#replay-release", 168);
      editRange("#event-synth-volume", 31);
      editRange("#event-synth-duration", 741);
    });
    await popup.selectOption("#sound-event", "check");
    await popup.evaluate(() => editRange(".sound-volume input", 33));
    await popup.click("#sound-room-page");
    await popup.evaluate(() => {
      editRange("#room-mix", 17);
      editRange("#room-decay", 2310);
      editRange("#room-predelay", 9);
      editRange("#room-damping", 30);
    });
    await popup.click("#tab-drehung");
    await popup.waitForSelector("#synth-preset option", { state: "attached" });
    await popup.evaluate(() => editRange("#synth-volume", 49));
    const nested = (await capture()).settings;
    assert.equal(nested.boardFlipSound.volume, 49);
    assert.deepEqual(nested.soundReverb, { enabled: true, mix: 17, decay: 2310, predelay: 9, damping: 30 });
    assert.equal(nested.soundSettings.check.volume, 33);
    assert.deepEqual(nested.soundSettings.movereplay.envelope, { attackMs: 82, releaseMs: 168 });
    assert.equal(nested.soundSettings.movereplay.patch.volume, 31);
    assert.equal(nested.soundSettings.movereplay.patch.duration, 741);
    assert.deepEqual(await popup.evaluate(() => LichessSettings.defaults), defaults);
    await reset(popup);
    console.log("Synth, replay, sample, room and flip controls passed");
    const modes = { lfsZenByMode: { puzzle: true }, localSelfPlay: { settings: { taskPercent: 22, sessionTimer: false } },
      novaLocalStyle960: { elo: 990 }, "lc0FigureOdds:t42850": { pawn: 3 }, deploymentChessSetup: { elo: 1230 } };
    const personal = { ...modes, localSelfPlay: { ...modes.localSelfPlay, games: [], tasks: [{ text: "private" }] },
      lfsCustomSoundFiles: ["private.wav"], "lfsCustomSound:private.wav": "private", soundSettings: {},
      boardRoundPercent: 31, hideUserGames: false, soundReverb: { enabled: false }, enabled: false };
    await worker.evaluate(async data => {
      await chrome.storage.local.clear();
      await chrome.storage.local.set(data);
    }, personal);
    const existing = await open("popup");
    await open("options");
    assert.deepEqual(await storage(), personal);
    const exported = await capture();
    assert.deepEqual(exported.modeSettings, modes);
    assert.deepEqual(exported.settings, { ...defaults, soundSettings: {}, boardRoundPercent: 31,
      hideUserGames: false, soundReverb: { enabled: false }, enabled: false });
    assert.ok(!JSON.stringify(exported).includes("private"));
    await reset(existing);
    assert.deepEqual(await storage(), { ...personal, ...defaults });
    assert.deepEqual(errors, []);
    console.log("Existing preferences, both resets, modes and private data separation passed");
  } finally {
    if (errors.length) console.error(errors);
    await ctx.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
