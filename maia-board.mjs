import { Chessground } from "chessground";
import { updateBounds, renderResized } from "chessground/render";
import { memo } from "chessground/util";
import { disconnectChessgroundResize } from "./chessground-resize.mjs";
import { endgameShapes } from "./maia-endgame-glyphs.mjs";
import { animateBoardFlip, canFlipBoard, replayDistance, replaySchedule } from "./board-flip.mjs";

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

  function syncLastMove() {
    board.state.dom.elements.board.dispatchEvent(new Event("lfs-last-move-sync", { bubbles: true }));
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
      if (!canFlipBoard(face, settings)) {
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
      const tracks = new Map();
      const drops = new Map();
      const replayReserve = history?.[0]?.reserve;
      const showingReserve = replayReserve && Object.values(replayReserve).some(side => side.some(piece => piece.count));
      function removeDrop(key) {
        const drop = drops.get(key);
        if (!drop) return;
        drop.icon.remove();
        drop.hide?.cancel();
        drops.delete(key);
      }
      let approach;
      function completeReplay() {
        approach?.effect.cancel();
        for (const track of tracks.values()) track.effect?.cancel();
        tracks.clear();
        for (const key of drops.keys()) removeDrop(key);
        cancelAnimationFrame(replayFrame);
        replaying = false;
        apply(state, showingReserve ? onPosition : undefined);
        board.state.dom.redrawNow();
        element.removeAttribute("data-lfs-replaying");
        syncLastMove();
        if (landed) finishFlip();
      }
      function replay() {
        replaying = true;
        element.setAttribute("data-lfs-replaying", "");
        const count = history.length;
        // Each destination frame records the move that led to it.
        const distances = history.map((_, i) => replayDistance((history[i + 1] ?? state).lastMove));
        const moves = replaySchedule(settings, count, distances);
        const duration = moves.at(-1).end;
        const { animation, dom } = board.state;
        const plan = { anims: new Map(), fadings: new Map() };
        // One frame loop owns all moves. Chessground still identifies the moved
        // pieces (including the rook in castling) and captures for each FEN.
        const playback = { start: performance.now(), frequency: 1 / Math.max(1, duration), plan };
        const direction = board.state.orientation === "white" ? 1 : -1;
        function removeTrack(key) {
          tracks.get(key)?.effect?.cancel();
          tracks.delete(key);
          plan.anims.delete(key);
        }
        // Chessground places the piece at its destination. Animate the offset
        // independently so intermediate frames need no board render or DOM writes.
        function animatePiece(piece, track, origin = 0) {
          const { vector, move } = track;
          const offset = amount => (direction * vector[0] * (amount - origin)) + "% " + (-direction * vector[1] * (amount - origin)) + "%";
          const effect = piece.animate([
            { translate: offset(100), easing: "cubic-bezier(.333333,0,.666667,0)" },
            { translate: offset(50), easing: "cubic-bezier(.333333,1,.666667,1)" },
            { translate: offset(0) },
          ], { duration: move.end - move.start, fill: "backwards" });
          effect.startTime = start + move.start;
          track.effect = effect;
          track.piece = piece;
        }
        // Keep the victim on the board until contact. Both halves of the
        // motion use the same timeline, first relative to the source square,
        // then to the destination after Chessground commits the capture.
        function beginCapture(next, move, elapsed) {
          const [from, to] = next.lastMove ?? [];
          const mover = board.state.pieces.get(from);
          const target = board.state.pieces.get(to);
          if (!mover || !target || mover.color === target.color || tracks.has(from)) return;
          const contact = Math.min(moves[index + 1]?.start ?? Infinity, move.start + .65 * (move.end - move.start));
          if (elapsed >= contact) return;
          const piece = Array.from(dom.elements.board.children).find(el => el.cgKey === from && el.cgPiece);
          if (!piece) return;
          const vector = [from.charCodeAt(0) - to.charCodeAt(0), Number(from[1]) - Number(to[1])];
          approach = { vector, move, contact };
          animatePiece(piece, approach, 100);
        }
        // The reserve stays still while the destination rotates. Follow the
        // projected square in viewport coordinates with the same cubic easing.
        function beginDrop(key, next, move, elapsed) {
          const placed = board.state.pieces.get(key);
          if (!placed) return;
          const { color, role } = placed;
          const button = stack.querySelector('[data-reserve-color="' + color + '"][data-reserve-role="' + role + '"]');
          const item = next.reserve?.[color]?.find(piece => piece.role === role);
          if (!button || !item) return;
          const source = button.firstElementChild;
          const rect = source.getBoundingClientRect();
          button.classList.toggle("empty", !item.count);
          button.lastChild.textContent = String(item.count);
          button.title = item.label + " \u00d7 " + item.count;
          button.setAttribute("aria-label", button.title);
          if (!rect.width || elapsed >= move.end) return;
          const icon = source.cloneNode(false);
          icon.className = "lfs-replay-drop";
          icon.setAttribute("aria-hidden", "true");
          icon.style.backgroundColor = getComputedStyle(source).backgroundColor;
          document.body.append(icon);
          drops.set(key, { icon, rect, move });
        }
        function paintDrops(elapsed) {
          for (const [key, drop] of drops) {
            const { icon, rect, move } = drop;
            if (elapsed >= move.end) {
              removeDrop(key);
              continue;
            }
            const piece = Array.from(dom.elements.board.children).find(el => el.cgKey === key && el.cgPiece && !el.cgFading);
            if (!piece) {
              removeDrop(key);
              continue;
            }
            if (piece !== drop.piece) {
              drop.hide?.cancel();
              drop.piece = piece;
              drop.hide = piece.animate({ opacity: [0, 0] }, { duration: 1, fill: "both" });
            }
            const target = piece.getBoundingClientRect();
            const t = (elapsed - move.start) / (move.end - move.start);
            const progress = t < .5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3;
            const mix = (a, b) => a + (b - a) * progress;
            const x = mix(rect.left, target.left), y = mix(rect.top, target.top);
            icon.style.transform = "translate(" + x + "px," + y + "px) scale(" +
              mix(rect.width, target.width) / 100 + "," + mix(rect.height, target.height) / 100 + ")";
          }
        }
        let start, index = 0;
        function tick(now) {
          start ??= now;
          const elapsed = now - start;
          if (elapsed >= duration) return completeReplay();
          let changed = false;
          for (const [key, track] of tracks) {
            if (elapsed >= track.move.end) {
              removeTrack(key);
              changed = true;
            }
          }
          while (index < count && elapsed >= moves[index].start) {
            const move = moves[index];
            const next = history[index + 1] ?? state;
            if (!approach) beginCapture(next, move, elapsed);
            if (approach && elapsed < approach.contact) break;
            approach?.effect.cancel();
            approach = undefined;
            index++;
            changed = true;
            animation.current = playback;
            board.set({ fen: next.fen, turnColor: next.turn, check: next.check, lastMove: undefined });
            if (showingReserve && next.lastMove?.length === 1) beginDrop(next.lastMove[0], next, move, elapsed);
            const update = animation.current?.plan;
            animation.current = playback;
            if (!update || update === plan) continue;
            for (const [key, vector] of update.anims) {
              // A piece can move again before reaching its previous destination.
              const from = String.fromCharCode(key.charCodeAt(0) + vector[0]) + (Number(key[1]) + vector[1]);
              removeDrop(from);
              removeDrop(key);
              const prior = tracks.get(from);
              if (prior) {
                const t = Math.max(0, (prior.move.end - elapsed) / (prior.move.end - prior.move.start));
                const remaining = t < .5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3;
                vector[0] += prior.vector[0] * remaining;
                vector[1] += prior.vector[1] * remaining;
                removeTrack(from);
              }
              removeTrack(key);
              if (elapsed < move.end) {
                tracks.set(key, { vector, move });
                plan.anims.set(key, [0, 0, 0, 0]);
              }
            }
            for (const key of update.fadings.keys()) {
              if (!update.anims.has(key)) removeTrack(key);
            }
          }
          if (changed) {
            dom.redrawNow(true);
            for (const piece of dom.elements.board.children) {
              if (!piece.cgAnimating || piece.cgFading) continue;
              const track = tracks.get(piece.cgKey);
              if (track && track.piece !== piece) {
                track.effect?.cancel();
                animatePiece(piece, track);
              }
            }
          }
          if (drops.size) paintDrops(elapsed);
          replayFrame = requestAnimationFrame(tick);
        }
        replayFrame = requestAnimationFrame(tick);
      }
      const stopRotation = animateBoardFlip(board.state.dom.elements.container, settings, () => {
        restoreBounds();
        if (history?.length) {
          apply({ ...state, ...history[0], lastMove: undefined, color: null, dests: [], endgame: null });
          onPosition?.(showingReserve ? { ...state, reserve: replayReserve, dropTargets: [] } : state);
        } else apply(state, onPosition);
        if (state.reserve && stack.querySelector(".lfs-deployment-reserve")) {
          // The two rows change the board size. Measure before the first
          // incoming frame, while the container has no perspective transform.
          updateBounds(board.state);
          renderResized(board.state);
          board.state.dom.elements.board.dispatchEvent(new Event("lfs-self-play-reserve-layout", { bubbles: true }));
        }
        useFlatBounds();
        board.state.dom.redrawNow();
        if (history?.length) replay();
        syncLastMove();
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
      disconnectChessgroundResize(element);
      board.destroy();
    },
  };
}
export { animateBoardFlip, animateBufferedBoardFlip, canFlipBoard } from "./board-flip.mjs";
export { puzzleHistory, preparePuzzleReplay, drawPuzzleFace } from "./puzzle-history.mjs";
