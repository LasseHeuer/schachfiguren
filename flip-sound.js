// Web Audio schedules the whole sound once. No per-frame or per-sample JS
// on the playback path. Time coordinates stay relative to the event duration.
(() => {
  const lanes = {
    level: { label: "Pegel", min: 0, max: 100, unit: "%" },
    high: { label: "Hochpass", min: 20, max: 16000, unit: "Hz", log: true },
    low: { label: "Tiefpass", min: 20, max: 18000, unit: "Hz", log: true },
    pitch: { label: "Tonhöhe", min: 45, max: 2400, unit: "Hz", log: true },
    pan: { label: "Panorama", min: -100, max: 100, unit: "%" },
    mix: { label: "Tonanteil", min: 0, max: 100, unit: "%" },
  };
  const flat = value => [[0, value], [1, value]];
  const presets = {
    air: {
      label: "Luftzug", noise: "pink", tone: "sine",
      level: [[0, 0], [.15, 20], [.48, 96], [.74, 46], [1, 0]],
      high: [[0, 2800], [.46, 105], [1, 1800]],
      low: [[0, 900], [.46, 4800], [1, 620]],
      pitch: [[0, 120], [.46, 185], [1, 64]],
      pan: [[0, -55], [.5, 0], [1, 55]], mix: [[0, 0], [.53, 12], [1, 0]],
    },
    sparkle: {
      label: "Glitzer", noise: "white", tone: "sparkle",
      level: [[0, 0], [.11, 72], [.4, 95], [.8, 63], [1, 0]],
      high: [[0, 780], [.55, 460], [1, 1900]],
      low: [[0, 2800], [.5, 12500], [1, 7500]],
      pitch: [[0, 1010], [.65, 1035], [1, 1024]],
      pan: [[0, -70], [.37, 45], [.68, -30], [1, 55]], mix: flat(98),
    },
    chime: {
      label: "Glocke", noise: "brown", tone: "bell",
      level: [[0, 0], [.025, 95], [.21, 60], [.55, 27], [1, 0]],
      high: flat(130), low: [[0, 15000], [.32, 4900], [1, 1400]],
      pitch: flat(659), pan: flat(0), mix: flat(100),
    },
    shimmer: {
      label: "Schimmer", noise: "pink", tone: "bell",
      level: [[0, 0], [.09, 42], [.27, 74], [.53, 38], [1, 0]],
      high: flat(460), low: [[0, 1350], [.24, 7100], [1, 1400]],
      pitch: [[0, 745], [.31, 890], [1, 905]], pan: flat(0), mix: flat(93),
    },
    wood: {
      label: "Holz", noise: "brown", tone: "sine",
      level: [[0, 0], [.035, 98], [.13, 61], [.36, 27], [1, 0]],
      high: flat(95), low: [[0, 8700], [.14, 2350], [1, 480]],
      pitch: [[0, 620], [.07, 340], [.28, 265], [1, 241]], pan: flat(0),
      mix: [[0, 12], [.09, 48], [.27, 78], [1, 50]],
    },
    impact: {
      label: "Schlag", noise: "white", tone: "sine",
      level: [[0, 0], [.025, 100], [.12, 39], [.2, 78], [.41, 28], [1, 0]],
      high: [[0, 440], [.09, 75], [1, 36]], low: [[0, 12800], [.12, 1300], [.2, 3600], [1, 210]],
      pitch: [[0, 525], [.09, 195], [.2, 245], [.36, 130], [1, 89]], pan: flat(0),
      mix: [[0, 15], [.09, 62], [.2, 41], [.35, 83], [1, 92]],
    },
    tick: {
      label: "Klick", noise: "pink", tone: "sine",
      level: [[0, 0], [.05, 96], [.25, 32], [.65, 6], [1, 0]],
      high: flat(330), low: [[0, 7400], [.36, 1910], [1, 800]],
      pitch: [[0, 1210], [.16, 850], [1, 726]], pan: flat(0), mix: flat(67),
    },
    double: {
      label: "Doppeltipp", noise: "brown", tone: "sine",
      level: [[0, 0], [.025, 85], [.16, 18], [.36, 0], [.39, 98], [.56, 32], [1, 0]],
      high: flat(120), low: [[0, 6800], [.28, 900], [.39, 6600], [1, 620]],
      pitch: [[0, 630], [.09, 424], [.36, 400], [.39, 488], [.5, 283], [1, 259]],
      pan: [[0, -16], [.29, -16], [.42, 16], [1, 16]], mix: flat(54),
    },
  };
  const clamp = (n, min, max, fallback = min) => Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  const toUnit = (lane, v) => lane.log ? Math.log(v / lane.min) / Math.log(lane.max / lane.min)
    : (v - lane.min) / (lane.max - lane.min);
  const fromUnit = (lane, y) => lane.log ? lane.min * (lane.max / lane.min) ** y : lane.min + (lane.max - lane.min) * y;

  function validPoints(points) {
    return Array.isArray(points) && points.length >= 2 && points.length <= 24 &&
        points[0]?.[0] === 0 && points.at(-1)?.[0] === 1 &&
        points.every((pair, i) => Array.isArray(pair) && Number.isFinite(pair[0]) && Number.isFinite(pair[1])
          && (!i || pair[0] - points[i - 1][0] >= .003));
  }

  function normalize(value) {
    const preset = typeof value?.preset === "string" && Object.hasOwn(presets, value.preset) ? value.preset : "air";
    const source = presets[preset];
    const patch = {
      preset, enabled: value?.enabled !== false, sync: value?.sync !== false, loop: value?.loop === true,
      duration: Math.round(clamp(value?.duration, 80, 3000, 510)),
      volume: Math.round(clamp(value?.volume, 0, 100, 54)),
      noise: ["white", "pink", "brown"].includes(value?.noise) ? value.noise : source.noise,
      tone: ["sine", "bell", "sparkle"].includes(value?.tone) ? value.tone : source.tone,
      linear: {}, points: {},
    };
    for (const [key, lane] of Object.entries(lanes)) {
      patch.linear[key] = value?.linear?.[key] === true;
      const points = value?.points?.[key];
      patch.points[key] = (validPoints(points) ? points : source[key]).map(([t, v]) => [t, clamp(v, lane.min, lane.max)]);
      if (patch.loop) patch.points[key].at(-1)[1] = patch.points[key][0][1];
      const spread = value?.spread?.[key];
      if (!spread) continue;
      const shape = validPoints(spread.points) ? spread.points.map(([t, v]) => [t, clamp(v, 0, 100)]) : flat(100);
      if (patch.loop) shape.at(-1)[1] = shape[0][1];
      (patch.spread ??= {})[key] = { amount: clamp(spread.amount, 0, 100), points: shape, linear: spread.linear === true };
    }
    return patch;
  }

  // Interpolate on the same axis the editor draws (logarithmic for Hz).
  // Zero slopes at the handles prevent overshoot, even on very short segments.
  function interpolate(lane, points, linear, time) {
    let i = 1;
    while (i < points.length - 1 && points[i][0] < time) i++;
    const [a, u] = points[i - 1], [b, v] = points[i];
    const f = clamp((time - a) / (b - a), 0, 1);
    const k = linear ? f : f * f * (3 - 2 * f);
    return fromUnit(lane, toUnit(lane, u) * (1 - k) + toUnit(lane, v) * k);
  }

  const spreadLane = { min: 0, max: 100, unit: "%" };
  function sample(patch, key, time) {
    return interpolate(lanes[key], patch.points[key], patch.linear[key], time);
  }

  function spreadAt(patch, key, time) {
    const spread = patch.spread?.[key];
    return spread ? interpolate(spreadLane, spread.points, spread.linear, time) : 100;
  }

  // Bounds live on the same axis as the graph. At 100% the pitch can
  // deviate by an octave, the filters by four. Preserve silent level points.
  function bounds(patch, key, time, value = sample(patch, key, time)) {
    const lane = lanes[key], unit = toUnit(lane, value);
    const depth = (patch.spread?.[key]?.amount || 0) * spreadAt(patch, key, time) / 10000;
    const span = lane.log ? Math.LN2 * (key === "pitch" ? 1 : 4) / Math.log(lane.max / lane.min)
      : key === "level" ? unit : key === "pan" ? .5 : 1;
    return [Math.max(0, unit - span * depth), Math.min(1, unit + span * depth)];
  }

  const count = 257;
  // Compile the immutable editor snapshot once. Draw one independent value
  // per enabled lane per voice, so the automation remains smooth in time.
  function compile(patch) {
    const curves = {};
    for (const [key, lane] of Object.entries(lanes)) {
      const base = new Float32Array(count);
      const width = patch.spread?.[key]?.amount ? new Float32Array(count) : null;
      for (let i = 0; i < count; i++) {
        const time = i / (count - 1);
        if (!width) base[i] = sample(patch, key, time);
        else {
          const [lo, hi] = bounds(patch, key, time);
          base[i] = lo;
          width[i] = hi - lo;
        }
      }
      curves[key] = { base, width, lane };
    }
    return curves;
  }

  function voiceCurves(compiled, volume, reverse) {
    const curves = { noise: new Float32Array(count) };
    for (const key in compiled) {
      const { base, width, lane } = compiled[key];
      const values = curves[key] = base.slice();
      if (!width) continue;
      const draw = Math.random();
      for (let i = 0; i < count; i++) values[i] = fromUnit(lane, clamp(base[i] + width[i] * draw, 0, 1));
    }
    for (let i = 0; i < count; i++) {
      const mix = curves.mix[i] / 100;
      curves.level[i] *= volume * .000068;
      curves.pan[i] *= reverse ? -.01 : .01;
      curves.mix[i] = .45 * mix;
      curves.noise[i] = 1 - mix;
    }
    return curves;
  }

  // One short mono buffer per colour and audio context, shared by every flip.
  const buffers = new WeakMap();
  function noiseBuffer(ctx, color) {
    if (!buffers.has(ctx)) buffers.set(ctx, new Map());
    const bank = buffers.get(ctx);
    if (bank.has(color)) return bank.get(color);
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .63), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Repeat the same texture in the popup and on every new puzzle page.
    let a = 0, b = 0, c = 0, seed = 19373;
    for (let i = 0; i < data.length; i++) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      const w = seed / 2147483648;
      if (color === "brown") {
        a = .985 * a + .09 * w;
        data[i] = a;
      } else if (color === "pink") {
        a = .998 * a + .04 * w;
        b = .96 * b + .2 * w;
        c = .57 * c + .53 * w;
        data[i] = (a + b + c + .26 * w) * .46;
      } else data[i] = w * .55;
    }
    bank.set(color, buffer);
    return buffer;
  }

  // Each partial is [frequency ratio, amplitude, onset, decay length].
  const partials = {
    sine: [[1, 1, 0, 0]],
    bell: [[1, .52, 0, 0], [1.009, .24, 0, .95], [2.01, .29, 0, 1.5],
      [2.73, .24, 0, .82], [4.16, .15, 0, .58], [5.43, .065, 0, .3]],
    sparkle: [[1, .72, .04, .63], [3.01, .33, .09, .27], [1.51, .65, .21, .53],
      [2.53, .42, .34, .55], [1.26, .6, .43, .56], [3.77, .35, .59, .25], [2.01, .63, .67, .64]],
  };

  // One pair of ramps per run, even if a loop ends partway through a cycle.
  // On short runs the two ramps meet at their proportional peak.
  function shapeGain(param, level, start, duration, envelope) {
    const attack = clamp(envelope?.attackMs, 0, 1000, 5) / 1000;
    const release = clamp(envelope?.releaseMs, 0, 1000, 5) / 1000;
    const scale = Math.min(1, duration / (attack + release));
    const peak = start + attack * scale, end = start + duration;
    param.setValueAtTime(attack ? 0 : level, start);
    if (attack) param.linearRampToValueAtTime(level, peak);
    if (release) {
      if (scale === 1 && end - release > peak) param.setValueAtTime(level, end - release);
      param.linearRampToValueAtTime(0, end);
    }
  }

  function synthesize(ctx, patch, clock, duration, master = 1, reverse = false, onEnd, destination = ctx.destination,
      { tail = 0, raw = false, envelope, compiled } = {}) {
    const sources = [];
    function gain(target) {
      const node = ctx.createGain();
      node.connect(target);
      return node;
    }
    const output = gain(destination);
    const safety = gain(output);
    const pan = ctx.createStereoPanner();
    pan.connect(safety);
    const low = ctx.createBiquadFilter(), high = ctx.createBiquadFilter();
    high.type = "highpass";
    low.type = "lowpass";
    high.Q.value = low.Q.value = -3;
    high.connect(low).connect(pan);
    const noise = gain(high), tone = gain(high);
    const curves = voiceCurves(compiled ?? compile(patch), patch.volume * master, reverse);
    const automation = [];
    const automate = (param, values) => automation.push([param, values]);
    automate(pan.pan, curves.pan);
    automate(high.frequency, curves.high);
    automate(low.frequency, curves.low);
    automate(safety.gain, curves.level);
    if (curves.noise.some(v => v > 0)) {
      automate(noise.gain, curves.noise);
      const source = ctx.createBufferSource();
      source.buffer = noiseBuffer(ctx, patch.noise);
      source.loop = true;
      source.connect(noise);
      sources.push(source);
    }
    if (curves.mix.some(v => v > 0)) {
      automate(tone.gain, curves.mix);
      for (const [ratio, level, onset, decay] of partials[patch.tone]) {
        const osc = ctx.createOscillator(), envelope = gain(tone);
        const amplitude = curves.mix.map((_, i) => {
          const t = i / (count - 1) - onset;
          return !decay ? level : t <= 0 ? 0 : level * Math.min(1, t / .012) * Math.exp(-4 * t / decay);
        });
        automate(envelope.gain, amplitude);
        automate(osc.frequency, curves.pitch.map(hz => hz * ratio));
        osc.connect(envelope);
        sources.push(osc);
      }
    }
    // On a fresh edit the clip may not exist yet. Take the live timestamp
    // only after creating the voices, noise samples and automation curves.
    const start = typeof clock === "function" ? clock() : clock;
    const end = start + duration + tail;
    if (!raw) shapeGain(output.gain, 1, start, duration, envelope);
    for (const [param, values] of automation) param.setValueCurveAtTime(values, start, duration);
    let remaining = sources.length;
    for (const source of sources) {
      source.onended = () => {
        source.disconnect();
        if (!--remaining) {
          output.disconnect();
          onEnd?.();
        }
      };
      source.start(start);
      source.stop(end);
    }
    return () => {
      const now = ctx.currentTime;
      if (now >= end) return;
      output.gain.cancelAndHoldAtTime(now);
      output.gain.linearRampToValueAtTime(0, now + .004);
      for (const source of sources) source.stop(now + .004);
    };
  }

  // Protect board cues from unrelated notifications and countdowns.
  const clips = new Map(), voices = new Set();
  const flip = "flip", frequent = new Set([flip, "select", "move", "capture", "check", "hover", "target"]);
  let context;
  const rate = 48000;
  const destination = ctx => globalThis.LichessReverb?.input(ctx) ?? ctx.destination;

  function quietLead(buffer) {
    // Look only at the first 100 ms. Reserve at most the fade below -60 dBFS
    // for the device queue. Never cut into a transient, even on one channel.
    const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
    const limit = Math.min(buffer.length / 2, buffer.sampleRate * .1);
    let i = 0;
    while (i < limit && Math.abs(left[i]) < .001 && Math.abs(right[i]) < .001) i++;
    return Math.max(0, i * 1000 / buffer.sampleRate - 1);
  }

  async function renderClip(patch, length, reverse, clip) {
    // Matching the automation endpoints does not match oscillator phase or
    // filter state. Blend a 6 ms continuation into the head of the cycle.
    // The overlap lives outside loopEnd, so it never shortens the period.
    const frames = Math.ceil(rate * length / 1000);
    const tail = patch.loop ? Math.round(rate * .006) : 0;
    const offline = new OfflineAudioContext(2, frames + tail, rate);
    // The master envelope can change independently of the cached audio.
    clip.raw = patch.loop || clip.channel === "movereplay" || clip.channel === "preview";
    synthesize(offline, patch, 0, length / 1000, 1, reverse, undefined, offline.destination,
      { tail: tail / rate, raw: clip.raw, compiled: clip.compiled });
    const buffer = await offline.startRendering();
    if (tail) {
      for (let channel = 0; channel < 2; channel++) {
        const data = buffer.getChannelData(channel);
        for (let i = 0; i < tail; i++) {
          const t = i / tail, mix = t * t * (3 - 2 * t);
          data[i] = data[frames + i] * (1 - mix) + data[i] * mix;
        }
      }
      clip.lead = 0;
    } else clip.lead = quietLead(buffer);
    clip.buffer = buffer;
    fillPlayers(clip);
  }

  // Settings are snapshots. On the common path both the validated curves
  // and the rendered buffer are found by identity, with no serialization.
  function findClip(value, duration, reverse, channel) {
    const clip = clips.get(channel);
    if (!clip || clip.reverse !== reverse || (clip.patch.sync && !clip.patch.loop && Math.abs(clip.length - duration) > .001)) return;
    if (clip.value !== value) {
      // The flip arrives as a new object through a cross-world DOM event.
      if (clip.key !== JSON.stringify(value)) return;
      clip.value = value;
    }
    return clip;
  }

  function discardPlayers(clip) {
    for (const { source, gain } of clip.players) {
      source.onended = null;
      source.disconnect();
      gain.disconnect();
    }
    clip.players.length = 0;
  }

  function cacheClip(value, duration, reverse, channel) {
    if (!globalThis.OfflineAudioContext || findClip(value, duration, reverse, channel)) return;
    const patch = normalize(value), length = patch.sync && !patch.loop ? duration : patch.duration;
    const clip = { channel, value, patch, length, reverse, key: JSON.stringify(value), players: [] };
    if (clips.has(channel)) {
      discardPlayers(clips.get(channel));
      clips.delete(channel);
    }
    if (clips.size >= 16) {
      for (const id of clips.keys()) {
        if (frequent.has(id)) continue;
        discardPlayers(clips.get(id));
        clips.delete(id);
        break;
      }
    }
    clips.set(channel, clip);
    if (patch.spread && Object.values(patch.spread).some(lane => lane.amount)) {
      clip.compiled = compile(patch);
      // Live editing and variable-length replays draw a fresh curve. On the
      // hot board path, prepare at most eight short clips per active channel.
      if (!patch.loop && (!frequent.has(channel) || length > 3000)) return;
      clip.ready = prepareChoices(clip).catch(() => {
        if (clips.get(channel) === clip) clips.delete(channel);
      });
      return;
    }
    clip.ready = renderClip(patch, length, reverse, clip).catch(() => {
      if (clips.get(channel) === clip) clips.delete(channel);
    });
  }

  async function prepareChoices(clip) {
    const { channel, patch, length, reverse, compiled } = clip;
    const size = Math.max(3, Math.min(8, Math.floor(6000 / length)));
    const choices = [];
    // Render serially. Superseded presets stop after the in-flight render.
    for (let i = 0; i < size && clips.get(channel) === clip; i++) {
      const choice = { channel, patch, length, reverse, compiled };
      await renderClip(patch, length, reverse, choice);
      choices.push(choice);
      if (choices.length === 2) clip.choices = choices;
    }
  }

  function chooseClip(clip) {
    if (!clip?.choices) return clip?.buffer ? clip : null;
    const size = clip.choices.length;
    // Uniform among all alternatives except the one just heard.
    const index = clip.last == null ? Math.floor(Math.random() * size)
      : (clip.last + 1 + Math.floor(Math.random() * (size - 1))) % size;
    clip.last = index;
    return clip.choices[index];
  }

  // The screen normally presents a sampled animation at the next refresh.
  // Measure that interval during preparation, ignoring dropped frames.
  let refresh = 0, measuring = false;
  function measureRefresh() {
    if (measuring || !globalThis.requestAnimationFrame) return;
    measuring = true;
    let previous, best = Infinity, remaining = 5;
    function tick(time) {
      const step = time - previous;
      if (step > 2 && step < 35) refresh = best = Math.min(best, step);
      previous = time;
      if (--remaining) requestAnimationFrame(tick);
      else measuring = false;
    }
    requestAnimationFrame(tick);
  }

  // Translate the first writable audio frame into the same time coordinates
  // as document.timeline. currentTime alone describes rendering, not output.
  const lastOutput = new WeakMap();
  function firstFrame(ctx, now, clock, display) {
    const stamp = ctx.getOutputTimestamp?.();
    const quantum = 128 / ctx.sampleRate;
    // At startup Chrome clamps contextTime near zero while filling the
    // output queue. That first timestamp would underestimate the latency.
    const measured = stamp?.contextTime > quantum && stamp.performanceTime > 0 &&
      Math.abs(now - stamp.performanceTime) < 250
      ? stamp.performanceTime - now + (clock - stamp.contextTime) * 1000 : NaN;
    const latency = measured >= 0 && measured <= 500 ? measured :
      clamp(((ctx.baseLatency || 0) + (ctx.outputLatency || lastOutput.get(ctx) || 0)) * 1000, 0, 500);
    return { first: now + latency + quantum * 1000 - display, when: clock + quantum };
  }

  // Voices dispatched in the same render quantum use one clock reading.
  // Refresh after a resume even if currentTime did not advance.
  let frame;
  function outputPlan(ctx, requested, lead = 0, display = refresh, shared = false) {
    const now = performance.now(), clock = ctx.currentTime;
    let base;
    if (!shared) base = firstFrame(ctx, now, clock, display);
    else {
      if (frame?.ctx !== ctx || clock !== frame.clock || now - frame.now > 3) {
        frame = { ctx, now, clock, requested, ...firstFrame(ctx, now, clock, display) };
      }
      base = frame;
    }
    const first = base.first;
    const start = Math.max(requested, shared && base.requested === requested ? base.now : now, first - lead);
    return { start, when: base.when + Math.max(0, start - first) / 1000,
      offset: Math.max(0, first - start) / 1000 };
  }

  function createPlayer(ctx, buffer, level = 1) {
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = buffer;
    source.connect(gain).connect(destination(ctx));
    if (level !== 1) gain.gain.value = level;
    const player = { source, gain, level };
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      player.onEnd();
      if (player.clip) fillPlayers(player.clip);
    };
    return player;
  }

  // Buffer sources are single use. Connect a small reserve outside pointer
  // handling; a burst beyond the reserve is still scheduled immediately.
  function fillPlayers(clip) {
    if (!context || context.state === "closed" || !clip.buffer || !frequent.has(clip.channel)
        || clips.get(clip.channel) !== clip) return;
    if (clip.context !== context) {
      discardPlayers(clip);
      clip.context = context;
    }
    if (clip.players.length >= 8) return;
    const level = clamp(clip.site?.getVolume?.() ?? 1, 0, 1);
    while (clip.players.length < 8) clip.players.push(createPlayer(context, clip.buffer, level));
  }

  let pendingFill = false;
  function refill() {
    pendingFill = false;
    for (const clip of clips.values()) fillPlayers(clip);
  }

  function playClip(ctx, clip, plan, master, onEnd, loopMs, envelope) {
    const ready = clip.context === ctx && clip.players?.pop();
    // Usually the end of one voice replenishes the pool. Refill earlier
    // only during a sustained burst that could exhaust it before then.
    if (ready && clip.players.length <= 2 && !pendingFill && globalThis.setTimeout) {
      pendingFill = true;
      setTimeout(refill, 0);
    }
    const player = ready || createPlayer(ctx, clip.buffer, master);
    const { source, gain } = player;
    player.onEnd = onEnd;
    if (ready) player.clip = clip;
    if (master !== player.level) gain.gain.value = master;
    const duration = loopMs ? loopMs / 1000 : clip.length / 1000 - plan.offset;
    if (loopMs) {
      source.loop = true;
      if (clip.patch?.loop) source.loopEnd = clip.length / 1000;
    }
    if (clip.raw || loopMs || envelope) shapeGain(gain.gain, master, plan.when, duration, envelope);
    source.start(plan.when, plan.offset);
    if (loopMs) source.stop(plan.when + duration);
    return () => {
      const now = ctx.currentTime;
      if (now < plan.when && (clip.raw || loopMs)) return source.stop(now);
      const end = Math.min(plan.when + duration, now + .004);
      if (now >= end) return;
      gain.gain.cancelAndHoldAtTime(now);
      gain.gain.linearRampToValueAtTime(0, end);
      source.stop(end);
    };
  }

  // Resolve the site's context before the click. Keep its volume, autostart
  // permissions and output device, and avoid constructing a second one.
  function getContext(siteSound) {
    if (siteSound?.ctx && siteSound.ctx.state !== "closed") return siteSound.ctx;
    if (context && context.state !== "closed") return context;
    const shared = siteSound?.ctxPromise;
    if (shared) return shared;
    return context = new AudioContext({ latencyHint: "interactive" });
  }

  function unlock() {
    if (context?.state !== "suspended") return;
    if (context.outputLatency) lastOutput.set(context, context.outputLatency);
    context.resume().catch(() => {});
  }

  // Immediately after resume Chrome can report a running device but zero
  // output latency and no timestamp until the first hardware buffer arrives.
  function warming() {
    if (!context?.getOutputTimestamp || context.state === "closed") return false;
    if (context.state === "suspended") {
      unlock();
      return true;
    }
    return context.outputLatency === 0 && !lastOutput.has(context) && !context.getOutputTimestamp().performanceTime;
  }

  function prepare(value, siteSound, duration = 510, reverse = false, channel = flip) {
    if (value?.enabled === false || value?.volume === 0 || siteSound?.theme === "silent") return;
    measureRefresh();
    cacheClip(value, duration, reverse, channel);
    const clip = clips.get(channel);
    if (clip) clip.site = siteSound;
    // At document_start Lichess may still be loading. Its sound hook calls
    // prepare again once we can share its context. Popup passes null.
    if (siteSound === undefined) return;
    if (context && context.state !== "closed") return unlock();
    const warm = async () => {
      const ctx = await getContext(siteSound);
      context = ctx;
      destination(ctx);
      refill();
      unlock();
    };
    if (siteSound?.ctxPromise) warm().catch(() => {});
    else globalThis.requestIdleCallback?.(() => warm().catch(() => {}), { timeout: 150 });
  }

  function cancel(channel = flip) {
    for (const stop of voices) if (stop.channel === channel) stop();
  }

  function cancelAll() {
    for (const stop of voices) stop();
  }

  function play(value, startMs, durationMs, reverse = false, siteSound,
      { channel = flip, volume = 1, background = false, buffer, loopMs, envelope } = {}) {
    // Preview edits replace each other. Real game events, including two
    // captures on the same channel, get independent lifetimes and gains.
    if (channel === "preview") cancel(channel);
    const master = clamp(siteSound?.getVolume?.() ?? 1, 0, 1) * clamp(volume, 0, 1);
    if (!master || siteSound?.theme === "silent" || value?.enabled === false || value?.volume === 0) return;
    if (!buffer && value?.loop === true) {
      if (!(durationMs > 0) || !Number.isFinite(durationMs)) return;
      // Prime on the first audition too. Live replays normally hit prepare's cache.
      cacheClip(value, durationMs, reverse, channel);
      loopMs = durationMs;
    }
    const clip = buffer ? { buffer, length: buffer.duration * 1000 } : findClip(value, durationMs, reverse, channel);
    const patch = clip ? clip.patch : normalize(value);
    const length = loopMs || clip?.length || (patch.sync ? durationMs : patch.duration);
    if (voices.size >= 32) {
      const oldest = voices.values().next().value;
      oldest();
    }
    let halt, resolve;
    function finish() {
      if (voices.delete(stop)) resolve();
    }
    function stop() {
      if (!voices.has(stop)) return;
      finish();
      halt?.();
    }
    stop.channel = channel;
    stop.finished = new Promise(done => { resolve = done; });
    voices.add(stop);
    function schedule(ctx, synchronous) {
      if (!voices.has(stop) || !ctx || (document.hidden && !background)) return finish();
      context = ctx;
      const cached = chooseClip(clip);
      const target = stop.startTime ?? startMs;
      function planStart() {
        const plan = outputPlan(ctx, target, cached?.lead, refresh, synchronous && ctx.state === "running");
        if (synchronous) stop.startTime = plan.start;
        return plan;
      }
      if (ctx.state === "suspended") {
        if (synchronous) planStart();
        ctx.resume().then(() => ctx.state === "running" ? schedule(ctx, false) : finish()).catch(finish);
        return;
      }
      if (ctx.state !== "running") return finish();
      if (patch?.loop && clip && !cached) {
        // A superseded edit or hover must not start when rendering completes.
        clip.ready.then(() => clip.buffer || clip.choices ? schedule(ctx, false) : finish()).catch(finish);
        return;
      }
      const plan = cached || !synchronous ? planStart() : null;
      if (!synchronous && channel === flip) {
        // A late unlock cannot move an already visible board. Seek into a
        // prepared clip, or stay silent if the transition has already passed.
        const late = Math.max(0, plan.start - target);
        if (late >= Math.min(150, length)) return finish();
        plan.offset += late / 1000;
        if (plan.offset >= length / 1000) return finish();
      } else if (!synchronous && performance.now() - target > 150) {
        return finish();
      }
      if (cached) {
        if (patch?.loop && channel === "movereplay") {
          loopMs -= Math.max(0, plan.start - startMs);
          if (loopMs <= 0) return finish();
        }
        halt = playClip(ctx, cached, plan, master, finish, loopMs, envelope);
      } else {
        halt = synthesize(ctx, patch, () => planStart().when, length / 1000, master, reverse, finish, destination(ctx), { envelope, compiled: clip?.compiled });
        // A synchronized replay can have a different, unbounded length
        // on every hover. Its live synth has constant memory cost.
        if (!clip && !(channel === "movereplay" && patch.sync)) globalThis.requestIdleCallback?.(() => {
          if (voices.has(stop)) cacheClip(value, durationMs, reverse, channel);
        });
      }
    }
    try {
      const ctx = getContext(siteSound);
      if (ctx?.then) ctx.then(resolved => schedule(resolved, false)).catch(finish);
      else schedule(ctx, true);
    } catch { return finish(); } // A failed device must never block the board.
    return stop;
  }

  globalThis.LichessFlipSound = { lanes, presets, normalize, sample, spreadLane, spreadAt, bounds, toUnit, fromUnit, synthesize, getContext, prepare, play, cancel, cancelAll, warming, outputPlan, quietLead };
  for (const type of ["pointerdown", "keydown"]) globalThis.addEventListener?.(type, unlock, true);
  globalThis.addEventListener?.("pagehide", cancelAll);
  globalThis.document?.addEventListener("visibilitychange", () => { if (document.hidden) cancelAll(); });
})();
