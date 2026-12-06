import { Chess, normalizeMove } from "chessops/chess";
import { makeSan } from "chessops/san";
import { parseUci } from "chessops/util";
import { moveDestination, moveToUci, positionToFen } from "./maia-chess.mjs";

export const MAX_SELF_PLAY_GAMES = 100;
export const SELF_PLAY_SETTINGS = {
  poolSize: { label: "Partien beim ersten Start", min: 2, max: MAX_SELF_PLAY_GAMES, step: 1, initial: 10 },
  newGameEvery: { label: "Neue Partie alle so vielen Züge (0 = aus)", min: 0, max: 500, step: 1, initial: 20 },
  reviewEvery: { label: "Ein Rücksprung je so vielen Besuchen einer Partie", min: 1, max: 30, step: 1, initial: 3 },
  moveInterval: { label: "Erster Wiederholungsabstand in anderen Zügen", min: 1, max: 200, step: 1, initial: 6 },
  minuteInterval: { label: "Erster Wiederholungsabstand in Minuten", min: 1, max: 1440, step: 1, initial: 15 },
  growth: { label: "Faktor je Wiederholung", min: 1, max: 4, step: 0.1, initial: 1.7 },
  maxFactor: { label: "Höchster Faktor für den Wiederholungsabstand", min: 1, max: 100, step: 1, initial: 12 },
};

export function selfPlaySettings(values = {}) {
  return Object.fromEntries(Object.entries(SELF_PLAY_SETTINGS).map(([key, { min, max, step, initial }]) => {
    const value = values?.[key];
    return [key, Number.isFinite(value) ? Math.max(min, Math.min(max, Number((Math.round(value / step) * step).toFixed(1)))) : initial];
  }));
}

export function loadSelfPlay(value) {
  if (value === undefined) return { version: 1, settings: selfPlaySettings(), step: 0, lastNewGameStep: 0, games: [], active: null, lastResult: null };
  const nonnegative = n => Number.isSafeInteger(n) && n >= 0;
  if (value?.version !== 1 || !nonnegative(value.step) ||
    (value.lastNewGameStep !== undefined && (!nonnegative(value.lastNewGameStep) || value.lastNewGameStep > value.step)) || !Array.isArray(value.games) ||
    !value.games.every((game, index) => game?.id === index + 1 && nonnegative(game.turns) &&
      Number.isSafeInteger(game.lastStep) && Array.isArray(game.nodes) && game.nodes.length &&
      game.nodes.every((node, id) => node && nonnegative(node.reviews) && Number.isSafeInteger(node.lastStep) &&
        nonnegative(node.lastAt) && typeof node.terminal === "boolean" && (id === 0 ? node.parent === null && !node.terminal : nonnegative(node.parent) && node.parent < id &&
          typeof node.uci === "string" && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(node.uci)))) ||
    (value.active !== null && (!nonnegative(value.active?.gameId) || !nonnegative(value.active?.nodeId) ||
      value.games[value.active.gameId - 1]?.nodes[value.active.nodeId]?.terminal !== false ||
      value.games[value.active.gameId - 1].nodes[value.active.nodeId].excluded === true))) {
    throw new Error("Der Self-Play-Spielstand konnte nicht gelesen werden.");
  }
  return { ...value, lastNewGameStep: value.lastNewGameStep ?? value.step, settings: selfPlaySettings(value.settings) };
}

function addSelfPlayGame(state) {
  if (state.games.length >= MAX_SELF_PLAY_GAMES) return null;
  const id = state.games.length + 1;
  state.games.push({ id, turns: 0, lastStep: -1, nodes: [createNode(null, null)] });
  return id;
}

function createNode(parent, uci, terminal = false) {
  return { parent, uci, terminal, lastStep: -1, lastAt: 0, reviews: 0 };
}

export function chooseSelfPlayTurn(state, now) {
  const { settings, step } = state;
  const eligible = node => !node.terminal && !node.excluded;
  const game = state.games.reduce((oldest, candidate) =>
    (!oldest || candidate.lastStep < oldest.lastStep) && candidate.nodes.some(eligible) ? candidate : oldest, null);
  if (!game) return null;
  const parents = new Set(game.nodes.slice(1).map(node => node.parent));
  const playable = game.nodes.map((node, id) => ({ node, id })).filter(({ node }) => eligible(node));
  const oldestFirst = (a, b) => a.node.lastStep - b.node.lastStep || a.id - b.id;
  const tips = playable.filter(({ id }) => !parents.has(id)).sort(oldestFirst);
  const earlier = playable.filter(({ id }) => parents.has(id)).sort(oldestFirst);
  const due = earlier.find(({ node }) => {
    const factor = Math.min(settings.maxFactor, settings.growth ** node.reviews);
    return step - node.lastStep >= settings.moveInterval * factor || now - node.lastAt >= settings.minuteInterval * 60_000 * factor;
  });
  const next = (game.turns % settings.reviewEvery === 0 ? due : null) ?? tips[0] ?? due ?? earlier[0];
  return { gameId: game.id, nodeId: next.id };
}

