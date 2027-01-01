// Optional local Chromium benchmark. Pass a Git revision to compare its built
// board with the current npm run build output. No Lichess page or account needed.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || "playwright-core");
const { execFileSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");

async function measure() {
  const { createBoard, puzzleHistory } = await import("/dist/maia-board.js");
  const wrap = document.querySelector("#board");
  const api = createBoard(wrap);
  const config = { ...LichessSettings.defaults, boardFlipSound: null, selfPlayTurnOutline: true };
  const start = { orientation: "white", turn: "white", dests: [], instant: true, fen: "start" };
  const next = { ...puzzleHistory("1. e4 e5 2. Nf3", 2), dests: [], orientation: "black", flip: true };
  const outline = () => document.dispatchEvent(new Event("lfs-self-play-turn-change"));
  const results = {};
  const frame = () => new Promise(requestAnimationFrame);
  try {
    for (const rounded of [false, true]) {
      setShape(rounded);
      for (const resize of [true, false]) {
        const samples = [], layout = [];
        for (let i = -3; i < 31; i++) {
          const size = resize && i % 2 ? 696 : 704;
          wrap.style.width = wrap.style.height = size + "px";
          await frame();
          api.update(start, outline, config);
          await new Promise(resolve => requestIdleCallback(resolve, { timeout: 100 }));
          await frame();
          const begin = performance.now();
          api.update(next, null, config);
          const elapsed = performance.now() - begin;
          const live = wrap.firstElementChild;
          const buffer = wrap.querySelector("[data-lfs-puzzle-buffer]").parentElement;
          const width = buffer.getBoundingClientRect().width;
          if (i >= 0) {
            samples.push(elapsed);
            layout.push(performance.now() - begin);
          }
          if (width !== size) throw Error(`Expected ${size}px board, measured ${width}px`);
          if (getComputedStyle(live).opacity !== "1" || getComputedStyle(buffer).opacity !== "0" ||
            buffer.querySelector(".lfs-self-play-turn-outline")?.lfsFlipRim?.rounded !== rounded)
            throw Error("Unexpected initial frame");
          api.cancelFlip();
        }
        samples.sort((a, b) => a - b);
        layout.sort((a, b) => a - b);
        const at = (data, p) => +data[Math.floor(p * data.length)].toFixed(3);
        results[(rounded ? "round" : "bevel") + (resize ? "Resized" : "Stable")] =
          { medianMs: at(samples,.5), p95Ms: at(samples,.95), withLayoutMs: at(layout,.5), withLayoutP95Ms: at(layout,.95) };
      }
    }
    return results;
  } finally { api.destroy(); }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
  try {
    for (const rev of [process.argv[2], null].filter(value => value !== undefined)) {
      const file = name => rev ? execFileSync("git", ["show", rev + ":" + name], { cwd: root })
        : readFileSync(path.join(root, name));
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, screen: { width: 1920, height: 1080 } });
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.route("http://localhost/**", route => {
        const name = new URL(route.request().url()).pathname.slice(1);
        const headers = { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" };
        if (name === "dist/maia-board.js") return route.fulfill({ contentType: "text/javascript", body: file(name) });
        return route.fulfill({ contentType: "text/html", headers, body: `<!doctype html><style>
          #board {position:relative;width:704px;height:704px}
          cg-container,cg-board {display:block;position:absolute;inset:0;width:100%;height:100%}
          piece,square {position:absolute;width:12.5%;height:12.5%}
        </style><div class="lfs-maia-game-page" data-lfs-self-play><div class="round__app">
          <div class="main-board"><div id="board"></div></div></div></div>` });
      });
      await page.goto("http://localhost/");
      await page.addStyleTag({ content: file("extension.css").toString() });
      await page.addScriptTag({ content: file("colors.js").toString() });
      await page.addScriptTag({ content: file("settings.js").toString() });
      // Same entry point as the SVG browser tests. Use the actual host's
      // outline and clock handlers without installing the extension UI.
      const host = file("content.js").toString().split("  chrome.runtime.onMessage.addListener")[0];
      await page.addScriptTag({ content: host + `
        globalThis.setShape = round => { settings = normalize({
          boardFieldShape: round ? "round" : "bevel", boardRoundPercent: 100, boardBevelEnabled: true
        }); };
      })(); });` });
      const results = await page.evaluate(measure);
      if (errors.length) throw Error(errors.join("\n"));
      console.log(rev || "working", results);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
