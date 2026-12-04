import { Chessground } from "chessground";

export function createBoard(element, onMove) {
  const board = Chessground(element, {
    movable: { free: false, rookCastle: false, events: { after: onMove } },
    premovable: { enabled: false },
  });
  return {
    update(state) {
      board.set({ fen: state.fen, orientation: state.orientation, turnColor: state.turn,
        check: state.check, lastMove: state.lastMove, movable: { color: state.color, dests: new Map(state.dests) } });
    },
    destroy: () => board.destroy(),
  };
}
