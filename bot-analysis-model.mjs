import { LC0_MODELS } from "./lc0-game-models.mjs";

let worker;
let active;
let ready;
let rejectReady;
let queue = Promise.resolve();
let pending = new Map();

function stop() {
  worker?.terminate();
  worker = active = ready = undefined;
  rejectReady?.(new Error("Analyse abgebrochen."));
  rejectReady = undefined;
  queue = Promise.resolve();
  for (const { reject } of pending.values()) reject(new Error("Analyse abgebrochen."));
  pending.clear();
}

function load(model) {
  stop();
  const path = model === "maia" ? "maia3-23m.fp16.onnx" : model === "nova" ? "nova_v3b.onnx" : `lc0/${model}.onnx.bin`;
  active = model;
  worker = new Worker("dist/maia-engine-worker.js");
  ready = new Promise((resolve, reject) => {
    rejectReady = reject;
    worker.onerror = () => {
      reject(new Error("Das neuronale Modell konnte nicht gestartet werden."));
      stop();
    };
    worker.onmessage = ({ data }) => {
      if (data.status === "ready") resolve();
      else if (data.type === "error" && data.id === undefined) {
        reject(new Error(data.message));
        stop();
      } else if (pending.has(data.id)) {
        const request = pending.get(data.id);
        pending.delete(data.id);
        if (data.type === "error") request.reject(new Error(data.message));
        else request.resolve(data.result);
      }
    };
  });
  worker.postMessage({
    type: "init", engine: Object.hasOwn(LC0_MODELS, model) ? "lc0" : model,
    modelUrl: chrome.runtime.getURL("models/" + path), wasmPaths: chrome.runtime.getURL("dist/"),
  });
}

window.addEventListener("message", async ({ source, origin, data }) => {
  if (source !== parent || origin !== "https://lichess.org") return;
  if (data?.type === "lfs-model-stop") return stop();
  if (data?.type !== "lfs-model-position" ||
    !(["maia", "nova"].includes(data.model) || Object.hasOwn(LC0_MODELS, data.model))) return;
  const { model, id, history } = data;
  try {
    if (model !== active) load(model);
    const current = worker;
    await ready;
    if (current !== worker) throw new Error("Analyse abgebrochen.");
    const calculation = queue.then(() => {
      if (current !== worker) throw new Error("Analyse abgebrochen.");
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        current.postMessage({ type: "analyse", id, history, fen: history.at(-1) });
      });
    });
    queue = calculation.catch(() => {});
    const result = await calculation;
    parent.postMessage({ type: "lfs-model-result", id, result }, origin);
  } catch (error) {
    parent.postMessage({ type: "lfs-model-result", id, error: error.message }, origin);
  }
});
