// Split the user's easing at 90 degrees, not halfway through the duration.
// Both halves keep the tangents of the original cubic (de Casteljau).
export function splitFlipCurve([x1, v1, x2, v2]) {
  const y1 = v1 / -90, y2 = v2 / -90;
  let lo = 0, hi = 1;
  for (let i = 0; i < 32; i++) {
    const t = (lo + hi) / 2, u = 1 - t;
    const y = t * (3 * u * u * y1 + t * (3 * u * y2 + t));
    if (y === .5) { lo = hi = t; break; }
    if (y < .5) lo = t;
    else hi = t;
  }
  const t = (lo + hi) / 2;
  function split(a, b) {
    const first = t * a, middle = a + t * (b - a), last = b + t * (1 - b);
    const left = first + t * (middle - first), right = middle + t * (last - middle);
    const cut = left + t * (right - left);
    return [first / cut, left / cut, (right - cut) / (1 - cut), (last - cut) / (1 - cut), cut];
  }
  const x = split(x1, x2), y = split(y1, y2);
  const easing = i => "cubic-bezier(" + [x[i], y[i], x[i + 1], y[i + 1]].join(",") + ")";
  return { cut: x[4], out: easing(0), back: easing(2) };
}

// Use fractions of the board width until the final CSS transform. Each strip
// starts 1/16 of a board wide to preserve subpixel thickness at shallow angles.
const stripWidth = 1 / 16;

function edgeFrame(side, angle, roll, pitch, size, offset, depth, perspective, rim, segments, width) {
  const overlap = .8 / width;
  const rad = Math.PI / 180;
  const sine = Math.abs(Math.sin(angle * rad));
  const cosine = Math.abs(angle) === 90 ? 0 : -side * Math.cos(angle * rad);
  const c = Math.cos(pitch * rad), s = Math.sin(pitch * rad);
  const scale = sine * size * depth / stripWidth;
  const radius = rim.radius || 0;
  function point(end, inset, rise) {
    const u = size * (rim.width / 2 - inset * radius);
    const v = end * size * (rim.height / 2 - rise * radius);
    const z = sine * u;
    return { x: cosine * u, y: v * c - z * s, z: z * c + v * s };
  }
  // A changing clip-path can be a paint behind the compositor's transform.
  // Keep the entire side on transform-only tracks, including both corners.
  function band(top, bottom, extendTop = 0, extendBottom = 0) {
    const height = bottom.y - top.y + extendBottom + extendTop;
    const rise = bottom.z - top.z;
    const length = Math.hypot(height, rise);
    const skew = Math.atan2(bottom.x - top.x, length);
    const tilt = Math.atan2(rise, height);
    const dx = (top.x + bottom.x) * 50 / stripWidth;
    const dy = (top.y + bottom.y + extendBottom - extendTop) * 50;
    const dz = (top.z + bottom.z) * width / 2;
    // Map the vertical axis onto the chord between the two 3D points.
    // The board's own perspective then gives both ends their correct width.
    const transform = `perspective(${perspective}px) rotateZ(${roll}deg) translate3d(${dx}%, ${dy}%, ${dz}px) ` +
      `rotateX(${tilt}rad) skewX(${skew}rad) scale(${scale}, ${length})`;
    return { transform, offset };
  }
  if (!radius) return [band(point(-1, 0, 0), point(1, 0, 0))];

  // At the visible tip the projected y coordinate has zero derivative.
  // Solve a*cos(t) + b*sin(t) = r to avoid stepping between arc samples.
  function corner(end) {
    if (!rim.rounded) return [point(end, 0, 1), point(end, 1, 0)];
    const k = sine * size * width / perspective;
    const a = c - k * (rim.width / 2 - radius);
    const b = end * sine * s - k * (rim.height / 2 - radius);
    const r = k * radius;
    const tangent = Math.atan2(b, a) + Math.acos(Math.min(1, r / Math.hypot(a, b)));
    const step = Math.max(0, Math.min(Math.PI / 2, tangent)) / segments;
    const points = [];
    for (let i = 0; i <= segments; i++) {
      points.push(point(end, 1 - Math.cos(step * i), 1 - Math.sin(step * i)));
    }
    return points;
  }
  const top = corner(-1), bottom = corner(1);
  const bands = [band(top[0], bottom[0])];
  // Extend each facet a fraction of a pixel into its neighbour to cover
  // antialiased seams. Leave the two outside tips at the exact tangent.
  for (let i = 1; i < top.length; i++) {
    const seam = Math.max(0, Math.min(overlap, (top[i - 1].y - top[i].y) * .35, (bottom[i].y - bottom[i - 1].y) * .35));
    bands.push(band(top[i], top[i - 1], 0, seam), band(bottom[i - 1], bottom[i], seam, 0));
  }
  return bands;
}

