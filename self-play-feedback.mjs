import { statistics } from "./self-play-db.mjs";
import { playedMoves } from "./self-play-days.mjs";

// The local analysis worker writes one record per game. Keep only the latest
// evaluated decision per parent in memory. Never attach analysis to a save.
export function createSelfPlayFeedback(read = key => statistics("get", key)) {
  const games = new Map();
  async function refresh(game) {
    if (game.finished) {
      games.delete(game.id);
      return;
    }
    const events = playedMoves(game);
    if (!events.length) return;
    const variant = game.variant ?? "standard";
    const key = "moves:" + events[0].at + ":" + game.id;
    const cached = games.get(game.id);
    if (cached?.key === key && cached.length >= events.length) return;
    const row = await read(key);
    if (!row?.moves?.length || row.id !== game.id || row.variant !== variant ||
        (variant === "standard" && row.engine !== "Stockfish 19")) return;
    const decisions = new Map();
    for (const [i, move] of row.moves.entries()) {
      if (!events[i] || events[i].nodeId !== move.nodeId || events[i].at !== move.at) return;
      const child = game.nodes[move.nodeId];
      if (child && Number.isFinite(move.accuracy)) {
        decisions.set(child.parent, { at: move.at, accuracy: move.accuracy });
      }
    }
    games.set(game.id, { key, length: row.moves.length, decisions });
  }
  function accuracy(game, id) {
    const decision = games.get(game.id)?.decisions.get(id);
    return decision && decision.at === game.nodes[id].lastAt ? decision.accuracy : undefined;
  }
  return { refresh, accuracy };
}

export const selfPlayFeedback = /* @__PURE__ */ createSelfPlayFeedback();
