import { animateBoardFlip, canFlipBoard } from "./board-flip.mjs";
import { createClockIntro } from "./clock-intro.mjs";
import "./snapshot-shortcut.js";
import { renderFigureOdds } from "./figure-odds.mjs";
import { DEPLOYMENT_ROLES } from "./deployment-chess.mjs";
import { opponentInfo } from "./maia-opponent-info.mjs";
import { LC0_MODELS, applyFigureOdds } from "./lc0-game.mjs";
import { castlingSide } from "chessops/chess";
import { makeSan } from "chessops/san";
import { boardMoveDestination, createChess960Fen, DEFAULT_MAIA_STYLE, estimateMaiaElo, getLegalMoves, moveDestination, moveToUci, normalizeMaiaStyle, positionFromFen, positionToFen, squareName } from "./maia-chess.mjs";
import { endgameGlyphForColor, endgameGlyphSvg } from "./maia-endgame-glyphs.mjs";
import { clockText, turnClock } from "./self-play-clock.mjs";
import { POLICY_SETTINGS, policyValue } from "./self-play-policy.mjs";
import { positionTrainingPreview, previewTraining } from "./self-play-preview.mjs";
import { selfPlayFeedback } from "./self-play-feedback.mjs";
import { timeoutSelfPlayGame, SELF_PLAY_SETTINGS, selectSelfPlayVariant, addSelfPlayTask, editSelfPlayTask, finishSelfPlayTask, loadSelfPlay, playSelfPlayMove, removeSelfPlayPosition, resignSelfPlayGame, drawSelfPlayGame, selfPlayContinuations, selfPlayGameCount, createSelfPlayLineReader, readSelfPlayUpdate, startSelfPlay } from "./self-play.mjs";

const STORAGE_KEY = "maiaLocalStrength";
const BOT_LEVEL_KEY = "localBotUnlockedElo";
const INITIAL_BOT_ELO = 1000;
const BOT_ELO_STEP = 10;
const BOT_ELO_UNLOCK_INCREMENT = 50;
const BOT_ELO_CEILINGS = { maia: 2600, maia960: 2600, nova: 2700, nova960: 2700 };
const BOT_STYLE_KEYS = {
  maia: "maiaLocalStyle",
  maia960: "maiaLocalStyle960",
  nova: "novaLocalStyle",
  nova960: "novaLocalStyle960",
};
let unlockedBotElo = readUnlockedBotElo();
const SETUP_KEY = "maiaLocalSetup";
const SELF_PLAY_KEY = "localSelfPlay";
const launchParams = new URLSearchParams(window.location.search);
const selfPlay = launchParams.get("mode") === "self-play";
const requestedEngine = launchParams.get("engine");
const requestedVariant = launchParams.get("variant");
const STYLE_CONTROLS = [
  { key: "elo", label: "Spielstärke (Elo)", low: "600", high: "2600", min: 600, max: 2600 },
  { key: "aggression", label: "Aggressivität", low: "Ruhig", high: "Angriff" },
  { key: "defense", label: "Verteidigung", low: "Locker", high: "Sicher" },
  { key: "sacrifice", label: "Opferbereitschaft", low: "Material halten", high: "Initiative suchen" },
  { key: "risk", label: "Risikobereitschaft", low: "Vorhersehbar", high: "Überraschend" },
  { key: "exchanges", label: "Abtauschfreude", low: "Figuren halten", high: "Tauschen" },
];
const NOVA_CONTROLS = [
  { ...STYLE_CONTROLS[0], low: "800", high: "2700", min: 800, max: 2700 },
  { key: "classical", label: "Eröffnungsstil", low: "Hypermodern", high: "Klassisch" },
  STYLE_CONTROLS[1],
];
const lc0Setup = document.querySelector("#lc0-setup");
const lc0Model = document.querySelector("#lc0-model");
const lc0Odds = document.querySelector("#lc0-odds");
const isLc0 = () => ui.engine.value === "lc0";
const modelId = () => ui.variant.value === "chess960" ? "t71-frc" : lc0Model.value;
const oddsKey = () => "lc0FigureOdds:" + modelId();
const oddsByModel = {};
for (const [id, label] of Object.entries(LC0_MODELS)) {
  if (id !== "t71-frc") lc0Model.add(new Option(label, id));
}
function pieceAssetUrl(color, role) {
  const letters = { pawn: "p", knight: "n", bishop: "b", rook: "r", queen: "q", king: "k" };
  const side = color === "white" ? "w" : "b";
  const letter = letters[role];
  const path = globalThis.LichessSettings?.getPieceAsset(pieceSettings, side, letter) ?? "system_eckig/" + side + letter + ".svg";
  return chrome.runtime.getURL(path);
}

function renderLc0Setup() {
  lc0Setup.hidden = !isLc0();
  document.querySelector("#game-style-panel").hidden = isLc0();
  document.querySelector("#lc0-model-label").hidden = ui.variant.value === "chess960";
  if (!isLc0()) return;
  const key = oddsKey();
  const odds = oddsByModel[key] ?? {};
  renderFigureOdds(lc0Odds, odds, ui.side.value, pieceSettings, pieceAssetUrl, next => {
    oddsByModel[key] = next;
    void chrome.storage.local.set({ [key]: next }).catch(() => setEngineStatus("Figurenvorgabe konnte nicht gespeichert werden.", true));
    renderLc0Setup();
  });
}
lc0Model.addEventListener("change", () => ui.engine.dispatchEvent(new Event("change")));
const isNova = () => ui.engine.value === "nova";
const engineName = () => isLc0() ? LC0_MODELS[modelId()] : isNova() ? "NovaChess" : "Maia";
const botKey = () => isNova() ? "nova" : "maia";
const botProfileKey = (engine, variant) => variant === "chess960" ? engine + "960" : engine;
const currentBotProfileKey = () => botProfileKey(botKey(), ui.variant.value);
function botEloLevel(value, min, max, step = BOT_ELO_STEP) {
  const number = Number(value);
  return Number.isFinite(number)
    ? Math.max(min, Math.min(max, Math.round(number / step) * step))
    : max;
}

function readUnlockedBotElo(value) {
  return Object.fromEntries(Object.entries(BOT_ELO_CEILINGS).map(([bot, ceiling]) => [
    bot, botEloLevel(value?.[bot] ?? INITIAL_BOT_ELO, INITIAL_BOT_ELO, ceiling, BOT_ELO_UNLOCK_INCREMENT)
  ]));
}

function styleControls() {
  if (isLc0()) return [];
  const [elo, ...other] = isNova() ? NOVA_CONTROLS : STYLE_CONTROLS;
  const max = unlockedBotElo[currentBotProfileKey()];
  return [{ ...elo, max, high: String(max), step: BOT_ELO_STEP }, ...other];
}
const currentStyle = () => botStyles[currentBotProfileKey()];
const botElo = () => {
  const style = currentStyle();
  return isNova() ? style.elo : estimateMaiaElo(style.elo, style);
};
const SVG_NS = "http://www.w3.org/2000/svg";
const ratings = globalThis.LfsMaiaRating;
const ui = {
  setup: document.querySelector("#setup-screen"),
  game: document.querySelector("#game-screen"),
  setupStyleControls: document.querySelector("#setup-style-controls"),
  gameStyleControls: document.querySelector("#game-style-controls"),
  variant: document.querySelector("#variant"),
  engine: document.querySelector("#engine"),
  side: document.querySelector("#player-side"),
  seedWrap: document.querySelector("#chess960-seed-wrap"),
  seedInput: document.querySelector("#chess960-seed"),
  engineStatus: document.querySelector("#engine-status"),
  start: document.querySelector("#start-game"),
  board: document.querySelector("#chessboard"),
  gameStatus: document.querySelector("#game-status"),
  playerLabel: document.querySelector("#player-label"),
  opponentLabel: document.querySelector("#opponent-label"),
  gameVariant: document.querySelector("#game-variant-label"),
  gameStart: document.querySelector("#game-start-label"),
  playerMark: document.querySelector("#player-mark"),
  opponentMark: document.querySelector("#opponent-mark"),
  moves: document.querySelector("#move-list"),
  promotionChoices: document.querySelector("#promotion-choices"),
  moveChoices: document.querySelector("#move-choices"),
  back: document.querySelector("#back-to-setup"),
  close: document.querySelector("#close-maia-game"),
  resign: document.querySelector("#resign-game"),
};

let strength = ratings.createState();
const defaultMaiaStyle = { ...normalizeMaiaStyle(DEFAULT_MAIA_STYLE), elo: INITIAL_BOT_ELO };
const defaultNovaStyle = { elo: INITIAL_BOT_ELO, classical: 50, aggression: 50 };
let botStyles = { maia: defaultMaiaStyle, maia960: defaultMaiaStyle, nova: defaultNovaStyle, nova960: defaultNovaStyle };
let pieceSettings = globalThis.LichessSettings?.defaults ?? { pieceSet: "system_eckig", complexPawn: false };
let worker = null;
let engineReady = false;
let nextRequestId = 1;
let game = null;
let selfPlayState;
let selfPlayRevision;
const readSelfPlayLine = createSelfPlayLineReader();
let savingSelfPlay = false;
let closeAfterSelfPlaySave = false;
let selfPlayTaskTimer;
let editingSelfPlayTask;
let selfPlaySessionTimerInterval;
let finishingSelfPlayTask = false;
const pendingRequests = new Map();
const setupControls = [ui.variant, ui.side, ui.seedInput, ui.engine, lc0Model];

const oddsMode = requestedEngine === "lc0";
const fixedVariant = oddsMode && requestedVariant === "chess960" ? "chess960" : "standard";
for (const option of [...ui.engine.options]) {
  if (oddsMode !== (option.value === "lc0")) option.remove();
}
for (const option of [...ui.variant.options]) {
  if (option.value !== fixedVariant) option.remove();
}
ui.variant.value = fixedVariant;
ui.variant.closest("label").hidden = true;
ui.engine.closest("label").hidden = oddsMode;


ui.engine.addEventListener("change", () => {
  worker?.terminate();
  worker = null;
  engineReady = false;
  for (const request of pendingRequests.values()) request.reject(new Error("Gegner gewechselt."));
  pendingRequests.clear();
  initializeStyleControls();
  document.querySelectorAll("[data-maia-note]").forEach(note => { note.hidden = isNova(); });
  document.querySelectorAll("[data-nova-note]").forEach(note => { note.hidden = !isNova(); });
  setEngineStatus("");
});
const themeProperties = [
  "--c-bg-page", "--c-bg", "--c-bg-box", "--c-bg-high", "--c-bg-low", "--c-bg-mid", "--c-bg-opaque", "--c-bg-zebra",
  "--c-font", "--c-font-dim", "--c-font-clear", "--c-border", "--c-primary", "--c-primary-over", "--c-secondary", "--c-secondary-dim", "--c-bad", "--c-page-mask",
  "--lfs-button-background-active", "--lfs-board-light-active", "--lfs-board-dark-active", "--lfs-board-gap-active", "--lfs-selected-square-color", "--lfs-check-square-color",
];

window.addEventListener("message", (event) => {
  const extensionOrigin = chrome.runtime.getURL("").replace(/\/$/, "");
  if (event.source !== window.parent || !["https://lichess.org", extensionOrigin].includes(event.origin) || event.data?.type !== "lfs-maia-theme") return;
  for (const property of themeProperties) {
    const value = event.data.variables?.[property];
    if (typeof value === "string" && CSS.supports("color", value)) document.documentElement.style.setProperty(property, value);
  }
  if (typeof event.data.fontFamily === "string" && CSS.supports("font-family", event.data.fontFamily)) {
    document.documentElement.style.setProperty("--maia-font-family", event.data.fontFamily);
  }
  document.documentElement.classList.toggle("light", event.data.light === true);
});

