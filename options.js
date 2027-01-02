(() => {
  const { defaults, normalize } = globalThis.LichessSettings;
  const controls = [...document.querySelectorAll("[data-setting]")];
  const curveTabs = [...document.querySelectorAll("[data-curve-tab]")];
  const threatDisplayGroups = [...document.querySelectorAll("[data-threat-display-group], [data-threat-display-label]")];
  const status = document.getElementById("save-status");
  let bounceCurveEditor = null;
  let activeCurveKey = "pieceBounceCurve";
  let currentSettings = normalize();
  let settingPatch = globalThis.LichessSettings.createSettingPatch({});
  globalThis.LichessSettings.bindFineInputs(controls);

  function showSettings(values) {
    const settings = normalize(values);
    currentSettings = settings;
    setCurveTab(activeCurveKey);
    zenSlideEditor.setValue(settings.zenPreviewSlideCurve);
    updateLoopControls(settings.pieceBounceLoop);
    updateMoveSpeedControls(settings.moveAnimationLichessSpeed);
    updateDistanceFactorControls(settings.moveAnimationTimeDistance);
    updateIndicatorModeControls(settings.moveIndicatorMode);
    for (const control of controls) {
      const value = settings[control.dataset.setting];
      if (control.type === "checkbox") control.checked = value;
      else if (control.type === "color") control.value = globalThis.LichessColors.toHex(value);
      else control.value = value;
      updateOutput(control);
    }
    updateBoardFieldControls();
    globalThis.LichessCapturePreview?.show(settings);
    updateThreatDisplayControls();
    updateCenterOutlineControls();
    updateEngineArrowOutlineControls(settings.engineArrowOutlineEnabled);
  }

  function updateOutput(control) {
    if (control.type !== "range") return;
    const output = control.closest("label").querySelector(`[data-value-for="${control.dataset.setting}"]`);
    if (!output) return;
    if (["previewSnapshotSpeed", "previewSnapshotHoverScale"].includes(control.dataset.setting)) {
      output.value = Number(control.value).toLocaleString("de-DE") + "×";
      return;
    }
    if (["threatMoveDepth", "defenseHighlightDepth", "wedgePotentialCutoffValue", "wedgePotentialPerPieceCount"].includes(control.dataset.setting)) {
      output.value = control.value;
      return;
    }
    if (control.dataset.setting.endsWith("Px")) {
      output.value = `${control.value} px`;
      return;
    }
    if (["wedgeOpacity", "movePreviewOriginOpacity"].includes(control.dataset.setting)) {
      output.value = `${Math.round(Number(control.value) * 100)}%`;
      return;
    }
    if (control.dataset.setting === "puzzleRatingMaxPosition") {
      output.value = `${Math.round(Number(control.value) * 100)}%`;
      return;
    }
    if (["moveAnimationDuration", "zenPreviewSlideMs", "zenPreviewFadeMs"].includes(control.dataset.setting)) {
      output.value = `${control.value} ms`;
      return;
    }
    if (control.dataset.setting === "moveAnimationDistanceFactor") {
      output.value = `${Number(control.value).toFixed(2)}x`;
      return;
    }
    if (control.dataset.setting === "threatCenterHatchSpeed") {
      output.value = `${Number(control.value).toFixed(2)} Felder/s`;
      return;
    }
    if (["pieceBounceTiming", "pieceBounceDuration", "pieceBounceWiggleDuration", "promotionPreviewIntervalMs", "defenseHighlightWaveIntervalMs", "defenseHighlightDurationMs", "defensePreviewThresholdMs"].includes(control.dataset.setting)) {
      output.value = `${control.value} ms`;
      return;
    }
    if (["pieceBounceWiggleAngle", "threatArcAngleDeg", "threatSquareAngleDeg", "threatCenterHatchAngleDeg"].includes(control.dataset.setting)) {
      output.value = `${control.value}°`;
      return;
    }
    if (["threatOwnSeeThrough", "threatOpponentSeeThrough", "threatDepthFactor", "threatArcRadius", "threatArcThickness", "segmentFigureMargin", "threatSquareRadius", "threatSquareThickness", "threatSquareFigureMargin", "threatMoveFieldRadius", "threatLineRadius", "threatLineLength", "threatLineThickness", "threatLineGap", "threatDotGap", "threatLineFigureMargin", "threatLineCurvature"].includes(control.dataset.setting)) {
      output.value = `${Math.round(Number(control.value) * 100)}%`;
      return;
    }
    output.value = `${control.value}%`;
  }

  const pendingSaves = new Map();
  function saveControl(control) {
    const value = control.type === "checkbox" ? control.checked
      : control.type === "range" ? Number(control.value)
        : control.type === "color" ? globalThis.LichessColors.toOklch(control.value)
        : control.value;
    currentSettings[control.dataset.setting] = value;
    globalThis.LichessCapturePreview?.show(currentSettings, control.dataset.setting);
    for (const other of controls) {
      if (other === control || other.dataset.setting !== control.dataset.setting) continue;
      other.value = control.value;
      updateOutput(other);
    }
    const setting = control.dataset.setting;
    clearTimeout(pendingSaves.get(setting));
    pendingSaves.set(setting, setTimeout(() => {
      pendingSaves.delete(setting);
      chrome.storage.local.set(settingPatch(setting, value, currentSettings), () => {
        status.textContent = "Einstellungen gespeichert";
      });
    }, 140));
  }

  function saveCurve(curve, key = activeCurveKey) {
    const value = normalize({ ...currentSettings, [key]: curve })[key];
    currentSettings[key] = value;
    chrome.storage.local.set(settingPatch(key, value, currentSettings), () => {
      status.textContent = "Einstellungen gespeichert";
    });
  }

  // Duration of the active curve's animation, used by the curve preview.
  function previewDuration() {
    const durationKeys = { pieceBounceCurve: "pieceBounceDuration", pieceBounceWiggleCurve: "pieceBounceWiggleDuration", moveAnimationCurve: "moveAnimationDuration" };
    if (activeCurveKey === "moveAnimationCurve" && currentSettings.moveAnimationLichessSpeed) return 250;
    return currentSettings[durationKeys[activeCurveKey]];
  }

  function previewPieceUrl(piece = "r", color = "w", settings = currentSettings) {
    const asset = globalThis.LichessSettings.getPieceAsset(settings, color, piece);
    return chrome.runtime.getURL(asset);
  }

  function setCurveTab(key) {
    if (!Array.isArray(defaults[key])) return;
    activeCurveKey = key;
    for (const tab of curveTabs) tab.setAttribute("aria-pressed", String(tab.dataset.curveTab === key));
    bounceCurveEditor?.setValue(currentSettings[key], defaults[key]);
  }

  function updateLoopControls(enabled) {
    for (const control of document.querySelectorAll("[data-loop-pause]")) control.hidden = !enabled;
  }

  function updateMoveSpeedControls(lichessSpeed) {
    for (const control of document.querySelectorAll("[data-own-speed]")) control.hidden = lichessSpeed;
  }

  function updateDistanceFactorControls(enabled) {
    for (const control of document.querySelectorAll("[data-distance-factor]")) control.hidden = !enabled;
  }

  function updateIndicatorModeControls(mode) {
    for (const control of document.querySelectorAll("[data-indicator-mode]")) control.hidden = control.dataset.indicatorMode !== mode;
  }

  function updateBoardFieldControls() {
    const enabled = document.querySelector('[data-setting="boardBevelEnabled"]').checked;
    const shape = document.querySelector('[data-setting="boardFieldShape"]').value;
    document.querySelector("[data-board-field-controls]").hidden = !enabled;
    for (const control of document.querySelectorAll("[data-board-field-shape]")) {
      control.hidden = !enabled || control.dataset.boardFieldShape !== shape;
    }
  }

  function updateEngineArrowOutlineControls(enabled) {
    document.querySelector("[data-engine-arrow-outline-controls]").hidden = !enabled;
  }

  function updateThreatDisplayControls() {
    const attackMode = document.querySelector('[data-setting="threatAttackDisplayMode"]').value;
    const defenseMode = document.querySelector('[data-setting="threatDefenseDisplayMode"]').value;
    const modeNames = { segments: "Kreissegment-Einstellungen", lines: "Linieneinstellungen", square: "Eckige Segment-Einstellungen", wedge: "Keil-Einstellungen", dots: "Punkteinstellungen" };
    for (const group of threatDisplayGroups) {
      const mode = group.dataset.threatDisplayGroup ?? group.dataset.threatDisplayLabel;
      if (group.dataset.threatDisplayLabel) {
        const roles = [attackMode === mode && "Angriff", defenseMode === mode && "Verteidigung"].filter(Boolean);
        group.textContent = `${roles.join(" + ")}: ${modeNames[mode]}`;
        group.hidden = !roles.length;
      } else {
        group.hidden = attackMode !== mode && defenseMode !== mode;
      }
    }
  }

  function updateCenterOutlineControls() {
    const style = document.querySelector('[data-setting="threatCenterOutlineStyle"]').value;
    for (const field of document.querySelectorAll("[data-center-outline-mode]")) {
      field.hidden = field.dataset.centerOutlineMode !== style;
    }
  }

  bounceCurveEditor = globalThis.LichessBezierEditor.mount(
    document.querySelector('[data-bezier-editor="pieceBounceCurve"]'),
    defaults.pieceBounceCurve,
    saveCurve,
    previewDuration
  );
  const zenSlideEditor = globalThis.LichessBezierEditor.mount(
    document.querySelector('[data-bezier-editor="zenPreviewSlideCurve"]'),
    defaults.zenPreviewSlideCurve,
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
  for (const control of controls) {
    if (lineSettingKeys.has(control.dataset.setting)) control.addEventListener("change", () => linePreview.play());
  }
  for (const tab of curveTabs) tab.addEventListener("click", () => setCurveTab(tab.dataset.curveTab));

  for (const control of controls) {
    const eventName = control.type === "range" || control.type === "color" ? "input" : "change";
    control.addEventListener(eventName, () => {
      updateOutput(control);
      saveControl(control);
      if (control.dataset.setting === "pieceBounceLoop") updateLoopControls(control.checked);
      if (control.dataset.setting === "moveAnimationLichessSpeed") updateMoveSpeedControls(control.checked);
      if (control.dataset.setting === "moveAnimationTimeDistance") updateDistanceFactorControls(control.checked);
      if (["threatAttackDisplayMode", "threatDefenseDisplayMode"].includes(control.dataset.setting)) updateThreatDisplayControls();
      if (control.dataset.setting === "threatCenterOutlineStyle") updateCenterOutlineControls();
      if (control.dataset.setting === "engineArrowOutlineEnabled") updateEngineArrowOutlineControls(control.checked);
      if (control.dataset.setting === "moveIndicatorMode") updateIndicatorModeControls(control.value);
      if (["boardBevelEnabled", "boardFieldShape"].includes(control.dataset.setting)) updateBoardFieldControls();
      if (control.dataset.setting === "enabled") {
        document.body.classList.toggle("extension-disabled", !control.checked);
      }
    });
    if (control.type === "range") {
      control.addEventListener("change", () => {
        if (control.dataset.setting === "zenPreviewSlideMs") zenSlideEditor.preview();
        const curveForDuration = {
          pieceBounceDuration: "pieceBounceCurve",
          pieceBounceWiggleDuration: "pieceBounceWiggleCurve",
          moveAnimationDuration: "moveAnimationCurve"
        }[control.dataset.setting];
        if (!curveForDuration) return;
        setCurveTab(curveForDuration);
        bounceCurveEditor?.preview();
      });
    }
  }

  document.getElementById("reset-settings").addEventListener("click", () => {
    for (const timer of pendingSaves.values()) clearTimeout(timer);
    pendingSaves.clear();
    chrome.storage.local.set(defaults, () => {
      if (chrome.runtime.lastError) {
        status.textContent = "Zurücksetzen fehlgeschlagen";
        return;
      }
      settingPatch = globalThis.LichessSettings.createSettingPatch(defaults);
      showSettings(defaults);
      document.body.classList.remove("extension-disabled");
      status.textContent = "Standardwerte wiederhergestellt";
    });
  });

  addEventListener("pagehide", () => {
    for (const [setting, timer] of pendingSaves) {
      clearTimeout(timer);
      chrome.storage.local.set(settingPatch(setting, currentSettings[setting], currentSettings));
    }
    pendingSaves.clear();
  });

  chrome.storage.local.get(Object.keys(defaults), values => {
    settingPatch = globalThis.LichessSettings.createSettingPatch(values);
    const settings = normalize(values);
    showSettings(settings);
    document.body.classList.toggle("extension-disabled", !settings.enabled);
    status.textContent = "Einstellungen gespeichert";
  });
})();