function edgeTracks(rows) {
  if (!rows.length) return null;
  const [spine, ...caps] = rows[0].map((_, i) => ({ frames: rows.map(row => row[i]) }));
  return { ...spine, caps };
}

export function boardFlipFrames(settings, width, edgeAngle = 90, rim = { width: 1, height: 1 }) {
  width = Math.max(1, width);
  const duration = settings.boardFlipDurationMs;
  const curve = splitFlipCurve(settings.boardFlipCurve);
  const direction = settings.boardFlipReverse ? -1 : 1;
  const wobble = settings.boardFlipWobblePercent / 100;
  const tilt = settings.boardFlipTiltDeg;
  const scale = 1 - settings.boardFlipShrinkPercent / 100;
  const perspective = settings.boardFlipPerspectivePercent
    ? width * 112.5 / settings.boardFlipPerspectivePercent : 1000000;
  const depth = (settings.boardFlipThicknessPercent ?? 0) / 100;
  // The corner facets need an extra half pixel of overlap for antialiasing.
  const faceDepth = Math.max(0, depth - (rim.radius ? 2 : 1) / width);
  const pose = (angle, roll, pitch, size, easing = "ease-in-out", shift = 0) => {
    // Split the thickness around the pivot. Both sides meet at the same
    // centerline and the original face is exactly at rest at either end.
    const inset = depth ? "translateX(" + shift + "%) " : "";
    return {
      transform: `perspective(${perspective}px) rotateZ(${roll}deg) ${inset}rotateX(${pitch}deg) rotateY(${direction * angle}deg) scale(${size})`,
      easing,
    };
  };
  const settle = wobble ? settings.boardFlipSettlePercent / 100 : 0;
  const away = duration * (1 - settle) * curve.cut;
  const landing = 1 - duration * settle / (duration - away);
  // The rotation follows the user's curve. The other transforms peak smoothly
  // at the edge, so they do not reverse velocity abruptly when faces swap.
  const bezier = (a, b, t) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;
  const progress = (time, control = settings.boardFlipCurve) => {
    const [x1, y1, x2, y2] = control;
    let lo = 0, hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (bezier(x1, x2, mid) < time) lo = mid; else hi = mid;
    }
    return bezier(y1 / -90, y2 / -90, (lo + hi) / 2);
  };
  // Keep the arc error below a fraction of a pixel with fewer vertices
  // on small boards. Keep the number of facets fixed throughout the rotation.
  const segments = rim.rounded ? Math.max(2, Math.min(16, Math.ceil(Math.sqrt(.8 * width * rim.radius)))) : 1;
  const front = [], back = [];
  const mainPose = (angle, offset, edge) => {
    const envelope = Math.sin(Math.PI * Math.abs(angle) / 180);
    const roll = -tilt * envelope, pitch = settings.boardFlipPitchDeg * envelope;
    const size = 1 + (scale - 1) * envelope;
    if (depth) {
      // Retain the direction at zero so the collapsed strip never sweeps
      // across the board on its first or last frame.
      const side = edge === front ? direction : -direction;
      edge.push(edgeFrame(side, angle, roll, pitch, size, offset, depth, perspective, rim, segments, width));
    }
    const shift = direction * Math.sign(angle) * faceDepth * size * envelope * 50;
    return { ...pose(angle, roll, pitch, size, "linear", shift), offset };
  };
  const samples = 32;
  const outgoing = Array.from({ length: samples + 1 }, (_, i) => {
    const offset = i / samples;
    return mainPose(i === 0 ? 0 : i === samples ? edgeAngle : 180 * progress(curve.cut * offset), offset, front);
  });
  const incoming = Array.from({ length: samples + 1 }, (_, i) => {
    const part = i / samples;
    const angle = i === 0 ? -edgeAngle : i === samples ? 0 :
      180 * progress(curve.cut + (1 - curve.cut) * part) - 180;
    return mainPose(angle, landing * part, back);
  });
  if (settle) {
    const count = settings.boardFlipSwings;
    const wobbleCurve = settings.boardFlipWobbleCurve ?? [.42, 0, .58, -90];
    const amplitude = i => i < 0 || i >= count ? 0 : wobble * (settings.boardFlipDecayPercent / 100 - 1) ** i;
    for (let segment = 0; segment <= count; segment++) {
      const start = amplitude(segment - 1), end = amplitude(segment);
      for (let i = 1; i <= 16; i++) {
        const time = i / 16;
        const p = i === 16 ? 1 : progress(time, wobbleCurve);
        // Keep zero velocity at each turning point, even with custom handles.
        const smooth = p * p * (3 - 2 * p);
        const amount = start + (end - start) * smooth;
        incoming.push({ ...pose(4 * amount, amount * settings.boardFlipRollDeg, 0,
          1 + amount * settings.boardFlipPulsePercent / 100, "linear"),
          offset: landing + (1 - landing) * (segment + time) / (count + 1) });
      }
    }
  }
  if (depth && landing < 1) back.push(back.at(-1).map(frame => ({ ...frame, offset: 1 })));
  return {
    outgoing: { duration: away, frames: outgoing, edge: edgeTracks(front) },
    incoming: { duration: duration - away, frames: incoming, edge: edgeTracks(back) },
  };
}