let previewPanelActive = false;
window.addEventListener("message", event => {
  if (event.source !== window.parent || event.origin !== "https://lichess.org") return;
  if (event.data?.type === "lfs-maia-preview-panel") {
    previewPanelActive = event.data.active === true;
  } else if (selfPlay && event.data?.type === "lfs-maia-save-task") {
    void saveSelfPlayTask(event.data.text, event.data.seconds, event.data.showBoard)
      .then(() => notifyParent("task-saved"))
      .catch(error => notifyParent("task-saved", { error: error.message }));
  } else if (selfPlay && event.data?.type === "lfs-maia-restart-session") {
    void restartSelfPlaySession();
  } else if (selfPlay && event.data?.type === "lfs-maia-clock-visible") {
    if (gameClock && event.data.clockId === clockId) {
      clockVisible = event.data.visible;
      syncGameClock();
    }
  } else if (event.data?.type === "lfs-maia-board-ready") {
    if (document.documentElement.classList.contains("maia-native-board")) return;
    document.documentElement.classList.add("maia-native-board");
    if (selfPlay && gameClock) {
      clockVisible = false;
      syncGameClock();
      lastClockDisplay = undefined;
      displayGameClock();
    }
    renderBoard();
    publishTable();
  } else if (event.data?.type === "lfs-maia-table-action" && event.data.action === "add-task" && selfPlay) {
    openSelfPlayTaskEditor();
  } else if (!game) return;
  else if (event.data?.type === "lfs-maia-style-update") {
    setMaiaStyle(event.data.style, { notify: false, persist: event.data.persist === true });
  } else if (event.data?.type === "lfs-maia-table-action") {
    const { action, index } = event.data;
    if (action === "back") ui.back.click();
    else if (action === "close" && selfPlay) ui.close.click();
    else if (action === "remove-position" && selfPlay) void saveSelfPlayMove();
    else if (action === "variation" && selfPlay) showSelfPlayVariation(index);
    else if (action === "draw" && selfPlay && event.data.gameId === game.tree.id) void saveSelfPlayMove(null, "draw");
    else if (action === "resign" && selfPlay) void saveSelfPlayMove(null, "resign");
    else if (action === "resign") finishGame("loss", "Du hast aufgegeben", "resign");
    else if (action === "promotion" || action === "move") choosePendingMove(action, index);
    else if (action === "step" && selfPlay) stepSelfPlayMove(event.data.gameId, event.data.delta);
    else if (action === "view" && Number.isInteger(index) && index >= 0 && index <= game.moves.length) {
      viewMove(index);
      return;
    } else if (action === "undo" && !game.ended && game.moves.length) {
      do { game.moves.pop(); game.history.pop(); }
      while (game.moves.length && game.history.at(-1).position.turn !== game.playerColor);
      const snapshot = game.history.at(-1);
      game = { ...game, position: snapshot.position.clone(), lastMove: snapshot.lastMove,
        thinking: false, selectedFrom: null, view: null, analysis: null, repetition: new Map() };
      for (const { position } of game.history) {
        const key = positionKey(position);
        game.repetition.set(key, (game.repetition.get(key) ?? 0) + 1);
      }
      ui.gameStatus.textContent = "Zug zurückgenommen";
      renderMoves();
      if (game.position.turn !== game.playerColor) void makeBotMove();
    } else if (action === "analysis") {
      game.analysis = game.analysis ? null : (game.history[game.view]?.position ?? game.position).clone();
    }
    if (["view", "undo", "analysis"].includes(action)) {
      clearPendingMoveChoice();
      renderBoard();
      publishTable();
    }
  } else if (event.data?.type === "lfs-maia-reserve-role" && game.variant === "deploymentchess") {
    selectReserveRole(event.data.role);
  } else if (event.data?.type === "lfs-maia-drop-square" && game.dropRole && game.variant === "deploymentchess") {
    const { square } = event.data;
    if (typeof square === "string" && /^[a-h][1-8]$/.test(square)) {
      handleBoardSquare(square.charCodeAt(0) - 97 + 8 * (Number(square[1]) - 1));
    }
  } else if (event.data?.type === "lfs-maia-board-move") {
    const { from, to, preview, promotion } = event.data;
    if (![from, to].every(key => typeof key === "string" && /^[a-h][1-8]$/.test(key))) return;
    const index = key => key.charCodeAt(0) - 97 + 8 * (Number(key[1]) - 1);
    if (preview) {
      const position = game.analysis ?? game.history[game.view]?.position ?? game.position;
      if (preview.game !== (selfPlay ? "self:" + game.tree.id : game.previewGame) ||
          preview.node !== (selfPlay ? selfPlaySnapshot().nodeId : game.view ?? game.moves.length) ||
          preview.fen !== positionToFen(position).replace(/\[.*\]/, "") || game.pendingChoice || game.dropRole) return;
    }
    if (game.analysis && !selfPlay) {
      const moves = getLegalMoves(game.analysis).filter(move => move.from === index(from) && boardMoveDestination(game.analysis, move, game.variant) === index(to)
        && (!promotion || move.promotion === promotion));
      if (moves.length === 1) game.analysis.play(moves[0]);
      else if (moves.length) requestMoveChoice(moves);
      renderBoard();
      return;
    }
    if (selfPlay && game.pendingChoice) return;
    game.dropRole = null;
    game.selectedFrom = index(from);
    handleBoardSquare(index(to), promotion);
    if (!savingSelfPlay) renderBoard();
  }
});

// The last click can leave keyboard focus inside the extension frame.
globalThis.LichessSnapshotShortcut(
  () => document.documentElement.classList.contains("maia-native-board") && game,
  () => window.parent.postMessage({ type: "lfs-maia-preview-shortcut", key: "Control" }, "https://lichess.org")
);

window.addEventListener("keydown", event => {
  if (!game || event.isComposing ||
      event.target?.isContentEditable || event.target?.closest?.(
        'textarea, [role=textbox], input:not([type=button],[type=submit],[type=checkbox],[type=radio],[type=range])')) return;
  const { key, code, location, repeat, ctrlKey, metaKey, altKey, shiftKey } = event;
  const plain = !ctrlKey && !metaKey && !altKey && !shiftKey && !event.target?.closest?.("select");
  const step = plain && (key === "ArrowLeft" || key === "ArrowRight") && !event.target?.closest?.("input");
  if (!document.documentElement.classList.contains("maia-native-board")) {
    if (step && selfPlay) {
      event.preventDefault();
      stepSelfPlayMove(game.tree.id, key === "ArrowLeft" ? -1 : 1);
    }
    return;
  }
  const snapshot = previewPanelActive && plain && (key === "ArrowUp" || key === "ArrowDown") && !event.target?.closest?.("input");
  if (step || snapshot) event.preventDefault();
  else if (key !== "AltGraph" && code !== "AltRight" && !(key === "Alt" && location === 2) && key.toLowerCase() !== "p") return;
  window.parent.postMessage({ type: "lfs-maia-preview-shortcut", key, code, location, repeat,
    ctrlKey, metaKey, altKey, shiftKey }, "https://lichess.org");
}, true);

