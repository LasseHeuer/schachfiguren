// Called serially by the offscreen Self Play queue.
let worker;
let idleTimer;
function release() {
  worker?.terminate();
  worker = undefined;
}

function request(commands, accept) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(Error("Stockfish 19 antwortet nicht.")), 30000);
    function finish(error, result) {
      clearTimeout(timer);
      worker.onmessage = worker.onerror = null;
      if (error) reject(error);
      else resolve(result);
    }
    worker.onerror = event => finish(Error(event.message || "Stockfish 19 konnte nicht starten."));
    worker.onmessage = ({ data }) => {
      const result = accept(data);
      if (result) finish(null, result);
    };
    for (const command of commands) worker.postMessage(command);
  });
}

export async function standardScore(fen) {
  clearTimeout(idleTimer);
  try {
    if (!worker) {
      worker = new Worker(chrome.runtime.getURL("dist/stockfish19/stockfish-19-single.js"));
      let identified = false;
      await request(["uci"], line => {
        if (/^id name Stockfish 19\b/.test(line)) identified = true;
        return line === "uciok";
      });
      if (!identified) throw Error("Stockfish 19 wurde nicht erkannt.");
      await request(["isready"], line => line === "readyok");
    }
    let evaluation;
    await request(["position fen " + fen, "go nodes 5000"], line => {
      const match = line.match(/^info depth \d+ .*?\bscore (cp|mate) (-?\d+)/);
      if (match && !/\b(upperbound|lowerbound)\b/.test(line)) {
        evaluation = { unit: match[1], score: Number(match[2]) };
      }
      return line.startsWith("bestmove ");
    });
    if (!evaluation) throw Error("Stockfish 19 lieferte keine Bewertung.");
    idleTimer = setTimeout(release, 15000);
    return evaluation;
  } catch (error) {
    release();
    throw error;
  }
}
