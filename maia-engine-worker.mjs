import * as ort from "onnxruntime-web";
import { chooseMaiaMove, getLegalMoves, moveToUci, positionFromFen, encodeMaiaBoard, moveDestination } from "./maia-chess.mjs";

const MODEL_BYTES = 45790054;

let session;
let modelUrl = "";
let wasmPaths = "";
let nova = false;

async function loadSession(buffer) {
  ort.env.wasm.wasmPaths = wasmPaths;
  ort.env.wasm.numThreads = 1;
  session = await ort.InferenceSession.create(buffer, {
    executionProviders: ["wasm"], graphOptimizationLevel: "basic",
    ...(nova && { externalData: [{ path: "nova_v3b.onnx.data", data: `${modelUrl}.data` }] }),
  });
  self.postMessage({ type: "status", status: "ready" });
}

async function loadBundledModel() {
  self.postMessage({ type: "status", status: "loading-model" });
  const response = await fetch(modelUrl);
  if (!response.ok) throw new Error(`Das Modell konnte nicht geladen werden (${response.status})`);
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength !== (nova ? 1252431 : MODEL_BYTES)) throw new Error("Die Modelldatei ist unvollständig oder beschädigt.");
  await loadSession(buffer);
}

async function inferNova(fen, moves, position, elo, style) {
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
  const max = Math.max(...scores);
  const weights = scores.map(score => Math.exp(score - max));
  let target = Math.random() * weights.reduce((sum, weight) => sum + weight, 0);
  return moveToUci(moves.find((_, index) => (target -= weights[index]) < 0) ?? moves.at(-1));
}

function infer(positionFen, eloSelf, eloOppo, style) {
  const position = positionFromFen(positionFen);
  const moves = getLegalMoves(position);
  if (!moves.length) throw new Error("Für diese Stellung gibt es keinen legalen Zug.");
  if (nova) return inferNova(positionFen, moves, position, eloSelf, style);
  const input = {
    tokens: new ort.Tensor("float32", encodeMaiaBoard(position), [1, 64, 12]),
    elo_self: new ort.Tensor("float32", Float32Array.of(eloSelf), [1]),
    elo_oppo: new ort.Tensor("float32", Float32Array.of(eloOppo), [1]),
  };
  return session.run(input).then((output) => {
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
      if (!modelUrl) throw new Error("Der Pfad zum mitgelieferten Maia-Modell fehlt.");
      await loadBundledModel();
      return;
    }
    if (data.type === "infer") {
      if (!session) throw new Error("Maia ist noch nicht geladen.");
      const move = await infer(data.fen, data.eloSelf, data.eloOppo, data.style);
      self.postMessage({ type: "move", id: data.id, move });
    }
  } catch (error) {
    self.postMessage({ type: "error", id: data.id, message: error instanceof Error ? error.message : String(error) });
  }
};