function publishTable() {
  if (!game || !document.documentElement.classList.contains("maia-native-board")) return;
  const choices = type => game.pendingChoice?.type === type ? game.pendingChoice.labels : [];
  window.parent.postMessage({ type: "lfs-maia-table", status: game.analysis ? "Lokale Analyse" : ui.gameStatus.textContent,
    gameId: selfPlay ? game.tree.id : undefined,
    moves: game.moves.map(move => move.san), resign: selfPlay ? !savingSelfPlay && canRemoveSelfPlayPosition() : !ui.resign.hidden, pgn: game.pgn,
    ply: game.view ?? game.moves.length, color: game.playerColor, endReason: game.endReason, names: game.names,
    analysis: !!game.analysis, undo: !selfPlay && !game.ended && game.moves.length > 0,
    choices: choices("move"), variations: selfPlay ? currentSelfPlayContinuations() : undefined,
    canRemovePosition: selfPlay && !savingSelfPlay && canRemoveSelfPlayPosition(),
    sessionTimer: selfPlay ? selfPlaySessionTimerConfig() : undefined }, "https://lichess.org");
}
new MutationObserver(publishTable).observe(ui.game, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden"] });

function setEngineStatus(message, isError = false) {
  ui.engineStatus.textContent = message;
  ui.engineStatus.dataset.error = String(isError);
}

function setSetupDisabled(disabled) {
  for (const control of setupControls) control.disabled = disabled;
  ui.start.disabled = disabled;
}

function initializeStyleControls() {
  renderLc0Setup();
  const id = isLc0() ? modelId() : botKey();
  const info = opponentInfo[id];
  document.querySelector("#opponent-info-title").textContent = info.title ?? LC0_MODELS[id].split(" · ")[0];
  document.querySelector("#opponent-info-training").textContent = info.training;
  document.querySelector("#opponent-info-technique").textContent = info.technique;
  document.querySelector("#opponent-info-source").href = info.source;
  for (const container of [ui.setupStyleControls, ui.gameStyleControls]) {
    container.replaceChildren();
    for (const control of styleControls()) {
      const label = document.createElement("label");
      label.className = "maia-style-control";
      const heading = document.createElement("span");
      heading.className = "maia-style-control-heading";
      const name = document.createElement("span");
      name.textContent = control.label;
      const output = document.createElement("output");
      output.dataset.maiaStyleValue = control.key;
      heading.append(name);

      const input = document.createElement("input");
      input.type = "range";
      input.min = String(control.min ?? 0);
      input.max = String(control.max ?? 100);
      input.step = String(control.step ?? 1);
      input.dataset.maiaStyle = control.key;
      input.setAttribute("aria-label", control.label);
      input.addEventListener("input", () => setMaiaStyle({ ...currentStyle(), [control.key]: input.value }));
      input.addEventListener("change", persistMaiaStyle);

      const range = document.createElement("span");
      range.className = "maia-style-control-range";
      const low = document.createElement("span");
      low.textContent = control.low;
      const high = document.createElement("span");
      high.textContent = control.high;
      range.append(low, high);
      label.append(heading, input, output, range);
      container.append(label);
    }
  }
  syncStyleControls();
}

function syncStyleControls() {
  for (const container of [ui.setupStyleControls, ui.gameStyleControls]) {
    for (const input of container.querySelectorAll("[data-maia-style]")) {
      input.value = String(currentStyle()[input.dataset.maiaStyle]);
      container.querySelector(`[data-maia-style-value="${input.dataset.maiaStyle}"]`).textContent = `${input.value}${input.dataset.maiaStyle === "elo" ? " Elo" : "%"}`;
    }
  }
}

function normalizeMaiaBotStyle(value, profile, fallback = defaultMaiaStyle) {
  return {
    ...normalizeMaiaStyle(value),
    elo: botEloLevel(value.elo ?? fallback.elo, STYLE_CONTROLS[0].min, unlockedBotElo[profile]),
  };
}

function normalizeNovaStyle(value, profile, fallback = defaultNovaStyle) {
  return Object.fromEntries(NOVA_CONTROLS.map(({ key, min = 0, max = 100 }) => {
    if (key === "elo") return [key, botEloLevel(value.elo ?? fallback.elo, min, unlockedBotElo[profile])];
    const number = Number(value[key]);
    return [key, Number.isFinite(number) ? Math.max(min, Math.min(max, Math.round(number))) : fallback[key]];
  }));
}

function setMaiaStyle(value, { notify = true, persist = false } = {}) {
  const profile = currentBotProfileKey();
  const next = isNova()
    ? normalizeNovaStyle(value, profile, currentStyle())
    : normalizeMaiaBotStyle(value, profile, currentStyle());
  if (Object.keys(next).every((key) => next[key] === currentStyle()[key])) {
    if (persist) persistMaiaStyle();
    return;
  }
  botStyles[profile] = next;
  if (game) {
    if (!game.ended) game.lowestBotElo = Math.min(game.lowestBotElo, next.elo);
    game.style = { ...next };
    game.styleRevision += 1;
    game.botRating = botElo();
    updateGameLabels();
  }
  syncStyleControls();
  if (notify) notifyParent("style-state", { style: currentStyle(), controls: styleControls() });
  if (persist) persistMaiaStyle();
}

function persistMaiaStyle() {
  void chrome.storage.local.set({ [BOT_STYLE_KEYS[currentBotProfileKey()]]: currentStyle() }).catch(() => {
    setEngineStatus("Dein Spielstil konnte nicht gespeichert werden.", true);
  });
}

function notifyParent(type, payload = {}) {
  if (window.parent !== window) window.parent.postMessage({ type: `lfs-maia-${type}`, ...payload }, "*");
}

function notifyResultSound(result) {
  const name = result === "win" ? "victory" : result === "loss" ? "defeat" : "draw";
  notifyParent("sound", { name });
}

function saveStrength() {
  return chrome.storage.local.set({ [STORAGE_KEY]: strength });
}

chrome.storage.onChanged?.addListener((changes, area) => {
  if (area === "local" && changes.soundReverb) {
    globalThis.LichessReverb?.configure(changes.soundReverb.newValue ?? globalThis.LichessSettings?.defaults.soundReverb);
  }
});

async function loadSettings() {
  const keys = Object.keys(globalThis.LichessSettings?.defaults ?? {});
  const stored = await chrome.storage.local.get([...(selfPlay ? [SELF_PLAY_KEY] : [STORAGE_KEY, SETUP_KEY, ...Object.values(BOT_STYLE_KEYS), BOT_LEVEL_KEY, ...Object.keys(LC0_MODELS).map(id => "lc0FigureOdds:" + id)]), ...keys]);
  if (globalThis.LichessSettings) pieceSettings = globalThis.LichessSettings.normalize(stored);
  globalThis.LichessReverb?.configure(pieceSettings.soundReverb);
  if (selfPlay) return loadSelfPlay(stored[SELF_PLAY_KEY]);
  strength = stored[STORAGE_KEY] ? ratings.normalizeState(stored[STORAGE_KEY]) : ratings.createState();
  unlockedBotElo = readUnlockedBotElo(stored[BOT_LEVEL_KEY]);
  botStyles = Object.fromEntries(Object.entries(BOT_STYLE_KEYS).map(([profile, key]) => {
    const normalize = profile.startsWith("nova") ? normalizeNovaStyle : normalizeMaiaBotStyle;
    return [profile, normalize(stored[key] ?? {}, profile)];
  }));
  for (const id of Object.keys(LC0_MODELS)) oddsByModel["lc0FigureOdds:" + id] = stored["lc0FigureOdds:" + id] ?? {};
  const setup = stored[SETUP_KEY];
  if ([...lc0Model.options].some(option => option.value === setup?.lc0Model)) lc0Model.value = setup.lc0Model;
  if (setup) {
    for (const key of ["engine", "side"]) {
      if ([...ui[key].options].some(option => option.value === setup[key])) ui[key].value = setup[key];
    }
    ui.seedInput.value = typeof setup.seed === "string" ? setup.seed : "";
  }
  if ([...ui.engine.options].some(option => option.value === requestedEngine)) ui.engine.value = requestedEngine;
  syncVariantSetup();
  ui.engine.dispatchEvent(new Event("change"));
  syncStyleControls();
  if (!stored[STORAGE_KEY]) await saveStrength();
}

function setThinking(isThinking) {
  if (game) game.thinking = isThinking;
  ui.gameStatus.textContent = isThinking ? `${engineName()} berechnet den Zug …` : game?.ended ? ui.gameStatus.textContent : "Du bist am Zug";
  renderBoard();
}

const reserveNames = { king: "König", queen: "Dame", rook: "Turm", bishop: "Läufer", knight: "Springer", pawn: "Bauer" };

function deploymentReserve(position, playableTurn = false) {
  if (game.variant !== "deploymentchess") return null;
  return Object.fromEntries(["white", "black"].map(color =>
    [color, DEPLOYMENT_ROLES.map(role => ({ role, label: reserveNames[role], count: position.pockets[color][role],
      enabled: playableTurn && !game.pendingChoice && color === position.turn && position.dropTargets(role).nonEmpty(),
      selected: playableTurn && color === position.turn && game.dropRole === role }))]));
}

function selectReserveRole(role) {
  if (savingSelfPlay || game.pendingChoice || !canRemoveSelfPlayPosition() ||
      !DEPLOYMENT_ROLES.includes(role) || selfPlaySnapshot().position.dropTargets(role).isEmpty()) return;
  game.dropRole = game.dropRole === role && role !== "king" ? null : role;
  game.selectedFrom = null;
  renderBoard();
}

let stopLocalFlip;

function renderBoard({ flip = false, entering = false, committedMove, soundSan, finishedTransition = false } = {}) {
  if (!game) return;
  stopLocalFlip?.();
  const snapshot = game.history[game.view];
  const source = game.analysis ?? snapshot?.position ?? game.position;
  resetResignConfirmation();
  // Keep the live game's perspective while stepping through its history.
  const orientation = selfPlay ? game.position.turn : game.playerColor;
  const position = committedMove ? source.clone() : source;
  if (committedMove) position.play(committedMove);
  const lastMove = committedMove
    ? { from: committedMove.from, to: boardMoveDestination(source, committedMove, game.variant) }
    : game.analysis ? null : snapshot ? snapshot.lastMove : game.lastMove;
  const playableTurn = selfPlay ? !savingSelfPlay && canRemoveSelfPlayPosition() : canPlayBotPosition(position);
  const reserve = deploymentReserve(position, playableTurn);
  const dropTargets = playableTurn && game.dropRole ? [...position.dropTargets(game.dropRole)] : [];
  const endgame = game.ended && game.view === null && !game.analysis
    ? { reason: game.endReason, winner: game.winner ?? "draw" }
    : null;
  if (document.documentElement.classList.contains("maia-native-board")) {
    const promotion = game.pendingChoice?.type === "promotion" ? game.pendingChoice : null;
    const playable = !promotion && (!!game.analysis || playableTurn);
    const dests = new Map();
    for (const move of playable && !game.dropRole ? getLegalMoves(position) : []) {
      const from = squareName(move.from);
      const to = squareName(boardMoveDestination(position, move, game.variant));
      if (!dests.has(from)) dests.set(from, []);
      if (!dests.get(from).includes(to)) dests.get(from).push(to);
    }
    // Send SAN with the first displayed position. Persistence can complete
    // many frames later, when the next board is already ready to turn.
    window.parent.postMessage({ type: "lfs-maia-board-state", flip, entering, finishedTransition,
      previewGame: selfPlay ? "self:" + game.tree.id : game.previewGame,
      previewNode: selfPlay ? selfPlaySnapshot().nodeId : game.view ?? game.moves.length,
      soundSan: committedMove ? makeSan(source, committedMove) : soundSan, beforeFlip: !!committedMove,
      clockId: gameClock && !savingSelfPlay ? clockId : null, fen: positionToFen(position).replace(/\[.*\]/, ""),
      replay: selfPlay && flip ? game.history.slice(-11, -1).map(entry => ({
        fen: positionToFen(entry.position).replace(/\[.*\]/, ""),
        lastMove: entry.lastMove && [entry.lastMove.from, entry.lastMove.to].filter(Number.isInteger).map(squareName),
        reserve: deploymentReserve(entry.position),
        check: entry.position.isCheck(), turn: entry.position.turn
      })) : undefined,
      orientation, turn: position.turn, check: position.isCheck(),
      lastMove: lastMove && [lastMove.from, lastMove.to].filter(Number.isInteger).map(squareName),
      color: playable ? position.turn : undefined, dests: [...dests], variant: game.variant, endgame,
      pendingPromotion: game.pendingChoice?.type === "promotion",
      promotion: promotion?.labels, promotionPieces: promotion?.moves.map(move => move.promotion),
      promotionSquare: promotion && squareName(promotion.moves[0].to), reserve, dropTargets: dropTargets.map(squareName) }, "https://lichess.org");
    return;
  }
  if (soundSan || committedMove) notifyParent("sound", { san: soundSan ?? makeSan(source, committedMove), beforeFlip: !!committedMove });
  const reserveElement = document.querySelector("#self-play-reserve");
  reserveElement.hidden = !reserve;
  reserveElement.replaceChildren();
  if (reserve) {
    for (const { role, label, count, enabled, selected } of reserve[selfPlay ? position.turn : orientation]) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label + " × " + count;
      button.disabled = !enabled;
      button.setAttribute("aria-pressed", selected);
      button.onclick = () => selectReserveRole(role);
      reserveElement.append(button);
    }
  }
  if (selfPlay) {
    const top = orientation === "white" ? "black" : "white";
    ui.playerLabel.textContent = orientation === "white" ? "Du · Weiß" : "Du · Schwarz";
    ui.opponentLabel.textContent = top === "white" ? "Du · Weiß" : "Du · Schwarz";
    ui.playerMark.className = `maia-player-mark maia-${orientation}-mark`;
    ui.opponentMark.className = `maia-player-mark maia-${top}-mark`;
  }
  const legal = playableTurn && game.selectedFrom !== null
    ? getLegalMoves(position).filter((move) => move.from === game.selectedFrom)
    : [];
  const legalTargets = new Set([...dropTargets, ...legal.map((move) => boardMoveDestination(position, move, game.variant))]);
  const checkedKing = position.isCheck() ? position.board.kingOf(position.turn) : undefined;
  const fragment = document.createDocumentFragment();

  for (let row = 0; row < 8; row += 1) {
    for (let column = 0; column < 8; column += 1) {
      const rank = orientation === "white" ? 7 - row : row;
      const file = orientation === "white" ? column : 7 - column;
      const square = rank * 8 + file;
      const piece = position.board.get(square);
      const button = document.createElement("button");
      const moved = lastMove && (square === lastMove.from || square === lastMove.to);
      button.type = "button";
      button.className = `maia-square ${(file + rank) % 2 === 0 ? "maia-square-dark" : "maia-square-light"}`;
      button.dataset.square = String(square);
      button.setAttribute("role", "gridcell");
      const roleNames = { pawn: "Bauer", knight: "Springer", bishop: "Läufer", rook: "Turm", queen: "Dame", king: "König" };
      button.setAttribute("aria-label", `${squareName(square)}${piece ? `, ${piece.color === "white" ? "weißer" : "schwarzer"} ${roleNames[piece.role]}` : ""}`);
      if (moved) button.classList.add("maia-square-last");
      if (square === game.selectedFrom) button.classList.add("maia-square-selected");
      if (square === checkedKing) button.classList.add("maia-square-check");
      if (legalTargets.has(square)) {
        button.classList.add("maia-square-legal");
        if (piece) button.classList.add("maia-square-occupied");
      }
      if (piece) {
        const image = document.createElement("img");
        image.src = pieceAssetUrl(piece.color, piece.role);
        image.alt = "";
        image.draggable = false;
        image.dataset.color = piece.color;
        if (piece.color !== orientation) image.style.rotate = "180deg";
        button.append(image);
      }
      const endgameGlyph = piece?.role === "king" ? endgameGlyphForColor(endgame, piece.color) : undefined;
      if (endgameGlyph) {
        const badge = document.createElementNS(SVG_NS, "svg");
        badge.setAttribute("class", "maia-endgame-glyph");
        badge.setAttribute("viewBox", "0 0 100 100");
        badge.setAttribute("aria-hidden", "true");
        badge.innerHTML = endgameGlyphSvg(endgameGlyph);
        button.append(badge);
      }
      if (column === 0) {
        const rankLabel = document.createElement("span");
        rankLabel.className = "maia-coordinate maia-rank-coordinate";
        rankLabel.textContent = String(rank + 1);
        button.append(rankLabel);
      }
      if (row === 7) {
        const fileLabel = document.createElement("span");
        fileLabel.className = "maia-coordinate maia-file-coordinate";
        fileLabel.textContent = String.fromCharCode(97 + file);
        button.append(fileLabel);
      }
      fragment.append(button);
    }
  }
  const lineColor = orientation === "black" ? pieceSettings.blackPieceColor : pieceSettings.whitePieceColor;
  function showPosition() {
    ui.board.dataset.turnColor = lineColor;
    ui.board.replaceChildren(fragment);
    ui.board.setAttribute("aria-label", `Schachbrett, ${orientation === "white" ? "Weiße" : "Schwarze"} Ansicht`);
    return ui.board;
  }
  if ((flip || entering) && canFlipBoard(ui.board, pieceSettings)) {
    ui.board.inert = true;
    let intro;
    const finish = () => {
      ui.board.inert = false;
      stopLocalFlip = null;
      syncGameClock();
    };
    const stop = animateBoardFlip(ui.board, pieceSettings, () => {
      showPosition();
      if (gameClock) intro = createClockIntro(ui.board, pieceSettings, orientation, true);
      return ui.board;
    }, () => {
      if (!intro) return finish();
      stopLocalFlip = () => { intro.remove(); finish(); };
      intro.expand(ui.board, null, finish);
    }, { from: ui.board.dataset.turnColor ?? lineColor, to: lineColor }, finishedTransition, entering);
    stopLocalFlip = () => { intro?.remove(); intro = null; stop(); };
  } else {
    showPosition();
    if (selfPlay) requestAnimationFrame(syncGameClock);
  }
}

