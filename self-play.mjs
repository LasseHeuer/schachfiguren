import { createGameClock, validGameClock } from "./self-play-clock.mjs";
import { POLICY_SETTINGS, boardPriority, boardProbabilities, boardSpacing, preferOldestBranch, reviewPriority, reviewSpacing } from "./self-play-policy.mjs";
import { selfPlayFeedback } from "./self-play-feedback.mjs";
import { playedMoves } from "./self-play-days.mjs";
import { Chess, normalizeMove } from "chessops/chess";
import { makeSan } from "chessops/san";
import { parseUci } from "chessops/util";
import { Deployment, DEPLOYMENT_START_FEN } from "./deployment-chess.mjs";
import { createChess960Fen, positionFromFen, boardMoveDestination, moveToUci, positionToFen } from "./maia-chess.mjs";

export const MAX_SELF_PLAY_GAMES = 100;
export const SELF_PLAY_SETTINGS = {
  taskPercent: { label: "Aufgabenanteil in der Abfolge", min: 0, max: 50, step: 1, initial: 10 },
  poolSize: { label: "Partien beim ersten Start", min: 2, max: MAX_SELF_PLAY_GAMES, step: 1, initial: 10 },
  maxGames: { label: "Maximale Spiele", min: 1, max: MAX_SELF_PLAY_GAMES, step: 1, initial: 90 },
  newGameEvery: { label: "Mindestabstand für Ersatzpartien in Zügen (0 = aus)", min: 0, max: 500, step: 1, initial: 20 },
  reviewPercent: { label: "Anteil der Züge für frühere Entscheidungen", min: 0, max: 40, step: 1, initial: 15 },
  ...POLICY_SETTINGS,
  // Retain original configuration values for existing saves and exports.
  reviewEvery: { label: "Ein Rücksprung je so vielen abgeschlossenen Partien", min: 1, max: 30, step: 1, initial: 3 },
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
    (value.reviewProgress !== undefined && (!nonnegative(value.reviewProgress) || value.reviewProgress > 99)) ||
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
      (game.clock === undefined || validGameClock(game.clock)) &&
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

// Called under the same cross-tab lock for all writes. A move changes the
// active tree and scheduling fields, never an existing inactive tree. Copy
// only that tree, so a failed save cannot mutate the displayed game.
export async function readSelfPlayUpdate(storage, key, cached, revision) {
  const index = cached?.active?.gameId - 1;
  if (revision && cached?.games[index]) {
    const token = key + "Revision";
    if ((await storage.get(token))[token] === revision) {
      const games = cached.games.slice();
      games[index] = structuredClone(games[index]);
      return { ...cached, games };
    }
  }
  return loadSelfPlay((await storage.get(key))[key]);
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
  state.games.push({ id, awaitingVariant: true, turns: 0, lastStep: -1, nodes: [createNode(null, null)] });
  return id;
}

export function selectSelfPlayVariant(state, gameId, variant, timeControl = null) {
  const game = state.games[gameId - 1];
  if (!game?.awaitingVariant || game.finished || game.turns || game.nodes.length !== 1 ||
      state.active?.gameId !== gameId || state.active.nodeId !== 0 ||
      !["standard", "chess960", "deploymentchess"].includes(variant)) return null;
  if (timeControl) game.clock = createGameClock(timeControl);
  if (variant === "chess960") game.fen = createChess960Fen(Math.floor(Math.random() * 960)).fen;
  if (variant === "deploymentchess") game.fen = DEPLOYMENT_START_FEN;
  game.variant = variant;
  delete game.awaitingVariant;
  return state.active;
}

export function replacementDelay({ maxGames, newGameEvery }, active, elapsed) {
  if (!newGameEvery || active >= maxGames) return null;
  return active ? Math.max(0, newGameEvery - elapsed) : 0;
}

function refillSelfPlay(state) {
  const retired = state.games.filter(game => game.finished).length;
  const replacements = state.replacements ?? 0;
  if (replacements >= retired || replacementDelay(state.settings, state.games.length - retired,
      state.step - state.lastNewGameStep) !== 0) return;
  if (addSelfPlayGame(state) !== null) {
    state.replacements = replacements + 1;
    state.lastNewGameStep = state.step;
  }
}

function createNode(parent, uci, terminal = false) {
  return { parent, uci, terminal, lastStep: -1, lastAt: 0, reviews: 0 };
}

// Choose among live leaves. A side line gets another turn even when it is
// much shorter than the main line. Node ids alone do not describe ply depth.
function frontier(game, settings) {
  const { nodes } = game;
  if (nodes.every((node, id) => !id || node.parent === id - 1)) {
    const nodeId = nodes.length - 1, node = nodes[nodeId];
    if (node.terminal || node.excluded) return null;
    const placements = game.variant === "deploymentchess"
      ? nodes.reduce((n, item) => n + Number(item.uci?.includes("@") ?? false), 0) : 0;
    return { nodeId, depth: nodeId, placements };
  }
  const depths = new Uint32Array(nodes.length);
  const placements = new Uint32Array(nodes.length);
  const parents = new Uint8Array(nodes.length);
  for (let id = 1; id < nodes.length; id++) {
    const { parent, uci } = nodes[id];
    depths[id] = depths[parent] + 1;
    placements[id] = placements[parent] + Number(uci?.includes("@") ?? false);
    parents[parent] = 1;
  }
  const explore = preferOldestBranch(game.turns, settings.oldestBranchPercent);
  let tip = null;
  for (const [id, node] of nodes.entries()) {
    if (node.terminal || node.excluded || parents[id]) continue;
    const priority = explore ? -nodes[node.parent].lastStep : depths[id] - placements[id];
    // Sibling leaves share their parent's timestamp. The earlier node was
    // created first, while a depth tie still favors the newest continuation.
    if (!tip || priority > tip.priority || (!explore && priority === tip.priority)) {
      tip = { nodeId: id, depth: depths[id], placements: placements[id], priority };
    }
  }
  return tip;
}

// Aim for the requested fraction of decisions, carrying rounding forward.
// At most one review can wait for an eligible position. No catch-up bursts.
export function reviewBudget(progress, percent, reviewed) {
  return percent ? Math.min(99, Math.max(0, progress + percent - (reviewed ? 100 : 0))) : 0;
}

function dueReview({ game, score }, state, now, accuracy) {
  if (game.awaitingVariant || game.nodes.length < 3) return null;
  const { nodes } = game;
  const children = new Uint32Array(nodes.length);
  const depth = new Uint32Array(nodes.length);
  const captures = new Uint8Array(nodes.length);
  for (let id = 1; id < nodes.length; id++) {
    const { parent, excluded, terminal, uci, capturesCount } = nodes[id];
    depth[id] = depth[parent] + Number(!uci?.includes("@"));
    if (excluded || terminal) continue;
    children[parent]++;
    if (capturesCount > (nodes[parent].capturesCount ?? 0)) captures[parent] = 1;
  }
  let best = null;
  for (let id = 1; id < nodes.length; id++) {
    const node = nodes[id];
    if (!children[id] || node.excluded || node.terminal || node.lastStep < 0 || !depth[id]) continue;
    const quality = accuracy(game, id);
    const difficulty = quality === undefined ? 0 : Math.max(0, Math.min(1, 1 - quality / 100));
    // Avoid drilling routine opening moves. A large measured loss is useful
    // even there. Increase the wait after successful repetitions.
    if (depth[id] < 6 && difficulty < 0.4) continue;
    const spacing = reviewSpacing(state.settings, node.reviews, difficulty);
    const due = Math.max((state.step - node.lastStep) / state.settings.reviewMoves,
      (now - node.lastAt) / (60000 * state.settings.reviewMinutes)) / spacing;
    if (due < 1) continue;
    const priority = reviewPriority(state.settings, {
      difficulty, children: children[id], capture: captures[id], due, reviews: node.reviews, score
    });
    if (!best || priority >= best.priority) best = { gameId: game.id, nodeId: id, priority };
  }
  return best;
}

export function chooseSelfPlayTurn(state, now, accuracy = selfPlayFeedback.accuracy, random = Math.random) {
  const { step, settings } = state;
  const candidates = [];
  for (const game of state.games) {
    if (game.finished) continue;
    const tip = frontier(game, settings);
    if (!tip) continue;
    const age = step - game.lastStep;
    const depth = tip.depth - tip.placements;
    const endgame = game.nodes[tip.nodeId].capturesCount >= 20;
    const color = tip.depth % 2 !== state.lastDepth % 2 ? 1 : 0;
    const score = boardPriority(settings, { age, step, turns: game.turns, depth, endgame, color });
    candidates.push({ game, nodeId: tip.nodeId, age, score });
  }
  if (!candidates.length) return null;
  const spacing = boardSpacing(settings, candidates.length);
  const others = candidates.filter(({ game }) => game.id !== state.active?.gameId);
  const spaced = others.filter(({ game, age }) => game.lastStep < 0 || age >= spacing);
  const pool = spaced.length ? spaced : others.length ? others : candidates;
  let next = pool[0], review;
  for (const candidate of pool) {
    if (candidate.score > next.score) next = candidate;
    if ((state.reviewProgress ?? 0) + state.settings.reviewPercent >= 100) {
      const due = dueReview(candidate, state, now, accuracy);
      if (due && (!review || due.priority > review.priority)) review = due;
    }
  }
  if (review) return { gameId: review.gameId, nodeId: review.nodeId };
  if (settings.temperature && pool.length > 1) {
    const probabilities = boardProbabilities(pool.map(item => item.score), settings.temperature);
    let draw = random();
    for (let i = 0; i < pool.length; i++) {
      draw -= probabilities[i];
      if (draw < 0) {
        next = pool[i];
        break;
      }
    }
  }
  return { gameId: next.game.id, nodeId: next.nodeId };
}

export function startSelfPlay(state, settings, now) {
  const nextSettings = selfPlaySettings(settings);
  if (nextSettings.taskPercent !== state.settings.taskPercent) state.taskScheduleProgress = 0;
  if (nextSettings.reviewPercent !== state.settings.reviewPercent) state.reviewProgress = 0;
  state.settings = nextSettings;
  // A pending review, task, variant picker or manual branch is a real turn.
  // Never advance the saved position or add a replacement on reopening it.
  if (state.active) return state.active;
  if (!state.games.length) {
    while (state.games.length < Math.min(state.settings.poolSize, state.settings.maxGames)) addSelfPlayGame(state);
  }
  refillSelfPlay(state);
  state.active ??= chooseSelfPlayTurn(state, now);
  return state.active;
}

// The storage API returns fresh objects. Match the entire ancestry (including
// UCI, variant and start position) before reusing a displayed line across reads.
export function createSelfPlayLineReader() {
  const recent = new Map();
  return (game, nodeId) => {
    const saved = recent.get(game.id);
    const last = saved?.line.history.at(-1).nodeId;
    let prefix;
    if (saved && saved.fen === game.fen && saved.variant === game.variant && !game.awaitingVariant &&
        (nodeId === last || game.nodes[nodeId]?.parent === last) &&
        saved.line.history.every(({ nodeId: id }, i, history) => game.nodes[id] && (!i ||
          (game.nodes[id].parent === history[i - 1].nodeId && game.nodes[id].uci === saved.path[i])))) {
      if (nodeId === last) return saved.line;
      prefix = saved.line;
    }
    const line = buildLine(game, nodeId, prefix);
    recent.delete(game.id);
    recent.set(game.id, { line, fen: game.fen, variant: game.variant, path: line.history.map(entry => game.nodes[entry.nodeId].uci) });
    if (recent.size > 24) recent.delete(recent.keys().next().value);
    return line;
  };
}

export function selfPlayLine(game, nodeId) {
  return buildLine(game, nodeId);
}

function buildLine(game, nodeId, prefix) {
  if (game?.awaitingVariant) throw new Error("Bitte zuerst eine Schachvariante ausw\u00e4hlen.");
  if (!game?.nodes[nodeId]) throw new Error("Diese Self-Play-Stellung gibt es nicht mehr.");
  const path = [];
  const base = prefix?.history.at(-1);
  for (let id = nodeId; id !== (base?.nodeId ?? 0); id = game.nodes[id].parent) path.push(id);
  const position = base ? base.position.clone() : game.variant === "deploymentchess" ? Deployment.fromFen(game.fen) :
    game.variant === "chess960" ? positionFromFen(game.fen) : Chess.default();
  let captures = base?.captures ?? { white: [], black: [] };
  const history = prefix ? prefix.history.slice() : [{ nodeId: 0, position: position.clone(), lastMove: null, captures }];
  const moves = prefix ? prefix.moves.slice() : [];
  const repetition = new Map(prefix?.repetition ?? [[positionKey(position), 1]]);
  for (const id of path.reverse()) {
    const move = parseUci(game.nodes[id].uci);
    if (!move || !position.isLegal(move)) throw new Error("Der Self-Play-Partiebaum enthält einen ungültigen Zug.");
    moves.push({ san: makeSan(position, move) });
    const lastMove = { from: move.from, to: boardMoveDestination(position, move, game.variant) };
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

export function playSelfPlayMove(state, gameId, nodeId, uci, now, readLine = selfPlayLine) {
  if (state.active?.gameId !== gameId) throw new Error("Die aktive Self-Play-Partie hat sich geändert.");
  const game = state.games[gameId - 1];
  const node = game.nodes[nodeId];
  const line = readLine(game, nodeId);
  const position = line.history.at(-1).position.clone();
  const parsed = parseUci(uci);
  if (node.excluded || line.ended || !parsed || !position.isLegal(parsed)) throw new Error("Dieser Self-Play-Zug ist nicht möglich.");
  const move = normalizeMove(position, parsed);
  const canonical = moveToUci(move);
  const san = makeSan(position, move);
  if (game.clock) {
    if (!game.clock[position.turn]) return timeoutSelfPlayGame(state, gameId, nodeId, now);
    game.clock[position.turn] += game.clock.incrementMs;
  }
  const piecesBefore = position.board.occupied.size();
  position.play(move);
  const key = positionKey(position);
  const repetition = new Map(line.repetition);
  repetition.set(key, (repetition.get(key) ?? 0) + 1);
  const outcome = selfPlayOutcome(position, repetition);
  game.played ??= playedMoves(game);
  const continuations = game.nodes.filter(child => child.parent === nodeId);
  if (continuations.length) node.reviews += 1;
  let child = continuations.find(item => item.uci === canonical);
  if (!child) {
    child = createNode(nodeId, canonical, outcome.ended);
    game.nodes.push(child);
  }
  // Counting captures also works while deployment pieces are still in hand.
  const captures = line.history.at(-1).captures;
  child.capturesCount = captures.white.length + captures.black.length +
    Number(position.board.occupied.size() < piecesBefore);
  game.played.push({ nodeId: game.nodes.indexOf(child), at: now });
  advanceSelfPlay(state, game, node, line.moves.length, outcome, now, child, continuations.length > 0);
  return san;
}

export function timeoutSelfPlayGame(state, gameId, nodeId, now) {
  return finishWithoutMove(state, gameId, nodeId, now, "outoftime");
}

export function resignSelfPlayGame(state, gameId, nodeId, now) {
  return finishWithoutMove(state, gameId, nodeId, now, "resign");
}

export function drawSelfPlayGame(state, gameId, nodeId, now) {
  return finishWithoutMove(state, gameId, nodeId, now, "draw");
}

function finishWithoutMove(state, gameId, nodeId, now, endReason) {
  const game = state.games[gameId - 1];
  const node = game?.nodes[nodeId];
  if (!node || game.finished || node.terminal || node.excluded || state.active?.gameId !== gameId) {
    throw new Error("Diese Partie ist nicht mehr aktiv.");
  }
  const line = selfPlayLine(game, nodeId);
  const position = line.history.at(-1).position;
  let winner = endReason === "draw" ? null : position.turn === "white" ? "black" : "white";
  if (endReason === "outoftime") {
    if (game.clock?.[position.turn] !== 0) throw new Error("Die Bedenkzeit ist noch nicht abgelaufen.");
    if (position.hasInsufficientMaterial(winner)) winner = null;
  }
  game.played ??= playedMoves(game);
  advanceSelfPlay(state, game, node, line.moves.length, { ended: true, winner, endReason }, now);
  return true;
}

export function nextTaskSlot(progress, percent) {
  const due = percent > 0 && progress + percent >= 100 - percent;
  return { due, progress: progress + percent - (due ? 100 - percent : 0) };
}

function advanceSelfPlay(state, game, node, depth, outcome, now, finalNode = node, reviewed = false) {
  const gameId = game.id;
  state.reviewPending = false;
  if (outcome.ended) {
    game.finished = true;
    game.finishedAt = now;
    game.finalNode = game.nodes.indexOf(finalNode);
  }
  state.reviewProgress = reviewBudget(state.reviewProgress ?? 0, state.settings.reviewPercent, reviewed);
  state.lastDepth = depth;

  state.step += 1;
  node.lastStep = game.lastStep = state.step;
  node.lastAt = now;
  game.turns += 1;
  state.lastResult = outcome.ended ? { gameId, winner: outcome.winner ?? null, reason: outcome.endReason } : null;
  refillSelfPlay(state);
  state.active = chooseSelfPlayTurn(state, now);
  if (state.active && state.tasks.length && state.settings.taskPercent) {
    const slot = nextTaskSlot(state.taskScheduleProgress, state.settings.taskPercent);
    state.taskScheduleProgress = slot.progress;
    if (!slot.due) return;
    const index = state.nextTaskIndex % state.tasks.length;
    state.active = { taskId: state.tasks[index].id, startedAt: now };
    state.nextTaskIndex = (index + 1) % state.tasks.length;
  }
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
  state.reviewPending = false;
  state.active = chooseSelfPlayTurn(state, now);
  return true;
}

export function selfPlayContinuations(game, nodeId, position) {
  return game.nodes.flatMap((node, id) => node.parent === nodeId && !node.excluded ? [{ id, san: makeSan(position, parseUci(node.uci)) }] : []);
}
