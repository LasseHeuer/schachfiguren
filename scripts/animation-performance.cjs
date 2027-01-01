// Local board workload. Run with [git-revision] [--repeat] [--profile | --visual | --outlines].
// Durations are Chrome main-thread work in ms per frame, not input latency.
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_CORE || "playwright-core");
const { execFileSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { fixture } = require("./preview-performance.cjs");
const root = join(__dirname, "..");
const profile = process.argv.includes("--profile");
const visual = process.argv.includes("--visual");
const outlines = process.argv.includes("--outlines");
const pieceSet = process.env.PIECE_SET || "system_rund_2";
const screenshots = new Map();
const referenceRadii = new Map();

async function exercise({ phase, frames }) {
  const frame = () => new Promise(requestAnimationFrame);
  const board = document.querySelector(".main-board cg-board");
  const wrap = board.parentElement;
  const rect = board.getBoundingClientRect();
  const unit = rect.width / 8;
  const fire = (type, x, y, down = false) => board.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, pointerId: 1, pointerType: "mouse",
    button: 0, buttons: down ? 1 : 0, clientX: rect.left + x * unit, clientY: rect.top + y * unit,
  }));
  const pawn = board.querySelectorAll("piece.white.pawn")[4];
  if (phase === "mount") {
    // Interrupt a move by removing its whole board, as in a page redraw.
    window.removedBoards ??= [];
    let current = board;
    for (let i = 0; i < frames; i++) {
      const piece = current.querySelector("piece.white.pawn");
      piece.cgKey = "a4";
      piece.classList.add("anim");
      await Promise.resolve();
      await Promise.resolve();
      const next = document.createElement("cg-board");
      for (const piece of current.querySelectorAll(":scope > piece")) {
        const clone = document.createElement("piece");
        clone.className = piece.className.replace(/\s+anim\b/g, "");
        clone.style.transform = piece.style.transform;
        next.append(clone);
      }
      window.removedBoards.push(new WeakRef(current));
      wrap.replaceChild(next, current);
      current = next;
      await frame();
    }
    return;
  }
  if (phase === "drag" || phase === "hover") {
    if (phase === "drag") fire("pointerdown", 4.5, 6.5, true);
    for (const row of [6, 5, 4]) {
      const square = document.createElement("square");
      square.className = row === 6 ? "selected" : "move-dest";
      square.style.transform = "translate(400%," + row * 100 + "%)";
      board.prepend(square);
    }
    if (phase === "drag") pawn.classList.add("dragging");
  }
  let insertedNodes = 0;
  const mutations = new MutationObserver(records => {
    for (const record of records) insertedNodes += record.addedNodes.length;
  });
  mutations.observe(board, { childList: true, subtree: true });
  const samples = [];
  let last = await frame();
  for (let i = 0; i < frames; i++) {
    if (phase === "drag" || phase === "hover") {
      const y = 5.5 + Math.cos(i * Math.PI / 24);
      if (phase === "drag") pawn.style.transform = "translate(400%," + (y - .5) * 100 + "%)";
      fire("pointermove", 4.5, y, phase === "drag");
    } else if (phase === "moves") {
      const step = i % 16;
      const reverse = !!(i % 32 >= 16);
      if (!step) {
        pawn.cgKey = reverse ? "e2" : "e4";
        pawn.classList.add("anim");
      }
      pawn.style.transform = "translate(400%," + (reverse ? 400 + step * 200/15 : 600 - step * 200/15) + "%)";
      if (step === 15) pawn.classList.remove("anim");
    }
    const now = await frame();
    samples.push(now - last);
    last = now;
  }
  mutations.disconnect();
  if (phase === "drag") {
    fire("pointerup", 4.5, 6.5);
    pawn.classList.remove("dragging");
  }
  pawn.style.transform = "translate(400%,600%)";
  board.querySelectorAll(":scope > square").forEach(s => s.remove());
  samples.sort((a,b) => a-b);
  return { p95Frame: +samples[Math.floor(samples.length * .95)].toFixed(1), worst: +samples.at(-1).toFixed(1),
    over25ms: samples.filter(t => t > 25).length, insertedNodes };
}

