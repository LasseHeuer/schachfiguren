import { encodeLc0, lc0MoveIndex, lc0Orientation } from "./lc0-inference.mjs";
import * as ort from "onnxruntime-web/all";
import { chooseMaiaMove, getLegalMoves, moveToUci, positionFromFen, encodeMaiaBoard, moveDestination, movePolicyIndex } from "./maia-chess.mjs";

function probabilities(scores) {
  const max = Math.max(...scores);
  const weights = scores.map(score => Math.exp(score - max));
  const sum = weights.reduce((total, weight) => total + weight, 0);
  return weights.map(weight => weight / sum);
}

function prediction(moves, scores, value, wdl) {
  const odds = probabilities(scores);
  return {
    moves: moves.map((move, index) => ({ uci: moveToUci(move), probability: odds[index] }))
      .sort((a, b) => b.probability - a.probability),
    value, wdl,
  };
}

const MODEL_BYTES = 45790054;

let session;
let modelUrl = "";
let wasmPaths = "";
let nova = false;
let lc0 = false;
let frc = false;

async function loadSession(buffer) {
  ort.env.wasm.wasmPaths = wasmPaths;
  ort.env.wasm.numThreads = 1;
  session = await ort.InferenceSession.create(buffer, {
    executionProviders: lc0 && navigator.gpu ? ["webgpu", "wasm"] : ["wasm"], graphOptimizationLevel: "basic",
    ...(nova && { externalData: [{ path: "nova_v3b.onnx.data", data: `${modelUrl}.data` }] }),
  });
  self.postMessage({ type: "status", status: "ready" });
}

async function loadBundledModel() {
  self.postMessage({ type: "status", status: "loading-model" });
  const response = await fetch(modelUrl);
  if (!response.ok) throw new Error(`Das Modell konnte nicht geladen werden (${response.status})`);
  const buffer = lc0
    ? await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()
    : await response.arrayBuffer();
  if (!lc0 && buffer.byteLength !== (nova ? 1252431 : MODEL_BYTES)) throw new Error("Die Modelldatei ist unvollständig oder beschädigt.");
  await loadSession(buffer);
}

async function inferNova(fen, moves, position, elo, style, analyse) {
  const [board, turn, castling, ep] = fen.split(" ");
  const planes = new Float32Array(18 * 64);
  board.split("/").forEach((rank, row) => {
    let file = 0;
    for (const piece of rank) {
      const index = "PNBRQKpnbrqk".indexOf(piece);
      if (index < 0) file += Number(piece);
      else planes[index * 64 + (7 - row) * 8 + file++] = 1;
    }
  });
  if (turn === "w") planes.fill(1, 12 * 64, 13 * 64);
  for (const [index, right] of [..."KQkq"].entries()) {
    if (castling.includes(right)) planes.fill(1, (13 + index) * 64, (14 + index) * 64);
  }
  if (ep !== "-") planes[17 * 64 + ep.charCodeAt(0) - 97] = 1;
  const { logits } = await session.run({
    positions: new ort.Tensor("float32", planes, [1, 18, 8, 8]),
    conditioning: new ort.Tensor("float32", Float32Array.of((elo - 800) / 1900, style.classical / 100, style.aggression / 100), [1, 3]),
  });
  const scores = moves.map(move => {
    const offset = { knight: 4096, bishop: 8192, rook: 12288 }[move.promotion] ?? 0;
    return logits.data[offset + move.from * 64 + moveDestination(position, move)];
  });
  if (analyse) return prediction(moves, scores);
  const max = Math.max(...scores);
  const weights = scores.map(score => Math.exp(score - max));
  let target = Math.random() * weights.reduce((sum, weight) => sum + weight, 0);
  return moveToUci(moves.find((_, index) => (target -= weights[index]) < 0) ?? moves.at(-1));
}

async function inferLc0(fenHistory, position, moves, analyse) {
  const seen = new Set();
  const history = fenHistory.map(fen => {
    const key = fen.split(" ").slice(0, 4).join(" ");
    const repeated = seen.has(key);
    seen.add(key);
    return { position: positionFromFen(fen), repeated };
  });
  const orient = lc0Orientation(position, frc);
  const result = await session.run({
    [session.inputNames[0]]: new ort.Tensor("float32", encodeLc0(position, history, frc, orient), [1, 112, 8, 8]),
  });
  const policy = Object.entries(result).find(([name]) => name.toLowerCase().includes("policy"))?.[1]?.data;
  if (analyse && policy?.length === 1858) {
    const wdl = result["/output/wdl"]?.data;
    return prediction(moves, moves.map(move => policy[lc0MoveIndex(move, position.turn === "black", orient)]),
      wdl ? wdl[0] - wdl[2] : result["/output/value"]?.data[0], wdl && Array.from(wdl));
  }
  if (policy?.length !== 1858) throw new Error("Das Modell liefert keine g?ltigen Zugbewertungen.");
  let selected;
  let best = -Infinity;
  for (const move of moves) {
    const score = policy[lc0MoveIndex(move, position.turn === "black", orient)];
    if (score > best) {
      best = score;
      selected = move;
    }
  }
  if (!selected) throw new Error("Das Modell hat keinen legalen Zug gew?hlt.");
  return moveToUci(selected);
}

function infer(positionFen, eloSelf, eloOppo, style, history, analyse = false) {
  const position = positionFromFen(positionFen);
  const moves = getLegalMoves(position);
  if (!moves.length) throw new Error("Für diese Stellung gibt es keinen legalen Zug.");
  if (lc0) return inferLc0(history ?? [positionFen], position, moves, analyse);
  if (nova) return inferNova(positionFen, moves, position, eloSelf, style, analyse);
  const input = {
    tokens: new ort.Tensor("float32", encodeMaiaBoard(position), [1, 64, 12]),
    elo_self: new ort.Tensor("float32", Float32Array.of(eloSelf), [1]),
    elo_oppo: new ort.Tensor("float32", Float32Array.of(eloOppo), [1]),
  };
  return session.run(input).then((output) => {
    if (analyse) {
      const [loss, draw, win] = probabilities(Array.from(output.logits_value.data));
      return prediction(moves, moves.map(move => output.logits_move.data[movePolicyIndex(position, move)]),
        win - loss, [win, draw, loss]);
    }
    const selected = chooseMaiaMove(position, output.logits_move.data, Math.random, style);
    if (!selected) throw new Error("Maia hat keinen Zug ausgewählt.");
    return moveToUci(selected);
  });
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === "init") {
      nova = data.engine === "nova";
      wasmPaths = data.wasmPaths;
      modelUrl = data.modelUrl;
      lc0 = data.engine === "lc0";
      frc = lc0 && modelUrl.endsWith("/t71-frc.onnx.bin");
      if (!modelUrl) throw new Error("Der Pfad zum mitgelieferten Maia-Modell fehlt.");
      await loadBundledModel();
      return;
    }
    if (data.type === "infer") {
      if (!session) throw new Error("Maia ist noch nicht geladen.");
      const move = await infer(data.fen, data.eloSelf, data.eloOppo, data.style, data.history);
      self.postMessage({ type: "move", id: data.id, move });
    }
    if (data.type === "analyse") {
      if (!session) throw new Error("Modell ist noch nicht geladen.");
      const result = await infer(data.fen, 1500, 1500, { classical: 50, aggression: 50 }, data.history, true);
      self.postMessage({ type: "analysis", id: data.id, result });
    }
  } catch (error) {
    self.postMessage({ type: "error", id: data.id, message: error instanceof Error ? error.message : String(error) });
  }
};
