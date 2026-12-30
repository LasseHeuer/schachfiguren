import { Chessground } from "chessground";
import { configure } from "chessground/config";
import { updateBounds, renderResized } from "chessground/render";
import { memo } from "chessground/util";
import { disconnectChessgroundResize } from "./chessground-resize.mjs";
import { endgameShapes } from "./maia-endgame-glyphs.mjs";
import { animateBoardFlip, canFlipBoard } from "./board-flip.mjs";
import { prepareIncomingFace, playBoardTransition } from "./board-replay.mjs";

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
        mix(rect.width, target.width) / 100 + "," + mix(rect.height, target.height) / 100 + ")";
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

  function syncLastMove() {
    board.state.dom.elements.board.dispatchEvent(new Event("lfs-last-move-sync", { bubbles: true }));
  }

  function finishFlip() {
    stopFlip = null;
    releasePieces?.();
    stack.inert = false;
    element.removeAttribute("data-lfs-self-play-flipping");
    // The pieces are already on their final squares. Restore hit testing without repositioning them.
    restoreBounds?.();
    restoreBounds = null;
    element.dispatchEvent(new Event("lfs-self-play-flip-end", { bubbles: true }));
    const pending = pendingUpdate;
    pendingUpdate = null;
    if (pending) apply(pending.state, pending.onPosition);
  }

  function apply(state, onPosition) {
    const update = { orientation: state.orientation, turnColor: state.turn,
      check: state.check, lastMove: state.lastMove,
      movable: { color: state.color, dests: new Map(state.dests), rookCastle: state.variant === "chess960" },
      drawable: { autoShapes: endgameShapes(state.fen, state.endgame) } };
    if (!state.pendingPromotion) update.fen = state.fen;
    if (state.flip || state.instant) {
      // board.set would redraw the old pieces in the new orientation, then
      // schedule a second render. Configure the position before rebuilding.
      board.state.animation.current = undefined;
      const reverse = state.orientation && state.orientation !== board.state.orientation;
      delete update.orientation;
      configure(board.state, update);
      if (reverse) board.toggleOrientation();
      else board.state.dom.redrawNow();
    } else board.set(update);
    onPosition?.(state);
  }

  function bufferedUpdate(state, onPosition, settings) {
    const outgoing = board.state.dom.elements.container;
    const layer = document.createElement("div");
    layer.dataset.lfsPuzzleIntro = "";
    layer.dataset.lfsLiveOutgoing = "";
    layer.inert = true;
    layer.setAttribute("aria-hidden", "true");
    const width = outgoing.offsetWidth || parseFloat(outgoing.style.width) || element.clientWidth;
    const height = outgoing.offsetHeight || parseFloat(outgoing.style.height) || element.clientHeight;
    // Let the buffer follow resizes while preserving Chessground's rounding.
    layer.style.width = "calc(100% - " + (element.clientWidth - width) + "px)";
    layer.style.height = "calc(100% - " + (element.clientHeight - height) + "px)";
    const incoming = prepareIncomingFace(layer, state, settings);
    stack.inert = true;
    element.setAttribute("data-lfs-self-play-flipping", "");
    element.append(layer);
    if (settings.selfPlayTurnOutline) document.dispatchEvent(new Event("lfs-self-play-turn-change"));
    let stopDrops, committed = false;
    function commit(startTime) {
      if (committed) return;
      committed = true;
      releasePieces(true);
      delete layer.dataset.lfsLiveOutgoing;
      apply(state);
      // Changing orientation replaces the children of .cg-wrap. Reattach the
      // running Web Animations in this same task, before the next paint.
      if (layer.parentElement !== element) element.append(layer);
      const showReserve = startTime !== undefined && incoming.drops.length && incoming.reserve;
      onPosition?.(showReserve ? { ...state, reserve: incoming.reserve, dropTargets: [] } : state);
      if (state.reserve && stack.querySelector(".lfs-deployment-reserve")) {
        updateBounds(board.state);
        renderResized(board.state);
        board.state.dom.elements.board.dispatchEvent(new Event("lfs-self-play-reserve-layout", { bubbles: true }));
      }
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
        layer.remove();
        finishFlip();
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
        const face = board.state.dom.elements.container;
        if (!face.offsetWidth || !canFlipBoard(face, settings)) return;
        stack.inert = true;
        element.setAttribute("data-lfs-self-play-flipping", "");
        useFlatBounds();
        stopFlip = animateBoardFlip(face, settings, () => face, finishFlip, null, false, true);
        return;
      }
      if (!state.flip || !canFlipBoard(element, settings)) {
        apply(state, onPosition);
        return;
      }
      // Chessground measures .cg-wrap on resize. Only rotate its contents.
      useFlatBounds();
      freezeOutgoing();
      bufferedUpdate(state, onPosition, settings);
    },
    cancelFlip,
    destroy() {
      pendingUpdate = null;
      cancelFlip();
      disconnectChessgroundResize(element);
      board.destroy();
    },
  };
}
export { animateBoardFlip, animateBufferedBoardFlip, canFlipBoard } from "./board-flip.mjs";
export { puzzleHistory } from "./puzzle-history.mjs";
export { prepareIncomingFace, playBoardTransition, prepareBoardReplay as preparePuzzleReplay,
  drawBoardFace as drawPuzzleFace } from "./board-replay.mjs";
