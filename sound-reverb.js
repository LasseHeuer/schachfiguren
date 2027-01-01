// One stereo send per output context. The dry path has no delay or lookahead.
// Render the room once, never per voice. Only native audio nodes run during play.
(() => {
  const defaults = { enabled: true, mix: 15, decay: 1150, predelay: 14, damping: 45 };
  const presets = {
    studio: { label: "Studio", mix: 12, decay: 440, predelay: 6, damping: 62 },
    room: { label: "Kammer", ...defaults },
    hall: { label: "Saal", mix: 23, decay: 2150, predelay: 27, damping: 37 },
    cloud: { label: "Wolke", mix: 32, decay: 3600, predelay: 46, damping: 65 },
  };
  function normalize(value) {
    const number = (key, min, max) => Number.isFinite(value?.[key])
      ? Math.min(max, Math.max(min, Math.round(value[key]))) : defaults[key];
    return { enabled: value?.enabled !== false, mix: number("mix", 0, 65),
      decay: number("decay", 180, 4000), predelay: number("predelay", 0, 100), damping: number("damping", 0, 100) };
  }

  // Decorrelated stereo reflections, then a dense tail falling by 60 dB
  // over the selected time. Unit energy keeps longer rooms at a similar level.
  let impulse;
  function room(ctx, ms) {
    const rate = ctx.sampleRate, length = Math.ceil(rate * ms / 1000);
    if (impulse?.length === length && impulse.sampleRate === rate) return impulse;
    const buffer = ctx.createBuffer(2, length, rate);
    const loss = Math.pow(.001, 1 / length);
    const rise = 1 / (rate * .009), fade = 1 / (rate * .02);
    for (let channel = 0; channel < 2; channel++) {
      const samples = buffer.getChannelData(channel);
      let seed = channel ? 894791 : 371381, amp = 1, energy = 0;
      for (let i = 0; i < length; i++) {
        seed ^= seed << 13;
        seed ^= seed >>> 17;
        seed ^= seed << 5;
        const v = seed / 2147483648 * amp * Math.min(1, i * rise, (length - i) * fade);
        samples[i] = v;
        amp *= loss;
        energy += v * v;
      }
      const scale = .94 / Math.sqrt(energy);
      for (let i = 0; i < length; i++) samples[i] *= scale;
      for (const [i, t] of [2.4, 5.3, 9.1, 15.7, 23.8].entries()) {
        const index = Math.round(rate * (t + (channel ? .63 : 0)) / 1000);
        samples[index] += (i % 2 ? -.21 : .21) * .78 ** i;
      }
    }
    return impulse = buffer;
  }

  function build(ctx, config) {
    const input = ctx.createGain(), dry = ctx.createGain(), wet = ctx.createGain();
    const delay = ctx.createDelay(.11), filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = -3;
    input.connect(dry).connect(ctx.destination);
    input.connect(delay).connect(filter);
    wet.connect(ctx.destination);
    let tail, decay, release;
    function detach(old) {
      filter.disconnect(old.convolver);
      old.convolver.disconnect();
      old.level.disconnect();
    }
    function update(settings, initial = false) {
      const now = ctx.currentTime;
      const smooth = (param, target) => {
        if (initial) param.value = target;
        else param.setTargetAtTime(target, now, .015);
      };
      const amount = settings.enabled ? settings.mix * Math.PI / 200 : 0;
      smooth(dry.gain, Math.cos(amount));
      smooth(wet.gain, Math.sin(amount));
      smooth(delay.delayTime, settings.predelay / 1000);
      smooth(filter.frequency, Math.min(ctx.sampleRate * .46, 18000 * Math.pow(.05, settings.damping / 100)));
      clearTimeout(release);
      if (!amount) {
        // Retire the expensive path once the wet gain has faded to silence.
        if (tail) release = setTimeout(() => {
          detach(tail);
          tail = decay = undefined;
        }, 150);
        return;
      }
      if (decay === settings.decay) return;
      decay = settings.decay;
      const convolver = ctx.createConvolver(), level = ctx.createGain();
      convolver.normalize = false;
      convolver.buffer = room(ctx, decay);
      filter.connect(convolver).connect(level).connect(wet);
      if (tail) {
        const old = tail;
        const at = ctx.currentTime;
        level.gain.setValueAtTime(0, at).linearRampToValueAtTime(1, at + .07);
        old.level.gain.cancelAndHoldAtTime(at);
        old.level.gain.linearRampToValueAtTime(0, at + .07);
        setTimeout(() => detach(old), 140);
      }
      tail = { convolver, level };
    }
    update(config, true);
    return { input, update };
  }

  let settings = normalize();
  const outputs = new Map();
  function configure(value) {
    const next = normalize(value);
    if (Object.keys(next).every(key => settings[key] === next[key])) return;
    settings = next;
    for (const [ctx, output] of outputs) {
      if (ctx.state === "closed") outputs.delete(ctx);
      else output.update(settings);
    }
  }

  function input(ctx) {
    if (!ctx?.createConvolver) return ctx.destination;
    let output = outputs.get(ctx);
    if (!output) {
      output = build(ctx, settings);
      outputs.set(ctx, output);
      ctx.addEventListener?.("statechange", () => {
        if (ctx.state === "closed") outputs.delete(ctx);
      });
    }
    return output.input;
  }

  // Render the same signal path with a single impulse for the popup graph.
  async function response(value) {
    const config = normalize(value);
    const rate = 48000;
    const ctx = new OfflineAudioContext(2, Math.ceil(rate * (config.decay + config.predelay + 8) / 1000), rate);
    const source = ctx.createBufferSource();
    source.buffer = ctx.createBuffer(1, 1, rate);
    source.buffer.getChannelData(0)[0] = 1;
    source.connect(build(ctx, config).input);
    source.start();
    return ctx.startRendering();
  }
  globalThis.LichessReverb = { defaults, presets, normalize, configure, input, response };
})();
