import { LC0_MODELS } from "./lc0-game-models.mjs";
import { makeReview, modelEval, clearReview } from "./bot-analysis-review.mjs";
import { Chess } from "chessops/chess";
import { makeFen, parseFen } from "chessops/fen";
import { makeSanAndPlay } from "chessops/san";
import { parseUci } from "chessops/util";

const sessionId = new URLSearchParams(location.search).get("lfs-bot-analysis");
if (location.pathname === "/analysis" && sessionId) {
  document.addEventListener("lfs-bot-analysis-session", event => {
    void mount(JSON.parse(event.detail)).catch(error => {
      const status = document.createElement("p");
      status.setAttribute("role", "alert");
      status.textContent = "Lokale Bot-Analyse: " + error.message;
      (document.querySelector("main") || document.body).append(status);
    });
  }, { once: true });
  const request = () => document.dispatchEvent(new Event("lfs-bot-analysis-request"));
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", request, { once: true });
  else request();
}

async function nativeAnalysis() {
  for (let attempt = 0; attempt < 160; attempt++) {
    const ctrl = (typeof site === "undefined" ? window.site : site)?.analysis;
    if (ctrl?.asyncReady && ctrl.chessground && ctrl.changePgn) return ctrl;
    await new Promise(resolve => setTimeout(resolve, 125));
  }
  throw new Error("Das Lichess-Analysebrett konnte nicht geladen werden.");
}

function localOnly(ctrl) {
  const blockCache = () => {
    if (!ctrl.evalCache) return;
    ctrl.evalCache.fetch = () => {};
    ctrl.evalCache.onLocalCeval = () => {};
    ctrl.evalCache.onCloudEval = () => {};
  };
  if (typeof ctrl.instanciateEvalCache === "function") {
    const makeCache = ctrl.instanciateEvalCache.bind(ctrl);
    ctrl.instanciateEvalCache = () => {
      makeCache();
      blockCache();
    };
  }
  blockCache();
  const init = ctrl.initCeval.bind(ctrl);
  ctrl.initCeval = options => init({ ...options, externalEngines: [] });
  return blockCache;
}

function modelProvider() {
  const originOf = frame => frame.src.slice(0, frame.src.lastIndexOf("/"));
  let loading;
  const pending = new Map();
  let nextId = 0;
  window.addEventListener("message", event => {
    const frame = document.getElementById("lfs-bot-analysis-model");
    if (!frame || event.source !== frame.contentWindow || event.origin !== originOf(frame) ||
        event.data?.type !== "lfs-model-result") return;
    pending.get(event.data.id)?.(event.data);
  });
  const stop = () => {
    const frame = document.getElementById("lfs-bot-analysis-model");
    if (frame) frame.contentWindow.postMessage({ type: "lfs-model-stop" }, originOf(frame));
    for (const resolve of pending.values()) resolve({ error: "Analyse abgebrochen." });
  };
  async function evaluate(model, nodes, signal) {
    signal?.throwIfAborted();
    loading ??= new Promise(resolve => {
      document.addEventListener("lfs-bot-analysis-model-ready", resolve, { once: true });
      document.dispatchEvent(new Event("lfs-bot-analysis-model"));
    });
    await loading;
    signal?.throwIfAborted();
    const frame = document.getElementById("lfs-bot-analysis-model");
    const id = ++nextId;
    const data = await new Promise(resolve => {
      const timer = setTimeout(() => finish({ error: "Zeitlimit beim Laden oder Berechnen des Modells." }), 90000);
      const abort = () => finish({ error: "Analyse abgebrochen." });
      function finish(result) {
        clearTimeout(timer);
        pending.delete(id);
        signal?.removeEventListener("abort", abort);
        resolve(result);
      }
      signal?.addEventListener("abort", abort, { once: true });
      pending.set(id, finish);
      frame.contentWindow.postMessage({ type: "lfs-model-position", model, id, history: nodes.map(node => node.fen) },
        originOf(frame));
    });
    if (data.error) throw new Error(data.error);
    return data.result;
  }
  return { evaluate, stop };
}