// Cache only the latest geometry, independent of the current player colors.
let lastGeometry, lastFrames;
function rotationFrames(settings, width, face) {
  const depth = settings.boardFlipThicknessPercent;
  const bounds = depth && face.querySelector?.(".lfs-self-play-turn-outline")?.lfsFlipRim;
  let rim;
  if (bounds && width) {
    rim = { width: bounds.width / width, height: bounds.height / width,
      radius: (bounds.radius || 0) / width, rounded: bounds.rounded };
  } else if (depth && width && (face.classList?.contains("flip-board") || face.classList?.contains("maia-board"))) {
    const radius = getComputedStyle(face).borderTopLeftRadius;
    rim = { width: 1, height: 1, rounded: true,
      radius: parseFloat(radius) / (radius.endsWith("%") ? 100 : width) };
  }
  const key = JSON.stringify([width, depth, rim, settings.boardFlipDurationMs, settings.boardFlipCurve,
    settings.boardFlipReverse, settings.boardFlipWobblePercent, settings.boardFlipTiltDeg,
    settings.boardFlipShrinkPercent, settings.boardFlipPerspectivePercent, settings.boardFlipSettlePercent,
    settings.boardFlipPitchDeg, settings.boardFlipSwings, settings.boardFlipWobbleCurve,
    settings.boardFlipDecayPercent, settings.boardFlipRollDeg, settings.boardFlipPulsePercent]);
  if (key !== lastGeometry) {
    lastFrames = boardFlipFrames(settings, width, depth ? 90 : 89.5, rim);
    lastGeometry = key;
  }
  return lastFrames;
}

export function canFlipBoard(face, settings) {
  return Boolean(face?.animate && settings.boardFlipEnabled && !settings.disableAnimations &&
    !document.hidden && !matchMedia("(prefers-reduced-motion: reduce)").matches);
}

// Parsing the 3D transform list for every flip is much costlier than retargeting
// an idle effect. Never keep a board alive or steal a concurrently playing effect.
function playPart(face, part, effects, timing = part.timing) {
  let animation;
  if (part.idle) {
    const effect = part.idle;
    part.idle = null;
    effect.target = face;
    animation = new Animation(effect, document.timeline);
  } else {
    animation = face.animate(part.frames, timing);
  }
  effects.push(() => {
    animation.cancel();
    if (animation.effect) {
      animation.effect.target = null;
      part.idle = animation.effect;
    }
  });
  return animation;
}

