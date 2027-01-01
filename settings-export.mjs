import { LC0_MODELS } from "./lc0-game-models.mjs";

// Keep mode preferences separate from the profile restored by the global reset.
// In particular, never serialize the complete Self Play archive or imported audio.
const modeKeys = [
  "lfsZenByMode", "maiaLocalSetup", "maiaLocalStyle", "maiaLocalStyle960",
  "novaLocalStyle", "novaLocalStyle960", "deploymentChessSetup",
  ...Object.keys(LC0_MODELS).map(id => "lc0FigureOdds:" + id),
];

export async function exportSettings(storage, { defaults, normalize }) {
  const keys = Object.keys(defaults);
  const stored = await storage.get([...keys, "boardFlipEasePercent", ...modeKeys, "localSelfPlay"]);
  const profile = normalize(stored);
  const modeSettings = Object.fromEntries(modeKeys.filter(key => Object.hasOwn(stored, key))
    .map(key => [key, stored[key]]));
  if (stored.localSelfPlay?.settings) modeSettings.localSelfPlay = { settings: stored.localSelfPlay.settings };
  return JSON.stringify({
    format: "lichess-figurensets-settings",
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: Object.fromEntries(keys.map(key => [key, profile[key]])),
    ...(Object.keys(modeSettings).length ? { modeSettings } : {}),
  }, null, 2);
}
