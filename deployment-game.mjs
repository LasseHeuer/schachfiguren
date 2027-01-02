import { makeReview } from "./bot-analysis-review.mjs";
import { DEPLOYMENT_ELO } from "./deployment-engine.mjs";
import { renderFigureOdds } from "./figure-odds.mjs";
﻿import { makeSan } from "chessops/san";
import { makeUci, parseUci, parseSquare, opposite } from "chessops/util";
import { Deployment, DEPLOYMENT_ROLES } from "./deployment-chess.mjs";
import { getLegalMoves, positionToFen, squareName } from "./maia-chess.mjs";

const names = { king: "König", queen: "Dame", rook: "Turm", bishop: "Läufer", knight: "Springer", pawn: "Bauer" };
const setup = document.querySelector("#setup-screen");
const elo = setup.elements.elo;
const { min, max, step, initial } = DEPLOYMENT_ELO;
Object.assign(elo, { min, max, step, value: initial });
const eloOutput = setup.querySelector("output");
function showElo() {
  eloOutput.value = elo.value + " Elo";
  elo.setAttribute("aria-valuetext", eloOutput.value);
}
elo.addEventListener("input", showElo);
showElo();
const setupStorageKey = "deploymentChessSetup";
let odds = {};
let settingsTouched = false;
let game;

function send(type, data = {}) {
  parent.postMessage({ type: "lfs-maia-" + type, ...data }, "https://lichess.org");
}

let pieceSettings = LichessSettings.defaults;
function renderOdds() {
  const playerGives = setup.elements.side.value === "player";
  const color = setup.elements.color.value;
  const letters = { queen: "q", rook: "r", bishop: "b", knight: "n", pawn: "p" };
  setup.querySelector("legend").textContent = playerGives
    ? "Figurenvorgabe · Diese Figuren fehlen dir" : "Figurenvorgabe · Diese Figuren fehlen dem Bot";
  renderFigureOdds(document.querySelector("#lc0-odds"), odds,
    playerGives && color !== "random" ? opposite(color) : color, pieceSettings,
    (side, role) => chrome.runtime.getURL(LichessSettings.getPieceAsset(pieceSettings, side[0], letters[role])),
    next => {
      odds = next;
      settingsTouched = true;
      renderOdds();
    });
}
setup.onchange = () => { settingsTouched = true; renderOdds(); };
elo.addEventListener("input", () => { settingsTouched = true; });
document.querySelector("#close").onclick = () => send("close");
renderOdds();
const setupLoaded = chrome.storage.local.get([...Object.keys(pieceSettings), setupStorageKey]).then(stored => {
  pieceSettings = LichessSettings.normalize(stored);
  const saved = stored[setupStorageKey];
  if (!settingsTouched && saved && typeof saved === "object") {
    if (["white", "black", "random"].includes(saved.color)) setup.elements.color.value = saved.color;
    if (["bot", "player"].includes(saved.side)) setup.elements.side.value = saved.side;
    if (Number.isFinite(saved.elo)) elo.value = Math.max(min, Math.min(max, saved.elo));
    const limits = { queen: 1, rook: 2, bishop: 2, knight: 2, pawn: 8 };
    for (const [role, limit] of Object.entries(limits)) {
      const count = saved.odds?.[role];
      if (Number.isInteger(count) && count >= 0 && count <= limit) odds[role] = count;
    }
    setup.elements.noCheckDrops.checked = saved.noCheckDrops === true;
    showElo();
  }
  renderOdds();
}).catch(() => { renderOdds(); });

