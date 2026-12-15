import { Chessground } from "chessground";
import { memo } from "chessground/util";
import { endgameShapes } from "./maia-endgame-glyphs.mjs";
import { animateBoardFlip } from "./board-flip.mjs";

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

  function finishFlip() {
    stopFlip = null;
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
    // Unrelated games must never interpolate individual pieces across the board.
    const instant = state.flip || state.instant;
    const animationEnabled = board.state.animation.enabled;
    if (instant) {
      board.state.animation.current = undefined;
      update.animation = { enabled: false };
    }
    board.set(update);
    if (instant) board.state.animation.enabled = animationEnabled;
    onPosition?.(state);
  }

  return {
    transitionTo(swap, settings = globalThis.LichessSettings.defaults, fade = false) {
      cancelFlip();
      const face = board.state.dom.elements.container;
      if (!settings.boardFlipEnabled || settings.disableAnimations || document.hidden || !face.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) {
        swap();
        return;
      }
      stack.inert = true;
      element.setAttribute("data-lfs-self-play-flipping", "");
      useFlatBounds();
      // Finish any piece movement before rotating the whole playing surface.
      board.state.animation.current = undefined;
      board.state.dom.redrawNow();
      let cancel;
      cancel = animateBoardFlip(face, settings, () => {
        // The swap may update this Chessground, which normally cancels a flip.
        stopFlip = null;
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
      if (!state.flip || !settings.boardFlipEnabled || settings.disableAnimations || document.hidden || !element.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) {
        apply(state, onPosition);
        return;
      }
      stack.inert = true;
      element.setAttribute("data-lfs-self-play-flipping", "");
      // Chessground measures .cg-wrap on resize. Only rotate its contents.
      useFlatBounds();
      // A committed move may still be waiting for Chessground's first paint.
      board.state.dom.redrawNow();
      const previousTurn = board.state.turnColor;
      const turnColor = turn => `var(--lfs-${turn === "black" ? "black" : "white"}-piece-color)`;
      const history = settings.boardFlipReplayMoves && state.replay?.slice(-settings.boardFlipReplayMoves);
      let replayFrame, replaying = false, landed = false;
      function completeReplay() {
        cancelAnimationFrame(replayFrame);
        replaying = false;
        apply(state);
        board.state.dom.redrawNow();
        if (landed) finishFlip();
      }
      function replay(duration) {
        replaying = true;
        const count = history.length;
        // Later moves receive progressively more time, within the same total duration.
        const falloff = (settings.boardFlipReplayFalloffPercent ?? 100) / 100;
        const boundary = i => duration * (i + falloff * i * (i - 1) / (2 * Math.max(1, count - 1))) /
          (count * (1 + (count > 1 ? falloff / 2 : 0)));
        let start, index = 0;
        function tick(now) {
          start ??= now;
          const elapsed = now - start;
          if (elapsed >= duration) return completeReplay();
          if (index < count && elapsed >= boundary(index)) {
            while (index + 1 < count && elapsed >= boundary(index + 1)) index++;
            const next = history[++index] ?? state;
            // Chessground eases each move in and out, including captures and castling.
            board.set({ fen: next.fen, turnColor: next.turn, check: next.check, lastMove: next.lastMove });
            const animation = board.state.animation.current;
            if (animation) animation.frequency = 1 / Math.max(1, boundary(index) - elapsed);
          }
          replayFrame = requestAnimationFrame(tick);
        }
        replayFrame = requestAnimationFrame(tick);
      }
      const stopRotation = animateBoardFlip(board.state.dom.elements.container, settings, incomingMs => {
        restoreBounds();
        if (history?.length) {
          apply({ ...state, ...history[0], color: null, dests: [], endgame: null });
          onPosition?.(state);
        } else apply(state, onPosition);
        useFlatBounds();
        board.state.dom.redrawNow();
        if (history?.length) replay(incomingMs + settings.boardFlipReplayMs);
        return board.state.dom.elements.container;
      }, () => {
        landed = true;
        if (!replaying) finishFlip();
      }, settings.selfPlayTurnOutline ? { from: turnColor(previousTurn), to: turnColor(state.turn) } : null, state.finishedTransition);
      stopFlip = () => {
        if (!landed) stopRotation();
        if (replaying) completeReplay();
      };
    },
    cancelFlip,
    destroy() {
      pendingUpdate = null;
      cancelFlip();
      board.destroy();
    },
  };
}
export { puzzleHistory } from "./puzzle-history.mjs";
