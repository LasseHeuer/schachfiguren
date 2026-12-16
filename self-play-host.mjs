import { quickScore } from "./deployment-host.mjs";
import { statistics } from "./self-play-db.mjs";
import { analyzeGame, finishedGame } from "./self-play-analysis.mjs";

import { standardScore } from "./stockfish19.mjs";

function current(record) {
  return record.variant !== "standard" || record.engine === "Stockfish 19";
}

let pending = Promise.resolve();
async function processGame(game) {
  const record = finishedGame(game);
  const saved = await statistics("get", record.key);
  if (saved?.white && current(saved)) return;
  try {
    await statistics("put", await analyzeGame(game, record.variant === "standard" ? standardScore : quickScore));
  } catch (error) {
    await statistics("put", { ...record, error: error.message });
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
  statistics("getAll").then(records => respond({ records: records.filter(current) }), error => respond({ error: error.message }));
  return true;
});