export function startSelfPlay(state, settings, now, addGame = false) {
  const nextSettings = selfPlaySettings(settings);
  if (nextSettings.newGameEvery !== state.settings.newGameEvery) state.lastNewGameStep = state.step;
  state.settings = nextSettings;
  if (!state.games.length) {
    while (state.games.length < state.settings.poolSize) addSelfPlayGame(state);
  }
  const gameId = addGame ? addSelfPlayGame(state) : null;
  if (gameId !== null) {
    state.lastNewGameStep = state.step;
    state.active = { gameId, nodeId: 0 };
  }
  state.active ??= chooseSelfPlayTurn(state, now);
  return state.active;
}

export function selfPlayLine(game, nodeId) {
  if (!game?.nodes[nodeId]) throw new Error("Diese Self-Play-Stellung gibt es nicht mehr.");
  const path = [];
  for (let id = nodeId; id !== 0; id = game.nodes[id].parent) path.push(id);
  const position = Chess.default();
  const history = [{ nodeId: 0, position: position.clone(), lastMove: null }];
  const moves = [];
  const repetition = new Map([[positionKey(position), 1]]);
  for (const id of path.reverse()) {
    const move = parseUci(game.nodes[id].uci);
    if (!move || !position.isLegal(move)) throw new Error("Der Self-Play-Partiebaum enthält einen ungültigen Zug.");
    moves.push({ san: makeSan(position, move) });
    const lastMove = { from: move.from, to: moveDestination(position, move) };
    position.play(move);
    const key = positionKey(position);
    repetition.set(key, (repetition.get(key) ?? 0) + 1);
    history.push({ nodeId: id, position: position.clone(), lastMove });
  }
  return { history, moves, ...selfPlayOutcome(position, repetition), repetition };
}

function positionKey(position) {
  return positionToFen(position).split(" ").slice(0, 4).join(" ");
}

function selfPlayOutcome(position, repetition) {
  const outcome = position.outcome();
  if (outcome) return { ended: true, winner: outcome.winner, endReason: position.isCheckmate() ? "mate" : position.isStalemate() ? "stalemate" : "draw" };
  if (position.halfmoves >= 100 || repetition.get(positionKey(position)) >= 3) return { ended: true, endReason: "draw" };
  return { ended: false };
}

export function playSelfPlayMove(state, gameId, nodeId, uci, now) {
  if (state.active?.gameId !== gameId) throw new Error("Die aktive Self-Play-Partie hat sich geändert.");
  const game = state.games[gameId - 1];
  const node = game.nodes[nodeId];
  const line = selfPlayLine(game, nodeId);
  const position = line.history.at(-1).position;
  const parsed = parseUci(uci);
  if (line.ended || !parsed || !position.isLegal(parsed)) throw new Error("Dieser Self-Play-Zug ist nicht möglich.");
  const move = normalizeMove(position, parsed);
  const canonical = moveToUci(move);
  const san = makeSan(position, move);
  position.play(move);
  const key = positionKey(position);
  line.repetition.set(key, (line.repetition.get(key) ?? 0) + 1);
  const outcome = selfPlayOutcome(position, line.repetition);
  const continuations = game.nodes.filter(child => child.parent === nodeId);
  if (continuations.length) node.reviews += 1;
  if (!continuations.some(child => child.uci === canonical)) game.nodes.push(createNode(nodeId, canonical, outcome.ended));

  state.step += 1;
  node.lastStep = game.lastStep = state.step;
  node.lastAt = now;
  game.turns += 1;
  state.lastResult = outcome.ended ? { gameId, winner: outcome.winner ?? null, reason: outcome.endReason } : null;
  const { newGameEvery } = state.settings;
  const newGameId = newGameEvery && state.step - state.lastNewGameStep >= newGameEvery ? addSelfPlayGame(state) : null;
  if (newGameId !== null) state.lastNewGameStep = state.step;
  state.active = newGameId === null ? chooseSelfPlayTurn(state, now) : { gameId: newGameId, nodeId: 0 };
  return san;
}

export function removeSelfPlayPosition(state, gameId, nodeId, now) {
  if (state.active?.gameId !== gameId) throw new Error("Die aktive Self-Play-Partie hat sich geändert.");
  const node = state.games[gameId - 1].nodes[nodeId];
  if (!node || node.terminal || node.excluded) throw new Error("Diese Stellung ist nicht mehr im Fundus.");
  node.excluded = true;
  state.active = chooseSelfPlayTurn(state, now);
  return true;
}

export function selfPlayContinuations(game, nodeId, position) {
  return game.nodes.flatMap((node, id) => node.parent === nodeId ? [{ id, san: makeSan(position, parseUci(node.uci)) }] : []);
}