async function checkImages(page, rev) {
  const board = page.locator(".main-board cg-board").first();
  let step = 0;
  let affected = 0;
  await page.waitForTimeout(600);
  for (const orientation of ["white", "black"]) {
    await board.evaluate((board, orientation) => {
      board.closest(".cg-wrap").className = "cg-wrap orientation-" + orientation;
      board.querySelectorAll("square").forEach(s => s.remove());
      const flip = n => orientation === "white" ? n : 7 - n;
      for (const piece of board.querySelectorAll("piece")) {
        const [x,y] = piece.style.transform.match(/\d+/g).map(Number);
        piece.style.transform = "translate(" + flip(x/100)*100 + "%," + flip(y/100)*100 + "%)";
      }
      for (const row of [6, 5, 4]) {
        const square = document.createElement("square");
        square.className = row === 6 ? "selected" : "move-dest";
        square.style.transform = "translate(" + flip(4)*100 + "%," + flip(row)*100 + "%)";
        board.prepend(square);
      }
    }, orientation);
    for (const row of [6,5,4,5,6]) {
      const rect = await board.boundingBox();
      const flip = n => orientation === "white" ? n : 7 - n;
      await page.mouse.move(rect.x + (flip(4)+.5)*rect.width/8, rect.y + (flip(row)+.5)*rect.height/8);
      await board.locator('svg[data-lfs-preview-target="' + row + ',4"]').waitFor({ state:"attached", timeout:3000 });
      await page.waitForTimeout(500);
      const name = ++step + " " + orientation + " e" + (8-row);
      const image = await board.screenshot();
      if (rev) screenshots.set(name, image);
      else if (screenshots.size && !image.equals(screenshots.get(name))) {
        const { pixels, delta } = await page.evaluate(async urls => {
          const [a,b] = await Promise.all(urls.map(async url => {
            const image = new Image();
            image.src = url;
            await image.decode();
            const canvas = document.createElement("canvas");
            canvas.width = image.width;
            canvas.height = image.height;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(image, 0, 0);
            return ctx.getImageData(0, 0, image.width, image.height).data;
          }));
          if (a.length !== b.length) throw Error("board dimensions changed");
          let pixels = 0, delta = 0;
          for (let i = 0; i < a.length; i += 4) {
            let change = 0;
            for (let c = 0; c < 4; c++) change = Math.max(change, Math.abs(a[i+c] - b[i+c]));
            if (change) pixels++;
            delta = Math.max(delta, change);
          }
          return { pixels, delta };
        }, [screenshots.get(name), image].map(buffer => "data:image/png;base64," + buffer.toString("base64")));
        // Chrome may round antialiased edge pixels up or down by one level.
        assert.ok(delta <= 1, name + " changed by " + delta + " on " + pixels + " pixels");
        affected = Math.max(pixels, affected);
      }
    }
  }
  console.log(rev || "working", "10 board views verified, max rounded pixels", affected);
}

function hotspots({ nodes, samples, timeDeltas }) {
  const names = new Map(nodes.map(({ id, callFrame: f }) => [id, f.functionName + "@" + f.url.split("/").pop()]));
  const times = new Map();
  samples.forEach((id, i) => times.set(names.get(id), (times.get(names.get(id)) || 0) + timeDeltas[i]));
  return [...times].sort((a,b) => b[1]-a[1]).slice(0, 12).map(([name, us]) => name + " " + Math.round(us/1000));
}

