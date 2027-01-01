// Optional browser benchmark. Requires playwright-core and a local Chrome installation.
// Run with node scripts/preview-performance.cjs [baseline git revision] [--hover].
// PLAYWRIGHT_CORE and CHROME_PATH can point at existing installations.
// The local page loads both sets of manifest scripts with a mock storage API.
// Timings start inside rAF and exclude keyboard hardware and monitor latency.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || "playwright-core");
const { execFileSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const root = join(__dirname, "..");
const hover = process.argv.includes("--hover");
const fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const other = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

function fixture(scripts, count, live, selfPlay, options = {}) {
  const history = Array.from({ length: count }, (_, i) => other.replace(/1$/, i + 1));
  return `<!doctype html><meta charset="utf-8">
  <style>
    .analyse__board, .cg-wrap, cg-container, cg-board { display:block;position:relative;width:640px;height:640px }
    piece, square { display:block;position:absolute;width:12.5%;height:12.5% }
    .analyse__moves {max-height:120px;overflow:auto}
  </style>
  <script id="page-init-data" type="application/json">${JSON.stringify({ game: { fen }, moves: history.map(fen => ({ fen })) })}</script>
  <script>
    const stored = { userArrowMode: 'rightClickPreview', ...${JSON.stringify(options)} };
    const noop = () => {};
    window.chrome = {
      runtime: { getURL: path => location.origin + '/' + path, sendMessage: async () => ({}), onMessage: {addListener:noop} },
      storage: { local: { get: async (keys, cb) => { if (cb) setTimeout(() => cb(stored), 0); return stored; },
        set: async (_, cb) => cb?.() }, onChanged: {addListener:noop} }
    };
    if (${live}) window.site = { analysis: { asyncReady:true, chessground:{}, node:{fen:'${fen}'},data:{game:{variant:{key:'standard'}}} } };
  </script>
  ${scripts.flatMap(s => s.css || []).map(file => `<link rel="stylesheet" href="/${file}">`).join("")}
  ${scripts.flatMap(s => s.js).map(file => `<script src="/${file}"></script>`).join("")}
  <body data-board class="is2d"><main ${selfPlay ? 'class="lfs-maia-game-page round" data-lfs-self-play' : 'class="analyse is2d"'}>
    ${selfPlay ? '<div class="round__app" data-lfs-self-play-turn="white">' : ''}
    <div class="${selfPlay ? '' : 'analyse__board'} main-board"><div class="cg-wrap orientation-white"><cg-container>
      <cg-board class="turn-white"></cg-board>
    </cg-container></div></div>
    ${selfPlay ? '</div>' : '<div class="analyse__moves">' + history.map(f => `<move data-board="${f}|e2e4">e4</move>`).join("") + '</div>'}
  </main>
  <script>{
    const board = document.querySelector("cg-board");
    const names = {p:"pawn",r:"rook",n:"knight",b:"bishop",q:"queen",k:"king"};
    for (const [row, rank] of '${fen}'.split(" ")[0].split("/").entries()) {
      if (rank === "8") continue;
      for (const [col, token] of [...rank].entries()) {
        const piece = document.createElement("piece");
        piece.className = (token.toLowerCase() === token ? "black " : "white ") + names[token.toLowerCase()];
        piece.style.transform = "translate(" + col * 100 + "%," + row * 100 + "%)";
        board.append(piece);
      }
    }
  }</script>`;
}

// Sample the rendered center on the first frame after each synthetic pointer
// event. Both modes use exactly the same board, speed and direction changes.
async function measureHover(rounds) {
  const frame = () => new Promise(requestAnimationFrame);
  const board = document.querySelector("cg-board");
  board.replaceChildren();
  function add(tag, name, col, row) {
    const node = document.createElement(tag);
    node.className = name;
    node.style.transform = "translate(" + col * 100 + "%," + row * 100 + "%)";
    board.append(node);
  }
  add("piece", "white rook", 0, 4);
  add("piece", "white king", 4, 7);
  add("piece", "black king", 4, 0);
  const rect = board.getBoundingClientRect();
  const unit = rect.width / 8;
  const fire = (type, col, dragging = false) => board.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, pointerId: 1, pointerType: "mouse",
    altKey: type !== "pointermove", button: 0, buttons: type === "pointerdown" || dragging ? 1 : 0,
    clientX: rect.left + (col + 0.5) * unit, clientY: rect.top + 4.5 * unit
  }));
  const distances = {};
  for (const mode of ["normal", "preview", "drag"]) {
    if (mode === "normal") {
      add("square", "selected", 0, 4);
      for (let col = 1; col <= 7; col++) add("square", "move-dest", col, 4);
    } else {
      fire("pointerdown", 0);
      if (mode === "preview") fire("pointerup", 0);
    }
    fire("pointermove", 0, mode === "drag");
    await frame();
    await frame();
    const piece = document.querySelector(mode === "normal"
      ? "svg.lfs-move-preview-piece > g > image" : "#lfs-move-preview-drag > piece");
    const center = () => {
      const box = piece.getBoundingClientRect();
      return box.left + box.width / 2;
    };
    const origin = rect.left + unit / 2;
    if (!piece || Math.abs(center() - origin) > 1) throw Error(mode + " did not start on a4");
    const samples = [];
    for (let pass = 0; pass <= rounds; pass++) {
      const start = await frame();
      let elapsed = 0;
      while (elapsed < 1400) {
        const col = 7 - Math.abs(700 - elapsed) / 100;
        fire("pointermove", col, mode === "drag");
        elapsed = (await frame()) - start;
        const error = Math.abs(center() - origin - col * unit);
        if (pass) samples.push(error);
      }
    }
    fire("pointermove", 0, mode === "drag");
    await new Promise(resolve => setTimeout(resolve, 400));
    if (Math.abs(center() - origin) > 1) throw Error(mode + " did not return to a4");
    samples.sort((a, b) => a - b);
    distances[mode] = [0.5, 0.95].map(p => +samples[Math.ceil(samples.length * p) - 1].toFixed(2));
    board.querySelectorAll("square").forEach(square => square.remove());
    LichessMovePreview.restore();
    await frame();
    await frame();
  }
  return distances;
}