function renderMoves() {
  // The host paints the move list from publishTable in native Self Play.
  if (selfPlay && document.documentElement.classList.contains("maia-native-board")) return;
  const fragment = document.createDocumentFragment();
  for (let index = 0; index < game.moves.length; index += 2) {
    const number = document.createElement("li");
    number.className = "maia-move-number";
    number.textContent = `${Math.floor(index / 2) + 1}.`;
    const white = document.createElement("li");
    white.className = `maia-move${index === game.moves.length - 1 ? " maia-move-latest" : ""}`;
    white.textContent = game.moves[index].san;
    const black = document.createElement("li");
    black.className = `maia-move${index + 1 === game.moves.length - 1 ? " maia-move-latest" : ""}`;
    black.textContent = game.moves[index + 1]?.san ?? "";
    fragment.append(number, white, black);
  }
  ui.moves.replaceChildren(fragment);
  if (selfPlay && !document.documentElement.classList.contains("maia-native-board")) {
    [...ui.moves.querySelectorAll(".maia-move")].slice(0, game.moves.length).forEach((item, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button button-metal";
      button.textContent = item.textContent;
      button.onclick = () => viewMove(index + 1);
      item.replaceChildren(button);
    });
  }
  ui.moves.scrollTop = ui.moves.scrollHeight;
}

function updateGameLabels() {
  ui.playerLabel.textContent = `Du · ${game.playerRating}`;
  ui.opponentLabel.textContent = isLc0() ? engineName() : `${engineName()} · ${game.botRating}`;
  const opponentColor = game.playerColor === "white" ? "black" : "white";
  ui.playerMark.className = `maia-player-mark maia-${game.playerColor}-mark`;
  ui.opponentMark.className = `maia-player-mark maia-${opponentColor}-mark`;
}

function startGame(setup) {
  const playerColor = setup.playerColor;
  game = {
    previewGame: "bot:" + crypto.randomUUID(),
    variant: setup.variant,
    seed: setup.seed,
    position: positionFromFen(setup.fen),
    playerColor,
    playerRating: setup.playerRating,
    botRating: setup.botRating,
    style: { ...currentStyle() },
    engine: botKey(),
    lowestBotElo: currentStyle().elo,
    styleRevision: 0,
    moves: [],
    selectedFrom: null,
    lastMove: null,
    repetition: new Map(),
    thinking: false,
    ended: false,
    pendingChoice: null,
  };
  game.repetition.set(positionKey(game.position), 1);
  game.history = [{ position: game.position.clone(), lastMove: null }];
  game.view = null;
  ui.setup.hidden = true;
  ui.game.hidden = false;
  ui.resign.hidden = false;
  document.documentElement.dataset.maiaPlaying = "true";
  ui.gameVariant.textContent = setup.variant === "chess960" ? "Chess960" : "Schach";
  ui.gameStart.textContent = setup.seed === null ? "" : `Start ${setup.seed}`;
  ui.gameStatus.textContent = game.position.turn === playerColor ? "Du bist am Zug" : `${engineName()} berechnet den Zug …`;
  updateGameLabels();
  renderMoves();
  renderBoard();
  notifyParent("style-state", { style: currentStyle(), controls: styleControls() });
  notifyParent("game-started");
  if (game.position.turn !== playerColor) void makeBotMove();
}

function positionKey(position) {
  return positionToFen(position).split(" ").slice(0, 4).join(" ");
}

function selfPlaySnapshot() {
  return game.history[game.view] ?? game.history.at(-1);
}

function selfPlayNode() {
  return game.tree.nodes[selfPlaySnapshot().nodeId];
}

function canRemoveSelfPlayPosition() {
  const node = selfPlayNode();
  return !node.terminal && !node.excluded;
}

function currentSelfPlayContinuations() {
  const { nodeId, position } = selfPlaySnapshot();
  return selfPlayContinuations(game.tree, nodeId, position);
}

function renderSelfPlayStatus() {
  renderSelfPlayTaskCount();
  const target = document.querySelector('#self-play-settings input[name="maxGames"]');
  renderSelfPlaySetting(target);
  const { nodeId, position } = selfPlaySnapshot();
  const color = position.turn === "white" ? "Weiß" : "Schwarz";
  const variations = currentSelfPlayContinuations();
  const previous = selfPlayState.lastResult;
  const result = previous ? " · " + gameResultText(previous) : "";
  ui.gameStatus.textContent = `Partie ${game.tree.id} · ${game.variant === "deploymentchess" ? "Platzierschach · " : game.variant === "chess960" ? "Chess960 · " : ""}${selfPlayNode().terminal ? "Variante beendet" : `${color} am Zug`}${variations.length ? " · Wiederholung" : ""}${result}`;
  const select = document.querySelector("#self-play-continuations");
  select.replaceChildren(new Option("Fortsetzung ansehen", ""), ...variations.map(({ san, id }) => new Option(san, String(id))));
  select.hidden = !variations.length;
  document.querySelector("#self-play-remove").disabled = !canRemoveSelfPlayPosition();
  ui.resign.hidden = !canRemoveSelfPlayPosition();
  ui.gameStart.textContent = `Partie ${game.tree.id} · ${nodeId === 0 ? "Grundstellung" : `Halbzug ${game.view ?? game.moves.length}`}`;
}

function renderSelfPlayTaskCount() {
  const count = document.querySelector("#self-play-task-count");
  const total = selfPlayState.tasks.length;
  if (count) count.textContent = `${total} ${total === 1 ? "Aufgabe" : "Aufgaben"} im Fundus`;
}

function renderSelfPlaySetting(input) {
  const value = Number(input.value);
  let text;
  switch (input.name) {
    case "maxGames": text = `${selfPlayGameCount(selfPlayState)} / ${value}`; break;
    case "newGameEvery": text = value ? `${value} ${value === 1 ? "Zug" : "Züge"}` : "Aus"; break;
    case "sessionMinutes": text = `${value} min`; break;
    case "reviewPercent":
    case "taskPercent": text = `${value} %`; break;
    default: text = policyValue(input.name, value);
  }
  input.nextElementSibling.textContent = text;
  input.setAttribute("aria-valuetext", text);
}

// Resolve repeats on the current line without waiting for a table update.
// Ignore keys sent while the parent was still showing the previous game.
function stepSelfPlayMove(gameId, delta) {
  if (gameId !== game.tree.id || (delta !== -1 && delta !== 1)) return;
  const next = (game.view ?? game.moves.length) + delta;
  if (next >= 0 && next <= game.moves.length) viewMove(next);
}

function viewMove(index) {
  if (savingSelfPlay || (selfPlay && !freezeGameClock())) return;
  game.view = index === game.moves.length ? null : index;
  game.analysis = null;
  game.selectedFrom = null;
  clearPendingMoveChoice();
  if (selfPlay) {
    prepareGameClock();
    renderSelfPlayStatus();
  }
  renderBoard();
  publishTable();
}

const variantPicker = document.querySelector("#self-play-variants");
let gameClock, clockInterval, lastClockDisplay;
let clockId = 0, clockVisible = false, fallbackBoardVisible = false;

function gameResultText({ gameId, winner, reason }) {
  const result = winner ? (winner === "white" ? "Weiß" : "Schwarz") + " gewinnt" : "Remis";
  return "Partie " + gameId + " · " + result + (reason === "outoftime" ? (winner ? " auf Zeit" : " nach Zeitablauf") : "");
}

function displayGameClock() {
  const clock = game?.tree?.clock;
  const turn = gameClock?.turn;
  const remaining = gameClock?.read();
  const running = gameClock?.running;
  const key = turn && [clockId, running, clockText(remaining)].join("/");
  if (key === lastClockDisplay) return;
  lastClockDisplay = key;
  const times = turn ? { ...clock, [turn]: remaining } : null;
  const bottom = game?.position.turn;
  const top = bottom === "white" ? "black" : "white";
  const players = times && [top, bottom].map(color => ({
    color, text: clockText(times[color]), remainingMs: times[color],
    maximumMs: Math.max(clock.initialMs, clock[color]), running: running && turn === color
  }));
  notifyParent("game-clock", { clockId, players });
  for (const [i, side] of ["top", "bottom"].entries()) {
    const time = document.getElementById("self-play-clock-" + side);
    if (time.hidden !== !players) time.hidden = !players;
    if (players) {
      if (!time.firstChild) time.append(document.createTextNode(""));
      time.firstChild.data = players[i].text;
      time.toggleAttribute("data-running", players[i].running);
    }
  }
}

function pauseGameClock() {
  clearInterval(clockInterval);
  gameClock?.pause();
}

function freezeGameClock() {
  pauseGameClock();
  if (gameClock?.read() !== 0) return true;
  void saveSelfPlayMove();
  return false;
}

