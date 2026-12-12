import { Chess, normalizeMove } from "chessops/chess";
import { makeSan } from "chessops/san";
import { parseUci } from "chessops/util";
import { Deployment, DEPLOYMENT_START_FEN } from "./deployment-chess.mjs";
import { createChess960Fen, positionFromFen, moveDestination, moveToUci, positionToFen } from "./maia-chess.mjs";

export const MAX_SELF_PLAY_GAMES = 100;
export const SELF_PLAY_SETTINGS = {
  taskPercent: { label: "Aufgabenanteil in der Abfolge", min: 0, max: 50, step: 1, initial: 10 },
  poolSize: { label: "Partien beim ersten Start", min: 2, max: MAX_SELF_PLAY_GAMES, step: 1, initial: 10 },
  maxGames: { label: "Maximale Spiele", min: 1, max: MAX_SELF_PLAY_GAMES, step: 1, initial: 90 },
  newGameEvery: { label: "Mindestabstand für Ersatzpartien in Zügen (0 = aus)", min: 0, max: 500, step: 1, initial: 20 },
  reviewEvery: { label: "Ein Rücksprung je so vielen Besuchen einer Partie", min: 1, max: 30, step: 1, initial: 3 },
  moveInterval: { label: "Erster Wiederholungsabstand in anderen Zügen", min: 1, max: 200, step: 1, initial: 6 },
  minuteInterval: { label: "Erster Wiederholungsabstand in Minuten", min: 1, max: 1440, step: 1, initial: 15 },
  growth: { label: "Faktor je Wiederholung", min: 1, max: 4, step: 0.1, initial: 1.7 },
  maxFactor: { label: "Höchster Faktor für den Wiederholungsabstand", min: 1, max: 100, step: 1, initial: 12 },
  sessionMinutes: { label: "Session-Zeit", min: 5, max: 60, step: 1, initial: 30 },
};

export function selfPlaySettings(values = {}) {
  const settings = Object.fromEntries(Object.entries(SELF_PLAY_SETTINGS).map(([key, { min, max, step, initial }]) => {
    const value = values?.[key];
    return [key, Number.isFinite(value) ? Math.max(min, Math.min(max, Number((Math.round(value / step) * step).toFixed(1)))) : initial];
  }));
  settings.sessionTimer = values?.sessionTimer === true;
  return settings;
}

export function loadSelfPlay(value) {
  if (value === undefined) return { version: 1, settings: selfPlaySettings(), step: 0, lastNewGameStep: 0, replacements: 0, games: [], tasks: [], taskScheduleProgress: 0, nextTaskIndex: 0, sessionStartedAt: null, active: null, lastResult: null };
  const nonnegative = n => Number.isSafeInteger(n) && n >= 0;
  const tasks = value.tasks ?? [];
  const settings = selfPlaySettings(value.settings);
  const validGame = value.active === null || (Array.isArray(value.games) && nonnegative(value.active?.gameId) && nonnegative(value.active?.nodeId) &&
    value.games[value.active.gameId - 1]?.nodes[value.active.nodeId]?.terminal === false &&
    value.games[value.active.gameId - 1].nodes[value.active.nodeId].excluded !== true);
  const validTask = Array.isArray(tasks) && value.active?.taskId !== undefined && nonnegative(value.active.taskId) && value.active.taskId > 0 &&
    nonnegative(value.active.startedAt) && tasks[value.active.taskId - 1]?.id === value.active.taskId &&
    (value.active.finishing === undefined || typeof value.active.finishing === "boolean");
  if (value?.version !== 1 || !nonnegative(value.step) ||
    (value.replacements !== undefined && !nonnegative(value.replacements)) ||
    (value.lastNewGameStep !== undefined && (!nonnegative(value.lastNewGameStep) || value.lastNewGameStep > value.step)) || !Array.isArray(value.games) ||
    (value.tasks !== undefined && (!Array.isArray(value.tasks) || !tasks.every((task, index) => task?.id === index + 1 &&
      typeof task.text === "string" && task.text.trim().length > 0 && task.text.length <= 500 &&
      Number.isSafeInteger(task.durationMs) && task.durationMs >= 1000 && task.durationMs <= 86_400_000))) ||
    (value.taskScheduleProgress !== undefined && !nonnegative(value.taskScheduleProgress)) ||
    (value.movesSinceTask !== undefined && !nonnegative(value.movesSinceTask)) ||
    (value.nextTaskIndex !== undefined && !nonnegative(value.nextTaskIndex)) ||
    (value.sessionStartedAt !== undefined && value.sessionStartedAt !== null && !nonnegative(value.sessionStartedAt)) ||
    !value.games.every((game, index) => game?.id === index + 1 &&
      (game.variant === undefined || game.variant === "standard" ||
        (["chess960", "deploymentchess"].includes(game.variant) && typeof game.fen === "string")) && nonnegative(game.turns) &&
      Number.isSafeInteger(game.lastStep) && Array.isArray(game.nodes) && game.nodes.length &&
      game.nodes.every((node, id) => node && nonnegative(node.reviews) && Number.isSafeInteger(node.lastStep) &&
        nonnegative(node.lastAt) && typeof node.terminal === "boolean" && (id === 0 ? node.parent === null && !node.terminal : nonnegative(node.parent) && node.parent < id &&
          typeof node.uci === "string" && (/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(node.uci) ||
            game.variant === "deploymentchess" && /^[KQRBNP]@[a-h][1-8]$/.test(node.uci))))) ||
    (!validGame && !validTask)) {
    throw new Error("Der Self-Play-Spielstand konnte nicht gelesen werden.");
  }
  return { ...value, replacements: value.replacements ?? value.games.filter(game => game.finished).length, tasks, taskScheduleProgress: value.taskScheduleProgress ?? (value.movesSinceTask ?? 0) * 10,
    nextTaskIndex: value.nextTaskIndex ?? 0, sessionStartedAt: value.sessionStartedAt ?? null,
    lastNewGameStep: value.lastNewGameStep ?? value.step, settings };
}

