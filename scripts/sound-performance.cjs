// Compare the cost of scheduling real Web Audio voices in Chromium, excluding
// clip preparation, playback time and hardware latency. Optional Git baseline.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || "playwright-core");
const { execFileSync } = require("node:child_process");
const { readFileSync, existsSync } = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");

async function measure() {
  const fx = LichessFlipSound;
  const ctx = new AudioContext({ latencyHint: "interactive" });
  await ctx.resume();
  const sound = { ctxPromise: Promise.resolve(ctx), getVolume: () => .7 };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const results = {};
  const quantile = (list, q) => +list.sort((a,b) => a-b)[Math.floor(q * list.length)].toFixed(2);
  const patches = ["select", "capture", "flip"].map((key, i) => ({
    channel: key, duration: [100, 240, 510][i],
    value: fx.normalize({preset:["tick","impact","air"][i], sync:true}),
  }));
  const render = OfflineAudioContext.prototype.startRendering;
  let renders = [];
  OfflineAudioContext.prototype.startRendering = function () {
    const job = render.call(this);
    renders.push(job);
    return job;
  };
  async function prepare(list) {
    for (const p of list) fx.prepare(p.value, sound, p.duration, false, p.channel);
    await Promise.all(renders);
    renders = [];
    await wait(20);
  }
  async function run(name, list, count = 8, cold = false) {
    const samples = [];
    for (let round = -6; round < 41; round++) {
      if (cold) {
        await prepare(list);
        await prepare(Array.from({ length: 10 }, (_, n) => ({
          channel: "countdown" + n, value: fx.normalize({preset:"tick",duration:130, sync:false}), duration:130,
        })));
      }
      const stops = [];
      const start = performance.now();
      for (let i=0; i<count; i++) {
        const epoch = performance.now();
        for (const p of list) stops.push(fx.play(p.value, epoch, p.duration, false, sound, p));
      }
      const us = (performance.now() - start) * 1000 / count;
      if (round >= 0) samples.push(us);
      if (stops.some(stop => !Number.isFinite(stop?.startTime))) throw Error("unscheduled sound");
      stops.forEach(stop => stop());
      await wait(12);
    }
    results[name] = { medianUs: quantile(samples, .50), p95Us: quantile(samples, .95) };
  }
  await prepare(patches);
  await run("singleSequence", patches, 1);
  await run("preparedBurst", patches);
  for (const p of patches) {
    const lanes = {};
    for (const key of Object.keys(fx.lanes)) {
      lanes[key] = Array.from({length:24}, (_,i) => [i/23,fx.sample(p.value,key,i/23)]);
    }
    p.value = fx.normalize({...p.value,points:lanes});
  }
  await prepare(patches);
  await run("edited24", patches);
  await run("afterCountdown", patches, 1, true);
  if (fx.spreadAt) {
    const spread = Object.fromEntries(Object.keys(fx.lanes).map(key =>
      [key, { amount: 12, points: [[0,100],[.5,50],[1,0]] }]));
    const hover = [{ channel:"hover", duration:700, value:fx.normalize({ preset:"shimmer", spread }) }];
    await prepare(hover);
    await run("randomHoverSixLanes", hover);
  }
  await ctx.close();
  return results;
}

(async () => {
  const browser = await chromium.launch({ executablePath:process.env.CHROME_PATH, headless:true });
  try {
    for (const rev of [process.argv[2], null].filter(v => v !== undefined)) {
      const page = await browser.newPage();
      await page.route("http://localhost/**", route => route.fulfill({
        contentType:"text/html", body:'<button>Start</button>',
        headers:{"Cross-Origin-Opener-Policy":"same-origin","Cross-Origin-Embedder-Policy":"require-corp"},
      }));
      await page.goto("http://localhost/");
      const files = rev ? execFileSync("git", ["-c","safe.directory=" + root.replaceAll("\\","/"), "ls-tree","--name-only",rev], {cwd:root,encoding:"utf8"}).split("\n") : [];
      for (const file of ["sound-reverb.js","flip-sound.js"]) {
        if (rev ? !files.includes(file) : !existsSync(path.join(root,file))) continue;
        const content = rev ? execFileSync("git", ["-c","safe.directory=" + root.replaceAll("\\","/"),"show",rev+":"+file],{cwd:root,encoding:"utf8"}) : readFileSync(path.join(root,file),"utf8");
        await page.addScriptTag({content});
      }
      await page.click("button");
      console.log(rev || "working", await page.evaluate(measure));
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode = 1;});
