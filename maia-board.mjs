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
    restoreBounds();
    restoreBounds = null;
    element.dispatchEvent(new Event("lfs-self-play-flip-end", { bubbles: true }));
  }

  function apply(state, onPosition) {
    const update = { orientation: state.orientation, turnColor: state.turn,
      check: state.check, lastMove: state.lastMove,
      movable: { color: state.color, dests: new Map(state.dests), rookCastle: state.variant === "chess960" },
      drawable: { autoShapes: endgameShapes(state.fen, state.endgame) } };
    if (!state.pendingPromotion) update.fen = state.fen;
    // Unrelated games must never interpolate individual pieces across the board.
    if (state.flip) {
      board.state.animation.current = undefined;
      update.animation = { enabled: false };
    }
    board.set(update);
    if (state.flip) board.state.animation.enabled = true;
    onPosition?.(state);
  }

  return {
    transitionTo(swap, settings = globalThis.LichessSettings.defaults) {
      cancelFlip();
      const face = board.state.dom.elements.container;
      if (!settings.boardFlipEnabled || settings.disableAnimations || document.hidden || !face.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) {
        swap();
        return;
      }
      stack.inert = true;
      let cancel;
      cancel = animateBoardFlip(face, settings, () => {
        // The swap may update this Chessground, which normally cancels a flip.
        stopFlip = null;
        const next = swap();
        stopFlip = cancel;
        return next;
      }, () => {
        stopFlip = null;
        stack.inert = false;
      });
      stopFlip = cancel;
    },
    update(state, onPosition, settings = globalThis.LichessSettings.defaults) {
      cancelFlip();
      if (!state.flip || !settings.boardFlipEnabled || settings.disableAnimations || document.hidden || !element.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) {
        apply(state, onPosition);
        return;
      }
      stack.inert = true;
      element.setAttribute("data-lfs-self-play-flipping", "");
      // Chessground measures .cg-wrap on resize. Only rotate its contents.
      useFlatBounds();
      const previousTurn = board.state.turnColor;
      const turnColor = turn => `var(--lfs-${turn === "black" ? "black" : "white"}-piece-color)`;
      stopFlip = animateBoardFlip(board.state.dom.elements.container, settings, () => {
        restoreBounds();
        apply(state, onPosition);
        useFlatBounds();
        board.state.dom.redrawNow();
        return board.state.dom.elements.container;
      }, finishFlip, settings.selfPlayTurnOutline ? { from: turnColor(previousTurn), to: turnColor(state.turn) } : null);
    },
    cancelFlip,
    destroy() {
      cancelFlip();
      board.destroy();
    },
  };
}
