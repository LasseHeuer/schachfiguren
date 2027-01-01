(globalThis.LichessFigurensetsWhenAllowed ?? (start => start()))(() => {
(() => {
  // Only Lichess events have a native sample. Special moves inherit the
  // ordinary move/capture until the user assigns a separate sound.
  const events = [];
  function group(label, entries, kind = "site") {
    for (const [id, title, preset = "chime", duration = 420, volume = 40, sync, packs] of entries) {
      events.push({ id, key: id.toLowerCase(), file: id[0].toUpperCase() + id.slice(1),
        label: title, group: label, kind, packs, sync, patch: { preset, duration, volume, sync: sync === "glow" || sync === "replay" } });
    }
  }
  group("Figuren", [
    ["hover", "Hover · Figurenglanz", "shimmer", 340, 23, "glow"],
    ["select", "Figur auswählen", "tick", 100, 25],
    ["target", "Zielfeld der Zugvorschau", "shimmer", 220, 18, "glow"],
  ], "board");
  group("Züge", [
    ["move", "Zug · Figur absetzen", "wood", 160, 54, "move"],
    ["capture", "Schlag", "impact", 240, 58, "move"],
    ["check", "Schach", "chime", 350, 42],
    ["checkmate", "Schachmatt", "sparkle", 720, 48],
    ["explosion", "Explosion", "impact", 540, 64],
  ]);
  group("Züge", [
    ["moveReplay", "Zugablauf · Vor- und Rücklauf", "air", 320, 28, "replay"],
  ], "board");
  group("Sonderzüge", [
    ["castle", "Rochade", "double", 245, 50, "move"],
    ["promotion", "Umwandlung", "sparkle", 500, 48, "move"],
    ["drop", "Figur aus der Reserve einsetzen", "wood", 180, 50, "move"],
  ], "special");
  group("Zugvorschau und Wegeanalyse", [
    ["previewOn", "Vorschau einschalten", "shimmer", 230, 32],
    ["previewOff", "Vorschau ausschalten", "air", 260, 42],
    ["previewMove", "Figur in der Vorschau setzen", "wood", 120, 32, "move"],
    ["previewCapture", "In der Vorschau schlagen", "impact", 180, 38, "move"],
    ["snapshotSave", "Snapshot speichern", "double", 200, 36],
    ["snapshotLoad", "Snapshot laden", "tick", 130, 32],
  ], "board");
  group("Partie", [
    ["lowTime", "Wenig Zeit", "double", 330, 60],
    ["victory", "Sieg", "sparkle", 960, 48],
    ["defeat", "Niederlage", "impact", 640, 52],
    ["draw", "Remis", "chime", 600],
    ["berserk", "Berserk", "impact", 360, 60],
  ]);
  group("Benachrichtigungen", [
    ["genericNotify", "Allgemeine Benachrichtigung"],
    ["newChallenge", "Neue Herausforderung", "sparkle"],
    ["newPM", "Neue Privatnachricht"],
    ["confirmation", "Bestätigung", "tick", 140],
    ["error", "Fehler", "double", 250],
  ]);
  group("Training", [
    ["practiceComplete", "Übung abgeschlossen", "sparkle", 550, 40, null, ["lisp"]],
    ["practiceWrong", "Übungsfehler", "impact", 220, 38, null, []],
    ["puzzleStormGood", "Puzzle Storm · Richtig", "tick", 110, 30, null, ["lisp"]],
    ["puzzleStormEnd", "Puzzle Storm · Ende", "chime", 520, 45, null, ["lisp"]],
  ]);
  group("Turnier", [
    ["tournament1st", "Turnier · 1. Platz", "sparkle", 1200],
    ["tournament2nd", "Turnier · 2. Platz", "sparkle", 900],
    ["tournament3rd", "Turnier · 3. Platz", "sparkle", 700],
    ["tournamentOther", "Turnierergebnis"],
  ]);
  group("Countdown", Array.from({ length: 11 }, (_, i) => [`countDown${i}`, `Countdown ${i}`, "tick", 130, 34]));

  let active = {};
  let flipPatch, primeId = 0, replayId = 0;
  const durationFor = (event, settings) => event.sync === "glow" ? settings.defenseHighlightDurationMs
    : event.sync === "move" ? Math.max(80, settings.moveAnimationDuration)
    : event.sync === "replay" ? 1000 : null; // Audition length. Live runs supply their own.

  // Send only configured sources and their active curves across the isolated
  // world boundary. Stored variants stay private to the editor.
  function configure(saved, settings) {
    active = {};
    for (const event of events) {
      const setting = saved?.[event.key];
      if (!setting || typeof setting.source !== "string") continue;
      const { source, volume } = setting;
      const item = active[event.key] = { source, volume, kind: event.kind };
      if (event.sync === "replay") {
        if (source.startsWith("custom:")) item.sync = setting.sync === true;
        if (setting.envelope) item.envelope = { attackMs: setting.envelope.attackMs, releaseMs: setting.envelope.releaseMs };
      }
      if (source !== "synth") continue;
      item.patch = { ...event.patch, ...setting.patch };
      delete item.patch.variants;
      if (event.sync !== "replay") delete item.patch.loop;
      item.duration = durationFor(event, settings) ?? item.patch.duration;
    }
    return active;
  }

  function assigned(key) {
    const item = active[key];
    return item?.source === "synth" ? item.patch.enabled !== false && item.patch.volume > 0
      : !!item?.source.startsWith("custom:") && item.volume !== 0;
  }

  globalThis.LichessSoundCatalog = Object.freeze({
    events, configure, durationFor, assigned,
    // The isolated board can reuse this snapshot after MAIN acknowledges
    // it synchronously. An unprimed or changed patch still travels in full.
    primeFlip(patch, duration, reverse) {
      const prime = new CustomEvent("lfs-flip-prime", { cancelable: true,
        detail: JSON.stringify({ primeId: ++primeId, patch: { ...patch, variants: undefined }, duration, reverse }),
      });
      document.dispatchEvent(prime);
      flipPatch = prime.defaultPrevented ? patch : undefined;
    },
    preparedFlipId(patch) { return patch && patch === flipPatch ? primeId : undefined; },
    hasMoveSynth() {
      return ["move", "capture", "check", "checkmate", "promotion", "castle", "drop"]
        .some(key => active[key]?.source === "synth");
    },
    playReplay(duration, start) {
      if (!(duration > 0) || !assigned("movereplay")) return;
      const id = ++replayId;
      const send = detail => document.dispatchEvent(new CustomEvent("lfs-board-sound", {
        detail: JSON.stringify({ key: "movereplay", id, ...detail }),
      }));
      send({ duration, start });
      return () => send({ cancel: true });
    },
    emit(key, duration) {
      if (!assigned(key)) return;
      document.dispatchEvent(new CustomEvent("lfs-board-sound", { detail: JSON.stringify({ key, duration }) }));
    },
    packs: [
      { id: "standard", label: "Standard" },
      { id: "futuristic", label: "Futuristic" },
      { id: "lisp", label: "Lisp" },
      { id: "nes", label: "NES" },
      { id: "piano", label: "Piano" },
      { id: "robot", label: "Robot" },
      { id: "sfx", label: "SFX" },
      { id: "woodland", label: "Woodland" }
    ],
    customFiles: [
      "choose.wav",
      "death.wav",
      "energie_loop.wav",
      "loss.wav",
      "loss_01.wav",
      "loss_02.wav",
      "loss_03.wav",
      "loss_04.wav",
      "magic.wav",
      "set down.wav",
      "takes.wav",
      "win.wav"
    ],
  });
})();
});
