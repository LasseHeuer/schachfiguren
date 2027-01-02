import { animateBufferedBoardFlip, rewindSettings, snapshotTiming, replayDistance, replayTiming, replaySchedule } from "./board-flip.mjs";
import { createClockIntro } from "./clock-intro.mjs";

export { replayTiming };

const positions = [
  ["r.bqkbnr", "pppp.ppp", "..n.....", "....p...", "....P...", ".....N..", "PPPP.PPP", "RNBQKB.R"],
  ["........", ".....pk.", ".r....pp", "..p.....", "...P....", "....R.P.", ".....PKP", "........"],
];

export function createFlipPreview(panel) {
  const board = panel.querySelector(".flip-board");
  const note = panel.querySelector("#flip-note");
  const cells = Array.from({ length: 64 }, () => board.appendChild(document.createElement("span")));
  let side = 0;
  let settings;
  let cancel;

  function paint() {
    board.style.color = side ? settings.blackPieceColor : settings.whitePieceColor;
    cells.forEach((cell, index) => {
      const row = Math.floor(index / 8);
      const col = index % 8;
      const symbol = positions[side][row][col];
      cell.style.backgroundColor = (row + col) % 2 ? settings.boardDarkDark : settings.boardLightDark;
      if (symbol === ".") {
        cell.style.removeProperty("--piece-image");
        cell.style.removeProperty("--piece-color");
        return;
      }
      const white = symbol === symbol.toUpperCase();
      const asset = globalThis.LichessSettings.getPieceAsset(settings, white ? "w" : "b", symbol.toLowerCase());
      cell.style.setProperty("--piece-image", 'url("' + chrome.runtime.getURL(asset) + '")');
      cell.style.setProperty("--piece-color", white ? settings.whitePieceColor : settings.blackPieceColor);
    });
    return board;
  }

  function play(silent = false) {
    cancel?.();
    const first = board.cloneNode(true);
    first.style.position = "absolute";
    first.style.inset = "0";
    board.before(first);
    side = 1 - side;
    paint();
    const intro = createClockIntro(board, settings, side ? "black" : "white", true);
    function finish() {
      first.remove();
      cancel = null;
      if (!intro) return;
      intro.expand(board, null, () => { cancel = null; });
      cancel = intro.remove;
    }
    const stop = animateBufferedBoardFlip(first, board, silent ? { ...settings, boardFlipSound: null } : settings,
      finish, [], { colors: { from: first.style.color, to: board.style.color } });
    cancel = () => { stop(); first.remove(); intro?.remove(); cancel = null; };
    return stop.startTime;
  }

  return {
    stop() {
      cancel?.();
      globalThis.LichessFlipSound?.cancel();
    },
    play,
    show(values) {
      settings = values;
      const round = settings.boardBevelEnabled && settings.boardFieldShape === "round";
      board.style.setProperty("border-radius", round ? settings.boardRoundPercent / 16 + "%" : "", "important");
      paint();
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const enabled = settings.boardFlipEnabled && !settings.disableAnimations && !reduced;
      note.textContent = !settings.boardFlipEnabled ? "Brettdrehung ausgeschaltet."
        : settings.disableAnimations ? "Animationen sind unter Effekte deaktiviert."
        : reduced ? "Das System reduziert Bewegungen."
        : "Regler bewegen, um die Drehung zu testen.";
      if (enabled) play(true);
    },
  };
}

// Each piece moves at most once, so even strongly overlapping moves have
// independent animation tracks and can be played in either direction.
const opening = ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "d2d3", "d7d6", "b1c3", "g8f6"];