function prepareGameClock() {
  pauseGameClock();
  clockId++;
  clockVisible = false;
  gameClock = game.tree.clock && canRemoveSelfPlayPosition()
    ? turnClock(game.tree.clock, selfPlaySnapshot().position.turn) : null;
  displayGameClock();
}

function saveClockSnapshot() {
  if (!gameClock || savingSelfPlay) return;
  const { step } = selfPlayState;
  const { id, clock } = game.tree;
  const remaining = { ...clock };
  return updateSelfPlay(state => {
    if (state.step !== step || state.active?.gameId !== id) return null;
    mergeClock(state.games[id - 1], remaining);
    return true;
  }, false);
}

function mergeClock(tree, clock) {
  if (!tree.clock || !clock) return;
  for (const color of ["white", "black"]) tree.clock[color] = Math.min(tree.clock[color], clock[color]);
}

function syncGameClock() {
  if (!gameClock || savingSelfPlay) return;
  const native = document.documentElement.classList.contains("maia-native-board");
  const visible = native ? clockVisible : fallbackBoardVisible && !stopLocalFlip;
  const run = !!visible && !document.hidden && !document.querySelector("dialog[open]");
  if (gameClock.running === run) return;
  if (run) {
    gameClock.start();
    clockInterval = setInterval(() => {
      if (gameClock.read() === 0) void saveSelfPlayMove();
      else displayGameClock();
    }, 50);
  } else {
    if (!freezeGameClock()) return;
    saveClockSnapshot()?.catch(console.warn);
  }
  displayGameClock();
}

function showSelfPlayPosition({ gameId, nodeId }, flip = false, finishedTransition = false, entering = false) {
  clearInterval(selfPlayTaskTimer);
  selfPlayTaskTimer = undefined;
  finishingSelfPlayTask = false;
  document.querySelector(".maia-task-board").hidden = true;
  document.querySelector("#self-play-task-card").hidden = true;
  document.querySelector(".maia-board-layout").hidden = false;
  if (!entering || !document.documentElement.classList.contains("maia-native-board")) {
    notifyParent("task-state", { active: false });
  }
  clearPendingMoveChoice();
  const tree = selfPlayState.games[gameId - 1];
  const line = readSelfPlayLine(tree, nodeId);
  const { position, lastMove } = line.history.at(-1);
  game = { ...line, tree, position, lastMove, variant: tree.variant ?? "standard", view: null, selectedFrom: null,
    dropRole: position.pockets?.[position.turn].king ? "king" : null };
  prepareGameClock();
  renderBoard({ flip, finishedTransition, entering });
  renderSelfPlayStatus();
  renderMoves();
  publishTable();
}

function formatSelfPlayTaskTime(milliseconds) {
  const total = Math.ceil(Math.max(0, milliseconds) / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total % 3600 / 60);
  const seconds = total % 60;
  return [hours, minutes, seconds].map(value => String(value).padStart(2, "0")).join(":");
}