async function run(browser, rev) {
  const changed = rev && new Set(execFileSync("git", ["-c","core.safecrlf=false","diff","--name-only",rev,"--"],
    { cwd: root, encoding:"utf8" }).split(/\r?\n/));
  const read = file => rev && changed.has(file)
    ? execFileSync("git", ["show", rev + ":" + file], { cwd: root })
    : readFileSync(join(root, file));
  const scripts = JSON.parse(read("manifest.json")).content_scripts.filter(s => s.run_at === "document_start");
  const files = new Set(scripts.flatMap(s => [...s.js, ...(s.css || [])]));
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, screen: { width: 1920, height: 1080 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.stack));
  await page.route("**/*", route => {
    const file = new URL(route.request().url()).pathname.slice(1);
    if (outlines && file === "analysis") {
      return route.fulfill({ contentType:"text/html", body:'<script>window.chrome={runtime:{getURL:file=>"/"+file}}</script>' });
    }
    if (file === "analysis") return route.fulfill({ contentType:"text/html",
      body:fixture(scripts, 120, true, false, { pieceSet, ...(visual ? { disableAnimations:true } : {}) }) });
    if (/^dist\/figure-radii\/\w+\.json$/.test(file)) {
      return route.fulfill({ contentType: "application/json", body: readFileSync(join(root, file)) });
    }
    if (!files.has(file) && !/^\w+\/\w+\.svg$/.test(file)) return route.abort();
    return route.fulfill({ contentType:file.endsWith(".css") ? "text/css" : file.endsWith(".svg") ? "image/svg+xml" : "text/javascript", body:read(file) });
  });
  await page.goto("http://localhost/analysis", { timeout:90000 });
  if (outlines) {
    await page.addScriptTag({ url:"/settings.js" });
    const source = read("selected-piece-wedge.js").toString()
      .replace("  documentObserver = new MutationObserver", "  window.readRadii = getFigureRadii; return; documentObserver = new MutationObserver")
      .replace("Promise.all(figures.flatMap", "window.tableReady = Promise.all(figures.flatMap")
      .replace('fetch(chrome.runtime.getURL("dist/figure-radii/', 'window.tableReady = fetch(chrome.runtime.getURL("dist/figure-radii/');
    await page.addScriptTag({ content:source });
    for (const set of require("./build-figure-radii.cjs").sets) {
      const { elapsed, values } = await page.evaluate(async set => {
        const start = performance.now();
        const table = window.readRadii(set);
        await window.tableReady;
        if (table.size !== (set === "cage" ? 5 : 6)) throw Error("missing contours for " + set);
        return { elapsed:performance.now() - start, values:Object.fromEntries(table) };
      }, set);
      console.log(rev || "working", set, elapsed.toFixed(2), "ms");
      if (rev) referenceRadii.set(set, values);
      else if (referenceRadii.size) assert.deepEqual(values, referenceRadii.get(set), "contours differ for " + set);
    }
    assert.deepEqual(errors, []);
    await page.close();
    return;
  }
  await page.waitForSelector("#lfs-preview-lock", { state:"attached" });
  if (visual) {
    await checkImages(page, rev);
    assert.deepEqual(errors, []);
    await page.close();
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  const send = (method, params) => cdp.send(method, params);
  await send("Performance.enable");
  const metrics = async () => Object.fromEntries((await send("Performance.getMetrics")).metrics.map(m => [m.name, m.value]));
  async function memory() {
    await page.waitForTimeout(600);
    await send("HeapProfiler.collectGarbage");
    await page.waitForTimeout(100);
    await send("HeapProfiler.collectGarbage");
    const { nodes, jsEventListeners } = await send("Memory.getDOMCounters");
    const { usedSize } = await send("Runtime.getHeapUsage");
    return { nodes, jsEventListeners, heapKB:Math.round(usedSize/1024),
      detachedBoards: await page.evaluate(() => window.removedBoards.filter(ref => ref.deref()).length) };
  }
  if (profile) await send("Profiler.enable");
  console.log(rev || "working");
  const frames = Number(process.env.FRAMES || 96);
  const phases = ["idle", "hover", "drag", "moves"];
  if (process.argv.includes("--repeat")) phases.push("hover", "drag", "moves");
  for (const phase of phases) {
    await page.waitForTimeout(450);
    if (profile) await send("Profiler.start");
    const before = await metrics();
    const times = await page.evaluate(exercise, { phase, frames });
    const after = await metrics();
    const costs = {};
    for (const key of ["TaskDuration","ScriptDuration","LayoutDuration","RecalcStyleDuration","LayoutCount","RecalcStyleCount"]) {
      costs[key] = +((after[key] - before[key]) * (key.endsWith("Duration") ? 1000 : 1) / frames).toFixed(3);
    }
    console.log(phase, JSON.stringify({ ...times, ...costs }));
    if (profile) console.log(hotspots((await send("Profiler.stop")).profile));
  }
  for (const n of [4,32,32]) {
    await page.evaluate(exercise, { phase:"mount", frames:n });
    const stats = await memory();
    console.log("mount", n, stats);
    if (!rev) assert.equal(stats.detachedBoards, 0, "removed boards must be collectible");
  }
  if (errors.length) throw Error(errors.slice(0,3).join("\n"));
  await page.close();
}

(async () => {
  const rev = process.argv.slice(2).find(arg => !arg.startsWith("--"));
  for (const version of rev ? [rev, null] : [null]) {
    const browser = await chromium.launch({ channel:process.env.CHROME_PATH ? undefined : "chrome",
      executablePath:process.env.CHROME_PATH, headless:true });
    try { await run(browser, version); } finally { await browser.close(); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
