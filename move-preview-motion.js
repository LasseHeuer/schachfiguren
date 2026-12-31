(globalThis.LichessFigurensetsWhenAllowed ?? (start => start()))(() => {
  // Both the SVG hover piece and the HTML preview piece move in screen
  // squares relative to their origin. No DOM reads are needed during motion.
  const pauseMs = 90;
  const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");

  function ramp(value, low, high) {
    const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
    return t * t * (3 - 2 * t);
  }

  // Schmitt trigger at field edges. Only hover uses this extra 4% on
  // either side of the border. Clicks and drops still use exact coordinates.
  function holdsSquare(point, previous, blackOrientation, settings) {
    if (!previous || !settings?.movePreviewAnticipationPercent) return false;
    const x = blackOrientation ? 7.5 - previous.col : previous.col + 0.5;
    const y = blackOrientation ? 7.5 - previous.row : previous.row + 0.5;
    return Math.max(Math.abs(point.x - x), Math.abs(point.y - y)) < 0.54;
  }

  function samplePointer(entry, x, y, sourceKey, targetKey, settings, now = performance.now()) {
    const previous = entry.previewPointerMotion;
    const elapsed = previous ? now - previous.time : Infinity;
    const ongoing = elapsed >= 0 && elapsed < pauseMs && previous?.sourceKey === sourceKey;
    const heldKey = ongoing ? previous.heldTargetKey : entry.previewTargetKey ?? targetKey;
    const point = { x, y, time: now };
    const history = ongoing ? previous.history : [];
    // Estimate direction over a short time window, independent of polling rate.
    // Always retain one previous sample even on a slow frame.
    if (ongoing && !elapsed) history.pop();
    while (history.length > 1 && now - history[1].time >= 44) history.shift();
    history.push(point);
    const motion = entry.previewPointerMotion = {
      ...point, sourceKey, history, heldTargetKey: heldKey === targetKey ? targetKey : null,
      vx: 0, vy: 0, follow: false, confidence: 0, since: now, samples: 0, anchor: point
    };
    if (history.length < 2) return;

    // Small hand tremors after a sweep should let the piece come to rest.
    // Once settled, moving inside this field alone cannot wake it up again.
    const anchor = previous.anchor;
    if (Math.hypot(x - anchor.x, y - anchor.y) < 0.065) {
      motion.anchor = anchor;
      if (now - anchor.time >= pauseMs) motion.heldTargetKey = targetKey;
    }

    // Compare the recent direction with the longer trend. A turn larger than
    // normal pointer noise must discard the old velocity immediately.
    let recent = history.at(-2);
    for (let i = history.length - 3; i >= 0 && now - recent.time < 13; i--) recent = history[i];
    const dx = x - recent.x, dy = y - recent.y;
    const distance = Math.hypot(dx, dy);
    const turn = distance > 0.055 && (dx * previous.vx + dy * previous.vy) <
      distance * Math.hypot(previous.vx, previous.vy) * 0.3;
    if (turn) history.splice(0, history.length - 2);
    const base = history[0];
    const span = now - base.time;
    motion.vx = (x - base.x) / span;
    motion.vy = (y - base.y) / span;
    const speed = Math.hypot(motion.vx, motion.vy);
    const anticipation = settings.movePreviewAnticipationPercent / 100;
    if (!anticipation || speed < 0.00015 || turn) return;

    motion.samples = previous.samples + 1;
    motion.since = previous.samples ? previous.since : now;
    const travel = speed * span;
    const recentSpeed = distance / (now - recent.time);
    const braking = ramp(recentSpeed / speed, 0.12, 0.75);
    const sustained = now - motion.since;
    motion.follow = !motion.heldTargetKey && motion.samples >= 2 && travel > 0.065;
    // Following the actual trajectory can start before extrapolation. Reach
    // full prediction only after sustained motion at the configured setting.
    if (motion.follow && motion.samples >= 3) {
      const readiness = ramp(sustained, 0, Math.max(1, (1 - anticipation) * 180));
      motion.confidence = ramp(travel, 0.065, 0.16) * readiness * braking;
    }
  }

  function bezierCoordinate(t, firstControl, secondControl) {
    const inverse = 1 - t;
    return 3 * inverse * inverse * t * firstControl + 3 * inverse * t * t * secondControl + t * t * t;
  }

  function getMovePreviewEasedProgress(progress, settings) {
    if (progress <= 0 || progress >= 1) return Math.max(0, Math.min(1, progress));
    // Use the same configurable curve as the candidate-move animation.
    const [time1, value1, time2, value2] = settings.moveAnimationCurve;
    let low = 0;
    let high = 1;
    for (let iteration = 0; iteration < 12; iteration++) {
      const middle = (low + high) / 2;
      if (bezierCoordinate(middle, time1, time2) < progress) low = middle;
      else high = middle;
    }
    return bezierCoordinate((low + high) / 2, value1 / -90, value2 / -90);
  }

  function trackingTarget(animation, motion, age, anticipation, response, elapsed) {
    const { to, source } = animation;
    if (!motion || motion.heldTargetKey || age >= pauseMs || !anticipation) return to;
    const speed = Math.hypot(motion.vx, motion.vy);
    if (!speed) return to;
    // The spring lags steady movement by about 2 / response. Subtract
    // half a frame because each step already uses the latest pointer.
    const lag = Math.max(0, 2 / response - elapsed / 2);
    const confidence = motion.confidence;
    const lead = Math.min(0.36 / speed, lag * (1 - (1 - anticipation) ** 3) * 1.1)
      * confidence * (1 - ramp(age, Math.max(5, elapsed), Math.max(16, 1.8 * elapsed)));
    const x = motion.x - source.col - 0.5 + motion.vx * lead;
    const y = motion.y - source.row - 0.5 + motion.vy * lead;
    let closest = 0.68;
    let target = to;
    // Either endpoint can be the hovered field. Rank nearby legal segments
    // by distance to the projected pointer and agreement with the heading.
    for (const destination of animation.destinations) {
      const dx = destination.x - to.x;
      const dy = destination.y - to.y;
      const distance = Math.hypot(dx, dy);
      if (!distance || distance > 1.5) continue;
      const alignment = Math.abs(dx * motion.vx + dy * motion.vy) / (distance * speed);
      if (alignment < 0.7) continue;
      const progress = Math.max(0, Math.min(1, ((x - to.x) * dx + (y - to.y) * dy) / (distance * distance)));
      const candidate = { x: to.x + dx * progress, y: to.y + dy * progress };
      const error = Math.hypot(x - candidate.x, y - candidate.y) + (1 - alignment) * 0.3;
      if (error < closest) {
        target = candidate;
        closest = error;
      }
    }
    const weight = (1 - ramp(age, 28, pauseMs)) * (1 - ramp(motion.time - motion.anchor.time, 35, pauseMs));
    return { x: to.x + (target.x - to.x) * weight, y: to.y + (target.y - to.y) * weight };
  }

  function stateAt(entry, now, settings) {
    const animation = entry.previewAnimation;
    if (!animation) return { ...entry.previewTranslation, opacity: entry.previewOpacity };
    if (animation.tracking) {
      const motion = entry.previewPointerMotion;
      const age = motion ? Math.max(0, now - motion.time) : Infinity;
      const anticipation = settings.movePreviewAnticipationPercent / 100;
      const response = 0.052 + anticipation * 0.018;
      const target = trackingTarget(animation, motion, age, anticipation, response, now - animation.lastTime);
      // Exact critically damped step in milliseconds, independent of frame rate.
      const elapsed = Math.max(0, now - animation.lastTime);
      const decay = Math.exp(-response * elapsed);
      const state = { opacity: 1 - (1 - entry.previewOpacity) * decay };
      for (const axis of ["x", "y"]) {
        const offset = entry.previewTranslation[axis] - target[axis];
        const momentum = animation.velocity[axis] + response * offset;
        state[axis] = target[axis] + (offset + momentum * elapsed) * decay;
        state[`v${axis}`] = (animation.velocity[axis] - response * momentum * elapsed) * decay;
      }
      return state;
    }
    const eased = getMovePreviewEasedProgress((now - animation.startedAt) / animation.duration, settings);
    return {
      x: animation.from.x + (animation.to.x - animation.from.x) * eased,
      y: animation.from.y + (animation.to.y - animation.from.y) * eased,
      opacity: animation.from.opacity + (1 - animation.from.opacity) * eased
    };
  }

  function cancel(entry) {
    if (entry.previewAnimationFrame) cancelAnimationFrame(entry.previewAnimationFrame);
    entry.previewAnimationFrame = 0;
    entry.previewAnimation = null;
  }

  function setTarget(entry, source, target, targetKey, destinations, settings, draw) {
    const now = performance.now();
    const to = { x: target.col - source.col, y: target.row - source.row };
    const previous = entry.previewAnimation;
    const changed = entry.previewTargetKey !== targetKey;
    const motion = entry.previewPointerMotion;
    const follow = motion?.follow && now - motion.time < pauseMs;
    const baseDuration = settings.moveAnimationLichessSpeed ? 250 : settings.moveAnimationDuration;
    const animate = settings.enabled && !settings.disableAnimations && baseDuration > 0 && !reducedMotion?.matches;
    // Keep the configured curve for individual hops. During rapid retargets
    // preserve momentum even before the pointer qualifies for lookahead.
    const retargeting = changed && previous && now < previous.startedAt + previous.duration;
    const tracking = settings.movePreviewAnticipationPercent > 0 && Boolean(follow || previous?.tracking || retargeting);
    entry.previewTargetKey = targetKey;

    function paint(state) {
      entry.previewTranslation = state;
      entry.previewOpacity = state.opacity;
      draw(entry, state);
    }

    if (!animate) {
      cancel(entry);
      paint({ ...to, opacity: 1 });
      return;
    }
    if (tracking && previous?.tracking) {
      previous.to = to;
      previous.destinations = destinations;
      return;
    }
    if (!changed && Boolean(previous?.tracking) === tracking && (previous ||
      Math.hypot(entry.previewTranslation.x - to.x, entry.previewTranslation.y - to.y) < 0.005)) return;

    const from = stateAt(entry, now, settings);
    const prior = tracking ? stateAt(entry, now - 1, settings) : null;
    cancel(entry);
    const remaining = Math.hypot(to.x - from.x, to.y - from.y);
    if (!tracking && remaining < 0.005) {
      paint({ ...to, opacity: 1 });
      return;
    }

    const duration = baseDuration * (1 + (settings.moveAnimationTimeDistance ? remaining * settings.moveAnimationDistanceFactor : 0));
    // Include the first sample's wait for this frame. A running animation
    // has already advanced to "now" and must not integrate that time twice.
    const startedAt = !previous && changed && motion ? Math.min(now, Math.max(now - 24, motion.time)) : now;
    const animation = entry.previewAnimation = { from, to, startedAt, duration };
    if (tracking) {
      Object.assign(animation, {
        tracking: true, lastTime: startedAt, source, destinations,
        velocity: { x: from.x - prior.x, y: from.y - prior.y }
      });
      entry.previewTranslation = from;
      entry.previewOpacity = from.opacity;
    }

    function tick(timestamp) {
      const time = Math.max(timestamp, startedAt);
      const current = stateAt(entry, time, settings);
      const settled = animation.tracking
        ? (!entry.previewPointerMotion || entry.previewPointerMotion.heldTargetKey || time - entry.previewPointerMotion.time >= pauseMs)
          && Math.hypot(current.x - animation.to.x, current.y - animation.to.y) < 0.001
          && Math.hypot(current.vx, current.vy) < 0.0001 && current.opacity > 0.999
        : time >= animation.startedAt + duration;
      if (settled) {
        entry.previewAnimation = null;
        entry.previewAnimationFrame = 0;
        paint({ ...animation.to, opacity: 1 });
        return;
      }
      if (animation.tracking) {
        animation.velocity = { x: current.vx, y: current.vy };
        animation.lastTime = time;
      }
      paint(current);
      entry.previewAnimationFrame = requestAnimationFrame(tick);
    }
    animation.tick = tick;
    tick(now);
  }

  // Input and animation have separate frame callbacks. During a sweep the
  // next animation tick may already be queued when a new pointer sample
  // arrives. Let it consume that sample before painting this frame.
  function afterPointer(entry) {
    if (!entry?.previewAnimation?.tracking || !entry.previewAnimationFrame) return;
    cancelAnimationFrame(entry.previewAnimationFrame);
    entry.previewAnimationFrame = requestAnimationFrame(entry.previewAnimation.tick);
  }

  globalThis.LichessMovePreviewMotion = { holdsSquare, samplePointer, setTarget, afterPointer, cancel, stateAt };
});