export function selfPlayGameCount(state) {
  return state.games.filter(game => !game.finished).length;
}

function createSelfPlayTask(id, text, durationMs, showBoard) {
  const taskText = typeof text === "string" ? text.trim() : "";
  if (!taskText || taskText.length > 500) throw new Error("Bitte eine Aufgabe mit höchstens 500 Zeichen eingeben.");
  if (!Number.isSafeInteger(durationMs) || durationMs < 1000 || durationMs > 86_400_000) {
    throw new Error("Der Timer muss zwischen 1 Sekunde und 24 Stunden liegen.");
  }
  const task = { id, text: taskText, durationMs };
  if (showBoard === true) task.showBoard = true;
  return task;
}

export function addSelfPlayTask(state, text, durationMs, showBoard = false) {
  const task = createSelfPlayTask(state.tasks.length + 1, text, durationMs, showBoard);
  if (!state.tasks.length) state.taskScheduleProgress = 0;
  state.tasks.push(task);
  return task;
}

export function editSelfPlayTask(state, { taskId, startedAt }, text, durationMs, showBoard, now) {
  const active = state.active;
  if (active?.taskId !== taskId || active.startedAt !== startedAt || active.finishing) return null;
  state.tasks[taskId - 1] = createSelfPlayTask(taskId, text, durationMs, showBoard);
  state.active = { taskId, startedAt: now };
  return state.active;
}

function addSelfPlayGame(state) {
  if (selfPlayGameCount(state) >= state.settings.maxGames) return null;
  const id = state.games.length + 1;
  const counts = { standard: 0, chess960: 0, deploymentchess: 0 };
  for (const game of state.games) {
    if (!game.finished) counts[game.variant ?? "standard"] += 1;
  }
  const variants = ["standard", "chess960", "deploymentchess"];
  const variant = variants.map((_, index) => variants[(index + id - 1) % variants.length])
    .reduce((first, next) => counts[next] < counts[first] ? next : first);
  const fen = variant === "chess960" ? createChess960Fen(Math.floor(Math.random() * 960)).fen :
    variant === "deploymentchess" ? DEPLOYMENT_START_FEN : undefined;
  state.games.push({ id, variant, ...(fen && { fen }), turns: 0, lastStep: -1, nodes: [createNode(null, null)] });
  return id;
}

function refillSelfPlay(state) {
  const { newGameEvery, maxGames } = state.settings;
  const retired = state.games.filter(game => game.finished).length;
  const replacements = state.replacements ?? 0;
  if (!newGameEvery || replacements >= retired || selfPlayGameCount(state) >= maxGames) return;
  if (selfPlayGameCount(state) && state.step - state.lastNewGameStep < newGameEvery) return;
  if (addSelfPlayGame(state) !== null) {
    state.replacements = replacements + 1;
    state.lastNewGameStep = state.step;
  }
}

function createNode(parent, uci, terminal = false) {
  return { parent, uci, terminal, lastStep: -1, lastAt: 0, reviews: 0 };
}

const phase = depth => depth < 20 ? 0 : depth < 60 ? 1 : 2;

