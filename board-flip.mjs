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

// Project the nearest edge onto a single flat strip. Coordinates are fractions
// of the board width. The strip is 1/16 of the board before scaling, so CSS
// rounding of subpixel thicknesses cannot shift it away from the outline.
const stripWidth = 1 / 16;

function edgeFrame(side, angle, roll, pitch, size, offset, depth, camera, rim, segments) {
  const rad = Math.PI / 180;
  const sine = Math.abs(Math.sin(angle * rad));
  const cosine = Math.abs(angle) === 90 ? 0 : -side * Math.cos(angle * rad);
  const c = Math.cos(pitch * rad), s = Math.sin(pitch * rad);
  const halfDepth = sine * size * depth / 2;
  const radius = rim.radius || 0;
  function project(end, inset, rise) {
    const u = size * (rim.width / 2 - inset * radius);
    const v = end * size * (rim.height / 2 - rise * radius);
    const z = sine * u;
    const k = 1 / Math.max(.05, 1 - (z * c + v * s) / camera);
    return { x: cosine * u * k, y: (v * c - z * s) * k, half: halfDepth * k };
  }
  if (!radius) {
    const top = project(-1, 0, 0), bottom = project(1, 0, 0);
    const height = bottom.y - top.y;
    const skew = Math.atan2(bottom.x - top.x, height);
    const dx = (top.x + bottom.x) * 50 / stripWidth;
    const dy = (top.y + bottom.y) * 50;
    const scale = 2 * Math.max(top.half, bottom.half) / stripWidth;
    return { transform: `rotate(${roll}deg) translate(${dx}%, ${dy}%) skewX(${skew}rad) scale(${scale}, ${height})`, offset };
  }

  // At the visible tip the projected y coordinate has zero derivative.
  // Solve a*cos(t) + b*sin(t) = r to avoid stepping between arc samples.
  function corner(end) {
    if (!rim.rounded) return [project(end, 0, 1), project(end, 1, 0)];
    const k = sine * size / camera;
    const a = c - k * (rim.width / 2 - radius);
    const b = end * sine * s - k * (rim.height / 2 - radius);
    const r = k * radius;
    const tangent = Math.atan2(b, a) + Math.acos(Math.min(1, r / Math.hypot(a, b)));
    const step = Math.max(0, Math.min(Math.PI / 2, tangent)) / segments;
    const points = [];
    for (let i = 0; i <= segments; i++) {
      points.push(project(end, 1 - Math.cos(step * i), 1 - Math.sin(step * i)));
    }
    return points;
  }
  const points = corner(-1).reverse().concat(corner(1));
  let left = Infinity, right = -Infinity;
  for (const point of points) {
    left = Math.min(left, point.x - point.half);
    right = Math.max(right, point.x + point.half);
  }
  const top = points[0].y, bottom = points.at(-1).y;
  const width = Math.max(1e-8, right - left), height = Math.max(1e-8, bottom - top);
  const dx = (left + right) * 50 / stripWidth;
  const dy = (top + bottom) * 50;
  const percent = value => Math.round(value * 100000) / 1000 + "%";
  const polygon = new Array(2 * points.length);
  points.forEach(({ x, y, half }, i) => {
    const row = " " + percent((y - top) / height);
    polygon[i] = percent((x - half - left) / width) + row;
    polygon[polygon.length - 1 - i] = percent((x + half - left) / width) + row;
  });
  return { transform: `rotate(${roll}deg) translate(${dx}%, ${dy}%) scale(${width / stripWidth}, ${height})`,
    clipPath: "polygon(" + polygon.join(",") + ")", offset };
}

