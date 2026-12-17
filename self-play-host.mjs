import { quickScore } from "./deployment-host.mjs";
import { statistics } from "./self-play-db.mjs";
import { playedMoves } from "./self-play-days.mjs";
import { analyzePlayed, finishedGame } from "./self-play-analysis.mjs";

import { standardScore } from "./stockfish19.mjs";

function current(record) {
  return record.variant !== "standard" || record.engine === "Stockfish 19";
}

let pending = Promise.resolve();
async function processGame(game) {
  const record = finishedGame(game);
  const events = playedMoves(game);
  if (!events.length) return;
  record.key = "moves:" + events[0].at + ":" + game.id;
  const saved = await statistics("get", record.key);
  if (saved?.moves?.length >= events.length && current(saved)) return;
  try {
    const result = await analyzePlayed(game, events, record.variant === "standard" ? standardScore : quickScore, saved);
    await statistics("put", { ...record, ...result });
  } catch (error) {
    await statistics("put", { ...record, ...saved, error: error.message });
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== "self-play-analysis" || sender.url !== chrome.runtime.getURL("background.js")) return;
  for (const game of message.games) {
    pending = pending.then(() => processGame(game)).catch(console.error);
  }
  respond(true);
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== "self-play-read" || sender.url !== chrome.runtime.getURL("background.js")) return;
  statistics("getAll").then(records => respond({ records: records.filter(row => current(row) && row.key.startsWith("moves:")).map(({ scores, ...row }) => row) }), error => respond({ error: error.message }));
  return true;
});