export function createTimingPreview(panel, playSound) {
  const board = panel.querySelector(".timing-board");
  const track = panel.querySelector(".timing-track div");
  const buttons = panel.querySelectorAll("[data-replay]");
  const pieces = new Map();
  const cells = Array.from({ length: 64 }, (_, index) => {
    const cell = board.appendChild(document.createElement("span"));
    const row = Math.floor(index / 8), col = index % 8;
    const role = ["rnbqkbnr", "pppppppp", "", "", "", "", "pppppppp", "rnbqkbnr"][row][col];
    if (role) {
      const square = "abcdefgh"[col] + (8 - row);
      pieces.set(square, { node: cell.appendChild(document.createElement("i")), role, white: row > 3 });
    }
    return cell;
  });
  let settings, timer, stopSound;
  let reverse = false;
  const animations = [];
  function stop() {
    clearTimeout(timer);
    stopSound?.();
    stopSound = null;
    for (const animation of animations.splice(0)) animation.cancel();
  }

  function play(backwards, automatic = false) {
    stop();
    reverse = backwards;
    const count = settings.boardFlipReplayMoves || 3;
    const moves = opening.slice(0, count);
    if (reverse) moves.reverse();
    const distances = moves.map(move => replayDistance([move.slice(0, 2), move.slice(2)]));
    const timing = reverse ? rewindSettings(settings) : settings;
    const counts = [1, 3, timing.boardFlipReplayMoves > 3 ? timing.boardFlipReplayMoves : 7];
    panel.querySelector(".replay-times").replaceChildren(...counts.map(count => {
      const item = document.createElement("span");
      item.textContent = count === 1 ? "1 Halbzug" : count + " Halbz\u00fcge";
      const time = document.createElement("strong");
      const ms = replayTiming(timing, count).duration;
      time.textContent = Math.round(ms) + " ms";
      item.append(time);
      return item;
    }));
    const schedule = replaySchedule(timing, count, distances);
    const { duration, boundary } = replayTiming(timing, count, distances);
    const lengths = moves.map((_, i) => Math.round(boundary(i + 1)) - Math.round(boundary(i)));
    panel.querySelector("#replay-breakdown").textContent =
      lengths.join(" + ") + " = " + Math.round(duration) + " ms";
    buttons.forEach(button => button.setAttribute("aria-pressed", String((button.dataset.replay === "reverse") === reverse)));
    panel.querySelector("#timing-length").textContent = count + (count === 1 ? " Halbzug" : " Halbz\u00fcge") + " \u00b7 " + Math.round(duration) + " ms";
    const paused = automatic && (settings.disableAnimations || matchMedia("(prefers-reduced-motion: reduce)").matches);
    const tracks = moves.map((move, i) => {
      const { node } = pieces.get(move.slice(0, 2));
      const x = move.charCodeAt(2) - move.charCodeAt(0);
      const y = Number(move[1]) - Number(move[3]);
      const frames = ["translate(0%, 0%)", "translate(" + x * 100 + "%, " + y * 100 + "%)"];
      if (reverse) frames.reverse();
      node.style.transform = frames[0];
      return { node, frames, ...schedule[i] };
    });
    function start() {
      if (duration) stopSound = playSound?.(duration);
      for (const { node, frames, start, end } of tracks) {
        animations.push(node.animate({ transform: frames, zIndex: [1, 1] }, {
          delay: start, duration: end - start, fill: "forwards", easing: "ease-in-out",
        }));
      }
      animations.push(track.animate({ transform: ["scaleX(0)", "scaleX(1)"] }, { duration, fill: "forwards" }));
    }
    if (!paused) timer = setTimeout(start, automatic ? 180 : 0);
  }
  buttons.forEach(button => button.addEventListener("click", () => play(button.dataset.replay === "reverse")));
  return {
    stop,
    show(values, backwards = reverse, snapshots = false) {
      settings = snapshots ? snapshotTiming(values) : values;
      panel.querySelector(".flip-actions strong").textContent = snapshots ? "Snapshot-Tempo" : "Zugvorschau";
      cells.forEach((cell, index) => {
        cell.style.backgroundColor = (Math.floor(index / 8) + index) % 2 ? settings.boardDarkDark : settings.boardLightDark;
      });
      for (const { node, white, role } of pieces.values()) {
        node.style.transform = "";
        const asset = globalThis.LichessSettings.getPieceAsset(settings, white ? "w" : "b", role);
        node.style.setProperty("--piece-image", 'url("' + chrome.runtime.getURL(asset) + '")');
        node.style.setProperty("--piece-color", white ? settings.whitePieceColor : settings.blackPieceColor);
      }
      play(backwards, true);
    },
  };
}