export function boardFlipFrames(settings, width, edgeAngle = 90, rim = { width: 1, height: 1 }) {
  const duration = settings.boardFlipDurationMs;
  const curve = splitFlipCurve(settings.boardFlipCurve);
  const direction = settings.boardFlipReverse ? -1 : 1;
  const wobble = settings.boardFlipWobblePercent / 100;
  const tilt = settings.boardFlipTiltDeg;
  const scale = 1 - settings.boardFlipShrinkPercent / 100;
  const perspective = settings.boardFlipPerspectivePercent
    ? Math.max(1, width) * 112.5 / settings.boardFlipPerspectivePercent : 1000000;
  const depth = (settings.boardFlipThicknessPercent ?? 0) / 100;
  // A clipped edge needs an extra half pixel of overlap for antialiasing.
  const faceDepth = Math.max(0, depth - (rim.radius ? 2 : 1) / Math.max(1, width));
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
  // on small boards. Vertex count must stay fixed throughout the rotation.
  const segments = rim.rounded ? Math.max(2, Math.min(16, Math.ceil(Math.sqrt(1.5 * width * rim.radius)))) : 1;
  const front = [], back = [];
  const mainPose = (angle, offset, edge) => {
    const envelope = Math.sin(Math.PI * Math.abs(angle) / 180);
    const roll = -tilt * envelope, pitch = settings.boardFlipPitchDeg * envelope;
    const size = 1 + (scale - 1) * envelope;
    if (depth) {
      // Retain the direction at zero so the collapsed strip never sweeps
      // across the board on its first or last frame.
      const side = edge === front ? direction : -direction;
      edge.push(edgeFrame(side, angle, roll, pitch, size, offset, depth, perspective / Math.max(1, width), rim, segments));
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
  if (depth && landing < 1) back.push({ ...back.at(-1), offset: 1 });
  return {
    outgoing: { duration: away, frames: outgoing, edge: depth ? { frames: front } : null },
    incoming: { duration: duration - away, frames: incoming, edge: depth ? { frames: back } : null },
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
function playPart(face, part, timing, effects) {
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
  // One uninterrupted strip on the incoming mount survives even when
  // Chessground replaces the outgoing container at the halfway point.
  const duration = outgoing.duration + incoming.duration;
  const cut = outgoing.duration / duration;
  const edge = outgoing.edge && { frames: [
    ...outgoing.edge.frames.map(frame => ({ ...frame, offset: frame.offset * cut })),
    ...incoming.edge.frames.slice(1).map(frame => ({ ...frame, offset: cut + frame.offset * (1 - cut) })),
  ] };
  return geometry.buffer = {
    edge, duration, cut,
    outgoing: { frames: [...outgoing.frames.slice(0, -1), { ...closing, opacity: 1 }, { ...closing, opacity: 0 }] },
    incoming: { frames: [{ ...opening, opacity: 1 }, ...incoming.frames.slice(1, -1),
      { ...incoming.frames.at(-1), opacity: 1 }] },
  };
}

function outlineColors(colors, outgoing, incoming) {
  if (!colors || colors.from === colors.to) return;
  const percent = 100 * incoming.duration / (outgoing.duration + incoming.duration);
  const edge = "color-mix(in oklab, " + colors.from + " " + percent + "%, " + colors.to + ")";
  return [[colors.from, edge], [edge, colors.to]];
}

function animateLine(face, color, duration, start, cleanup) {
  if (!color) return;
  const line = face.classList?.contains("flip-board") ? face : face.querySelector?.(".lfs-self-play-turn-outline");
  if (!line) return;
  const animation = line.animate({ color }, { duration, fill: "both" });
  if (start != null) animation.startTime = start;
  cleanup.push(() => animation.cancel());
}

// The strip is a sibling of the projected board. Its 2D transform and color
// run on the same timeline as the outline, without reading layout per frame.
function animateEdge(face, part, color, start, cleanup) {
  if (!part.edge || !face.parentElement || face.localName === "iframe") return;
  const strip = document.createElement("div");
  strip.className = "lfs-board-edge";
  strip.setAttribute("aria-hidden", "true");
  const width = face.style.width?.endsWith("px") ? face.style.width : "100%";
  const height = face.style.height?.endsWith("px") ? face.style.height : "100%";
  strip.style.cssText = "position:absolute;pointer-events:none;top:0;z-index:21;transform:scaleX(0);" +
    `height:${height};width:calc(${width} * ${stripWidth});left:calc(${width} * ${(1 - stripWidth) / 2})`;
  const line = face.querySelector?.(".lfs-self-play-turn-outline");
  strip.style.backgroundColor = line?.style.color || face.style.color || color?.[0] || "currentColor";
  face.parentElement.append(strip);
  cleanup.push(() => strip.remove());
  const timing = { duration: part.duration, fill: start == null ? "both" : "none" };
  if (start == null) {
    const motion = strip.animate(part.edge.frames, timing);
    cleanup.push(() => motion.cancel());
  } else playPart(strip, part.edge, timing, cleanup).startTime = start;
  if (color && color[0] !== color.at(-1)) {
    const frames = { backgroundColor: color };
    if (part.cut) frames.offset = [0, part.cut, 1];
    const tint = strip.animate(frames, timing);
    if (start != null) tint.startTime = start;
    cleanup.push(() => tint.cancel());
  }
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

// Both faces are ready before the clock starts. Switching at the edge must
// work even when the main thread cannot deliver an animation event there.
export function animateBufferedBoardFlip(first, second, settings, finish, replay = [], { colors, onEdge, width, fade } = {}) {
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
    away = playPart(first, parts.outgoing, { duration: cut, fill: "both" }, cleanup);
  }
  const back = playPart(second, fade ? { frames: parts.incoming.frames } : parts.incoming,
    { delay: cut, duration: incoming.duration, fill: "forwards" }, cleanup);
  const start = document.timeline.currentTime;
  away.startTime = back.startTime = start;
  if (!fade) animateLine(first, blend?.[0], cut, start, cleanup);
  animateLine(second, blend?.[1], incoming.duration, start + cut, cleanup);
  const tint = blend && (fade ? blend[1] : [...blend[0], colors.to]);
  animateEdge(second, fade ? incoming : parts, tint ?? (colors && [colors.to]), fade ? start + cut : start, cleanup);
  let end = back;
  let duration = incoming.duration;
  for (const effect of replay) {
    const animation = new Animation(effect, document.timeline);
    animation.startTime = start + cut;
    cleanup.push(() => animation.cancel());
    const length = effect.getComputedTiming().endTime;
    if (length > duration) {
      end = animation;
      duration = length;
    }
  }
  let stopped = false;
  const cancel = () => {
    if (stopped) return;
    stopped = true;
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
    cancel();
    finish();
  };
  return cancel;
}

export function animateBoardFlip(face, settings, swap, finish, colors = null, fade = false, entering = false) {
  const { outgoing, incoming } = rotationFrames(settings, face.offsetWidth, face);
  const blend = outlineColors(colors, outgoing, incoming);
  const effects = [];
  const highlighted = [];
  const rimCleanup = [];
  function rotate(target, part, fill) {
    const tint = blend?.[part === outgoing ? 0 : 1];
    animateLine(target, tint, part.duration, null, rimCleanup);
    animateEdge(target, part, tint ?? (colors && [colors.to]), null, rimCleanup);
    return target.animate(part.frames, { duration: part.duration, fill });
  }
  function clearEffects() {
    rimCleanup.splice(0).forEach(dispose => dispose());
    effects.splice(0).forEach(effect => effect.cancel());
    highlighted.splice(0).forEach(piece => piece.removeAttribute("data-lfs-finale"));
  }
  let animation = entering ? null : fade
    ? fadeBoard(face, settings, fade, effects, highlighted)
    : rotate(face, outgoing, "forwards");
  let finished = false;
  function cancel() {
    if (finished) return;
    finished = true;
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
      animation = rotate(next, incoming, "both");
      animation.onfinish = cancel;
    } catch (error) {
      cancel();
      throw error;
    }
  }
  if (entering) openFace();
  else animation.onfinish = openFace;
  return cancel;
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
