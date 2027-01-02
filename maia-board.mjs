import { Chessground } from "chessground";
import { toggleOrientation } from "chessground/board";
import { configure } from "chessground/config";
import { updateBounds, renderResized } from "chessground/render";
import { memo } from "chessground/util";
import { disconnectChessgroundResize } from "./chessground-resize.mjs";
import { endgameShapes } from "./maia-endgame-glyphs.mjs";
import { animateBoardFlip, canFlipBoard, prepareBufferedFlip } from "./board-flip.mjs";
import { matchBoardLayer, prepareIncomingFace, playBoardTransition } from "./board-replay.mjs";
import { createClockIntro } from "./clock-intro.mjs";

// A reserve piece starts outside the rotating board. Only these icons need
// viewport measurements while their destination moves in perspective.
function replayDrops(stack, drops, startTime) {
  let frame, index = 0;
  const active = new Set();
  function tick(now) {
    const elapsed = now - startTime;
    while (index < drops.length && drops[index].move.start <= elapsed) {
      const drop = drops[index++];
      const { color, role } = drop.placed;
      const button = stack.querySelector('[data-reserve-color="' + color + '"][data-reserve-role="' + role + '"]');
      const item = drop.reserve?.[color]?.find(piece => piece.role === role);
      if (!button || !item) continue;
      const source = button.firstElementChild;
      drop.rect = source.getBoundingClientRect();
      button.classList.toggle("empty", !item.count);
      button.lastChild.textContent = String(item.count);
      button.title = item.label + " \u00d7 " + item.count;
      button.setAttribute("aria-label", button.title);
      if (!drop.rect.width || elapsed >= drop.move.end) continue;
      const icon = drop.icon = source.cloneNode(false);
      // The flying copy leaves its oriented wrapper. Keep the destination
      // perspective, even when the outgoing board faced the other player.
      drop.inverted = !drop.piece.closest(".cg-wrap").classList.contains("orientation-" + color);
      icon.className = "lfs-replay-drop";
      icon.setAttribute("aria-hidden", "true");
      icon.style.backgroundColor = getComputedStyle(source).backgroundColor;
      document.body.append(icon);
      active.add(drop);
    }
    for (const drop of active) {
      const { icon, rect, move } = drop;
      if (elapsed >= move.end) {
        icon.remove();
        active.delete(drop);
        continue;
      }
      const target = drop.piece.getBoundingClientRect();
      const t = (elapsed - move.start) / (move.end - move.start);
      const progress = t < .5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3;
      const mix = (a, b) => a + (b - a) * progress;
      const x = mix(rect.left, target.left), y = mix(rect.top, target.top);
      icon.style.transform = "translate(" + x + "px," + y + "px) scale(" +
        mix(rect.width, target.width) / 100 + "," + mix(rect.height, target.height) / 100 + ")" +
        (drop.inverted ? " translate(100%,100%) rotate(180deg)" : "");
    }
    if (active.size || index < drops.length) frame = requestAnimationFrame(tick);
  }
  tick(document.timeline.currentTime);
  return () => {
    cancelAnimationFrame(frame);
    for (const drop of active) drop.icon.remove();
  };
}