async function measure(rounds) {
  const frame = () => new Promise(requestAnimationFrame);
  const channel = new MessageChannel();
  const frameTask = () => new Promise(resolve => {
    channel.port1.onmessage = resolve;
    channel.port2.postMessage(null);
  });
  const results = {};
  const board = document.querySelector("cg-board");
  const key = () => document.dispatchEvent(new KeyboardEvent("keydown", {
    bubbles: true, cancelable: true, code: "AltRight", key: "AltGraph", ctrlKey: true, altKey: true
  }));
  const fire = (type, row = 6.5) => {
    const rect = board.getBoundingClientRect();
    board.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true,
      pointerId: 1, pointerType: "mouse", button: 0, buttons: 1,
      clientX: rect.left + rect.width * 4.5 / 8, clientY: rect.top + rect.height * row / 8 }));
  };
  for (let i = -4; i < rounds; i++) {
    for (const [name, action] of [["lock", key], ["select", () => fire("pointerdown")]]) {
      await frame();
      await frame();
      const start = performance.now();
      action();
      const sync = performance.now() - start;
      await Promise.resolve();
      await Promise.resolve();
      // Include synchronous layout and mutation observers. This is not a GPU presentation timestamp.
      void document.body.offsetHeight;
      const layout = performance.now() - start;
      // First event-loop task after this frame's rendering opportunity. This
      // also reflects work such as ResizeObserver callbacks and queued messages.
      await frameTask();
      const task = performance.now() - start;
      if (!document.getElementById("lfs-move-preview-mix") ||
         (name === "select" && !document.querySelector("#lfs-move-preview-drag square.move-dest"))) {
        throw Error(name + " failed");
      }
      if (i >= 0) {
        (results[name + "Sync"] ??= []).push(sync);
        (results[name + "Layout"] ??= []).push(layout);
        (results[name + "FrameTask"] ??= []).push(task);
      }
    }
    await frame();
    await frame();
    fire("pointermove", 4.5);
    await frame();
    if (!document.querySelector("#lfs-move-preview piece[data-key=e4]")) throw Error("No e4 preview");
    fire("pointercancel");
    key();
    if (document.getElementById("lfs-move-preview-mix")) throw Error("Failed to reset");
  }
  channel.port1.close();
  channel.port2.close();
  return Object.fromEntries(Object.entries(results).map(([name, values]) => {
    values.sort((a, b) => a - b);
    return [name, [0.5, 0.95].map(p => +values[Math.ceil(values.length * p) - 1].toFixed(3))];
  }));
}

module.exports = { fixture };
if (require.main === module) (async () => {
  const browser = await chromium.launch({ channel: process.env.CHROME_PATH ? undefined : "chrome",
    executablePath: process.env.CHROME_PATH, headless: true });
  try {
    for (const revision of [process.argv.slice(2).find(arg => arg !== "--hover"), "working"].filter(Boolean)) {
      const manifest = revision === "working" ? require("../manifest.json")
        : JSON.parse(execFileSync("git", ["show", revision + ":manifest.json"], { cwd: root }));
      const scripts = manifest.content_scripts.filter(group => group.run_at === "document_start");
      const files = new Map();
      const allowed = new Set(scripts.flatMap(group => [...group.js, ...(group.css || [])]));
      const cases = hover ? [[80, false], [0, false, true]] : [[80, true], [600, true], [600, false], [0, false, true]];
      for (const [count, live, selfPlay = false] of cases) {
        const page = await browser.newPage();
        const errors = [];
        page.on("pageerror", error => errors.push(error.stack));
        await page.route("**/*", route => {
          const file = new URL(route.request().url()).pathname.slice(1);
          if (file === "analysis") return route.fulfill({ contentType: "text/html", body: fixture(scripts, count, live, selfPlay),
            headers: { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" } });
          if (/^dist\/figure-radii\/\w+\.json$/.test(file)) {
            return route.fulfill({ contentType: "application/json", body: readFileSync(join(root, file)) });
          }
          if (!allowed.has(file) && !/^\w+\/\w+\.svg$/.test(file)) return route.abort();
          if (!files.has(file)) files.set(file, revision === "working" || file.endsWith(".svg")
            ? readFileSync(join(root, file)) : execFileSync("git", ["show", revision + ":" + file], { cwd: root }));
          return route.fulfill({ contentType: file.endsWith(".css") ? "text/css" : file.endsWith(".svg")
            ? "image/svg+xml" : "text/javascript", body: files.get(file) });
        });
        await page.goto("http://localhost/analysis");
        await page.waitForSelector("#lfs-preview-lock", { state: "attached", timeout: 5000 });
        if (errors.length) throw Error(errors.join("\n"));
        const result = hover ? await page.evaluate(measureHover, Number(process.env.ROUNDS || 3))
          : await page.evaluate(measure, Number(process.env.ROUNDS || 31));
        if (errors.length) throw Error(errors.join("\n"));
        console.log(JSON.stringify({ revision, count, live, selfPlay, [hover ? "pxMedianP95" : "msMedianP95"]: result }));
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