setup.onsubmit = async event => {
  event.preventDefault();
  await setupLoaded;
  const data = new FormData(setup);
  void chrome.storage.local.set({ [setupStorageKey]: { color: data.get("color"), side: data.get("side"),
    elo: Number(data.get("elo")), noCheckDrops: data.has("noCheckDrops"), odds: { ...odds } } });
  const player = data.get("color") === "random" ? (Math.random() < 0.5 ? "white" : "black") : data.get("color");
  const position = Deployment.fromFen(undefined, data.has("noCheckDrops"));
  const side = data.get("side");
  const giver = side === "player" ? player : opposite(player);
  for (const [role, count] of Object.entries(odds)) position.pockets[giver][role] -= count;
  game = { player, elo: Number(data.get("elo")), line: [{ position }], view: 0, previewGame: "bot:" + crypto.randomUUID() };
  send("game-started");
  advance();
};

function advance(view = game.line.length - 1) {
  game.view = view;
  const { position } = game.line.at(-1);
  const key = pos => positionToFen(pos).split(" ").slice(0, 4).join(" ");
  const current = key(position);
  const repeated = game.line.filter(entry => key(entry.position) === current).length >= 3;
  const outcome = position.outcome();
  game.end = null;
  game.error = null;
  game.promotions = null;
  resetSelection();
  if (outcome || repeated || position.halfmoves >= 100) {
    game.end = { reason: outcome?.winner ? "mate" : position.isStalemate() ? "stalemate" : "draw",
      winner: outcome?.winner ?? "draw" };
  }
  render();
  if (!game.end && position.turn !== game.player) void search(game);
}

async function search(current) {
  const token = current.search = {};
  current.error = null;
  render();
  try {
    const result = await chrome.runtime.sendMessage({ type: "deployment-search", elo: current.elo, noCheckDrops: current.line[0].position.noCheckDrops,
      fen: positionToFen(current.line[0].position), history: current.line.slice(1).map(entry => makeUci(entry.move)) });
    if (game !== current || current.search !== token || current.end) return;
    if (!result?.move) throw new Error(result?.error || "Engine nicht erreichbar");
    play(parseUci(result.move), current.line.length - 1, current.view < current.line.length - 1);
  } catch (error) {
    if (game !== current || current.search !== token || current.end) return;
    current.error = error.message;
    render();
  }
}

function play(move, from = game.view, keepView = false) {
  const position = game.line[from].position.clone();
  if (!move || !position.isLegal(move)) throw new Error("Ungültiger Zug");
  const san = makeSan(position, move);
  position.play(move);
  game.search = null;
  game.line.splice(from + 1);
  game.line.push({ position, move, san });
  send("sound", { san });
  advance(keepView ? game.view : game.line.length - 1);
}

function resetSelection() {
  const { position } = game.line[game.view];
  game.role = position.pockets[position.turn].king ? "king" : null;
}

function playable() {
  if (game.review) return false;
  const { position } = game.line[game.view];
  return position.turn === game.player && (game.view < game.line.length - 1 || !game.end);
}

