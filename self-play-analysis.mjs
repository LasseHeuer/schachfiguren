import { selfPlayLine } from "./self-play.mjs";
import { positionToFen } from "./maia-chess.mjs";
import { makeReview } from "./bot-analysis-review.mjs";

export function finishedGame(game) {
  // Older saves timestamp the position from which the last action was taken.
  const last = game.nodes.findIndex(node => node.lastStep === game.lastStep);
  const terminal = game.nodes.findIndex(node => node.terminal && node.parent === last);
  const finalNode = game.finalNode ?? (terminal >= 0 ? terminal : last);
  const date = game.finishedAt ?? game.nodes[last]?.lastAt;
  const engine = (game.variant ?? "standard") === "standard" ? "Stockfish 19" : "Fairy-Stockfish";
  return { engine, key: date + ":" + game.id, date, id: game.id, finalNode, variant: game.variant ?? "standard" };
}

export async function analyzeGame(game, search, target) {
  const record = finishedGame(game);
  const line = selfPlayLine(game, target ?? record.finalNode);
  const nodes = line.history.map(({ position, nodeId }, ply) => ({
    ply, fen: positionToFen(position), uci: game.nodes[nodeId].uci, san: line.moves[ply - 1]?.san,
  }));
  const evaluations = [];
  for (const node of nodes) {
    if (node === nodes.at(-1) && line.ended) {
      evaluations.push({ cp: !line.winner ? 0 : line.winner === "white" ? 1000 : -1000 });
      break;
    }
    const { score, unit } = await search(node.fen, record.variant);
    if (!Number.isFinite(score)) throw Error("Keine Bewertung erhalten");
    evaluations.push({ [unit]: node.ply % 2 ? -score : score });
  }
  const { white, black } = makeReview(nodes, evaluations, record.engine, false, record.key,
    { includeMoves: true }).analysis;
  return { ...record, white, black, san: line.moves.map(move => move.san) };
}

export async function analyzePlayed(game, events, search, saved) {
  const scores = saved?.scores ?? {};
  const moves = saved?.moves?.slice() ?? [];
  const cached = async (fen, variant) => scores[fen] ??= await search(fen, variant);
  for (const { nodeId, at } of events.slice(moves.length)) {
    const row = await analyzeGame(game, cached, nodeId);
    const color = row.san.length % 2 ? "white" : "black";
    moves.push({ ...row[color].moves.at(-1), color, at, nodeId, san: row.san.at(-1) });
  }
  return { scores, moves };
}
