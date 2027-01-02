export function createSoundEditor(panel, save, prefix = "") {
  const synth = globalThis.LichessFlipSound;
  const { lanes, presets, normalize, sample, toUnit, fromUnit } = synth;
  const get = name => panel.querySelector("#" + prefix + "synth-" + name);
  const graph = panel.querySelector(".synth-graph");
  const miniatures = new Map();
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  let patch, variants, linkedDuration, cursor, drag;
  let key = "level", selected = 0;
  let variation = false;
  const spread = () => ((patch.spread ??= {})[key] ??= { amount: 0, points: [[0, 100], [1, 100]], linear: false });
  const points = () => variation ? spread().points : patch.points[key];
  const axis = () => variation ? synth.spreadLane : lanes[key];
  const linear = () => variation ? spread().linear : patch.linear[key];
  const duration = () => patch.sync && !patch.loop ? linkedDuration : patch.duration;
  const svg = tag => document.createElementNS(graph.namespaceURI, tag);
  const x = t => 8 + 304 * t;
  const y = v => 92 - 84 * toUnit(axis(), v);
  const unitValue = u => Math.round(fromUnit(axis(), clamp(u, 0, 1)));

  function commit(preview = true) {
    save({ ...patch, variants }, preview);
  }

  for (const [name, preset] of Object.entries(presets)) {
    get("preset").add(new Option(preset.label, name));
  }
  for (const [id, lane] of Object.entries(lanes)) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.lane = id;
    button.title = id === "mix" ? "0 % nur Rauschen, 100 % nur Ton" : lane.label;
    const icon = svg("svg"), path = svg("path");
    icon.setAttribute("viewBox", "0 0 42 14");
    icon.setAttribute("aria-hidden", "true");
    icon.append(path);
    button.append(icon, lane.label);
    panel.querySelector(".synth-lanes").append(button);
    miniatures.set(id, { button, path });
    button.onclick = () => {
      key = id;
      variation = false;
      selected = 0;
      draw();
    };
  }

  function draw() {
    const lane = axis(), list = points();
    const [time, value] = list[selected];
    const edge = selected === 0 || selected === list.length - 1;
    const amount = patch.spread?.[key]?.amount ?? 0;
    const label = lanes[key].label;
    get("spread").value = amount;
    get("spread").setAttribute("aria-label", label + " · Zufallsbreite");
    const amountText = amount && key === "pitch" ? "±" + +(amount * .12).toFixed(2) + " HT" : amount + " %";
    get("amount").textContent = amountText;
    get("spread").setAttribute("aria-valuetext", key === "pitch" ? "Bis zu " + +(amount * .12).toFixed(2) + " Halbtöne" : amountText);
    get("variation").setAttribute("aria-pressed", String(variation));
    get("variation").textContent = variation ? "Grundkurve" : "Verlauf";
    get("variation").title = variation ? "Grundkurve bearbeiten" : "Zeitlichen Verlauf der Zufallsbreite bearbeiten";
    panel.querySelector(".synth-help").textContent = variation
      ? "Orange regelt die Zufallsbreite von 0 bis 100 % des Reglers. Grün zeigt den Grundwert."
      : amount ? "Das orange Band zeigt die mögliche Abweichung bei jedem Abspielen."
      : "Klicken setzt Punkte. Ziehen verschiebt sie. Rechtsklick löscht.";
    graph.toggleAttribute("data-variation", variation);
    const upper = [], lower = [], depth = [];
    const path = Array.from({ length: 153 }, (_, i) => {
      const t = i / 152, value = sample(patch, key, t);
      const point = unit => x(t) + " " + (92 - 84 * unit).toFixed(2);
      if (amount) {
        const [lo, hi] = synth.bounds(patch, key, t, value);
        upper.push(point(hi));
        lower.push(point(lo));
      }
      if (variation) depth.push(point(synth.spreadAt(patch, key, t) / 100));
      return point(toUnit(lanes[key], value));
    }).join("L");
    graph.querySelector(".synth-band").setAttribute("d", amount ? "M" + upper.concat(lower.reverse()).join("L") + "Z" : "");
    graph.querySelector(".synth-depth").setAttribute("d", variation ? "M" + depth.join("L") : "");
    graph.querySelector(".synth-line").setAttribute("d", "M" + path);
    graph.querySelector(".synth-fill").setAttribute("d", "M" + path + "L312 92H8Z");
    graph.querySelector("g").replaceChildren(...list.map(([t, v], i) => {
      const dot = svg("circle");
      dot.setAttribute("cx", x(t));
      dot.setAttribute("cy", y(v));
      dot.setAttribute("r", i === selected ? 4.2 : 3.5);
      dot.classList.toggle("active", i === selected || (patch.loop && edge && (i === 0 || i === list.length - 1)));
      return dot;
    }));
    for (const [id, { button, path }] of miniatures) {
      button.setAttribute("aria-pressed", String(key === id));
      button.toggleAttribute("data-spread", !!patch.spread?.[id]?.amount);
      path.setAttribute("d", "M" + Array.from({ length: 41 }, (_, i) =>
        (i + 1) + " " + (13 - 12 * toUnit(lanes[id], sample(patch, id, i / 40))).toFixed(1)).join("L"));
    }
    get("time").value = Math.round(time * duration());
    get("time").disabled = edge;
    get("value").value = Math.round(value);
    get("value").min = lane.min;
    get("value").max = lane.max;
    get("unit").textContent = lane.unit;
    get("shape").textContent = linear() ? "Linear" : "Weich";
    get("delete").disabled = edge;
    get("add").disabled = list.length >= 24;
    get("ms").textContent = duration() + " ms";
    graph.setAttribute("aria-description", label + (variation ? " Zufallsverlauf" : "") + ", Punkt " + (selected + 1) +
      " von " + list.length + ", " + get("time").value + " ms, " + value + " " + lane.unit);
  }

  function render() {
    for (const name of ["enabled", "loop"]) get(name).checked = patch[name];
    get("sync").checked = patch.loop || patch.sync;
    get("sync").disabled = patch.loop;
    for (const name of ["preset", "noise", "tone", "volume"]) get(name).value = patch[name];
    get("percent").textContent = patch.volume + " %";
    get("duration").value = duration();
    get("duration").disabled = patch.sync && !patch.loop;
    get("duration").setAttribute("aria-label", patch.loop ? "Länge einer Schleife in Millisekunden" : "Klangdauer in Millisekunden");
    draw();
  }
  function loadPreset(id, reset = false) {
    if (!reset) variants[patch.preset] = patch;
    patch = normalize({ ...(reset ? {} : variants[id]), preset: id, enabled: patch.enabled,
      volume: patch.volume, sync: patch.sync, duration: patch.duration, loop: patch.loop });
    delete variants[id];
    variation = false;
    selected = 0;
    render();
    commit();
  }
  get("preset").onchange = () => loadPreset(get("preset").value);
  get("reset").prepend(LichessIcons.create("undo", 11));
  get("reset").onclick = () => loadPreset(patch.preset, true);
  for (const name of ["enabled", "sync", "loop", "noise", "tone", "volume", "duration"]) {
    const control = get(name);
    control.oninput = () => {
      patch[name] = control.type === "checkbox" ? control.checked :
        control.type === "range" ? control.valueAsNumber : control.value;
      if (name === "loop" && patch.loop) patch = normalize(patch);
      render();
    };
    control.onchange = () => commit();
  }
  get("spread").oninput = () => {
    spread().amount = get("spread").valueAsNumber;
    draw();
  };
  get("spread").onchange = () => commit();
  get("variation").onclick = () => {
    variation = !variation;
    selected = 0;
    draw();
  };
  get("shape").onclick = () => {
    if (variation) spread().linear = !spread().linear;
    else patch.linear[key] = !patch.linear[key];
    draw();
    commit();
  };

  function move(time, value) {
    const list = points(), lane = axis();
    const t = !selected ? 0 : selected === list.length - 1 ? 1 :
      clamp(time, list[selected - 1][0] + .004, list[selected + 1][0] - .004);
    list[selected] = [t, clamp(value, lane.min, lane.max)];
    if (patch.loop && (t === 0 || t === 1)) list[t === 0 ? list.length - 1 : 0][1] = list[selected][1];
    draw();
  }
  function add(t, v) {
    const list = points();
    if (list.length >= 24 || list.some(([time]) => Math.abs(time - t) < .004)) return false;
    selected = list.findIndex(([time]) => time > t);
    list.splice(selected, 0, [t, v]);
    draw();
    return true;
  }
  function remove() {
    if (!selected || selected === points().length - 1) return;
    points().splice(selected, 1);
    selected--;
    draw();
    commit();
  }
  get("delete").onclick = remove;
  get("add").onclick = () => {
    const list = points();
    let t, gap = 0;
    for (let i = 1; i < list.length; i++) {
      const width = list[i][0] - list[i - 1][0];
      if (width > gap) { gap = width; t = list[i][0] - width / 2; }
    }
    if (add(t, Math.round(variation ? synth.spreadAt(patch, key, t) : sample(patch, key, t)))) commit();
  };
  for (const id of ["time", "value"]) get(id).onchange = () => {
    const value = get(id).valueAsNumber;
    if (!Number.isFinite(value)) return draw();
    const [t, v] = points()[selected];
    move(id === "time" ? value / duration() : t, id === "value" ? value : v);
    commit();
  };

  function locate(event) {
    const rect = graph.getBoundingClientRect();
    const px = (event.clientX - rect.left) * 320 / rect.width;
    const py = (event.clientY - rect.top) * 100 / rect.height;
    const distances = points().map(([t, v]) => Math.hypot(x(t) - px, y(v) - py));
    const distance = Math.min(...distances);
    return { t: clamp((px - 8) / 304, 0, 1), v: unitValue((92 - py) / 84),
      index: distance < 10 ? distances.indexOf(distance) : -1 };
  }
  graph.onpointerdown = event => {
    if (event.button !== 0 || drag) return;
    const { index, t, v } = locate(event);
    graph.focus({ preventScroll: true });
    if (index >= 0) { selected = index; draw(); }
    else if (!add(t, v)) return;
    drag = { id: event.pointerId, changed: index < 0 };
    graph.setPointerCapture(event.pointerId);
  };
  graph.onpointermove = event => {
    if (event.pointerId !== drag?.id) return;
    const { t, v } = locate(event);
    drag.changed = true;
    move(t, v);
  };
  graph.onlostpointercapture = event => {
    if (event.pointerId !== drag?.id) return;
    const changed = drag.changed;
    drag = null;
    if (changed) commit();
  };
  graph.oncontextmenu = event => {
    event.preventDefault();
    const { index } = locate(event);
    if (index > 0 && index < points().length - 1) { selected = index; remove(); }
  };
  graph.onkeydown = event => {
    const [t, v] = points()[selected];
    const step = event.shiftKey ? .002 : .015;
    if (event.key === "PageUp" || event.key === "PageDown") {
      selected = clamp(selected + (event.key === "PageUp" ? -1 : 1), 0, points().length - 1);
      draw();
    } else if (event.key === "Insert") get("add").click();
    else if (["Backspace", "Delete"].includes(event.key)) remove();
    else if (event.key.startsWith("Arrow")) {
      const dx = Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft");
      const dy = Number(event.key === "ArrowUp") - Number(event.key === "ArrowDown");
      const next = unitValue(toUnit(axis(), v) + dy * step);
      move(t + dx * step, dy && next === v ? v + dy : next);
      commit(!event.repeat);
    } else return;
    event.preventDefault();
  };

  return {
    show(value, durationMs, syncLabel = "Mit Drehung", replay = false) {
      linkedDuration = durationMs;
      variation = false;
      get("loop").parentElement.hidden = !replay;
      patch = normalize({ ...value, loop: replay && value?.loop });
      if (!durationMs) patch.sync = false;
      const link = get("sync").parentElement;
      link.hidden = !durationMs;
      link.lastChild.textContent = syncLabel;
      variants = {};
      for (const name of Object.keys(presets)) {
        const saved = value?.variants?.[name];
        if (saved && name !== patch.preset) variants[name] = normalize({ ...saved, preset: name });
      }
      selected = Math.min(selected, points().length - 1);
      render();
    },
    play(start, runDuration) {
      cursor?.cancel();
      if (!panel.hidden && patch?.enabled) {
        cursor = graph.querySelector(".synth-head").animate(
          { transform: ["translateX(0)", "translateX(304px)"], opacity: [1, 1] },
          { duration: duration(), iterations: patch.loop ? runDuration / duration() : 1 });
        cursor.startTime = start ?? document.timeline.currentTime;
      }
    },
    stop() { cursor?.cancel(); },
  };
}