export function chooseSelfPlayTurn(state, now) {
  const { settings, step } = state;
  const previousGameId = state.active?.gameId;
  const eligible = node => !node.terminal && !node.excluded;
  const candidates = state.games.flatMap(game => {
    if (game.finished || !game.nodes.some(eligible)) return [];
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
    let depth = 0;
    for (let id = next.id; id !== 0; id = game.nodes[id].parent) depth += 1;
    return [{ gameId: game.id, nodeId: next.id, lastStep: game.lastStep, depth }];
  });
  const priority = candidate => state.lastDepth === undefined ? 0 :
    Number(phase(candidate.depth) !== (phase(state.lastDepth) + 1) % 3) * 4 +
    Number(candidate.depth % 2 === state.lastDepth % 2) * 2 + Number(phase(candidate.depth) === phase(state.lastDepth));
  const counts = [0, 0, 0];
  for (const candidate of candidates) counts[phase(candidate.depth)] += 1;
  const quota = Math.ceil(settings.maxGames / 3);
  const advance = ({ depth }) => {
    const current = phase(depth);
    return current < 2 && counts[current] > quota && counts[current + 1] < quota ? depth : 0;
  };
  candidates.sort((a, b) => Number(a.gameId === previousGameId) - Number(b.gameId === previousGameId) ||
    priority(a) - priority(b) || advance(b) - advance(a) || a.lastStep - b.lastStep);
  const next = candidates[0];
  return next ? { gameId: next.gameId, nodeId: next.nodeId } : null;
}

export function startSelfPlay(state, settings, now, resume = false) {
  const nextSettings = selfPlaySettings(settings);
  if (nextSettings.newGameEvery !== state.settings.newGameEvery || nextSettings.maxGames !== state.settings.maxGames) {
    state.lastNewGameStep = state.step;
  }
  state.settings = nextSettings;
  if (!state.games.length) {
    while (state.games.length < Math.min(state.settings.poolSize, state.settings.maxGames)) addSelfPlayGame(state);
  }
  refillSelfPlay(state);
  if (resume && selfPlayGameCount(state) >= state.settings.maxGames && state.active?.gameId && !state.games[state.active.gameId - 1]?.turns) {
    const started = state.games.filter(game => game.turns > 0);
    state.active = chooseSelfPlayTurn({ ...state, games: started }, now) ?? state.active;
  }
  state.active ??= chooseSelfPlayTurn(state, now);
  return state.active;
}

export function selfPlayLine(game, nodeId) {
  if (!game?.nodes[nodeId]) throw new Error("Diese Self-Play-Stellung gibt es nicht mehr.");
  const path = [];
  for (let id = nodeId; id !== 0; id = game.nodes[id].parent) path.push(id);
  const position = game.variant === "deploymentchess" ? Deployment.fromFen(game.fen) :
    game.variant === "chess960" ? positionFromFen(game.fen) : Chess.default();
  let captures = { white: [], black: [] };
  const history = [{ nodeId: 0, position: position.clone(), lastMove: null, captures }];
  const moves = [];
  const repetition = new Map([[positionKey(position), 1]]);
  for (const id of path.reverse()) {
    const move = parseUci(game.nodes[id].uci);
    if (!move || !position.isLegal(move)) throw new Error("Der Self-Play-Partiebaum enthält einen ungültigen Zug.");
    moves.push({ san: makeSan(position, move) });
    const lastMove = { from: move.from, to: moveDestination(position, move) };
    const target = position.board.get(move.to);
    const captured = target && target.color !== position.turn ? target.role :
      !target && move.to === position.epSquare && position.board.getRole(move.from) === "pawn" ? "pawn" : null;
    if (captured) captures = { ...captures, [position.turn]: [...captures[position.turn], captured] };
    position.play(move);
    const key = positionKey(position);
    repetition.set(key, (repetition.get(key) ?? 0) + 1);
    history.push({ nodeId: id, position: position.clone(), lastMove, captures });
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
  if (node.excluded || line.ended || !parsed || !position.isLegal(parsed)) throw new Error("Dieser Self-Play-Zug ist nicht möglich.");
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
  if (outcome.ended) {
    const parents = new Set(game.nodes.slice(1).map(child => child.parent));
    game.finished = !game.nodes.some((tip, id) => !parents.has(id) && !tip.terminal && !tip.excluded);
  }
  state.lastDepth = line.moves.length;

  state.step += 1;
  node.lastStep = game.lastStep = state.step;
  node.lastAt = now;
  game.turns += 1;
  state.lastResult = outcome.ended ? { gameId, winner: outcome.winner ?? null, reason: outcome.endReason } : null;
  refillSelfPlay(state);
  state.active = chooseSelfPlayTurn(state, now);
  const taskPercent = state.settings.taskPercent;
  if (state.active && state.tasks.length && taskPercent > 0) {
    state.taskScheduleProgress += taskPercent;
  }
  if (state.active && state.tasks.length && taskPercent > 0 && state.taskScheduleProgress >= 100 - taskPercent) {
    const index = state.nextTaskIndex % state.tasks.length;
    state.active = { taskId: state.tasks[index].id, startedAt: now };
    state.nextTaskIndex = (index + 1) % state.tasks.length;
    state.taskScheduleProgress -= 100 - taskPercent;
  }
  return san;
}

export function finishSelfPlayTask(state, taskId, now) {
  if (state.active?.taskId !== taskId) return null;
  state.active = chooseSelfPlayTurn(state, now);
  return state.active;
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
  return game.nodes.flatMap((node, id) => node.parent === nodeId && !node.excluded ? [{ id, san: makeSan(position, parseUci(node.uci)) }] : []);
}