function formatSelfPlaySessionTime(milliseconds) {
  const total = Math.ceil(Math.max(0, milliseconds) / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function selfPlaySessionTimerConfig() {
  const enabled = selfPlayState?.settings.sessionTimer === true && Number.isSafeInteger(selfPlayState.sessionStartedAt);
  return { enabled, startedAt: enabled ? selfPlayState.sessionStartedAt : null,
    durationMs: enabled ? selfPlayState.settings.sessionMinutes * 60_000 : 0 };
}

function playSelfPlayTimerSound() {
  void chrome.runtime.sendMessage({
    type: "lfs-audio-play",
    url: chrome.runtime.getURL("sounds/win.wav"),
    volume: 1
  }).then(response => {
    if (!response?.ok) console.warn("Timer-Ton konnte nicht abgespielt werden.");
  }).catch(console.warn);
}

function completeSelfPlaySessionTimer(deadline) {
  const key = String(deadline);
  if (sessionStorage.getItem("selfPlayTimerSound") === key) return false;
  sessionStorage.setItem("selfPlayTimerSound", key);
  playSelfPlayTimerSound();
  notifyParent("session-ended");
  return true;
}

function refreshSelfPlaySessionClock() {
  if (!selfPlayState) return;
  clearInterval(selfPlaySessionTimerInterval);
  selfPlaySessionTimerInterval = undefined;
  const timer = selfPlaySessionTimerConfig();
  const clocks = document.querySelectorAll(".maia-self-play-session-clock");
  for (const clock of clocks) clock.hidden = !timer.enabled;
  notifyParent("session-timer", { sessionTimer: timer });
  if (!timer.enabled) return;
  const update = () => {
    const deadline = timer.startedAt + timer.durationMs;
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      clearInterval(selfPlaySessionTimerInterval);
      selfPlaySessionTimerInterval = undefined;
      if (!selfPlayState.active?.taskId) completeSelfPlaySessionTimer(deadline);
    }
    for (const clock of clocks) {
      clock.querySelector("time").textContent = formatSelfPlaySessionTime(remaining);
      clock.querySelector("button").hidden = remaining > 0;
    }
  };
  selfPlaySessionTimerInterval = window.setInterval(update, 250);
  update();
}

function showSelfPlayTask({ taskId, startedAt }, flip = false, finishedTransition = false) {
  const task = selfPlayState.tasks[taskId - 1];
  if (!task) return;
  renderSelfPlayTaskCount();
  game = null;
  clearInterval(selfPlayTaskTimer);
  finishingSelfPlayTask = false;
  document.querySelector(".maia-board-layout").hidden = true;
  const card = document.querySelector("#self-play-task-card");
  card.hidden = false;
  card.style.setProperty("--task-knight", `url("${pieceAssetUrl("white", "knight")}")`);
  card.style.setProperty("--task-white", pieceSettings.whitePieceColor);
  card.style.setProperty("--task-black", pieceSettings.blackPieceColor);
  card.style.setProperty("--task-round", String(pieceSettings.boardRoundPercent / 100));
  document.querySelector("#self-play-task-text").textContent = task.text;
  document.querySelector("#self-play-task-text").scrollTop = 0;
  ui.gameVariant.textContent = "Aufgabe";
  ui.gameStart.textContent = `Aufgabe ${task.id}`;
  ui.gameStatus.textContent = "Die Zeit läuft";
  const board = document.querySelector(".maia-task-board");
  board.hidden = task.showBoard !== true;
  if (!board.hidden && !board.firstElementChild.childElementCount) {
    for (let square = 0; square < 64; square += 1) {
      const cell = document.createElement("span");
      cell.className = (Math.floor(square / 8) + square) % 2 ? "maia-square-dark" : "maia-square-light";
      board.firstElementChild.append(cell);
    }
  }
  notifyParent("task-state", { active: true, showBoard: task.showBoard === true, flip, finishedTransition });

  const outline = document.querySelector("#self-play-task-outline");
  const time = document.querySelector("#self-play-task-remaining");
  const editor = document.querySelector("#self-play-task-editor");
  const white = pieceSettings.whitePieceColor ?? "white";
  const black = pieceSettings.blackPieceColor ?? "black";
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const updateTimer = () => {
    const elapsed = Math.max(0, Date.now() - startedAt);
    const remaining = Math.max(0, task.durationMs - elapsed);
    outline.setAttribute("stroke-dasharray", `${100 * remaining / task.durationMs} 100`);
    const mix = reducedMotion.matches ? 50 : 50 + 50 * Math.sin(elapsed / 4000 * 2 * Math.PI);
    outline.style.stroke = `color-mix(in oklch, ${white} ${mix}%, ${black})`;
    const formatted = formatSelfPlayTaskTime(remaining);
    if (time.textContent !== formatted) time.textContent = formatted;
    if (remaining <= 0 && !(editor.open && editingSelfPlayTask)) void expireSelfPlayTask(taskId, startedAt);
  };
  selfPlayTaskTimer = window.setInterval(updateTimer, 40);
  updateTimer();
}

function showSelfPlayActive(active, flip = false, finishedTransition = false) {
  variantPicker.hidden = true;
  if (selfPlayState.games[active?.gameId - 1]?.awaitingVariant) {
    clearInterval(selfPlayTaskTimer);
    game = null;
    document.querySelector(".maia-board-layout").hidden = true;
    document.querySelector(".maia-task-board").hidden = true;
    document.querySelector("#self-play-task-card").hidden = true;
    variantPicker.hidden = false;
    variantPicker.querySelector("output").textContent = "";
    notifyParent("task-state", { active: true, flip, finishedTransition });
    return;
  }
  if (active?.taskId) showSelfPlayTask(active, flip || !!game, finishedTransition);
  else if (active) showSelfPlayPosition(active, flip, finishedTransition);
}

async function expireSelfPlayTask(taskId, startedAt) {
  if (finishingSelfPlayTask) return;
  finishingSelfPlayTask = true;
  clearInterval(selfPlayTaskTimer);
  try {
    const claimed = await updateSelfPlay(state => {
      if (state.active?.taskId !== taskId || state.active.startedAt !== startedAt) return null;
      if (state.active.finishing) return "resume";
      state.active.finishing = true;
      return true;
    });
    if (!claimed) {
      finishingSelfPlayTask = false;
      showSelfPlayActive(selfPlayState.active);
      return;
    }
    const timer = selfPlaySessionTimerConfig();
    const deadline = timer.startedAt + timer.durationMs;
    const sessionCompleted = timer.enabled && deadline <= Date.now() && completeSelfPlaySessionTimer(deadline);
    if (claimed === true && !sessionCompleted) playSelfPlayTimerSound();
    await advanceSelfPlayTask(taskId);
  } catch (error) {
    finishingSelfPlayTask = false;
    document.querySelector("#self-play-status").textContent = error.message;
  }
}

async function advanceSelfPlayTask(taskId) {
  if (!finishingSelfPlayTask) return;
  try {
    const result = await updateSelfPlay(state => finishSelfPlayTask(state, taskId, Date.now()));
    finishingSelfPlayTask = false;
    const active = result ?? selfPlayState.active;
    if (active) showSelfPlayActive(active);
    else {
      game = null;
      document.querySelector(".maia-task-board").hidden = true;
      document.querySelector("#self-play-task-card").hidden = true;
      ui.gameStatus.textContent = "Keine Stellungen mehr im Fundus.";
      document.querySelector("#self-play-status").textContent = "Keine Stellungen mehr im Fundus.";
      notifyParent("task-state", { active: false });
    }
  } catch (error) {
    finishingSelfPlayTask = false;
    document.querySelector("#self-play-status").textContent = error.message;
  }
}

function openSelfPlayTaskEditor(active = null) {
  const dialog = document.querySelector("#self-play-task-editor");
  if (dialog.open) return;
  const task = active && selfPlayState.tasks[active.taskId - 1];
  if (active && (!task || active.finishing || finishingSelfPlayTask)) return;
  editingSelfPlayTask = active;
  const text = document.querySelector("#self-play-task-text-input");
  const seconds = document.querySelector("#self-play-task-seconds");
  dialog.querySelector("form").reset();
  document.querySelector("#self-play-editor-title").textContent = task ? "Aufgabe bearbeiten" : "Aufgabe hinzufügen";
  document.querySelector("#self-play-task-save").textContent = task ? "Speichern" : "Aufgabe speichern";
  if (task) {
    text.value = task.text;
    seconds.value = task.durationMs / 1000;
    document.querySelector("#self-play-task-board").checked = task.showBoard === true;
  }
  document.querySelector("#self-play-task-error").textContent = "";
  dialog.showModal();
  text.focus();
}

async function restartSelfPlaySession() {
  try {
    await updateSelfPlay(state => {
      state.settings.sessionTimer = true;
      state.sessionStartedAt = Date.now();
    });
    document.querySelector('[name="sessionTimer"]').checked = true;
    refreshSelfPlaySessionClock();
  } catch (error) {
    document.querySelector("#self-play-status").textContent = error.message;
  }
}

async function saveSelfPlayTask(text, seconds, showBoard) {
  await updateSelfPlay(state => addSelfPlayTask(state, text, seconds * 1000, showBoard));
  renderSelfPlayTaskCount();
  publishTable();
}

async function submitSelfPlayTask() {
  const text = document.querySelector("#self-play-task-text-input").value;
  const seconds = Number(document.querySelector("#self-play-task-seconds").value);
  const save = document.querySelector("#self-play-task-save");
  const cancel = document.querySelector("#self-play-task-cancel");
  const dialog = document.querySelector("#self-play-task-editor");
  if (save.disabled) return;
  save.disabled = true;
  cancel.disabled = true;
  try {
    const showBoard = document.querySelector("#self-play-task-board");
    if (editingSelfPlayTask) {
      const active = await updateSelfPlay(state =>
        editSelfPlayTask(state, editingSelfPlayTask, text, seconds * 1000, showBoard.checked, Date.now()));
      if (!active) throw new Error("Die Aufgabe ist nicht mehr aktuell.");
      dialog.close();
      showSelfPlayTask(active);
    } else {
      await saveSelfPlayTask(text, seconds, showBoard.checked);
      dialog.close();
      document.querySelector("#self-play-status").textContent = "Aufgabe zur Abfolge hinzugefügt.";
    }
  } catch (error) {
    document.querySelector("#self-play-task-error").textContent = error.message;
  } finally {
    save.disabled = false;
    cancel.disabled = false;
  }
}

function showSelfPlayVariation(nodeId) {
  if (savingSelfPlay || !currentSelfPlayContinuations().some(({ id }) => id === nodeId)) return;
  if (!freezeGameClock()) return;
  if (game.tree.clock) selfPlayState.games[game.tree.id - 1].clock = game.tree.clock;
  showSelfPlayPosition({ gameId: game.tree.id, nodeId });
}

async function updateSelfPlay(change, refresh = true, transition = false) {
  return navigator.locks.request(SELF_PLAY_KEY, async () => {
    const state = await readSelfPlayUpdate(chrome.storage.local, SELF_PLAY_KEY, selfPlayState,
      transition ? selfPlayRevision : null);
    const result = change(state);
    let revision;
    if (result !== null) {
      revision = crypto.randomUUID();
      const saved = chrome.storage.local.set({ [SELF_PLAY_KEY]: state, [SELF_PLAY_KEY + "Revision"]: revision });
      // Reconstruct the next position while the write is in flight. Still
      // require a successful save before showing it or starting its clock.
      const next = state.games[state.active?.gameId - 1];
      try {
        if (transition && next && !next.awaitingVariant) readSelfPlayLine(next, state.active.nodeId);
      } finally { await saved; }
    }
    if (refresh) {
      selfPlayState = state;
      selfPlayRevision = revision;
    }
    return result;
  });
}

// Analysis is produced in the background. Warm the read-only cache during
// idle time. Missing or late results never block the game transition.
let feedbackQueued = false;
function refreshTrainingFeedback(lastGameId) {
  const last = selfPlayState.games[lastGameId - 1];
  if (last?.finished) void selfPlayFeedback.refresh(last);
  if (feedbackQueued || !selfPlayState.settings.reviewPercent) return;
  feedbackQueued = true;
  requestIdleCallback(() => {
    feedbackQueued = false;
    for (const tree of selfPlayState.games) {
      if (!tree.finished && tree.turns) void selfPlayFeedback.refresh(tree).catch(() => {});
    }
  }, { timeout: 2000 });
}

async function saveSelfPlayMove(move, ending = null) {
  if (!game || savingSelfPlay || !canRemoveSelfPlayPosition()) return;
  resetResignConfirmation();
  pauseGameClock();
  const expired = gameClock?.read() === 0;
  if (expired) move = null;
  if (!move) clearPendingMoveChoice();
  const { nodeId, position } = selfPlaySnapshot();
  const { gameId, nodeId: scheduledNode } = selfPlayState.active;
  const { step } = selfPlayState;
  savingSelfPlay = true;
  try {
    displayGameClock();
    renderBoard({ committedMove: move });
    const result = await updateSelfPlay(state => {
      if (step !== state.step || gameId !== state.active?.gameId || scheduledNode !== state.active.nodeId) return null;
      const tree = state.games[gameId - 1];
      mergeClock(tree, game.tree.clock);
      if (tree.clock?.[position.turn] === 0) return timeoutSelfPlayGame(state, gameId, nodeId, Date.now());
      if (ending === "draw") return drawSelfPlayGame(state, gameId, nodeId, Date.now());
      if (ending === "resign") return resignSelfPlayGame(state, gameId, nodeId, Date.now());
      return move ? playSelfPlayMove(state, gameId, nodeId, moveToUci(move), Date.now(), readSelfPlayLine)
        : removeSelfPlayPosition(state, gameId, nodeId, Date.now());
    }, true, true);
    savingSelfPlay = false;
    const playedMove = typeof result === "string";
    if (result) refreshTrainingFeedback(gameId);
    gameClock = null;
    displayGameClock();
    const timeout = result && selfPlayState.lastResult?.gameId === gameId && selfPlayState.lastResult.reason === "outoftime";
    if (timeout) {
      notifyResultSound(selfPlayState.lastResult.winner ? "loss" : "draw");
      notifyParent("timeout", { message: gameResultText(selfPlayState.lastResult) });
    } else if (ending && result) notifyResultSound(ending === "draw" ? "draw" : "loss");
    if (playedMove) {
      const outcome = selfPlayState.lastResult;
      if (outcome) notifyResultSound(outcome.winner ? "win" : "draw");
    }
    const finished = result && selfPlayState.lastResult?.gameId === gameId && (timeout || !!ending || playedMove);
    if (finished) notifyParent("preview-end", { game: "self:" + gameId });
    const finishedTransition = finished ? selfPlayState.lastResult?.winner ?? true : false;
    if (selfPlayState.active) {
      showSelfPlayActive(selfPlayState.active, playedMove || finishedTransition, finishedTransition);
      if (!playedMove && !ending && result && !timeout) ui.gameStatus.textContent += " · Stellung entfernt";
      else if (!result) ui.gameStatus.textContent += " · Spielstand aus anderem Tab übernommen";
      if (!playedMove && !finishedTransition) publishTable();
    } else {
      if (finishedTransition) notifyParent("board-state", {
        flip: true, finishedTransition, fen: "8/8/8/8/8/8/8/8", orientation: game.history.at(-1).position.turn,
        turn: "white", dests: [], lastMove: [], check: false
      });
      game = null;
      ui.resign.hidden = true;
      ui.gameStatus.textContent = timeout ? gameResultText(selfPlayState.lastResult) : "Keine Stellungen mehr im Fundus.";
      document.querySelector("#self-play-status").textContent = "Keine Stellungen mehr im Fundus.";
    }
    if (closeAfterSelfPlaySave) ui.close.click();
  } catch (error) {
    savingSelfPlay = false;
    if (!expired) syncGameClock();
    const message = ending === "draw" ? "Remis nicht gespeichert" : ending === "resign" ? "Aufgabe nicht gespeichert"
      : move ? "Zug nicht gespeichert" : "Stellung nicht entfernt";
    ui.gameStatus.textContent = `${message}: ${error.message}`;
    renderBoard();
    publishTable();
  } finally {
    closeAfterSelfPlaySave = false;
  }
}

function selectedTimeControl() {
  const value = variantPicker.querySelector('input[name="time"]:checked').value;
  if (value === "none") return null;
  if (value !== "custom") {
    const [minutes, seconds] = value.split("+").map(Number);
    return { initialMs: minutes * 60_000, incrementMs: seconds * 1000 };
  }
  const fields = [...variantPicker.querySelectorAll('#self-play-custom-time input')];
  if (!fields.every(field => field.reportValidity())) throw new Error("Bitte ganze Zahlen im angegebenen Bereich eingeben.");
  const [minutes, seconds, increment] = fields.map(field => field.valueAsNumber);
  return { initialMs: (60 * minutes + seconds) * 1000, incrementMs: increment * 1000 };
}

async function chooseVariant(event) {
  const button = event.target.closest("button[data-variant]");
  if (!button || variantPicker.inert || variantPicker.hidden) return;
  const { gameId } = selfPlayState.active;
  try {
    const timeControl = selectedTimeControl();
    variantPicker.inert = true;
    await updateSelfPlay(state => selectSelfPlayVariant(state, gameId, button.dataset.variant, timeControl));
    if (selfPlayState.active?.gameId === gameId && !selfPlayState.games[gameId - 1].awaitingVariant) {
      variantPicker.hidden = true;
      showSelfPlayPosition(selfPlayState.active, true, false, true);
    } else showSelfPlayActive(selfPlayState.active);
  } catch (error) {
    variantPicker.querySelector("output").textContent = error.message;
  } finally {
    variantPicker.inert = false;
  }
}

function initializeSelfPlay() {
  variantPicker.addEventListener("click", chooseVariant);
  document.addEventListener("visibilitychange", syncGameClock);
  window.addEventListener("pagehide", () => {
    if (!gameClock?.running) return;
    pauseGameClock();
    saveClockSnapshot()?.catch(console.warn);
  });
  window.addEventListener("pageshow", syncGameClock);
  new IntersectionObserver(([entry]) => {
    fallbackBoardVisible = entry.isIntersecting;
    syncGameClock();
  }).observe(ui.board);
  new MutationObserver(syncGameClock).observe(document.querySelector("#self-play-task-editor"), { attributes: true, attributeFilter: ["open"] });
  const setup = document.querySelector("#self-play-setup");
  const form = document.querySelector("#self-play-form");
  form.inert = true;
  const controls = document.querySelector("#self-play-settings");
  const status = document.querySelector("#self-play-status");
  document.querySelector(".maia-board-layout").prepend(setup);
  document.documentElement.dataset.selfPlay = "";
  document.title = document.querySelector("#local-game-title").textContent = "Self Play";
  ui.setup.hidden = true;
  ui.back.hidden = true;
  ui.resign.hidden = true;
  ui.gameVariant.textContent = "Self Play";
  document.querySelector("#game-local-note").textContent = "Die Partien werden in diesem Browser gespeichert.";
  document.querySelector("#self-play-fallback-nav").hidden = false;
  document.querySelector("#self-play-root").onclick = () => viewMove(0);
  document.querySelector("#self-play-remove").onclick = () => void saveSelfPlayMove();
  document.querySelector("#self-play-statistics").onclick = () => window.open("self-play-stats.html", "_blank");
  document.querySelector("#self-play-add-task").onclick = () => openSelfPlayTaskEditor();
  document.querySelector("#self-play-edit-task").onclick = () => openSelfPlayTaskEditor(selfPlayState.active);
  for (const button of document.querySelectorAll(".maia-session-restart")) button.onclick = restartSelfPlaySession;
  const taskEditor = document.querySelector("#self-play-task-editor");
  taskEditor.querySelector("form").onsubmit = event => {
    event.preventDefault();
    void submitSelfPlayTask();
  };
  taskEditor.oncancel = event => {
    if (document.querySelector("#self-play-task-save").disabled) event.preventDefault();
  };
  document.querySelector("#self-play-task-cancel").onclick = () => taskEditor.close();

  document.querySelector("#self-play-continuations").onchange = event => {
    if (event.target.value) showSelfPlayVariation(Number(event.target.value));
  };
  for (const [key, { group, label }] of Object.entries(POLICY_SETTINGS)) {
    const field = document.createElement("label");
    field.dataset.setting = key;
    const caption = document.createElement("span");
    caption.textContent = label;
    field.append(caption);
    controls.querySelector(`[data-policy-group="${group}"]`).append(field);
  }
  for (const field of controls.querySelectorAll("[data-setting]")) {
    const key = field.dataset.setting;
    const { label, min, max, step } = SELF_PLAY_SETTINGS[key];
    const input = document.createElement("input");
    Object.assign(input, { name: key, type: "range", min, max, step });
    input.setAttribute("aria-label", label);
    field.append(input, document.createElement("output"));
  }
  const changes = document.querySelector("#self-play-changes");
  const preview = document.querySelector("#self-play-preview");
  let draft = {}, frame, timer, previewInput;
  function hidePreview() {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    preview.hidden = true;
  }
  function showSettings() {
    hidePreview();
    draft = {};
    changes.hidden = true;
    for (const input of form.querySelectorAll("input")) {
      const value = selfPlayState.settings[input.name];
      if (input.type === "checkbox") input.checked = value;
      else {
        input.value = value;
        renderSelfPlaySetting(input);
      }
    }
  }
  function updateDraft(input) {
    const key = input.name;
    const value = input.type === "checkbox" ? input.checked : Number(input.value);
    const original = selfPlayState.settings[key];
    if (original === value) delete draft[key];
    else draft[key] = value;
    changes.hidden = !Object.keys(draft).length;
    if (input.type === "range") renderSelfPlaySetting(input);
  }
  document.querySelector("#self-play-policy-reset").onclick = () => {
    hidePreview();
    for (const [key, { initial }] of Object.entries(POLICY_SETTINGS)) {
      const input = form.elements.namedItem(key);
      input.value = initial;
      updateDraft(input);
    }
  };
  form.oninput = ({ target: input }) => {
    updateDraft(input);
    if (input.type !== "range") return hidePreview();
    const original = selfPlayState.settings[input.name];
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = requestAnimationFrame(() => {
      previewInput = input;
      previewTraining(input, original, { ...selfPlayState.settings, ...draft }, {
        active: selfPlayGameCount(selfPlayState), tasks: selfPlayState.tasks.length,
        elapsed: selfPlayState.step - selfPlayState.lastNewGameStep
      });
      timer = setTimeout(hidePreview, 5500);
    });
  };
  window.addEventListener("resize", hidePreview);
  window.addEventListener("scroll", () => {
    if (!preview.hidden) positionTrainingPreview(previewInput, preview);
  });
  document.addEventListener("pointerdown", hidePreview);
  form.onfocusout = hidePreview;
  form.onkeydown = event => {
    if (event.key === "Escape") showSettings();
  };
  document.querySelector("#self-play-discard").onclick = showSettings;
  form.onsubmit = async event => {
    event.preventDefault();
    if (changes.hidden || form.inert) return;
    hidePreview();
    form.inert = true;
    try {
      const current = selfPlayState;
      await updateSelfPlay(state => {
        if (draft.sessionTimer !== undefined && draft.sessionTimer !== state.settings.sessionTimer) {
          state.sessionStartedAt = draft.sessionTimer ? Date.now() : null;
        }
        startSelfPlay(state, { ...state.settings, ...draft }, Date.now());
        return true;
      });
      status.textContent = "";
      showSettings();
      refreshTrainingFeedback();
      refreshSelfPlaySessionClock();
      if (selfPlayState.active && (!game || current.step !== selfPlayState.step ||
          current.active?.gameId !== selfPlayState.active.gameId ||
          current.active?.nodeId !== selfPlayState.active.nodeId)) showSelfPlayActive(selfPlayState.active);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      form.inert = false;
    }
  };
  void loadSettings().then(async state => {
    selfPlayState = state;
    if (state.games.some(game => game.finished)) void chrome.runtime.sendMessage({ type: "self-play-backfill" });
    await updateSelfPlay(current => {
      const needsTimer = current.settings.sessionTimer && current.sessionStartedAt === null;
      if (current.active && !needsTimer) return null;
      startSelfPlay(current, current.settings, Date.now());
      if (needsTimer) current.sessionStartedAt = Date.now();
      return true;
    });
    showSettings();
    form.inert = false;
    refreshTrainingFeedback();
    refreshSelfPlaySessionClock();
    if (selfPlayState.active) showSelfPlayActive(selfPlayState.active);
    else status.textContent = "Keine Stellungen mehr im Fundus.";
    setup.hidden = false;
    ui.game.hidden = false;
    document.documentElement.dataset.maiaPlaying = "true";
    notifyParent("game-started");
  }).catch(error => {
    status.textContent = error.message;
    setup.hidden = false;
    ui.game.hidden = false;
  });
}

function prepareGame() {
  const variant = ui.variant.value;
  const profile = ratings.profileForVariant(strength, variant);
  const playerColor = ui.side.value === "random" ? (Math.random() < 0.5 ? "white" : "black") : ui.side.value;
  let fen;
  let seed = null;
  if (variant === "chess960") {
    const value = ui.seedInput.value.trim();
    const selected = value === "" ? Math.floor(Math.random() * 960) : Number(value);
    if (!Number.isInteger(selected) || selected < 0 || selected > 959) throw new RangeError("Die Chess960-Startnummer muss zwischen 0 und 959 liegen.");
    ({ fen, index: seed } = createChess960Fen(selected));
  } else {
    fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  }
  if (isLc0()) fen = applyFigureOdds(fen, playerColor === "white" ? "black" : "white", oddsByModel[oddsKey()] ?? {});
  return { variant, playerColor, fen, seed, playerRating: profile.playerRating, botRating: botElo() };
}

function handleWorkerMessage({ data }) {
  if (data.type === "status") {
    if (data.status === "loading-model") {
      setEngineStatus(`${engineName()} wird aus der Erweiterung geladen …`);
    } else if (data.status === "ready") {
      engineReady = true;
      ui.start.disabled = false;
      setEngineStatus(`${engineName()} ist bereit. Die Zugberechnung läuft lokal.`);
      if (game && !game.ended && game.position.turn !== game.playerColor) void makeBotMove();
    }
    return;
  }
  if (data.type === "move" || (data.type === "error" && data.id !== undefined)) {
    const pending = pendingRequests.get(data.id);
    if (!pending) return;
    pendingRequests.delete(data.id);
    if (data.type === "move") pending.resolve(data.move);
    else pending.reject(new Error(data.message));
    return;
  }
  if (data.type === "error") {
    setSetupDisabled(false);
    worker?.terminate();
    worker = null;
    engineReady = false;
    const message = data.message || `${engineName()} konnte nicht gestartet werden.`;
    setEngineStatus(message, true);
    if (game && !game.ended) {
      game.thinking = false;
      ui.gameStatus.textContent = message;
      renderBoard();
    }
  }
}

function initWorker() {
  if (worker) return;
  worker = new Worker(chrome.runtime.getURL("dist/maia-engine-worker.js"));
  worker.onmessage = handleWorkerMessage;
  worker.onerror = (event) => {
    setSetupDisabled(false);
    worker?.terminate();
    worker = null;
    engineReady = false;
    const message = event.message || `${engineName()} ist abgestürzt.`;
    setEngineStatus(message, true);
    if (game && !game.ended) {
      game.thinking = false;
      ui.gameStatus.textContent = message;
      renderBoard();
    }
    for (const request of pendingRequests.values()) request.reject(new Error(message));
    pendingRequests.clear();
  };
  worker.postMessage({
    type: "init",
    engine: ui.engine.value,
    modelUrl: chrome.runtime.getURL(isLc0() ? `models/lc0/${modelId()}.onnx.bin` : isNova() ? "models/nova_v3b.onnx" : "models/maia3-23m.fp16.onnx"),
    wasmPaths: chrome.runtime.getURL("dist/"),
  });
}

function requestMaiaMove(position, style) {
  const id = nextRequestId++;
  const fen = positionToFen(position);
  return new Promise((resolve, reject) => {
    pendingRequests.set(id, { resolve, reject });
    worker.postMessage({
      type: "infer",
      id,
      fen,
      ...(isLc0() && { history: game.history.map(entry => positionToFen(entry.position)) }),
      eloSelf: game.style.elo,
      eloOppo: game.playerRating,
      style,
    });
  });
}

async function makeBotMove() {
  if (!game || game.ended) return;
  if (!engineReady) {
    ui.gameStatus.textContent = `${engineName()} wird lokal vorbereitet …`;
    return;
  }
  const currentGame = game;
  setThinking(true);
  try {
    while (game === currentGame && !currentGame.ended) {
      const styleRevision = currentGame.styleRevision;
      const uci = await requestMaiaMove(currentGame.position, currentGame.style);
      if (game !== currentGame || currentGame.ended) return;
      if (styleRevision !== currentGame.styleRevision) continue;
      const move = getLegalMoves(currentGame.position).find((candidate) => moveToUci(candidate) === uci);
      if (!move) throw new Error(`${engineName()} lieferte einen nicht legalen Zug (${uci}).`);
      playMove(move);
      return;
    }
  } catch (error) {
    if (game !== currentGame || currentGame.ended) return;
    currentGame.thinking = false;
    ui.gameStatus.textContent = error instanceof Error ? error.message : String(error);
    renderBoard();
  }
}

function showMoveChoices(moves, label) {
  game.pendingChoice = { type: "move", moves, labels: moves.map(label) };
  ui.promotionChoices.hidden = true;
  ui.moveChoices.replaceChildren();
  for (const [index, labelText] of game.pendingChoice.labels.entries()) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button button-metal maia-button";
    button.textContent = labelText;
    button.addEventListener("click", () => choosePendingMove("move", index), { once: true });
    ui.moveChoices.append(button);
  }
  ui.moveChoices.hidden = false;
  publishTable();
}

