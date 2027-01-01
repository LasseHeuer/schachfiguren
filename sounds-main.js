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
    } catch { /* Invalid page event. */ }
  });
  document.addEventListener("lfs-flip-sound", event => {
    if (!pluginEnabled || document.documentElement?.hasAttribute("data-lfs-disabled") ||
        typeof event.detail !== "string" || event.detail.length > 20000) return;
    try {
      const { id, patch, start, duration, reverse } = JSON.parse(event.detail);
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

  function dataUrlHash(dataUrl) {
    let hash = 2166136261;
    for (let index = 0; index < dataUrl.length; index++) hash = Math.imul(hash ^ dataUrl.charCodeAt(index), 16777619);
    return (hash >>> 0).toString(16);
  }

  function makeSound(context, buffer) {
    let audioContext;
    let gain;
    const result = {
      play(volume = 1) {
        gain.gain.setValueAtTime(volume, audioContext.currentTime);
        const source = audioContext.createBufferSource();
        source.buffer = buffer;
        source.connect(gain);
        return new Promise(resolve => {
          source.onended = () => {
            source.disconnect();
            resolve();
          };
          source.start(0);
        });
      },
      rewire(nextContext) {
        gain?.disconnect();
        audioContext = nextContext;
        gain = audioContext.createGain();
        gain.connect(audioContext.destination);
      }
    };
    result.rewire(context);
    return result;
  }

  async function loadCustomSound(sound, name, fileName, dataUrl) {
    if (dataUrl.startsWith("chrome-extension://")) {
      await sound.load(name, dataUrl);
      return;
    }
    const cacheKey = `lfs-custom:${fileName}:${dataUrl.length}:${dataUrlHash(dataUrl)}`;
    let customSound = sound.sounds.get(cacheKey);
    if (!customSound) {
      const context = await sound.ctxPromise;
      const buffer = await context.decodeAudioData(dataUrlBytes(dataUrl));
      customSound = makeSound(context, buffer);
      sound.sounds.set(cacheKey, customSound);
    }
    sound.paths.set(name, cacheKey);
  }

  function playOverride(sound, originalPlay, name, volume) {
    const previousTheme = sound.theme;
    if (previousTheme === "silent") sound.theme = "standard";
    try {
      return originalPlay.call(sound, name, volume);
    } finally {
      sound.theme = previousTheme;
    }
  }

  function flushLocalGameSounds(sound) {
    if (!soundSettingsReady || !sound?.play || !sound?.move) return;
    for (const { san, name } of localGameSounds.splice(0)) {
      if (!pluginEnabled || document.documentElement?.hasAttribute("data-lfs-disabled")) continue;
      const playback = name ? sound.play(name) : sound.move({ san });
      Promise.resolve(playback).catch(error => console.warn("Lokaler Spielsound konnte nicht abgespielt werden", error));
    }
  }

  function installSoundHook(sound) {
    if (!sound || patchedSounds.has(sound) || typeof sound.play !== "function") return;
    patchedSounds.add(sound);
    primeFlip(sound);
    const originalPlay = sound.play;
    const originalMove = sound.move;

    sound.play = async function (name, volume = 1) {
      if (!pluginEnabled || document.documentElement?.hasAttribute("data-lfs-disabled")) return originalPlay.call(this, name, volume);
      if (/^(move|capture|check|checkmate|castle|promotion|explosion)$/i.test(name) && puzzleIntro()) return;
      const setting = soundSettings[String(name).toLowerCase()];
      const multiplier = Math.max(0, Math.min(1, Number(setting?.volume ?? 100) / 100));
      const source = setting?.source || "website";
      const overrideName = `lfs:${name}:${source}`;

      if (isPageTransitionSound(name)) {
        const url = soundUrl(this, name);
        const masterVolume = Number(this.getVolume?.() ?? 1);
        if (url && masterVolume > 0 && multiplier > 0) {
          const played = await playAcrossNavigation(url, masterVolume * volume * multiplier);
          if (played) return;
        }
      }

      if (source.startsWith("custom:")) {
        const fileName = source.slice("custom:".length);
        const dataUrl = Object.hasOwn(customFiles, fileName) ? customFiles[fileName] : undefined;
        if (dataUrl) {
          try {
            await loadCustomSound(this, overrideName, fileName, dataUrl);
            return await playOverride(this, originalPlay, overrideName, volume * multiplier);
          } catch (error) {
            console.warn("Eigener Lichess-Sound konnte nicht geladen werden", error);
          }
        }
      } else if (source.startsWith("pack:")) {
        const pack = source.slice("pack:".length);
        const file = `${String(name)[0].toUpperCase()}${String(name).slice(1)}.mp3`;
        const path = this.url(`${pack}/${file}`);
        try {
          await this.load(overrideName, path);
          return await playOverride(this, originalPlay, overrideName, volume * multiplier);
        } catch (error) {
          console.warn(`Lichess-Soundpack ${pack} konnte nicht geladen werden`, error);
        }
      }

      return originalPlay.call(this, name, volume * multiplier);
    };

    if (typeof originalMove === "function") {
      sound.move = function (options) {
        if (!pluginEnabled || document.documentElement?.hasAttribute("data-lfs-disabled")) return originalMove.call(this, options);
        if (puzzleIntro()) return Promise.resolve();
        if (this.theme !== "music" || options?.filter === "game") return originalMove.call(this, options);
        const eventNames = options?.name
          ? [options.name]
          : [options?.san?.includes("x") ? "capture" : "move"];
        if (!options?.name && options?.san?.includes("#")) eventNames.push("checkmate");
        else if (!options?.name && options?.san?.includes("+")) eventNames.push("check");

        const overrides = eventNames.filter(name => {
          const setting = soundSettings[String(name).toLowerCase()];
          return setting?.source && setting.source !== "website";
        });
        if (overrides.length) return Promise.all(overrides.map(name => this.play(name, options?.volume ?? 1)));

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
      soundSettings = event.data.settings && typeof event.data.settings === "object" ? event.data.settings : {};
      customFiles = { ...customFiles, ...(event.data.files && typeof event.data.files === "object" ? event.data.files : {}) };
      soundSettingsReady = true;
      if (window.site?.sound) preloadPageTransitionSounds(window.site.sound);
      flushLocalGameSounds(window.site?.sound);
    } else if (event.data?.channel === "lfs-maia-sound") {
      const { san, name } = event.data;
      if (typeof san === "string") localGameSounds.push({ san });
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
      const playback = sound.play(event.data.name);
      soundSettings = settings;
      const restoreTheme = () => {
        sound.theme = previousTheme;
      };
      Promise.resolve(playback).then(restoreTheme, restoreTheme);
    }
  });
})();
});
