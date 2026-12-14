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
  const edge = (angle, easing) => pose(angle, -tilt, settings.boardFlipPitchDeg, scale, easing);
  const incoming = [edge(-90, curve.back)];
  for (let i = 0; settle && i < settings.boardFlipSwings; i++) {
    const amplitude = wobble * (settings.boardFlipDecayPercent / 100 - 1) ** i;
    const roll = amplitude * settings.boardFlipRollDeg;
    const pulse = 1 + amplitude * settings.boardFlipPulsePercent / 100;
    incoming.push({
      ...pose(4 * amplitude, roll, 0, pulse),
      offset: landing + (1 - landing) * i / settings.boardFlipSwings,
    });
  }
  incoming.push(pose(0, 0, 0, 1));
  return {
    outgoing: { duration: away, frames: [pose(0, 0, 0, 1, curve.out), edge(90)] },
    incoming: { duration: duration - away, frames: incoming },
  };
}

export function animateBoardFlip(face, settings, swap, finish) {
  const { outgoing, incoming } = boardFlipFrames(settings, face.offsetWidth);
  let animation = face.animate(outgoing.frames, { duration: outgoing.duration, fill: "forwards" });
  function cancel() {
    animation.onfinish = null;
    animation.cancel();
    finish();
  }
  animation.onfinish = () => {
    animation.cancel();
    try {
      // Chessground may replace the face when the orientation changes.
      const next = swap();
      animation = next.animate(incoming.frames, { duration: incoming.duration });
      animation.onfinish = cancel;
    } catch (error) {
      cancel();
      throw error;
    }
  };
  return cancel;
}
