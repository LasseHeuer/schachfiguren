// Store budgets only. A running timestamp is local to the visible position
// and must never survive a tab change, a board transition or a reload.
export function createGameClock({ initialMs, incrementMs }) {
  if (!Number.isSafeInteger(initialMs) || initialMs < 1000 || initialMs > 86_400_000 ||
      !Number.isSafeInteger(incrementMs) || incrementMs < 0 || incrementMs > 3_600_000) {
    throw new Error("Bitte eine gültige Spielzeit und ein gültiges Inkrement eingeben.");
  }
  return { initialMs, incrementMs, white: initialMs, black: initialMs };
}

export function validGameClock(clock) {
  return [clock?.initialMs, clock?.incrementMs, clock?.white, clock?.black].every(n => Number.isSafeInteger(n) && n >= 0)
    && clock.initialMs >= 1000 && clock.initialMs <= 86_400_000 && clock.incrementMs <= 3_600_000;
}

export function turnClock(clock, turn, now = () => performance.now()) {
  let started;
  function read() {
    return started === undefined ? clock[turn] : Math.max(0, clock[turn] - Math.floor(now() - started));
  }
  return {
    turn, read,
    get running() { return started !== undefined; },
    start() { started ??= now(); },
    pause() {
      clock[turn] = read();
      started = undefined;
      return clock[turn];
    },
  };
}

export function clockText(ms) {
  const tenths = Math.ceil(ms / 100);
  if (tenths < 100) return "00:0" + Math.floor(tenths / 10) + "," + tenths % 10;
  const seconds = Math.ceil(ms / 1000);
  return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
}