function render() {
  const { player, view, line, end, role, promotions } = game;
  const { position, move } = line[view];
  const live = view === line.length - 1;
  const enabled = playable() && !promotions;
  const reserve = {};
  for (const color of ["white", "black"]) {
    reserve[color] = DEPLOYMENT_ROLES.map(piece => ({
      role: piece, label: names[piece], count: position.pockets[color][piece],
      selected: enabled && color === position.turn && role === piece,
      enabled: enabled && color === player && position.dropTargets(piece).nonEmpty(),
    }));
  }
  const dests = new Map();
  if (enabled && !role) {
    for (const candidate of getLegalMoves(position)) {
      const from = squareName(candidate.from);
      const to = squareName(candidate.to);
      if (!dests.has(from)) dests.set(from, []);
      if (!dests.get(from).includes(to)) dests.get(from).push(to);
    }
  }
  send("board-state", {
    previewGame: game.previewGame, previewNode: view,
    fen: positionToFen(position).replace(/\[.*\]/, ""), variant: "deploymentchess",
    orientation: player, turn: position.turn, check: position.isCheck(), reserve,
    lastMove: move ? [move.from, move.to].filter(Number.isInteger).map(squareName) : null,
    color: enabled ? player : undefined, dests: [...dests], endgame: live ? end : null,
    dropTargets: enabled && role ? [...position.dropTargets(role)].map(squareName) : [],
    promotion: promotions?.map(m => names[m.promotion]), promotionPieces: promotions?.map(m => m.promotion),
    promotionSquare: promotions && squareName(promotions[0].to), pendingPromotion: !!promotions,
  });
  let status = "Fairy-Stockfish rechnet …";
  if (!live) status = "Partieverlauf";
  else if (end) status = end.winner === "draw" ? (end.reason === "stalemate" ? "Patt" : "Remis") :
    end.winner === player ? "Schachmatt · Du gewinnst" : end.reason === "resign" ? "Aufgegeben" : "Schachmatt · Du verlierst";
  else if (game.error) status = game.error;
  else if (playable()) status = role === "king" ? "König platzieren" : position.isCheck() ? "Schach" : "Dein Zug";
  if (game.review) status = "Analyse: " + (game.review.results.get(view) ?? game.review.error ?? "Fairy-Stockfish rechnet …");
  send("table", { reviewData: game.review && { completed: game.review.results.size, total: line.length, report: game.review.report, error: game.review.error, deep: game.review.deep }, deploymentReview: game.review ? "active" : end ? "available" : null, status: "Platzierschach · " + status, moves: line.slice(1).map(entry => entry.san),
    ply: view, resign: !end, undo: !end && line.length > (player === "white" ? 1 : 2),
    retry: !!game.error && !end, choices: [] });
}

window.addEventListener("message", event => {
  if (event.source !== parent || event.origin !== "https://lichess.org") return;
  const { type, action, index, role, square, from, to } = event.data ?? {};
  if (type === "lfs-maia-theme") {
    document.documentElement.style.setProperty("--maia-font-family", event.data.fontFamily);
    document.documentElement.classList.toggle("light", !!event.data.light);
    for (const [key, value] of Object.entries(event.data.variables)) {
      if (/^--(c|lfs)-/.test(key) && CSS.supports("color", value)) document.documentElement.style.setProperty(key, value);
    }
    return;
  }
  if (!game) return;
  const { position } = game.line[game.view];
  if (type === "lfs-maia-board-ready") render();
  else if (type === "lfs-maia-table-action") {
    if (action === "back") {
      game = null;
      send("setup");
      return;
    }
    if (action === "deployment-review" && game.end) {
      game.review = game.review ? null : { results: new Map() };
      if (game.review) game.view = 0;
      resetSelection();
    } else if (action === "deployment-review-deep" && game.review?.report && !game.review.deep) {
      game.review = { results: new Map(), deep: true };
    } else if (action === "view" && Number.isInteger(index) && game.line[index]) {
      if (game.view === index) return;
      game.view = index;
      game.promotions = null;
      resetSelection();
    } else if (action === "resign" && !game.end) {
      game.end = { reason: "resign", winner: opposite(game.player) };
      game.view = game.line.length - 1;
      game.promotions = null;
    } else if (action === "undo" && !game.end) {
      const count = game.line.at(-1).position.turn === game.player ? 2 : 1;
      if (game.line.length <= count) return;
      game.search = null;
      game.line.splice(-count);
      return advance();
    } else if (action === "retry" && game.error && !game.end) return void search(game);
    else if (action === "promotion" && playable() && game.promotions?.[index]) return play(game.promotions[index]);
    render();
    if (game.review) void runReview(game);
  } else if (playable() && !game.promotions) {
    if (type === "lfs-maia-reserve-role" && DEPLOYMENT_ROLES.includes(role) && position.dropTargets(role).nonEmpty()) {
      game.role = game.role === role && role !== "king" ? null : role;
      render();
    } else if (type === "lfs-maia-drop-square" && game.role && /^[a-h][1-8]$/.test(square)) {
      const target = parseSquare(square);
      if (position.dropTargets(game.role).has(target)) play({ role: game.role, to: target });
    } else if (type === "lfs-maia-board-move" && !game.role) {
      const { preview, promotion } = event.data;
      if (preview && (preview.game !== game.previewGame || preview.node !== game.view ||
          preview.fen !== positionToFen(position).replace(/\[.*\]/, ""))) return;
      const matches = getLegalMoves(position).filter(m => squareName(m.from) === from && squareName(m.to) === to &&
        (!promotion || m.promotion === promotion));
      if (matches.length === 1) return play(matches[0]);
      if (matches.length) game.promotions = matches;
      render();
    }
  }
});

