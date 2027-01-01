(globalThis.LichessFigurensetsWhenAllowed ?? (start => start()))(() => {
(() => {
  const channel = "lfs-sound-settings";
  const patchedSounds = new WeakSet();
  let soundSettings = {};
  let customFiles = {};
  let playbackId = 0;
  let soundSettingsReady = false;
  const localGameSounds = [];

  const pageTransitionSounds = ["genericNotify"];
  let pluginEnabled = true;
  const synth = globalThis.LichessFlipSound;
  const enabled = () => pluginEnabled && !document.documentElement?.hasAttribute("data-lfs-disabled");
  const foreground = () => !document.hidden && document.hasFocus?.() !== false;
  const boardSounds = new Set(["move", "capture", "check", "checkmate", "castle", "promotion", "drop",
    "explosion", "victory", "defeat", "draw"]);
  const boardSound = key => boardSounds.has(key) || soundSettings[key]?.kind === "board";
  const preview = Symbol("popup sound preview");
  let focusRevision = 0;
  function leaveBoard() {
    // Focus can move into the local game's iframe while the page stays active.
    if (foreground()) return;
    focusRevision++;
    localGameSounds.length = 0;
    cancelReplay();
    activeFlip?.stop?.();
    activeFlip = null;
    synth?.cancelAll?.();
  }
  window.addEventListener("blur", leaveBoard);
  document.addEventListener("visibilitychange", leaveBoard);
  const timing = (ms, fallback) => Number.isFinite(ms) ? Math.min(3000, Math.max(80, ms)) : fallback;
  const durationFor = (event, duration) => timing(duration, timing(event.duration, 200));

  function prepareEvents(sound) {
    if (!enabled() || !soundSettingsReady || !sound) return;
    for (const key of ["hover", "move", "capture", "select", "check", "target", "movereplay"]) {
      const event = soundSettings[key];
      if (event?.source === "synth") {
        synth?.prepare(event.patch, sound, durationFor(event), false, key);
      } else if (sound.ctxPromise && (event?.source?.startsWith("custom:") || event?.source?.startsWith("pack:"))) {
        // Start decoding before the player points at a piece.
        try { assignedSample(sound, key, key, event.source)?.catch?.(() => {}); }
        catch { /* Playback can retry and fall back to the site. */ }
      }
    }
  }

  function playEvent(key, sound, volume, duration, start = performance.now()) {
    const event = soundSettings[key], patch = event.patch;
    if (!patch || patch.enabled === false || patch.volume === 0 || sound?.theme === "silent") return;
    if (isPageTransitionSound(key)) {
      const level = volume * (sound?.getVolume?.() ?? 1);
      if (level > 0) return playAcrossNavigation(null, level);
      return;
    }
    return synth?.play(patch, start, durationFor(event, duration), false, sound,
      { channel: key, volume, background: event.kind === "site" && !boardSound(key) })?.finished;
  }

  let activeReplay;
  function cancelReplay() {
    activeReplay?.stop?.();
    activeReplay = null;
  }

  // A run has one clock even if it changes direction. Samples may still
  // be decoding when the pointer leaves or switches to another branch.
  async function playReplay({ id, start, duration, cancel }) {
    if (!Number.isSafeInteger(id)) return;
    if (cancel) {
      if (activeReplay?.id === id) cancelReplay();
      return;
    }
    const now = performance.now();
    if (!Number.isFinite(start) || start > now + 15000 || !Number.isFinite(duration) || duration <= 0) return;
    cancelReplay();
    const sound = window.site?.sound, event = soundSettings.movereplay;
    if (sound?.theme === "silent" || !event || !synth) return;
    const run = activeReplay = { id };
    const channel = "movereplay";
    if (event.source === "synth" && event.patch) {
      const ms = event.patch.sync || event.patch.loop ? duration : event.patch.duration;
      run.stop = synth.play(event.patch, start, ms, false, sound, { channel, volume: 1, envelope: event.envelope });
    } else if (event.source?.startsWith("custom:") && sound) {
      const sample = await assignedSample(sound, channel, channel, event.source);
      if (!sample?.buffer || activeReplay !== run || !enabled() || !foreground()) return;
      const remaining = duration - Math.max(0, performance.now() - start);
      if (remaining <= 0) return;
      run.stop = synth.play(undefined, start, 0, false, sound, { channel, buffer: sample.buffer,
        volume: (event.volume ?? 100) / 100, loopMs: event.sync ? remaining : undefined, envelope: event.envelope });
    }
  }

  // Only accept known interaction names from the isolated board scripts.
  // Patches and volume always come from the selected sound settings.
  document.addEventListener("lfs-board-sound", message => {
    if (!enabled() || !foreground() || typeof message.detail !== "string" || message.detail.length > 200) return;
    try {
      const data = JSON.parse(message.detail);
      const { key, duration } = data;
      if (typeof key !== "string" || soundSettings[key]?.kind !== "board") return;
      // The replay itself is audible during a puzzle intro, incidental
      // board events underneath the incoming face are still suppressed.
      if (key === "movereplay" && data.id != null) {
        playReplay(data).catch(error => console.warn("Zugablauf konnte nicht abgespielt werden", error));
        return;
      }
      if (puzzleIntro()) return;
      const sound = window.site?.sound;
      const source = soundSettings[key]?.source;
      if (source === "synth") playEvent(key, sound, 1, duration);
      else if (source?.startsWith("custom:") && sound?.theme !== "silent") void sound?.play?.(key);
    } catch { /* Invalid page event. */ }
  });

  // The pending cover starts at document_start, before the puzzle controller
  // can announce its last move. User input releases the cover/intro immediately.
  function puzzleIntro() {
    const root = document.documentElement;
    return /^\/training(?:\/|$)/.test(location.pathname) && !globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches &&
      (root?.hasAttribute("data-lfs-playlist-flip") ||
      root?.hasAttribute("data-lfs-playlist-waiting") || root?.hasAttribute("data-lfs-puzzle-intro-active"));
  }

  let activeFlip;
  let pendingFlip;
  function primeFlip(sound) {
    if (!pendingFlip) return;
    const { patch, duration, reverse } = pendingFlip;
    globalThis.LichessFlipSound?.prepare(patch, sound, duration, reverse);
  }
  document.addEventListener("lfs-flip-prime", event => {
    if (!pluginEnabled || typeof event.detail !== "string" || event.detail.length > 20000) return;
    try {
      const data = JSON.parse(event.detail);
      if (!Number.isFinite(data?.duration) || data.duration < 150 || data.duration > 1800) return;
      pendingFlip = data;
      primeFlip(window.site?.sound);
      if (event.cancelable) event.preventDefault();
    } catch { /* Invalid page event. */ }
  });
  document.addEventListener("lfs-flip-sound", event => {
    if (!enabled() || !foreground() ||
        typeof event.detail !== "string" || event.detail.length > 20000) return;
    try {
      const request = JSON.parse(event.detail);
      const { id, primeId, start, duration, reverse } = request;
      if (primeId != null && primeId !== pendingFlip?.primeId) return;
      const patch = primeId != null ? pendingFlip.patch : request.patch ?? {};
      if (!patch || typeof patch !== "object") return;
      if (!Number.isFinite(start) || !(duration > 0 && duration <= 1801) || !Number.isFinite(duration) ||
          start > performance.now() + 15000) return;
      const sound = window.site?.sound;
      if (event.cancelable && sound?.theme !== "silent" && sound?.getVolume?.() !== 0 &&
          globalThis.LichessFlipSound?.warming?.()) {
        event.preventDefault();
        return;
      }
      activeFlip = { id, stop: globalThis.LichessFlipSound?.play(patch, start, duration, reverse, sound) };
      if (Number.isFinite(activeFlip.stop?.startTime)) {
        document.dispatchEvent(new CustomEvent("lfs-flip-clock", {
          detail: JSON.stringify({ id, start: activeFlip.stop.startTime }),
        }));
      }
    } catch { /* Ignore malformed events from the page. */ }
  });
  document.addEventListener("lfs-flip-cancel", event => {
    if (activeFlip && event.detail === activeFlip.id) activeFlip.stop?.();
  });

  function absoluteSoundUrl(url) {
    if (!url || /^(?:data:|chrome-extension:)/i.test(url)) return url;
    return new URL(url, location.href).href;
  }

  function soundUrl(sound, name) {
    const source = soundSettings[String(name).toLowerCase()]?.source || "website";
    if (source === "synth" || source === "off") return;
    if (source.startsWith("custom:")) return absoluteSoundUrl(customFiles[source.slice("custom:".length)]);
    if (source.startsWith("pack:")) {
      const pack = source.slice("pack:".length);
      const file = `${String(name)[0].toUpperCase()}${String(name).slice(1)}.mp3`;
      return absoluteSoundUrl(sound.url(`${pack}/${file}`));
    }
    return absoluteSoundUrl(sound.resolvePath(name));
  }

  function preloadPageTransitionSounds(sound) {
    for (const name of pageTransitionSounds) {
      const url = soundUrl(sound, name);
      if (url) window.postMessage({ channel: "lfs-audio-preload", url }, location.origin);
    }
  }

  function playAcrossNavigation(url, volume) {
    const id = `lfs-audio-${Date.now()}-${++playbackId}`;
    return new Promise(resolve => {
      const onResult = event => {
        if (event.source !== window || event.origin !== location.origin
          || event.data?.channel !== "lfs-audio-result" || event.data.id !== id) return;
        window.removeEventListener("message", onResult);
        resolve(event.data.ok === true);
      };
      window.addEventListener("message", onResult);
      window.postMessage({ channel: "lfs-audio-play", id, url, volume }, location.origin);
    });
  }

  function isPageTransitionSound(name) {
    return String(name).toLowerCase() === "genericnotify";
  }

  function dataUrlBytes(dataUrl) {
    const match = /^data:[^,]*;base64,([\s\S]*)$/.exec(dataUrl);
    if (!match) throw new Error("Unbekanntes Audiodatenformat");
    const binary = atob(match[1]);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    return bytes.buffer;
  }

  // Decode each file once. Simultaneous events share the immutable samples,
  // never their volume or playback cursor.
  const assignedSamples = new Map();
  function assignedSample(sound, name, key, source) {
    const overrideName = `lfs:${name}:${source}`;
    const fileName = source.startsWith("custom:") ? source.slice(7) : null;
    const url = fileName === null ? sound.url(`${source.slice(5)}/${name[0].toUpperCase()}${name.slice(1)}.mp3`)
      : Object.hasOwn(customFiles, fileName) && customFiles[fileName];
    if (!url) return;
    const cached = assignedSamples.get(key);
    if (cached?.sound === sound && cached.url === url) return cached.sample ?? cached.job;
    const entry = { sound, url };
    const load = url.startsWith("data:")
      ? sound.ctxPromise.then(async ctx => ({ buffer: await ctx.decodeAudioData(dataUrlBytes(url)) }))
      : sound.load(overrideName, url);
    entry.job = Promise.resolve(load).then(sample => {
      if (sample?.buffer) entry.sample = sample;
      else if (assignedSamples.get(key) === entry) assignedSamples.delete(key);
      return sample;
    }, error => {
      if (assignedSamples.get(key) === entry) assignedSamples.delete(key);
      throw error;
    });
    assignedSamples.set(key, entry);
    return entry.job;
  }

  // Keep the site's own theme, volume and autoplay logic for native samples.
  // Its loader returns a cached Sound with a gain connected to the speakers.
  function routeSiteSamples(sound) {
    const reverb = globalThis.LichessReverb;
    if (!reverb || !sound.ctxPromise || typeof sound.load !== "function") return;
    const load = sound.load, routed = new WeakSet();
    sound.ctxPromise.then(ctx => reverb.input(ctx)).catch(() => {});
    sound.load = async function (...args) {
      const sample = await load.apply(this, args);
      const node = sample?.node, ctx = node?.context;
      if (!enabled() || !ctx?.destination || routed.has(node)) return sample;
      try {
        const input = reverb.input(ctx);
        if (input === ctx.destination) return sample;
        node.disconnect(ctx.destination);
        try { node.connect(input); }
        catch { node.connect(ctx.destination); return sample; }
        routed.add(node);
      } catch { /* Leave unfamiliar site output graphs intact. */ }
      return sample;
    };
  }

  function playOverride(sound, originalPlay, name, volume, sample, channel, start) {
    const previousTheme = sound.theme;
    if (previousTheme === "silent") sound.theme = "standard";
    try {
      if (sample?.buffer && synth) {
        return synth.play(undefined, start, 0, false, sound, { channel, volume,
          buffer: sample.buffer, background: !boardSound(channel) })?.finished;
      }
      return originalPlay.call(sound, name, volume);
    } finally {
      sound.theme = previousTheme;
    }
  }

  function playMoveSounds(sound, names, volume = 1) {
    // The move hook acknowledges scheduling immediately. A three-second
    // envelope or a suspended audio device must never hold up a board update.
    const start = performance.now();
    for (const name of names) {
      sound.play(name, volume, start).catch(error => console.warn("Zugklang konnte nicht abgespielt werden", error));
    }
    return Promise.resolve();
  }

  document.addEventListener("lfs-local-sound", message => {
    if (typeof message.detail !== "string" || message.detail.length > 200 || !foreground() || !enabled()) return;
    try {
      const data = JSON.parse(message.detail);
      if (typeof data?.san !== "string") return;
      localGameSounds.push({ san: data.san, assignedOnly: data.assignedOnly === true });
      flushLocalGameSounds(window.site?.sound);
    } catch { /* Invalid page event. */ }
  });

  function flushLocalGameSounds(sound) {
    if (!soundSettingsReady || !sound?.play || !sound?.move) return;
    for (const { san, name, synthOnly, assignedOnly } of localGameSounds.splice(0)) {
      if (!enabled() || !foreground()) continue;
      const playback = name ? sound.play(name) : sound.move({ san, synthOnly, assignedOnly });
      Promise.resolve(playback).catch(error => console.warn("Lokaler Spielsound konnte nicht abgespielt werden", error));
    }
  }

  function installSoundHook(sound) {
    if (!sound || patchedSounds.has(sound) || typeof sound.play !== "function") return;
    patchedSounds.add(sound);
    routeSiteSamples(sound);
    primeFlip(sound);
    prepareEvents(sound);
    const originalPlay = sound.play;
    const originalMove = sound.move;

    sound.play = async function (name, volume = 1, start = performance.now(), origin) {
      if (!enabled()) return originalPlay.call(this, name, volume);
      if (/^(move|capture|check|checkmate|castle|promotion|drop|explosion)$/i.test(name) && puzzleIntro()) return;
      const key = String(name).toLowerCase();
      const needsFocus = origin !== preview && (boardSound(key) || !!document.getElementById?.("lfs-maia-game-page"));
      const revision = focusRevision;
      if (needsFocus && !foreground()) return;
      const setting = soundSettings[key];
      const multiplier = Math.max(0, Math.min(1, Number(setting?.volume ?? 100) / 100));
      const source = setting?.source || "website";
      if (source === "off") return;
      if (source === "synth") return playEvent(key, this, volume, undefined, start);
      const overrideName = `lfs:${name}:${source}`;

      if (isPageTransitionSound(name)) {
        const url = soundUrl(this, name);
        const masterVolume = Number(this.getVolume?.() ?? 1);
        if (url && masterVolume > 0 && multiplier > 0) {
          const played = await playAcrossNavigation(url, masterVolume * volume * multiplier);
          if (played) return;
        }
      }

      if (source.startsWith("custom:") || source.startsWith("pack:")) {
        try {
          const loaded = assignedSample(this, name, key, source);
          if (loaded) {
            const sample = loaded.buffer ? loaded : await loaded;
            if (needsFocus && (revision !== focusRevision || !foreground())) return;
            return await playOverride(this, originalPlay, overrideName, volume * multiplier, sample, key, start);
          }
        } catch (error) {
          console.warn("Zugewiesener Lichess-Klang konnte nicht geladen werden", error);
        }
      }

      if (needsFocus && (revision !== focusRevision || !foreground())) return;
      if (setting?.kind === "board" || setting?.kind === "special") return;
      return originalPlay.call(this, name, volume * multiplier);
    };

    if (typeof originalMove === "function") {
      sound.move = function (options) {
        if (!enabled()) return originalMove.call(this, options);
        if (!foreground() || puzzleIntro()) return Promise.resolve();
        const music = this.theme === "music";
        if (options?.filter === (music ? "game" : "music")) return originalMove.call(this, options);
        const san = typeof options?.san === "string" ? options.san : "";
        const special = /^[O0]-[O0]/.test(san) ? "castle" : san.includes("@") ? "drop"
          : /[18]=?[QRBNK](?:[+#?!]*$)/.test(san) ? "promotion" : null;
        const base = options?.name || (san.includes("x") ? "capture" : "move");
        const custom = name => {
          const source = soundSettings[String(name).toLowerCase()]?.source;
          return source && source !== "website" && source !== "inherit";
        };
        const replace = special && /^(move|capture)$/i.test(base) && custom(special);
        const eventNames = [replace ? special : base];
        if (!options?.name && san.includes("#")) eventNames.push("checkmate");
        else if (!options?.name && san.includes("+")) eventNames.push("check");

        if (options?.assignedOnly) {
          return playMoveSounds(this, eventNames.filter(custom), options.volume);
        }
        if (options?.synthOnly) {
          return playMoveSounds(this, eventNames.filter(name => soundSettings[name]?.source === "synth"), options.volume);
        }
        if (!music) {
          // A single throttled site call may combine two effects. Route each
          // once for assigned sounds, preserving the check after a capture.
          if (!replace && !eventNames.some(custom)) {
            return originalMove.call(this, options);
          }
          return playMoveSounds(this, eventNames, options?.volume);
        }
        const overrides = eventNames.filter(custom);
        if (overrides.length) return playMoveSounds(this, overrides, options?.volume);

        const setting = soundSettings[String(eventNames[0]).toLowerCase()];
        const multiplier = Math.max(0, Math.min(1, Number(setting?.volume ?? 100) / 100));
        return originalMove.call(this, { ...options, volume: (options?.volume ?? 1) * multiplier });
      };
    }
    preloadPageTransitionSounds(sound);
    flushLocalGameSounds(sound);
  }

  function observeSite(site) {
    if (!site || typeof site !== "object") return;
    if (site.sound) installSoundHook(site.sound);
    const descriptor = Object.getOwnPropertyDescriptor(site, "sound");
    if (descriptor && !descriptor.configurable) return;

    let sound = descriptor?.get ? descriptor.get.call(site) : descriptor?.value;
    Object.defineProperty(site, "sound", {
      configurable: true,
      enumerable: descriptor?.enumerable ?? true,
      get: descriptor?.get ? () => descriptor.get.call(site) : () => sound,
      set(value) {
        if (descriptor?.set) descriptor.set.call(site, value);
        else sound = value;
        installSoundHook(value);
      }
    });
  }

  const siteDescriptor = Object.getOwnPropertyDescriptor(window, "site");
  if (!siteDescriptor || siteDescriptor.configurable) {
    let site = window.site;
    Object.defineProperty(window, "site", {
      configurable: true,
      enumerable: siteDescriptor?.enumerable ?? true,
      get: siteDescriptor?.get ? () => siteDescriptor.get.call(window) : () => site,
      set(value) {
        if (siteDescriptor?.set) siteDescriptor.set.call(window, value);
        else site = value;
        observeSite(value);
      }
    });
  }
  observeSite(window.site);

  window.addEventListener("message", event => {
    if (event.source !== window || event.origin !== location.origin) return;
    if (event.data?.channel === channel) {
      pluginEnabled = event.data.enabled !== false;
      globalThis.LichessReverb?.configure(pluginEnabled ? event.data.reverb : { enabled: false });
      const previous = soundSettings;
      soundSettings = event.data.settings && typeof event.data.settings === "object" ? event.data.settings : {};
      if (!pluginEnabled || previous.movereplay?.source !== soundSettings.movereplay?.source ||
          soundSettings.movereplay?.volume === 0 || soundSettings.movereplay?.patch?.enabled === false) cancelReplay();
      if (!pluginEnabled) synth?.cancelAll?.();
      else {
        for (const [key, setting] of Object.entries(previous)) {
          if (setting?.source !== "synth") continue;
          const next = soundSettings[key];
          if (next?.source !== "synth" || next.patch?.enabled === false || next.patch?.volume === 0) synth?.cancel(key);
        }
      }
      customFiles = { ...customFiles, ...(event.data.files && typeof event.data.files === "object" ? event.data.files : {}) };
      for (const key of assignedSamples.keys()) {
        if (!pluginEnabled || previous[key]?.source !== soundSettings[key]?.source) assignedSamples.delete(key);
      }
      soundSettingsReady = true;
      prepareEvents(window.site?.sound);
      if (window.site?.sound) preloadPageTransitionSounds(window.site.sound);
      flushLocalGameSounds(window.site?.sound);
    } else if (event.data?.channel === "lfs-reverb" && pluginEnabled) {
      globalThis.LichessReverb?.configure(event.data.reverb);
    } else if (event.data?.channel === "lfs-maia-sound") {
      if (!foreground()) return;
      const { san, name } = event.data;
      if (typeof san === "string") localGameSounds.push({ san, synthOnly: event.data.synthOnly === true });
      else if (["victory", "defeat", "draw"].includes(name)) localGameSounds.push({ name });
      flushLocalGameSounds(window.site?.sound);
    } else if (event.data?.channel === "lfs-sound-preview" && typeof event.data.name === "string") {
      const sound = window.site?.sound;
      if (!sound?.play) return;
      const key = event.data.name.toLowerCase();
      const settings = soundSettings;
      soundSettings = {
        ...settings,
        [key]: { source: event.data.source || "website", volume: event.data.volume ?? 100 }
      };
      const previousTheme = sound.theme;
      if (event.data.source?.startsWith("pack:") && sound.theme === "silent") sound.theme = "standard";
      const playback = sound.play(event.data.name, 1, performance.now(), preview);
      soundSettings = settings;
      const restoreTheme = () => {
        sound.theme = previousTheme;
      };
      Promise.resolve(playback).then(restoreTheme, restoreTheme);
    }
  });
})();
});
