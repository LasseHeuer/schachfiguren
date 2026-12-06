import * as ort from "onnxruntime-web";
import { chooseMaiaMove, getLegalMoves, moveToUci, positionFromFen, encodeMaiaBoard } from "./maia-chess.mjs";

const MODEL_BYTES = 45790054;

let session;
let modelUrl = "";
let wasmPaths = "";

async function loadSession(buffer) {
  ort.env.wasm.wasmPaths = wasmPaths;
  ort.env.wasm.numThreads = 1;
  session = await ort.InferenceSession.create(buffer, { executionProviders: ["wasm"], graphOptimizationLevel: "basic" });
  self.postMessage({ type: "status", status: "ready" });
}

async function loadBundledModel() {
  self.postMessage({ type: "status", status: "loading-model" });
  const response = await fetch(modelUrl);
  if (!response.ok) throw new Error(`Mitgeliefertes Maia-Modell konnte nicht geladen werden (${response.status})`);
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength !== MODEL_BYTES) throw new Error("Die mitgelieferte Maia-Datei ist unvollständig oder beschädigt.");
  await loadSession(buffer);
}

function infer(positionFen, eloSelf, eloOppo, style) {
  const position = positionFromFen(positionFen);
  const moves = getLegalMoves(position);
  if (!moves.length) throw new Error("Für diese Stellung gibt es keinen legalen Zug.");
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