export function createBoard(element, onMove, onSelect) {
  const board = Chessground(element, {
    coordinates: false,
    events: { select: onSelect },
    movable: { free: false, rookCastle: false, events: { after: onMove } },
    premovable: { enabled: false },
  });
  const stack = element.closest(".lfs-maia-board-stack") ?? element;
  let stopFlip;
  let restoreBounds;
  let pendingUpdate;
  let releasePieces;
  let prepareFrame;
  let committedMotion;

  function cancelPreparation() {
    if (prepareFrame == null) return;
    cancelIdleCallback(prepareFrame);
    prepareFrame = null;
  }

  function prepareNextFlip(settings) {
    if (!settings.selfPlayTurnOutline || !globalThis.requestIdleCallback || !canFlipBoard(element, settings)) return;
    prepareFrame = requestIdleCallback(() => {
      prepareFrame = null;
      if (!stopFlip && element.isConnected) prepareBufferedFlip(board.state.dom.elements.container, settings);
    });
  }

  function freezeOutgoing() {
    const { dom, animation } = board.state;
    const surface = dom.elements.board;
    const paused = surface.getAnimations({ subtree: true }).filter(effect => effect.playState === "running");
    // Hold the sampled frame, including ::before and the king's movement group.
    // A plain pause() can advance once more before the pending pause takes effect.
    for (const effect of paused) {
      const time = effect.currentTime;
      effect.pause();
      effect.currentTime = time;
    }
    const moving = [...surface.querySelectorAll(":scope > piece.anim")].map(piece =>
      [piece, getComputedStyle(piece).transform]);
    const pins = moving.map(([piece, transform]) =>
      piece.animate([{ transform }, { transform }], { duration: 1, fill: "both" }));
    animation.current = undefined;
    releasePieces = (replacing = false) => {
      if (replacing) {
        globalThis.LichessPieceBounce?.clearBoard?.(surface);
        globalThis.LichessMoveAnimation?.clearBoard?.(surface);
      }
      releasePieces = null;
      for (const pin of pins) pin.cancel();
      for (const effect of paused) if (effect.playState === "paused") effect.play();
    };
  }

  function useFlatBounds() {
    // Use the same playing surface as Chessground, even if it is inset inside
    // cg-container. Its CSS dimensions ignore the parent's animated perspective.
    const { dom } = board.state;
    const original = dom.bounds;
    dom.bounds = memo(() => {
      const { left, top } = element.getBoundingClientRect();
      const { width, height } = getComputedStyle(dom.elements.board);
      return new DOMRect(left, top, parseFloat(width), parseFloat(height));
    });
    restoreBounds = () => {
      dom.bounds = original;
      original.clear();
    };
  }

  function cancelFlip() {
    stopFlip?.();
  }

  // A drag is already on its destination. A confirmed preview reaches us
  // as a FEN update, so the move can still be in flight when saving ends.
  function waitForCommittedMove(proceed) {
    if (!committedMotion) return false;
    committedMotion = false;
    const surface = board.state.dom.elements.board;
    const moving = () => board.state.animation.current || globalThis.LichessMoveAnimation?.isMoving?.(surface);
    if (!moving()) return false;
    stack.inert = true;
    element.setAttribute("data-lfs-self-play-flipping", "");
    let frame = requestAnimationFrame(check);
    function check() {
      if (moving() && surface.isConnected) frame = requestAnimationFrame(check);
      else {
        stopFlip = null;
        stack.inert = false;
        element.removeAttribute("data-lfs-self-play-flipping");
        proceed();
      }
    }
    stopFlip = () => { cancelAnimationFrame(frame); finishFlip(); };
    return true;
  }

  function syncLastMove() {
    board.state.dom.elements.board.dispatchEvent(new Event("lfs-last-move-sync", { bubbles: true }));
  }

  function openBoard(state, settings) {
    // The first position can still be hidden while Zen measures the flat
    // board. Start the rotation in the reveal microtask, before it paints.
    const root = document.documentElement;
    const page = element.closest(".lfs-maia-game-page");
    const pending = () => root.hasAttribute("data-lfs-board-layout-pending") ||
      page?.hasAttribute("data-lfs-maia-layout-pending");
    stack.inert = true;
    if (pending()) {
      const observer = new MutationObserver(() => {
        if (pending()) return;
        observer.disconnect();
        openBoard(state, settings);
      });
      observer.observe(root, { attributes: true, attributeFilter: ["data-lfs-board-layout-pending"] });
      if (page) observer.observe(page, { attributes: true, attributeFilter: ["data-lfs-maia-layout-pending"] });
      stopFlip = () => { observer.disconnect(); finishFlip(); };
      return;
    }
    const face = board.state.dom.elements.container;
    if (!face.offsetWidth || !canFlipBoard(face, settings)) return finishFlip();
    element.setAttribute("data-lfs-self-play-flipping", "");
    useFlatBounds();
    let intro = state.clockId && createClockIntro(face, settings, state.orientation);
    const stop = animateBoardFlip(face, settings, () => face, () => {
      finishFlip(intro);
      prepareNextFlip(settings);
    }, null, false, true);
    stopFlip = () => { intro?.remove(); intro = null; stop(); };
  }

  function finishFlip(intro) {
    if (intro) {
      // The board is flat now. Keep it inert and the clock paused through
      // the handoff from the two dial arcs to the real remaining times.
      element.setAttribute("data-lfs-clock-expanding", "");
      stopFlip = () => { intro.remove(); finishFlip(); };
      const { container, board: surface } = board.state.dom.elements;
      intro.expand(container, globalThis.LichessZenLayout?.clockTarget?.(surface), finishFlip);
      return;
    }
    stopFlip = null;
    releasePieces?.();
    stack.inert = false;
    element.removeAttribute("data-lfs-clock-expanding");
    element.removeAttribute("data-lfs-self-play-flipping");
    // The pieces are already on their final squares. Restore hit testing without repositioning them.
    restoreBounds?.();
    restoreBounds = null;
    element.dispatchEvent(new Event("lfs-self-play-flip-end", { bubbles: true }));
    const pending = pendingUpdate;
    pendingUpdate = null;
    if (pending) apply(pending.state, pending.onPosition);
  }

  function apply(state, onPosition, buffered = false) {
    const update = { orientation: state.orientation, turnColor: state.turn,
      check: state.check, lastMove: state.lastMove,
      movable: { color: state.color, dests: new Map(state.dests), rookCastle: state.variant === "chess960" },
      drawable: { autoShapes: endgameShapes(state.fen, state.endgame) } };
    if (!state.pendingPromotion) update.fen = state.fen;
    if (state.flip || state.instant) {
      const current = board.state;
      current.animation.current = undefined;
      const reverse = state.orientation && state.orientation !== current.orientation;
      delete update.orientation;
      configure(current, update);
      if (reverse && buffered) {
        // The public toggle rebuilds the entire wrapper, removing the running
        // replay with it. Our coordinate-free board only needs the new POV,
        // the corresponding piece positions and a refresh of any SVG marks.
        toggleOrientation(current);
        element.classList.toggle("orientation-white", current.orientation === "white");
        element.classList.toggle("orientation-black", current.orientation === "black");
        current.dom.bounds.clear();
        if (current.drawable.prevSvgHash) {
          current.dom.elements.svg.querySelector("g").replaceChildren();
          current.dom.elements.customSvg.querySelector("g").replaceChildren();
          current.drawable.prevSvgHash = "";
        }
        current.dom.redrawNow();
        renderResized(current);
      } else if (reverse) board.toggleOrientation();
      else current.dom.redrawNow();
    } else board.set(update);
    committedMotion = Boolean(state.beforeFlip && board.state.animation.current);
    onPosition?.(state);
  }

  function bufferedUpdate(state, onPosition, settings) {
    const outgoing = board.state.dom.elements.container;
    const layer = document.createElement("div");
    layer.dataset.lfsPuzzleIntro = "";
    layer.dataset.lfsLiveOutgoing = "";
    layer.inert = true;
    layer.setAttribute("aria-hidden", "true");
    const detachLayer = matchBoardLayer(layer, outgoing);
    const width = parseFloat(layer.style.width) || element.clientWidth;
    const hadReserve = !!stack.querySelector(".lfs-deployment-reserve");
    const incoming = prepareIncomingFace(layer, state, settings);
    const intro = state.clockId && createClockIntro(incoming.face, settings, state.orientation);
    // Both sides use the same playing surface. Copy the already measured
    // path before connecting the replay, avoiding a forced layout of every
    // incoming piece. Clock/resize updates still refresh both outlines.
    const outline = settings.selfPlayTurnOutline && outgoing.querySelector(".lfs-self-play-turn-outline");
    const reuseOutline = outline?.lfsFlipRim && outline.lfsFlipRim.boardWidth === board.state.dom.elements.board.clientWidth;
    if (reuseOutline) {
      const copy = outline.cloneNode(true);
      copy.lfsFlipRim = outline.lfsFlipRim;
      copy.style.color = "var(--lfs-" + incoming.face.dataset.lfsPuzzleTurn + "-piece-color)";
      incoming.face.append(copy);
    }
    stack.inert = true;
    element.setAttribute("data-lfs-self-play-flipping", "");
    element.append(layer);
    if (settings.selfPlayTurnOutline) {
      document.dispatchEvent(new Event(reuseOutline ? "lfs-game-clock-change" : "lfs-self-play-turn-change"));
    }
    let stopDrops, committed = false;
    function commit(startTime) {
      if (committed) return;
      committed = true;
      releasePieces(true);
      delete layer.dataset.lfsLiveOutgoing;
      apply(state, null, true);
      const showReserve = startTime !== undefined && incoming.drops.length && incoming.reserve;
      onPosition?.(showReserve ? { ...state, reserve: incoming.reserve, dropTargets: [] } : state);
      if (hadReserve || stack.querySelector(".lfs-deployment-reserve")) {
        updateBounds(board.state);
        renderResized(board.state);
      }
      board.state.dom.elements.board.dispatchEvent(new Event("lfs-self-play-reserve-layout", { bubbles: true }));
      syncLastMove();
      if (showReserve) stopDrops = replayDrops(stack, incoming.drops, startTime);
    }
    function finish(completed) {
      try {
        if (completed) commit();
        if (stopDrops) {
          stopDrops();
          onPosition?.(state);
        }
      } finally {
        detachLayer();
        layer.remove();
        if (!completed) intro?.remove();
        finishFlip(completed && intro);
      }
    }
    const cancel = playBoardTransition(outgoing, incoming, settings, () => finish(true), {
      previousTurn: settings.selfPlayTurnOutline ? board.state.turnColor : null,
      onEdge: commit, width, fade: state.finishedTransition,
    });
    stopFlip = () => {
      cancel();
      finish(false);
    };
  }

  return {
    transitionTo(swap, settings = globalThis.LichessSettings.defaults, fade = false) {
      cancelFlip();
      const face = board.state.dom.elements.container;
      if (!canFlipBoard(face, settings)) {
        swap();
        return;
      }
      if (waitForCommittedMove(() => this.transitionTo(swap, settings, fade))) return;
      stack.inert = true;
      element.setAttribute("data-lfs-self-play-flipping", "");
      useFlatBounds();
      freezeOutgoing();
      let cancel;
      cancel = animateBoardFlip(face, settings, () => {
        // The swap may update this Chessground, which normally cancels a flip.
        stopFlip = null;
        releasePieces(true);
        const next = swap();
        // An orientation change can replace the Chessground DOM and its bounds.
        // Redraw the new position with untransformed dimensions before it opens.
        restoreBounds();
        useFlatBounds();
        if (next === board.state.dom.elements.container) board.state.dom.redrawNow();
        stopFlip = cancel;
        return next;
      }, () => {
        finishFlip();
      }, null, fade);
      stopFlip = cancel;
    },
    update(state, onPosition, settings = globalThis.LichessSettings.defaults) {
      cancelPreparation();
      // State notifications can arrive while a transition is still playing.
      // Defer them until the board has landed instead of cancelling its rotation.
      if (stopFlip && !state.flip) {
        pendingUpdate = { state, onPosition };
        return;
      }
      cancelFlip();
      if (state.entering) {
        // The picker hid the entire stack. ResizeObserver has not run yet,
        // so the container can still be zero pixels wide or sized for a
        // different variant. Lay out the new face before computing perspective.
        apply(state, onPosition);
        updateBounds(board.state);
        element.dispatchEvent(new Event("lfs-self-play-board-shown", { bubbles: true }));
        updateBounds(board.state);
        renderResized(board.state);
        board.state.dom.redrawNow();
        syncLastMove();
        if (canFlipBoard(element, settings)) openBoard(state, settings);
        return;
      }
      if (!state.flip || !canFlipBoard(element, settings)) {
        apply(state, onPosition);
        if (!state.beforeFlip) prepareNextFlip(settings);
        return;
      }
      // Chessground measures .cg-wrap on resize. Only rotate its contents.
      if (waitForCommittedMove(() => this.update(state, onPosition, settings))) return;
      useFlatBounds();
      freezeOutgoing();
      bufferedUpdate(state, onPosition, settings);
    },
    cancelFlip,
    destroy() {
      pendingUpdate = null;
      cancelFlip();
      cancelPreparation();
      disconnectChessgroundResize(element);
      board.destroy();
    },
  };
}
export { animateBoardFlip, animateBufferedBoardFlip, canFlipBoard } from "./board-flip.mjs";
export { puzzleHistory } from "./puzzle-history.mjs";
export { matchBoardLayer, prepareIncomingFace, playBoardTransition, prepareBoardReplay as preparePuzzleReplay,
  drawBoardFace as drawPuzzleFace } from "./board-replay.mjs";
