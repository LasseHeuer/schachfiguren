export const DEPLOYMENT_ELO = { min: 500, max: 2850, step: 25, initial: 1350 };

export function createDeploymentEngine(engine, config) {
  engine.FS.writeFile("/deploymentchess.ini", config);
  let activeVariant;

  function variantCommands(noCheckDrops, mode = "deploymentchess") {
    const variant = mode !== "deploymentchess" ? mode : noCheckDrops ? "deploymentnocheck" : "deploymentchess";
    if (variant === activeVariant) return [];
    activeVariant = variant;
    return ["setoption name UCI_Variant value " + (variant === "standard" || variant === "chess960" ? "chess" : variant),
        "setoption name UCI_Chess960 value " + (variant === "chess960")];
  }

  function request(commands, match, timeout = 10000) {
    return new Promise((resolve, reject) => {
      const finish = (error, line) => {
        clearTimeout(timer);
        engine.removeMessageListener(listener);
        if (error) reject(error);
        else resolve(line);
      };
      const listener = line => {
        if (match(line)) finish(null, line);
        else if (/unknown variant|unknown option|invalid.*(?:fen|variant)/i.test(line)) finish(new Error(line));
      };
      const timer = setTimeout(() => finish(new Error("Fairy-Stockfish antwortet nicht.")), timeout);
      engine.addMessageListener(listener);
      for (const command of commands) engine.postMessage(command);
    });
  }

  return {
    async initialize() {
      await request(["uci"], line => line === "uciok");
      await request([
        "setoption name VariantPath value /deploymentchess.ini",
        "setoption name UCI_Variant value deploymentchess",
        "setoption name Use NNUE value false",
        "setoption name Threads value 1",
        "setoption name Hash value 32",
        "isready",
      ], line => line === "readyok");
      activeVariant = "deploymentchess";
    },
    async bestMove(fen, history, elo, noCheckDrops = false) {
      const { min, max, initial } = DEPLOYMENT_ELO;
      const target = Number.isFinite(elo) ? Math.min(max, Math.max(min, Math.round(elo))) : initial;
      // Keep turns responsive while giving stronger levels modestly more search time.
      const moveTime = noCheckDrops ? Math.round((750 + 750 * (target - min) / (max - min)) / 250) * 250 : 1000;
      const result = await request([
        "setoption name UCI_Elo value " + target,
        "setoption name UCI_LimitStrength value true",
        ...variantCommands(noCheckDrops),
        "position fen " + fen + (history.length ? " moves " + history.join(" ") : ""),
        "go movetime " + moveTime,
      ], line => line.startsWith("bestmove "));
      return result.split(" ")[1];
    },
    async analyze(fen, history, deep = false, noCheckDrops = false, quickVariant) {
      let evaluation;
      const best = await request([
        "setoption name UCI_LimitStrength value false",
        "setoption name Skill Level value 20",
        ...variantCommands(noCheckDrops, quickVariant),
        "position fen " + fen + (history.length ? " moves " + history.join(" ") : ""),
        quickVariant ? "go nodes 5000" : "go movetime " + (deep ? 2500 : 100),
      ], line => {
        const match = line.match(/^info depth (\d+).*? score (cp|mate) (-?\d+).*? pv (.+)$/);
        if (match && !/\b(?:upperbound|lowerbound)\b/.test(line)) {
          evaluation = { depth: Number(match[1]), unit: match[2], score: Number(match[3]), pv: match[4].split(" ") };
        }
        return line.startsWith("bestmove ");
      });
      return { ...evaluation, bestMove: best.split(" ")[1] };
    },
    stop() {
      engine.postMessage("stop");
    },
  };
}
