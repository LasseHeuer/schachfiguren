const fs = require("node:fs");
const path = require("node:path");

const source = path.dirname(require.resolve("fairy-stockfish-nnue.wasm/package.json"));
const target = path.join("dist", "fairy-stockfish");
fs.mkdirSync(target, { recursive: true });
for (const file of ["stockfish.js", "stockfish.wasm", "stockfish.worker.js", "AUTHORS", "Copying.txt"]) {
  fs.copyFileSync(path.join(source, file), path.join(target, file));
}