function requestMoveChoice(moves) {
    const promotions = ["queen", "rook", "bishop", "knight"].map(role => moves.find(move => move.promotion === role)).filter(Boolean);
  if (promotions.length) {
    const names = { queen: "Dame", rook: "Turm", bishop: "Läufer", knight: "Springer" };
    game.pendingChoice = { type: "promotion", moves: promotions, labels: promotions.map((move) => names[move.promotion]) };
    ui.moveChoices.hidden = true;
    ui.promotionChoices.replaceChildren();
    for (const [index, label] of game.pendingChoice.labels.entries()) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button button-metal maia-button";
      button.textContent = label;
      button.addEventListener("click", () => choosePendingMove("promotion", index), { once: true });
      ui.promotionChoices.append(button);
    }
    ui.promotionChoices.hidden = false;
    publishTable();
    return;
  }
  const position = game.history[game.view]?.position ?? game.analysis ?? game.position;
  showMoveChoices(moves, (move) => castlingSide(position, move) ? `Rochade ${makeSan(position, move)}` : `Normaler Zug ${makeSan(position, move)}`);
}

function choosePendingMove(type, index) {
  const pending = game?.pendingChoice;
  if (pending?.type !== type || !Number.isInteger(index)) return;
  const move = pending.moves[index];
  if (!move) return;
  clearPendingMoveChoice();
  if (!selfPlay && !game.analysis) resumeBotGame();
  playMove(move, !!game.analysis);
}

