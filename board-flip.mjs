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

export function boardFlipFrames(settings, width) {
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
    return mainPose(i === 0 ? 0 : i === samples ? 90 : 180 * progress(curve.cut * offset), offset);
  });
  const incoming = Array.from({ length: samples + 1 }, (_, i) => {
    const part = i / samples;
    const angle = i === 0 ? -90 : i === samples ? 0 :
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

export function animateBoardFlip(face, settings, swap, finish, colors = null, fade = false) {
  const { outgoing, incoming } = boardFlipFrames(settings, face.offsetWidth);
  if (colors && colors.from !== colors.to) {
    const total = outgoing.duration + incoming.duration;
    const colorAt = time => `color-mix(in oklab, ${colors.from} ${100 * (1 - time / total)}%, ${colors.to})`;
    for (const frame of outgoing.frames) frame.color = colorAt(frame.offset * outgoing.duration);
    for (const frame of incoming.frames) frame.color = colorAt(outgoing.duration + frame.offset * incoming.duration);
  }
  const effects = [];
  const highlighted = [];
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
  let animation = fade
    ? face.animate([{ opacity: 1 }, { opacity: 0 }], { delay, duration: settings.boardFlipEndFadeMs ?? 700, easing: "ease-in-out", fill: "both" })
    : face.animate(outgoing.frames, { duration: outgoing.duration, fill: "forwards" });
  function cancel() {
    clearEffects();
    animation.onfinish = null;
    animation.cancel();
    finish();
  }
  animation.onfinish = () => {
    const previous = animation;
    try {
      // Chessground may replace the face when the orientation changes.
      clearEffects();
      const next = swap(incoming.duration);
      // The replacement container can be painted before its animation clock
      // starts. Apply the edge-on first frame immediately to avoid a full-size flash.
      animation = next.animate(incoming.frames, { duration: incoming.duration, fill: "both" });
      previous.cancel();
      animation.onfinish = cancel;
    } catch (error) {
      previous.cancel();
      cancel();
      throw error;
    }
  };
  return cancel;
}

// Each ply gets the same time plus its weighted share of the base time.
export function replayTiming(settings, count) {
  const base = replayBoundary(settings, count, settings.boardFlipReplayBaseMs);
  const boundary = i => base(i) + i * settings.boardFlipReplayPlyMs;
  return { duration: settings.boardFlipReplayBaseMs + count * settings.boardFlipReplayPlyMs, boundary };
}

export function replayBoundary(settings, count, duration) {
  const falloff = (settings.boardFlipReplayFalloffPercent ?? 100) / 100;
  return i => duration * (i + falloff * i * (i - 1) / (2 * Math.max(1, count - 1))) /
    (count * (1 + (count > 1 ? falloff / 2 : 0)));
}

// Keep Self Play's relative move lengths. Only the last move has no successor.
export function rewindSchedule(settings, count) {
  const { duration, boundary } = replayTiming(settings, count);
  if (!duration) return Array.from({ length: count }, () => ({ start: 0, end: 0 }));
  const overlap = (settings.previewRewindOverlapPercent ?? 0) / 100;
  const scale = duration / (duration - overlap * boundary(count - 1));
  return Array.from({ length: count }, (_, i) => {
    const start = boundary(i) * (1 - overlap) * scale;
    const end = start + (boundary(i + 1) - boundary(i)) * scale;
    return { start, end: i === count - 1 ? duration : end };
  });
}
