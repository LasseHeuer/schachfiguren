(() => {
  document.getElementById("close-color-picker").append(LichessIcons.create("close", 14));
  for (const button of document.querySelectorAll("[data-replay]")) {
    button.prepend(LichessIcons.create(button.dataset.replay === "forward" ? "next" : "previous", 13));
  }
  const controls = [...document.querySelectorAll("[data-setting]")];
  const colors = globalThis.LichessColors;
  const soundCatalog = globalThis.LichessSoundCatalog;
  const soundSettingsKey = "soundSettings";
  const soundFilesKey = "lfsCustomSoundFiles";
  const soundFilePrefix = "lfsCustomSound:";
  const soundSettingsElement = document.getElementById("sound-settings");
  const soundFolderInput = document.getElementById("sound-folder-input");
  const soundFolderStatus = document.getElementById("sound-folder-status");
  const toggle = document.querySelector('[data-setting="enabled"]');
  const status = document.getElementById("page-status");
  const saveStatus = document.getElementById("save-status");
  const tabs = [...document.querySelectorAll("[data-tab]")];
  const curveTabs = [...document.querySelectorAll("[data-curve-tab]")];
  const colorPicker = document.getElementById("color-picker");
  const colorPickerTitle = document.getElementById("color-picker-title");
  const colorPickerPreview = document.getElementById("color-picker-preview");
  const colorPickerHue = document.getElementById("color-picker-hue");
  const colorPickerSaturation = document.getElementById("color-picker-saturation");
  const colorPickerValue = document.getElementById("color-picker-value");
  const colorPickerSv = document.getElementById("color-picker-sv");
  const colorPickerSvThumb = document.getElementById("color-picker-sv-thumb");
  const colorPickerCanvas = document.getElementById("color-picker-cl-canvas");
  const colorInputs = controls.filter(control => control.type === "color");
  const colorPickerRanges = [colorPickerHue, colorPickerSaturation, colorPickerValue];
  const rangeTimers = new Map();
  let settingPatch = globalThis.LichessSettings.createSettingPatch({});
  let currentSettings = { ...globalThis.LichessSettings.defaults };
  let activeCurveKey = "pieceBounceCurve";
  let activeColorInput;
  let pickerColor;
  let fieldHue;
  let bounceCurveEditor = null;
  let boardCursorCurveEditor = null;
  let currentSoundSettings = {};
  let customSoundNames = [];
  let pendingCustomSelection;
  let openSoundList;
  const customSoundCache = new Map();
  let previewFile;
  globalThis.LichessSettings.bindFineInputs([...controls, ...colorPickerRanges]);

  const uiStateKey = "popupUiState";
  const detailsSections = [...document.querySelectorAll("details")];

  function loadUiState() {
    return JSON.parse(localStorage.getItem(uiStateKey)) ?? {};
  }

  function saveUiState(patch) {
    localStorage.setItem(uiStateKey, JSON.stringify({ ...loadUiState(), ...patch }));
  }

  let flipEditor;
  let flipWobbleEditor;
  let flipPreview;
  let flipSoundEditor;
  let flipPreviewTimer;
  const flipPanel = document.getElementById("panel-drehung");
  const soundPanel = flipPanel.querySelector(".flip-synth");
  const soundTab = flipPanel.querySelector('[data-flip-tab="sound"]');
  soundTab.prepend(LichessIcons.create("wave", 11));
  const soundLink = document.getElementById("open-flip-synth");
  soundLink.prepend(LichessIcons.create("wave", 13));
  soundLink.onclick = () => { setTab("drehung"); soundTab.click(); };

  function playFlipPreview() {
    clearTimeout(flipPreviewTimer);
    const start = flipPreview?.play();
    flipSoundEditor?.play(start);
  }
  function saveFlipSound(patch, preview) {
    currentSettings.boardFlipSound = patch;
    if (!patch.enabled || !patch.volume) globalThis.LichessFlipSound.cancel();
    chrome.storage.local.set({ boardFlipSound: patch }, () => { saveStatus.textContent = "Gespeichert"; });
    if (preview) playFlipPreview();
  }

  async function refreshFlipPreview() {
    clearTimeout(flipPreviewTimer);
    flipPreview?.stop();
    flipSoundEditor?.stop();
    if (!flipPanel || flipPanel.hidden) return;
    if (!flipPreview) {
      const [{ createFlipPreview }, { createSoundEditor }] = await Promise.all([
        import("./board-flip-preview.mjs"), import("./flip-sound-editor.mjs"),
      ]);
      flipPreview ??= createFlipPreview(flipPanel);
      flipSoundEditor ??= createSoundEditor(soundPanel, saveFlipSound);
    }
    if (!flipPanel.hidden) {
      globalThis.LichessFlipSound.prepare(currentSettings.boardFlipSound, null,
        currentSettings.boardFlipDurationMs, currentSettings.boardFlipReverse);
      flipSoundEditor.show(currentSettings.boardFlipSound, currentSettings.boardFlipDurationMs);
      flipPreview.show(currentSettings);
    }
  }

  flipPanel?.querySelectorAll("[data-flip-tab]").forEach(button => {
    button.addEventListener("click", () => {
      for (const tab of flipPanel.querySelectorAll("[data-flip-tab]")) tab.setAttribute("aria-pressed", String(tab === button));
      for (const group of flipPanel.querySelectorAll("[data-flip-group]")) group.hidden = group.dataset.flipGroup !== button.dataset.flipTab;
      if (button === soundTab) flipSoundEditor?.show(currentSettings.boardFlipSound, currentSettings.boardFlipDurationMs);
    });
  });
  function saveFlipCurve(curve) {
    currentSettings.boardFlipCurve = curve;
    chrome.storage.local.set({ boardFlipCurve: curve }, () => { saveStatus.textContent = "Gespeichert"; });
    refreshFlipPreview();
    updateReplayTimes();
  }
  flipPanel?.querySelector("[data-flip-linear]")?.addEventListener("click", () => {
    const linear = [.25, -22.5, .75, -67.5];
    flipEditor.setValue(linear);
    saveFlipCurve(linear);
  });
  flipPanel?.addEventListener("input", event => {
    if (soundPanel.contains(event.target)) return;
    clearTimeout(flipPreviewTimer);
    flipPreviewTimer = setTimeout(refreshFlipPreview, 140);
  });
  document.getElementById("flip-play")?.addEventListener("click", playFlipPreview);
  document.getElementById("flip-reset")?.addEventListener("click", () => {
    const patch = { boardFlipCurve: globalThis.LichessSettings.defaults.boardFlipCurve,
      boardFlipSound: globalThis.LichessSettings.defaults.boardFlipSound,
      boardFlipWobbleCurve: globalThis.LichessSettings.defaults.boardFlipWobbleCurve };
    for (const control of flipPanel.querySelectorAll("[data-setting]")) {
      clearTimeout(rangeTimers.get(control));
      rangeTimers.delete(control);
      const key = control.dataset.setting;
      patch[key] = globalThis.LichessSettings.defaults[key];
    }
    showSettings({ ...currentSettings, ...patch });
    chrome.storage.local.set(patch, () => { saveStatus.textContent = "Brettdrehung zurückgesetzt"; });
  });

  const timingPanel = document.getElementById("panel-zugzeiten");
  let timingPreview;
  let timingRevision = 0;
  async function updateReplayTimes(event) {
    const revision = ++timingRevision;
    timingPreview?.stop();
    if (!timingPanel || timingPanel.hidden) return;
    const { createTimingPreview } = await import("./board-flip-preview.mjs");
    if (revision !== timingRevision) return;
    timingPreview ??= createTimingPreview(timingPanel, previewReplaySound);
    const key = event?.target?.dataset.setting;
    const direction = key === "boardFlipRewindPlyMs" ? true : key === "boardFlipReplayPlyMs" ? false : undefined;
    timingPreview.show(currentSettings, direction, key === "previewSnapshotSpeed");
  }
  timingPanel?.addEventListener("input", updateReplayTimes);
  timingPanel?.addEventListener("change", updateReplayTimes);

  function setTab(name, focus = false) {
    saveUiState({ tab: name });
    if (name === "sounds") showEventEditor();
    else stopSoundPreview();
    for (const tab of tabs) {
      const active = tab.dataset.tab === name;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      if (active && focus) tab.focus();
    }
    for (const panel of document.querySelectorAll("[data-panel]")) {
      panel.hidden = panel.dataset.panel !== name;
    }
    refreshFlipPreview();
    updateReplayTimes();
  }

  // Duplicated sections (attack and defense) each have their own output element, so all of them are updated.
  function updateOutput(control) {
    if (control.type !== "range") return;
    const text = formatOutput(control);
    for (const output of document.querySelectorAll(`[data-value-for="${control.dataset.setting}"]`)) output.value = text;
  }

  function formatOutput(control) {
    if (["previewSnapshotSpeed", "previewSnapshotHoverScale"].includes(control.dataset.setting)) return Number(control.value).toLocaleString("de-DE") + "×";
    if (["threatMoveDepth", "defenseHighlightDepth", "wedgePotentialCutoffValue", "wedgePotentialPerPieceCount"].includes(control.dataset.setting)) {
      return control.value;
    }
    if (control.dataset.setting === "boardCursorDiameterPx") return `${control.value}%`;
    if (control.dataset.setting.endsWith("Px")) return `${control.value} px`;
    if (control.dataset.setting === "boardCursorSpeedThresholdPxPerSecond") return `${control.value} px/s`;
    if (["wedgeOpacity", "movePreviewOriginOpacity"].includes(control.dataset.setting)) return `${Math.round(Number(control.value) * 100)}%`;
    if (control.dataset.setting === "boardFlipSwings") return control.value;
    if (control.dataset.setting === "boardFlipReplayMaxMs") return Number(control.value) ? control.value + " ms" : "Unbegrenzt";
    if (control.dataset.setting.startsWith("boardFlip") && control.dataset.setting.endsWith("Deg")) return `${control.value}\u00b0`;
    if (["boardFlipDurationMs", "boardFlipClockDurationMs", "boardFlipReplayPlyMs", "boardFlipRewindPlyMs", "boardFlipEndFadeMs", "moveAnimationDuration", "zenPreviewSlideMs", "previewMovePauseMs", "zenPreviewFadeMs"].includes(control.dataset.setting)) return `${control.value} ms`;
    if (control.dataset.setting === "moveAnimationDistanceFactor") return `${Number(control.value).toFixed(2)}x`;
    if (control.dataset.setting === "zenClockBlinkFrequency") return `${Number(control.value).toFixed(1)} Hz`;
    if (control.dataset.setting === "threatCenterHatchSpeed") return `${Number(control.value).toFixed(2)} Felder/s`;
    if (["pieceBounceTiming", "pieceBounceDuration", "pieceBounceWiggleDuration", "promotionPreviewIntervalMs", "defenseHighlightWaveIntervalMs", "defenseHighlightDurationMs", "defensePreviewThresholdMs", "boardCursorResponseMs"].includes(control.dataset.setting)) {
      return `${control.value} ms`;
    }
    if (["pieceBounceWiggleAngle", "threatArcAngleDeg", "threatSquareAngleDeg", "threatCenterHatchAngleDeg"].includes(control.dataset.setting)) {
      return `${control.value}°`;
    }
    if (["threatOwnSeeThrough", "threatOpponentSeeThrough", "threatDepthFactor", "threatArcRadius", "threatArcThickness", "segmentFigureMargin", "threatSquareRadius", "threatSquareThickness", "threatSquareFigureMargin", "threatMoveFieldRadius", "threatLineRadius", "threatLineLength", "threatLineThickness", "threatLineGap", "threatDotGap", "threatLineFigureMargin", "threatLineCurvature"].includes(control.dataset.setting)) {
      return `${Math.round(Number(control.value) * 100)}%`;
    }
    return `${control.value}%`;
  }

  function renderColorField(hue) {
    const rect = colorPickerSv.getBoundingClientRect();
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(2, Math.round(rect.width * scale));
    const height = Math.max(2, Math.round(rect.height * scale));
    if (fieldHue === hue && colorPickerCanvas.width === width && colorPickerCanvas.height === height) return;
    fieldHue = hue;
    colorPickerCanvas.width = width;
    colorPickerCanvas.height = height;
    const context = colorPickerCanvas.getContext("2d");
    const image = context.createImageData(width, height);
    for (let y = 0; y < height; y++) {
      const row = colors.toGamut({ l: 1 - y / (height - 1), c: 0.4, h: hue, alpha: 1 });
      for (let x = 0; x < width; x++) {
        // Use the entire available gamut at each lightness, without clipped plateaus.
        const rgb = colors.toRgb({ ...row, c: x / (width - 1) * row.c });
        const offset = (y * width + x) * 4;
        image.data[offset] = rgb[0];
        image.data[offset + 1] = rgb[1];
        image.data[offset + 2] = rgb[2];
        image.data[offset + 3] = 255;
      }
    }
    context.putImageData(image, 0, 0);
  }

  function renderColorPicker(color = colors.format(pickerColor)) {
    const { h, c, l } = pickerColor;
    colorPickerHue.value = String(h);
    colorPickerValue.value = String(l * 100);
    colorPickerPreview.value = color;
    colorPickerPreview.textContent = `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${h.toFixed(1)})`;
    colorPickerPreview.title = color;
    colorPickerPreview.style.backgroundColor = colors.format(colors.toGamut(pickerColor));
    colorPickerPreview.style.color = l < 0.6 ? "oklch(1 0 0)" : colors.toOklch("#202620");
    const maxChroma = colors.toGamut({ ...pickerColor, c: 0.4 }).c;
    colorPickerSaturation.max = String(Math.max(0.0001, maxChroma));
    colorPickerSaturation.value = String(c);
    colorPickerSvThumb.style.left = `${maxChroma > 0.000001 ? Math.min(c / maxChroma, 1) * 100 : 0}%`;
    colorPickerSvThumb.style.top = `${(1 - l) * 100}%`;
    document.getElementById("color-picker-hue-value").value = `${h.toFixed(1)}`;
    document.getElementById("color-picker-saturation-value").value = c.toFixed(4);
    document.getElementById("color-picker-value-value").value = `${(l * 100).toFixed(2)}%`;
    for (const [control, channel, maximum] of [[colorPickerHue, "h", 360], [colorPickerSaturation, "c", maxChroma], [colorPickerValue, "l", 1]]) {
      const count = channel === "h" ? 36 : channel === "c" ? 1 : 16;
      const stops = Array.from({ length: count + 1 }, (_, index) => {
        const sample = colors.toGamut({ ...(channel === "h" ? { l: 0.72, c: 0.12, h, alpha: 1 } : pickerColor), alpha: 1, [channel]: index / count * maximum });
        return `${colors.format(sample)} ${index / count * 100}%`;
      });
      control.style.setProperty("--picker-track", `linear-gradient(90deg in oklch, ${stops.join(", ")})`);
    }
    renderColorField(h);
  }

  function showColorPicker(control) {
    activeColorInput = control;
    colorPickerTitle.textContent = control.closest("label")?.querySelector("span")?.textContent.trim() || "Farbe";
    const color = currentSettings[control.dataset.setting];
    pickerColor = colors.parse(color);
    colorPicker.hidden = false;
    renderColorPicker(color);
  }

  function updateColorFromPicker() {
    if (!activeColorInput) return;
    pickerColor = colors.toGamut(pickerColor);
    const color = colors.format(pickerColor);
    renderColorPicker(color);
    if (currentSettings[activeColorInput.dataset.setting] === color) return;
    activeColorInput.value = colors.toHex(pickerColor);
    saveControl(activeColorInput, color);
  }

  function hideColorPicker() {
    colorPicker.hidden = true;
    activeColorInput = undefined;
  }

  let svDrag;
  function updateColorFromSv(event) {
    if (!svDrag || event.pointerId !== svDrag.pointerId) return;
    const rect = colorPickerSv.getBoundingClientRect();
    let fraction;
    let lightness;
    if (svDrag.shiftKey) {
      if (event.clientX === svDrag.x && event.clientY === svDrag.y) return;
      fraction = svDrag.fraction + (event.clientX - svDrag.x) / rect.width * 0.25;
      lightness = svDrag.lightness - (event.clientY - svDrag.y) / rect.height * 0.25;
    } else {
      fraction = (event.clientX - rect.left) / rect.width;
      lightness = (rect.bottom - event.clientY) / rect.height;
    }
    const row = colors.toGamut({ ...pickerColor, c: 0.4, l: Math.max(0, Math.min(1, lightness)) });
    pickerColor = { ...row, c: Math.max(0, Math.min(1, fraction)) * row.c };
    updateColorFromPicker();
  }

  function showSettings(values) {
    const settings = globalThis.LichessSettings.normalize(values);
    currentSettings = settings;
    reverbEditor.show(settings.soundReverb);
    setCurveTab(activeCurveKey);
    for (const control of controls) {
      const value = settings[control.dataset.setting];
      if (control.type === "checkbox") control.checked = value;
      else if (control.type === "color") control.value = colors.toHex(colors.toGamut(colors.parse(value)));
      else control.value = value;
      updateOutput(control);
    }
    updateThreatDisplayControls();
    updateDependentControls();
    globalThis.LichessCapturePreview?.show(settings);
    bounceCurveEditor?.updatePreviewPieces();
    flipEditor?.setValue(settings.boardFlipCurve, globalThis.LichessSettings.defaults.boardFlipCurve);
    flipWobbleEditor?.setValue(settings.boardFlipWobbleCurve, globalThis.LichessSettings.defaults.boardFlipWobbleCurve);
    boardCursorCurveEditor?.setValue(settings.boardCursorCurve, globalThis.LichessSettings.defaults.boardCursorCurve);
    zenSlideEditor.setValue(settings.zenPreviewSlideCurve);
    refreshFlipPreview();
    updateReplayTimes();
  }

  function saveControl(control, color) {
    clearTimeout(rangeTimers.get(control));
    rangeTimers.delete(control);
    const value = control.type === "checkbox" ? control.checked
      : control.type === "range" || control.dataset.setting === "boardFlipReplayMoves" ? Number(control.value)
        : control.type === "color" ? colors.toOklch(color ?? control.value)
          : control.value;
    currentSettings[control.dataset.setting] = value;
    globalThis.LichessCapturePreview?.show(currentSettings, control.dataset.setting);
    syncDuplicateControls(control);
    chrome.storage.local.set(settingPatch(control.dataset.setting, value, currentSettings), () => {
      saveStatus.textContent = chrome.runtime.lastError ? "Speichern fehlgeschlagen" : "Gespeichert";
    });
  }

  function saveCurve(curve, key = activeCurveKey) {
    const value = globalThis.LichessSettings.normalize({ ...currentSettings, [key]: curve })[key];
    currentSettings[key] = value;
    chrome.storage.local.set(settingPatch(key, value, currentSettings), () => {
      saveStatus.textContent = "Gespeichert";
    });
  }

  function saveBoardCursorCurve(curve) {
    const value = globalThis.LichessSettings.normalize({ ...currentSettings, boardCursorCurve: curve }).boardCursorCurve;
    currentSettings.boardCursorCurve = value;
    chrome.storage.local.set({ boardCursorCurve: value }, () => {
      saveStatus.textContent = "Gespeichert";
    });
  }

  // Duration of the active curve's animation, used by the curve preview.
  function previewDuration(distance = 1) {
    const durationKeys = { pieceBounceCurve: "pieceBounceDuration", pieceBounceWiggleCurve: "pieceBounceWiggleDuration", moveAnimationCurve: "moveAnimationDuration" };
    const baseDuration = activeCurveKey === "moveAnimationCurve" && currentSettings.moveAnimationLichessSpeed
      ? 250
      : currentSettings[durationKeys[activeCurveKey]];
    if (activeCurveKey !== "moveAnimationCurve" || !currentSettings.moveAnimationTimeDistance) return baseDuration;
    return baseDuration + distance * currentSettings.moveAnimationDistanceFactor * baseDuration;
  }

  function previewPieceUrl(piece = "r", color = "w", settings = currentSettings) {
    const asset = globalThis.LichessSettings.getPieceAsset(settings, color, piece);
    return chrome.runtime.getURL(asset);
  }

  function setCurveTab(key) {
    if (!Array.isArray(globalThis.LichessSettings.defaults[key])) return;
    activeCurveKey = key;
    for (const tab of curveTabs) tab.setAttribute("aria-pressed", String(tab.dataset.curveTab === key));
    bounceCurveEditor?.setValue(currentSettings[key], globalThis.LichessSettings.defaults[key]);
  }

  // data-depends-on lists conditions separated by spaces: "name" needs a checked checkbox, "name=value" needs that select value.
  function isConditionMet(condition) {
    if (condition.startsWith("!")) return !isConditionMet(condition.slice(1));
    const [name, value] = condition.split("=");
    const control = document.querySelector(`[data-setting="${name}"]`);
    return value === undefined ? control.checked : control.value === value;
  }

  // Dropdowns and sliders are only shown while their conditions (data-depends-on) are met.
  function updateDependentControls() {
    for (const element of document.querySelectorAll("[data-depends-on]")) {
      element.hidden = !element.dataset.dependsOn.split(" ").every(isConditionMet);
    }
  }

  function customSoundStorageKey(name) {
    return `${soundFilePrefix}${name}`;
  }

  function readCustomSound(name) {
    if (customSoundCache.has(name)) return Promise.resolve(customSoundCache.get(name));
    return new Promise(resolve => {
      chrome.storage.local.get(customSoundStorageKey(name), values => {
        const dataUrl = values[customSoundStorageKey(name)] || (soundCatalog.customFiles.includes(name)
          ? chrome.runtime.getURL(`sounds/${encodeURIComponent(name)}`)
          : undefined);
        if (dataUrl) customSoundCache.set(name, dataUrl);
        resolve(dataUrl);
      });
    });
  }

  function previewWebsiteSound(event, source, volume) {
    return new Promise(resolve => {
      chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
        const tab = tabs[0];
        if (!tab?.url?.startsWith("https://lichess.org/")) {
          resolve(false);
          return;
        }
        chrome.tabs.sendMessage(tab.id, { type: "lfs-preview-sound", name: event.id, source, volume: Number(volume) }, response => {
          resolve(!chrome.runtime.lastError && response?.ok === true);
        });
      });
    });
  }

  function previewReplaySound(duration) {
    const event = soundCatalog.events.find(item => item.sync === "replay");
    const setting = currentSoundSettings[event.key];
    if (setting?.source === "synth") {
      return globalThis.LichessFlipSound.play(eventPatch(event), performance.now(), duration,
        false, null, { channel: event.key, envelope: setting.envelope });
    }
    if (setting?.source?.startsWith("custom:")) {
      previewSound(event, setting.source, setting.volume ?? 100, duration);
      return stopSoundPreview;
    }
  }

  async function previewSound(event, source, volume, duration = 1000) {
    if (source === "synth") return previewSynth(event);
    stopSoundPreview();
    const revision = previewRevision;
    if (source === "off" || source === "inherit") return;
    if (!source.startsWith("custom:")) {
      if (await previewWebsiteSound(event, source, volume)) return;
      if (revision === previewRevision) soundFolderStatus.textContent = "Für diese Vorschau muss Lichess geöffnet sein.";
      return;
    }
    const url = await readCustomSound(source.slice("custom:".length));
    if (revision !== previewRevision) return;
    if (!url) {
      soundFolderStatus.textContent = "Ordner „sounds“ waehlen, um diese Datei zu laden und vorzuspielen.";
      return;
    }
    try {
      const fx = globalThis.LichessFlipSound;
      const ctx = fx.getContext(null);
      if (previewFile?.url !== url) {
        const job = fetch(url).then(response => response.arrayBuffer()).then(bytes => ctx.decodeAudioData(bytes));
        previewFile = { url, job };
        job.catch(() => { if (previewFile?.job === job) previewFile = undefined; });
      }
      const buffer = await previewFile.job;
      if (revision !== previewRevision) return;
      const loopMs = event.sync === "replay" && currentSoundSettings[event.key]?.sync ? duration : undefined;
      fx.play(undefined, performance.now(), 0, false, null, { buffer, loopMs, channel: "preview",
        volume: Number(volume) / 100, envelope: currentSoundSettings[event.key]?.envelope });
    } catch {
      if (revision === previewRevision) soundFolderStatus.textContent = "Soundvorschau konnte nicht abgespielt werden.";
    }
  }

  const soundEvent = document.getElementById("sound-event");
  const soundCopy = document.getElementById("sound-copy");
  const eventPanel = soundPanel.cloneNode(true);
  eventPanel.removeAttribute("data-flip-group");
  for (const control of eventPanel.querySelectorAll("[id]")) control.id = "event-" + control.id;
  const eventToggle = eventPanel.querySelector("#event-synth-enabled");
  eventToggle.parentElement.lastChild.textContent = "Aktiv";
  eventPanel.querySelector("#event-synth-volume").parentElement.title = "Lautstärke des Klangs";
  document.getElementById("sound-editor").append(eventPanel);
  const eventOptions = new Map();
  const initialSoundEvent = loadUiState().soundEvent;
  let selectedEvent = soundCatalog.events.find(item => item.key === initialSoundEvent) ?? soundCatalog.events[0];
  let eventEditor, playButton, previewRevision = 0;
  let group;
  for (const item of soundCatalog.events) {
    if (group?.label !== item.group) {
      group = document.createElement("optgroup");
      group.label = item.group;
      soundEvent.append(group);
    }
    const option = new Option(item.label, item.key);
    eventOptions.set(item.key, option);
    group.append(option);
  }
  soundEvent.value = selectedEvent.key;
  soundEvent.onchange = () => {
    selectedEvent = soundCatalog.events[soundEvent.selectedIndex];
    saveUiState({ soundEvent: selectedEvent.key });
    renderSoundSettings();
  };
  for (const [id, delta] of [["prev", -1], ["next", 1]]) {
    const button = document.getElementById("sound-" + id);
    button.append(LichessIcons.create(delta < 0 ? "previous" : "next", 12));
    button.onclick = () => {
      if (soundEvent.disabled) return;
      soundEvent.selectedIndex = (soundEvent.selectedIndex + delta + soundEvent.length) % soundEvent.length;
      soundEvent.onchange();
    };
  }
  const eventDuration = event => soundCatalog.durationFor(event, currentSettings);
  const eventPatch = event => currentSoundSettings[event.key]?.patch ?? event.patch;

  const reverbEditor = createReverbEditor({
    save(soundReverb) {
      currentSettings.soundReverb = soundReverb;
      chrome.storage.local.set({ soundReverb }, () => {
        saveStatus.textContent = chrome.runtime.lastError ? "Speichern fehlgeschlagen" : "Hall gespeichert";
      });
    },
    stop: stopSoundPreview,
    async audition() {
      stopSoundPreview();
      const fx = globalThis.LichessFlipSound, revision = previewRevision;
      const ctx = fx.getContext(null);
      if (ctx.state === "suspended") await ctx.resume();
      if (revision !== previewRevision) return;
      globalThis.LichessReverb.input(ctx);
      const start = performance.now() + 40;
      for (const [key, offset] of [["select", 0], ["capture", 115], ["flip", 175]]) {
        const event = soundCatalog.events.find(item => item.key === key);
        const patch = event ? { ...event.patch, ...eventPatch(event) } : currentSettings.boardFlipSound;
        const duration = event ? eventDuration(event) ?? patch.duration : currentSettings.boardFlipDurationMs;
        fx.play({ ...patch, enabled: true }, start + offset, duration, false, null, { channel: "room-demo" });
      }
    },
  });

  function stopSoundPreview() {
    previewRevision++;
    globalThis.LichessFlipSound.cancel("room-demo");
    globalThis.LichessFlipSound.cancel("preview");
    eventEditor?.stop();
  }

  function previewSynth(event) {
    stopSoundPreview();
    const patch = eventPatch(event);
    // Audition at least two passes so the seam is audible even with long cycles.
    const ms = eventDuration(event) ?? patch.duration;
    const duration = patch.loop ? Math.max(ms, 2 * patch.duration) : ms;
    const stop = globalThis.LichessFlipSound.play(patch, performance.now(), duration, false, null,
      { channel: "preview", envelope: currentSoundSettings[event.key]?.envelope });
    if (stop && event === selectedEvent) eventEditor?.play(stop.startTime, duration);
  }

  function updateSoundLabel(event) {
    const setting = currentSoundSettings[event.key];
    const active = setting?.source === "synth" && setting.patch?.enabled !== false && setting.patch?.volume !== 0;
    eventOptions.get(event.key).textContent = event.label + (active ? "  ♪" : "");
  }

  function saveSound(change) {
    const key = selectedEvent.key;
    currentSoundSettings[key] = { ...currentSoundSettings[key], ...change };
    currentSettings[soundSettingsKey] = currentSoundSettings;
    updateSoundLabel(selectedEvent);
    chrome.storage.local.set({ [soundSettingsKey]: currentSoundSettings }, () => {
      saveStatus.textContent = chrome.runtime.lastError ? "Speichern fehlgeschlagen" : "Klang gespeichert";
    });
  }

  function saveEventPatch(patch, preview) {
    saveSound({ source: "synth", patch: structuredClone(patch) });
    playButton.disabled = !patch.enabled || !patch.volume;
    if (playButton.disabled) stopSoundPreview();
    else if (preview) previewSynth(selectedEvent);
  }

  function showEventEditor() {
    if (eventPanel.hidden || !eventEditor) return;
    const glow = selectedEvent.sync === "glow", replay = selectedEvent.sync === "replay";
    eventPanel.querySelector("#event-synth-sync").parentElement.title = replay
      ? "An die Dauer der ganzen Zugfolge anpassen oder einmal mit fester Länge starten"
      : glow ? "Dauer des Glanzes auf der Figur" : "Eingestellte Grunddauer der Zuganimation, mindestens 80 ms";
    eventEditor.show(eventPatch(selectedEvent), eventDuration(selectedEvent), replay ? "Ganze Dauer" : glow ? "Mit Glanz" : "Zugzeit", replay);
  }
  import("./flip-sound-editor.mjs").then(({ createSoundEditor }) => {
    eventEditor = createSoundEditor(eventPanel, saveEventPatch, "event-");
    showEventEditor();
  });

  function useSynth(patch) {
    const value = structuredClone(patch);
    if (!selectedEvent.sync) value.sync = false;
    if (selectedEvent.sync !== "replay") delete value.loop;
    const previous = currentSoundSettings[selectedEvent.key];
    const previousSource = previous?.source === "synth" ? previous.previousSource : previous?.source;
    saveSound({ source: "synth", patch: value, previousSource });
    renderSoundSettings();
    previewSynth(selectedEvent);
  }
  soundCopy.onchange = () => {
    const key = soundCopy.value;
    if (!key) return;
    const patch = key === "flip"
      ? { ...globalThis.LichessFlipSound.normalize(currentSettings.boardFlipSound), variants: currentSettings.boardFlipSound.variants }
      : currentSoundSettings[key].patch;
    useSynth({ ...patch, enabled: true, sync: false, duration: patch.sync && !patch.loop
      ? (key === "flip" ? currentSettings.boardFlipDurationMs : eventDuration(soundCatalog.events.find(e => e.key === key)))
      : patch.duration });
  };

  function renderSoundSettings() {
    stopSoundPreview();
    openSoundList = undefined;
    soundEvent.disabled = false;
    soundSettingsElement.replaceChildren();
    soundCopy.replaceChildren(new Option("Klang übernehmen …", ""), new Option("Brettdrehung", "flip"));
    for (const item of soundCatalog.events) {
      updateSoundLabel(item);
      if (item !== selectedEvent && currentSoundSettings[item.key]?.patch) soundCopy.add(new Option(item.label, item.key));
    }

    const event = selectedEvent;
    const setting = currentSoundSettings[event.key] ?? {};
    const sourceOptions = [];
    if (event.kind === "site") sourceOptions.push({ source: "website", label: "Lichess (aktuelle Auswahl)" });
    if (event.kind === "special") sourceOptions.push({ source: "inherit", label: "Wie Zug / Schlag" });
    sourceOptions.push({ source: "off", label: "Aus" }, { source: "synth", label: "Klangmodul" });
    if (event.kind === "site") {
      for (const pack of soundCatalog.packs) {
        if (!event.packs || event.packs.includes(pack.id)) sourceOptions.push({ source: "pack:" + pack.id, label: pack.label });
      }
    }
    const selectedNames = Object.values(currentSoundSettings).map(value => value?.source)
      .filter(source => typeof source === "string" && source.startsWith("custom:")).map(source => source.slice(7));
    for (const name of new Set([...soundCatalog.customFiles, ...customSoundNames, ...selectedNames])) {
      sourceOptions.push({ source: "custom:" + name, label: "Eigener Sound · " + name });
    }
    const selected = sourceOptions.find(option => option.source === setting.source) ?? sourceOptions[0];
    const editing = selected.source === "synth";
    const silent = selected.source === "off" || selected.source === "inherit";
    const row = document.createElement("section");
    row.className = "sound-setting";
    const actions = document.createElement("div");
    actions.className = "sound-actions synth-row";
    const button = (label, icon) => {
      const control = document.createElement("button");
      control.type = "button";
      if (icon) control.append(LichessIcons.create(icon, 11));
      control.append(label);
      return control;
    };
    const trigger = button("▾  " + selected.label);
    trigger.title = selected.label;
    trigger.className = "sound-select-trigger";
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-label", "Quelle für " + event.label + " · " + selected.label);
    const options = document.createElement("div");
    options.className = "sound-option-list";
    options.id = "sound-options-" + event.key;
    options.setAttribute("role", "listbox");
    options.hidden = true;
    trigger.setAttribute("aria-controls", options.id);
    const edit = button("Klang", "wave");
    edit.title = editing ? "Zur vorherigen Klangquelle zurückkehren" : "Klangmodul für " + event.label + " verwenden";
    edit.setAttribute("aria-pressed", String(editing));
    edit.onclick = () => {
      if (!editing) useSynth({ ...eventPatch(event), enabled: true });
      else {
        saveSound({ source: setting.previousSource ?? sourceOptions[0].source });
        renderSoundSettings();
      }
      soundSettingsElement.querySelector("[aria-pressed]").focus();
    };
    playButton = button("Abspielen", "play");
    playButton.disabled = silent || (editing && (eventPatch(event).enabled === false || !eventPatch(event).volume));
    playButton.onclick = () => previewSound(event, selected.source, volume.value);
    actions.append(trigger, edit, playButton);
    row.append(actions, options);

    function closeOptions() {
      options.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
      openSoundList = undefined;
    }
    trigger.onclick = () => {
      if (!options.hidden) return closeOptions();
      options.hidden = false;
      trigger.setAttribute("aria-expanded", "true");
      openSoundList = options;
    };
    trigger.onkeydown = e => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      if (options.hidden) trigger.click();
      options.querySelector('[aria-selected="true"]').focus();
    };
    for (const choice of sourceOptions) {
      const option = button(choice.label);
      option.className = "sound-option";
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", String(choice === selected));
      option.onpointerenter = () => previewSound(event, choice.source, volume.value);
      option.onclick = () => {
        closeOptions();
        if (choice.source.startsWith("custom:") && !soundCatalog.customFiles.includes(choice.source.slice(7))
            && !customSoundNames.includes(choice.source.slice(7))) {
          pendingCustomSelection = { eventKey: event.key, source: choice.source };
          soundFolderStatus.textContent = "Wähle den Ordner mit der eigenen Datei.";
          soundFolderInput.click();
          return;
        }
        if (choice.source === "synth") useSynth(eventPatch(event));
        else {
          saveSound({ source: choice.source, volume: Number(volume.value) });
          renderSoundSettings();
        }
        soundSettingsElement.querySelector(".sound-select-trigger").focus();
      };
      option.onkeydown = e => {
        if (e.key === "Escape") { closeOptions(); trigger.focus(); }
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          (e.key === "ArrowUp" ? option.previousElementSibling : option.nextElementSibling)?.focus();
        }
      };
      options.append(option);
    }

    const volumeLabel = document.createElement("label");
    volumeLabel.className = "sound-volume";
    const volume = document.createElement("input");
    volume.type = "range";
    volume.value = setting.volume ?? 100;
    volume.setAttribute("aria-label", "Lautstärke für " + event.label);
    const output = document.createElement("output");
    output.value = volume.value + "%";
    volumeLabel.append("Lautstärke", volume, output);
    volume.oninput = () => {
      output.value = volume.value + "%";
      saveSound({ source: selected.source, volume: Number(volume.value) });
    };
    volume.onchange = playButton.onclick;
    if (!editing && !silent) row.append(volumeLabel);
    if (event.sync === "replay") {
      if (selected.source.startsWith("custom:")) {
        const label = document.createElement("label");
        label.className = "switch-setting";
        const sync = document.createElement("input");
        sync.type = "checkbox";
        sync.role = "switch";
        sync.checked = setting.sync === true;
        sync.onchange = () => { saveSound({ sync: sync.checked }); playButton.click(); };
        label.append("Ganze Dauer · Datei wiederholen", sync);
        row.append(label);
      }
      const help = document.createElement("p");
      help.className = "sound-help";
      help.textContent = editing
        ? "„Ganze Dauer“ passt die Kurve an die Zugfolge an. „Loop“ koppelt die Kurvenenden und wiederholt den Klang bis zum letzten Zug. Der Regler bestimmt dann die Länge einer Schleife."
        : "Für Snapshots, Rücklauf, Self Play und Rätsel. „Ganze Dauer“ folgt der Zugfolge. Ausgeschaltet erklingt der Ton einmal beim Start.";
      row.append(help);
      if (!silent) {
        const controls = document.getElementById("replay-envelope").content.cloneNode(true);
        const envelope = { ...setting.envelope };
        for (const control of controls.querySelectorAll("[data-ramp]")) {
          const key = control.dataset.ramp;
          const output = control.nextElementSibling;
          control.value = envelope[key] ?? 5;
          output.value = control.value + " ms";
          control.oninput = () => {
            output.value = control.value + " ms";
            envelope[key] = control.valueAsNumber;
            saveSound({ envelope: { ...envelope } });
          };
          control.onchange = playButton.onclick;
        }
        row.append(controls);
      }
    }
    if (!editing) {
      const help = document.createElement("p");
      help.className = "sound-help";
      const label = globalThis.LichessFlipSound.presets[eventPatch(event).preset]?.label;
      help.textContent = "„Klang“ aktiviert die Vorlage „" + label + "“. Ein zweiter Klick stellt die bisherige Quelle wieder her.";
      row.append(help);
    }
    soundSettingsElement.append(row);
    eventPanel.hidden = !editing;
    showEventEditor();
  }

  function readAudioFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.addEventListener("load", () => resolve(reader.result), { once: true });
      reader.addEventListener("error", () => reject(reader.error), { once: true });
      reader.readAsDataURL(file);
    });
  }

  async function importSoundFolder() {
    const files = [...soundFolderInput.files].filter(file => file.type.startsWith("audio/") || /\.(wav|mp3|ogg|opus|m4a|aac)$/i.test(file.name));
    if (!files.length) {
      soundFolderStatus.textContent = "Im ausgewaehlten Ordner wurden keine Audiodateien gefunden.";
      pendingCustomSelection = undefined;
      soundFolderInput.value = "";
      return;
    }
    soundFolderStatus.textContent = `${files.length} Sounddateien werden geladen …`;
    const storedFiles = {};
    const importedNames = new Set(customSoundNames);
    try {
      for (const file of files) {
        const relativeName = file.webkitRelativePath.split("/").slice(1).join("/") || file.name;
        storedFiles[customSoundStorageKey(relativeName)] = await readAudioFile(file);
        importedNames.add(relativeName);
      }
    } catch {
      soundFolderStatus.textContent = "Mindestens eine Sounddatei konnte nicht gelesen werden.";
      pendingCustomSelection = undefined;
      soundFolderInput.value = "";
      return;
    }
    storedFiles[soundFilesKey] = [...importedNames].sort((a, b) => a.localeCompare(b));
    chrome.storage.local.set(storedFiles, () => {
      if (chrome.runtime.lastError) {
        soundFolderStatus.textContent = "Sounddateien konnten nicht gespeichert werden.";
        pendingCustomSelection = undefined;
        soundFolderInput.value = "";
        return;
      }
      for (const file of files) {
        const relativeName = file.webkitRelativePath.split("/").slice(1).join("/") || file.name;
        customSoundCache.delete(relativeName);
      }
      customSoundNames = storedFiles[soundFilesKey];
      let importMessage = `${customSoundNames.length} eigene Sounddateien verfuegbar.`;
      if (pendingCustomSelection) {
        const fileName = pendingCustomSelection.source.slice("custom:".length);
        if (customSoundNames.includes(fileName)) {
          const current = currentSoundSettings[pendingCustomSelection.eventKey] ?? { volume: 100 };
          currentSoundSettings[pendingCustomSelection.eventKey] = { ...current, source: pendingCustomSelection.source };
          currentSettings[soundSettingsKey] = currentSoundSettings;
          chrome.storage.local.set({ [soundSettingsKey]: currentSoundSettings });
          importMessage = `„${fileName}“ wurde ausgewaehlt und geladen.`;
        } else {
          importMessage = `„${fileName}“ wurde im Ordner nicht gefunden.`;
        }
        pendingCustomSelection = undefined;
      }
      renderSoundSettings();
      soundFolderStatus.textContent = importMessage;
      soundFolderInput.value = "";
    });
  }

  function updateThreatDisplayControls() {
    for (const role of ["attack", "defense"]) {
      const mode = document.querySelector(`[data-setting="threat${role === "attack" ? "Attack" : "Defense"}DisplayMode"]`).value;
      for (const group of document.querySelectorAll(`[data-threat-role="${role}"] [data-threat-display-group], [data-threat-role="${role}"] [data-threat-display-label]`)) {
        group.hidden = (group.dataset.threatDisplayGroup ?? group.dataset.threatDisplayLabel) !== mode;
      }
    }
  }

  // Attack and defense sections each show their own sliders; equal settings are kept in sync.
  function syncDuplicateControls(control) {
    for (const other of controls) {
      if (other === control || other.dataset.setting !== control.dataset.setting) continue;
      if (other.type === "checkbox") other.checked = control.checked;
      else other.value = control.value;
      updateOutput(other);
    }
  }

  function showPageStatus() {
    chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
      const tab = tabs[0];
      if (!tab?.url?.startsWith("https://lichess.org/")) {
        status.textContent = "Lichess in diesem Tab oeffnen";
        return;
      }

      chrome.tabs.sendMessage(tab.id, { type: "lfs-status" }, result => {
        if (chrome.runtime.lastError || !result) {
          status.textContent = "Nicht geladen. Erweiterung und Lichess-Seite neu laden.";
          return;
        }
        if (!result.ready) {
          status.textContent = "Wird geladen. Lichess-Seite neu laden, falls noetig.";
          return;
        }
        status.textContent = !toggle.checked
          ? "Anpassungen sind ausgeschaltet"
          : result.enabled && result.piecesLoaded
            ? result.boardPresent
              ? result.boardHeight === 0
                ? "Brett hat 0 Pixel Hoehe. Erweiterung neu laden."
                : result.pieceCount
                ? `Aktiv. Brett mit ${result.pieceCount} Figuren erkannt.`
                : "Brett erkannt, aber keine Figuren gefunden."
              : "Aktiv; auf dieser Seite kein Brett erkannt."
            : "Nicht aktiv. Lichess-Seite neu laden.";
      });
    });
  }

  for (const tab of tabs) tab.addEventListener("click", () => setTab(tab.dataset.tab));

  document.addEventListener("pointerdown", event => {
    if (!openSoundList || openSoundList.contains(event.target) || event.target.closest(".sound-select-trigger")) return;
    openSoundList.hidden = true;
    soundSettingsElement.querySelector(".sound-select-trigger").setAttribute("aria-expanded", "false");
    openSoundList = undefined;
  });

  document.getElementById("sound-folder-button").addEventListener("click", () => soundFolderInput.click());
  soundFolderInput.addEventListener("change", importSoundFolder);

  for (const input of colorInputs) {
    input.title = "OKLCH-Farbpicker mit Farbton, Chroma und Helligkeit oeffnen";
    input.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      showColorPicker(input);
    });
  }
  for (const control of colorPickerRanges) {
    control.addEventListener("input", () => {
      if (!activeColorInput) return;
      const channel = control === colorPickerHue ? "h" : control === colorPickerSaturation ? "c" : "l";
      pickerColor = { ...pickerColor, [channel]: Number(control.value) / (channel === "l" ? 100 : 1) };
      updateColorFromPicker();
    });
  }
  colorPickerSv.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    event.preventDefault();
    svDrag = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      fraction: Number.parseFloat(colorPickerSvThumb.style.left) / 100,
      lightness: pickerColor.l,
      shiftKey: event.shiftKey
    };
    colorPickerSv.setPointerCapture(event.pointerId);
    updateColorFromSv(event);
  });
  colorPickerSv.addEventListener("pointermove", updateColorFromSv);
  colorPickerSv.addEventListener("pointerup", event => {
    if (!svDrag || event.pointerId !== svDrag.pointerId) return;
    updateColorFromSv(event);
    svDrag = undefined;
  });
  colorPickerSv.addEventListener("pointercancel", () => { svDrag = undefined; });
  colorPickerSv.addEventListener("keydown", event => {
    if (!activeColorInput || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const step = event.shiftKey ? 0.0025 : 0.01;
    const fraction = Number.parseFloat(colorPickerSvThumb.style.left) / 100;
    const row = colors.toGamut({ ...pickerColor, c: 0.4, l: Math.max(0, Math.min(1, pickerColor.l + (event.key === "ArrowUp" ? step : event.key === "ArrowDown" ? -step : 0))) });
    pickerColor = { ...row, c: Math.max(0, Math.min(1, fraction + (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0))) * row.c };
    updateColorFromPicker();
  });
  document.getElementById("close-color-picker").addEventListener("click", hideColorPicker);
  window.addEventListener("resize", () => {
    if (!colorPicker.hidden) renderColorPicker();
  });
  document.addEventListener("pointerdown", event => {
    if (!colorPicker.hidden && !colorPicker.contains(event.target) && !colorInputs.includes(event.target)) hideColorPicker();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !colorPicker.hidden) hideColorPicker();
  });

  document.querySelector('[role="tablist"]').addEventListener("keydown", event => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const current = tabs.indexOf(document.activeElement);
    const next = event.key === "Home" ? 0
      : event.key === "End" ? tabs.length - 1
        : (current + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    setTab(tabs[next].dataset.tab, true);
  });

  bounceCurveEditor = globalThis.LichessBezierEditor.mount(
    document.querySelector('[data-bezier-editor="pieceBounceCurve"]'),
    currentSettings.pieceBounceCurve,
    saveCurve,
    previewDuration,
    [1, 3, 7],
    previewPieceUrl
  );
  flipEditor = globalThis.LichessBezierEditor.mount(
    document.querySelector('[data-bezier-editor="boardFlipCurve"]'),
    currentSettings.boardFlipCurve,
    saveFlipCurve
  );
  flipWobbleEditor = globalThis.LichessBezierEditor.mount(
    document.querySelector('[data-bezier-editor="boardFlipWobbleCurve"]'),
    currentSettings.boardFlipWobbleCurve,
    curve => {
      currentSettings.boardFlipWobbleCurve = curve;
      chrome.storage.local.set({ boardFlipWobbleCurve: curve }, () => { saveStatus.textContent = "Gespeichert"; });
      refreshFlipPreview();
    }
  );
  boardCursorCurveEditor = globalThis.LichessBezierEditor.mount(
    document.querySelector('[data-bezier-editor="boardCursorCurve"]'),
    currentSettings.boardCursorCurve,
    saveBoardCursorCurve,
    () => currentSettings.boardCursorResponseMs
  );
  const zenSlideEditor = globalThis.LichessBezierEditor.mount(
    document.querySelector('[data-bezier-editor="zenPreviewSlideCurve"]'),
    globalThis.LichessSettings.defaults.zenPreviewSlideCurve,
    curve => saveCurve(curve, "zenPreviewSlideCurve"),
    () => currentSettings.zenPreviewSlideMs
  );
  const linePreview = globalThis.LichessHighlightLinePreview.mount(
    document.querySelector("[data-highlight-line-preview]"),
    () => currentSettings,
    previewPieceUrl,
    settings => ({ gap: settings.boardGapDark, light: settings.boardLightDark, dark: settings.boardDarkDark })
  );
  const lineSettingKeys = new Set([
    "defenseHighlightLineWidthPercent", "defenseHighlightLineLengthPercent",
    "defenseHighlightLineBlurPercent", "highlightLineOpacityPercent", "highlightLineDecayPercent",
    "highlightLineHoldStartOpacityPercent", "defenseHighlightLineMaskBlurPx"
  ]);
  for (const tab of curveTabs) tab.addEventListener("click", () => setCurveTab(tab.dataset.curveTab));

  for (const control of controls) {
    if (control.type === "range") {
      if (lineSettingKeys.has(control.dataset.setting)) control.addEventListener("change", () => linePreview.play());
      control.addEventListener("input", () => {
        updateOutput(control);
        syncDuplicateControls(control);
        currentSettings[control.dataset.setting] = Number(control.value);
        clearTimeout(rangeTimers.get(control));
        rangeTimers.set(control, setTimeout(() => saveControl(control), 140));
      });
      control.addEventListener("change", () => {
        clearTimeout(rangeTimers.get(control));
        saveControl(control);
        const curveForDuration = {
          pieceBounceDuration: "pieceBounceCurve",
          pieceBounceWiggleDuration: "pieceBounceWiggleCurve",
          moveAnimationDuration: "moveAnimationCurve"
        }[control.dataset.setting];
        if (!curveForDuration) {
          if (control.dataset.setting === "zenPreviewSlideMs") zenSlideEditor.preview();
          if (control.dataset.setting === "boardCursorResponseMs") boardCursorCurveEditor?.preview();
          if (control.dataset.setting === "moveAnimationDistanceFactor") bounceCurveEditor?.preview();
          return;
        }
        setCurveTab(curveForDuration);
        bounceCurveEditor?.preview();
      });
    } else if (control.type === "color") {
      control.addEventListener("input", () => saveControl(control));
      } else {
        control.addEventListener("change", () => {
          saveControl(control);
          if (["threatAttackDisplayMode", "threatDefenseDisplayMode"].includes(control.dataset.setting)) updateThreatDisplayControls();
          updateDependentControls();
          if (control.dataset.setting === "pieceSet") bounceCurveEditor?.updatePreviewPieces();
          if (["moveAnimationLichessSpeed", "moveAnimationTimeDistance"].includes(control.dataset.setting)) bounceCurveEditor?.preview();
        });
      }
  }

  function flushRanges() {
    for (const control of rangeTimers.keys()) saveControl(control);
  }
  window.addEventListener("pagehide", flushRanges);

  document.getElementById("reset-settings").addEventListener("click", () => {
    hideColorPicker();
    for (const timer of rangeTimers.values()) clearTimeout(timer);
    rangeTimers.clear();
    chrome.storage.local.set(globalThis.LichessSettings.defaults, () => {
      if (chrome.runtime.lastError) {
        saveStatus.textContent = "Zurücksetzen fehlgeschlagen";
        return;
      }
      settingPatch = globalThis.LichessSettings.createSettingPatch(globalThis.LichessSettings.defaults);
      currentSoundSettings = structuredClone(globalThis.LichessSettings.defaults.soundSettings);
      showSettings({ ...globalThis.LichessSettings.defaults, soundSettings: currentSoundSettings });
      renderSoundSettings();
      saveStatus.textContent = "Standardwerte geladen";
    });
  });

  async function getSettingsExportContents() {
    flushRanges();
    const { exportSettings } = await import("./settings-export.mjs");
    return exportSettings(chrome.storage.local, globalThis.LichessSettings);
  }

  document.getElementById("export-settings").addEventListener("click", async () => {
    try {
      const contents = await getSettingsExportContents();
      await chrome.downloads.download({
        url: `data:application/json;charset=utf-8,${encodeURIComponent(contents)}`,
        filename: "lichess-figurensets-einstellungen.json",
        conflictAction: "uniquify",
        saveAs: true
      });
      saveStatus.textContent = "Download gestartet";
    } catch {
      saveStatus.textContent = "Export fehlgeschlagen";
    }
  });

  document.getElementById("copy-settings").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(await getSettingsExportContents());
      saveStatus.textContent = "Einstellungen kopiert";
    } catch {
      saveStatus.textContent = "Kopieren fehlgeschlagen";
    }
  });

  const uiState = loadUiState();
  if (tabs.some(tab => tab.dataset.tab === uiState.tab)) setTab(uiState.tab);
  for (const details of detailsSections) {
    const key = details.querySelector("summary")?.textContent.trim();
    if (!key) continue;
    details.open = Boolean(uiState.details?.[key]);
    details.addEventListener("toggle", () => {
      saveUiState({ details: { ...loadUiState().details, [key]: details.open } });
    });
  }

  const settingKeys = [...new Set([...Object.keys(globalThis.LichessSettings.defaults), "boardFlipEasePercent", soundFilesKey])];
  chrome.storage.local.get(settingKeys, values => {
    settingPatch = globalThis.LichessSettings.createSettingPatch(values);
    const settings = globalThis.LichessSettings.normalize(values);
    showSettings(settings);
    currentSoundSettings = structuredClone(settings.soundSettings);
    currentSettings[soundSettingsKey] = currentSoundSettings;
    customSoundNames = Array.isArray(values[soundFilesKey]) ? values[soundFilesKey] : [];
    renderSoundSettings();
    if (customSoundNames.length) soundFolderStatus.textContent = `${customSoundNames.length} eigene Sounddateien verfuegbar.`;
    showPageStatus();
  });
})();