function stockfishProvider(ctrl) {
  let receive;
  const engine = new ctrl.ceval.constructor({
    variant: ctrl.data.game.variant, initialFen: ctrl.data.game.initialFen, externalEngines: [],
    emit: ev => { if (!ev || ev.bestmove) receive?.(ev); },
    redraw: () => {}, onUciHover: () => {}, localEval: () => null,
    custom: { canBackground: true, search: () => ({ by: { nodes: 300000 }, multiPv: 1 }) },
  });
  return {
    evaluate(nodes, signal) {
      signal.throwIfAborted();
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => finish(new Error("Stockfish hat das Zeitlimit erreicht.")), 90000);
        const abort = () => finish(signal.reason);
        function finish(error, ev) {
          clearTimeout(timer);
          signal.removeEventListener("abort", abort);
          receive = undefined;
          engine.reset();
          if (error) reject(error);
          else resolve(ev);
        }
        signal.addEventListener("abort", abort, { once: true });
        receive = ev => finish(ev ? undefined : new Error("Stockfish konnte nicht rechnen."), ev);
        if (!engine.start(nodes.slice(1).map(node => node.id).join(""), nodes)) receive();
      });
    },
    stop: () => engine.unload?.(),
  };
}

function button(label) {
  const element = document.createElement("button");
  element.type = "button";
  element.className = "button button-empty";
  element.textContent = label;
  return element;
}

function modelArrows(moves) {
  const arrows = [];
  for (const { uci } of moves.slice(0, 3)) {
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) continue;
    const orig = uci.slice(0, 2);
    const dest = uci.slice(2, 4);
    if (orig !== dest && !arrows.some(arrow => arrow.orig === orig && arrow.dest === dest)) {
      arrows.push(arrows.length === 0
        ? { orig, dest, brush: "paleBlue" }
        : { orig, dest, brush: "paleGrey", modifiers: { lineWidth: 7 } });
    }
  }
  return arrows;
}

function modelCandidates(fen, moves, play) {
  const box = document.createElement("div");
  box.className = "pv_box lfs-bot-analysis-candidates";
  box.dataset.fen = fen;
  const position = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  for (const { uci, probability } of moves.slice(0, 3)) {
    const move = parseUci(uci);
    if (!move || !position.isLegal(move)) continue;
    const next = position.clone();
    const san = makeSanAndPlay(next, move);
    const row = document.createElement("div");
    row.className = "pv";
    const score = document.createElement("strong");
    const choice = button(`${san} · ${(probability * 100).toFixed(1)} %`);
    choice.onclick = () => play(uci);
    score.append(choice);
    const preview = document.createElement("span");
    preview.className = "pv-san";
    preview.textContent = san;
    preview.dataset.board = `${makeFen(next.toSetup())}|${uci}`;
    row.append(score, preview);
    box.append(row);
  }
  return box;
}

