const observers = new WeakMap();

export function disconnectChessgroundResize(element) {
  observers.get(element)?.disconnect();
  observers.delete(element);
}

// Chessground 9.2.1 creates an observer each time it rebuilds its DOM.
// The board bundle injects this binding so rebuild and destroy can release it.
export class ChessgroundResizeObserver {
  constructor(callback) {
    this.observer = new globalThis.ResizeObserver(callback);
  }

  observe(element) {
    disconnectChessgroundResize(element);
    this.observer.observe(element);
    observers.set(element, this.observer);
  }
}
