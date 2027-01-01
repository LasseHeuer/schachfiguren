(() => {
  const reverb = globalThis.LichessReverb;
  const seconds = ms => (ms / 1000).toFixed(2).replace(".", ",") + " s";
  const fields = [
    ["mix", "Hallanteil", 0, 65, "%", "Anteil des Raums am gemeinsamen Ausgang"],
    ["decay", "Nachhallzeit", 180, 4000, "s", "Zeit bis der Hall um 60 dB abgeklungen ist"],
    ["predelay", "Vorverzögerung", 0, 100, "ms", "Abstand zwischen Direktsignal und Hallbeginn"],
    ["damping", "Dämpfung", 0, 100, "%", "Dämpft die hohen Frequenzen im Hall"],
  ];

  // Each half shows peak amplitude per time bin. A logarithmic scale
  // reveals quiet reflections without normalizing away mix changes.
  function draw(canvas, buffer, config) {
    const ctx = canvas.getContext("2d");
    ctx.setTransform(3, 0, 0, 3, 0, 0);
    ctx.clearRect(0, 0, 304, 112);
    // Keep a stable time grid while changing a slider within the same range.
    const total = [500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500]
      .find(span => span >= config.decay + config.predelay);
    const end = Math.floor(total * buffer.sampleRate / 1000);
    ctx.font = '9px "Segoe UI", sans-serif';
    ctx.fillStyle = "#a9b6a4";
    ctx.strokeStyle = "#343e32";
    ctx.lineWidth = .65;
    ctx.beginPath();
    for (let i = 0; i <= 4; i++) {
      const x = 5 + i * 73.5;
      ctx.moveTo(x, 6);
      ctx.lineTo(x, 94);
      ctx.textAlign = i === 0 ? "left" : i === 4 ? "right" : "center";
      ctx.fillText(i === 0 ? "0 ms" : seconds(total * i / 4), x, 107);
    }
    ctx.moveTo(5, 50);
    ctx.lineTo(299, 50);
    ctx.stroke();
    ctx.fillStyle = "#efbf7a";
    ctx.fillRect(4, 6, 2, 88);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      ctx.fillStyle = channel ? "#89b89e" : "#b5de9e";
      let n = 1;
      for (let i = 0; i < 294; i++) {
        const last = Math.min(data.length, Math.floor((i + 1) * end / 294));
        let peak = 0;
        while (n < last) peak = Math.max(peak, Math.abs(data[n++]));
        if (peak <= .00001) continue;
        const height = 43 * (1 + Math.log10(peak) / 5);
        ctx.fillRect(5 + i, 50, .84, channel ? height : -height);
      }
    }
    canvas.setAttribute("aria-label", config.enabled && config.mix
      ? "Stereo-Impulsantwort mit " + config.predelay + " ms Vorverzögerung und " + seconds(config.decay) + " Nachhall"
      : "Nur Direktsignal, kein Hall");
  }

  globalThis.createReverbEditor = ({ save, stop, audition }) => {
    const get = id => document.getElementById(id);
    const room = get("sound-room"), events = get("sound-events");
    const direct = get("sound-events-page"), hall = get("sound-room-page");
    const enabled = get("room-enabled"), play = get("room-play");
    const canvas = get("room-response");
    const presets = new Map(), sliders = new Map();
    let config = reverb.normalize(), revision = 0, timer;
    direct.prepend(LichessIcons.create("wave", 13));
    hall.prepend(LichessIcons.create("reverb", 13));
    play.prepend(LichessIcons.create("play", 12));

    function render() {
      const id = ++revision;
      clearTimeout(timer);
      if (room.hidden) return;
      timer = setTimeout(async () => {
        try {
          const response = await reverb.response(config);
          if (id === revision) draw(canvas, response, config);
        } catch {
          if (id === revision) get("room-length").textContent = "Vorschau nicht verfügbar";
        }
      }, 45);
    }
    function show(value) {
      config = reverb.normalize(value);
      reverb.configure(config);
      enabled.checked = config.enabled;
      get("room-length").textContent = config.enabled && config.mix ? seconds(config.decay) : "Aus";
      for (const [key, button] of presets) {
        const active = fields.every(([name]) => reverb.presets[key][name] === config[name]);
        button.setAttribute("aria-pressed", String(active));
      }
      for (const [key, { input, output, unit }] of sliders) {
        input.value = config[key];
        output.value = unit === "s" ? seconds(config[key]) : config[key] + " " + unit;
        input.setAttribute("aria-valuetext", output.value);
      }
      render();
    }

    function edit(value) {
      show(value);
      save(config);
    }
    function switchPage(active) {
      stop();
      hall.setAttribute("aria-pressed", String(active));
      direct.setAttribute("aria-pressed", String(!active));
      events.hidden = active;
      room.hidden = !active;
      if (active) show(config);
    }
    hall.onclick = () => switchPage(true);
    direct.onclick = () => switchPage(false);
    enabled.onchange = () => edit({ ...config, enabled: enabled.checked });
    play.onclick = audition;
    for (const [key, preset] of Object.entries(reverb.presets)) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = preset.label;
      button.onclick = () => edit({ ...preset, enabled: true });
      presets.set(key, button);
      room.querySelector(".room-presets").append(button);
    }
    for (const [key, label, min, max, unit, title] of fields) {
      const row = document.createElement("label");
      row.title = title;
      const input = document.createElement("input"), output = document.createElement("output");
      Object.assign(input, { id: "room-" + key, type: "range", min, max, step: key === "decay" ? 10 : 1 });
      input.setAttribute("aria-label", label);
      input.oninput = () => {
        config = { ...config, [key]: input.valueAsNumber };
        if (key !== "decay") show(config);
        else {
          // Rebuild the convolver only when the user releases the slider.
          output.value = seconds(config.decay);
          if (config.enabled && config.mix) get("room-length").textContent = output.value;
          input.setAttribute("aria-valuetext", output.value);
          render();
        }
      };
      input.onchange = () => edit({ ...config, [key]: input.valueAsNumber });
      sliders.set(key, { input, output, unit });
      row.append(label, input, output);
      room.querySelector(".room-controls").append(row);
    }
    return { show };
  };
})();