async function mount(session) {
  if (session?.id !== sessionId) {
    await nativeAnalysis();
    throw new Error("Diese Bot-Partie ist in diesem Tab nicht mehr verfügbar.");
  }
  const ctrl = await nativeAnalysis();
  const blockCache = localOnly(ctrl);
  ctrl.ceval.reset();
  const data = ctrl.changePgn(session.pgn, false);
  if (!data) throw new Error("Die Partie konnte nicht gelesen werden.");
  data.orientation = session.color;
  data.externalEngines = [];
  const namesByColor = Object.fromEntries(["white", "black"].map(color => {
    const header = session.pgn.match(color === "white" ? /^\[White "(.+)"\]/m : /^\[Black "(.+)"\]/m)?.[1];
    return [color, session.names?.[color] || header || "Spieler"];
  }));
  for (const player of [data.player, data.opponent]) {
    player.name = namesByColor[player.color];
  }
  const result = session.pgn.match(/^\[Result "(1-0|0-1|1\/2-1\/2)"\]/m)?.[1];
  if (result) {
    const statuses = { mate: 30, resign: 31, stalemate: 32, draw: 34 };
    const name = Object.hasOwn(statuses, session.endReason) ? session.endReason :
      result === "1/2-1/2" ? "draw" : "resign";
    data.game.status = { id: statuses[name], name };
    data.game.winner = result === "1-0" ? "white" : result === "0-1" ? "black" : undefined;
  }
  ctrl.reloadData(data, false);
  blockCache();
  ctrl.jumpToMain(ctrl.tree.lastPly());
  ctrl.redraw();
  const originalNodes = ctrl.mainline.slice();
  const nativeJumpToIndex = ctrl.jumpToIndex.bind(ctrl);
  ctrl.jumpToIndex = index => {
    if (ctrl.tree.root !== originalNodes[0]) return nativeJumpToIndex(index);
    if (!Number.isInteger(index) || index < 0 || index >= originalNodes.length - 1) return;
    const path = originalNodes.slice(1, index + 2).map(node => node.id).join("");
    if (!ctrl.tree.pathExists(path)) return;
    ctrl.userJump(path);
    ctrl.redraw();
  };
  const model = modelProvider();
  const originalCeval = ctrl.cevalEnabled.bind(ctrl);
  const originalStart = ctrl.startCevalIfEnabled.bind(ctrl);
  let selected = "stockfish";
  ctrl.cevalEnabled = (...args) => selected === "stockfish" ? originalCeval(...args) : false;
  ctrl.startCevalIfEnabled = () => { if (selected === "stockfish") originalStart(); };

  const engineSelect = document.createElement("select");
  engineSelect.setAttribute("aria-label", "Lokale Analyse-Engine");
  const names = { stockfish: "Stockfish", maia: "Maia 3", nova: "NovaChess" };
  for (const [id, label] of Object.entries(LC0_MODELS)) {
    if ((ctrl.variantKey === "chess960") === (id === "t71-frc")) names[id] = `LC0 · ${id} · ${label}`;
  }
  for (const [value, label] of Object.entries(names)) engineSelect.add(new Option(label, value));
  const engineRow = document.createElement("div");
  engineRow.className = "lfs-bot-analysis-engine";
  const engineLabel = document.createElement("label");
  engineLabel.textContent = "Analyse-Engine ";
  engineLabel.append(engineSelect);
  engineRow.append(engineLabel);
  const suggestions = document.createElement("div");
  suggestions.className = "lfs-bot-analysis-suggestions";
  suggestions.setAttribute("aria-live", "polite");
  suggestions.hidden = true;

  const formats = document.createElement("details");
  formats.className = "lfs-bot-analysis-formats";
  const formatsLabel = document.createElement("summary");
  formatsLabel.textContent = "FEN und PGN";
  formatsLabel.setAttribute("aria-controls", "lfs-bot-analysis-copyables");
  formats.append(formatsLabel);

  document.documentElement.dataset.lfsBotAnalysis = "";
  const playerLabels = ["top", "bottom"].map(side => {
    const label = document.createElement("span");
    label.className = "lfs-bot-analysis-player-name";
    return [side, label];
  });
  const panel = document.createElement("section");
  panel.className = "lfs-bot-analysis-review";
  const run = button("Analyse starten");
  engineRow.append(run);
  run.disabled = originalNodes.length < 2;
  const progress = document.createElement("div");
  progress.setAttribute("role", "status");
  engineRow.append(progress);
  const chartBox = document.createElement("div");
  chartBox.className = "analysis-chart";
  const canvas = document.createElement("canvas");
  chartBox.append(canvas);
  panel.hidden = true;
  panel.append(chartBox);
  document.querySelector(".analyse__underboard")?.prepend(panel);

  let review;
  let positionRequest;
  let lastNode;
  let predictions = new Map();
  let chart;
  const sameGame = () => ctrl.tree.root === originalNodes[0];
  let shownArrows;
  const nativeAutoShapes = ctrl.setAutoShapes.bind(ctrl);
  ctrl.setAutoShapes = () => {
    nativeAutoShapes();
    const ground = ctrl.chessground;
    if (!ground || site.blindMode || !sameGame() || selected === "stockfish" ||
        shownArrows?.node !== ctrl.node || shownArrows.path !== ctrl.path ||
        ctrl.showBestMoveArrows?.() === false) return;
    const existing = ground.state.drawable.autoShapes ?? [];
    const arrows = shownArrows.arrows;
    ground.setAutoShapes([
      ...existing.filter(shape => !arrows.some(arrow => arrow.orig === shape.orig && arrow.dest === shape.dest)),
      ...arrows,
    ]);
  };
  const notify = (phase, detail) => document.dispatchEvent(new CustomEvent(`lfs-bot-analysis-${phase}`, { detail }));
  let observedPath;

  async function updatePosition() {
    const tools = document.querySelector(".analyse__tools");
    const underboard = document.querySelector(".analyse__underboard");
    const side = document.querySelector(".analyse__side");
    const host = side ?? tools ?? underboard ?? ctrl.element;
    if (host && engineRow.parentElement !== host) host.prepend(engineRow);
    if (tools && suggestions.parentElement !== tools) tools.prepend(suggestions);
    const copyables = underboard?.querySelector(":scope > .copyables");
    formats.hidden = !copyables;
    if (copyables) {
      copyables.id = "lfs-bot-analysis-copyables";
      if (formats.nextElementSibling !== copyables) copyables.before(formats);
    }
    const variantMenu = side && Array.from(side.children).find(child =>
      child.querySelector('a[href="/analysis/standard"]') && child.querySelector('a[href="/analysis/chess960"]'));
    variantMenu?.remove();

    const board = document.querySelector(".analyse__board");
    if (board) {
      const bottom = ctrl.bottomColor();
      for (const [position, label] of playerLabels) {
        const color = position === "bottom" ? bottom : bottom === "white" ? "black" : "white";
        const strip = board.querySelector(`.analyse__player_strip.${position}`);
        if (strip && label.parentElement !== strip) strip.prepend(label);
        const name = namesByColor[color];
        if (label.textContent !== name) label.textContent = name;
      }
    }
    if (sameGame() && underboard && panel.parentElement !== underboard) underboard.prepend(panel);
    if (!sameGame()) {
      run.disabled = true;
      panel.hidden = true;
      review?.abort();
      positionRequest?.abort();
      suggestions.hidden = true;
      if (suggestions.firstChild) suggestions.replaceChildren();
      return;
    }
    const node = ctrl.node;
    if (observedPath !== ctrl.path) {
      observedPath = ctrl.path;
      notify("position", { fen: node.fen, path: ctrl.path });
    }
    if (lastNode === node || selected === "stockfish") return;
    lastNode = node;
    positionRequest?.abort();
    shownArrows = undefined;
    ctrl.setAutoShapes();
    const engine = selected;
    const request = new AbortController();
    positionRequest = request;
    suggestions.replaceChildren();
    suggestions.hidden = true;
    if (node.outcome()) return;
    if (review && !predictions.has(node)) return;
    suggestions.hidden = false;
    suggestions.textContent = `${names[engine]} rechnet…`;
    try {
      const prediction = predictions.get(node) ?? await model.evaluate(engine, ctrl.nodeList, request.signal);
      if (request.signal.aborted || ctrl.node !== node || selected !== engine) return;
      shownArrows = { node, path: ctrl.path, arrows: modelArrows(prediction.moves) };
      ctrl.setAutoShapes();
      suggestions.replaceChildren();
      if (prediction.wdl) {
        const [win, draw, loss] = prediction.wdl.map(value => Math.round(value * 100));
        suggestions.append(`Sieg ${win} % · Remis ${draw} % · Niederlage ${loss} % `);
      } else if (Number.isFinite(prediction.value)) {
        suggestions.append(`Erwarteter Punktanteil ${Math.round((1 + prediction.value) * 50)} % `);
      }
      suggestions.append(modelCandidates(node.fen, prediction.moves, uci => {
        if (ctrl.node !== node || selected !== engine) return;
        ctrl.playUci(uci);
        ctrl.redraw();
        void updatePosition();
      }));
      const played = originalNodes[originalNodes.indexOf(node) + 1];
      if (originalNodes.includes(node) && played) {
        const chance = prediction.moves.find(move => move.uci === played.uci)?.probability;
        if (chance !== undefined) suggestions.append(` Gespielt: ${played.san} (${(chance * 100).toFixed(1)} %)`);
      }
    } catch (error) {
      if (!request.signal.aborted) suggestions.textContent = error.message;
    }
  }

  engineSelect.onchange = () => {
    review?.abort();
    positionRequest?.abort();
    model.stop();
    predictions = new Map();
    lastNode = undefined;
    selected = engineSelect.value;
    shownArrows = undefined;
    ctrl.ceval.reset();
    if (sameGame()) clearReview(ctrl);
    // Lichess subscribes the chart to ply events for the lifetime of the page.
    // Keep that subscriber's canvas alive across engine changes and reruns.
    panel.hidden = true;
    progress.textContent = "";
    suggestions.hidden = true;
    suggestions.replaceChildren();
    if (selected === "stockfish") ctrl.startCevalIfEnabled();
    ctrl.setAutoShapes();
    ctrl.redraw();
    void updatePosition();
  };
  run.onclick = async () => {
    if (review) {
      review.abort();
      return;
    }
    if (!sameGame() || originalNodes.length < 2) return;
    const request = new AbortController();
    review = request;
    positionRequest?.abort();
    lastNode = undefined;
    const engine = selected;
    const modelBased = engine !== "stockfish" && engine !== "nova";
    const source = engine === "nova" ? "Stockfish + NovaChess" : names[engine];
    let stockfish;
    const scores = [];
    run.textContent = "Abbrechen";
    run.blur();
    try {
      if (!modelBased) stockfish = stockfishProvider(ctrl);
      for (const [index, node] of originalNodes.entries()) {
        request.signal.throwIfAborted();
        if (!sameGame()) throw new Error("Die Partie wurde gewechselt.");
        progress.textContent = `${source} · ${index + 1}/${originalNodes.length}`;
        const outcome = node.outcome();
        if (outcome) {
          scores.push(outcome.winner ? { mate: outcome.winner === "white" ? 1 : -1 } : { cp: 0 });
          continue;
        }
        const history = originalNodes.slice(0, index + 1);
        let prediction;
        if (engine !== "stockfish") {
          prediction = predictions.get(node) ?? await model.evaluate(engine, history, request.signal);
          predictions.set(node, prediction);
        }
        scores.push(modelBased
          ? { ...modelEval(node, prediction.value), pvs: [{ moves: prediction.moves.slice(0, 1).map(move => move.uci) }] }
          : await stockfish.evaluate(history, request.signal));
      }
      request.signal.throwIfAborted();
      const update = makeReview(originalNodes, scores, modelBased ? names[engine] : "Stockfish", modelBased, session.id);
      ctrl.settings.set("showMainlineAnalysis", true);
      ctrl.mergeMainlineAnalysisData(update);
      const charts = chart ? undefined : await site.asset.loadEsm("chart.game");
      request.signal.throwIfAborted();
      panel.hidden = false;
      if (chart) chart.updateData(ctrl.data, originalNodes);
      else chart = await charts.acpl(canvas, ctrl.data, originalNodes);
      if (request.signal.aborted) {
        panel.hidden = true;
        return;
      }
      chart.selectPly(ctrl.node.ply, ctrl.onMainline);
      const { white, black } = update.analysis;
      const accuracy = value => value === undefined ? "–" : `${value} %`;
      progress.textContent = `${source} · ${modelBased ? "Modellgenauigkeit" : "Genauigkeit"} Weiß ${accuracy(white.accuracy)} · Schwarz ${accuracy(black.accuracy)}`;
      lastNode = undefined;
      notify("review", { engine, analysis: update.analysis });
    } catch (error) {
      if (engine === selected) progress.textContent = request.signal.aborted ? "Analyse abgebrochen." : error.message;
    } finally {
      stockfish?.stop();
      review = undefined;
      run.textContent = "Analyse starten";
      run.disabled = !sameGame() || originalNodes.length < 2;
      lastNode = undefined;
      void updatePosition();
    }
  };
  const timer = setInterval(updatePosition, 200);
  window.addEventListener("pagehide", event => {
    if (event.persisted) return;
    clearInterval(timer);
    positionRequest?.abort();
    review?.abort();
    model.stop();
  }, { once: true });
  notify("ready", { variant: ctrl.variantKey });
  void updatePosition();
}

