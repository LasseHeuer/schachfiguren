import { animateBoardFlip } from "./board-flip.mjs";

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

  function play() {
    cancel?.();
    cancel = animateBoardFlip(board, settings, () => {
      side = 1 - side;
      return paint();
    }, () => { cancel = null; });
  }

  return {
    stop: () => cancel?.(),
    play,
    show(values) {
      settings = values;
      paint();
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const enabled = settings.boardFlipEnabled && !settings.disableAnimations && !reduced;
      note.textContent = !settings.boardFlipEnabled ? "Im Self Play ausgeschaltet."
        : settings.disableAnimations ? "Animationen sind unter Effekte deaktiviert."
        : reduced ? "Das System reduziert Bewegungen."
        : "Regler bewegen, um die Drehung zu testen.";
      if (enabled) play();
    },
  };
}
