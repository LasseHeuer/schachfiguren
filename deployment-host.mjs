import { createDeploymentEngine } from "./deployment-engine.mjs";

let engine;
let queue = Promise.resolve();

async function search({ fen, history, elo, analyze, deep, noCheckDrops, quickVariant }) {
  if (!engine) {
    const config = await fetch("deploymentchess.ini");
    const next = createDeploymentEngine(await Stockfish(), await config.text());
    await next.initialize();
    engine = next;
  }
  return analyze ? { analysis: await engine.analyze(fen, history, deep === true, noCheckDrops === true, quickVariant) } : { move: await engine.bestMove(fen, history, elo, noCheckDrops === true) };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== "deployment-host" || sender.url !== chrome.runtime.getURL("background.js")) return;
  queue = queue.then(() => search(message)).then(respond, error => respond({ error: error.message }));
  return true;
});

export function quickScore(fen, quickVariant) {
  const result = queue.then(() => search({ fen, history: [], analyze: true, quickVariant }));
  queue = result.catch(() => {});
  return result.then(response => response.analysis);
}