function bufferedFrames(geometry) {
  if (geometry.buffer) return geometry.buffer;
  const { outgoing, incoming } = geometry;
  const closing = outgoing.frames.at(-1), opening = incoming.frames[0];
  // Both halves of the edge share one uninterrupted transform track.
  const duration = outgoing.duration + incoming.duration;
  const cut = outgoing.duration / duration;
  const timing = { duration, fill: "none" };
  const join = (first, second) => ({ timing, frames: [
    ...first.frames.map(frame => ({ ...frame, offset: frame.offset * cut })),
    ...second.frames.slice(1).map(frame => ({ ...frame, offset: cut + frame.offset * (1 - cut) })),
  ] });
  const edge = outgoing.edge && join(outgoing.edge, incoming.edge);
  if (edge) edge.caps = outgoing.edge.caps.map((cap, i) => join(cap, incoming.edge.caps[i]));
  return geometry.buffer = {
    edge, duration,
    outgoing: { timing: { duration: outgoing.duration, fill: "both" },
      frames: [{ ...outgoing.frames[0], opacity: 1 }, ...outgoing.frames.slice(1, -1),
        { ...closing, opacity: 1 }, { ...closing, opacity: 0 }] },
    incoming: { timing: { delay: outgoing.duration, duration: incoming.duration, fill: "forwards" },
      frames: [{ ...opening, opacity: 1 }, ...incoming.frames.slice(1, -1),
      { ...incoming.frames.at(-1), opacity: 1 }] },
  };
}

// Parse the transform lists during idle time on the resting board. The
// geometry key is checked again at play time, including the actual outline.
export function prepareBufferedFlip(face, settings) {
  const width = parseFloat(getComputedStyle(face).width);
  if (!width) return;
  const parts = bufferedFrames(rotationFrames(settings, width, face));
  const prepare = track => { track.idle ??= new KeyframeEffect(null, track.frames, track.timing); };
  prepare(parts.outgoing);
  prepare(parts.incoming);
  if (parts.edge) {
    prepare(parts.edge);
    parts.edge.caps.forEach(prepare);
  }
}

function outlineColors(colors, outgoing, incoming) {
  if (!colors || colors.from === colors.to) return;
  const percent = 100 * incoming.duration / (outgoing.duration + incoming.duration);
  const edge = "color-mix(in oklab, " + colors.from + " " + percent + "%, " + colors.to + ")";
  return [[colors.from, edge], [edge, colors.to]];
}

function animateLine(face, color, duration, schedule, cleanup) {
  if (!color) return;
  const line = face.classList?.contains("flip-board") ? face : face.querySelector?.(".lfs-self-play-turn-outline");
  if (!line) return;
  const animation = line.animate({ color }, { duration, fill: "both" });
  schedule?.(animation);
  cleanup.push(() => animation.cancel());
}

// Animating inherited color requires a repaint on the main thread. The
// transforms keep going during a stall, leaving the old color stuck on the
// widest part of the rim. Crossfade two static paints on the transform clock.
function animateEdge(face, part, color, schedule, cleanup) {
  if (!part.edge || !face.parentElement || face.localName === "iframe") return;
  const layer = document.createElement("div");
  layer.className = "lfs-board-rim";
  layer.setAttribute("aria-hidden", "true");
  const width = face.style.width?.endsWith("px") ? face.style.width : "100%";
  const height = face.style.height?.endsWith("px") ? face.style.height : "100%";
  layer.style.cssText = "position:absolute;pointer-events:none;top:0;left:0;z-index:21;width:" + width + ";height:" + height;
  const line = face.querySelector?.(".lfs-self-play-turn-outline");
  const from = color?.[0] || line?.style.color || face.style.color || "var(--lfs-board-dark-active, #555)";
  const to = color?.at(-1) || from;
  // Give the solid side a little shade relative to the thin turn outline.
  const shade = ink => "color-mix(in srgb, " + ink + " 82%, black)";
  const targetPaint = from !== to && shade(to);
  layer.style.color = shade(from);
  const timing = part.edge.timing ?? { duration: part.duration, fill: schedule ? "none" : "both" };
  const style = "position:absolute;top:0;height:100%;background-color:currentColor;transform:scaleX(0);" +
    `width:${stripWidth * 100}%;left:${(1 - stripWidth) * 50}%`;
  cleanup.push(() => { layer.remove(); layer.replaceChildren(); });
  for (const track of [part.edge, ...part.edge.caps]) {
    const strip = document.createElement("div");
    strip.className = track === part.edge ? "lfs-board-edge" : "lfs-board-edge-cap";
    strip.style.cssText = style;
    layer.append(strip);
    if (targetPaint) {
      const tint = document.createElement("div");
      tint.style.cssText = "position:absolute;inset:0;opacity:0";
      tint.style.backgroundColor = targetPaint;
      strip.append(tint);
      const fade = tint.animate({ opacity: [0, 1] }, timing);
      schedule?.(fade);
      cleanup.push(() => fade.cancel());
    }
    if (schedule) schedule(playPart(strip, track, cleanup, timing));
    else {
      const motion = strip.animate(track.frames, timing);
      cleanup.push(() => motion.cancel());
    }
  }
  face.parentElement.append(layer);
}

