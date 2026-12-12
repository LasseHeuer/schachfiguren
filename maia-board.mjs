import { Chessground } from "chessground";
import { endgameShapes } from "./maia-endgame-glyphs.mjs";

export function createBoard(element, onMove, onSelect) {
  const board = Chessground(element, {
    coordinates: false,
    events: { select: onSelect },
    movable: { free: false, rookCastle: false, events: { after: onMove } },
    premovable: { enabled: false },
  });
  return {
    update(state) {
      const update = { orientation: state.orientation, turnColor: state.turn,
        check: state.check, lastMove: state.lastMove,
        movable: { color: state.color, dests: new Map(state.dests), rookCastle: state.variant === "chess960" },
        drawable: { autoShapes: endgameShapes(state.fen, state.endgame) } };
      if (!state.pendingPromotion) update.fen = state.fen;
      board.set(update);
    },
    destroy: () => board.destroy(),
  };
}
