// The same renderer serves the settings sample, live Chessground, variation
// playback and the precomputed replay on an incoming board face.
(() => {
  if (globalThis.LichessCaptureAnimation) return;
  const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  const enabled = settings => settings?.enabled && !settings.disableAnimations && !reduced?.matches
    && settings.captureStyle && settings.captureStyle !== "off";
  const clamp = t => Math.max(0, Math.min(1, t));
  function ease(t) {
    t = clamp(t);
    return t * t * (3 - 2 * t);
  }
  const roles = { pawn: "p", knight: "n", bishop: "b", rook: "r", queen: "q", king: "k" };
  function codeOf(piece) {
    const role = piece.className.split(" ").find(name => Object.hasOwn(roles, name));
    return (piece.classList.contains("white") ? "w" : "b") + roles[role];
  }

  // Outer radii in square units. Keep the study's proportions for System
  // Rund 4 and allow for corners and smaller pawns in the other sets.
  function radius(role, settings) {
    const set = settings.pieceSet;
    if (set.startsWith("system_rund")) {
      if (role === "k") return .5;
      if (role === "p") return ({ system_rund: .28, system_rund_2: .31, system_rund_3: .23 })[set] ?? .25;
      return set === "system_rund_4" ? .37 : .38;
    }
    if (set === "rund_comic") return role === "p" ? .28 : .43;
    if (set === "rund") return role === "p" ? .16 : .43;
    if (role === "p") return set === "cage" ? .37 : settings.complexPawn ? .31 : .16;
    return role === "k" ? .71 : role === "r" ? .39 : .52;
  }

  // One profile only. An SVG shared by white and black is decoded once.
  // Tinted copies are lazy and the contour is built only for that style.
  const images = new Map(), sprites = new Map();
  let profile = "";
  const size = 192;
  function tile() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    return canvas;
  }
  function prepare(settings) {
    const key = settings.pieceSet + Number(settings.complexPawn);
    if (profile === key) return;
    profile = key;
    sprites.clear();
    images.clear();
    for (const side of "wb") for (const role of "pnbrq") {
      const file = globalThis.LichessSettings.getPieceAsset(settings, side, role);
      if (images.has(file)) continue;
      const image = new Image();
      image.src = chrome.runtime.getURL(file);
      images.set(file, image);
    }
  }
  function imageFor(code, settings) {
    prepare(settings);
    return images.get(globalThis.LichessSettings.getPieceAsset(settings, code[0], code[1]));
  }
  function sprite(code, settings) {
    const source = imageFor(code, settings);
    if (!source?.complete || !source.naturalWidth) return null;
    const color = code[0] === "w" ? settings.whitePieceColor : settings.blackPieceColor;
    let item = sprites.get(code);
    if (!item) {
      item = { face: tile(), radius: radius(code[1], settings) };
      item.face.getContext("2d").drawImage(source, 0, 0, size, size);
      sprites.set(code, item);
    }
    if (item.color !== color) {
      // A color slider can change on every frame. Reuse the mask's alpha.
      for (const canvas of [item.face, item.outline]) {
        if (!canvas) continue;
        const ctx = canvas.getContext("2d");
        ctx.globalCompositeOperation = "source-in";
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, size, size);
      }
      item.color = color;
    }
    if (settings.captureStyle === "outline" && !item.outline) {
      item.outline = tile();
      const g = item.outline.getContext("2d");
      for (let i = 0; i < 24; i++) {
        const a = i * Math.PI / 12;
        g.drawImage(item.face, 4.2 * Math.cos(a), 4.2 * Math.sin(a));
      }
      g.globalCompositeOperation = "destination-out";
      g.drawImage(item.face, 0, 0);
    }
    return item;
  }

  // Local origin is the victim's centre, x points toward the moving piece.
  // Derive every effect from their current separation, so a change of
  // direction needs no extra transition and consumes no extra move time.
  function draw(ctx, item, dx, dy, moverRadius, style) {
    const d = Math.hypot(dx, dy), r = item.radius;
    if (d < .0001) return;
    const free = d - moverRadius - Math.max(0, r - moverRadius) * (1 - ease(d / .5)) - .034;
    if (free >= r + .038) {
      ctx.drawImage(item.face, -.5, -.5, 1, 1);
      return;
    }
    const a = Math.atan2(dy, dx);
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.rect(-1, -1, 1 + free, 2);
    ctx.clip();
    function paint(width = 1, height = 1, center = 0, alpha = 1, source = item.face, spin = 0) {
      if (width <= 0 || height <= 0 || alpha <= 0) return;
      ctx.save();
      ctx.globalAlpha = clamp(alpha);
      ctx.translate(center, 0);
      ctx.scale(width, height);
      ctx.rotate(spin - a);
      ctx.drawImage(source, -.5, -.5, 1, 1);
      ctx.restore();
    }
    const t = clamp((free + r) / (2 * r)), u = clamp(free / (r + .035));
    switch (style) {
      case "depth": {
        const s = Math.min(free / r, 1 - (1 - u) ** 1.5);
        paint(s, s, 0, ease(u * 1.65));
        break;
      }
      case "fold":
        paint(t, 1, -r * (1 - t));
        break;
      case "outline": {
        const fill = ease((t - .49) / .54);
        paint(1, 1, 0, (1 - fill) * ease(t * 4), item.outline);
        paint(1, 1, 0, fill);
        break;
      }
      case "drop": {
        const k = clamp((free + .28) / (r + .30)), s = k * k * (2 - k);
        const dot = (.07 + .02 * k) * ease(d / .11);
        const cx = -.27 * (1 - k) ** 2;
        ctx.globalAlpha = ease(d / .18) * (1 - ease((k - .35) / .31));
        ctx.beginPath();
        ctx.arc(Math.min(free - dot, cx), 0, dot, 0, Math.PI * 2);
        ctx.fillStyle = item.color;
        ctx.fill();
        paint(s, s, Math.min(free - r * s, cx), ease((k - .2) / .26));
        break;
      }
      case "ring": {
        const collapse = ease((d - .18) / (r + .20));
        const angle = Math.PI * (.11 + .89 * ease(d / .51));
        ctx.strokeStyle = item.color;
        ctx.lineWidth = .039;
        ctx.lineCap = "round";
        ctx.globalAlpha = ease(d / .19) * (1 - ease((collapse - .50) * 2));
        ctx.beginPath();
        ctx.arc(0, 0, .451 - .411 * collapse, Math.PI - angle, Math.PI + angle);
        ctx.stroke();
        const scale = Math.min(1, free / r, ease(u * 1.08));
        paint(scale, scale, 0, ease(u * 2));
        break;
      }
      case "swirl": {
        const s = ease(t);
        paint(s, s, Math.min(0, free - r * s), ease(t * 3), item.face, (1 - s) * Math.PI * .72);
        break;
      }
      case "blinds": {
        ctx.beginPath();
        const half = .075 * ease(t);
        for (let i = -5; i <= 5; i++) ctx.rect(-1, .15 * i - half, 2, 2 * half);
        ctx.clip();
        paint();
        break;
      }
      case "mosaic": {
        ctx.beginPath();
        for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
          const side = .16 * ease((t - ((i * 3 + j * 7 + 44) % 11) * .045) / .55);
          if (side) ctx.rect(.16 * i - side / 2, .16 * j - side / 2, side, side);
        }
        ctx.clip();
        paint();
        break;
      }
      case "wave": {
        ctx.beginPath();
        ctx.moveTo(-1, -1);
        for (let i = -16; i <= 16; i++) {
          const front = free - .19 * Math.sin(Math.PI * t) * (1 + Math.cos(i * .6 + t * 7));
          ctx.lineTo(front, i / 16);
        }
        ctx.lineTo(-1, 1);
        ctx.clip();
        paint();
        break;
      }
      default: paint();
    }
    ctx.restore();
  }

  // Only transient visuals go into this pool. A layer never contains a
  // chess piece or any session state. At most four detached tiles survive.
  const pool = [];
  function inverted(board, piece) {
    const orientation = board.closest(".cg-wrap")?.classList;
    return orientation?.contains(piece.classList.contains("white") ? "orientation-black" : "orientation-white");
  }
  function layer(board, victim) {
    const canvas = pool.pop() ?? tile();
    canvas.dataset.lfsBoardOverlay = "capture";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:absolute;left:0;top:0;width:12.5%;height:12.5%;pointer-events:none;z-index:3";
    const ctx = canvas.getContext("2d");
    // Rotate the mask about the victim's centre. Express the contact
    // vector in the same coordinates so the cut still faces the attacker.
    ctx.lfsDirection = victim && inverted(board, victim) ? -1 : 1;
    const scale = size * ctx.lfsDirection;
    ctx.setTransform(scale, 0, 0, scale, size / 2, size / 2);
    ctx.clearRect(-.5, -.5, 1, 1);
    board.append(canvas);
    return ctx;
  }
  function release(ctx) {
    ctx.canvas.remove();
    if (pool.length < 4) pool.push(ctx.canvas);
  }
  function paintFrame(ctx, item, x, y, dx, dy, radius, style) {
    const transform = "translate(" + x * 100 + "%, " + y * 100 + "%)";
    if (ctx.canvas.style.transform !== transform) ctx.canvas.style.transform = transform;
    ctx.clearRect(-.5, -.5, 1, 1);
    draw(ctx, item, dx * ctx.lfsDirection, dy * ctx.lfsDirection, radius, style);
  }

  // Below twelve frames at 60 Hz a short hand-off is enough. The browser
  // interpolates only opacity, with no canvas, frame loop or geometry reads.
  const rapid = duration => duration <= 200;
  const handoff = [{ opacity: 0 }, { opacity: 0, offset: .52 }, { opacity: 1, offset: .74 }, { opacity: 1 }];
  function fade(piece, duration, reverse) {
    return piece.animate(handoff, { duration, direction: reverse ? "normal" : "reverse" });
  }

  // Live and PV boards remove the victim immediately. A static mask keeps
  // it visible until contact without inserting a second logical piece.
  const shortEffects = new Map();
  function shortCapture(board, mover, victim, duration, reverse, x, y) {
    let target = victim;
    if (!reverse) {
      const code = codeOf(victim);
      if (victim.classList.contains("fading")) victim.setAttribute("data-lfs-capture-fade", "");
      target = document.createElement("i");
      target.dataset.lfsBoardOverlay = "capture";
      target.style.cssText = "position:absolute;width:12.5%;height:12.5%;pointer-events:none;z-index:3;left:" +
        x * 12.5 + "%;top:" + y * 12.5 + "%;background:var(--lfs-" + (code[0] === "w" ? "white" : "black") +
        "-piece-color);mask:var(--lfs-piece-" + code + ") center/contain no-repeat";
      if (inverted(board, victim)) target.style.rotate = "180deg";
      board.append(target);
    }
    const animation = fade(target, duration, reverse);
    function stop() {
      animation.onfinish = animation.oncancel = null;
      animation.cancel();
      if (!reverse) target.remove();
      shortEffects.delete(victim);
    }
    shortEffects.set(victim, { board, mover, stop });
    animation.onfinish = animation.oncancel = stop;
  }

  // One frame request for all captures, with all layout reads before writes.
  // The actual CSS / WAAPI positions include retargets and reversed easing.
  const active = new Set();
  let frame = 0;
  function stop(job) {
    if (!active.delete(job)) return;
    if (job.reverse) job.victim.removeAttribute("data-lfs-capture-hidden");
    release(job.ctx);
    if (!active.size) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }
  function clear(board, mover) {
    for (const job of active) {
      if ((!board || job.board === board) && (!mover || job.mover === mover)) stop(job);
    }
    for (const effect of shortEffects.values()) {
      if ((!board || effect.board === board) && (!mover || effect.mover === mover)) effect.stop();
    }
  }
  function readPoint(piece, bounds, point) {
    const box = piece.getBoundingClientRect();
    point[0] = (box.left - bounds.left) * 8 / bounds.width;
    point[1] = (box.top - bounds.top) * 8 / bounds.height;
  }
  function tick(now) {
    frame = 0;
    let board, bounds;
    for (const job of active) {
      const { mover, victim, reverse } = job;
      if (now >= job.end || !job.board.isConnected || job.ctx.canvas.parentNode !== job.board
          || (reverse && victim.parentNode !== job.board) || reduced?.matches) {
        job.done = true;
        continue;
      }
      if (board !== job.board) {
        board = job.board;
        bounds = board.getBoundingClientRect();
      }
      if (!bounds.width || !bounds.height) {
        job.done = true;
        continue;
      }
      if (reverse) readPoint(victim, bounds, job.position);
      else if (job.tail) {
        // A recapture can start before this victim has finished moving.
        const { from, start, end } = job.tail;
        const remaining = clamp((end - now) / (end - start)) ** 2;
        job.position[0] = job.x + (from[0] - job.x) * remaining;
        job.position[1] = job.y + (from[1] - job.y) * remaining;
      }
      if (mover.parentNode === board) readPoint(mover, bounds, job.moving);
      else if (!job.successor || !active.has(job.successor)) job.done = true;
    }
    for (const job of active) {
      if (job.done) { stop(job); continue; }
      const [x, y] = job.position;
      const [mx, my] = job.successor?.position ?? job.moving;
      const dx = mx - x - job.offsetX, dy = my - y - job.offsetY;
      const full = dx * dx + dy * dy > (job.radius + job.item.radius + .08) ** 2;
      if (job.reverse && full) {
        stop(job);
        continue;
      }
      if (job.lastX === x && job.lastY === y && ((full && job.full) || (job.dx === dx && job.dy === dy))) continue;
      job.full = full;
      job.lastX = x;
      job.lastY = y;
      job.dx = dx;
      job.dy = dy;
      paintFrame(job.ctx, job.item, x, y, dx, dy, job.radius, job.style);
    }
    if (active.size) frame = requestAnimationFrame(tick);
  }

  // Called before removing a captured piece, or after attaching a restored
  // one. The board remains authoritative for hit testing, material and FEN.
  function start(board, mover, victim, settings, duration, reverse, x, y, offsetX = 0, offsetY = 0, origin) {
    if (!mover || !victim || document.hidden || !enabled(settings) || !(duration > 0) || !Number.isFinite(duration)) return;
    // A rapid reversal can recreate the victim node or switch renderers.
    for (const [piece, effect] of shortEffects) {
      if (piece === victim || effect.mover === mover) effect.stop();
    }
    if (rapid(duration)) {
      for (const job of active) if (job.mover === mover || job.victim === victim) stop(job);
      return shortCapture(board, mover, victim, duration, reverse, x, y);
    }
    const item = sprite(codeOf(victim), settings);
    if (!item) return;
    const now = document.timeline.currentTime ?? performance.now();
    const job = { board, mover, victim, item, reverse, x, y, offsetX, offsetY, position: [x, y], moving: [0, 0],
      end: now + duration, radius: radius(codeOf(mover)[1], settings), style: settings.captureStyle };
    for (const prior of active) {
      if (prior.board !== board) continue;
      if (prior.victim === victim || prior.mover === mover) stop(prior);
      else if (!reverse && prior.mover === victim) prior.successor = job;
    }
    if (!reverse && victim.parentNode === board && !victim.classList.contains("fading")) {
      const motion = victim.getAnimations().find(a => a.transitionProperty === "translate");
      if (motion) {
        const { endTime, localTime } = motion.effect.getComputedTiming();
        if (endTime > localTime) {
          readPoint(victim, board.getBoundingClientRect(), job.position);
          job.tail = { from: job.position.slice(), start: now, end: now + endTime - localTime };
        }
      }
    }
    job.ctx = layer(board, victim);
    if (reverse) victim.setAttribute("data-lfs-capture-hidden", "");
    else if (victim.classList.contains("fading")) victim.setAttribute("data-lfs-capture-fade", "");
    if (origin || !reverse) {
      const [vx, vy] = job.position;
      const dx = origin ? origin[0] - vx - offsetX : 2;
      const dy = origin ? origin[1] - vy - offsetY : 0;
      paintFrame(job.ctx, item, vx, vy, dx, dy, job.radius, job.style);
    }
    active.add(job);
    if (!frame) frame = requestAnimationFrame(tick);
  }

  // Chessground marks a victim as fading on capture. On undo the opponent
  // reappears at the origin instead. Ignore moving pieces and same-side swaps.
  function chessground(board, mover, settings, duration, origin, destination) {
    if (!enabled(settings) || duration <= 0) return;
    const bounds = board.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const side = mover.classList.contains("white") ? "black" : "white";
    const col = box => (box.left - bounds.left) * 8 / bounds.width;
    const row = box => (box.top - bounds.top) * 8 / bounds.height;
    const from = [Math.round(col(origin)), Math.round(row(origin))];
    const to = [Math.round(col(destination)), Math.round(row(destination))];
    for (const victim of board.querySelectorAll(":scope > piece." + side + ":not(.ghost):not(.anim):not(.dragging)")) {
      const reverse = !victim.classList.contains("fading");
      const [x, y] = reverse ? from : to;
      const rect = victim.getBoundingClientRect();
      if (Math.abs(col(rect) - x) < .05 && Math.abs(row(rect) - y) < .05) {
        return start(board, mover, victim, settings, duration, reverse, x, y, 0, 0, [col(origin), row(origin)]);
      }
    }
  }

  let style;
  function update(settings) {
    const next = enabled(settings) ? settings.captureStyle : "off";
    if (next !== style) clear();
    style = next;
    if (next !== "off") prepare(settings);
    else {
      images.clear();
      sprites.clear();
      profile = "";
    }
  }
  globalThis.addEventListener?.("pagehide", () => clear());
  globalThis.document?.addEventListener?.("visibilitychange", () => { if (document.hidden) clear(); });
  globalThis.LichessCaptureAnimation = {
    update, enabled, rapid, fade, prepare, imageFor, sprite, radius, codeOf, draw, layer, release, paintFrame, start, clear, chessground
  };
})();