function fadeBoard(face, settings, fade, effects, highlighted) {
  let delay = 500;
  if (fade === "white" || fade === "black") {
    const pieces = [...face.querySelectorAll("cg-board > piece:not(.ghost):not(.fading)")];
    const rank = p => p.classList.contains("king") ? (p.classList.contains(fade) ? 2 : 1) : 0;
    const diagonal = p => {
      const matrix = new DOMMatrixReadOnly(getComputedStyle(p).transform);
      return matrix.m41 + matrix.m42 * .83;
    };
    const order = new Map(pieces.map(p => [p, diagonal(p)]));
    pieces.sort((a, b) => rank(a) - rank(b) || order.get(a) - order.get(b));
    const pulse = settings.defenseHighlightDurationMs ?? 700;
    const strength = settings.defenseHighlightWhiteMixPercent ?? 35;
    const mix = globalThis.LichessHighlightLinePreview?.getHighlightMix;
    const highlight = Array.from({ length: 33 }, (_, i) => {
      const amount = mix ? mix(i / 32, 0, strength, 0) : Math.sin(Math.PI * i / 32) * strength / 100;
      return { "--lfs-finale-mix": (100 * amount).toFixed(2) + "%" };
    });
    const stagger = Math.min(115, pulse * .32, 1450 / pieces.length);
    let start = 300;
    for (const piece of pieces) {
      const king = rank(piece);
      // Start the next king's highlight in the soft tail of the preceding fade.
      if (king) start = Math.max(start, delay - Math.min(230, pulse * .4));
      piece.setAttribute("data-lfs-finale", "");
      highlighted.push(piece);
      effects.push(piece.animate(highlight, { delay: start, duration: pulse }));
      const duration = king === 2 ? 1650 : 1250;
      const fadeStart = start + pulse + (king === 2 ? 180 : 0);
      effects.push(piece.animate([{ opacity: 1 }, { opacity: 0 }],
        { delay: fadeStart, duration, easing: "ease-in-out", fill: "forwards" }));
      delay = fadeStart + duration;
      start += stagger;
    }
    for (const mark of face.querySelectorAll("cg-board > square, svg.cg-shapes, svg.cg-custom-svgs")) {
      effects.push(mark.animate([{ opacity: 1 }, { opacity: 0 }], { delay: 300, duration: 300, fill: "forwards" }));
    }
  }
  return face.animate([{ opacity: 1 }, { opacity: 0 }],
    { delay, duration: settings.boardFlipEndFadeMs ?? 700, easing: "ease-in-out", fill: "both" });
}