function clearPendingMoveChoice() {
  if (game) game.pendingChoice = null;
  ui.promotionChoices.hidden = true;
  ui.moveChoices.hidden = true;
}

function handleBoardClick(event) {
  const squareControl = event.target.closest("[data-square]");
  if (squareControl) handleBoardSquare(Number(squareControl.dataset.square));
}

function canPlayBotPosition(position) {
  if (position.turn !== game.playerColor) return false;
  if (game.view !== null || game.ended) return !position.outcome();
  return !game.thinking;
}

function resumeBotGame() {
  if (game.view === null && !game.ended) return;
  const ply = game.view ?? game.moves.length;
  const history = game.history.slice(0, ply + 1);
  const snapshot = history.at(-1);
  const repetition = new Map();
  for (const { position } of history) {
    const key = positionKey(position);
    repetition.set(key, (repetition.get(key) ?? 0) + 1);
  }
  game = {
    ...game, history, moves: game.moves.slice(0, ply), position: snapshot.position.clone(),
    repetition, lastMove: snapshot.lastMove, view: null, thinking: false, ended: false,
    ratingEligible: !game.ended && game.ratingEligible !== false,
    pgn: undefined, names: undefined, endReason: undefined, winner: undefined, result: undefined,
  };
  ui.resign.hidden = false;
  updateGameLabels();
}

function handleBoardSquare(square, promotion) {
  if (!game) return;
  const position = selfPlay ? selfPlaySnapshot().position : game.history[game.view]?.position ?? game.position;
  if (selfPlay ? savingSelfPlay || game.pendingChoice || !canRemoveSelfPlayPosition() : game.pendingChoice || !canPlayBotPosition(position)) return;
  if (game.dropRole && position.dropTargets(game.dropRole).has(square)) {
    void saveSelfPlayMove({ role: game.dropRole, to: square });
    return;
  }
  game.dropRole = null;
  const allMoves = getLegalMoves(position);
  if (game.selectedFrom !== null) {
    const matches = allMoves.filter((move) => move.from === game.selectedFrom && boardMoveDestination(position, move, game.variant) === square
      && (!promotion || move.promotion === promotion));
    if (matches.length === 1) {
      if (matches[0].promotion && !promotion) requestMoveChoice(matches);
      else {
        if (!selfPlay) resumeBotGame();
        playMove(matches[0]);
      }
      return;
    }
    if (matches.length > 1) {
      requestMoveChoice(matches);
      return;
    }
  }

  const piece = position.board.get(square);
  if (piece?.color === position.turn && allMoves.some((move) => move.from === square)) {
    game.selectedFrom = square;
  } else {
    game.selectedFrom = null;
  }
  clearPendingMoveChoice();
  renderBoard();
}

function playMove(move, analysis = false) {
  clearPendingMoveChoice();
  if (selfPlay) {
    void saveSelfPlayMove(move);
    return;
  }
  if (analysis && game?.analysis) {
    game.analysis.play(move);
    renderBoard();
    return;
  }
  if (!game) return;
  if (game.ended) return;
  const currentGame = game;
  const position = currentGame.position;
  const san = makeSan(position, move);
  const from = move.from;
  const to = moveDestination(position, move);
  currentGame.position.play(move);
  currentGame.moves.push({ san });
  currentGame.lastMove = { from, to };
  currentGame.history.push({ position: position.clone(), lastMove: currentGame.lastMove });
  currentGame.selectedFrom = null;
  currentGame.thinking = false;
  ui.promotionChoices.hidden = true;
  ui.moveChoices.hidden = true;
  renderMoves();
  renderBoard({ soundSan: san });

  const key = positionKey(position);
  const repetitions = (currentGame.repetition.get(key) ?? 0) + 1;
  currentGame.repetition.set(key, repetitions);
  const outcome = position.outcome();
  if (outcome) {
    const result = outcome.winner === undefined ? "draw" : outcome.winner === currentGame.playerColor ? "win" : "loss";
    const reason = position.isCheckmate() ? "mate" : position.isStalemate() ? "stalemate" : "draw";
    finishGame(result, result === "draw" ? "Remis" : result === "win" ? "Du hast gewonnen" : `${engineName()} hat gewonnen`, reason);
    return;
  }
  if (position.halfmoves >= 100 || repetitions >= 3) {
    finishGame("draw", position.halfmoves >= 100 ? "Remis nach der 50-Züge-Regel" : "Remis durch dreifache Stellungswiederholung", "draw");
    return;
  }
  if (position.turn !== currentGame.playerColor) void makeBotMove();
  else ui.gameStatus.textContent = "Du bist am Zug";
}

async function unlockBotLevel(finishedGame) {
  const { engine, variant, lowestBotElo } = finishedGame;
  const profile = botProfileKey(engine, variant);
  try {
    const next = await navigator.locks.request(BOT_LEVEL_KEY, async () => {
      const stored = await chrome.storage.local.get(BOT_LEVEL_KEY);
      const levels = readUnlockedBotElo(stored[BOT_LEVEL_KEY]);
      if (lowestBotElo === levels[profile] && levels[profile] < BOT_ELO_CEILINGS[profile]) {
        levels[profile] += BOT_ELO_UNLOCK_INCREMENT;
        await chrome.storage.local.set({ [BOT_LEVEL_KEY]: levels });
      }
      return levels;
    });
    unlockedBotElo = next;
    initializeStyleControls();
    notifyParent("style-state", { style: currentStyle(), controls: styleControls() });
    if (game === finishedGame && next[profile] > lowestBotElo) {
      ui.gameStatus.textContent += ` · ${next[profile]} Elo freigeschaltet`;
      publishTable();
    }
  } catch {
    setEngineStatus("Die freigeschaltete Elo-Stufe konnte nicht gespeichert werden.", true);
  }
}

function finishGame(result, message, reason) {
  if (!game || game.ended) return;
  game.ended = true;
  notifyParent("preview-end", { game: game.previewGame });
  game.result = result;
  notifyResultSound(result);
  if (!isLc0() && game.ratingEligible !== false && result === "win" &&
      game.lowestBotElo === unlockedBotElo[botProfileKey(game.engine, game.variant)]) void unlockBotLevel(game);
  game.endReason = reason;
  game.winner = result === "draw" ? null : result === "win" ? game.playerColor : game.playerColor === "white" ? "black" : "white";
  const score = result === "draw" ? "1/2-1/2" : (result === "win") === (game.playerColor === "white") ? "1-0" : "0-1";
  const player = new URLSearchParams(location.search).get("player") || "Spieler";
  game.names = {
    white: game.playerColor === "white" ? player : engineName(),
    black: game.playerColor === "black" ? player : engineName(),
  };
  const escapeTag = name => name.replace(/[\\"]/g, "\\$&");
  const tags = [`[White "${escapeTag(game.names.white)}"]`,
    `[Black "${escapeTag(game.names.black)}"]`, `[Result "${score}"]`];
  if (game.variant === "chess960") tags.push('[Variant "Chess960"]');
  if (game.variant === "chess960" || isLc0()) tags.push('[SetUp "1"]', `[FEN "${positionToFen(game.history[0].position)}"]`);
  const moves = game.moves.map(({ san }, index) => index % 2 ? san : `${index / 2 + 1}. ${san}`);
  game.pgn = `${tags.join("\n")}\n\n${[...moves, score].join(" ")}`;
  game.thinking = false;
  if (!isLc0() && game.ratingEligible !== false) strength = ratings.recordResult(strength, result, game.variant, game.botRating);
  const profile = ratings.profileForVariant(strength, game.variant);
  game.playerRating = profile.playerRating;
  void saveStrength();
  ui.gameStatus.textContent = isLc0() ? message : `${message} · neue Schätzung: ${profile.playerRating} Elo`;
  ui.resign.hidden = true;
  clearPendingMoveChoice();
  updateGameLabels();
  renderBoard();
}

async function onStart() {
  try {
    const setup = prepareGame();
    setSetupDisabled(true);
    await chrome.storage.local.set({ [SETUP_KEY]: {
      engine: ui.engine.value, variant: ui.variant.value, side: ui.side.value, seed: ui.seedInput.value.trim(), lc0Model: lc0Model.value
    } });
    setEngineStatus(engineReady ? `${engineName()} ist bereit. Die Zugberechnung läuft lokal.` : `${engineName()} wird lokal vorbereitet …`);
    startGame(setup);
    if (!engineReady) initWorker();
  } catch (error) {
    setSetupDisabled(false);
    const message = error instanceof Error ? error.message : String(error);
    setEngineStatus(message, true);
    if (game && !game.ended) ui.gameStatus.textContent = message;
  }
}

function syncVariantSetup() {
  ui.seedWrap.hidden = ui.variant.value !== "chess960";
}

ui.variant.addEventListener("change", () => {
  syncVariantSetup();
  if (isLc0()) ui.engine.dispatchEvent(new Event("change"));
  else initializeStyleControls();
});
ui.side.addEventListener("change", renderLc0Setup);
ui.start.addEventListener("click", () => void onStart());
ui.board.addEventListener("click", handleBoardClick);
ui.back.addEventListener("click", () => {
  if (savingSelfPlay) return;
  game = null;
  ui.game.hidden = true;
  document.querySelector(selfPlay ? "#self-play-setup" : "#setup-screen").hidden = false;
  ui.promotionChoices.hidden = true;
  ui.moveChoices.hidden = true;
  delete document.documentElement.dataset.maiaPlaying;
  document.documentElement.classList.remove("maia-native-board");
  ui.start.disabled = false;
  setSetupDisabled(false);
  setEngineStatus("");
  ui.gameStatus.textContent = "Du bist am Zug";
  notifyParent("setup");
});
ui.close.addEventListener("click", async () => {
  if (savingSelfPlay) {
    closeAfterSelfPlaySave = true;
    return;
  }
  if (gameClock) {
    if (!freezeGameClock()) {
      closeAfterSelfPlaySave = true;
      return;
    }
    clockVisible = false;
    await saveClockSnapshot().catch(console.warn);
  }
  if (window.parent !== window) notifyParent("close");
  else window.location.assign("https://lichess.org/");
});
const cancelResign = document.querySelector("#cancel-resign");
let resignTimer;
function resetResignConfirmation() {
  if (!resignTimer) return;
  clearTimeout(resignTimer);
  resignTimer = null;
  cancelResign.hidden = true;
  ui.resign.textContent = "Aufgeben";
}

cancelResign.onclick = resetResignConfirmation;
ui.resign.addEventListener("click", () => {
  if (!game || savingSelfPlay) return;
  if (!resignTimer) {
    cancelResign.hidden = false;
    ui.resign.textContent = "Aufgeben bestätigen";
    resignTimer = setTimeout(resetResignConfirmation, 3000);
    return;
  }
  resetResignConfirmation();
  if (selfPlay) void saveSelfPlayMove(null, "resign");
  else finishGame("loss", "Du hast aufgegeben", "resign");
});

if (selfPlay) initializeSelfPlay();
else {
  syncVariantSetup();
  initializeStyleControls();
  ui.start.disabled = true;
  void loadSettings().catch((error) => setEngineStatus(error instanceof Error ? error.message : String(error), true))
    .finally(() => { ui.start.disabled = false; });
}
