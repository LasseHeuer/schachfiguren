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

export function boardFlipFrames(settings, width, edgeAngle = 90) {
  const duration = settings.boardFlipDurationMs;
  const curve = splitFlipCurve(settings.boardFlipCurve);
  const direction = settings.boardFlipReverse ? -1 : 1;
  const wobble = settings.boardFlipWobblePercent / 100;
  const tilt = settings.boardFlipTiltDeg;
  const scale = 1 - settings.boardFlipShrinkPercent / 100;
  const perspective = settings.boardFlipPerspectivePercent
    ? Math.max(1, width) * 112.5 / settings.boardFlipPerspectivePercent : 1000000;
  const pose = (angle, roll, pitch, size, easing = "ease-in-out") => ({
    transform: `perspective(${perspective}px) rotateZ(${roll}deg) rotateX(${pitch}deg) rotateY(${direction * angle}deg) scale(${size})`,
    easing,
  });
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
  const mainPose = (angle, offset) => {
    const envelope = Math.sin(Math.PI * Math.abs(angle) / 180);
    return { ...pose(angle, -tilt * envelope, settings.boardFlipPitchDeg * envelope,
      1 + (scale - 1) * envelope, "linear"), offset };
  };
  const samples = 32;
  const outgoing = Array.from({ length: samples + 1 }, (_, i) => {
    const offset = i / samples;
    return mainPose(i === 0 ? 0 : i === samples ? edgeAngle : 180 * progress(curve.cut * offset), offset);
  });
  const incoming = Array.from({ length: samples + 1 }, (_, i) => {
    const part = i / samples;
    const angle = i === 0 ? -edgeAngle : i === samples ? 0 :
      180 * progress(curve.cut + (1 - curve.cut) * part) - 180;
    return mainPose(angle, landing * part);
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
  return {
    outgoing: { duration: away, frames: outgoing },
    incoming: { duration: duration - away, frames: incoming },
  };
}

// Keep only the most recent geometry. The browser copies keyframes in animate().
let lastGeometry, lastFrames;
function rotationFrames(settings, width, edgeAngle = 90) {
  const key = JSON.stringify([width, edgeAngle, settings.boardFlipDurationMs, settings.boardFlipCurve,
    settings.boardFlipReverse, settings.boardFlipWobblePercent, settings.boardFlipTiltDeg,
    settings.boardFlipShrinkPercent, settings.boardFlipPerspectivePercent, settings.boardFlipSettlePercent,
    settings.boardFlipPitchDeg, settings.boardFlipSwings, settings.boardFlipWobbleCurve,
    settings.boardFlipDecayPercent, settings.boardFlipRollDeg, settings.boardFlipPulsePercent]);
  if (key !== lastGeometry) {
    lastFrames = boardFlipFrames(settings, width, edgeAngle);
    lastGeometry = key;
  }
  return lastFrames;
}

export function canFlipBoard(face, settings) {
  return Boolean(face?.animate && settings.boardFlipEnabled && !settings.disableAnimations &&
    !document.hidden && !matchMedia("(prefers-reduced-motion: reduce)").matches);
}

function rotateFace(face, part, fill) {
  return face.animate(part.frames, { duration: part.duration, fill });
}

// Both faces are ready before the clock starts. Switching at the edge must
// work even when the main thread cannot deliver an animation event there.
export function animateBufferedBoardFlip(first, second, settings, finish, replay = []) {
  // Keep a narrow edge visible even when a refresh lands exactly at the swap.
  const { outgoing, incoming } = rotationFrames(settings, second.offsetWidth, 89.5);
  const opacity = second.style.opacity;
  second.style.opacity = "0";
  const closing = outgoing.frames.at(-1);
  const opening = incoming.frames[0];
  const away = first.animate([
    ...outgoing.frames.slice(0, -1),
    { ...closing, opacity: 1 },
    { ...closing, opacity: 0 },
  ], { duration: outgoing.duration, fill: "both" });
  const back = second.animate([{ ...opening, opacity: 1 }, ...incoming.frames.slice(1, -1),
    { ...incoming.frames.at(-1), opacity: 1 }],
    { delay: outgoing.duration, duration: incoming.duration, fill: "forwards" });
  const start = document.timeline.currentTime;
  away.startTime = back.startTime = start;
  let end = back;
  let duration = incoming.duration;
  const moves = replay.map(effect => {
    const animation = new Animation(effect, document.timeline);
    animation.startTime = start + outgoing.duration;
    const length = effect.getComputedTiming().endTime;
    if (length > duration) {
      end = animation;
      duration = length;
    }
    return animation;
  });
  const cancel = () => {
    end.onfinish = null;
    away.cancel();
    back.cancel();
    moves.forEach(animation => animation.cancel());
    second.style.opacity = opacity;
  };
  end.onfinish = () => {
    cancel();
    finish();
  };
  return cancel;
}

export function animateBoardFlip(face, settings, swap, finish, colors = null, fade = false, entering = false) {
  const { outgoing, incoming } = rotationFrames(settings, face.offsetWidth);
  const effects = [];
  const highlighted = [];
  function rotate(target, part, fill) {
    // Animate the SVG alone. Inheriting animated color from the container
    // invalidates styles on every piece and square throughout the rotation.
    const outline = colors && colors.from !== colors.to && target.querySelector(".lfs-self-play-turn-outline");
    if (outline) {
      const percent = 100 * incoming.duration / (outgoing.duration + incoming.duration);
      const edge = "color-mix(in oklab, " + colors.from + " " + percent + "%, " + colors.to + ")";
      const color = part === outgoing ? [colors.from, edge] : [edge, colors.to];
      effects.push(outline.animate({ color }, { duration: part.duration, fill }));
    }
    return rotateFace(target, part, fill);
  }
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
  function clearEffects() {
    effects.splice(0).forEach(effect => effect.cancel());
    highlighted.splice(0).forEach(piece => piece.removeAttribute("data-lfs-finale"));
  }
  let animation = entering ? null : fade
    ? face.animate([{ opacity: 1 }, { opacity: 0 }], { delay, duration: settings.boardFlipEndFadeMs ?? 700, easing: "ease-in-out", fill: "both" })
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