// Extension pages play directly. The isolated board shares a DOM event with
// the site's sound hook so that both use the same unlocked context and volume.
let soundSequence = 0;
function startFlipSound(settings, start, duration, canDefer = false) {
  const patch = settings.boardFlipSound;
  if (!patch || patch.enabled === false || patch.volume === 0 || !globalThis.document?.dispatchEvent) return;
  const reverse = !!settings.boardFlipReverse;
  if (globalThis.LichessFlipSound) return LichessFlipSound.play(patch, start, duration, reverse);
  const id = ++soundSequence;
  const primeId = globalThis.LichessSoundCatalog?.preparedFlipId(patch);
  const active = primeId ? undefined : { ...patch, variants: undefined };
  const stop = () => document.dispatchEvent(new CustomEvent("lfs-flip-cancel", { detail: id }));
  // Synchronous round trip between isolated and MAIN worlds. Never block on
  // a response, and never move a running board after this task has ended.
  function clock(event) {
    if (typeof event.detail !== "string" || event.detail.length > 128) return;
    try {
      const reply = JSON.parse(event.detail);
      if (reply?.id === id && Number.isFinite(reply.start) && reply.start >= start &&
          reply.start <= Math.max(performance.now(), start) + 510) stop.startTime = reply.start;
    } catch { /* Ignore unrelated page events. */ }
  }
  document.addEventListener("lfs-flip-clock", clock);
  try {
    const request = new CustomEvent("lfs-flip-sound", {
      cancelable: canDefer,
      detail: JSON.stringify({ id, primeId, patch: active, start, duration, reverse }),
    });
    document.dispatchEvent(request);
    if (request.defaultPrevented) return false;
  } finally { document.removeEventListener("lfs-flip-clock", clock); }
  return stop;
}

// Both faces are ready before the clock starts. Switching at the edge must
// work even when the main thread cannot deliver an animation event there.
export function animateBufferedBoardFlip(first, second, settings, finish, replay = [], { colors, onEdge, width, fade, waitForPaint } = {}) {
  const geometry = rotationFrames(settings, width ?? second.offsetWidth, second);
  const { outgoing, incoming } = geometry;
  const parts = bufferedFrames(geometry);
  const blend = outlineColors(colors, outgoing, incoming);
  const cleanup = [];
  const opacity = second.style.opacity;
  second.style.opacity = "0";
  let away, cut = outgoing.duration;
  if (fade) {
    const effects = [], highlighted = [];
    away = fadeBoard(first, settings, fade, effects, highlighted);
    cut = away.effect.getComputedTiming().endTime;
    cleanup.push(() => {
      away.cancel();
      effects.forEach(effect => effect.cancel());
      highlighted.forEach(piece => piece.removeAttribute("data-lfs-finale"));
    });
  } else {
    away = playPart(first, parts.outgoing, cleanup);
  }
  const back = playPart(second, fade ? {
    frames: parts.incoming.frames, timing: { ...parts.incoming.timing, delay: cut },
  } : parts.incoming, cleanup);
  const tracks = [[away, 0], [back, 0]];
  const fromStart = animation => tracks.push([animation, 0]);
  const fromEdge = animation => tracks.push([animation, cut]);
  if (!fade) animateLine(first, blend?.[0], cut, fromStart, cleanup);
  animateLine(second, blend?.[1], incoming.duration, fromEdge, cleanup);
  const tint = blend && (fade ? blend[1] : [colors.from, colors.to]);
  animateEdge(second, fade ? incoming : parts, tint ?? (colors && [colors.to]), fade ? fromEdge : fromStart, cleanup);
  let end = back;
  let replayDuration = 0;
  let duration = incoming.duration;
  for (const effect of replay) {
    const animation = new Animation(effect, document.timeline);
    fromEdge(animation);
    cleanup.push(() => animation.cancel());
    const length = effect.getComputedTiming().endTime;
    replayDuration = Math.max(replayDuration, length);
    if (length > duration) {
      end = animation;
      duration = length;
    }
  }
  let stopped = false, start, stopSound, stopReplaySound;
  const cancel = (completed = false) => {
    if (stopped) return;
    stopped = true;
    if (!completed) {
      stopSound?.();
      stopReplaySound?.();
    }
    away.onfinish = null;
    end.onfinish = null;
    for (const dispose of cleanup) dispose();
    second.style.opacity = opacity;
  };
  // Only background work (e.g. updating the hidden live board) depends on
  // this event. Both visible layers and the replay already have their clocks.
  if (onEdge) away.onfinish = () => {
    if (stopped) return;
    // The host hides the outgoing layer when committing. In an unchanged
    // orientation it reuses that same face for layout and Zen centering.
    // Release the 90° transform before any of those measurements.
    if (!fade) away.cancel();
    onEdge(start + cut);
  };
  end.onfinish = () => {
    if (stopped) return;
    cancel(true);
    finish();
  };
  const stop = () => cancel();
  let deadline;
  function launch() {
    if (stopped) return;
    const epoch = document.timeline.currentTime;
    const delay = fade ? cut : 0;
    // Only a waking audio device can request a fresh frame. Never wait
    // indefinitely for audio permissions or for a missing sound hook.
    deadline ??= performance.now() + 32;
    const canDefer = waitForPaint && !fade && !document.hidden && performance.now() < deadline;
    const sound = startFlipSound(settings, epoch + delay, fade ? incoming.duration : parts.duration, canDefer);
    if (sound === false) return new Promise(requestAnimationFrame).then(launch);
    stopSound = sound;
    stop.startTime = start = stopSound?.startTime == null ? epoch : stopSound.startTime - delay;
    for (const [motion, offset] of tracks) motion.startTime = start + offset;
    if (replay.playCaptures) cleanup.push(replay.playCaptures(start + cut));
    if (replayDuration) stopReplaySound = globalThis.LichessSoundCatalog?.playReplay?.(replayDuration, start + cut);
  }
  // A busy game page can spend a whole frame in layout after creating the
  // effects. Keep frame zero pinned until the browser has processed both
  // faces. An already running animation would jump backwards on re-timing.
  if (waitForPaint && !fade) {
    for (const [motion] of tracks) motion.pause();
    stop.ready = Promise.all([away.ready, back.ready, waitForPaint]).then(launch, () => {
      if (!stopped) { cancel(); finish(); }
    });
  } else launch();
  return stop;
}