async function runReview(current) {
  const { review, line } = current;
  if (review.running || review.report || review.error) return;
  review.running = true;
  const active = () => game === current && current.review === review;
  const nodes = line.map(({ position, move, san }, ply) => ({
    id: String(ply), ply, fen: positionToFen(position), san, uci: move && makeUci(move),
  }));
  const evaluations = [];
  try {
    while (active() && review.results.size < nodes.length) {
      const index = review.results.has(current.view)
        ? nodes.findIndex(node => !review.results.has(node.ply)) : current.view;
      const position = line[index].position;
      const outcome = position.outcome();
      if (outcome || (index === nodes.length - 1 && current.end.winner === "draw")) {
        evaluations[index] = outcome?.winner
          ? { mate: outcome.winner === "white" ? 1 : -1 } : { cp: 0 };
        review.results.set(index, "Partieende");
      } else {
        const response = await chrome.runtime.sendMessage({ type: "deployment-search", analyze: true, deep: review.deep, noCheckDrops: line[0].position.noCheckDrops,
          fen: nodes[0].fen, history: nodes.slice(1, index + 1).map(node => node.uci) });
        if (!active()) return;
        const { pv, score, unit, depth } = response?.analysis ?? {};
        if (!Number.isFinite(score)) throw new Error(response?.error ?? "Keine Stellungsbewertung erhalten.");
        const whiteScore = position.turn === "white" ? score : -score;
        evaluations[index] = { [unit === "mate" ? "mate" : "cp"]: whiteScore, pvs: [{ moves: pv ?? [] }] };
        const preview = position.clone();
        const moves = [];
        for (const uci of (pv ?? []).slice(0, 7)) {
          const move = parseUci(uci);
          if (!move || !preview.isLegal(move)) break;
          moves.push(makeSan(preview, move));
          preview.play(move);
        }
        const value = unit === "mate" ? "Matt " + whiteScore :
          new Intl.NumberFormat("de", { signDisplay: "always", minimumFractionDigits: 2 }).format(whiteScore / 100);
        review.results.set(index, [value, "Tiefe " + depth, moves.join(" ")].join(" | "));
      }
      render();
    }
    if (!active()) return;
    const { pockets } = line[0].position;
    const hasOdds = DEPLOYMENT_ROLES.some(role => pockets.white[role] !== pockets.black[role]);
    const baseline = hasOdds ? evaluations[0].cp ?? 0 : 0;
    const { tree, analysis } = makeReview(nodes, evaluations, "Fairy-Stockfish", false, undefined, {
      baseline, positionFromFen: fen => Deployment.fromFen(fen, line[0].position.noCheckDrops), division: { plies: nodes.length - 1 },
    });
    const symbols = [];
    for (let node = tree; node; node = node.children.find(child => !child.comp)) {
      symbols[node.ply] = node.glyphs?.[0] ?? null;
    }
    review.report = { white: analysis.white, black: analysis.black, symbols, baseline, mates: evaluations.map(entry => entry.mate),
      scores: evaluations.map(({ cp, mate }) => cp === undefined ? Math.sign(mate) * 1000 : cp - baseline) };
  } catch (error) {
    review.error = error.message;
  } finally {
    review.running = false;
    if (active()) render();
  }
}
