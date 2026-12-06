// Matches the endgame glyph paths and placement used by Lichess' Chessground shapes.
const FILES = "abcdefgh";
const LOSER_GLYPHS = { mate: "mate", resign: "resign", timeout: "abandoned", outoftime: "outoftime" };
const DRAW_GLYPHS = { stalemate: "stalemate", draw: "draw", insufficientMaterialClaim: "draw", timeout: "draw", outoftime: "draw" };
const GLYPH_PATHS = {
  mate: ["#df5353", '<path fill="none" stroke="#fff" stroke-width="8" d="M38 18 33 82M62 18l-5 64M20 40h60M18 62h60"/>'],
  resign: ["#df5353", '<path fill="#fff" transform="translate(10 10) scale(.8)" d="M20 14h8v72h-8zm8 4h45c4 0 6 3 3 6l-9 19 9 19c3 3 1 6-3 6H28z"/>'],
  abandoned: ["#df5353", '<path fill="#fff" transform="translate(11 11) scale(.78)" d="M18 12h10v76H18zm10 0h28v10H28zm0 66h28v10H28zM47 42h25L62 32l7-7 23 24-23 24-7-7 10-10H47z"/>'],
  outoftime: ["#df5353", '<circle cx="50" cy="50" r="32" fill="none" stroke="#fff" stroke-width="8"/><path fill="#fff" d="M46 30h8v22h-8zm0 18h20v8H46z"/>'],
  unknown: ["#df5353", '<path fill="#fff" transform="translate(10 10) scale(.8)" d="M18 18h12l20 20 20-20h12v12L62 50l20 20v12H70L50 62 30 82H18V70l20-20L18 30z"/>'],
  draw: ["#82c2ef", '<path fill="#fff" transform="translate(10 10) scale(.8)" d="M18 27h64v12H18zm0 34h64v12H18z"/>'],
  stalemate: ["#82c2ef", '<path fill="none" stroke="#fff" stroke-width="9" d="M31 48v-9c0-11 8-19 19-19s19 8 19 19v9"/><path fill="#fff" d="M24 43h52v38H24z"/><circle cx="50" cy="59" r="4" fill="#82c2ef"/><path fill="#82c2ef" d="M47 60h6v12h-6z"/>'],
};

function svgForGlyph(glyph) {
  const [fill, path] = GLYPH_PATHS[glyph] ?? GLYPH_PATHS.unknown;
  return `<defs><filter id="a"><feDropShadow dx="4" dy="7" flood-opacity=".5" stdDeviation="5"/></filter></defs><g transform="matrix(.4 0 0 .4 71 -12)"><circle cx="50" cy="50" r="50" fill="${fill}" filter="url(#a)"/>${path}</g>`;
}

export function endgameGlyphForColor(endgame, color) {
  if (!endgame) return undefined;
  if (endgame.winner === "draw" || !endgame.winner) return DRAW_GLYPHS[endgame.reason];
  if (color === endgame.winner) return undefined;
  return LOSER_GLYPHS[endgame.reason] ?? "unknown";
}

export function endgameShapes(fen, endgame) {
  if (!endgame || ["aborted", "noStart"].includes(endgame.reason)) return [];
  const colors = endgame.winner && endgame.winner !== "draw"
    ? [endgame.winner === "white" ? "black" : "white"]
    : ["white", "black"];
  return colors.flatMap(color => {
    const orig = findKingSquare(fen, color);
    const glyph = endgameGlyphForColor(endgame, color);
    return orig && glyph ? [{ orig, brush: "", customSvg: { html: svgForGlyph(glyph), center: "orig" } }] : [];
  });
}

export function endgameGlyphSvg(glyph) {
  return svgForGlyph(glyph);
}

function findKingSquare(fen, color) {
  const target = color === "white" ? "K" : "k";
  const rows = fen.split(" ")[0].split("/");
  for (let row = 0; row < rows.length; row += 1) {
    let file = 0;
    for (const piece of rows[row]) {
      const empty = Number(piece);
      if (empty) {
        file += empty;
      } else {
        if (piece === target) return `${FILES[file]}${8 - row}`;
        file += 1;
      }
    }
  }
  return undefined;
}