export function animateBoardFlip(face, settings, swap, finish, colors = null, fade = false, entering = false) {
  const { outgoing, incoming } = rotationFrames(settings, face.offsetWidth, face);
  const blend = outlineColors(colors, outgoing, incoming);
  const effects = [];
  const highlighted = [];
  const rimCleanup = [];
  function rotate(target, part, fill, start) {
    const tint = blend?.[part === outgoing ? 0 : 1];
    const schedule = start == null ? null : motion => { motion.startTime = start; };
    animateLine(target, tint, part.duration, schedule, rimCleanup);
    animateEdge(target, part, tint ?? (colors && [colors.to]), schedule, rimCleanup);
    const motion = target.animate(part.frames, { duration: part.duration, fill });
    if (start != null) motion.startTime = start;
    return motion;
  }
  function clearEffects() {
    rimCleanup.splice(0).forEach(dispose => dispose());
    effects.splice(0).forEach(effect => effect.cancel());
    highlighted.splice(0).forEach(piece => piece.removeAttribute("data-lfs-finale"));
  }
  let stopSound;
  if (!entering && !fade) {
    stopSound = startFlipSound(settings, globalThis.document?.timeline?.currentTime, outgoing.duration + incoming.duration);
  }
  let animation = entering ? null : fade
    ? fadeBoard(face, settings, fade, effects, highlighted)
    : rotate(face, outgoing, "both", stopSound?.startTime);
  let finished = false;
  function cancel(completed = false) {
    if (finished) return;
    finished = true;
    if (!completed) stopSound?.();
    clearEffects();
    if (animation) {
      animation.onfinish = null;
      animation.cancel();
    }
    finish();
  }
  function openFace() {
    try {
      // With unchanged orientation Chessground reuses the outgoing face.
      // Release its edge-on transform before measuring the incoming layout.
      animation?.cancel();
      animation = null;
      clearEffects();
      const next = swap(incoming.duration);
      // The replacement container can be painted before its animation clock
      // starts. Apply the edge-on first frame immediately to avoid a full-size flash.
      if (entering || fade) stopSound = startFlipSound(settings, globalThis.document?.timeline?.currentTime, incoming.duration);
      const start = stopSound?.startTime == null ? null : stopSound.startTime + (entering || fade ? 0 : outgoing.duration);
      animation = rotate(next, incoming, "both", start);
      animation.onfinish = () => cancel(true);
    } catch (error) {
      cancel();
      throw error;
    }
  }
  if (entering) openFace();
  else animation.onfinish = openFace;
  return () => cancel();
}