const deploymentCharts = new WeakMap();
let deploymentChartStyles;

document.addEventListener("lfs-deployment-chart", async event => {
  const canvas = event.target;
  if (!canvas.matches?.(".lfs-deployment-graph-slot canvas#acpl-chart")) return;

  let pending = deploymentCharts.get(canvas);
  if (!pending) {
    pending = mountDeploymentChart(canvas);
    deploymentCharts.set(canvas, pending);
  }
  try {
    const chart = await pending;
    if (canvas.isConnected) chart?.selectPly(Number(canvas.dataset.ply), true);
  } catch (error) {
    if (!canvas.isConnected) return;
    const message = document.createElement("p");
    message.setAttribute("role", "status");
    message.textContent = "Lichess-Bewertungsgraph konnte nicht geladen werden.";
    canvas.replaceWith(message);
    console.warn("Platzierschach-Analyse", error);
  }
});

async function mountDeploymentChart(canvas) {
  const host = typeof site === "undefined" ? window.site : site;
  if (!host?.asset?.loadEsm) throw new Error("Lichess chart loader unavailable");
  deploymentChartStyles ??= Promise.resolve().then(() => host.asset.loadCss?.("analyse.free")).catch(() => {});
  const { acpl } = await host.asset.loadEsm("chart.game");
  if (!canvas.isConnected) return;
  const nodes = JSON.parse(canvas.dataset.nodes);
  const chart = await acpl(canvas, {
    game: { variant: { key: "deploymentchess" }, division: {} },
    player: { color: "white" }, opponent: { color: "black" },
    analysis: { partial: false },
  }, nodes);
  chart.options.onClick = (_event, elements) => {
    const point = elements.find(element => element.datasetIndex === 0);
    if (point) canvas.dispatchEvent(new CustomEvent("lfs-deployment-chart-select", { detail: nodes[point.index + 1].ply }));
  };
  const observer = new MutationObserver(() => {
    if (canvas.isConnected) return;
    observer.disconnect();
    host.pubsub?.off?.("ply", chart.selectPly);
    chart.destroy();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  if (!canvas.isConnected) {
    observer.disconnect();
    host.pubsub?.off?.("ply", chart.selectPly);
    chart.destroy();
  }
  return chart;
}
