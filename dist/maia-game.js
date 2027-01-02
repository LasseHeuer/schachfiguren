(() => {
  // board-flip.mjs
  function splitFlipCurve([x1, v1, x2, v2]) {
    const y1 = v1 / -90, y2 = v2 / -90;
    let lo = 0, hi = 1;
    for (let i = 0; i < 32; i++) {
      const t2 = (lo + hi) / 2, u = 1 - t2;
      const y3 = t2 * (3 * u * u * y1 + t2 * (3 * u * y2 + t2));
      if (y3 === 0.5) {
        lo = hi = t2;
        break;
      }
      if (y3 < 0.5) lo = t2;
      else hi = t2;
    }
    const t = (lo + hi) / 2;
    function split(a, b) {
      const first = t * a, middle = a + t * (b - a), last = b + t * (1 - b);
      const left = first + t * (middle - first), right = middle + t * (last - middle);
      const cut = left + t * (right - left);
      return [first / cut, left / cut, (right - cut) / (1 - cut), (last - cut) / (1 - cut), cut];
    }
    const x = split(x1, x2), y = split(y1, y2);
    const easing = (i) => "cubic-bezier(" + [x[i], y[i], x[i + 1], y[i + 1]].join(",") + ")";
    return { cut: x[4], out: easing(0), back: easing(2) };
  }
  var stripWidth = 1 / 16;
  function edgeFrame(side, angle, roll, pitch, size, offset, depth, perspective, rim, segments, width) {
    const overlap = 0.8 / width;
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
    function band(top2, bottom2, extendTop = 0, extendBottom = 0) {
      const height = bottom2.y - top2.y + extendBottom + extendTop;
      const rise = bottom2.z - top2.z;
      const length = Math.hypot(height, rise);
      const skew = Math.atan2(bottom2.x - top2.x, length);
      const tilt = Math.atan2(rise, height);
      const dx = (top2.x + bottom2.x) * 50 / stripWidth;
      const dy = (top2.y + bottom2.y + extendBottom - extendTop) * 50;
      const dz = (top2.z + bottom2.z) * width / 2;
      const transform = `perspective(${perspective}px) rotateZ(${roll}deg) translate3d(${dx}%, ${dy}%, ${dz}px) rotateX(${tilt}rad) skewX(${skew}rad) scale(${scale}, ${length})`;
      return { transform, offset };
    }
    if (!radius) return [band(point(-1, 0, 0), point(1, 0, 0))];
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
    for (let i = 1; i < top.length; i++) {
      const seam = Math.max(0, Math.min(overlap, (top[i - 1].y - top[i].y) * 0.35, (bottom[i].y - bottom[i - 1].y) * 0.35));
      bands.push(band(top[i], top[i - 1], 0, seam), band(bottom[i - 1], bottom[i], seam, 0));
    }
    return bands;
  }
  function edgeTracks(rows) {
    if (!rows.length) return null;
    const [spine, ...caps] = rows[0].map((_, i) => ({ frames: rows.map((row) => row[i]) }));
    return { ...spine, caps };
  }
  function boardFlipFrames(settings, width, edgeAngle = 90, rim = { width: 1, height: 1 }) {
    width = Math.max(1, width);
    const duration = settings.boardFlipDurationMs;
    const curve = splitFlipCurve(settings.boardFlipCurve);
    const direction = settings.boardFlipReverse ? -1 : 1;
    const wobble = settings.boardFlipWobblePercent / 100;
    const tilt = settings.boardFlipTiltDeg;
    const scale = 1 - settings.boardFlipShrinkPercent / 100;
    const perspective = settings.boardFlipPerspectivePercent ? width * 112.5 / settings.boardFlipPerspectivePercent : 1e6;
    const depth = (settings.boardFlipThicknessPercent ?? 0) / 100;
    const faceDepth = Math.max(0, depth - (rim.radius ? 2 : 1) / width);
    const pose = (angle, roll, pitch, size, easing = "ease-in-out", shift = 0) => {
      const inset = depth ? "translateX(" + shift + "%) " : "";
      return {
        transform: `perspective(${perspective}px) rotateZ(${roll}deg) ${inset}rotateX(${pitch}deg) rotateY(${direction * angle}deg) scale(${size})`,
        easing
      };
    };
    const settle = wobble ? settings.boardFlipSettlePercent / 100 : 0;
    const away = duration * (1 - settle) * curve.cut;
    const landing = 1 - duration * settle / (duration - away);
    const bezier = (a, b, t) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;
    const progress = (time, control = settings.boardFlipCurve) => {
      const [x1, y1, x2, y2] = control;
      let lo = 0, hi = 1;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if (bezier(x1, x2, mid) < time) lo = mid;
        else hi = mid;
      }
      return bezier(y1 / -90, y2 / -90, (lo + hi) / 2);
    };
    const segments = rim.rounded ? Math.max(2, Math.min(16, Math.ceil(Math.sqrt(0.8 * width * rim.radius)))) : 1;
    const front = [], back = [];
    const mainPose = (angle, offset, edge) => {
      const envelope = Math.sin(Math.PI * Math.abs(angle) / 180);
      const roll = -tilt * envelope, pitch = settings.boardFlipPitchDeg * envelope;
      const size = 1 + (scale - 1) * envelope;
      if (depth) {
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
      const angle = i === 0 ? -edgeAngle : i === samples ? 0 : 180 * progress(curve.cut + (1 - curve.cut) * part) - 180;
      return mainPose(angle, landing * part, back);
    });
    if (settle) {
      const count = settings.boardFlipSwings;
      const wobbleCurve = settings.boardFlipWobbleCurve ?? [0.42, 0, 0.58, -90];
      const amplitude = (i) => i < 0 || i >= count ? 0 : wobble * (settings.boardFlipDecayPercent / 100 - 1) ** i;
      for (let segment = 0; segment <= count; segment++) {
        const start = amplitude(segment - 1), end = amplitude(segment);
        for (let i = 1; i <= 16; i++) {
          const time = i / 16;
          const p = i === 16 ? 1 : progress(time, wobbleCurve);
          const smooth = p * p * (3 - 2 * p);
          const amount = start + (end - start) * smooth;
          incoming.push({
            ...pose(
              4 * amount,
              amount * settings.boardFlipRollDeg,
              0,
              1 + amount * settings.boardFlipPulsePercent / 100,
              "linear"
            ),
            offset: landing + (1 - landing) * (segment + time) / (count + 1)
          });
        }
      }
    }
    if (depth && landing < 1) back.push(back.at(-1).map((frame) => ({ ...frame, offset: 1 })));
    return {
      outgoing: { duration: away, frames: outgoing, edge: edgeTracks(front) },
      incoming: { duration: duration - away, frames: incoming, edge: edgeTracks(back) }
    };
  }
  var lastGeometry;
  var lastFrames;
  function rotationFrames(settings, width, face) {
    const depth = settings.boardFlipThicknessPercent;
    const bounds = depth && face.querySelector?.(".lfs-self-play-turn-outline")?.lfsFlipRim;
    let rim;
    if (bounds && width) {
      rim = {
        width: bounds.width / width,
        height: bounds.height / width,
        radius: (bounds.radius || 0) / width,
        rounded: bounds.rounded
      };
    } else if (depth && width && (face.classList?.contains("flip-board") || face.classList?.contains("maia-board"))) {
      const radius = getComputedStyle(face).borderTopLeftRadius;
      rim = {
        width: 1,
        height: 1,
        rounded: true,
        radius: parseFloat(radius) / (radius.endsWith("%") ? 100 : width)
      };
    }
    const key = JSON.stringify([
      width,
      depth,
      rim,
      settings.boardFlipDurationMs,
      settings.boardFlipCurve,
      settings.boardFlipReverse,
      settings.boardFlipWobblePercent,
      settings.boardFlipTiltDeg,
      settings.boardFlipShrinkPercent,
      settings.boardFlipPerspectivePercent,
      settings.boardFlipSettlePercent,
      settings.boardFlipPitchDeg,
      settings.boardFlipSwings,
      settings.boardFlipWobbleCurve,
      settings.boardFlipDecayPercent,
      settings.boardFlipRollDeg,
      settings.boardFlipPulsePercent
    ]);
    if (key !== lastGeometry) {
      lastFrames = boardFlipFrames(settings, width, depth ? 90 : 89.5, rim);
      lastGeometry = key;
    }
    return lastFrames;
  }
  function canFlipBoard(face, settings) {
    return Boolean(face?.animate && settings.boardFlipEnabled && !settings.disableAnimations && !document.hidden && !matchMedia("(prefers-reduced-motion: reduce)").matches);
  }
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
    const shade = (ink) => "color-mix(in srgb, " + ink + " 82%, black)";
    const targetPaint = from !== to && shade(to);
    layer.style.color = shade(from);
    const timing = part.edge.timing ?? { duration: part.duration, fill: schedule ? "none" : "both" };
    const style = `position:absolute;top:0;height:100%;background-color:currentColor;transform:scaleX(0);width:${stripWidth * 100}%;left:${(1 - stripWidth) * 50}%`;
    cleanup.push(() => {
      layer.remove();
      layer.replaceChildren();
    });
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
      const rank = (p) => p.classList.contains("king") ? p.classList.contains(fade) ? 2 : 1 : 0;
      const diagonal = (p) => {
        const matrix = new DOMMatrixReadOnly(getComputedStyle(p).transform);
        return matrix.m41 + matrix.m42 * 0.83;
      };
      const order = new Map(pieces.map((p) => [p, diagonal(p)]));
      pieces.sort((a, b) => rank(a) - rank(b) || order.get(a) - order.get(b));
      const pulse = settings.defenseHighlightDurationMs ?? 700;
      const strength2 = settings.defenseHighlightWhiteMixPercent ?? 35;
      const mix = globalThis.LichessHighlightLinePreview?.getHighlightMix;
      const highlight = Array.from({ length: 33 }, (_, i) => {
        const amount = mix ? mix(i / 32, 0, strength2, 0) : Math.sin(Math.PI * i / 32) * strength2 / 100;
        return { "--lfs-finale-mix": (100 * amount).toFixed(2) + "%" };
      });
      const stagger = Math.min(115, pulse * 0.32, 1450 / pieces.length);
      let start = 300;
      for (const piece of pieces) {
        const king = rank(piece);
        if (king) start = Math.max(start, delay - Math.min(230, pulse * 0.4));
        piece.setAttribute("data-lfs-finale", "");
        highlighted.push(piece);
        effects.push(piece.animate(highlight, { delay: start, duration: pulse }));
        const duration = king === 2 ? 1650 : 1250;
        const fadeStart = start + pulse + (king === 2 ? 180 : 0);
        effects.push(piece.animate(
          [{ opacity: 1 }, { opacity: 0 }],
          { delay: fadeStart, duration, easing: "ease-in-out", fill: "forwards" }
        ));
        delay = fadeStart + duration;
        start += stagger;
      }
      for (const mark of face.querySelectorAll("cg-board > square, svg.cg-shapes, svg.cg-custom-svgs")) {
        effects.push(mark.animate([{ opacity: 1 }, { opacity: 0 }], { delay: 300, duration: 300, fill: "forwards" }));
      }
    }
    return face.animate(
      [{ opacity: 1 }, { opacity: 0 }],
      { delay, duration: settings.boardFlipEndFadeMs ?? 700, easing: "ease-in-out", fill: "both" }
    );
  }
  var soundSequence = 0;
  function startFlipSound(settings, start, duration, canDefer = false) {
    const patch = settings.boardFlipSound;
    if (!patch || patch.enabled === false || patch.volume === 0 || !globalThis.document?.dispatchEvent) return;
    const reverse = !!settings.boardFlipReverse;
    if (globalThis.LichessFlipSound) return LichessFlipSound.play(patch, start, duration, reverse);
    const id = ++soundSequence;
    const primeId = globalThis.LichessSoundCatalog?.preparedFlipId(patch);
    const active = primeId ? void 0 : { ...patch, variants: void 0 };
    const stop = () => document.dispatchEvent(new CustomEvent("lfs-flip-cancel", { detail: id }));
    function clock(event) {
      if (typeof event.detail !== "string" || event.detail.length > 128) return;
      try {
        const reply = JSON.parse(event.detail);
        if (reply?.id === id && Number.isFinite(reply.start) && reply.start >= start && reply.start <= Math.max(performance.now(), start) + 510) stop.startTime = reply.start;
      } catch {
      }
    }
    document.addEventListener("lfs-flip-clock", clock);
    try {
      const request = new CustomEvent("lfs-flip-sound", {
        cancelable: canDefer,
        detail: JSON.stringify({ id, primeId, patch: active, start, duration, reverse })
      });
      document.dispatchEvent(request);
      if (request.defaultPrevented) return false;
    } finally {
      document.removeEventListener("lfs-flip-clock", clock);
    }
    return stop;
  }
  function animateBoardFlip(face, settings, swap, finish, colors = null, fade = false, entering = false) {
    const { outgoing, incoming } = rotationFrames(settings, face.offsetWidth, face);
    const blend = outlineColors(colors, outgoing, incoming);
    const effects = [];
    const highlighted = [];
    const rimCleanup = [];
    function rotate(target, part, fill, start) {
      const tint = blend?.[part === outgoing ? 0 : 1];
      const schedule = start == null ? null : (motion2) => {
        motion2.startTime = start;
      };
      animateLine(target, tint, part.duration, schedule, rimCleanup);
      animateEdge(target, part, tint ?? (colors && [colors.to]), schedule, rimCleanup);
      const motion = target.animate(part.frames, { duration: part.duration, fill });
      if (start != null) motion.startTime = start;
      return motion;
    }
    function clearEffects() {
      rimCleanup.splice(0).forEach((dispose) => dispose());
      effects.splice(0).forEach((effect) => effect.cancel());
      highlighted.splice(0).forEach((piece) => piece.removeAttribute("data-lfs-finale"));
    }
    let stopSound;
    if (!entering && !fade) {
      stopSound = startFlipSound(settings, globalThis.document?.timeline?.currentTime, outgoing.duration + incoming.duration);
    }
    let animation = entering ? null : fade ? fadeBoard(face, settings, fade, effects, highlighted) : rotate(face, outgoing, "both", stopSound?.startTime);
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
        animation?.cancel();
        animation = null;
        clearEffects();
        const next = swap(incoming.duration);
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

  // clock-intro.mjs
  function halfPath(x, y, radius, rounded, side) {
    const control = rounded ? radius * 0.55228475 : 0;
    const edge = y * side, bend = (y - radius) * side;
    const end = x - radius;
    return `M${-x} 0 L${-x} ${bend} C${-x} ${bend + side * control} ${-end - control} ${edge} ${-end} ${edge} L${end} ${edge} C${end + control} ${edge} ${x} ${bend + side * control} ${x} ${bend} L${x} 0`;
  }
  function createClockIntro(face, settings, orientation, preview = false) {
    const duration = settings.boardFlipClockDurationMs;
    if (!duration || settings.disableAnimations || document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const strength2 = settings.boardFlipClockEasePercent / 100;
    const x = 0.25 + 0.25 * strength2, y = 0.25 * (1 - strength2);
    const easing = `cubic-bezier(${x},${y},${1 - x},${1 - y})`;
    function node(parent, tag, attributes) {
      const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
      parent.append(element);
      return element;
    }
    const svg = node(face, "svg", { class: "lfs-clock-intro", viewBox: "-500 -500 1000 1000", "aria-hidden": "true" });
    svg.style.cssText = "position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:2147483647";
    const color = (side) => preview ? settings[side + "PieceColor"] : `var(--lfs-${side}-piece-color, ${settings[side + "PieceColor"]})`;
    const opponent = orientation === "white" ? "black" : "white";
    const radius = preview ? 106 : 64;
    const scale = radius / 8;
    const details = node(svg, "g", {
      transform: `scale(${scale})`,
      fill: color(orientation),
      stroke: color(orientation),
      "stroke-width": ".65",
      "stroke-linejoin": "round"
    });
    node(details, "circle", { r: 8, fill: "var(--c-bg-box, #262626)", stroke: "none" });
    node(details, "path", {
      d: "M-3 -12H3L2 -10H.9V-8H-.9V-10H-2Z M5 -8L6.5 -9.5L9 -7L7.5 -5.5Z",
      fill: color(opponent),
      stroke: color(opponent)
    });
    node(details, "path", { d: "M-5.8 -.55H-4.3V.55H-5.8Z M-.55 4.3H.55V5.8H-.55Z M4.3 -.55H5.8V.55H4.3Z" });
    const hand = node(details, "path", { d: "M0 -6.2L1.1 .2L0 1.6L-1.1 .2Z" });
    hand.animate({ transform: ["rotate(-50deg)", "rotate(310deg)"] }, { duration: 1050, iterations: Infinity });
    const halves = [-1, 1].map((side) => node(svg, "path", {
      d: halfPath(radius, radius, radius, true, side),
      pathLength: 100,
      fill: "none",
      stroke: color(side < 0 ? opponent : orientation),
      "stroke-width": scale * 2
    }));
    let end;
    function remove() {
      if (end) end.onfinish = end.oncancel = null;
      for (const animation of svg.getAnimations({ subtree: true })) animation.cancel();
      svg.remove();
    }
    return {
      remove,
      expand(live, target, finish) {
        if (live !== face) live.append(svg);
        const {
          halfWidth = 495,
          halfHeight = 495,
          corner = settings.boardRoundPercent * 0.625,
          rounded = true,
          thickness = 10,
          progress = [100, 100]
        } = target ?? {};
        details.animate({ opacity: [1, 0] }, { duration: duration * 0.4, easing: "ease-out", fill: "forwards" });
        halves.forEach((path, i) => {
          const to = halfPath(halfWidth, halfHeight, corner, rounded, i ? 1 : -1);
          end = path.animate([
            { d: `path("${path.getAttribute("d")}")`, strokeWidth: scale * 2, strokeDasharray: "100 100" },
            { d: `path("${to}")`, strokeWidth: thickness, strokeDasharray: progress[i] + " 100" }
          ], { duration, easing, fill: "both" });
        });
        end.onfinish = end.oncancel = () => {
          remove();
          finish();
        };
      }
    };
  }

  // snapshot-shortcut.js
  globalThis.LichessSnapshotShortcut = (currentSession, save) => {
    let pressed;
    const cancel = () => {
      pressed = null;
    };
    const eligible = (event) => !event.isComposing && !event.altKey && !event.metaKey && !event.shiftKey && !event.getModifierState?.("AltGraph") && !event.target?.isContentEditable && !event.target?.closest?.("textarea, select, [role=textbox], input:not([type=button],[type=submit],[type=checkbox],[type=radio],[type=range])");
    window.addEventListener("keydown", (event) => {
      if (event.key !== "Control") return cancel();
      if (event.repeat) return;
      const session = !pressed && eligible(event) && currentSession();
      pressed = session ? { session, code: event.code } : null;
    }, true);
    window.addEventListener("keyup", (event) => {
      const tap = pressed;
      cancel();
      if (!tap || event.key !== "Control" || event.code !== tap.code || !eligible(event) || tap.session !== currentSession()) return;
      save();
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
    window.addEventListener("blur", cancel);
    window.addEventListener("pointerdown", cancel, true);
    window.addEventListener("wheel", cancel, { capture: true, passive: true });
  };

  // node_modules/@badrap/result/dist/mjs/index.mjs
  var _Result = class {
    unwrap(ok, err) {
      const r = this._chain((value) => Result.ok(ok ? ok(value) : value), (error) => err ? Result.ok(err(error)) : Result.err(error));
      if (r.isErr) {
        throw r.error;
      }
      return r.value;
    }
    map(ok, err) {
      return this._chain((value) => Result.ok(ok(value)), (error) => Result.err(err ? err(error) : error));
    }
    chain(ok, err) {
      return this._chain(ok, err !== null && err !== void 0 ? err : ((error) => Result.err(error)));
    }
  };
  var _Ok = class extends _Result {
    constructor(value) {
      super();
      this.value = value;
      this.isOk = true;
      this.isErr = false;
    }
    _chain(ok, _err) {
      return ok(this.value);
    }
  };
  var _Err = class extends _Result {
    constructor(error) {
      super();
      this.error = error;
      this.isOk = false;
      this.isErr = true;
    }
    _chain(_ok, err) {
      return err(this.error);
    }
  };
  var Result;
  (function(Result2) {
    function ok(value) {
      return new _Ok(value);
    }
    Result2.ok = ok;
    function err(error) {
      return new _Err(error || new Error());
    }
    Result2.err = err;
    function all(obj) {
      if (Array.isArray(obj)) {
        const res2 = [];
        for (let i = 0; i < obj.length; i++) {
          const item = obj[i];
          if (item.isErr) {
            return item;
          }
          res2.push(item.value);
        }
        return Result2.ok(res2);
      }
      const res = {};
      const keys = Object.keys(obj);
      for (let i = 0; i < keys.length; i++) {
        const item = obj[keys[i]];
        if (item.isErr) {
          return item;
        }
        res[keys[i]] = item.value;
      }
      return Result2.ok(res);
    }
    Result2.all = all;
  })(Result || (Result = {}));

  // node_modules/chessops/dist/squareSet.js
  var popcnt32 = (n) => {
    n = n - (n >>> 1 & 1431655765);
    n = (n & 858993459) + (n >>> 2 & 858993459);
    return Math.imul(n + (n >>> 4) & 252645135, 16843009) >> 24;
  };
  var bswap32 = (n) => {
    n = n >>> 8 & 16711935 | (n & 16711935) << 8;
    return n >>> 16 & 65535 | (n & 65535) << 16;
  };
  var rbit32 = (n) => {
    n = n >>> 1 & 1431655765 | (n & 1431655765) << 1;
    n = n >>> 2 & 858993459 | (n & 858993459) << 2;
    n = n >>> 4 & 252645135 | (n & 252645135) << 4;
    return bswap32(n);
  };
  var SquareSet = class _SquareSet {
    constructor(lo, hi) {
      this.lo = lo | 0;
      this.hi = hi | 0;
    }
    static fromSquare(square) {
      return square >= 32 ? new _SquareSet(0, 1 << square - 32) : new _SquareSet(1 << square, 0);
    }
    static fromRank(rank) {
      return new _SquareSet(255, 0).shl64(8 * rank);
    }
    static fromFile(file) {
      return new _SquareSet(16843009 << file, 16843009 << file);
    }
    static empty() {
      return new _SquareSet(0, 0);
    }
    static full() {
      return new _SquareSet(4294967295, 4294967295);
    }
    static corners() {
      return new _SquareSet(129, 2164260864);
    }
    static center() {
      return new _SquareSet(402653184, 24);
    }
    static backranks() {
      return new _SquareSet(255, 4278190080);
    }
    static backrank(color) {
      return color === "white" ? new _SquareSet(255, 0) : new _SquareSet(0, 4278190080);
    }
    static lightSquares() {
      return new _SquareSet(1437226410, 1437226410);
    }
    static darkSquares() {
      return new _SquareSet(2857740885, 2857740885);
    }
    complement() {
      return new _SquareSet(~this.lo, ~this.hi);
    }
    xor(other) {
      return new _SquareSet(this.lo ^ other.lo, this.hi ^ other.hi);
    }
    union(other) {
      return new _SquareSet(this.lo | other.lo, this.hi | other.hi);
    }
    intersect(other) {
      return new _SquareSet(this.lo & other.lo, this.hi & other.hi);
    }
    diff(other) {
      return new _SquareSet(this.lo & ~other.lo, this.hi & ~other.hi);
    }
    intersects(other) {
      return this.intersect(other).nonEmpty();
    }
    isDisjoint(other) {
      return this.intersect(other).isEmpty();
    }
    supersetOf(other) {
      return other.diff(this).isEmpty();
    }
    subsetOf(other) {
      return this.diff(other).isEmpty();
    }
    shr64(shift) {
      if (shift >= 64)
        return _SquareSet.empty();
      if (shift >= 32)
        return new _SquareSet(this.hi >>> shift - 32, 0);
      if (shift > 0)
        return new _SquareSet(this.lo >>> shift ^ this.hi << 32 - shift, this.hi >>> shift);
      return this;
    }
    shl64(shift) {
      if (shift >= 64)
        return _SquareSet.empty();
      if (shift >= 32)
        return new _SquareSet(0, this.lo << shift - 32);
      if (shift > 0)
        return new _SquareSet(this.lo << shift, this.hi << shift ^ this.lo >>> 32 - shift);
      return this;
    }
    bswap64() {
      return new _SquareSet(bswap32(this.hi), bswap32(this.lo));
    }
    rbit64() {
      return new _SquareSet(rbit32(this.hi), rbit32(this.lo));
    }
    minus64(other) {
      const lo = this.lo - other.lo;
      const c = (lo & other.lo & 1) + (other.lo >>> 1) + (lo >>> 1) >>> 31;
      return new _SquareSet(lo, this.hi - (other.hi + c));
    }
    equals(other) {
      return this.lo === other.lo && this.hi === other.hi;
    }
    size() {
      return popcnt32(this.lo) + popcnt32(this.hi);
    }
    isEmpty() {
      return this.lo === 0 && this.hi === 0;
    }
    nonEmpty() {
      return this.lo !== 0 || this.hi !== 0;
    }
    has(square) {
      return (square >= 32 ? this.hi & 1 << square - 32 : this.lo & 1 << square) !== 0;
    }
    set(square, on) {
      return on ? this.with(square) : this.without(square);
    }
    with(square) {
      return square >= 32 ? new _SquareSet(this.lo, this.hi | 1 << square - 32) : new _SquareSet(this.lo | 1 << square, this.hi);
    }
    without(square) {
      return square >= 32 ? new _SquareSet(this.lo, this.hi & ~(1 << square - 32)) : new _SquareSet(this.lo & ~(1 << square), this.hi);
    }
    toggle(square) {
      return square >= 32 ? new _SquareSet(this.lo, this.hi ^ 1 << square - 32) : new _SquareSet(this.lo ^ 1 << square, this.hi);
    }
    last() {
      if (this.hi !== 0)
        return 63 - Math.clz32(this.hi);
      if (this.lo !== 0)
        return 31 - Math.clz32(this.lo);
      return;
    }
    first() {
      if (this.lo !== 0)
        return 31 - Math.clz32(this.lo & -this.lo);
      if (this.hi !== 0)
        return 63 - Math.clz32(this.hi & -this.hi);
      return;
    }
    withoutFirst() {
      if (this.lo !== 0)
        return new _SquareSet(this.lo & this.lo - 1, this.hi);
      return new _SquareSet(0, this.hi & this.hi - 1);
    }
    moreThanOne() {
      return this.hi !== 0 && this.lo !== 0 || (this.lo & this.lo - 1) !== 0 || (this.hi & this.hi - 1) !== 0;
    }
    singleSquare() {
      return this.moreThanOne() ? void 0 : this.last();
    }
    *[Symbol.iterator]() {
      let lo = this.lo;
      let hi = this.hi;
      while (lo !== 0) {
        const idx = 31 - Math.clz32(lo & -lo);
        lo ^= 1 << idx;
        yield idx;
      }
      while (hi !== 0) {
        const idx = 31 - Math.clz32(hi & -hi);
        hi ^= 1 << idx;
        yield 32 + idx;
      }
    }
    *reversed() {
      let lo = this.lo;
      let hi = this.hi;
      while (hi !== 0) {
        const idx = 31 - Math.clz32(hi);
        hi ^= 1 << idx;
        yield 32 + idx;
      }
      while (lo !== 0) {
        const idx = 31 - Math.clz32(lo);
        lo ^= 1 << idx;
        yield idx;
      }
    }
  };

  // node_modules/chessops/dist/types.js
  var FILE_NAMES = ["a", "b", "c", "d", "e", "f", "g", "h"];
  var RANK_NAMES = ["1", "2", "3", "4", "5", "6", "7", "8"];
  var COLORS = ["white", "black"];
  var ROLES = ["pawn", "knight", "bishop", "rook", "queen", "king"];
  var CASTLING_SIDES = ["a", "h"];
  var isDrop = (v) => "role" in v;

  // node_modules/chessops/dist/board.js
  var Board = class _Board {
    constructor() {
    }
    static default() {
      const board = new _Board();
      board.reset();
      return board;
    }
    /**
     * Resets all pieces to the default starting position for standard chess.
     */
    reset() {
      this.occupied = new SquareSet(65535, 4294901760);
      this.promoted = SquareSet.empty();
      this.white = new SquareSet(65535, 0);
      this.black = new SquareSet(0, 4294901760);
      this.pawn = new SquareSet(65280, 16711680);
      this.knight = new SquareSet(66, 1107296256);
      this.bishop = new SquareSet(36, 603979776);
      this.rook = new SquareSet(129, 2164260864);
      this.queen = new SquareSet(8, 134217728);
      this.king = new SquareSet(16, 268435456);
    }
    static empty() {
      const board = new _Board();
      board.clear();
      return board;
    }
    clear() {
      this.occupied = SquareSet.empty();
      this.promoted = SquareSet.empty();
      for (const color of COLORS)
        this[color] = SquareSet.empty();
      for (const role of ROLES)
        this[role] = SquareSet.empty();
    }
    clone() {
      const board = new _Board();
      board.occupied = this.occupied;
      board.promoted = this.promoted;
      for (const color of COLORS)
        board[color] = this[color];
      for (const role of ROLES)
        board[role] = this[role];
      return board;
    }
    getColor(square) {
      if (this.white.has(square))
        return "white";
      if (this.black.has(square))
        return "black";
      return;
    }
    getRole(square) {
      for (const role of ROLES) {
        if (this[role].has(square))
          return role;
      }
      return;
    }
    get(square) {
      const color = this.getColor(square);
      if (!color)
        return;
      const role = this.getRole(square);
      const promoted = this.promoted.has(square);
      return { color, role, promoted };
    }
    /**
     * Removes and returns the piece from the given `square`, if any.
     */
    take(square) {
      const piece = this.get(square);
      if (piece) {
        this.occupied = this.occupied.without(square);
        this[piece.color] = this[piece.color].without(square);
        this[piece.role] = this[piece.role].without(square);
        if (piece.promoted)
          this.promoted = this.promoted.without(square);
      }
      return piece;
    }
    /**
     * Put `piece` onto `square`, potentially replacing an existing piece.
     * Returns the existing piece, if any.
     */
    set(square, piece) {
      const old = this.take(square);
      this.occupied = this.occupied.with(square);
      this[piece.color] = this[piece.color].with(square);
      this[piece.role] = this[piece.role].with(square);
      if (piece.promoted)
        this.promoted = this.promoted.with(square);
      return old;
    }
    has(square) {
      return this.occupied.has(square);
    }
    *[Symbol.iterator]() {
      for (const square of this.occupied) {
        yield [square, this.get(square)];
      }
    }
    pieces(color, role) {
      return this[color].intersect(this[role]);
    }
    rooksAndQueens() {
      return this.rook.union(this.queen);
    }
    bishopsAndQueens() {
      return this.bishop.union(this.queen);
    }
    steppers() {
      return this.knight.union(this.pawn).union(this.king);
    }
    sliders() {
      return this.bishop.union(this.rook).union(this.queen);
    }
    /**
     * Finds the unique king of the given `color`, if any.
     */
    kingOf(color) {
      return this.pieces(color, "king").singleSquare();
    }
  };

  // node_modules/chessops/dist/setup.js
  var MaterialSide = class _MaterialSide {
    constructor() {
    }
    static empty() {
      const m = new _MaterialSide();
      for (const role of ROLES)
        m[role] = 0;
      return m;
    }
    static fromBoard(board, color) {
      const m = new _MaterialSide();
      for (const role of ROLES)
        m[role] = board.pieces(color, role).size();
      return m;
    }
    clone() {
      const m = new _MaterialSide();
      for (const role of ROLES)
        m[role] = this[role];
      return m;
    }
    equals(other) {
      return ROLES.every((role) => this[role] === other[role]);
    }
    add(other) {
      const m = new _MaterialSide();
      for (const role of ROLES)
        m[role] = this[role] + other[role];
      return m;
    }
    subtract(other) {
      const m = new _MaterialSide();
      for (const role of ROLES)
        m[role] = this[role] - other[role];
      return m;
    }
    nonEmpty() {
      return ROLES.some((role) => this[role] > 0);
    }
    isEmpty() {
      return !this.nonEmpty();
    }
    hasPawns() {
      return this.pawn > 0;
    }
    hasNonPawns() {
      return this.knight > 0 || this.bishop > 0 || this.rook > 0 || this.queen > 0 || this.king > 0;
    }
    size() {
      return this.pawn + this.knight + this.bishop + this.rook + this.queen + this.king;
    }
  };
  var Material = class _Material {
    constructor(white, black) {
      this.white = white;
      this.black = black;
    }
    static empty() {
      return new _Material(MaterialSide.empty(), MaterialSide.empty());
    }
    static fromBoard(board) {
      return new _Material(MaterialSide.fromBoard(board, "white"), MaterialSide.fromBoard(board, "black"));
    }
    clone() {
      return new _Material(this.white.clone(), this.black.clone());
    }
    equals(other) {
      return this.white.equals(other.white) && this.black.equals(other.black);
    }
    add(other) {
      return new _Material(this.white.add(other.white), this.black.add(other.black));
    }
    subtract(other) {
      return new _Material(this.white.subtract(other.white), this.black.subtract(other.black));
    }
    count(role) {
      return this.white[role] + this.black[role];
    }
    size() {
      return this.white.size() + this.black.size();
    }
    isEmpty() {
      return this.white.isEmpty() && this.black.isEmpty();
    }
    nonEmpty() {
      return !this.isEmpty();
    }
    hasPawns() {
      return this.white.hasPawns() || this.black.hasPawns();
    }
    hasNonPawns() {
      return this.white.hasNonPawns() || this.black.hasNonPawns();
    }
  };
  var RemainingChecks = class _RemainingChecks {
    constructor(white, black) {
      this.white = white;
      this.black = black;
    }
    static default() {
      return new _RemainingChecks(3, 3);
    }
    clone() {
      return new _RemainingChecks(this.white, this.black);
    }
    equals(other) {
      return this.white === other.white && this.black === other.black;
    }
  };

  // node_modules/chessops/dist/util.js
  var defined = (v) => v !== void 0;
  var opposite = (color) => color === "white" ? "black" : "white";
  var squareRank = (square) => square >> 3;
  var squareFile = (square) => square & 7;
  var squareFromCoords = (file, rank) => 0 <= file && file < 8 && 0 <= rank && rank < 8 ? file + 8 * rank : void 0;
  var roleToChar = (role) => {
    switch (role) {
      case "pawn":
        return "p";
      case "knight":
        return "n";
      case "bishop":
        return "b";
      case "rook":
        return "r";
      case "queen":
        return "q";
      case "king":
        return "k";
    }
  };
  function charToRole(ch) {
    switch (ch.toLowerCase()) {
      case "p":
        return "pawn";
      case "n":
        return "knight";
      case "b":
        return "bishop";
      case "r":
        return "rook";
      case "q":
        return "queen";
      case "k":
        return "king";
      default:
        return;
    }
  }
  function parseSquare(str) {
    if (str.length !== 2)
      return;
    return squareFromCoords(str.charCodeAt(0) - "a".charCodeAt(0), str.charCodeAt(1) - "1".charCodeAt(0));
  }
  var makeSquare = (square) => FILE_NAMES[squareFile(square)] + RANK_NAMES[squareRank(square)];
  var parseUci = (str) => {
    if (str[1] === "@" && str.length === 4) {
      const role = charToRole(str[0]);
      const to = parseSquare(str.slice(2));
      if (role && defined(to))
        return { role, to };
    } else if (str.length === 4 || str.length === 5) {
      const from = parseSquare(str.slice(0, 2));
      const to = parseSquare(str.slice(2, 4));
      let promotion;
      if (str.length === 5) {
        promotion = charToRole(str[4]);
        if (!promotion)
          return;
      }
      if (defined(from) && defined(to))
        return { from, to, promotion };
    }
    return;
  };
  var makeUci = (move) => isDrop(move) ? `${roleToChar(move.role).toUpperCase()}@${makeSquare(move.to)}` : makeSquare(move.from) + makeSquare(move.to) + (move.promotion ? roleToChar(move.promotion) : "");
  var kingCastlesTo = (color, side) => color === "white" ? side === "a" ? 2 : 6 : side === "a" ? 58 : 62;
  var rookCastlesTo = (color, side) => color === "white" ? side === "a" ? 3 : 5 : side === "a" ? 59 : 61;

  // node_modules/chessops/dist/fen.js
  var INITIAL_BOARD_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
  var INITIAL_EPD = INITIAL_BOARD_FEN + " w KQkq -";
  var INITIAL_FEN = INITIAL_EPD + " 0 1";
  var EMPTY_BOARD_FEN = "8/8/8/8/8/8/8/8";
  var EMPTY_EPD = EMPTY_BOARD_FEN + " w - -";
  var EMPTY_FEN = EMPTY_EPD + " 0 1";
  var InvalidFen;
  (function(InvalidFen2) {
    InvalidFen2["Fen"] = "ERR_FEN";
    InvalidFen2["Board"] = "ERR_BOARD";
    InvalidFen2["Pockets"] = "ERR_POCKETS";
    InvalidFen2["Turn"] = "ERR_TURN";
    InvalidFen2["Castling"] = "ERR_CASTLING";
    InvalidFen2["EpSquare"] = "ERR_EP_SQUARE";
    InvalidFen2["RemainingChecks"] = "ERR_REMAINING_CHECKS";
    InvalidFen2["Halfmoves"] = "ERR_HALFMOVES";
    InvalidFen2["Fullmoves"] = "ERR_FULLMOVES";
  })(InvalidFen || (InvalidFen = {}));
  var FenError = class extends Error {
  };
  var nthIndexOf = (haystack, needle, n) => {
    let index = haystack.indexOf(needle);
    while (n-- > 0) {
      if (index === -1)
        break;
      index = haystack.indexOf(needle, index + needle.length);
    }
    return index;
  };
  var parseSmallUint = (str) => /^\d{1,4}$/.test(str) ? parseInt(str, 10) : void 0;
  var charToPiece = (ch) => {
    const role = charToRole(ch);
    return role && { role, color: ch.toLowerCase() === ch ? "black" : "white" };
  };
  var parseBoardFen = (boardPart) => {
    const board = Board.empty();
    let rank = 7;
    let file = 0;
    for (let i = 0; i < boardPart.length; i++) {
      const c = boardPart[i];
      if (c === "/" && file === 8) {
        file = 0;
        rank--;
      } else {
        const step = parseInt(c, 10);
        if (step > 0)
          file += step;
        else {
          if (file >= 8 || rank < 0)
            return Result.err(new FenError(InvalidFen.Board));
          const square = file + rank * 8;
          const piece = charToPiece(c);
          if (!piece)
            return Result.err(new FenError(InvalidFen.Board));
          if (boardPart[i + 1] === "~") {
            piece.promoted = true;
            i++;
          }
          board.set(square, piece);
          file++;
        }
      }
    }
    if (rank !== 0 || file !== 8)
      return Result.err(new FenError(InvalidFen.Board));
    return Result.ok(board);
  };
  var parsePockets = (pocketPart) => {
    if (pocketPart.length > 64)
      return Result.err(new FenError(InvalidFen.Pockets));
    const pockets = Material.empty();
    for (const c of pocketPart) {
      const piece = charToPiece(c);
      if (!piece)
        return Result.err(new FenError(InvalidFen.Pockets));
      pockets[piece.color][piece.role]++;
    }
    return Result.ok(pockets);
  };
  var parseCastlingFen = (board, castlingPart) => {
    let castlingRights = SquareSet.empty();
    if (castlingPart === "-")
      return Result.ok(castlingRights);
    for (const c of castlingPart) {
      const lower = c.toLowerCase();
      const color = c === lower ? "black" : "white";
      const rank = color === "white" ? 0 : 7;
      if ("a" <= lower && lower <= "h") {
        castlingRights = castlingRights.with(squareFromCoords(lower.charCodeAt(0) - "a".charCodeAt(0), rank));
      } else if (lower === "k" || lower === "q") {
        const rooksAndKings = board[color].intersect(SquareSet.backrank(color)).intersect(board.rook.union(board.king));
        const candidate = lower === "k" ? rooksAndKings.last() : rooksAndKings.first();
        castlingRights = castlingRights.with(defined(candidate) && board.rook.has(candidate) ? candidate : squareFromCoords(lower === "k" ? 7 : 0, rank));
      } else
        return Result.err(new FenError(InvalidFen.Castling));
    }
    if (COLORS.some((color) => SquareSet.backrank(color).intersect(castlingRights).size() > 2)) {
      return Result.err(new FenError(InvalidFen.Castling));
    }
    return Result.ok(castlingRights);
  };
  var parseRemainingChecks = (part) => {
    const parts = part.split("+");
    if (parts.length === 3 && parts[0] === "") {
      const white = parseSmallUint(parts[1]);
      const black = parseSmallUint(parts[2]);
      if (!defined(white) || white > 3 || !defined(black) || black > 3) {
        return Result.err(new FenError(InvalidFen.RemainingChecks));
      }
      return Result.ok(new RemainingChecks(3 - white, 3 - black));
    } else if (parts.length === 2) {
      const white = parseSmallUint(parts[0]);
      const black = parseSmallUint(parts[1]);
      if (!defined(white) || white > 3 || !defined(black) || black > 3) {
        return Result.err(new FenError(InvalidFen.RemainingChecks));
      }
      return Result.ok(new RemainingChecks(white, black));
    } else
      return Result.err(new FenError(InvalidFen.RemainingChecks));
  };
  var parseFen = (fen) => {
    const parts = fen.split(/[\s_]+/);
    const boardPart = parts.shift();
    let board;
    let pockets = Result.ok(void 0);
    if (boardPart.endsWith("]")) {
      const pocketStart = boardPart.indexOf("[");
      if (pocketStart === -1)
        return Result.err(new FenError(InvalidFen.Fen));
      board = parseBoardFen(boardPart.slice(0, pocketStart));
      pockets = parsePockets(boardPart.slice(pocketStart + 1, -1));
    } else {
      const pocketStart = nthIndexOf(boardPart, "/", 7);
      if (pocketStart === -1)
        board = parseBoardFen(boardPart);
      else {
        board = parseBoardFen(boardPart.slice(0, pocketStart));
        pockets = parsePockets(boardPart.slice(pocketStart + 1));
      }
    }
    let turn;
    const turnPart = parts.shift();
    if (!defined(turnPart) || turnPart === "w")
      turn = "white";
    else if (turnPart === "b")
      turn = "black";
    else
      return Result.err(new FenError(InvalidFen.Turn));
    return board.chain((board2) => {
      const castlingPart = parts.shift();
      const castlingRights = defined(castlingPart) ? parseCastlingFen(board2, castlingPart) : Result.ok(SquareSet.empty());
      const epPart = parts.shift();
      let epSquare;
      if (defined(epPart) && epPart !== "-") {
        epSquare = parseSquare(epPart);
        if (!defined(epSquare))
          return Result.err(new FenError(InvalidFen.EpSquare));
      }
      let halfmovePart = parts.shift();
      let earlyRemainingChecks;
      if (defined(halfmovePart) && halfmovePart.includes("+")) {
        earlyRemainingChecks = parseRemainingChecks(halfmovePart);
        halfmovePart = parts.shift();
      }
      const halfmoves = defined(halfmovePart) ? parseSmallUint(halfmovePart) : 0;
      if (!defined(halfmoves))
        return Result.err(new FenError(InvalidFen.Halfmoves));
      const fullmovesPart = parts.shift();
      const fullmoves = defined(fullmovesPart) ? parseSmallUint(fullmovesPart) : 1;
      if (!defined(fullmoves))
        return Result.err(new FenError(InvalidFen.Fullmoves));
      const remainingChecksPart = parts.shift();
      let remainingChecks = Result.ok(void 0);
      if (defined(remainingChecksPart)) {
        if (defined(earlyRemainingChecks))
          return Result.err(new FenError(InvalidFen.RemainingChecks));
        remainingChecks = parseRemainingChecks(remainingChecksPart);
      } else if (defined(earlyRemainingChecks)) {
        remainingChecks = earlyRemainingChecks;
      }
      if (parts.length > 0)
        return Result.err(new FenError(InvalidFen.Fen));
      return pockets.chain((pockets2) => castlingRights.chain((castlingRights2) => remainingChecks.map((remainingChecks2) => {
        return {
          board: board2,
          pockets: pockets2,
          turn,
          castlingRights: castlingRights2,
          remainingChecks: remainingChecks2,
          epSquare,
          halfmoves,
          fullmoves: Math.max(1, fullmoves)
        };
      })));
    });
  };
  var makePiece = (piece) => {
    let r = roleToChar(piece.role);
    if (piece.color === "white")
      r = r.toUpperCase();
    if (piece.promoted)
      r += "~";
    return r;
  };
  var makeBoardFen = (board) => {
    let fen = "";
    let empty = 0;
    for (let rank = 7; rank >= 0; rank--) {
      for (let file = 0; file < 8; file++) {
        const square = file + rank * 8;
        const piece = board.get(square);
        if (!piece)
          empty++;
        else {
          if (empty > 0) {
            fen += empty;
            empty = 0;
          }
          fen += makePiece(piece);
        }
        if (file === 7) {
          if (empty > 0) {
            fen += empty;
            empty = 0;
          }
          if (rank !== 0)
            fen += "/";
        }
      }
    }
    return fen;
  };
  var makePocket = (material) => ROLES.map((role) => roleToChar(role).repeat(material[role])).join("");
  var makePockets = (pocket) => makePocket(pocket.white).toUpperCase() + makePocket(pocket.black);
  var makeCastlingFen = (board, castlingRights) => {
    let fen = "";
    for (const color of COLORS) {
      const backrank = SquareSet.backrank(color);
      let king = board.kingOf(color);
      if (defined(king) && !backrank.has(king))
        king = void 0;
      const candidates = board.pieces(color, "rook").intersect(backrank);
      for (const rook of castlingRights.intersect(backrank).reversed()) {
        if (rook === candidates.first() && defined(king) && rook < king) {
          fen += color === "white" ? "Q" : "q";
        } else if (rook === candidates.last() && defined(king) && king < rook) {
          fen += color === "white" ? "K" : "k";
        } else {
          const file = FILE_NAMES[squareFile(rook)];
          fen += color === "white" ? file.toUpperCase() : file;
        }
      }
    }
    return fen || "-";
  };
  var makeRemainingChecks = (checks) => `${checks.white}+${checks.black}`;
  var makeFen = (setup, opts) => [
    makeBoardFen(setup.board) + (setup.pockets ? `[${makePockets(setup.pockets)}]` : ""),
    setup.turn[0],
    makeCastlingFen(setup.board, setup.castlingRights),
    defined(setup.epSquare) ? makeSquare(setup.epSquare) : "-",
    ...setup.remainingChecks ? [makeRemainingChecks(setup.remainingChecks)] : [],
    ...(opts === null || opts === void 0 ? void 0 : opts.epd) ? [] : [Math.max(0, Math.min(setup.halfmoves, 9999)), Math.max(1, Math.min(setup.fullmoves, 9999))]
  ].join(" ");

  // lc0-game-models.mjs
  var LC0_MODELS = {
    "11258-96x8-se": "Pr\xE4zise Taktik, solides Positionsspiel \xB7 ca. 2150\u20132250 Elo",
    "evilgyal-6": "Chaotisch, gambitfreudig \xB7 ca. 1700\u20131800 Elo",
    "mean-girl-8": "Aggressiv, ungew\xF6hnliche Opfer \xB7 ca. 1200\u20131400 Elo",
    "tiny-gyal": "Anf\xE4ngerfreundlich, macht viele Fehler \xB7 ca. 800\u20131000 Elo",
    "t70-703810": "Klassisches Leela-Selbstspiel \xB7 ca. 2200\u20132350 Elo",
    t42850: "Strategisch, tiefes Positionsspiel \xB7 ca. 2525\u20132581 STS",
    "t71-frc": "Fischer Random \xB7 ca. 2500 Elo"
  };

  // lc0-game.mjs
  var ODDS_ROLES = { queen: ["Dame", 1], rook: ["Turm", 2], knight: ["Springer", 2], bishop: ["L\xE4ufer", 2], pawn: ["Bauer", 8] };
  function applyFigureOdds(fen, color, odds) {
    const setup = parseFen(fen).unwrap();
    for (const [role, [, max]] of Object.entries(ODDS_ROLES)) {
      const count = Math.max(0, Math.min(max, Math.trunc(Number(odds[role])) || 0));
      const squares = [...setup.board.pieces(color, role)];
      if (color === "white") squares.reverse();
      for (const square of squares.slice(0, count)) {
        setup.board.take(square);
        setup.castlingRights = setup.castlingRights.without(square);
      }
    }
    return makeFen(setup);
  }

  // figure-odds.mjs
  function renderFigureOdds(container, odds, playerColor, pieceSettings2, pieceAssetUrl2, onChange) {
    container.replaceChildren();
    for (const [role, [label, max]] of Object.entries(ODDS_ROLES)) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button button-metal";
      const count = Number(odds[role]) || 0;
      const icon = document.createElement("span");
      icon.className = "lc0-odds-piece";
      icon.setAttribute("aria-hidden", "true");
      const active = count > 0;
      const botColor = playerColor === "black" ? "white" : "black";
      const color = active && playerColor !== "random" ? playerColor : botColor;
      button.setAttribute("aria-pressed", String(active));
      icon.style.maskImage = 'url("' + pieceAssetUrl2(color, role) + '")';
      if (playerColor !== "random") {
        const pieceColor = pieceSettings2[color + "PieceColor"];
        if (pieceColor) button.style.setProperty("--lc0-odds-color", pieceColor);
      }
      const value = document.createElement("span");
      value.textContent = "\u2212" + count;
      button.title = label;
      button.append(icon, value);
      button.setAttribute("aria-label", label + ": " + count + " fehlen. Zum \xC4ndern dr\xFCcken.");
      button.addEventListener("click", () => {
        onChange({ ...odds, [role]: (count + 1) % (max + 1) });
        container.children[[...Object.keys(ODDS_ROLES)].indexOf(role)]?.focus();
      });
      container.append(button);
    }
  }

  // node_modules/chessops/dist/attacks.js
  var computeRange = (square, deltas) => {
    let range = SquareSet.empty();
    for (const delta of deltas) {
      const sq = square + delta;
      if (0 <= sq && sq < 64 && Math.abs(squareFile(square) - squareFile(sq)) <= 2) {
        range = range.with(sq);
      }
    }
    return range;
  };
  var tabulate = (f) => {
    const table = [];
    for (let square = 0; square < 64; square++)
      table[square] = f(square);
    return table;
  };
  var KING_ATTACKS = tabulate((sq) => computeRange(sq, [-9, -8, -7, -1, 1, 7, 8, 9]));
  var KNIGHT_ATTACKS = tabulate((sq) => computeRange(sq, [-17, -15, -10, -6, 6, 10, 15, 17]));
  var PAWN_ATTACKS = {
    white: tabulate((sq) => computeRange(sq, [7, 9])),
    black: tabulate((sq) => computeRange(sq, [-7, -9]))
  };
  var kingAttacks = (square) => KING_ATTACKS[square];
  var knightAttacks = (square) => KNIGHT_ATTACKS[square];
  var pawnAttacks = (color, square) => PAWN_ATTACKS[color][square];
  var FILE_RANGE = tabulate((sq) => SquareSet.fromFile(squareFile(sq)).without(sq));
  var RANK_RANGE = tabulate((sq) => SquareSet.fromRank(squareRank(sq)).without(sq));
  var DIAG_RANGE = tabulate((sq) => {
    const diag = new SquareSet(134480385, 2151686160);
    const shift = 8 * (squareRank(sq) - squareFile(sq));
    return (shift >= 0 ? diag.shl64(shift) : diag.shr64(-shift)).without(sq);
  });
  var ANTI_DIAG_RANGE = tabulate((sq) => {
    const diag = new SquareSet(270549120, 16909320);
    const shift = 8 * (squareRank(sq) + squareFile(sq) - 7);
    return (shift >= 0 ? diag.shl64(shift) : diag.shr64(-shift)).without(sq);
  });
  var hyperbola = (sq, range, occupied) => {
    const o = range.intersect(occupied);
    const fwd = o.minus64(SquareSet.fromSquare(sq));
    const rev = o.bswap64().minus64(SquareSet.fromSquare(56 ^ sq));
    return fwd.xor(rev.bswap64()).intersect(range);
  };
  var rankAttacks = (sq, occupied) => {
    const range = RANK_RANGE[sq];
    const o = range.intersect(occupied);
    const fwd = o.minus64(SquareSet.fromSquare(sq));
    const rev = o.rbit64().minus64(SquareSet.fromSquare(63 - sq));
    return fwd.xor(rev.rbit64()).intersect(range);
  };
  var bishopAttacks = (square, occupied) => {
    return hyperbola(square, DIAG_RANGE[square], occupied).xor(hyperbola(square, ANTI_DIAG_RANGE[square], occupied));
  };
  var rookAttacks = (square, occupied) => hyperbola(square, FILE_RANGE[square], occupied).xor(rankAttacks(square, occupied));
  var queenAttacks = (square, occupied) => bishopAttacks(square, occupied).xor(rookAttacks(square, occupied));
  var attacks = (piece, square, occupied) => {
    switch (piece.role) {
      case "pawn":
        return pawnAttacks(piece.color, square);
      case "knight":
        return knightAttacks(square);
      case "bishop":
        return bishopAttacks(square, occupied);
      case "rook":
        return rookAttacks(square, occupied);
      case "queen":
        return queenAttacks(square, occupied);
      case "king":
        return kingAttacks(square);
    }
  };
  var ray = (a, b) => {
    const other = SquareSet.fromSquare(b);
    if (RANK_RANGE[a].intersects(other))
      return RANK_RANGE[a].with(a);
    if (ANTI_DIAG_RANGE[a].intersects(other))
      return ANTI_DIAG_RANGE[a].with(a);
    if (DIAG_RANGE[a].intersects(other))
      return DIAG_RANGE[a].with(a);
    if (FILE_RANGE[a].intersects(other))
      return FILE_RANGE[a].with(a);
    return SquareSet.empty();
  };
  var between = (a, b) => ray(a, b).intersect(SquareSet.full().shl64(a).xor(SquareSet.full().shl64(b))).withoutFirst();

  // node_modules/chessops/dist/chess.js
  var IllegalSetup;
  (function(IllegalSetup2) {
    IllegalSetup2["Empty"] = "ERR_EMPTY";
    IllegalSetup2["OppositeCheck"] = "ERR_OPPOSITE_CHECK";
    IllegalSetup2["PawnsOnBackrank"] = "ERR_PAWNS_ON_BACKRANK";
    IllegalSetup2["Kings"] = "ERR_KINGS";
    IllegalSetup2["Variant"] = "ERR_VARIANT";
  })(IllegalSetup || (IllegalSetup = {}));
  var PositionError = class extends Error {
  };
  var attacksTo = (square, attacker, board, occupied) => board[attacker].intersect(rookAttacks(square, occupied).intersect(board.rooksAndQueens()).union(bishopAttacks(square, occupied).intersect(board.bishopsAndQueens())).union(knightAttacks(square).intersect(board.knight)).union(kingAttacks(square).intersect(board.king)).union(pawnAttacks(opposite(attacker), square).intersect(board.pawn)));
  var Castles = class _Castles {
    constructor() {
    }
    static default() {
      const castles = new _Castles();
      castles.castlingRights = SquareSet.corners();
      castles.rook = {
        white: { a: 0, h: 7 },
        black: { a: 56, h: 63 }
      };
      castles.path = {
        white: { a: new SquareSet(14, 0), h: new SquareSet(96, 0) },
        black: { a: new SquareSet(0, 234881024), h: new SquareSet(0, 1610612736) }
      };
      return castles;
    }
    static empty() {
      const castles = new _Castles();
      castles.castlingRights = SquareSet.empty();
      castles.rook = {
        white: { a: void 0, h: void 0 },
        black: { a: void 0, h: void 0 }
      };
      castles.path = {
        white: { a: SquareSet.empty(), h: SquareSet.empty() },
        black: { a: SquareSet.empty(), h: SquareSet.empty() }
      };
      return castles;
    }
    clone() {
      const castles = new _Castles();
      castles.castlingRights = this.castlingRights;
      castles.rook = {
        white: { a: this.rook.white.a, h: this.rook.white.h },
        black: { a: this.rook.black.a, h: this.rook.black.h }
      };
      castles.path = {
        white: { a: this.path.white.a, h: this.path.white.h },
        black: { a: this.path.black.a, h: this.path.black.h }
      };
      return castles;
    }
    add(color, side, king, rook) {
      const kingTo = kingCastlesTo(color, side);
      const rookTo = rookCastlesTo(color, side);
      this.castlingRights = this.castlingRights.with(rook);
      this.rook[color][side] = rook;
      this.path[color][side] = between(rook, rookTo).with(rookTo).union(between(king, kingTo).with(kingTo)).without(king).without(rook);
    }
    static fromSetup(setup) {
      const castles = _Castles.empty();
      const rooks = setup.castlingRights.intersect(setup.board.rook);
      for (const color of COLORS) {
        const backrank = SquareSet.backrank(color);
        const king = setup.board.kingOf(color);
        if (!defined(king) || !backrank.has(king))
          continue;
        const side = rooks.intersect(setup.board[color]).intersect(backrank);
        const aSide = side.first();
        if (defined(aSide) && aSide < king)
          castles.add(color, "a", king, aSide);
        const hSide = side.last();
        if (defined(hSide) && king < hSide)
          castles.add(color, "h", king, hSide);
      }
      return castles;
    }
    discardRook(square) {
      if (this.castlingRights.has(square)) {
        this.castlingRights = this.castlingRights.without(square);
        for (const color of COLORS) {
          for (const side of CASTLING_SIDES) {
            if (this.rook[color][side] === square)
              this.rook[color][side] = void 0;
          }
        }
      }
    }
    discardColor(color) {
      this.castlingRights = this.castlingRights.diff(SquareSet.backrank(color));
      this.rook[color].a = void 0;
      this.rook[color].h = void 0;
    }
  };
  var Position = class {
    constructor(rules) {
      this.rules = rules;
    }
    reset() {
      this.board = Board.default();
      this.pockets = void 0;
      this.turn = "white";
      this.castles = Castles.default();
      this.epSquare = void 0;
      this.remainingChecks = void 0;
      this.halfmoves = 0;
      this.fullmoves = 1;
    }
    setupUnchecked(setup) {
      this.board = setup.board.clone();
      this.board.promoted = SquareSet.empty();
      this.pockets = void 0;
      this.turn = setup.turn;
      this.castles = Castles.fromSetup(setup);
      this.epSquare = validEpSquare(this, setup.epSquare);
      this.remainingChecks = void 0;
      this.halfmoves = setup.halfmoves;
      this.fullmoves = setup.fullmoves;
    }
    // When subclassing overwrite at least:
    //
    // - static default()
    // - static fromSetup()
    // - static clone()
    //
    // - dests()
    // - isVariantEnd()
    // - variantOutcome()
    // - hasInsufficientMaterial()
    // - isStandardMaterial()
    kingAttackers(square, attacker, occupied) {
      return attacksTo(square, attacker, this.board, occupied);
    }
    playCaptureAt(square, captured) {
      this.halfmoves = 0;
      if (captured.role === "rook")
        this.castles.discardRook(square);
      if (this.pockets)
        this.pockets[opposite(captured.color)][captured.promoted ? "pawn" : captured.role]++;
    }
    ctx() {
      const variantEnd = this.isVariantEnd();
      const king = this.board.kingOf(this.turn);
      if (!defined(king)) {
        return { king, blockers: SquareSet.empty(), checkers: SquareSet.empty(), variantEnd, mustCapture: false };
      }
      const snipers = rookAttacks(king, SquareSet.empty()).intersect(this.board.rooksAndQueens()).union(bishopAttacks(king, SquareSet.empty()).intersect(this.board.bishopsAndQueens())).intersect(this.board[opposite(this.turn)]);
      let blockers = SquareSet.empty();
      for (const sniper of snipers) {
        const b = between(king, sniper).intersect(this.board.occupied);
        if (!b.moreThanOne())
          blockers = blockers.union(b);
      }
      const checkers = this.kingAttackers(king, opposite(this.turn), this.board.occupied);
      return {
        king,
        blockers,
        checkers,
        variantEnd,
        mustCapture: false
      };
    }
    clone() {
      var _a, _b;
      const pos = new this.constructor();
      pos.board = this.board.clone();
      pos.pockets = (_a = this.pockets) === null || _a === void 0 ? void 0 : _a.clone();
      pos.turn = this.turn;
      pos.castles = this.castles.clone();
      pos.epSquare = this.epSquare;
      pos.remainingChecks = (_b = this.remainingChecks) === null || _b === void 0 ? void 0 : _b.clone();
      pos.halfmoves = this.halfmoves;
      pos.fullmoves = this.fullmoves;
      return pos;
    }
    validate() {
      if (this.board.occupied.isEmpty())
        return Result.err(new PositionError(IllegalSetup.Empty));
      if (this.board.king.size() !== 2)
        return Result.err(new PositionError(IllegalSetup.Kings));
      if (!defined(this.board.kingOf(this.turn)))
        return Result.err(new PositionError(IllegalSetup.Kings));
      const otherKing = this.board.kingOf(opposite(this.turn));
      if (!defined(otherKing))
        return Result.err(new PositionError(IllegalSetup.Kings));
      if (this.kingAttackers(otherKing, this.turn, this.board.occupied).nonEmpty()) {
        return Result.err(new PositionError(IllegalSetup.OppositeCheck));
      }
      if (SquareSet.backranks().intersects(this.board.pawn)) {
        return Result.err(new PositionError(IllegalSetup.PawnsOnBackrank));
      }
      return Result.ok(void 0);
    }
    dropDests(_ctx) {
      return SquareSet.empty();
    }
    dests(square, ctx) {
      ctx = ctx || this.ctx();
      if (ctx.variantEnd)
        return SquareSet.empty();
      const piece = this.board.get(square);
      if (!piece || piece.color !== this.turn)
        return SquareSet.empty();
      let pseudo, legal;
      if (piece.role === "pawn") {
        pseudo = pawnAttacks(this.turn, square).intersect(this.board[opposite(this.turn)]);
        const delta = this.turn === "white" ? 8 : -8;
        const step = square + delta;
        if (0 <= step && step < 64 && !this.board.occupied.has(step)) {
          pseudo = pseudo.with(step);
          const canDoubleStep = this.turn === "white" ? square < 16 : square >= 64 - 16;
          const doubleStep = step + delta;
          if (canDoubleStep && !this.board.occupied.has(doubleStep)) {
            pseudo = pseudo.with(doubleStep);
          }
        }
        if (defined(this.epSquare) && canCaptureEp(this, square, ctx)) {
          legal = SquareSet.fromSquare(this.epSquare);
        }
      } else if (piece.role === "bishop")
        pseudo = bishopAttacks(square, this.board.occupied);
      else if (piece.role === "knight")
        pseudo = knightAttacks(square);
      else if (piece.role === "rook")
        pseudo = rookAttacks(square, this.board.occupied);
      else if (piece.role === "queen")
        pseudo = queenAttacks(square, this.board.occupied);
      else
        pseudo = kingAttacks(square);
      pseudo = pseudo.diff(this.board[this.turn]);
      if (defined(ctx.king)) {
        if (piece.role === "king") {
          const occ = this.board.occupied.without(square);
          for (const to of pseudo) {
            if (this.kingAttackers(to, opposite(this.turn), occ).nonEmpty())
              pseudo = pseudo.without(to);
          }
          return pseudo.union(castlingDest(this, "a", ctx)).union(castlingDest(this, "h", ctx));
        }
        if (ctx.checkers.nonEmpty()) {
          const checker = ctx.checkers.singleSquare();
          if (!defined(checker))
            return SquareSet.empty();
          pseudo = pseudo.intersect(between(checker, ctx.king).with(checker));
        }
        if (ctx.blockers.has(square))
          pseudo = pseudo.intersect(ray(square, ctx.king));
      }
      if (legal)
        pseudo = pseudo.union(legal);
      return pseudo;
    }
    isVariantEnd() {
      return false;
    }
    variantOutcome(_ctx) {
      return;
    }
    hasInsufficientMaterial(color) {
      if (this.board[color].intersect(this.board.pawn.union(this.board.rooksAndQueens())).nonEmpty())
        return false;
      if (this.board[color].intersects(this.board.knight)) {
        return this.board[color].size() <= 2 && this.board[opposite(color)].diff(this.board.king).diff(this.board.queen).isEmpty();
      }
      if (this.board[color].intersects(this.board.bishop)) {
        const sameColor = !this.board.bishop.intersects(SquareSet.darkSquares()) || !this.board.bishop.intersects(SquareSet.lightSquares());
        return sameColor && this.board.pawn.isEmpty() && this.board.knight.isEmpty();
      }
      return true;
    }
    // The following should be identical in all subclasses
    toSetup() {
      var _a, _b;
      return {
        board: this.board.clone(),
        pockets: (_a = this.pockets) === null || _a === void 0 ? void 0 : _a.clone(),
        turn: this.turn,
        castlingRights: this.castles.castlingRights,
        epSquare: legalEpSquare(this),
        remainingChecks: (_b = this.remainingChecks) === null || _b === void 0 ? void 0 : _b.clone(),
        halfmoves: Math.min(this.halfmoves, 150),
        fullmoves: Math.min(Math.max(this.fullmoves, 1), 9999)
      };
    }
    isInsufficientMaterial() {
      return COLORS.every((color) => this.hasInsufficientMaterial(color));
    }
    hasDests(ctx) {
      ctx = ctx || this.ctx();
      for (const square of this.board[this.turn]) {
        if (this.dests(square, ctx).nonEmpty())
          return true;
      }
      return this.dropDests(ctx).nonEmpty();
    }
    isLegal(move, ctx) {
      if (isDrop(move)) {
        if (!this.pockets || this.pockets[this.turn][move.role] <= 0)
          return false;
        if (move.role === "pawn" && SquareSet.backranks().has(move.to))
          return false;
        return this.dropDests(ctx).has(move.to);
      } else {
        if (move.promotion === "pawn")
          return false;
        if (move.promotion === "king" && this.rules !== "antichess")
          return false;
        if (!!move.promotion !== (this.board.pawn.has(move.from) && SquareSet.backranks().has(move.to)))
          return false;
        const dests = this.dests(move.from, ctx);
        return dests.has(move.to) || dests.has(normalizeMove(this, move).to);
      }
    }
    isCheck() {
      const king = this.board.kingOf(this.turn);
      return defined(king) && this.kingAttackers(king, opposite(this.turn), this.board.occupied).nonEmpty();
    }
    isEnd(ctx) {
      if (ctx ? ctx.variantEnd : this.isVariantEnd())
        return true;
      return this.isInsufficientMaterial() || !this.hasDests(ctx);
    }
    isCheckmate(ctx) {
      ctx = ctx || this.ctx();
      return !ctx.variantEnd && ctx.checkers.nonEmpty() && !this.hasDests(ctx);
    }
    isStalemate(ctx) {
      ctx = ctx || this.ctx();
      return !ctx.variantEnd && ctx.checkers.isEmpty() && !this.hasDests(ctx);
    }
    outcome(ctx) {
      const variantOutcome = this.variantOutcome(ctx);
      if (variantOutcome)
        return variantOutcome;
      ctx = ctx || this.ctx();
      if (this.isCheckmate(ctx))
        return { winner: opposite(this.turn) };
      else if (this.isInsufficientMaterial() || this.isStalemate(ctx))
        return { winner: void 0 };
      else
        return;
    }
    allDests(ctx) {
      ctx = ctx || this.ctx();
      const d = /* @__PURE__ */ new Map();
      if (ctx.variantEnd)
        return d;
      for (const square of this.board[this.turn]) {
        d.set(square, this.dests(square, ctx));
      }
      return d;
    }
    play(move) {
      const turn = this.turn;
      const epSquare = this.epSquare;
      const castling = castlingSide(this, move);
      this.epSquare = void 0;
      this.halfmoves += 1;
      if (turn === "black")
        this.fullmoves += 1;
      this.turn = opposite(turn);
      if (isDrop(move)) {
        this.board.set(move.to, { role: move.role, color: turn });
        if (this.pockets)
          this.pockets[turn][move.role]--;
        if (move.role === "pawn")
          this.halfmoves = 0;
      } else {
        const piece = this.board.take(move.from);
        if (!piece)
          return;
        let epCapture;
        if (piece.role === "pawn") {
          this.halfmoves = 0;
          if (move.to === epSquare) {
            epCapture = this.board.take(move.to + (turn === "white" ? -8 : 8));
          }
          const delta = move.from - move.to;
          if (Math.abs(delta) === 16 && 8 <= move.from && move.from <= 55) {
            this.epSquare = move.from + move.to >> 1;
          }
          if (move.promotion) {
            piece.role = move.promotion;
            piece.promoted = !!this.pockets;
          }
        } else if (piece.role === "rook") {
          this.castles.discardRook(move.from);
        } else if (piece.role === "king") {
          if (castling) {
            const rookFrom = this.castles.rook[turn][castling];
            if (defined(rookFrom)) {
              const rook = this.board.take(rookFrom);
              this.board.set(kingCastlesTo(turn, castling), piece);
              if (rook)
                this.board.set(rookCastlesTo(turn, castling), rook);
            }
          }
          this.castles.discardColor(turn);
        }
        if (!castling) {
          const capture = this.board.set(move.to, piece) || epCapture;
          if (capture)
            this.playCaptureAt(move.to, capture);
        }
      }
      if (this.remainingChecks) {
        if (this.isCheck())
          this.remainingChecks[turn] = Math.max(this.remainingChecks[turn] - 1, 0);
      }
    }
  };
  var Chess = class extends Position {
    constructor() {
      super("chess");
    }
    static default() {
      const pos = new this();
      pos.reset();
      return pos;
    }
    static fromSetup(setup) {
      const pos = new this();
      pos.setupUnchecked(setup);
      return pos.validate().map((_) => pos);
    }
    clone() {
      return super.clone();
    }
  };
  var validEpSquare = (pos, square) => {
    if (!defined(square))
      return;
    const epRank = pos.turn === "white" ? 5 : 2;
    const forward = pos.turn === "white" ? 8 : -8;
    if (squareRank(square) !== epRank)
      return;
    if (pos.board.occupied.has(square) || pos.board.occupied.has(square + forward))
      return;
    const pawn = square - forward;
    if (!pos.board.pawn.has(pawn) || !pos.board[opposite(pos.turn)].has(pawn))
      return;
    return square;
  };
  var legalEpSquare = (pos) => {
    if (!defined(pos.epSquare))
      return;
    const ctx = pos.ctx();
    const ourPawns = pos.board.pieces(pos.turn, "pawn");
    const candidates = ourPawns.intersect(pawnAttacks(opposite(pos.turn), pos.epSquare));
    for (const candidate of candidates) {
      if (pos.dests(candidate, ctx).has(pos.epSquare))
        return pos.epSquare;
    }
    return;
  };
  var canCaptureEp = (pos, pawnFrom, ctx) => {
    if (!defined(pos.epSquare))
      return false;
    if (!pawnAttacks(pos.turn, pawnFrom).has(pos.epSquare))
      return false;
    if (!defined(ctx.king))
      return true;
    const delta = pos.turn === "white" ? 8 : -8;
    const captured = pos.epSquare - delta;
    return pos.kingAttackers(ctx.king, opposite(pos.turn), pos.board.occupied.toggle(pawnFrom).toggle(captured).with(pos.epSquare)).without(captured).isEmpty();
  };
  var castlingDest = (pos, side, ctx) => {
    if (!defined(ctx.king) || ctx.checkers.nonEmpty())
      return SquareSet.empty();
    const rook = pos.castles.rook[pos.turn][side];
    if (!defined(rook))
      return SquareSet.empty();
    if (pos.castles.path[pos.turn][side].intersects(pos.board.occupied))
      return SquareSet.empty();
    const kingTo = kingCastlesTo(pos.turn, side);
    const kingPath = between(ctx.king, kingTo);
    const occ = pos.board.occupied.without(ctx.king);
    for (const sq of kingPath) {
      if (pos.kingAttackers(sq, opposite(pos.turn), occ).nonEmpty())
        return SquareSet.empty();
    }
    const rookTo = rookCastlesTo(pos.turn, side);
    const after = pos.board.occupied.toggle(ctx.king).toggle(rook).toggle(rookTo);
    if (pos.kingAttackers(kingTo, opposite(pos.turn), after).nonEmpty())
      return SquareSet.empty();
    return SquareSet.fromSquare(rook);
  };
  var castlingSide = (pos, move) => {
    if (isDrop(move))
      return;
    const delta = move.to - move.from;
    if (Math.abs(delta) !== 2 && !pos.board[pos.turn].has(move.to))
      return;
    if (!pos.board.king.has(move.from))
      return;
    return delta > 0 ? "h" : "a";
  };
  var normalizeMove = (pos, move) => {
    const side = castlingSide(pos, move);
    if (!side)
      return move;
    const rookFrom = pos.castles.rook[pos.turn][side];
    return {
      from: move.from,
      to: defined(rookFrom) ? rookFrom : move.to
    };
  };

  // deployment-chess.mjs
  var DEPLOYMENT_START_FEN = "8/8/8/8/8/8/8/8[KQRRBBNNPPPPPPPPkqrrbbnnpppppppp] w - - 0 1";
  var DEPLOYMENT_ROLES = ["king", "queen", "rook", "bishop", "knight", "pawn"];
  var home = {
    white: SquareSet.fromRank(0).union(SquareSet.fromRank(1)).union(SquareSet.fromRank(2)).union(SquareSet.fromRank(3)),
    black: SquareSet.fromRank(4).union(SquareSet.fromRank(5)).union(SquareSet.fromRank(6)).union(SquareSet.fromRank(7))
  };
  var Deployment = class _Deployment extends Chess {
    static fromFen(fen = DEPLOYMENT_START_FEN, noCheckDrops = false) {
      const setup = parseFen(fen).unwrap();
      const position = new _Deployment();
      position.setupUnchecked(setup);
      position.noCheckDrops = noCheckDrops;
      position.pockets = setup.pockets;
      position.castles = Castles.empty();
      position.epSquare = void 0;
      if (!position.pockets || position.board.pawn.intersects(SquareSet.backranks()) || ["white", "black"].some((color) => position.pockets[color].king + position.board.pieces(color, "king").size() !== 1)) {
        throw new Error("Ung\xFCltige Platzierschach-Stellung.");
      }
      return position;
    }
    clone() {
      const position = super.clone();
      position.noCheckDrops = this.noCheckDrops;
      return position;
    }
    dests(square, ctx) {
      if (this.pockets[this.turn].king) return SquareSet.empty();
      const destinations = super.dests(square, ctx).diff(this.board.king);
      if (this.board.getRole(square) !== "pawn") return destinations;
      const twoSteps = square + (this.turn === "white" ? 16 : -16);
      return twoSteps >= 0 && twoSteps < 64 ? destinations.without(twoSteps) : destinations;
    }
    dropTargets(role, ctx = this.ctx()) {
      if (this.pockets[this.turn][role] <= 0 || this.pockets[this.turn].king > 0 !== (role === "king")) return SquareSet.empty();
      let targets = home[this.turn].diff(this.board.occupied);
      if (role === "king") {
        for (const to of targets) {
          if (this.kingAttackers(to, opposite(this.turn), this.board.occupied).nonEmpty()) targets = targets.without(to);
        }
      } else if (ctx.checkers.nonEmpty()) {
        const checker = ctx.checkers.singleSquare();
        targets = checker === void 0 ? SquareSet.empty() : targets.intersect(between(ctx.king, checker));
      }
      if (role === "pawn") targets = targets.diff(SquareSet.backranks());
      const enemyKing = this.board.kingOf(opposite(this.turn));
      if (this.noCheckDrops && enemyKing !== void 0) {
        for (const to of targets) {
          if (attacks({ role, color: this.turn }, to, this.board.occupied.with(to)).has(enemyKing)) targets = targets.without(to);
        }
      }
      return targets;
    }
    dropDests(ctx) {
      return DEPLOYMENT_ROLES.reduce((targets, role) => targets.union(this.dropTargets(role, ctx)), SquareSet.empty());
    }
    isLegal(move, ctx) {
      return move.role ? this.dropTargets(move.role, ctx).has(move.to) : super.isLegal(move, ctx);
    }
    hasInsufficientMaterial(color) {
      return this.pockets.size() === 0 && super.hasInsufficientMaterial(color);
    }
    play(move) {
      const pockets = this.pockets;
      if (!move.role) this.pockets = void 0;
      super.play(move);
      this.pockets = pockets;
      if (move.role) this.halfmoves = 0;
    }
  };

  // maia-opponent-info.mjs
  var leela = "https://lczero.org/play/networks/legacy/";
  var gyal = "https://github.com/dkappe/leela-chess-weights/wiki/Bad-Gyal";
  var opponentInfo = {
    maia: {
      title: "Maia 3",
      training: "Lernt aus menschlichen Blitzpartien auf Lichess und sagt typische Z\xFCge f\xFCr die Spielst\xE4rke beider Seiten voraus.",
      technique: "Chessformer mit 23 Millionen Parametern. Die Stilregler beeinflussen, welche legalen Zugvorschl\xE4ge die Erweiterung bevorzugt.",
      source: "https://github.com/CSSLab/maia3"
    },
    nova: {
      title: "NovaChess",
      training: "Trainiert auf Lichess-Rapidpartien aus sechs Spielst\xE4rkebereichen. Ziel sind Z\xFCge, die Menschen in der jeweiligen Spielst\xE4rke w\xE4hlen.",
      technique: "Ein Transformer erzeugt Zugwahrscheinlichkeiten aus der aktuellen Stellung, der Zielst\xE4rke und den Reglern f\xFCr Er\xF6ffnungsstil und Angriffslust.",
      source: "https://huggingface.co/novachess/novachess-engine"
    },
    "11258-96x8-se": {
      training: "Eine kleinere Version lernt, die Zugbewertungen des gr\xF6\xDFeren Leela-Netzes 11258 aus dem T10-Lauf nachzuahmen.",
      technique: "Faltungsnetz mit 8 Bl\xF6cken und 96 Filtern. Jeder Block kann seine Merkmalskan\xE4le unterschiedlich stark gewichten.",
      source: "https://github.com/dkappe/leela-chess-weights/wiki/Distilled-Networks"
    },
    "evilgyal-6": {
      training: "Die Gyal-Reihe verbindet menschliche Lichess-Partien mit Engine-Bewertungen. Diese Variante gewichtet menschliches Blitzspiel st\xE4rker und spielt gern Gambits.",
      technique: "Kompaktes Leela-Faltungsnetz mit 5 Bl\xF6cken und 48 Filtern.",
      source: gyal
    },
    "mean-girl-8": {
      training: "Der Autor nennt rund f\xFCnf Millionen Trainingspartien. Das Modell ist f\xFCr ungew\xF6hnliche Angriffe und Opfer bekannt.",
      technique: "Kleines Leela-Faltungsnetz. Der Autor dokumentiert 4 Bl\xF6cke mit 32 Filtern.",
      source: "https://github.com/dkappe/leela-chess-weights/wiki/Mean-Girl%3A--the-most-fun-leela-style-net"
    },
    "tiny-gyal": {
      training: "F\xFCr die kleine Gyal-Variante dienten menschliche Lichess-Partien als Trainingsgrundlage. Sie eignet sich mit ihren h\xE4ufigeren Fehlern f\xFCr den Einstieg.",
      technique: "Leela-Faltungsnetz mit nur 2 Bl\xF6cken und 16 Filtern.",
      source: gyal
    },
    "t70-703810": {
      training: "Letzter Stand der T70-Reihe von Leela Chess Zero. Die Trainingspartien entstanden durch Selbstspiel.",
      technique: "Faltungsnetz mit 10 Bl\xF6cken und 128 Filtern. Es gibt unter anderem eine Rangfolge f\xFCr die m\xF6glichen Z\xFCge aus.",
      source: leela
    },
    t42850: {
      training: "Letzter Stand des T40-Trainingslaufs von Leela Chess Zero. Gelernt wurde aus Partien gegen eigene Netzversionen.",
      technique: "Gro\xDFes Faltungsnetz mit 20 Bl\xF6cken und 256 Filtern. Der STS-Wert im Men\xFC stammt aus einem Stellungstest.",
      source: leela
    },
    "t71-frc": {
      training: "Leela Chess Zero trainierte dieses Netz von Grund auf mit Chess960-Selbstspiel aus variierenden Startstellungen.",
      technique: "Faltungsnetz mit 19 Bl\xF6cken und 256 Filtern. Die Eingabe kodiert die Felder der T\xFCrme, mit denen noch rochiert werden darf.",
      source: leela
    }
  };

  // node_modules/chessops/dist/san.js
  var makeSanWithoutSuffix = (pos, move) => {
    let san = "";
    if (isDrop(move)) {
      if (move.role !== "pawn")
        san = roleToChar(move.role).toUpperCase();
      san += "@" + makeSquare(move.to);
    } else {
      const role = pos.board.getRole(move.from);
      if (!role)
        return "--";
      if (role === "king" && (pos.board[pos.turn].has(move.to) || Math.abs(move.to - move.from) === 2)) {
        san = move.to > move.from ? "O-O" : "O-O-O";
      } else {
        const capture = pos.board.occupied.has(move.to) || role === "pawn" && squareFile(move.from) !== squareFile(move.to);
        if (role !== "pawn") {
          san = roleToChar(role).toUpperCase();
          let others;
          if (role === "king")
            others = kingAttacks(move.to).intersect(pos.board.king);
          else if (role === "queen")
            others = queenAttacks(move.to, pos.board.occupied).intersect(pos.board.queen);
          else if (role === "rook")
            others = rookAttacks(move.to, pos.board.occupied).intersect(pos.board.rook);
          else if (role === "bishop")
            others = bishopAttacks(move.to, pos.board.occupied).intersect(pos.board.bishop);
          else
            others = knightAttacks(move.to).intersect(pos.board.knight);
          others = others.intersect(pos.board[pos.turn]).without(move.from);
          if (others.nonEmpty()) {
            const ctx = pos.ctx();
            for (const from of others) {
              if (!pos.dests(from, ctx).has(move.to))
                others = others.without(from);
            }
            if (others.nonEmpty()) {
              let row = false;
              let column = others.intersects(SquareSet.fromRank(squareRank(move.from)));
              if (others.intersects(SquareSet.fromFile(squareFile(move.from))))
                row = true;
              else
                column = true;
              if (column)
                san += FILE_NAMES[squareFile(move.from)];
              if (row)
                san += RANK_NAMES[squareRank(move.from)];
            }
          }
        } else if (capture)
          san = FILE_NAMES[squareFile(move.from)];
        if (capture)
          san += "x";
        san += makeSquare(move.to);
        if (move.promotion)
          san += "=" + roleToChar(move.promotion).toUpperCase();
      }
    }
    return san;
  };
  var makeSanAndPlay = (pos, move) => {
    var _a;
    const san = makeSanWithoutSuffix(pos, move);
    pos.play(move);
    if ((_a = pos.outcome()) === null || _a === void 0 ? void 0 : _a.winner)
      return san + "#";
    if (pos.isCheck())
      return san + "+";
    return san;
  };
  var makeSan = (pos, move) => makeSanAndPlay(pos.clone(), move);

  // maia-chess.mjs
  var PROMOTION_CHANNELS = { queen: 0, rook: 1, bishop: 2, knight: 3 };
  var PROMOTION_ROLES = Object.keys(PROMOTION_CHANNELS);
  var DEFAULT_MAIA_STYLE = Object.freeze({ aggression: 50, defense: 50, sacrifice: 50, risk: 50, exchanges: 50 });
  function normalizeMaiaStyle(value = {}) {
    return Object.fromEntries(Object.keys(DEFAULT_MAIA_STYLE).map((key) => {
      const setting = Number(value?.[key]);
      return [key, Number.isFinite(setting) ? Math.round(Math.max(0, Math.min(100, setting))) : DEFAULT_MAIA_STYLE[key]];
    }));
  }
  function estimateMaiaElo(elo, style) {
    const deviation = Object.values(normalizeMaiaStyle(style)).reduce((sum, value) => sum + Math.abs(value - 50), 0);
    return Math.max(600, Math.round(elo - deviation / 2));
  }
  function positionFromFen(value) {
    const parsed = parseFen(value);
    if (parsed.isErr) throw parsed.error;
    const position = Chess.fromSetup(parsed.value);
    if (position.isErr) throw position.error;
    return position.value;
  }
  function positionToFen(position) {
    return makeFen(position.toSetup());
  }
  function getLegalMoves(position) {
    const legal = [];
    const context = position.ctx();
    for (const [from, destinations] of position.allDests(context)) {
      const piece = position.board.get(from);
      if (!piece) continue;
      for (const to of destinations) {
        if (piece.role === "pawn" && (squareRank(to) === 0 || squareRank(to) === 7)) {
          for (const promotion of PROMOTION_ROLES) {
            const move = { from, to, promotion };
            if (position.isLegal(move, context)) legal.push(move);
          }
        } else {
          const move = { from, to };
          if (position.isLegal(move, context)) legal.push(move);
        }
      }
    }
    return legal;
  }
  function moveToUci(move) {
    return makeUci(move);
  }
  function moveDestination(position, move) {
    const side = castlingSide(position, move);
    return side ? kingCastlesTo(position.turn, side) : move.to;
  }
  function boardMoveDestination(position, move, variant) {
    const destination = moveDestination(position, move);
    return variant === "chess960" && destination === move.from ? move.to : destination;
  }
  function squareName(square) {
    return makeSquare(square);
  }
  function createChess960Fen(index = Math.floor(Math.random() * 960)) {
    let seed = Math.max(0, Math.min(959, Math.trunc(Number(index) || 0)));
    const backRank = Array(8).fill("");
    backRank[seed % 4 * 2 + 1] = "b";
    seed = Math.floor(seed / 4);
    backRank[seed % 4 * 2] = "b";
    seed = Math.floor(seed / 4);
    const emptyFiles = () => backRank.flatMap((piece, file) => piece ? [] : [file]);
    const queenFiles = emptyFiles();
    backRank[queenFiles[seed % 6]] = "q";
    seed = Math.floor(seed / 6);
    const knightFiles = emptyFiles();
    const pairs = [];
    for (let first = 0; first < knightFiles.length; first += 1) {
      for (let second = first + 1; second < knightFiles.length; second += 1) {
        pairs.push([knightFiles[first], knightFiles[second]]);
      }
    }
    for (const file of pairs[seed % 10]) backRank[file] = "n";
    const [queenRook, kingFile, kingRook] = emptyFiles();
    backRank[queenRook] = "r";
    backRank[kingFile] = "k";
    backRank[kingRook] = "r";
    const whiteBackRank = backRank.map((piece) => piece.toUpperCase()).join("");
    const blackBackRank = backRank.join("");
    const castling = `${String.fromCharCode(65 + queenRook)}${String.fromCharCode(65 + kingRook)}${String.fromCharCode(97 + queenRook)}${String.fromCharCode(97 + kingRook)}`;
    const fen = `${blackBackRank}/pppppppp/8/8/8/8/PPPPPPPP/${whiteBackRank} w ${castling} - 0 1`;
    positionFromFen(fen);
    return { fen, index: Math.max(0, Math.min(959, Math.trunc(Number(index) || 0))) };
  }

  // maia-endgame-glyphs.mjs
  var LOSER_GLYPHS = { mate: "mate", resign: "resign", timeout: "abandoned", outoftime: "outoftime" };
  var DRAW_GLYPHS = { stalemate: "stalemate", draw: "draw", insufficientMaterialClaim: "draw", timeout: "draw", outoftime: "draw" };
  var GLYPH_PATHS = {
    mate: ["#df5353", '<path fill="none" stroke="#fff" stroke-width="8" d="M38 18 33 82M62 18l-5 64M20 40h60M18 62h60"/>'],
    resign: ["#df5353", '<path fill="#fff" transform="translate(10 10) scale(.8)" d="M20 14h8v72h-8zm8 4h45c4 0 6 3 3 6l-9 19 9 19c3 3 1 6-3 6H28z"/>'],
    abandoned: ["#df5353", '<path fill="#fff" transform="translate(11 11) scale(.78)" d="M18 12h10v76H18zm10 0h28v10H28zm0 66h28v10H28zM47 42h25L62 32l7-7 23 24-23 24-7-7 10-10H47z"/>'],
    outoftime: ["#df5353", '<circle cx="50" cy="50" r="32" fill="none" stroke="#fff" stroke-width="8"/><path fill="#fff" d="M46 30h8v22h-8zm0 18h20v8H46z"/>'],
    unknown: ["#df5353", '<path fill="#fff" transform="translate(10 10) scale(.8)" d="M18 18h12l20 20 20-20h12v12L62 50l20 20v12H70L50 62 30 82H18V70l20-20L18 30z"/>'],
    draw: ["#82c2ef", '<path fill="#fff" transform="translate(10 10) scale(.8)" d="M18 27h64v12H18zm0 34h64v12H18z"/>'],
    stalemate: ["#82c2ef", '<path fill="none" stroke="#fff" stroke-width="9" d="M31 48v-9c0-11 8-19 19-19s19 8 19 19v9"/><path fill="#fff" d="M24 43h52v38H24z"/><circle cx="50" cy="59" r="4" fill="#82c2ef"/><path fill="#82c2ef" d="M47 60h6v12h-6z"/>']
  };
  function svgForGlyph(glyph) {
    const [fill, path] = GLYPH_PATHS[glyph] ?? GLYPH_PATHS.unknown;
    return `<defs><filter id="a"><feDropShadow dx="4" dy="7" flood-opacity=".5" stdDeviation="5"/></filter></defs><g transform="matrix(.4 0 0 .4 71 -12)"><circle cx="50" cy="50" r="50" fill="${fill}" filter="url(#a)"/>${path}</g>`;
  }
  function endgameGlyphForColor(endgame, color) {
    if (!endgame) return void 0;
    if (endgame.winner === "draw" || !endgame.winner) return DRAW_GLYPHS[endgame.reason];
    if (color === endgame.winner) return void 0;
    return LOSER_GLYPHS[endgame.reason] ?? "unknown";
  }
  function endgameGlyphSvg(glyph) {
    return svgForGlyph(glyph);
  }

  // self-play-clock.mjs
  function createGameClock({ initialMs, incrementMs }) {
    if (!Number.isSafeInteger(initialMs) || initialMs < 1e3 || initialMs > 864e5 || !Number.isSafeInteger(incrementMs) || incrementMs < 0 || incrementMs > 36e5) {
      throw new Error("Bitte eine g\xFCltige Spielzeit und ein g\xFCltiges Inkrement eingeben.");
    }
    return { initialMs, incrementMs, white: initialMs, black: initialMs };
  }
  function validGameClock(clock) {
    return [clock?.initialMs, clock?.incrementMs, clock?.white, clock?.black].every((n) => Number.isSafeInteger(n) && n >= 0) && clock.initialMs >= 1e3 && clock.initialMs <= 864e5 && clock.incrementMs <= 36e5;
  }
  function turnClock(clock, turn, now = () => performance.now()) {
    let started;
    function read() {
      return started === void 0 ? clock[turn] : Math.max(0, clock[turn] - Math.floor(now() - started));
    }
    return {
      turn,
      read,
      get running() {
        return started !== void 0;
      },
      start() {
        started ??= now();
      },
      pause() {
        clock[turn] = read();
        started = void 0;
        return clock[turn];
      }
    };
  }
  function clockText(ms) {
    const tenths = Math.ceil(ms / 100);
    if (tenths < 100) return "00:0" + Math.floor(tenths / 10) + "," + tenths % 10;
    const seconds = Math.ceil(ms / 1e3);
    return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
  }

  // self-play-policy.mjs
  var POLICY_SETTINGS = {
    exploration: { group: "selection", label: "Seltene Partien", min: 0, max: 3, step: 0.1, initial: 1, unit: "\xD7" },
    endgameWeight: { group: "selection", label: "Endspiele", min: 0, max: 3, step: 0.1, initial: 1, unit: "\xD7" },
    temperature: { group: "selection", label: "Streuung", min: 0, max: 8, step: 0.2, initial: 0, unit: "" },
    boardGap: { group: "rotation", label: "Partieabstand", min: 1, max: 12, step: 1, initial: 5, unit: " Z\xFCge" },
    oldestBranchPercent: { group: "rotation", label: "\xC4ltester Ast", min: 0, max: 100, step: 5, initial: 25, unit: " %" },
    mistakeWeight: { group: "review", label: "Eigene Fehler", min: 0, max: 3, step: 0.1, initial: 1, unit: "\xD7" },
    tacticalWeight: { group: "review", label: "Abzweige & Schlagz\xFCge", min: 0, max: 4, step: 0.1, initial: 1, unit: "\xD7" },
    reviewMoves: { group: "spacing", label: "Nach Z\xFCgen", min: 1, max: 60, step: 1, initial: 8, unit: " Z\xFCge" },
    reviewMinutes: { group: "spacing", label: "Oder nach Zeit", min: 1, max: 180, step: 1, initial: 15, unit: " min" },
    reviewGrowth: { group: "spacing", label: "Abstand vergr\xF6\xDFern", min: 1, max: 3, step: 0.1, initial: 2, unit: "\xD7" }
  };
  function policyValue(key, value) {
    const { unit } = POLICY_SETTINGS[key];
    if (key === "temperature" && !value) return "Aus";
    return value.toLocaleString("de-DE") + (unit === " Z\xFCge" && value === 1 ? " Zug" : unit);
  }
  function preferOldestBranch(turns, percent) {
    return turns % 100 * percent % 100 + percent >= 100;
  }
  function boardSpacing(settings, count) {
    return Math.min(settings.boardGap, count - 1);
  }
  function boardPriority(settings, { age, step, turns, depth, endgame, color }) {
    const exploration = settings.exploration * 4 * Math.sqrt(Math.log(step + 2) / (1 + turns));
    const progress = Math.min(depth, 80) / 8 + (endgame ? settings.endgameWeight * 8 : 0);
    return age + exploration + progress + color;
  }
  function boardProbabilities(scores, temperature) {
    const best = Math.max(...scores);
    if (!temperature) {
      const first = scores.indexOf(best);
      return scores.map((_, i) => Number(i === first));
    }
    const weights = scores.map((score) => Math.exp((score - best) / temperature));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    return weights.map((weight) => weight / total);
  }
  function reviewSpacing(settings, reviews, difficulty) {
    const growth = 1 + (settings.reviewGrowth - 1) * (1 - 0.75 * difficulty);
    return Math.min(32, growth ** reviews);
  }
  function reviewPriority(settings, { difficulty, children, capture, due, reviews, score }) {
    const decision = Math.min(2, children - 1) + Number(capture);
    return difficulty * 8 * settings.mistakeWeight + decision * settings.tacticalWeight + Math.min(3, Math.log2(due)) + 2 / (1 + reviews) + Math.min(score, 40) / 40;
  }

  // self-play-db.mjs
  var connection;
  async function statistics(operation, value) {
    connection ??= new Promise((resolve, reject) => {
      const request = indexedDB.open("self-play-statistics", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("games", { keyPath: "key" });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const db = await connection;
    return new Promise((resolve, reject) => {
      const tx = db.transaction("games", operation === "put" ? "readwrite" : "readonly");
      const store = tx.objectStore("games");
      const request = operation === "getAll" ? store.getAll() : store[operation](value);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  }

  // self-play-days.mjs
  function playedMoves(game2) {
    if (game2.played) return game2.played;
    const older = [];
    const children = new Uint32Array(game2.nodes.length);
    for (const node of game2.nodes) if (node.parent !== null) children[node.parent]++;
    for (const [nodeId, node] of game2.nodes.entries()) {
      if (!nodeId) continue;
      const parent = game2.nodes[node.parent];
      if (parent.reviews || children[node.parent] !== 1) continue;
      if (Number.isFinite(parent.lastAt)) older.push({ nodeId, at: parent.lastAt });
    }
    return older;
  }

  // self-play-feedback.mjs
  function createSelfPlayFeedback(read = (key) => statistics("get", key)) {
    const games = /* @__PURE__ */ new Map();
    async function refresh(game2) {
      if (game2.finished) {
        games.delete(game2.id);
        return;
      }
      const events = playedMoves(game2);
      if (!events.length) return;
      const variant = game2.variant ?? "standard";
      const key = "moves:" + events[0].at + ":" + game2.id;
      const cached = games.get(game2.id);
      if (cached?.key === key && cached.length >= events.length) return;
      const row = await read(key);
      if (!row?.moves?.length || row.id !== game2.id || row.variant !== variant || variant === "standard" && row.engine !== "Stockfish 19") return;
      const decisions = /* @__PURE__ */ new Map();
      for (const [i, move] of row.moves.entries()) {
        if (!events[i] || events[i].nodeId !== move.nodeId || events[i].at !== move.at) return;
        const child = game2.nodes[move.nodeId];
        if (child && Number.isFinite(move.accuracy)) {
          decisions.set(child.parent, { at: move.at, accuracy: move.accuracy });
        }
      }
      games.set(game2.id, { key, length: row.moves.length, decisions });
    }
    function accuracy(game2, id) {
      const decision = games.get(game2.id)?.decisions.get(id);
      return decision && decision.at === game2.nodes[id].lastAt ? decision.accuracy : void 0;
    }
    return { refresh, accuracy };
  }
  var selfPlayFeedback = /* @__PURE__ */ createSelfPlayFeedback();

  // self-play.mjs
  var MAX_SELF_PLAY_GAMES = 100;
  var SELF_PLAY_SETTINGS = {
    taskPercent: { label: "Aufgabenanteil in der Abfolge", min: 0, max: 50, step: 1, initial: 10 },
    poolSize: { label: "Partien beim ersten Start", min: 2, max: MAX_SELF_PLAY_GAMES, step: 1, initial: 10 },
    maxGames: { label: "Maximale Spiele", min: 1, max: MAX_SELF_PLAY_GAMES, step: 1, initial: 90 },
    newGameEvery: { label: "Mindestabstand f\xFCr Ersatzpartien in Z\xFCgen (0 = aus)", min: 0, max: 500, step: 1, initial: 20 },
    reviewPercent: { label: "Anteil der Z\xFCge f\xFCr fr\xFChere Entscheidungen", min: 0, max: 40, step: 1, initial: 15 },
    ...POLICY_SETTINGS,
    // Retain original configuration values for existing saves and exports.
    reviewEvery: { label: "Ein R\xFCcksprung je so vielen abgeschlossenen Partien", min: 1, max: 30, step: 1, initial: 3 },
    moveInterval: { label: "Erster Wiederholungsabstand in anderen Z\xFCgen", min: 1, max: 200, step: 1, initial: 6 },
    minuteInterval: { label: "Erster Wiederholungsabstand in Minuten", min: 1, max: 1440, step: 1, initial: 15 },
    growth: { label: "Faktor je Wiederholung", min: 1, max: 4, step: 0.1, initial: 1.7 },
    maxFactor: { label: "H\xF6chster Faktor f\xFCr den Wiederholungsabstand", min: 1, max: 100, step: 1, initial: 12 },
    sessionMinutes: { label: "Session-Zeit", min: 5, max: 60, step: 1, initial: 30 }
  };
  function selfPlaySettings(values = {}) {
    const settings = Object.fromEntries(Object.entries(SELF_PLAY_SETTINGS).map(([key, { min, max, step, initial }]) => {
      const value = values?.[key];
      return [key, Number.isFinite(value) ? Math.max(min, Math.min(max, Number((Math.round(value / step) * step).toFixed(1)))) : initial];
    }));
    settings.sessionTimer = values?.sessionTimer === true;
    return settings;
  }
  function loadSelfPlay(value) {
    if (value === void 0) return { version: 1, settings: selfPlaySettings(), step: 0, lastNewGameStep: 0, replacements: 0, games: [], tasks: [], taskScheduleProgress: 0, nextTaskIndex: 0, sessionStartedAt: null, active: null, lastResult: null };
    const nonnegative = (n) => Number.isSafeInteger(n) && n >= 0;
    const tasks = value.tasks ?? [];
    const settings = selfPlaySettings(value.settings);
    const validGame = value.active === null || Array.isArray(value.games) && nonnegative(value.active?.gameId) && nonnegative(value.active?.nodeId) && value.games[value.active.gameId - 1]?.nodes[value.active.nodeId]?.terminal === false && value.games[value.active.gameId - 1].nodes[value.active.nodeId].excluded !== true;
    const validTask = Array.isArray(tasks) && value.active?.taskId !== void 0 && nonnegative(value.active.taskId) && value.active.taskId > 0 && nonnegative(value.active.startedAt) && tasks[value.active.taskId - 1]?.id === value.active.taskId && (value.active.finishing === void 0 || typeof value.active.finishing === "boolean");
    if (value?.version !== 1 || !nonnegative(value.step) || value.reviewProgress !== void 0 && (!nonnegative(value.reviewProgress) || value.reviewProgress > 99) || value.replacements !== void 0 && !nonnegative(value.replacements) || value.lastNewGameStep !== void 0 && (!nonnegative(value.lastNewGameStep) || value.lastNewGameStep > value.step) || !Array.isArray(value.games) || value.tasks !== void 0 && (!Array.isArray(value.tasks) || !tasks.every((task, index) => task?.id === index + 1 && typeof task.text === "string" && task.text.trim().length > 0 && task.text.length <= 500 && Number.isSafeInteger(task.durationMs) && task.durationMs >= 1e3 && task.durationMs <= 864e5)) || value.taskScheduleProgress !== void 0 && !nonnegative(value.taskScheduleProgress) || value.movesSinceTask !== void 0 && !nonnegative(value.movesSinceTask) || value.nextTaskIndex !== void 0 && !nonnegative(value.nextTaskIndex) || value.sessionStartedAt !== void 0 && value.sessionStartedAt !== null && !nonnegative(value.sessionStartedAt) || !value.games.every((game2, index) => game2?.id === index + 1 && (game2.clock === void 0 || validGameClock(game2.clock)) && (game2.variant === void 0 || game2.variant === "standard" || ["chess960", "deploymentchess"].includes(game2.variant) && typeof game2.fen === "string") && nonnegative(game2.turns) && Number.isSafeInteger(game2.lastStep) && Array.isArray(game2.nodes) && game2.nodes.length && game2.nodes.every((node, id) => node && nonnegative(node.reviews) && Number.isSafeInteger(node.lastStep) && nonnegative(node.lastAt) && typeof node.terminal === "boolean" && (id === 0 ? node.parent === null && !node.terminal : nonnegative(node.parent) && node.parent < id && typeof node.uci === "string" && (/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(node.uci) || game2.variant === "deploymentchess" && /^[KQRBNP]@[a-h][1-8]$/.test(node.uci))))) || !validGame && !validTask) {
      throw new Error("Der Self-Play-Spielstand konnte nicht gelesen werden.");
    }
    return {
      ...value,
      replacements: value.replacements ?? value.games.filter((game2) => game2.finished).length,
      tasks,
      taskScheduleProgress: value.taskScheduleProgress ?? (value.movesSinceTask ?? 0) * 10,
      nextTaskIndex: value.nextTaskIndex ?? 0,
      sessionStartedAt: value.sessionStartedAt ?? null,
      lastNewGameStep: value.lastNewGameStep ?? value.step,
      settings
    };
  }
  function selfPlayGameCount(state) {
    return state.games.filter((game2) => !game2.finished).length;
  }
  async function readSelfPlayUpdate(storage, key, cached, revision) {
    const index = cached?.active?.gameId - 1;
    if (revision && cached?.games[index]) {
      const token = key + "Revision";
      if ((await storage.get(token))[token] === revision) {
        const games = cached.games.slice();
        games[index] = structuredClone(games[index]);
        return { ...cached, games };
      }
    }
    return loadSelfPlay((await storage.get(key))[key]);
  }
  function createSelfPlayTask(id, text, durationMs, showBoard) {
    const taskText = typeof text === "string" ? text.trim() : "";
    if (!taskText || taskText.length > 500) throw new Error("Bitte eine Aufgabe mit h\xF6chstens 500 Zeichen eingeben.");
    if (!Number.isSafeInteger(durationMs) || durationMs < 1e3 || durationMs > 864e5) {
      throw new Error("Der Timer muss zwischen 1 Sekunde und 24 Stunden liegen.");
    }
    const task = { id, text: taskText, durationMs };
    if (showBoard === true) task.showBoard = true;
    return task;
  }
  function addSelfPlayTask(state, text, durationMs, showBoard = false) {
    const task = createSelfPlayTask(state.tasks.length + 1, text, durationMs, showBoard);
    if (!state.tasks.length) state.taskScheduleProgress = 0;
    state.tasks.push(task);
    return task;
  }
  function editSelfPlayTask(state, { taskId, startedAt }, text, durationMs, showBoard, now) {
    const active = state.active;
    if (active?.taskId !== taskId || active.startedAt !== startedAt || active.finishing) return null;
    state.tasks[taskId - 1] = createSelfPlayTask(taskId, text, durationMs, showBoard);
    state.active = { taskId, startedAt: now };
    return state.active;
  }
  function addSelfPlayGame(state) {
    if (selfPlayGameCount(state) >= state.settings.maxGames) return null;
    const id = state.games.length + 1;
    state.games.push({ id, awaitingVariant: true, turns: 0, lastStep: -1, nodes: [createNode(null, null)] });
    return id;
  }
  function selectSelfPlayVariant(state, gameId, variant, timeControl = null) {
    const game2 = state.games[gameId - 1];
    if (!game2?.awaitingVariant || game2.finished || game2.turns || game2.nodes.length !== 1 || state.active?.gameId !== gameId || state.active.nodeId !== 0 || !["standard", "chess960", "deploymentchess"].includes(variant)) return null;
    if (timeControl) game2.clock = createGameClock(timeControl);
    if (variant === "chess960") game2.fen = createChess960Fen(Math.floor(Math.random() * 960)).fen;
    if (variant === "deploymentchess") game2.fen = DEPLOYMENT_START_FEN;
    game2.variant = variant;
    delete game2.awaitingVariant;
    return state.active;
  }
  function replacementDelay({ maxGames, newGameEvery }, active, elapsed) {
    if (!newGameEvery || active >= maxGames) return null;
    return active ? Math.max(0, newGameEvery - elapsed) : 0;
  }
  function refillSelfPlay(state) {
    const retired = state.games.filter((game2) => game2.finished).length;
    const replacements = state.replacements ?? 0;
    if (replacements >= retired || replacementDelay(
      state.settings,
      state.games.length - retired,
      state.step - state.lastNewGameStep
    ) !== 0) return;
    if (addSelfPlayGame(state) !== null) {
      state.replacements = replacements + 1;
      state.lastNewGameStep = state.step;
    }
  }
  function createNode(parent, uci, terminal = false) {
    return { parent, uci, terminal, lastStep: -1, lastAt: 0, reviews: 0 };
  }
  function frontier(game2, settings) {
    const { nodes } = game2;
    if (nodes.every((node, id) => !id || node.parent === id - 1)) {
      const nodeId = nodes.length - 1, node = nodes[nodeId];
      if (node.terminal || node.excluded) return null;
      const placements2 = game2.variant === "deploymentchess" ? nodes.reduce((n, item) => n + Number(item.uci?.includes("@") ?? false), 0) : 0;
      return { nodeId, depth: nodeId, placements: placements2 };
    }
    const depths = new Uint32Array(nodes.length);
    const placements = new Uint32Array(nodes.length);
    const parents = new Uint8Array(nodes.length);
    for (let id = 1; id < nodes.length; id++) {
      const { parent, uci } = nodes[id];
      depths[id] = depths[parent] + 1;
      placements[id] = placements[parent] + Number(uci?.includes("@") ?? false);
      parents[parent] = 1;
    }
    const explore = preferOldestBranch(game2.turns, settings.oldestBranchPercent);
    let tip = null;
    for (const [id, node] of nodes.entries()) {
      if (node.terminal || node.excluded || parents[id]) continue;
      const priority = explore ? -nodes[node.parent].lastStep : depths[id] - placements[id];
      if (!tip || priority > tip.priority || !explore && priority === tip.priority) {
        tip = { nodeId: id, depth: depths[id], placements: placements[id], priority };
      }
    }
    return tip;
  }
  function reviewBudget(progress, percent, reviewed) {
    return percent ? Math.min(99, Math.max(0, progress + percent - (reviewed ? 100 : 0))) : 0;
  }
  function dueReview({ game: game2, score }, state, now, accuracy) {
    if (game2.awaitingVariant || game2.nodes.length < 3) return null;
    const { nodes } = game2;
    const children = new Uint32Array(nodes.length);
    const depth = new Uint32Array(nodes.length);
    const captures = new Uint8Array(nodes.length);
    for (let id = 1; id < nodes.length; id++) {
      const { parent, excluded, terminal, uci, capturesCount } = nodes[id];
      depth[id] = depth[parent] + Number(!uci?.includes("@"));
      if (excluded || terminal) continue;
      children[parent]++;
      if (capturesCount > (nodes[parent].capturesCount ?? 0)) captures[parent] = 1;
    }
    let best = null;
    for (let id = 1; id < nodes.length; id++) {
      const node = nodes[id];
      if (!children[id] || node.excluded || node.terminal || node.lastStep < 0 || !depth[id]) continue;
      const quality = accuracy(game2, id);
      const difficulty = quality === void 0 ? 0 : Math.max(0, Math.min(1, 1 - quality / 100));
      if (depth[id] < 6 && difficulty < 0.4) continue;
      const spacing = reviewSpacing(state.settings, node.reviews, difficulty);
      const due = Math.max(
        (state.step - node.lastStep) / state.settings.reviewMoves,
        (now - node.lastAt) / (6e4 * state.settings.reviewMinutes)
      ) / spacing;
      if (due < 1) continue;
      const priority = reviewPriority(state.settings, {
        difficulty,
        children: children[id],
        capture: captures[id],
        due,
        reviews: node.reviews,
        score
      });
      if (!best || priority >= best.priority) best = { gameId: game2.id, nodeId: id, priority };
    }
    return best;
  }
  function chooseSelfPlayTurn(state, now, accuracy = selfPlayFeedback.accuracy, random = Math.random) {
    const { step, settings } = state;
    const candidates = [];
    for (const game2 of state.games) {
      if (game2.finished) continue;
      const tip = frontier(game2, settings);
      if (!tip) continue;
      const age = step - game2.lastStep;
      const depth = tip.depth - tip.placements;
      const endgame = game2.nodes[tip.nodeId].capturesCount >= 20;
      const color = tip.depth % 2 !== state.lastDepth % 2 ? 1 : 0;
      const score = boardPriority(settings, { age, step, turns: game2.turns, depth, endgame, color });
      candidates.push({ game: game2, nodeId: tip.nodeId, age, score });
    }
    if (!candidates.length) return null;
    const spacing = boardSpacing(settings, candidates.length);
    const others = candidates.filter(({ game: game2 }) => game2.id !== state.active?.gameId);
    const spaced = others.filter(({ game: game2, age }) => game2.lastStep < 0 || age >= spacing);
    const pool = spaced.length ? spaced : others.length ? others : candidates;
    let next = pool[0], review;
    for (const candidate of pool) {
      if (candidate.score > next.score) next = candidate;
      if ((state.reviewProgress ?? 0) + state.settings.reviewPercent >= 100) {
        const due = dueReview(candidate, state, now, accuracy);
        if (due && (!review || due.priority > review.priority)) review = due;
      }
    }
    if (review) return { gameId: review.gameId, nodeId: review.nodeId };
    if (settings.temperature && pool.length > 1) {
      const probabilities = boardProbabilities(pool.map((item) => item.score), settings.temperature);
      let draw = random();
      for (let i = 0; i < pool.length; i++) {
        draw -= probabilities[i];
        if (draw < 0) {
          next = pool[i];
          break;
        }
      }
    }
    return { gameId: next.game.id, nodeId: next.nodeId };
  }
  function startSelfPlay(state, settings, now) {
    const nextSettings = selfPlaySettings(settings);
    if (nextSettings.taskPercent !== state.settings.taskPercent) state.taskScheduleProgress = 0;
    if (nextSettings.reviewPercent !== state.settings.reviewPercent) state.reviewProgress = 0;
    state.settings = nextSettings;
    if (state.active) return state.active;
    if (!state.games.length) {
      while (state.games.length < Math.min(state.settings.poolSize, state.settings.maxGames)) addSelfPlayGame(state);
    }
    refillSelfPlay(state);
    state.active ??= chooseSelfPlayTurn(state, now);
    return state.active;
  }
  function createSelfPlayLineReader() {
    const recent = /* @__PURE__ */ new Map();
    return (game2, nodeId) => {
      const saved = recent.get(game2.id);
      const last = saved?.line.history.at(-1).nodeId;
      let prefix;
      if (saved && saved.fen === game2.fen && saved.variant === game2.variant && !game2.awaitingVariant && (nodeId === last || game2.nodes[nodeId]?.parent === last) && saved.line.history.every(({ nodeId: id }, i, history) => game2.nodes[id] && (!i || game2.nodes[id].parent === history[i - 1].nodeId && game2.nodes[id].uci === saved.path[i]))) {
        if (nodeId === last) return saved.line;
        prefix = saved.line;
      }
      const line = buildLine(game2, nodeId, prefix);
      recent.delete(game2.id);
      recent.set(game2.id, { line, fen: game2.fen, variant: game2.variant, path: line.history.map((entry) => game2.nodes[entry.nodeId].uci) });
      if (recent.size > 24) recent.delete(recent.keys().next().value);
      return line;
    };
  }
  function selfPlayLine(game2, nodeId) {
    return buildLine(game2, nodeId);
  }
  function buildLine(game2, nodeId, prefix) {
    if (game2?.awaitingVariant) throw new Error("Bitte zuerst eine Schachvariante ausw\xE4hlen.");
    if (!game2?.nodes[nodeId]) throw new Error("Diese Self-Play-Stellung gibt es nicht mehr.");
    const path = [];
    const base = prefix?.history.at(-1);
    for (let id = nodeId; id !== (base?.nodeId ?? 0); id = game2.nodes[id].parent) path.push(id);
    const position = base ? base.position.clone() : game2.variant === "deploymentchess" ? Deployment.fromFen(game2.fen) : game2.variant === "chess960" ? positionFromFen(game2.fen) : Chess.default();
    let captures = base?.captures ?? { white: [], black: [] };
    const history = prefix ? prefix.history.slice() : [{ nodeId: 0, position: position.clone(), lastMove: null, captures }];
    const moves2 = prefix ? prefix.moves.slice() : [];
    const repetition = new Map(prefix?.repetition ?? [[positionKey(position), 1]]);
    for (const id of path.reverse()) {
      const move = parseUci(game2.nodes[id].uci);
      if (!move || !position.isLegal(move)) throw new Error("Der Self-Play-Partiebaum enth\xE4lt einen ung\xFCltigen Zug.");
      moves2.push({ san: makeSan(position, move) });
      const lastMove = { from: move.from, to: boardMoveDestination(position, move, game2.variant) };
      const target = position.board.get(move.to);
      const captured = target && target.color !== position.turn ? target.role : !target && move.to === position.epSquare && position.board.getRole(move.from) === "pawn" ? "pawn" : null;
      if (captured) captures = { ...captures, [position.turn]: [...captures[position.turn], captured] };
      position.play(move);
      const key = positionKey(position);
      repetition.set(key, (repetition.get(key) ?? 0) + 1);
      history.push({ nodeId: id, position: position.clone(), lastMove, captures });
    }
    return { history, moves: moves2, ...selfPlayOutcome(position, repetition), repetition };
  }
  function positionKey(position) {
    return positionToFen(position).split(" ").slice(0, 4).join(" ");
  }
  function selfPlayOutcome(position, repetition) {
    const outcome = position.outcome();
    if (outcome) return { ended: true, winner: outcome.winner, endReason: position.isCheckmate() ? "mate" : position.isStalemate() ? "stalemate" : "draw" };
    if (position.halfmoves >= 100 || repetition.get(positionKey(position)) >= 3) return { ended: true, endReason: "draw" };
    return { ended: false };
  }
  function playSelfPlayMove(state, gameId, nodeId, uci, now, readLine = selfPlayLine) {
    if (state.active?.gameId !== gameId) throw new Error("Die aktive Self-Play-Partie hat sich ge\xE4ndert.");
    const game2 = state.games[gameId - 1];
    const node = game2.nodes[nodeId];
    const line = readLine(game2, nodeId);
    const position = line.history.at(-1).position.clone();
    const parsed = parseUci(uci);
    if (node.excluded || line.ended || !parsed || !position.isLegal(parsed)) throw new Error("Dieser Self-Play-Zug ist nicht m\xF6glich.");
    const move = normalizeMove(position, parsed);
    const canonical = moveToUci(move);
    const san = makeSan(position, move);
    if (game2.clock) {
      if (!game2.clock[position.turn]) return timeoutSelfPlayGame(state, gameId, nodeId, now);
      game2.clock[position.turn] += game2.clock.incrementMs;
    }
    const piecesBefore = position.board.occupied.size();
    position.play(move);
    const key = positionKey(position);
    const repetition = new Map(line.repetition);
    repetition.set(key, (repetition.get(key) ?? 0) + 1);
    const outcome = selfPlayOutcome(position, repetition);
    game2.played ??= playedMoves(game2);
    const continuations = game2.nodes.filter((child2) => child2.parent === nodeId);
    if (continuations.length) node.reviews += 1;
    let child = continuations.find((item) => item.uci === canonical);
    if (!child) {
      child = createNode(nodeId, canonical, outcome.ended);
      game2.nodes.push(child);
    }
    const captures = line.history.at(-1).captures;
    child.capturesCount = captures.white.length + captures.black.length + Number(position.board.occupied.size() < piecesBefore);
    game2.played.push({ nodeId: game2.nodes.indexOf(child), at: now });
    advanceSelfPlay(state, game2, node, line.moves.length, outcome, now, child, continuations.length > 0);
    return san;
  }
  function timeoutSelfPlayGame(state, gameId, nodeId, now) {
    return finishWithoutMove(state, gameId, nodeId, now, "outoftime");
  }
  function resignSelfPlayGame(state, gameId, nodeId, now) {
    return finishWithoutMove(state, gameId, nodeId, now, "resign");
  }
  function drawSelfPlayGame(state, gameId, nodeId, now) {
    return finishWithoutMove(state, gameId, nodeId, now, "draw");
  }
  function finishWithoutMove(state, gameId, nodeId, now, endReason) {
    const game2 = state.games[gameId - 1];
    const node = game2?.nodes[nodeId];
    if (!node || game2.finished || node.terminal || node.excluded || state.active?.gameId !== gameId) {
      throw new Error("Diese Partie ist nicht mehr aktiv.");
    }
    const line = selfPlayLine(game2, nodeId);
    const position = line.history.at(-1).position;
    let winner = endReason === "draw" ? null : position.turn === "white" ? "black" : "white";
    if (endReason === "outoftime") {
      if (game2.clock?.[position.turn] !== 0) throw new Error("Die Bedenkzeit ist noch nicht abgelaufen.");
      if (position.hasInsufficientMaterial(winner)) winner = null;
    }
    game2.played ??= playedMoves(game2);
    advanceSelfPlay(state, game2, node, line.moves.length, { ended: true, winner, endReason }, now);
    return true;
  }
  function nextTaskSlot(progress, percent) {
    const due = percent > 0 && progress + percent >= 100 - percent;
    return { due, progress: progress + percent - (due ? 100 - percent : 0) };
  }
  function advanceSelfPlay(state, game2, node, depth, outcome, now, finalNode = node, reviewed = false) {
    const gameId = game2.id;
    state.reviewPending = false;
    if (outcome.ended) {
      game2.finished = true;
      game2.finishedAt = now;
      game2.finalNode = game2.nodes.indexOf(finalNode);
    }
    state.reviewProgress = reviewBudget(state.reviewProgress ?? 0, state.settings.reviewPercent, reviewed);
    state.lastDepth = depth;
    state.step += 1;
    node.lastStep = game2.lastStep = state.step;
    node.lastAt = now;
    game2.turns += 1;
    state.lastResult = outcome.ended ? { gameId, winner: outcome.winner ?? null, reason: outcome.endReason } : null;
    refillSelfPlay(state);
    state.active = chooseSelfPlayTurn(state, now);
    if (state.active && state.tasks.length && state.settings.taskPercent) {
      const slot = nextTaskSlot(state.taskScheduleProgress, state.settings.taskPercent);
      state.taskScheduleProgress = slot.progress;
      if (!slot.due) return;
      const index = state.nextTaskIndex % state.tasks.length;
      state.active = { taskId: state.tasks[index].id, startedAt: now };
      state.nextTaskIndex = (index + 1) % state.tasks.length;
    }
  }
  function finishSelfPlayTask(state, taskId, now) {
    if (state.active?.taskId !== taskId) return null;
    state.active = chooseSelfPlayTurn(state, now);
    return state.active;
  }
  function removeSelfPlayPosition(state, gameId, nodeId, now) {
    if (state.active?.gameId !== gameId) throw new Error("Die aktive Self-Play-Partie hat sich ge\xE4ndert.");
    const node = state.games[gameId - 1].nodes[nodeId];
    if (!node || node.terminal || node.excluded) throw new Error("Diese Stellung ist nicht mehr im Fundus.");
    node.excluded = true;
    state.reviewPending = false;
    state.active = chooseSelfPlayTurn(state, now);
    return true;
  }
  function selfPlayContinuations(game2, nodeId, position) {
    return game2.nodes.flatMap((node, id) => node.parent === nodeId && !node.excluded ? [{ id, san: makeSan(position, parseUci(node.uci)) }] : []);
  }

  // self-play-preview.mjs
  function exampleTurns(key, percent, values) {
    const settings = selfPlaySettings({ ...values, reviewPercent: key === "reviewPercent" ? percent : 0 });
    const games = [1, 2].map((id) => ({
      id,
      turns: 22,
      lastStep: 42 + id,
      nodes: Array.from({ length: 23 }, (_, i) => ({
        parent: i ? i - 1 : null,
        reviews: 0,
        lastStep: i < 22 ? i * 2 + id : -1,
        lastAt: 0
      }))
    }));
    const state = { games, step: 44 + settings.reviewMoves, reviewProgress: 0, settings };
    const turns = [];
    let progress = 0;
    while (turns.length < 20) {
      const { gameId, nodeId } = chooseSelfPlayTurn(state, 0, () => void 0, () => 0.5);
      const game2 = games[gameId - 1];
      const node = game2.nodes[nodeId];
      const review = nodeId < game2.nodes.length - 1;
      turns.push({ gameId, review });
      game2.lastStep = node.lastStep = ++state.step;
      game2.turns++;
      if (review) node.reviews++;
      else game2.nodes.push({ parent: nodeId, reviews: 0, lastStep: -1 });
      state.active = { gameId, nodeId };
      state.reviewProgress = reviewBudget(state.reviewProgress, state.settings.reviewPercent, review);
      if (key === "taskPercent" && turns.length < 20) {
        const slot = nextTaskSlot(progress, percent);
        progress = slot.progress;
        if (slot.due) turns.push({ task: true });
      }
    }
    return turns;
  }
  var moves = (n) => n === 1 ? "1 Zug" : n + " Z\xFCge";
  function exampleScores(key, settings) {
    if (key === "mistakeWeight" || key === "tacticalWeight") {
      const cases2 = [
        { name: "Fehler", difficulty: 0.65, children: 1, capture: false, due: 1 },
        { name: "Abzweig", difficulty: 0.1, children: 3, capture: true, due: 1.5 },
        { name: "\xDCberf\xE4llig", difficulty: 0.05, children: 1, capture: false, due: 8 }
      ];
      return cases2.map((item) => ({ name: item.name, value: reviewPriority(settings, { ...item, reviews: 0, score: 20 }) }));
    }
    const cases = [
      { name: "Selten", turns: 2, depth: 2, age: 8 },
      { name: "Mittelspiel", turns: 24, depth: 24, age: 10 },
      { name: key === "exploration" ? "Lange Linie" : "Endspiel", turns: 52, depth: 52, age: 6, endgame: key !== "exploration" }
    ];
    const scores = cases.map((item) => boardPriority(settings, { ...item, step: 600, color: 0 }));
    const values = key === "temperature" ? boardProbabilities(scores, settings.temperature).map((p) => p * 100) : scores;
    return cases.map(({ name }, i) => ({ name, value: values[i] }));
  }
  var scoringHelp = {
    exploration: "Wenig gespielte Partien erhalten einen Bonus. Gr\xFCn zeigt den h\xF6chsten Punktwert.",
    endgameWeight: "Ab 20 geschlagenen Figuren gibt es einen Bonus. Gr\xFCn zeigt den h\xF6chsten Punktwert.",
    temperature: "Mehr Streuung gibt auch schw\xE4cher gewichteten Partien eine Chance. Die Zahlen zeigen die Auswahlwahrscheinlichkeit.",
    mistakeWeight: "Gr\xF6\xDFere Fehler laut Engine geben mehr Punkte. Gr\xFCn zeigt die bevorzugte Wiederholung.",
    tacticalWeight: "Schlagz\xFCge und mehrere Fortsetzungen geben mehr Punkte. Gr\xFCn zeigt die bevorzugte Wiederholung."
  };
  var scoringOff = {
    exploration: "Kein Bonus f\xFCr selten gespielte Partien. Wartezeit und Spielfortschritt z\xE4hlen weiter.",
    endgameWeight: "Kein Bonus f\xFCr Endspiele. Die L\xE4nge der Partie z\xE4hlt weiterhin.",
    temperature: "Ohne Streuung gewinnt die h\xF6chste Punktzahl. Wiederholungen folgen ihrer eigenen Priorit\xE4t.",
    mistakeWeight: "Fehler geben keine Zusatzpunkte. Die Zugqualit\xE4t beeinflusst weiterhin die Wiederholungsabst\xE4nde.",
    tacticalWeight: "Schlagz\xFCge und Abzweige geben keine Zusatzpunkte f\xFCr die Wiederholung."
  };
  function policyExample(key, settings, counts, original) {
    const value = settings[key];
    if (scoringHelp[key]) {
      const ranking = exampleScores(key, settings);
      const previous = exampleScores(key, { ...settings, [key]: original });
      ranking.forEach((item, i) => {
        item.before = previous[i].value;
      });
      const text2 = value ? scoringHelp[key] : scoringOff[key];
      return { ranking, percent: key === "temperature", text: text2 };
    }
    if (key === "oldestBranchPercent") {
      const branches = Array.from({ length: 20 }, (_, i) => preferOldestBranch(i, value));
      const count = branches.filter(Boolean).length;
      return { branches, text: `Bei ${count} von 20 Z\xFCgen mit mehreren offenen \xC4sten hat der am l\xE4ngsten wartende Ast Vorrang. Sonst z\xE4hlt die Tiefe.` };
    }
    if (key === "boardGap") {
      const gap = boardSpacing(settings, Math.max(1, counts.active));
      const text2 = gap === value ? `Vor der R\xFCckkehr zur selben Partie spielst du m\xF6glichst ${moves(value)} auf anderen Brettern.` : gap ? `Du m\xF6chtest ${moves(value)} Abstand. Bei ${counts.active} Partien sind bis zu ${moves(gap)} als Mindestabstand m\xF6glich.` : "Mit nur einer spielbaren Partie entf\xE4llt der Abstand.";
      return { gap, requested: value, text: text2 };
    }
    const minutes = key === "reviewMinutes";
    const intervals = [0, 1].map((difficulty) => [0, 1, 2].map((n) => {
      const factor = reviewSpacing(settings, n, difficulty);
      return minutes ? Math.round(settings.reviewMinutes * factor * 10) / 10 : Math.ceil(settings.reviewMoves * factor - 1e-9);
    }));
    let text = `Die erste Wiederholung ist nach ${settings.reviewMoves} ${settings.reviewMoves === 1 ? "Zug" : "Z\xFCgen"} oder ${settings.reviewMinutes} min m\xF6glich. Die Reihen zeigen drei Abst\xE4nde in ${minutes ? "Minuten" : "Z\xFCgen"}.`;
    if (key === "reviewGrowth") {
      text = value === 1 ? "Bei 1\xD7 bleiben die Wartezeiten in Z\xFCgen und Minuten gleich." : "Nach pr\xE4zisen Z\xFCgen w\xE4chst der Abstand st\xE4rker. Die Reihen zeigen die n\xE4chsten drei Wartezeiten in Z\xFCgen.";
    }
    return { intervals, base: minutes ? settings.reviewMinutes : settings.reviewMoves, minutes, text };
  }
  function trainingExample(key, settings, counts, original = settings[key]) {
    if (POLICY_SETTINGS[key]) return policyExample(key, settings, counts, original);
    const { active, tasks, elapsed } = counts;
    const value = settings[key];
    switch (key) {
      case "reviewPercent": {
        const turns = exampleTurns(key, value, settings);
        const count = turns.filter((turn) => turn.review).length;
        const text = value ? count ? `Gr\xFCn markiert ${count === 1 ? "einen R\xFCcksprung" : count + " R\xFCckspr\xFCnge"} in 20 Z\xFCgen, wenn genug Stellungen f\xE4llig sind.` : `Bei gen\xFCgend f\xE4lligen Stellungen kommt der erste R\xFCcksprung nach ${Math.ceil(100 / value) - 1} Z\xFCgen.` : "Du spielst offene Linien weiter. Automatische R\xFCckspr\xFCnge sind aus.";
        return { turns, text };
      }
      case "taskPercent": {
        const turns = exampleTurns(key, value, settings);
        const count = turns.filter((turn) => turn.task).length;
        const effect = count ? `Gr\xFCn markiert ${count === 1 ? "eine Aufgabe" : count + " Aufgaben"} in 20 Schritten.` : value ? `Bis zur ersten Aufgabe spielst du ${moves(Math.ceil((100 - value) / value))}.` : "Es erscheinen nur Schachz\xFCge.";
        return { turns, text: effect + (value && !tasks ? " Dein Fundus enth\xE4lt noch keine Aufgaben." : "") };
      }
      case "maxGames": {
        const excess = active - value;
        const text = excess > 0 ? `Alle ${active} Partien bleiben. Erst nach ${excess + 1} Abschl\xFCssen ist Platz f\xFCr Ersatz.` : `${active} von ${value} Pl\xE4tzen belegt. ` + (settings.newGameEvery ? "Neue Partien ersetzen nur abgeschlossene Spiele." : "Automatischer Ersatz ist aus.");
        return { active, limit: value, text };
      }
      case "newGameEvery": {
        const delay = replacementDelay(settings, Math.max(0, active - 1), elapsed + 1);
        const text = !value ? "Beendete Partien bleiben im Archiv. Es kommt kein Ersatz dazu." : delay === null ? "Nach dem n\xE4chsten Abschluss blockiert das Partielimit noch den Ersatz." : !delay ? "Endet die n\xE4chste Partie jetzt, ist sofort Platz f\xFCr Ersatz." : `Endet eine Partie im n\xE4chsten Zug, ${delay === 1 ? "bleibt noch 1 Zug" : "bleiben noch " + moves(delay)} bis zum Ersatz.`;
        return { delay, interval: value, text };
      }
      case "sessionMinutes":
        return { minutes: value, text: (settings.sessionTimer ? "" : "Timer aus. ") + `Bei aktivem Timer ert\xF6nt nach ${value} Minuten ein Signal. Die Partie l\xE4uft weiter.` };
    }
  }
  function drawTree(svg, sample) {
    const elements = document.createDocumentFragment();
    function add(tag, props, tone, index = 0) {
      const el = document.createElementNS(svg.namespaceURI, tag);
      for (const [key, val] of Object.entries(props)) el.setAttribute(key, val);
      el.setAttribute("class", tone);
      el.style.setProperty("--i", index);
      elements.append(el);
      return el;
    }
    const link = (x, y, x2, y2, tone, i) => {
      const m = (x + x2) / 2;
      add("path", { d: `M${x} ${y} C${m} ${y} ${m} ${y2} ${x2} ${y2}`, pathLength: 1 }, tone, i);
    };
    const dot = (cx, cy, tone, i, r = 3.5) => add("circle", { cx, cy, r }, tone, i);
    const label = (x, y, text, tone = "quiet") => {
      add("text", { x, y }, tone).textContent = text;
    };
    const fork = (y, i) => link(12, 42, 48, y, "quiet", i);
    const tip = (x, y, i) => {
      dot(x, y, "accent halo", i, 8);
      dot(x, y, "accent", i, 4.5);
    };
    if (sample.ranking) {
      const best = Math.max(...sample.ranking.map((item) => item.value));
      const scale = 91 / (sample.percent ? 100 : Math.max(best, ...sample.ranking.map((item) => item.before)));
      sample.ranking.forEach(({ name, value, before }, i) => {
        const y = 15 + i * 28;
        const tone = value === best ? "accent" : "normal";
        link(12, 42, 34, y, "quiet", i);
        dot(34, y, tone, i * 2);
        label(80, y + 4, name, tone);
        add("rect", { x: 122, y: y - 3, width: 91, height: 6, rx: 3 }, "track");
        add("rect", { x: 122, y: y - 3, width: value * scale, height: 6, rx: 3 }, tone, 2 * i);
        const oldX = 122 + before * scale;
        add("line", { x1: oldX, x2: oldX, y1: y - 6, y2: y + 6 }, "prior");
        label(240, y + 4, sample.percent ? Math.round(value) + " %" : value.toFixed(1).replace(".", ","), tone);
      });
    } else if (sample.branches) {
      for (const y of [23, 63]) {
        fork(y, 0);
        link(48, y, 250, y, "quiet", 0);
      }
      label(67, 12, "Tiefster Ast");
      label(69, 82, "\xC4ltester Ast", "accent");
      sample.branches.forEach((oldest, i) => dot(52 + i * 10, oldest ? 63 : 23, oldest ? "accent" : "normal", i));
    } else if (sample.requested) {
      const end = 38 + 17 * sample.gap;
      link(12, 42, 250, 42, "quiet", 0);
      for (let i = 1; i <= 12; i++) {
        const tone = i <= sample.gap ? "normal" : i <= sample.requested ? "warning" : "track";
        dot(15 + i * 17, 42, tone, i);
      }
      link(end - 17, 42, end, 19, "accent", sample.gap + 1);
      tip(end, 19, sample.gap + 2);
      label(130, 73, sample.gap ? moves(sample.gap) + " Abstand" : "Direkt weiter", "accent");
    } else if (sample.intervals) {
      const scale = Math.sqrt(sample.base / (sample.minutes ? 180 : 60));
      sample.intervals.forEach((intervals, row) => {
        const y = 21 + row * 42;
        const tone = row ? "accent" : "normal";
        link(12, 42, 32, y, "quiet", row);
        label(59, y + 4, row ? "Fehler" : "Pr\xE4zise", tone);
        let x = 89;
        dot(x, y, tone, 0);
        intervals.forEach((interval, i) => {
          const to = x + 29 + 10 * scale + 8 * Math.sqrt(interval / sample.base);
          link(x, y, to, y, tone, i * 4);
          dot(to, y, tone, i * 4 + 2);
          label((x + to) / 2, y + (row ? 17 : -8), interval.toLocaleString("de-DE"), tone);
          x = to;
        });
      });
    } else if (sample.turns) {
      const x = [0, 40, 40];
      fork(23, 0);
      fork(61, 0);
      const step = 196 / Math.max(...[1, 2].map((id) => sample.turns.filter((t) => t.gameId === id).length));
      let lane = 1;
      sample.turns.forEach(({ gameId, review, task }, i) => {
        lane = gameId ?? lane;
        const y = lane === 1 ? 23 : 61;
        if (task || review) {
          const top = task ? 42 : lane === 1 ? 6 : 78;
          const end = x[lane] + step * (task && lane === 2 ? 0.2 : 0.5);
          link(x[lane], y, end, top, "accent", i);
          if (task) add("rect", { x: end - 4, y: top - 4, width: 8, height: 8, rx: 2 }, "accent", i);
          else tip(end, top, i);
          if (task) return;
        }
        link(x[lane], y, x[lane] + step, y, "quiet", i);
        x[lane] += step;
        dot(x[lane], y, review ? "quiet" : "normal", i);
      });
    } else if (sample.limit) {
      const capacity = Math.max(sample.limit, sample.active);
      const count = Math.min(5, capacity);
      const used = Math.min(sample.limit, sample.active);
      const width = 114 * used / capacity;
      for (let i = 0; i < count; i++) {
        const y = 42 + (i - (count - 1) / 2) * 16;
        const slot = Math.ceil((i + 1) * capacity / count);
        const tone = slot > sample.limit ? "warning" : slot > sample.active ? "quiet free" : "normal";
        const end = 62 + width * 0.65;
        link(12, 42, 58, y, tone, i);
        link(58, y, end, y, tone, i + 2);
        dot(58, y, tone, i + 2);
        dot(end, y, tone, i + 4);
      }
      label(200, 30, sample.active + " aktiv", "normal");
      label(200, 68, "Limit " + sample.limit, "normal");
      add("rect", { x: 143, y: 40, width: 114, height: 6, rx: 3 }, "quiet");
      if (width > 0) add("rect", { x: 143, y: 40, width, height: 6, rx: 3 }, "accent");
      if (sample.active > sample.limit) add("rect", { x: 143 + width, y: 40, width: 114 - width, height: 6, rx: 3 }, "warning");
    } else if (sample.minutes) {
      const end = 43 + 206 * sample.minutes / 60;
      for (const y of [26, 58]) {
        fork(y, 0);
        link(48, y, 250, y, "quiet", 0);
        link(48, y, end, y, "accent", 2);
        for (let i = 1; i <= 6; i++) dot(43 + 206 * i / 6, y, i * 10 <= sample.minutes ? "accent" : "quiet", i);
      }
      link(end, 12, end, 68, "accent", 5);
      label(Math.min(243, end), 81, sample.minutes + " min", "accent");
    } else {
      const end = 100 + Math.sqrt(sample.interval / 500) * 125;
      fork(24, 0);
      fork(60, 0);
      link(48, 24, 250, 24, "quiet", 1);
      for (let i = 0; i < 7; i++) dot(48 + 33 * i, 24, "normal", i);
      dot(48, 60, "warning", 1, 5);
      label(48, 80, sample.interval ? "Start" : "Ende");
      if (sample.interval) {
        link(48, 60, end, 60, "quiet free", 2);
        tip(end, 60, 6);
        link(end, 60, 250, 60, "accent", 8);
        label(end, 80, "Neu", "accent");
        label((end + 48) / 2, 50, "+" + sample.interval);
      } else label(154, 64, "Kein Ersatz", "normal");
    }
    dot(12, 42, "normal", 0, 5);
    svg.replaceChildren(elements);
  }
  function previewTraining(input, original, settings, counts) {
    const panel = document.querySelector("#self-play-preview");
    const key = input.name;
    const sample = trainingExample(key, settings, counts, original);
    const unit = key.endsWith("Percent") ? " %" : key === "sessionMinutes" ? " min" : key === "newGameEvery" ? settings[key] === 1 ? " Zug" : " Z\xFCge" : "";
    panel.querySelector("strong").textContent = input.labels[0].querySelector("span").textContent;
    panel.querySelector("b").textContent = POLICY_SETTINGS[key] ? policyValue(key, original) + " \u2192 " + policyValue(key, settings[key]) : original + " \u2192 " + settings[key] + unit;
    panel.querySelector("p").textContent = sample.text;
    const review = ["review", "spacing"].includes(POLICY_SETTINGS[key]?.group);
    const note = review && !settings.reviewPercent ? "Wiederholungen sind aus" : sample.ranking ? "Strich zeigt den bisherigen Wert" : settings[key] === original ? "aktueller Wert" : "noch nicht gespeichert";
    panel.querySelector("small").textContent = "Beispiel \xB7 " + note;
    drawTree(panel.querySelector("svg"), sample);
    panel.hidden = false;
    positionTrainingPreview(input, panel);
  }
  function positionTrainingPreview(input, panel) {
    const rect = input.labels[0].getBoundingClientRect();
    if (rect.bottom <= 0 || rect.top >= innerHeight || !rect.width) {
      panel.hidden = true;
      return;
    }
    const width = panel.offsetWidth, height = panel.offsetHeight;
    const viewport = document.documentElement.clientWidth;
    const right = rect.right + width + 14 < viewport;
    const left = rect.left > width + 14;
    const x = right ? rect.right + 8 : left ? rect.left - width - 8 : (rect.left + rect.right - width) / 2;
    const above = rect.top > height + 12 || rect.top > innerHeight - rect.bottom;
    const y = left || right ? rect.top - height / 2 : above ? rect.top - height - 8 : rect.bottom + 8;
    panel.style.left = Math.max(4, Math.min(viewport - width - 4, x)) + "px";
    panel.style.top = Math.max(4, Math.min(innerHeight - height - 4, y)) + "px";
  }

  // maia-game-app.mjs
  var STORAGE_KEY = "maiaLocalStrength";
  var BOT_LEVEL_KEY = "localBotUnlockedElo";
  var INITIAL_BOT_ELO = 1e3;
  var BOT_ELO_STEP = 10;
  var BOT_ELO_UNLOCK_INCREMENT = 50;
  var BOT_ELO_CEILINGS = { maia: 2600, maia960: 2600, nova: 2700, nova960: 2700 };
  var BOT_STYLE_KEYS = {
    maia: "maiaLocalStyle",
    maia960: "maiaLocalStyle960",
    nova: "novaLocalStyle",
    nova960: "novaLocalStyle960"
  };
  var unlockedBotElo = readUnlockedBotElo();
  var SETUP_KEY = "maiaLocalSetup";
  var SELF_PLAY_KEY = "localSelfPlay";
  var launchParams = new URLSearchParams(window.location.search);
  var selfPlay = launchParams.get("mode") === "self-play";
  var requestedEngine = launchParams.get("engine");
  var requestedVariant = launchParams.get("variant");
  var STYLE_CONTROLS = [
    { key: "elo", label: "Spielst\xE4rke (Elo)", low: "600", high: "2600", min: 600, max: 2600 },
    { key: "aggression", label: "Aggressivit\xE4t", low: "Ruhig", high: "Angriff" },
    { key: "defense", label: "Verteidigung", low: "Locker", high: "Sicher" },
    { key: "sacrifice", label: "Opferbereitschaft", low: "Material halten", high: "Initiative suchen" },
    { key: "risk", label: "Risikobereitschaft", low: "Vorhersehbar", high: "\xDCberraschend" },
    { key: "exchanges", label: "Abtauschfreude", low: "Figuren halten", high: "Tauschen" }
  ];
  var NOVA_CONTROLS = [
    { ...STYLE_CONTROLS[0], low: "800", high: "2700", min: 800, max: 2700 },
    { key: "classical", label: "Er\xF6ffnungsstil", low: "Hypermodern", high: "Klassisch" },
    STYLE_CONTROLS[1]
  ];
  var lc0Setup = document.querySelector("#lc0-setup");
  var lc0Model = document.querySelector("#lc0-model");
  var lc0Odds = document.querySelector("#lc0-odds");
  var isLc0 = () => ui.engine.value === "lc0";
  var modelId = () => ui.variant.value === "chess960" ? "t71-frc" : lc0Model.value;
  var oddsKey = () => "lc0FigureOdds:" + modelId();
  var oddsByModel = {};
  for (const [id, label] of Object.entries(LC0_MODELS)) {
    if (id !== "t71-frc") lc0Model.add(new Option(label, id));
  }
  function pieceAssetUrl(color, role) {
    const letters = { pawn: "p", knight: "n", bishop: "b", rook: "r", queen: "q", king: "k" };
    const side = color === "white" ? "w" : "b";
    const letter = letters[role];
    const path = globalThis.LichessSettings?.getPieceAsset(pieceSettings, side, letter) ?? "system_eckig/" + side + letter + ".svg";
    return chrome.runtime.getURL(path);
  }
  function renderLc0Setup() {
    lc0Setup.hidden = !isLc0();
    document.querySelector("#game-style-panel").hidden = isLc0();
    document.querySelector("#lc0-model-label").hidden = ui.variant.value === "chess960";
    if (!isLc0()) return;
    const key = oddsKey();
    const odds = oddsByModel[key] ?? {};
    renderFigureOdds(lc0Odds, odds, ui.side.value, pieceSettings, pieceAssetUrl, (next) => {
      oddsByModel[key] = next;
      void chrome.storage.local.set({ [key]: next }).catch(() => setEngineStatus("Figurenvorgabe konnte nicht gespeichert werden.", true));
      renderLc0Setup();
    });
  }
  lc0Model.addEventListener("change", () => ui.engine.dispatchEvent(new Event("change")));
  var isNova = () => ui.engine.value === "nova";
  var engineName = () => isLc0() ? LC0_MODELS[modelId()] : isNova() ? "NovaChess" : "Maia";
  var botKey = () => isNova() ? "nova" : "maia";
  var botProfileKey = (engine, variant) => variant === "chess960" ? engine + "960" : engine;
  var currentBotProfileKey = () => botProfileKey(botKey(), ui.variant.value);
  function botEloLevel(value, min, max, step = BOT_ELO_STEP) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(min, Math.min(max, Math.round(number / step) * step)) : max;
  }
  function readUnlockedBotElo(value) {
    return Object.fromEntries(Object.entries(BOT_ELO_CEILINGS).map(([bot, ceiling]) => [
      bot,
      botEloLevel(value?.[bot] ?? INITIAL_BOT_ELO, INITIAL_BOT_ELO, ceiling, BOT_ELO_UNLOCK_INCREMENT)
    ]));
  }
  function styleControls() {
    if (isLc0()) return [];
    const [elo, ...other] = isNova() ? NOVA_CONTROLS : STYLE_CONTROLS;
    const max = unlockedBotElo[currentBotProfileKey()];
    return [{ ...elo, max, high: String(max), step: BOT_ELO_STEP }, ...other];
  }
  var currentStyle = () => botStyles[currentBotProfileKey()];
  var botElo = () => {
    const style = currentStyle();
    return isNova() ? style.elo : estimateMaiaElo(style.elo, style);
  };
  var SVG_NS = "http://www.w3.org/2000/svg";
  var ratings = globalThis.LfsMaiaRating;
  var ui = {
    setup: document.querySelector("#setup-screen"),
    game: document.querySelector("#game-screen"),
    setupStyleControls: document.querySelector("#setup-style-controls"),
    gameStyleControls: document.querySelector("#game-style-controls"),
    variant: document.querySelector("#variant"),
    engine: document.querySelector("#engine"),
    side: document.querySelector("#player-side"),
    seedWrap: document.querySelector("#chess960-seed-wrap"),
    seedInput: document.querySelector("#chess960-seed"),
    engineStatus: document.querySelector("#engine-status"),
    start: document.querySelector("#start-game"),
    board: document.querySelector("#chessboard"),
    gameStatus: document.querySelector("#game-status"),
    playerLabel: document.querySelector("#player-label"),
    opponentLabel: document.querySelector("#opponent-label"),
    gameVariant: document.querySelector("#game-variant-label"),
    gameStart: document.querySelector("#game-start-label"),
    playerMark: document.querySelector("#player-mark"),
    opponentMark: document.querySelector("#opponent-mark"),
    moves: document.querySelector("#move-list"),
    promotionChoices: document.querySelector("#promotion-choices"),
    moveChoices: document.querySelector("#move-choices"),
    back: document.querySelector("#back-to-setup"),
    close: document.querySelector("#close-maia-game"),
    resign: document.querySelector("#resign-game")
  };
  var strength = ratings.createState();
  var defaultMaiaStyle = { ...normalizeMaiaStyle(DEFAULT_MAIA_STYLE), elo: INITIAL_BOT_ELO };
  var defaultNovaStyle = { elo: INITIAL_BOT_ELO, classical: 50, aggression: 50 };
  var botStyles = { maia: defaultMaiaStyle, maia960: defaultMaiaStyle, nova: defaultNovaStyle, nova960: defaultNovaStyle };
  var pieceSettings = globalThis.LichessSettings?.defaults ?? { pieceSet: "system_eckig", complexPawn: false };
  var worker = null;
  var engineReady = false;
  var nextRequestId = 1;
  var game = null;
  var selfPlayState;
  var selfPlayRevision;
  var readSelfPlayLine = createSelfPlayLineReader();
  var savingSelfPlay = false;
  var closeAfterSelfPlaySave = false;
  var selfPlayTaskTimer;
  var editingSelfPlayTask;
  var selfPlaySessionTimerInterval;
  var finishingSelfPlayTask = false;
  var pendingRequests = /* @__PURE__ */ new Map();
  var setupControls = [ui.variant, ui.side, ui.seedInput, ui.engine, lc0Model];
  var oddsMode = requestedEngine === "lc0";
  var fixedVariant = oddsMode && requestedVariant === "chess960" ? "chess960" : "standard";
  for (const option of [...ui.engine.options]) {
    if (oddsMode !== (option.value === "lc0")) option.remove();
  }
  for (const option of [...ui.variant.options]) {
    if (option.value !== fixedVariant) option.remove();
  }
  ui.variant.value = fixedVariant;
  ui.variant.closest("label").hidden = true;
  ui.engine.closest("label").hidden = oddsMode;
  ui.engine.addEventListener("change", () => {
    worker?.terminate();
    worker = null;
    engineReady = false;
    for (const request of pendingRequests.values()) request.reject(new Error("Gegner gewechselt."));
    pendingRequests.clear();
    initializeStyleControls();
    document.querySelectorAll("[data-maia-note]").forEach((note) => {
      note.hidden = isNova();
    });
    document.querySelectorAll("[data-nova-note]").forEach((note) => {
      note.hidden = !isNova();
    });
    setEngineStatus("");
  });
  var themeProperties = [
    "--c-bg-page",
    "--c-bg",
    "--c-bg-box",
    "--c-bg-high",
    "--c-bg-low",
    "--c-bg-mid",
    "--c-bg-opaque",
    "--c-bg-zebra",
    "--c-font",
    "--c-font-dim",
    "--c-font-clear",
    "--c-border",
    "--c-primary",
    "--c-primary-over",
    "--c-secondary",
    "--c-secondary-dim",
    "--c-bad",
    "--c-page-mask",
    "--lfs-button-background-active",
    "--lfs-board-light-active",
    "--lfs-board-dark-active",
    "--lfs-board-gap-active",
    "--lfs-selected-square-color",
    "--lfs-check-square-color"
  ];
  window.addEventListener("message", (event) => {
    const extensionOrigin = chrome.runtime.getURL("").replace(/\/$/, "");
    if (event.source !== window.parent || !["https://lichess.org", extensionOrigin].includes(event.origin) || event.data?.type !== "lfs-maia-theme") return;
    for (const property of themeProperties) {
      const value = event.data.variables?.[property];
      if (typeof value === "string" && CSS.supports("color", value)) document.documentElement.style.setProperty(property, value);
    }
    if (typeof event.data.fontFamily === "string" && CSS.supports("font-family", event.data.fontFamily)) {
      document.documentElement.style.setProperty("--maia-font-family", event.data.fontFamily);
    }
    document.documentElement.classList.toggle("light", event.data.light === true);
  });
  var previewPanelActive = false;
  window.addEventListener("message", (event) => {
    if (event.source !== window.parent || event.origin !== "https://lichess.org") return;
    if (event.data?.type === "lfs-maia-preview-panel") {
      previewPanelActive = event.data.active === true;
    } else if (selfPlay && event.data?.type === "lfs-maia-save-task") {
      void saveSelfPlayTask(event.data.text, event.data.seconds, event.data.showBoard).then(() => notifyParent("task-saved")).catch((error) => notifyParent("task-saved", { error: error.message }));
    } else if (selfPlay && event.data?.type === "lfs-maia-restart-session") {
      void restartSelfPlaySession();
    } else if (selfPlay && event.data?.type === "lfs-maia-clock-visible") {
      if (gameClock && event.data.clockId === clockId) {
        clockVisible = event.data.visible;
        syncGameClock();
      }
    } else if (event.data?.type === "lfs-maia-board-ready") {
      if (document.documentElement.classList.contains("maia-native-board")) return;
      document.documentElement.classList.add("maia-native-board");
      if (selfPlay && gameClock) {
        clockVisible = false;
        syncGameClock();
        lastClockDisplay = void 0;
        displayGameClock();
      }
      renderBoard();
      publishTable();
    } else if (event.data?.type === "lfs-maia-table-action" && event.data.action === "add-task" && selfPlay) {
      openSelfPlayTaskEditor();
    } else if (!game) return;
    else if (event.data?.type === "lfs-maia-style-update") {
      setMaiaStyle(event.data.style, { notify: false, persist: event.data.persist === true });
    } else if (event.data?.type === "lfs-maia-table-action") {
      const { action, index } = event.data;
      if (action === "back") ui.back.click();
      else if (action === "close" && selfPlay) ui.close.click();
      else if (action === "remove-position" && selfPlay) void saveSelfPlayMove();
      else if (action === "variation" && selfPlay) showSelfPlayVariation(index);
      else if (action === "draw" && selfPlay && event.data.gameId === game.tree.id) void saveSelfPlayMove(null, "draw");
      else if (action === "resign" && selfPlay) void saveSelfPlayMove(null, "resign");
      else if (action === "resign") finishGame("loss", "Du hast aufgegeben", "resign");
      else if (action === "promotion" || action === "move") choosePendingMove(action, index);
      else if (action === "step" && selfPlay) stepSelfPlayMove(event.data.gameId, event.data.delta);
      else if (action === "view" && Number.isInteger(index) && index >= 0 && index <= game.moves.length) {
        viewMove(index);
        return;
      } else if (action === "undo" && !game.ended && game.moves.length) {
        do {
          game.moves.pop();
          game.history.pop();
        } while (game.moves.length && game.history.at(-1).position.turn !== game.playerColor);
        const snapshot = game.history.at(-1);
        game = {
          ...game,
          position: snapshot.position.clone(),
          lastMove: snapshot.lastMove,
          thinking: false,
          selectedFrom: null,
          view: null,
          analysis: null,
          repetition: /* @__PURE__ */ new Map()
        };
        for (const { position } of game.history) {
          const key = positionKey2(position);
          game.repetition.set(key, (game.repetition.get(key) ?? 0) + 1);
        }
        ui.gameStatus.textContent = "Zug zur\xFCckgenommen";
        renderMoves();
        if (game.position.turn !== game.playerColor) void makeBotMove();
      } else if (action === "analysis") {
        game.analysis = game.analysis ? null : (game.history[game.view]?.position ?? game.position).clone();
      }
      if (["view", "undo", "analysis"].includes(action)) {
        clearPendingMoveChoice();
        renderBoard();
        publishTable();
      }
    } else if (event.data?.type === "lfs-maia-reserve-role" && game.variant === "deploymentchess") {
      selectReserveRole(event.data.role);
    } else if (event.data?.type === "lfs-maia-drop-square" && game.dropRole && game.variant === "deploymentchess") {
      const { square } = event.data;
      if (typeof square === "string" && /^[a-h][1-8]$/.test(square)) {
        handleBoardSquare(square.charCodeAt(0) - 97 + 8 * (Number(square[1]) - 1));
      }
    } else if (event.data?.type === "lfs-maia-board-move") {
      const { from, to, preview, promotion } = event.data;
      if (![from, to].every((key) => typeof key === "string" && /^[a-h][1-8]$/.test(key))) return;
      const index = (key) => key.charCodeAt(0) - 97 + 8 * (Number(key[1]) - 1);
      if (preview) {
        const position = game.analysis ?? game.history[game.view]?.position ?? game.position;
        if (preview.game !== (selfPlay ? "self:" + game.tree.id : game.previewGame) || preview.node !== (selfPlay ? selfPlaySnapshot().nodeId : game.view ?? game.moves.length) || preview.fen !== positionToFen(position).replace(/\[.*\]/, "") || game.pendingChoice || game.dropRole) return;
      }
      if (game.analysis && !selfPlay) {
        const moves2 = getLegalMoves(game.analysis).filter((move) => move.from === index(from) && boardMoveDestination(game.analysis, move, game.variant) === index(to) && (!promotion || move.promotion === promotion));
        if (moves2.length === 1) game.analysis.play(moves2[0]);
        else if (moves2.length) requestMoveChoice(moves2);
        renderBoard();
        return;
      }
      if (selfPlay && game.pendingChoice) return;
      game.dropRole = null;
      game.selectedFrom = index(from);
      handleBoardSquare(index(to), promotion);
      if (!savingSelfPlay) renderBoard();
    }
  });
  globalThis.LichessSnapshotShortcut(
    () => document.documentElement.classList.contains("maia-native-board") && game,
    () => window.parent.postMessage({ type: "lfs-maia-preview-shortcut", key: "Control" }, "https://lichess.org")
  );
  window.addEventListener("keydown", (event) => {
    if (!game || event.isComposing || event.target?.isContentEditable || event.target?.closest?.(
      "textarea, [role=textbox], input:not([type=button],[type=submit],[type=checkbox],[type=radio],[type=range])"
    )) return;
    const { key, code, location: location2, repeat, ctrlKey, metaKey, altKey, shiftKey } = event;
    const plain = !ctrlKey && !metaKey && !altKey && !shiftKey && !event.target?.closest?.("select");
    const step = plain && (key === "ArrowLeft" || key === "ArrowRight") && !event.target?.closest?.("input");
    if (!document.documentElement.classList.contains("maia-native-board")) {
      if (step && selfPlay) {
        event.preventDefault();
        stepSelfPlayMove(game.tree.id, key === "ArrowLeft" ? -1 : 1);
      }
      return;
    }
    const snapshot = previewPanelActive && plain && (key === "ArrowUp" || key === "ArrowDown") && !event.target?.closest?.("input");
    if (step || snapshot) event.preventDefault();
    else if (key !== "AltGraph" && code !== "AltRight" && !(key === "Alt" && location2 === 2) && key.toLowerCase() !== "p") return;
    window.parent.postMessage({
      type: "lfs-maia-preview-shortcut",
      key,
      code,
      location: location2,
      repeat,
      ctrlKey,
      metaKey,
      altKey,
      shiftKey
    }, "https://lichess.org");
  }, true);
  function publishTable() {
    if (!game || !document.documentElement.classList.contains("maia-native-board")) return;
    const choices = (type) => game.pendingChoice?.type === type ? game.pendingChoice.labels : [];
    window.parent.postMessage({
      type: "lfs-maia-table",
      status: game.analysis ? "Lokale Analyse" : ui.gameStatus.textContent,
      gameId: selfPlay ? game.tree.id : void 0,
      moves: game.moves.map((move) => move.san),
      resign: selfPlay ? !savingSelfPlay && canRemoveSelfPlayPosition() : !ui.resign.hidden,
      pgn: game.pgn,
      ply: game.view ?? game.moves.length,
      color: game.playerColor,
      endReason: game.endReason,
      names: game.names,
      analysis: !!game.analysis,
      undo: !selfPlay && !game.ended && game.moves.length > 0,
      choices: choices("move"),
      variations: selfPlay ? currentSelfPlayContinuations() : void 0,
      canRemovePosition: selfPlay && !savingSelfPlay && canRemoveSelfPlayPosition(),
      sessionTimer: selfPlay ? selfPlaySessionTimerConfig() : void 0
    }, "https://lichess.org");
  }
  new MutationObserver(publishTable).observe(ui.game, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden"] });
  function setEngineStatus(message, isError = false) {
    ui.engineStatus.textContent = message;
    ui.engineStatus.dataset.error = String(isError);
  }
  function setSetupDisabled(disabled) {
    for (const control of setupControls) control.disabled = disabled;
    ui.start.disabled = disabled;
  }
  function initializeStyleControls() {
    renderLc0Setup();
    const id = isLc0() ? modelId() : botKey();
    const info = opponentInfo[id];
    document.querySelector("#opponent-info-title").textContent = info.title ?? LC0_MODELS[id].split(" \xB7 ")[0];
    document.querySelector("#opponent-info-training").textContent = info.training;
    document.querySelector("#opponent-info-technique").textContent = info.technique;
    document.querySelector("#opponent-info-source").href = info.source;
    for (const container of [ui.setupStyleControls, ui.gameStyleControls]) {
      container.replaceChildren();
      for (const control of styleControls()) {
        const label = document.createElement("label");
        label.className = "maia-style-control";
        const heading = document.createElement("span");
        heading.className = "maia-style-control-heading";
        const name = document.createElement("span");
        name.textContent = control.label;
        const output = document.createElement("output");
        output.dataset.maiaStyleValue = control.key;
        heading.append(name);
        const input = document.createElement("input");
        input.type = "range";
        input.min = String(control.min ?? 0);
        input.max = String(control.max ?? 100);
        input.step = String(control.step ?? 1);
        input.dataset.maiaStyle = control.key;
        input.setAttribute("aria-label", control.label);
        input.addEventListener("input", () => setMaiaStyle({ ...currentStyle(), [control.key]: input.value }));
        input.addEventListener("change", persistMaiaStyle);
        const range = document.createElement("span");
        range.className = "maia-style-control-range";
        const low = document.createElement("span");
        low.textContent = control.low;
        const high = document.createElement("span");
        high.textContent = control.high;
        range.append(low, high);
        label.append(heading, input, output, range);
        container.append(label);
      }
    }
    syncStyleControls();
  }
  function syncStyleControls() {
    for (const container of [ui.setupStyleControls, ui.gameStyleControls]) {
      for (const input of container.querySelectorAll("[data-maia-style]")) {
        input.value = String(currentStyle()[input.dataset.maiaStyle]);
        container.querySelector(`[data-maia-style-value="${input.dataset.maiaStyle}"]`).textContent = `${input.value}${input.dataset.maiaStyle === "elo" ? " Elo" : "%"}`;
      }
    }
  }
  function normalizeMaiaBotStyle(value, profile, fallback = defaultMaiaStyle) {
    return {
      ...normalizeMaiaStyle(value),
      elo: botEloLevel(value.elo ?? fallback.elo, STYLE_CONTROLS[0].min, unlockedBotElo[profile])
    };
  }
  function normalizeNovaStyle(value, profile, fallback = defaultNovaStyle) {
    return Object.fromEntries(NOVA_CONTROLS.map(({ key, min = 0, max = 100 }) => {
      if (key === "elo") return [key, botEloLevel(value.elo ?? fallback.elo, min, unlockedBotElo[profile])];
      const number = Number(value[key]);
      return [key, Number.isFinite(number) ? Math.max(min, Math.min(max, Math.round(number))) : fallback[key]];
    }));
  }
  function setMaiaStyle(value, { notify = true, persist = false } = {}) {
    const profile = currentBotProfileKey();
    const next = isNova() ? normalizeNovaStyle(value, profile, currentStyle()) : normalizeMaiaBotStyle(value, profile, currentStyle());
    if (Object.keys(next).every((key) => next[key] === currentStyle()[key])) {
      if (persist) persistMaiaStyle();
      return;
    }
    botStyles[profile] = next;
    if (game) {
      if (!game.ended) game.lowestBotElo = Math.min(game.lowestBotElo, next.elo);
      game.style = { ...next };
      game.styleRevision += 1;
      game.botRating = botElo();
      updateGameLabels();
    }
    syncStyleControls();
    if (notify) notifyParent("style-state", { style: currentStyle(), controls: styleControls() });
    if (persist) persistMaiaStyle();
  }
  function persistMaiaStyle() {
    void chrome.storage.local.set({ [BOT_STYLE_KEYS[currentBotProfileKey()]]: currentStyle() }).catch(() => {
      setEngineStatus("Dein Spielstil konnte nicht gespeichert werden.", true);
    });
  }
  function notifyParent(type, payload = {}) {
    if (window.parent !== window) window.parent.postMessage({ type: `lfs-maia-${type}`, ...payload }, "*");
  }
  function notifyResultSound(result) {
    const name = result === "win" ? "victory" : result === "loss" ? "defeat" : "draw";
    notifyParent("sound", { name });
  }
  function saveStrength() {
    return chrome.storage.local.set({ [STORAGE_KEY]: strength });
  }
  chrome.storage.onChanged?.addListener((changes, area) => {
    if (area === "local" && changes.soundReverb) {
      globalThis.LichessReverb?.configure(changes.soundReverb.newValue ?? globalThis.LichessSettings?.defaults.soundReverb);
    }
  });
  async function loadSettings() {
    const keys = Object.keys(globalThis.LichessSettings?.defaults ?? {});
    const stored = await chrome.storage.local.get([...selfPlay ? [SELF_PLAY_KEY] : [STORAGE_KEY, SETUP_KEY, ...Object.values(BOT_STYLE_KEYS), BOT_LEVEL_KEY, ...Object.keys(LC0_MODELS).map((id) => "lc0FigureOdds:" + id)], ...keys]);
    if (globalThis.LichessSettings) pieceSettings = globalThis.LichessSettings.normalize(stored);
    globalThis.LichessReverb?.configure(pieceSettings.soundReverb);
    if (selfPlay) return loadSelfPlay(stored[SELF_PLAY_KEY]);
    strength = stored[STORAGE_KEY] ? ratings.normalizeState(stored[STORAGE_KEY]) : ratings.createState();
    unlockedBotElo = readUnlockedBotElo(stored[BOT_LEVEL_KEY]);
    botStyles = Object.fromEntries(Object.entries(BOT_STYLE_KEYS).map(([profile, key]) => {
      const normalize = profile.startsWith("nova") ? normalizeNovaStyle : normalizeMaiaBotStyle;
      return [profile, normalize(stored[key] ?? {}, profile)];
    }));
    for (const id of Object.keys(LC0_MODELS)) oddsByModel["lc0FigureOdds:" + id] = stored["lc0FigureOdds:" + id] ?? {};
    const setup = stored[SETUP_KEY];
    if ([...lc0Model.options].some((option) => option.value === setup?.lc0Model)) lc0Model.value = setup.lc0Model;
    if (setup) {
      for (const key of ["engine", "side"]) {
        if ([...ui[key].options].some((option) => option.value === setup[key])) ui[key].value = setup[key];
      }
      ui.seedInput.value = typeof setup.seed === "string" ? setup.seed : "";
    }
    if ([...ui.engine.options].some((option) => option.value === requestedEngine)) ui.engine.value = requestedEngine;
    syncVariantSetup();
    ui.engine.dispatchEvent(new Event("change"));
    syncStyleControls();
    if (!stored[STORAGE_KEY]) await saveStrength();
  }
  function setThinking(isThinking) {
    if (game) game.thinking = isThinking;
    ui.gameStatus.textContent = isThinking ? `${engineName()} berechnet den Zug \u2026` : game?.ended ? ui.gameStatus.textContent : "Du bist am Zug";
    renderBoard();
  }
  var reserveNames = { king: "K\xF6nig", queen: "Dame", rook: "Turm", bishop: "L\xE4ufer", knight: "Springer", pawn: "Bauer" };
  function deploymentReserve(position, playableTurn = false) {
    if (game.variant !== "deploymentchess") return null;
    return Object.fromEntries(["white", "black"].map((color) => [color, DEPLOYMENT_ROLES.map((role) => ({
      role,
      label: reserveNames[role],
      count: position.pockets[color][role],
      enabled: playableTurn && !game.pendingChoice && color === position.turn && position.dropTargets(role).nonEmpty(),
      selected: playableTurn && color === position.turn && game.dropRole === role
    }))]));
  }
  function selectReserveRole(role) {
    if (savingSelfPlay || game.pendingChoice || !canRemoveSelfPlayPosition() || !DEPLOYMENT_ROLES.includes(role) || selfPlaySnapshot().position.dropTargets(role).isEmpty()) return;
    game.dropRole = game.dropRole === role && role !== "king" ? null : role;
    game.selectedFrom = null;
    renderBoard();
  }
  var stopLocalFlip;
  function renderBoard({ flip = false, entering = false, committedMove, soundSan, finishedTransition = false } = {}) {
    if (!game) return;
    stopLocalFlip?.();
    const snapshot = game.history[game.view];
    const source = game.analysis ?? snapshot?.position ?? game.position;
    resetResignConfirmation();
    const orientation = selfPlay ? game.position.turn : game.playerColor;
    const position = committedMove ? source.clone() : source;
    if (committedMove) position.play(committedMove);
    const lastMove = committedMove ? { from: committedMove.from, to: boardMoveDestination(source, committedMove, game.variant) } : game.analysis ? null : snapshot ? snapshot.lastMove : game.lastMove;
    const playableTurn = selfPlay ? !savingSelfPlay && canRemoveSelfPlayPosition() : canPlayBotPosition(position);
    const reserve = deploymentReserve(position, playableTurn);
    const dropTargets = playableTurn && game.dropRole ? [...position.dropTargets(game.dropRole)] : [];
    const endgame = game.ended && game.view === null && !game.analysis ? { reason: game.endReason, winner: game.winner ?? "draw" } : null;
    if (document.documentElement.classList.contains("maia-native-board")) {
      const promotion = game.pendingChoice?.type === "promotion" ? game.pendingChoice : null;
      const playable = !promotion && (!!game.analysis || playableTurn);
      const dests = /* @__PURE__ */ new Map();
      for (const move of playable && !game.dropRole ? getLegalMoves(position) : []) {
        const from = squareName(move.from);
        const to = squareName(boardMoveDestination(position, move, game.variant));
        if (!dests.has(from)) dests.set(from, []);
        if (!dests.get(from).includes(to)) dests.get(from).push(to);
      }
      window.parent.postMessage({
        type: "lfs-maia-board-state",
        flip,
        entering,
        finishedTransition,
        previewGame: selfPlay ? "self:" + game.tree.id : game.previewGame,
        previewNode: selfPlay ? selfPlaySnapshot().nodeId : game.view ?? game.moves.length,
        soundSan: committedMove ? makeSan(source, committedMove) : soundSan,
        beforeFlip: !!committedMove,
        clockId: gameClock && !savingSelfPlay ? clockId : null,
        fen: positionToFen(position).replace(/\[.*\]/, ""),
        replay: selfPlay && flip ? game.history.slice(-11, -1).map((entry) => ({
          fen: positionToFen(entry.position).replace(/\[.*\]/, ""),
          lastMove: entry.lastMove && [entry.lastMove.from, entry.lastMove.to].filter(Number.isInteger).map(squareName),
          reserve: deploymentReserve(entry.position),
          check: entry.position.isCheck(),
          turn: entry.position.turn
        })) : void 0,
        orientation,
        turn: position.turn,
        check: position.isCheck(),
        lastMove: lastMove && [lastMove.from, lastMove.to].filter(Number.isInteger).map(squareName),
        color: playable ? position.turn : void 0,
        dests: [...dests],
        variant: game.variant,
        endgame,
        pendingPromotion: game.pendingChoice?.type === "promotion",
        promotion: promotion?.labels,
        promotionPieces: promotion?.moves.map((move) => move.promotion),
        promotionSquare: promotion && squareName(promotion.moves[0].to),
        reserve,
        dropTargets: dropTargets.map(squareName)
      }, "https://lichess.org");
      return;
    }
    if (soundSan || committedMove) notifyParent("sound", { san: soundSan ?? makeSan(source, committedMove), beforeFlip: !!committedMove });
    const reserveElement = document.querySelector("#self-play-reserve");
    reserveElement.hidden = !reserve;
    reserveElement.replaceChildren();
    if (reserve) {
      for (const { role, label, count, enabled, selected } of reserve[selfPlay ? position.turn : orientation]) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label + " \xD7 " + count;
        button.disabled = !enabled;
        button.setAttribute("aria-pressed", selected);
        button.onclick = () => selectReserveRole(role);
        reserveElement.append(button);
      }
    }
    if (selfPlay) {
      const top = orientation === "white" ? "black" : "white";
      ui.playerLabel.textContent = orientation === "white" ? "Du \xB7 Wei\xDF" : "Du \xB7 Schwarz";
      ui.opponentLabel.textContent = top === "white" ? "Du \xB7 Wei\xDF" : "Du \xB7 Schwarz";
      ui.playerMark.className = `maia-player-mark maia-${orientation}-mark`;
      ui.opponentMark.className = `maia-player-mark maia-${top}-mark`;
    }
    const legal = playableTurn && game.selectedFrom !== null ? getLegalMoves(position).filter((move) => move.from === game.selectedFrom) : [];
    const legalTargets = /* @__PURE__ */ new Set([...dropTargets, ...legal.map((move) => boardMoveDestination(position, move, game.variant))]);
    const checkedKing = position.isCheck() ? position.board.kingOf(position.turn) : void 0;
    const fragment = document.createDocumentFragment();
    for (let row = 0; row < 8; row += 1) {
      for (let column = 0; column < 8; column += 1) {
        const rank = orientation === "white" ? 7 - row : row;
        const file = orientation === "white" ? column : 7 - column;
        const square = rank * 8 + file;
        const piece = position.board.get(square);
        const button = document.createElement("button");
        const moved = lastMove && (square === lastMove.from || square === lastMove.to);
        button.type = "button";
        button.className = `maia-square ${(file + rank) % 2 === 0 ? "maia-square-dark" : "maia-square-light"}`;
        button.dataset.square = String(square);
        button.setAttribute("role", "gridcell");
        const roleNames = { pawn: "Bauer", knight: "Springer", bishop: "L\xE4ufer", rook: "Turm", queen: "Dame", king: "K\xF6nig" };
        button.setAttribute("aria-label", `${squareName(square)}${piece ? `, ${piece.color === "white" ? "wei\xDFer" : "schwarzer"} ${roleNames[piece.role]}` : ""}`);
        if (moved) button.classList.add("maia-square-last");
        if (square === game.selectedFrom) button.classList.add("maia-square-selected");
        if (square === checkedKing) button.classList.add("maia-square-check");
        if (legalTargets.has(square)) {
          button.classList.add("maia-square-legal");
          if (piece) button.classList.add("maia-square-occupied");
        }
        if (piece) {
          const image = document.createElement("img");
          image.src = pieceAssetUrl(piece.color, piece.role);
          image.alt = "";
          image.draggable = false;
          image.dataset.color = piece.color;
          if (piece.color !== orientation) image.style.rotate = "180deg";
          button.append(image);
        }
        const endgameGlyph = piece?.role === "king" ? endgameGlyphForColor(endgame, piece.color) : void 0;
        if (endgameGlyph) {
          const badge = document.createElementNS(SVG_NS, "svg");
          badge.setAttribute("class", "maia-endgame-glyph");
          badge.setAttribute("viewBox", "0 0 100 100");
          badge.setAttribute("aria-hidden", "true");
          badge.innerHTML = endgameGlyphSvg(endgameGlyph);
          button.append(badge);
        }
        if (column === 0) {
          const rankLabel = document.createElement("span");
          rankLabel.className = "maia-coordinate maia-rank-coordinate";
          rankLabel.textContent = String(rank + 1);
          button.append(rankLabel);
        }
        if (row === 7) {
          const fileLabel = document.createElement("span");
          fileLabel.className = "maia-coordinate maia-file-coordinate";
          fileLabel.textContent = String.fromCharCode(97 + file);
          button.append(fileLabel);
        }
        fragment.append(button);
      }
    }
    const lineColor = orientation === "black" ? pieceSettings.blackPieceColor : pieceSettings.whitePieceColor;
    function showPosition() {
      ui.board.dataset.turnColor = lineColor;
      ui.board.replaceChildren(fragment);
      ui.board.setAttribute("aria-label", `Schachbrett, ${orientation === "white" ? "Wei\xDFe" : "Schwarze"} Ansicht`);
      return ui.board;
    }
    if ((flip || entering) && canFlipBoard(ui.board, pieceSettings)) {
      ui.board.inert = true;
      let intro;
      const finish = () => {
        ui.board.inert = false;
        stopLocalFlip = null;
        syncGameClock();
      };
      const stop = animateBoardFlip(ui.board, pieceSettings, () => {
        showPosition();
        if (gameClock) intro = createClockIntro(ui.board, pieceSettings, orientation, true);
        return ui.board;
      }, () => {
        if (!intro) return finish();
        stopLocalFlip = () => {
          intro.remove();
          finish();
        };
        intro.expand(ui.board, null, finish);
      }, { from: ui.board.dataset.turnColor ?? lineColor, to: lineColor }, finishedTransition, entering);
      stopLocalFlip = () => {
        intro?.remove();
        intro = null;
        stop();
      };
    } else {
      showPosition();
      if (selfPlay) requestAnimationFrame(syncGameClock);
    }
  }
  function renderMoves() {
    if (selfPlay && document.documentElement.classList.contains("maia-native-board")) return;
    const fragment = document.createDocumentFragment();
    for (let index = 0; index < game.moves.length; index += 2) {
      const number = document.createElement("li");
      number.className = "maia-move-number";
      number.textContent = `${Math.floor(index / 2) + 1}.`;
      const white = document.createElement("li");
      white.className = `maia-move${index === game.moves.length - 1 ? " maia-move-latest" : ""}`;
      white.textContent = game.moves[index].san;
      const black = document.createElement("li");
      black.className = `maia-move${index + 1 === game.moves.length - 1 ? " maia-move-latest" : ""}`;
      black.textContent = game.moves[index + 1]?.san ?? "";
      fragment.append(number, white, black);
    }
    ui.moves.replaceChildren(fragment);
    if (selfPlay && !document.documentElement.classList.contains("maia-native-board")) {
      [...ui.moves.querySelectorAll(".maia-move")].slice(0, game.moves.length).forEach((item, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "button button-metal";
        button.textContent = item.textContent;
        button.onclick = () => viewMove(index + 1);
        item.replaceChildren(button);
      });
    }
    ui.moves.scrollTop = ui.moves.scrollHeight;
  }
  function updateGameLabels() {
    ui.playerLabel.textContent = `Du \xB7 ${game.playerRating}`;
    ui.opponentLabel.textContent = isLc0() ? engineName() : `${engineName()} \xB7 ${game.botRating}`;
    const opponentColor = game.playerColor === "white" ? "black" : "white";
    ui.playerMark.className = `maia-player-mark maia-${game.playerColor}-mark`;
    ui.opponentMark.className = `maia-player-mark maia-${opponentColor}-mark`;
  }
  function startGame(setup) {
    const playerColor = setup.playerColor;
    game = {
      previewGame: "bot:" + crypto.randomUUID(),
      variant: setup.variant,
      seed: setup.seed,
      position: positionFromFen(setup.fen),
      playerColor,
      playerRating: setup.playerRating,
      botRating: setup.botRating,
      style: { ...currentStyle() },
      engine: botKey(),
      lowestBotElo: currentStyle().elo,
      styleRevision: 0,
      moves: [],
      selectedFrom: null,
      lastMove: null,
      repetition: /* @__PURE__ */ new Map(),
      thinking: false,
      ended: false,
      pendingChoice: null
    };
    game.repetition.set(positionKey2(game.position), 1);
    game.history = [{ position: game.position.clone(), lastMove: null }];
    game.view = null;
    ui.setup.hidden = true;
    ui.game.hidden = false;
    ui.resign.hidden = false;
    document.documentElement.dataset.maiaPlaying = "true";
    ui.gameVariant.textContent = setup.variant === "chess960" ? "Chess960" : "Schach";
    ui.gameStart.textContent = setup.seed === null ? "" : `Start ${setup.seed}`;
    ui.gameStatus.textContent = game.position.turn === playerColor ? "Du bist am Zug" : `${engineName()} berechnet den Zug \u2026`;
    updateGameLabels();
    renderMoves();
    renderBoard();
    notifyParent("style-state", { style: currentStyle(), controls: styleControls() });
    notifyParent("game-started");
    if (game.position.turn !== playerColor) void makeBotMove();
  }
  function positionKey2(position) {
    return positionToFen(position).split(" ").slice(0, 4).join(" ");
  }
  function selfPlaySnapshot() {
    return game.history[game.view] ?? game.history.at(-1);
  }
  function selfPlayNode() {
    return game.tree.nodes[selfPlaySnapshot().nodeId];
  }
  function canRemoveSelfPlayPosition() {
    const node = selfPlayNode();
    return !node.terminal && !node.excluded;
  }
  function currentSelfPlayContinuations() {
    const { nodeId, position } = selfPlaySnapshot();
    return selfPlayContinuations(game.tree, nodeId, position);
  }
  function renderSelfPlayStatus() {
    renderSelfPlayTaskCount();
    const target = document.querySelector('#self-play-settings input[name="maxGames"]');
    renderSelfPlaySetting(target);
    const { nodeId, position } = selfPlaySnapshot();
    const color = position.turn === "white" ? "Wei\xDF" : "Schwarz";
    const variations = currentSelfPlayContinuations();
    const previous = selfPlayState.lastResult;
    const result = previous ? " \xB7 " + gameResultText(previous) : "";
    ui.gameStatus.textContent = `Partie ${game.tree.id} \xB7 ${game.variant === "deploymentchess" ? "Platzierschach \xB7 " : game.variant === "chess960" ? "Chess960 \xB7 " : ""}${selfPlayNode().terminal ? "Variante beendet" : `${color} am Zug`}${variations.length ? " \xB7 Wiederholung" : ""}${result}`;
    const select = document.querySelector("#self-play-continuations");
    select.replaceChildren(new Option("Fortsetzung ansehen", ""), ...variations.map(({ san, id }) => new Option(san, String(id))));
    select.hidden = !variations.length;
    document.querySelector("#self-play-remove").disabled = !canRemoveSelfPlayPosition();
    ui.resign.hidden = !canRemoveSelfPlayPosition();
    ui.gameStart.textContent = `Partie ${game.tree.id} \xB7 ${nodeId === 0 ? "Grundstellung" : `Halbzug ${game.view ?? game.moves.length}`}`;
  }
  function renderSelfPlayTaskCount() {
    const count = document.querySelector("#self-play-task-count");
    const total = selfPlayState.tasks.length;
    if (count) count.textContent = `${total} ${total === 1 ? "Aufgabe" : "Aufgaben"} im Fundus`;
  }
  function renderSelfPlaySetting(input) {
    const value = Number(input.value);
    let text;
    switch (input.name) {
      case "maxGames":
        text = `${selfPlayGameCount(selfPlayState)} / ${value}`;
        break;
      case "newGameEvery":
        text = value ? `${value} ${value === 1 ? "Zug" : "Z\xFCge"}` : "Aus";
        break;
      case "sessionMinutes":
        text = `${value} min`;
        break;
      case "reviewPercent":
      case "taskPercent":
        text = `${value} %`;
        break;
      default:
        text = policyValue(input.name, value);
    }
    input.nextElementSibling.textContent = text;
    input.setAttribute("aria-valuetext", text);
  }
  function stepSelfPlayMove(gameId, delta) {
    if (gameId !== game.tree.id || delta !== -1 && delta !== 1) return;
    const next = (game.view ?? game.moves.length) + delta;
    if (next >= 0 && next <= game.moves.length) viewMove(next);
  }
  function viewMove(index) {
    if (savingSelfPlay || selfPlay && !freezeGameClock()) return;
    game.view = index === game.moves.length ? null : index;
    game.analysis = null;
    game.selectedFrom = null;
    clearPendingMoveChoice();
    if (selfPlay) {
      prepareGameClock();
      renderSelfPlayStatus();
    }
    renderBoard();
    publishTable();
  }
  var variantPicker = document.querySelector("#self-play-variants");
  var gameClock;
  var clockInterval;
  var lastClockDisplay;
  var clockId = 0;
  var clockVisible = false;
  var fallbackBoardVisible = false;
  function gameResultText({ gameId, winner, reason }) {
    const result = winner ? (winner === "white" ? "Wei\xDF" : "Schwarz") + " gewinnt" : "Remis";
    return "Partie " + gameId + " \xB7 " + result + (reason === "outoftime" ? winner ? " auf Zeit" : " nach Zeitablauf" : "");
  }
  function displayGameClock() {
    const clock = game?.tree?.clock;
    const turn = gameClock?.turn;
    const remaining = gameClock?.read();
    const running = gameClock?.running;
    const key = turn && [clockId, running, clockText(remaining)].join("/");
    if (key === lastClockDisplay) return;
    lastClockDisplay = key;
    const times = turn ? { ...clock, [turn]: remaining } : null;
    const bottom = game?.position.turn;
    const top = bottom === "white" ? "black" : "white";
    const players = times && [top, bottom].map((color) => ({
      color,
      text: clockText(times[color]),
      remainingMs: times[color],
      maximumMs: Math.max(clock.initialMs, clock[color]),
      running: running && turn === color
    }));
    notifyParent("game-clock", { clockId, players });
    for (const [i, side] of ["top", "bottom"].entries()) {
      const time = document.getElementById("self-play-clock-" + side);
      if (time.hidden !== !players) time.hidden = !players;
      if (players) {
        if (!time.firstChild) time.append(document.createTextNode(""));
        time.firstChild.data = players[i].text;
        time.toggleAttribute("data-running", players[i].running);
      }
    }
  }
  function pauseGameClock() {
    clearInterval(clockInterval);
    gameClock?.pause();
  }
  function freezeGameClock() {
    pauseGameClock();
    if (gameClock?.read() !== 0) return true;
    void saveSelfPlayMove();
    return false;
  }
  function prepareGameClock() {
    pauseGameClock();
    clockId++;
    clockVisible = false;
    gameClock = game.tree.clock && canRemoveSelfPlayPosition() ? turnClock(game.tree.clock, selfPlaySnapshot().position.turn) : null;
    displayGameClock();
  }
  function saveClockSnapshot() {
    if (!gameClock || savingSelfPlay) return;
    const { step } = selfPlayState;
    const { id, clock } = game.tree;
    const remaining = { ...clock };
    return updateSelfPlay((state) => {
      if (state.step !== step || state.active?.gameId !== id) return null;
      mergeClock(state.games[id - 1], remaining);
      return true;
    }, false);
  }
  function mergeClock(tree, clock) {
    if (!tree.clock || !clock) return;
    for (const color of ["white", "black"]) tree.clock[color] = Math.min(tree.clock[color], clock[color]);
  }
  function syncGameClock() {
    if (!gameClock || savingSelfPlay) return;
    const native = document.documentElement.classList.contains("maia-native-board");
    const visible = native ? clockVisible : fallbackBoardVisible && !stopLocalFlip;
    const run = !!visible && !document.hidden && !document.querySelector("dialog[open]");
    if (gameClock.running === run) return;
    if (run) {
      gameClock.start();
      clockInterval = setInterval(() => {
        if (gameClock.read() === 0) void saveSelfPlayMove();
        else displayGameClock();
      }, 50);
    } else {
      if (!freezeGameClock()) return;
      saveClockSnapshot()?.catch(console.warn);
    }
    displayGameClock();
  }
  function showSelfPlayPosition({ gameId, nodeId }, flip = false, finishedTransition = false, entering = false) {
    clearInterval(selfPlayTaskTimer);
    selfPlayTaskTimer = void 0;
    finishingSelfPlayTask = false;
    document.querySelector(".maia-task-board").hidden = true;
    document.querySelector("#self-play-task-card").hidden = true;
    document.querySelector(".maia-board-layout").hidden = false;
    if (!entering || !document.documentElement.classList.contains("maia-native-board")) {
      notifyParent("task-state", { active: false });
    }
    clearPendingMoveChoice();
    const tree = selfPlayState.games[gameId - 1];
    const line = readSelfPlayLine(tree, nodeId);
    const { position, lastMove } = line.history.at(-1);
    game = {
      ...line,
      tree,
      position,
      lastMove,
      variant: tree.variant ?? "standard",
      view: null,
      selectedFrom: null,
      dropRole: position.pockets?.[position.turn].king ? "king" : null
    };
    prepareGameClock();
    renderBoard({ flip, finishedTransition, entering });
    renderSelfPlayStatus();
    renderMoves();
    publishTable();
  }
  function formatSelfPlayTaskTime(milliseconds) {
    const total = Math.ceil(Math.max(0, milliseconds) / 1e3);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor(total % 3600 / 60);
    const seconds = total % 60;
    return [hours, minutes, seconds].map((value) => String(value).padStart(2, "0")).join(":");
  }
  function formatSelfPlaySessionTime(milliseconds) {
    const total = Math.ceil(Math.max(0, milliseconds) / 1e3);
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  }
  function selfPlaySessionTimerConfig() {
    const enabled = selfPlayState?.settings.sessionTimer === true && Number.isSafeInteger(selfPlayState.sessionStartedAt);
    return {
      enabled,
      startedAt: enabled ? selfPlayState.sessionStartedAt : null,
      durationMs: enabled ? selfPlayState.settings.sessionMinutes * 6e4 : 0
    };
  }
  function playSelfPlayTimerSound() {
    void chrome.runtime.sendMessage({
      type: "lfs-audio-play",
      url: chrome.runtime.getURL("sounds/win.wav"),
      volume: 1
    }).then((response) => {
      if (!response?.ok) console.warn("Timer-Ton konnte nicht abgespielt werden.");
    }).catch(console.warn);
  }
  function completeSelfPlaySessionTimer(deadline) {
    const key = String(deadline);
    if (sessionStorage.getItem("selfPlayTimerSound") === key) return false;
    sessionStorage.setItem("selfPlayTimerSound", key);
    playSelfPlayTimerSound();
    notifyParent("session-ended");
    return true;
  }
  function refreshSelfPlaySessionClock() {
    if (!selfPlayState) return;
    clearInterval(selfPlaySessionTimerInterval);
    selfPlaySessionTimerInterval = void 0;
    const timer = selfPlaySessionTimerConfig();
    const clocks = document.querySelectorAll(".maia-self-play-session-clock");
    for (const clock of clocks) clock.hidden = !timer.enabled;
    notifyParent("session-timer", { sessionTimer: timer });
    if (!timer.enabled) return;
    const update = () => {
      const deadline = timer.startedAt + timer.durationMs;
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        clearInterval(selfPlaySessionTimerInterval);
        selfPlaySessionTimerInterval = void 0;
        if (!selfPlayState.active?.taskId) completeSelfPlaySessionTimer(deadline);
      }
      for (const clock of clocks) {
        clock.querySelector("time").textContent = formatSelfPlaySessionTime(remaining);
        clock.querySelector("button").hidden = remaining > 0;
      }
    };
    selfPlaySessionTimerInterval = window.setInterval(update, 250);
    update();
  }
  function showSelfPlayTask({ taskId, startedAt }, flip = false, finishedTransition = false) {
    const task = selfPlayState.tasks[taskId - 1];
    if (!task) return;
    renderSelfPlayTaskCount();
    game = null;
    clearInterval(selfPlayTaskTimer);
    finishingSelfPlayTask = false;
    document.querySelector(".maia-board-layout").hidden = true;
    const card = document.querySelector("#self-play-task-card");
    card.hidden = false;
    card.style.setProperty("--task-knight", `url("${pieceAssetUrl("white", "knight")}")`);
    card.style.setProperty("--task-white", pieceSettings.whitePieceColor);
    card.style.setProperty("--task-black", pieceSettings.blackPieceColor);
    card.style.setProperty("--task-round", String(pieceSettings.boardRoundPercent / 100));
    document.querySelector("#self-play-task-text").textContent = task.text;
    document.querySelector("#self-play-task-text").scrollTop = 0;
    ui.gameVariant.textContent = "Aufgabe";
    ui.gameStart.textContent = `Aufgabe ${task.id}`;
    ui.gameStatus.textContent = "Die Zeit l\xE4uft";
    const board = document.querySelector(".maia-task-board");
    board.hidden = task.showBoard !== true;
    if (!board.hidden && !board.firstElementChild.childElementCount) {
      for (let square = 0; square < 64; square += 1) {
        const cell = document.createElement("span");
        cell.className = (Math.floor(square / 8) + square) % 2 ? "maia-square-dark" : "maia-square-light";
        board.firstElementChild.append(cell);
      }
    }
    notifyParent("task-state", { active: true, showBoard: task.showBoard === true, flip, finishedTransition });
    const outline = document.querySelector("#self-play-task-outline");
    const time = document.querySelector("#self-play-task-remaining");
    const editor = document.querySelector("#self-play-task-editor");
    const white = pieceSettings.whitePieceColor ?? "white";
    const black = pieceSettings.blackPieceColor ?? "black";
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateTimer = () => {
      const elapsed = Math.max(0, Date.now() - startedAt);
      const remaining = Math.max(0, task.durationMs - elapsed);
      outline.setAttribute("stroke-dasharray", `${100 * remaining / task.durationMs} 100`);
      const mix = reducedMotion.matches ? 50 : 50 + 50 * Math.sin(elapsed / 4e3 * 2 * Math.PI);
      outline.style.stroke = `color-mix(in oklch, ${white} ${mix}%, ${black})`;
      const formatted = formatSelfPlayTaskTime(remaining);
      if (time.textContent !== formatted) time.textContent = formatted;
      if (remaining <= 0 && !(editor.open && editingSelfPlayTask)) void expireSelfPlayTask(taskId, startedAt);
    };
    selfPlayTaskTimer = window.setInterval(updateTimer, 40);
    updateTimer();
  }
  function showSelfPlayActive(active, flip = false, finishedTransition = false) {
    variantPicker.hidden = true;
    if (selfPlayState.games[active?.gameId - 1]?.awaitingVariant) {
      clearInterval(selfPlayTaskTimer);
      game = null;
      document.querySelector(".maia-board-layout").hidden = true;
      document.querySelector(".maia-task-board").hidden = true;
      document.querySelector("#self-play-task-card").hidden = true;
      variantPicker.hidden = false;
      variantPicker.querySelector("output").textContent = "";
      notifyParent("task-state", { active: true, flip, finishedTransition });
      return;
    }
    if (active?.taskId) showSelfPlayTask(active, flip || !!game, finishedTransition);
    else if (active) showSelfPlayPosition(active, flip, finishedTransition);
  }
  async function expireSelfPlayTask(taskId, startedAt) {
    if (finishingSelfPlayTask) return;
    finishingSelfPlayTask = true;
    clearInterval(selfPlayTaskTimer);
    try {
      const claimed = await updateSelfPlay((state) => {
        if (state.active?.taskId !== taskId || state.active.startedAt !== startedAt) return null;
        if (state.active.finishing) return "resume";
        state.active.finishing = true;
        return true;
      });
      if (!claimed) {
        finishingSelfPlayTask = false;
        showSelfPlayActive(selfPlayState.active);
        return;
      }
      const timer = selfPlaySessionTimerConfig();
      const deadline = timer.startedAt + timer.durationMs;
      const sessionCompleted = timer.enabled && deadline <= Date.now() && completeSelfPlaySessionTimer(deadline);
      if (claimed === true && !sessionCompleted) playSelfPlayTimerSound();
      await advanceSelfPlayTask(taskId);
    } catch (error) {
      finishingSelfPlayTask = false;
      document.querySelector("#self-play-status").textContent = error.message;
    }
  }
  async function advanceSelfPlayTask(taskId) {
    if (!finishingSelfPlayTask) return;
    try {
      const result = await updateSelfPlay((state) => finishSelfPlayTask(state, taskId, Date.now()));
      finishingSelfPlayTask = false;
      const active = result ?? selfPlayState.active;
      if (active) showSelfPlayActive(active);
      else {
        game = null;
        document.querySelector(".maia-task-board").hidden = true;
        document.querySelector("#self-play-task-card").hidden = true;
        ui.gameStatus.textContent = "Keine Stellungen mehr im Fundus.";
        document.querySelector("#self-play-status").textContent = "Keine Stellungen mehr im Fundus.";
        notifyParent("task-state", { active: false });
      }
    } catch (error) {
      finishingSelfPlayTask = false;
      document.querySelector("#self-play-status").textContent = error.message;
    }
  }
  function openSelfPlayTaskEditor(active = null) {
    const dialog = document.querySelector("#self-play-task-editor");
    if (dialog.open) return;
    const task = active && selfPlayState.tasks[active.taskId - 1];
    if (active && (!task || active.finishing || finishingSelfPlayTask)) return;
    editingSelfPlayTask = active;
    const text = document.querySelector("#self-play-task-text-input");
    const seconds = document.querySelector("#self-play-task-seconds");
    dialog.querySelector("form").reset();
    document.querySelector("#self-play-editor-title").textContent = task ? "Aufgabe bearbeiten" : "Aufgabe hinzuf\xFCgen";
    document.querySelector("#self-play-task-save").textContent = task ? "Speichern" : "Aufgabe speichern";
    if (task) {
      text.value = task.text;
      seconds.value = task.durationMs / 1e3;
      document.querySelector("#self-play-task-board").checked = task.showBoard === true;
    }
    document.querySelector("#self-play-task-error").textContent = "";
    dialog.showModal();
    text.focus();
  }
  async function restartSelfPlaySession() {
    try {
      await updateSelfPlay((state) => {
        state.settings.sessionTimer = true;
        state.sessionStartedAt = Date.now();
      });
      document.querySelector('[name="sessionTimer"]').checked = true;
      refreshSelfPlaySessionClock();
    } catch (error) {
      document.querySelector("#self-play-status").textContent = error.message;
    }
  }
  async function saveSelfPlayTask(text, seconds, showBoard) {
    await updateSelfPlay((state) => addSelfPlayTask(state, text, seconds * 1e3, showBoard));
    renderSelfPlayTaskCount();
    publishTable();
  }
  async function submitSelfPlayTask() {
    const text = document.querySelector("#self-play-task-text-input").value;
    const seconds = Number(document.querySelector("#self-play-task-seconds").value);
    const save = document.querySelector("#self-play-task-save");
    const cancel = document.querySelector("#self-play-task-cancel");
    const dialog = document.querySelector("#self-play-task-editor");
    if (save.disabled) return;
    save.disabled = true;
    cancel.disabled = true;
    try {
      const showBoard = document.querySelector("#self-play-task-board");
      if (editingSelfPlayTask) {
        const active = await updateSelfPlay((state) => editSelfPlayTask(state, editingSelfPlayTask, text, seconds * 1e3, showBoard.checked, Date.now()));
        if (!active) throw new Error("Die Aufgabe ist nicht mehr aktuell.");
        dialog.close();
        showSelfPlayTask(active);
      } else {
        await saveSelfPlayTask(text, seconds, showBoard.checked);
        dialog.close();
        document.querySelector("#self-play-status").textContent = "Aufgabe zur Abfolge hinzugef\xFCgt.";
      }
    } catch (error) {
      document.querySelector("#self-play-task-error").textContent = error.message;
    } finally {
      save.disabled = false;
      cancel.disabled = false;
    }
  }
  function showSelfPlayVariation(nodeId) {
    if (savingSelfPlay || !currentSelfPlayContinuations().some(({ id }) => id === nodeId)) return;
    if (!freezeGameClock()) return;
    if (game.tree.clock) selfPlayState.games[game.tree.id - 1].clock = game.tree.clock;
    showSelfPlayPosition({ gameId: game.tree.id, nodeId });
  }
  async function updateSelfPlay(change, refresh = true, transition = false) {
    return navigator.locks.request(SELF_PLAY_KEY, async () => {
      const state = await readSelfPlayUpdate(
        chrome.storage.local,
        SELF_PLAY_KEY,
        selfPlayState,
        transition ? selfPlayRevision : null
      );
      const result = change(state);
      let revision;
      if (result !== null) {
        revision = crypto.randomUUID();
        const saved = chrome.storage.local.set({ [SELF_PLAY_KEY]: state, [SELF_PLAY_KEY + "Revision"]: revision });
        const next = state.games[state.active?.gameId - 1];
        try {
          if (transition && next && !next.awaitingVariant) readSelfPlayLine(next, state.active.nodeId);
        } finally {
          await saved;
        }
      }
      if (refresh) {
        selfPlayState = state;
        selfPlayRevision = revision;
      }
      return result;
    });
  }
  var feedbackQueued = false;
  function refreshTrainingFeedback(lastGameId) {
    const last = selfPlayState.games[lastGameId - 1];
    if (last?.finished) void selfPlayFeedback.refresh(last);
    if (feedbackQueued || !selfPlayState.settings.reviewPercent) return;
    feedbackQueued = true;
    requestIdleCallback(() => {
      feedbackQueued = false;
      for (const tree of selfPlayState.games) {
        if (!tree.finished && tree.turns) void selfPlayFeedback.refresh(tree).catch(() => {
        });
      }
    }, { timeout: 2e3 });
  }
  async function saveSelfPlayMove(move, ending = null) {
    if (!game || savingSelfPlay || !canRemoveSelfPlayPosition()) return;
    resetResignConfirmation();
    pauseGameClock();
    const expired = gameClock?.read() === 0;
    if (expired) move = null;
    if (!move) clearPendingMoveChoice();
    const { nodeId, position } = selfPlaySnapshot();
    const { gameId, nodeId: scheduledNode } = selfPlayState.active;
    const { step } = selfPlayState;
    savingSelfPlay = true;
    try {
      displayGameClock();
      renderBoard({ committedMove: move });
      const result = await updateSelfPlay((state) => {
        if (step !== state.step || gameId !== state.active?.gameId || scheduledNode !== state.active.nodeId) return null;
        const tree = state.games[gameId - 1];
        mergeClock(tree, game.tree.clock);
        if (tree.clock?.[position.turn] === 0) return timeoutSelfPlayGame(state, gameId, nodeId, Date.now());
        if (ending === "draw") return drawSelfPlayGame(state, gameId, nodeId, Date.now());
        if (ending === "resign") return resignSelfPlayGame(state, gameId, nodeId, Date.now());
        return move ? playSelfPlayMove(state, gameId, nodeId, moveToUci(move), Date.now(), readSelfPlayLine) : removeSelfPlayPosition(state, gameId, nodeId, Date.now());
      }, true, true);
      savingSelfPlay = false;
      const playedMove = typeof result === "string";
      if (result) refreshTrainingFeedback(gameId);
      gameClock = null;
      displayGameClock();
      const timeout = result && selfPlayState.lastResult?.gameId === gameId && selfPlayState.lastResult.reason === "outoftime";
      if (timeout) {
        notifyResultSound(selfPlayState.lastResult.winner ? "loss" : "draw");
        notifyParent("timeout", { message: gameResultText(selfPlayState.lastResult) });
      } else if (ending && result) notifyResultSound(ending === "draw" ? "draw" : "loss");
      if (playedMove) {
        const outcome = selfPlayState.lastResult;
        if (outcome) notifyResultSound(outcome.winner ? "win" : "draw");
      }
      const finished = result && selfPlayState.lastResult?.gameId === gameId && (timeout || !!ending || playedMove);
      if (finished) notifyParent("preview-end", { game: "self:" + gameId });
      const finishedTransition = finished ? selfPlayState.lastResult?.winner ?? true : false;
      if (selfPlayState.active) {
        showSelfPlayActive(selfPlayState.active, playedMove || finishedTransition, finishedTransition);
        if (!playedMove && !ending && result && !timeout) ui.gameStatus.textContent += " \xB7 Stellung entfernt";
        else if (!result) ui.gameStatus.textContent += " \xB7 Spielstand aus anderem Tab \xFCbernommen";
        if (!playedMove && !finishedTransition) publishTable();
      } else {
        if (finishedTransition) notifyParent("board-state", {
          flip: true,
          finishedTransition,
          fen: "8/8/8/8/8/8/8/8",
          orientation: game.history.at(-1).position.turn,
          turn: "white",
          dests: [],
          lastMove: [],
          check: false
        });
        game = null;
        ui.resign.hidden = true;
        ui.gameStatus.textContent = timeout ? gameResultText(selfPlayState.lastResult) : "Keine Stellungen mehr im Fundus.";
        document.querySelector("#self-play-status").textContent = "Keine Stellungen mehr im Fundus.";
      }
      if (closeAfterSelfPlaySave) ui.close.click();
    } catch (error) {
      savingSelfPlay = false;
      if (!expired) syncGameClock();
      const message = ending === "draw" ? "Remis nicht gespeichert" : ending === "resign" ? "Aufgabe nicht gespeichert" : move ? "Zug nicht gespeichert" : "Stellung nicht entfernt";
      ui.gameStatus.textContent = `${message}: ${error.message}`;
      renderBoard();
      publishTable();
    } finally {
      closeAfterSelfPlaySave = false;
    }
  }
  function selectedTimeControl() {
    const value = variantPicker.querySelector('input[name="time"]:checked').value;
    if (value === "none") return null;
    if (value !== "custom") {
      const [minutes2, seconds2] = value.split("+").map(Number);
      return { initialMs: minutes2 * 6e4, incrementMs: seconds2 * 1e3 };
    }
    const fields = [...variantPicker.querySelectorAll("#self-play-custom-time input")];
    if (!fields.every((field) => field.reportValidity())) throw new Error("Bitte ganze Zahlen im angegebenen Bereich eingeben.");
    const [minutes, seconds, increment] = fields.map((field) => field.valueAsNumber);
    return { initialMs: (60 * minutes + seconds) * 1e3, incrementMs: increment * 1e3 };
  }
  async function chooseVariant(event) {
    const button = event.target.closest("button[data-variant]");
    if (!button || variantPicker.inert || variantPicker.hidden) return;
    const { gameId } = selfPlayState.active;
    try {
      const timeControl = selectedTimeControl();
      variantPicker.inert = true;
      await updateSelfPlay((state) => selectSelfPlayVariant(state, gameId, button.dataset.variant, timeControl));
      if (selfPlayState.active?.gameId === gameId && !selfPlayState.games[gameId - 1].awaitingVariant) {
        variantPicker.hidden = true;
        showSelfPlayPosition(selfPlayState.active, true, false, true);
      } else showSelfPlayActive(selfPlayState.active);
    } catch (error) {
      variantPicker.querySelector("output").textContent = error.message;
    } finally {
      variantPicker.inert = false;
    }
  }
  function initializeSelfPlay() {
    variantPicker.addEventListener("click", chooseVariant);
    document.addEventListener("visibilitychange", syncGameClock);
    window.addEventListener("pagehide", () => {
      if (!gameClock?.running) return;
      pauseGameClock();
      saveClockSnapshot()?.catch(console.warn);
    });
    window.addEventListener("pageshow", syncGameClock);
    new IntersectionObserver(([entry]) => {
      fallbackBoardVisible = entry.isIntersecting;
      syncGameClock();
    }).observe(ui.board);
    new MutationObserver(syncGameClock).observe(document.querySelector("#self-play-task-editor"), { attributes: true, attributeFilter: ["open"] });
    const setup = document.querySelector("#self-play-setup");
    const form = document.querySelector("#self-play-form");
    form.inert = true;
    const controls = document.querySelector("#self-play-settings");
    const status = document.querySelector("#self-play-status");
    document.querySelector(".maia-board-layout").prepend(setup);
    document.documentElement.dataset.selfPlay = "";
    document.title = document.querySelector("#local-game-title").textContent = "Self Play";
    ui.setup.hidden = true;
    ui.back.hidden = true;
    ui.resign.hidden = true;
    ui.gameVariant.textContent = "Self Play";
    document.querySelector("#game-local-note").textContent = "Die Partien werden in diesem Browser gespeichert.";
    document.querySelector("#self-play-fallback-nav").hidden = false;
    document.querySelector("#self-play-root").onclick = () => viewMove(0);
    document.querySelector("#self-play-remove").onclick = () => void saveSelfPlayMove();
    document.querySelector("#self-play-statistics").onclick = () => window.open("self-play-stats.html", "_blank");
    document.querySelector("#self-play-add-task").onclick = () => openSelfPlayTaskEditor();
    document.querySelector("#self-play-edit-task").onclick = () => openSelfPlayTaskEditor(selfPlayState.active);
    for (const button of document.querySelectorAll(".maia-session-restart")) button.onclick = restartSelfPlaySession;
    const taskEditor = document.querySelector("#self-play-task-editor");
    taskEditor.querySelector("form").onsubmit = (event) => {
      event.preventDefault();
      void submitSelfPlayTask();
    };
    taskEditor.oncancel = (event) => {
      if (document.querySelector("#self-play-task-save").disabled) event.preventDefault();
    };
    document.querySelector("#self-play-task-cancel").onclick = () => taskEditor.close();
    document.querySelector("#self-play-continuations").onchange = (event) => {
      if (event.target.value) showSelfPlayVariation(Number(event.target.value));
    };
    for (const [key, { group, label }] of Object.entries(POLICY_SETTINGS)) {
      const field = document.createElement("label");
      field.dataset.setting = key;
      const caption = document.createElement("span");
      caption.textContent = label;
      field.append(caption);
      controls.querySelector(`[data-policy-group="${group}"]`).append(field);
    }
    for (const field of controls.querySelectorAll("[data-setting]")) {
      const key = field.dataset.setting;
      const { label, min, max, step } = SELF_PLAY_SETTINGS[key];
      const input = document.createElement("input");
      Object.assign(input, { name: key, type: "range", min, max, step });
      input.setAttribute("aria-label", label);
      field.append(input, document.createElement("output"));
    }
    const changes = document.querySelector("#self-play-changes");
    const preview = document.querySelector("#self-play-preview");
    let draft = {}, frame, timer, previewInput;
    function hidePreview() {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      preview.hidden = true;
    }
    function showSettings() {
      hidePreview();
      draft = {};
      changes.hidden = true;
      for (const input of form.querySelectorAll("input")) {
        const value = selfPlayState.settings[input.name];
        if (input.type === "checkbox") input.checked = value;
        else {
          input.value = value;
          renderSelfPlaySetting(input);
        }
      }
    }
    function updateDraft(input) {
      const key = input.name;
      const value = input.type === "checkbox" ? input.checked : Number(input.value);
      const original = selfPlayState.settings[key];
      if (original === value) delete draft[key];
      else draft[key] = value;
      changes.hidden = !Object.keys(draft).length;
      if (input.type === "range") renderSelfPlaySetting(input);
    }
    document.querySelector("#self-play-policy-reset").onclick = () => {
      hidePreview();
      for (const [key, { initial }] of Object.entries(POLICY_SETTINGS)) {
        const input = form.elements.namedItem(key);
        input.value = initial;
        updateDraft(input);
      }
    };
    form.oninput = ({ target: input }) => {
      updateDraft(input);
      if (input.type !== "range") return hidePreview();
      const original = selfPlayState.settings[input.name];
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      frame = requestAnimationFrame(() => {
        previewInput = input;
        previewTraining(input, original, { ...selfPlayState.settings, ...draft }, {
          active: selfPlayGameCount(selfPlayState),
          tasks: selfPlayState.tasks.length,
          elapsed: selfPlayState.step - selfPlayState.lastNewGameStep
        });
        timer = setTimeout(hidePreview, 5500);
      });
    };
    window.addEventListener("resize", hidePreview);
    window.addEventListener("scroll", () => {
      if (!preview.hidden) positionTrainingPreview(previewInput, preview);
    });
    document.addEventListener("pointerdown", hidePreview);
    form.onfocusout = hidePreview;
    form.onkeydown = (event) => {
      if (event.key === "Escape") showSettings();
    };
    document.querySelector("#self-play-discard").onclick = showSettings;
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (changes.hidden || form.inert) return;
      hidePreview();
      form.inert = true;
      try {
        const current = selfPlayState;
        await updateSelfPlay((state) => {
          if (draft.sessionTimer !== void 0 && draft.sessionTimer !== state.settings.sessionTimer) {
            state.sessionStartedAt = draft.sessionTimer ? Date.now() : null;
          }
          startSelfPlay(state, { ...state.settings, ...draft }, Date.now());
          return true;
        });
        status.textContent = "";
        showSettings();
        refreshTrainingFeedback();
        refreshSelfPlaySessionClock();
        if (selfPlayState.active && (!game || current.step !== selfPlayState.step || current.active?.gameId !== selfPlayState.active.gameId || current.active?.nodeId !== selfPlayState.active.nodeId)) showSelfPlayActive(selfPlayState.active);
      } catch (error) {
        status.textContent = error.message;
      } finally {
        form.inert = false;
      }
    };
    void loadSettings().then(async (state) => {
      selfPlayState = state;
      if (state.games.some((game2) => game2.finished)) void chrome.runtime.sendMessage({ type: "self-play-backfill" });
      await updateSelfPlay((current) => {
        const needsTimer = current.settings.sessionTimer && current.sessionStartedAt === null;
        if (current.active && !needsTimer) return null;
        startSelfPlay(current, current.settings, Date.now());
        if (needsTimer) current.sessionStartedAt = Date.now();
        return true;
      });
      showSettings();
      form.inert = false;
      refreshTrainingFeedback();
      refreshSelfPlaySessionClock();
      if (selfPlayState.active) showSelfPlayActive(selfPlayState.active);
      else status.textContent = "Keine Stellungen mehr im Fundus.";
      setup.hidden = false;
      ui.game.hidden = false;
      document.documentElement.dataset.maiaPlaying = "true";
      notifyParent("game-started");
    }).catch((error) => {
      status.textContent = error.message;
      setup.hidden = false;
      ui.game.hidden = false;
    });
  }
  function prepareGame() {
    const variant = ui.variant.value;
    const profile = ratings.profileForVariant(strength, variant);
    const playerColor = ui.side.value === "random" ? Math.random() < 0.5 ? "white" : "black" : ui.side.value;
    let fen;
    let seed = null;
    if (variant === "chess960") {
      const value = ui.seedInput.value.trim();
      const selected = value === "" ? Math.floor(Math.random() * 960) : Number(value);
      if (!Number.isInteger(selected) || selected < 0 || selected > 959) throw new RangeError("Die Chess960-Startnummer muss zwischen 0 und 959 liegen.");
      ({ fen, index: seed } = createChess960Fen(selected));
    } else {
      fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    }
    if (isLc0()) fen = applyFigureOdds(fen, playerColor === "white" ? "black" : "white", oddsByModel[oddsKey()] ?? {});
    return { variant, playerColor, fen, seed, playerRating: profile.playerRating, botRating: botElo() };
  }
  function handleWorkerMessage({ data }) {
    if (data.type === "status") {
      if (data.status === "loading-model") {
        setEngineStatus(`${engineName()} wird aus der Erweiterung geladen \u2026`);
      } else if (data.status === "ready") {
        engineReady = true;
        ui.start.disabled = false;
        setEngineStatus(`${engineName()} ist bereit. Die Zugberechnung l\xE4uft lokal.`);
        if (game && !game.ended && game.position.turn !== game.playerColor) void makeBotMove();
      }
      return;
    }
    if (data.type === "move" || data.type === "error" && data.id !== void 0) {
      const pending = pendingRequests.get(data.id);
      if (!pending) return;
      pendingRequests.delete(data.id);
      if (data.type === "move") pending.resolve(data.move);
      else pending.reject(new Error(data.message));
      return;
    }
    if (data.type === "error") {
      setSetupDisabled(false);
      worker?.terminate();
      worker = null;
      engineReady = false;
      const message = data.message || `${engineName()} konnte nicht gestartet werden.`;
      setEngineStatus(message, true);
      if (game && !game.ended) {
        game.thinking = false;
        ui.gameStatus.textContent = message;
        renderBoard();
      }
    }
  }
  function initWorker() {
    if (worker) return;
    worker = new Worker(chrome.runtime.getURL("dist/maia-engine-worker.js"));
    worker.onmessage = handleWorkerMessage;
    worker.onerror = (event) => {
      setSetupDisabled(false);
      worker?.terminate();
      worker = null;
      engineReady = false;
      const message = event.message || `${engineName()} ist abgest\xFCrzt.`;
      setEngineStatus(message, true);
      if (game && !game.ended) {
        game.thinking = false;
        ui.gameStatus.textContent = message;
        renderBoard();
      }
      for (const request of pendingRequests.values()) request.reject(new Error(message));
      pendingRequests.clear();
    };
    worker.postMessage({
      type: "init",
      engine: ui.engine.value,
      modelUrl: chrome.runtime.getURL(isLc0() ? `models/lc0/${modelId()}.onnx.bin` : isNova() ? "models/nova_v3b.onnx" : "models/maia3-23m.fp16.onnx"),
      wasmPaths: chrome.runtime.getURL("dist/")
    });
  }
  function requestMaiaMove(position, style) {
    const id = nextRequestId++;
    const fen = positionToFen(position);
    return new Promise((resolve, reject) => {
      pendingRequests.set(id, { resolve, reject });
      worker.postMessage({
        type: "infer",
        id,
        fen,
        ...isLc0() && { history: game.history.map((entry) => positionToFen(entry.position)) },
        eloSelf: game.style.elo,
        eloOppo: game.playerRating,
        style
      });
    });
  }
  async function makeBotMove() {
    if (!game || game.ended) return;
    if (!engineReady) {
      ui.gameStatus.textContent = `${engineName()} wird lokal vorbereitet \u2026`;
      return;
    }
    const currentGame = game;
    setThinking(true);
    try {
      while (game === currentGame && !currentGame.ended) {
        const styleRevision = currentGame.styleRevision;
        const uci = await requestMaiaMove(currentGame.position, currentGame.style);
        if (game !== currentGame || currentGame.ended) return;
        if (styleRevision !== currentGame.styleRevision) continue;
        const move = getLegalMoves(currentGame.position).find((candidate) => moveToUci(candidate) === uci);
        if (!move) throw new Error(`${engineName()} lieferte einen nicht legalen Zug (${uci}).`);
        playMove(move);
        return;
      }
    } catch (error) {
      if (game !== currentGame || currentGame.ended) return;
      currentGame.thinking = false;
      ui.gameStatus.textContent = error instanceof Error ? error.message : String(error);
      renderBoard();
    }
  }
  function showMoveChoices(moves2, label) {
    game.pendingChoice = { type: "move", moves: moves2, labels: moves2.map(label) };
    ui.promotionChoices.hidden = true;
    ui.moveChoices.replaceChildren();
    for (const [index, labelText] of game.pendingChoice.labels.entries()) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button button-metal maia-button";
      button.textContent = labelText;
      button.addEventListener("click", () => choosePendingMove("move", index), { once: true });
      ui.moveChoices.append(button);
    }
    ui.moveChoices.hidden = false;
    publishTable();
  }
  function requestMoveChoice(moves2) {
    const promotions = ["queen", "rook", "bishop", "knight"].map((role) => moves2.find((move) => move.promotion === role)).filter(Boolean);
    if (promotions.length) {
      const names = { queen: "Dame", rook: "Turm", bishop: "L\xE4ufer", knight: "Springer" };
      game.pendingChoice = { type: "promotion", moves: promotions, labels: promotions.map((move) => names[move.promotion]) };
      ui.moveChoices.hidden = true;
      ui.promotionChoices.replaceChildren();
      for (const [index, label] of game.pendingChoice.labels.entries()) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "button button-metal maia-button";
        button.textContent = label;
        button.addEventListener("click", () => choosePendingMove("promotion", index), { once: true });
        ui.promotionChoices.append(button);
      }
      ui.promotionChoices.hidden = false;
      publishTable();
      return;
    }
    const position = game.history[game.view]?.position ?? game.analysis ?? game.position;
    showMoveChoices(moves2, (move) => castlingSide(position, move) ? `Rochade ${makeSan(position, move)}` : `Normaler Zug ${makeSan(position, move)}`);
  }
  function choosePendingMove(type, index) {
    const pending = game?.pendingChoice;
    if (pending?.type !== type || !Number.isInteger(index)) return;
    const move = pending.moves[index];
    if (!move) return;
    clearPendingMoveChoice();
    if (!selfPlay && !game.analysis) resumeBotGame();
    playMove(move, !!game.analysis);
  }
  function clearPendingMoveChoice() {
    if (game) game.pendingChoice = null;
    ui.promotionChoices.hidden = true;
    ui.moveChoices.hidden = true;
  }
  function handleBoardClick(event) {
    const squareControl = event.target.closest("[data-square]");
    if (squareControl) handleBoardSquare(Number(squareControl.dataset.square));
  }
  function canPlayBotPosition(position) {
    if (position.turn !== game.playerColor) return false;
    if (game.view !== null || game.ended) return !position.outcome();
    return !game.thinking;
  }
  function resumeBotGame() {
    if (game.view === null && !game.ended) return;
    const ply = game.view ?? game.moves.length;
    const history = game.history.slice(0, ply + 1);
    const snapshot = history.at(-1);
    const repetition = /* @__PURE__ */ new Map();
    for (const { position } of history) {
      const key = positionKey2(position);
      repetition.set(key, (repetition.get(key) ?? 0) + 1);
    }
    game = {
      ...game,
      history,
      moves: game.moves.slice(0, ply),
      position: snapshot.position.clone(),
      repetition,
      lastMove: snapshot.lastMove,
      view: null,
      thinking: false,
      ended: false,
      ratingEligible: !game.ended && game.ratingEligible !== false,
      pgn: void 0,
      names: void 0,
      endReason: void 0,
      winner: void 0,
      result: void 0
    };
    ui.resign.hidden = false;
    updateGameLabels();
  }
  function handleBoardSquare(square, promotion) {
    if (!game) return;
    const position = selfPlay ? selfPlaySnapshot().position : game.history[game.view]?.position ?? game.position;
    if (selfPlay ? savingSelfPlay || game.pendingChoice || !canRemoveSelfPlayPosition() : game.pendingChoice || !canPlayBotPosition(position)) return;
    if (game.dropRole && position.dropTargets(game.dropRole).has(square)) {
      void saveSelfPlayMove({ role: game.dropRole, to: square });
      return;
    }
    game.dropRole = null;
    const allMoves = getLegalMoves(position);
    if (game.selectedFrom !== null) {
      const matches = allMoves.filter((move) => move.from === game.selectedFrom && boardMoveDestination(position, move, game.variant) === square && (!promotion || move.promotion === promotion));
      if (matches.length === 1) {
        if (matches[0].promotion && !promotion) requestMoveChoice(matches);
        else {
          if (!selfPlay) resumeBotGame();
          playMove(matches[0]);
        }
        return;
      }
      if (matches.length > 1) {
        requestMoveChoice(matches);
        return;
      }
    }
    const piece = position.board.get(square);
    if (piece?.color === position.turn && allMoves.some((move) => move.from === square)) {
      game.selectedFrom = square;
    } else {
      game.selectedFrom = null;
    }
    clearPendingMoveChoice();
    renderBoard();
  }
  function playMove(move, analysis = false) {
    clearPendingMoveChoice();
    if (selfPlay) {
      void saveSelfPlayMove(move);
      return;
    }
    if (analysis && game?.analysis) {
      game.analysis.play(move);
      renderBoard();
      return;
    }
    if (!game) return;
    if (game.ended) return;
    const currentGame = game;
    const position = currentGame.position;
    const san = makeSan(position, move);
    const from = move.from;
    const to = moveDestination(position, move);
    currentGame.position.play(move);
    currentGame.moves.push({ san });
    currentGame.lastMove = { from, to };
    currentGame.history.push({ position: position.clone(), lastMove: currentGame.lastMove });
    currentGame.selectedFrom = null;
    currentGame.thinking = false;
    ui.promotionChoices.hidden = true;
    ui.moveChoices.hidden = true;
    renderMoves();
    renderBoard({ soundSan: san });
    const key = positionKey2(position);
    const repetitions = (currentGame.repetition.get(key) ?? 0) + 1;
    currentGame.repetition.set(key, repetitions);
    const outcome = position.outcome();
    if (outcome) {
      const result = outcome.winner === void 0 ? "draw" : outcome.winner === currentGame.playerColor ? "win" : "loss";
      const reason = position.isCheckmate() ? "mate" : position.isStalemate() ? "stalemate" : "draw";
      finishGame(result, result === "draw" ? "Remis" : result === "win" ? "Du hast gewonnen" : `${engineName()} hat gewonnen`, reason);
      return;
    }
    if (position.halfmoves >= 100 || repetitions >= 3) {
      finishGame("draw", position.halfmoves >= 100 ? "Remis nach der 50-Z\xFCge-Regel" : "Remis durch dreifache Stellungswiederholung", "draw");
      return;
    }
    if (position.turn !== currentGame.playerColor) void makeBotMove();
    else ui.gameStatus.textContent = "Du bist am Zug";
  }
  async function unlockBotLevel(finishedGame) {
    const { engine, variant, lowestBotElo } = finishedGame;
    const profile = botProfileKey(engine, variant);
    try {
      const next = await navigator.locks.request(BOT_LEVEL_KEY, async () => {
        const stored = await chrome.storage.local.get(BOT_LEVEL_KEY);
        const levels = readUnlockedBotElo(stored[BOT_LEVEL_KEY]);
        if (lowestBotElo === levels[profile] && levels[profile] < BOT_ELO_CEILINGS[profile]) {
          levels[profile] += BOT_ELO_UNLOCK_INCREMENT;
          await chrome.storage.local.set({ [BOT_LEVEL_KEY]: levels });
        }
        return levels;
      });
      unlockedBotElo = next;
      initializeStyleControls();
      notifyParent("style-state", { style: currentStyle(), controls: styleControls() });
      if (game === finishedGame && next[profile] > lowestBotElo) {
        ui.gameStatus.textContent += ` \xB7 ${next[profile]} Elo freigeschaltet`;
        publishTable();
      }
    } catch {
      setEngineStatus("Die freigeschaltete Elo-Stufe konnte nicht gespeichert werden.", true);
    }
  }
  function finishGame(result, message, reason) {
    if (!game || game.ended) return;
    game.ended = true;
    notifyParent("preview-end", { game: game.previewGame });
    game.result = result;
    notifyResultSound(result);
    if (!isLc0() && game.ratingEligible !== false && result === "win" && game.lowestBotElo === unlockedBotElo[botProfileKey(game.engine, game.variant)]) void unlockBotLevel(game);
    game.endReason = reason;
    game.winner = result === "draw" ? null : result === "win" ? game.playerColor : game.playerColor === "white" ? "black" : "white";
    const score = result === "draw" ? "1/2-1/2" : result === "win" === (game.playerColor === "white") ? "1-0" : "0-1";
    const player = new URLSearchParams(location.search).get("player") || "Spieler";
    game.names = {
      white: game.playerColor === "white" ? player : engineName(),
      black: game.playerColor === "black" ? player : engineName()
    };
    const escapeTag = (name) => name.replace(/[\\"]/g, "\\$&");
    const tags = [
      `[White "${escapeTag(game.names.white)}"]`,
      `[Black "${escapeTag(game.names.black)}"]`,
      `[Result "${score}"]`
    ];
    if (game.variant === "chess960") tags.push('[Variant "Chess960"]');
    if (game.variant === "chess960" || isLc0()) tags.push('[SetUp "1"]', `[FEN "${positionToFen(game.history[0].position)}"]`);
    const moves2 = game.moves.map(({ san }, index) => index % 2 ? san : `${index / 2 + 1}. ${san}`);
    game.pgn = `${tags.join("\n")}

${[...moves2, score].join(" ")}`;
    game.thinking = false;
    if (!isLc0() && game.ratingEligible !== false) strength = ratings.recordResult(strength, result, game.variant, game.botRating);
    const profile = ratings.profileForVariant(strength, game.variant);
    game.playerRating = profile.playerRating;
    void saveStrength();
    ui.gameStatus.textContent = isLc0() ? message : `${message} \xB7 neue Sch\xE4tzung: ${profile.playerRating} Elo`;
    ui.resign.hidden = true;
    clearPendingMoveChoice();
    updateGameLabels();
    renderBoard();
  }
  async function onStart() {
    try {
      const setup = prepareGame();
      setSetupDisabled(true);
      await chrome.storage.local.set({ [SETUP_KEY]: {
        engine: ui.engine.value,
        variant: ui.variant.value,
        side: ui.side.value,
        seed: ui.seedInput.value.trim(),
        lc0Model: lc0Model.value
      } });
      setEngineStatus(engineReady ? `${engineName()} ist bereit. Die Zugberechnung l\xE4uft lokal.` : `${engineName()} wird lokal vorbereitet \u2026`);
      startGame(setup);
      if (!engineReady) initWorker();
    } catch (error) {
      setSetupDisabled(false);
      const message = error instanceof Error ? error.message : String(error);
      setEngineStatus(message, true);
      if (game && !game.ended) ui.gameStatus.textContent = message;
    }
  }
  function syncVariantSetup() {
    ui.seedWrap.hidden = ui.variant.value !== "chess960";
  }
  ui.variant.addEventListener("change", () => {
    syncVariantSetup();
    if (isLc0()) ui.engine.dispatchEvent(new Event("change"));
    else initializeStyleControls();
  });
  ui.side.addEventListener("change", renderLc0Setup);
  ui.start.addEventListener("click", () => void onStart());
  ui.board.addEventListener("click", handleBoardClick);
  ui.back.addEventListener("click", () => {
    if (savingSelfPlay) return;
    game = null;
    ui.game.hidden = true;
    document.querySelector(selfPlay ? "#self-play-setup" : "#setup-screen").hidden = false;
    ui.promotionChoices.hidden = true;
    ui.moveChoices.hidden = true;
    delete document.documentElement.dataset.maiaPlaying;
    document.documentElement.classList.remove("maia-native-board");
    ui.start.disabled = false;
    setSetupDisabled(false);
    setEngineStatus("");
    ui.gameStatus.textContent = "Du bist am Zug";
    notifyParent("setup");
  });
  ui.close.addEventListener("click", async () => {
    if (savingSelfPlay) {
      closeAfterSelfPlaySave = true;
      return;
    }
    if (gameClock) {
      if (!freezeGameClock()) {
        closeAfterSelfPlaySave = true;
        return;
      }
      clockVisible = false;
      await saveClockSnapshot().catch(console.warn);
    }
    if (window.parent !== window) notifyParent("close");
    else window.location.assign("https://lichess.org/");
  });
  var cancelResign = document.querySelector("#cancel-resign");
  var resignTimer;
  function resetResignConfirmation() {
    if (!resignTimer) return;
    clearTimeout(resignTimer);
    resignTimer = null;
    cancelResign.hidden = true;
    ui.resign.textContent = "Aufgeben";
  }
  cancelResign.onclick = resetResignConfirmation;
  ui.resign.addEventListener("click", () => {
    if (!game || savingSelfPlay) return;
    if (!resignTimer) {
      cancelResign.hidden = false;
      ui.resign.textContent = "Aufgeben best\xE4tigen";
      resignTimer = setTimeout(resetResignConfirmation, 3e3);
      return;
    }
    resetResignConfirmation();
    if (selfPlay) void saveSelfPlayMove(null, "resign");
    else finishGame("loss", "Du hast aufgegeben", "resign");
  });
  if (selfPlay) initializeSelfPlay();
  else {
    syncVariantSetup();
    initializeStyleControls();
    ui.start.disabled = true;
    void loadSettings().catch((error) => setEngineStatus(error instanceof Error ? error.message : String(error), true)).finally(() => {
      ui.start.disabled = false;
    });
  }
})();
