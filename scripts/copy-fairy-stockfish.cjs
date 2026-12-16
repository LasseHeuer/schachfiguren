const fs = require("node:fs");
const path = require("node:path");

const source = path.dirname(require.resolve("fairy-stockfish-nnue.wasm/package.json"));
const target = path.join("dist", "fairy-stockfish");
fs.mkdirSync(target, { recursive: true });
for (const file of ["stockfish.js", "stockfish.wasm", "stockfish.worker.js", "AUTHORS", "Copying.txt"]) {
  fs.copyFileSync(path.join(source, file), path.join(target, file));
}

const sfRoot = path.dirname(require.resolve("stockfish/package.json"));
const sfTarget = path.join("dist", "stockfish19");
fs.mkdirSync(sfTarget, { recursive: true });
for (const file of ["stockfish-19-single.js", "stockfish-19-single.wasm"]) {
  fs.copyFileSync(path.join(sfRoot, "bin", file), path.join(sfTarget, file));
}
fs.copyFileSync(path.join(sfRoot, "Copying.txt"), path.join(sfTarget, "Copying.txt"));