export function rewindSettings(settings) {
  return { ...settings, boardFlipReplayPlyMs: settings.boardFlipRewindPlyMs ?? settings.boardFlipReplayPlyMs };
}

export function replayDistance(squares) {
  const [from, to] = squares ?? [];
  if (!from || !to) return 0;
  return Math.hypot(to.charCodeAt(0) - from.charCodeAt(0), Number(to[1]) - Number(from[1]));
}

// The slowdown curve sets the budget. Distance only redistributes it.
export function replayTiming(settings, count, distances) {
  const first = settings.boardFlipReplayPlyMs;
  const increase = count > 1 ? first * settings.boardFlipReplaySlowdownPercent / (100 * (count - 1)) : 0;
  const elapsed = i => i * first + i * (i - 1) / 2 * increase;
  const duration = elapsed(count);
  const limit = settings.boardFlipReplayMaxMs;
  const budget = limit > 0 ? Math.min(duration, limit) : duration;
  const factor = settings.moveAnimationTimeDistance && settings.moveAnimationDistanceFactor;
  if (budget && factor && distances?.length === count && distances.some(d => d !== distances[0])) {
    const sums = [0];
    for (let i = 0; i < count; i++) {
      const weight = (first + i * increase) * (1 + factor * distances[i]);
      sums.push(sums[i] + weight);
    }
    return { duration: budget, boundary: i => sums[i] / sums[count] * budget };
  }
  return { duration: budget, boundary: budget === duration ? elapsed : i => elapsed(i) / duration * budget };
}

// A shared overlap window can span several short plies. For an average
// ply the window is exactly the selected fraction of its movement time.
export function replaySchedule(settings, count, distances) {
  const { duration, boundary } = replayTiming(settings, count, distances);
  if (!count) return [];
  const overlap = (settings.previewRewindOverlapPercent ?? 0) / 100;
  const windowMs = duration * overlap / (count * (1 - overlap) + overlap);
  const scale = duration ? (duration - windowMs) / duration : 1;
  return Array.from({ length: count }, (_, i) => ({
    start: boundary(i) * scale,
    end: i === count - 1 ? duration : boundary(i + 1) * scale + windowMs,
  }));
}

export function snapshotTiming(settings) {
  const speed = settings.previewSnapshotSpeed ?? 1;
  return { ...settings, boardFlipReplayPlyMs: settings.boardFlipReplayPlyMs / speed,
    boardFlipRewindPlyMs: (settings.boardFlipRewindPlyMs ?? settings.boardFlipReplayPlyMs) / speed };
}

// Preview lines share immutable states up to the exact fork, even when
// nobody saved a snapshot there. Equal positions reached later are distinct.
export function previewReplaySchedule(settings, from, to, maxSteps = Infinity) {
  let fork = 0, hi = Math.min(from.index, to.index);
  while (fork < hi) {
    const mid = Math.ceil((fork + hi) / 2);
    if (from.states[mid] === to.states[mid]) fork = mid;
    else hi = mid - 1;
  }
  if (from.index + to.index - 2 * fork > maxSteps) return [];

  const steps = [];
  let duration = 0;
  function append(line, reverse) {
    const moves = line.moves.slice(fork, line.index);
    if (!moves.length) return;
    if (reverse) moves.reverse();
    const distances = moves.map(({ from, to }) => Math.hypot(to.col - from.col, to.row - from.row));
    const timing = reverse ? rewindSettings(settings) : settings;
    const schedule = replaySchedule({ ...timing, boardFlipReplayMaxMs: 0 }, moves.length, distances);
    for (const [i, { start, end }] of schedule.entries()) {
      const index = reverse ? line.index - i - 1 : fork + i + 1;
      steps.push({ line, index, start: duration + start, end: duration + end });
    }
    duration += schedule.at(-1).end;
  }
  // Finish the return to the fork before allowing overlap on the new line.
  append(from, true);
  append(to, false);
  const limit = settings.boardFlipReplayMaxMs;
  if (limit > 0 && duration > limit) {
    for (const step of steps) {
      step.start = step.start / duration * limit;
      step.end = step.end / duration * limit;
    }
  }
  return steps;
}
