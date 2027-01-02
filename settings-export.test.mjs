import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import "./colors.js";
import "./settings.js";
import "./sound-catalog.js";
import { exportSettings } from "./settings-export.mjs";

const { defaults, normalize, createSettingPatch } = LichessSettings;
const exportProfile = async data => JSON.parse(await exportSettings({
  async get(keys) {
    return Object.fromEntries(keys.filter(key => Object.hasOwn(data, key)).map(key => [key, data[key]]));
  }
}, LichessSettings));

test("an empty install, reset and export use the same complete settings", async () => {
  assert.deepEqual(normalize(), defaults);
  assert.deepEqual(normalize(defaults), defaults);
  assert.deepEqual((await exportProfile({})).settings, defaults);
  assert.deepEqual((await exportProfile(defaults)).settings, defaults);
  assert.equal(defaults.threatAttackDisplayMode, "segments");
  assert.equal(defaults.threatDefenseDisplayMode, "dots");
  assert.equal(normalize({ threatDisplayMode: "lines" }).threatDefenseDisplayMode, "lines");
  for (const [key, value] of Object.entries(defaults.soundSettings)) {
    assert.ok(LichessSoundCatalog.events.some(event => event.key === key), key);
    for (const source of [value.source, value.previousSource]) {
      if (!source?.startsWith("custom:")) continue;
      assert.ok(LichessSoundCatalog.customFiles.includes(source.slice(7)), source);
      assert.ok(existsSync(new URL("./sounds/" + source.slice(7), import.meta.url)), source);
    }
  }
});

test("capture styles round-trip, including off, while invalid values fall back to reveal", async () => {
  assert.equal(defaults.captureStyle, "reveal");
  for (const captureStyle of Object.keys(LichessSettings.captureStyles)) {
    assert.equal((await exportProfile({ captureStyle })).settings.captureStyle, captureStyle);
  }
  for (const captureStyle of [null, "constructor", {}, "unknown"]) {
    assert.equal(normalize({ captureStyle }).captureStyle, "reveal");
  }
});

test("popup and options controls, including every slider endpoint and curve, survive export", async () => {
  const limits = [{}, {}];
  for (const file of ["popup.html", "options.html"]) {
    const html = readFileSync(new URL(file, import.meta.url), "utf8");
    for (const [, key] of html.matchAll(/data-(?:setting|bezier-editor|curve-tab)="(\w+)"/g)) {
      assert.ok(Object.hasOwn(defaults, key), file + " " + key);
    }
    for (const [tag] of html.matchAll(/<input\b[^>]+type="range"[^>]*>/g)) {
      const field = Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v]));
      const key = field["data-setting"];
      if (!key) continue; // Color picker and nested audio editors have their own bindings.
      assert.equal(typeof defaults[key], "number", key);
      limits[0][key] = Number(field.min);
      limits[1][key] = Number(field.max);
      assert.ok(defaults[key] >= limits[0][key] && defaults[key] <= limits[1][key], key);
    }
  }
  for (const values of limits) {
    const { settings } = await exportProfile(values);
    for (const [key, value] of Object.entries(values)) assert.equal(settings[key], value, key);
  }
});

test("old shared controls remain readable, first edits leave independent values intact", () => {
  for (const [key, companion, value] of [
    ["threatLineGap", "threatDotGap", .09],
    ["defenseHighlightWaveDecayPercent", "highlightLineDecayPercent", 45],
    ["pieceBounceCurve", "pieceBounceWiggleCurve", [0,0,1,-90]],
  ]) {
    const patch = createSettingPatch({});
    assert.deepEqual(patch(key, value, defaults), { [key]: value, [companion]: defaults[companion] });
    assert.deepEqual(patch(key, value, defaults), { [key]: value });
    assert.deepEqual(normalize({ [key]: value })[companion], value);
    assert.deepEqual(createSettingPatch({ [companion]: value })(key, value, defaults), { [key]: value });
  }
});

test("sparse saved values override the profile, without exporting play history or audio files", async () => {
  const data = { boardRoundPercent: 0, boardFlipReverse: false, soundSettings: {}, soundReverb: {},
    localSelfPlay: { settings: { sessionTimer: false }, games: ["private"], tasks: ["private"] },
    lfsCustomSoundFiles: ["private"], "lfsCustomSound:private": "private", maiaLocalStyle: { risk: 15 },
    lfsZenByMode: { puzzle: true }, analysisEnabled: true };
  const exported = await exportProfile(data);
  assert.deepEqual(exported.settings, { ...defaults, boardRoundPercent: 0, boardFlipReverse: false,
    soundSettings: {}, soundReverb: {}, analysisEnabled: true });
  assert.deepEqual(exported.modeSettings, { localSelfPlay: { settings: data.localSelfPlay.settings },
    maiaLocalStyle: data.maiaLocalStyle, lfsZenByMode: data.lfsZenByMode });
  assert.ok(!JSON.stringify(exported).includes("private"));
});
