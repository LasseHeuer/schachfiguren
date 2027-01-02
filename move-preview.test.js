const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { createServer } = require("node:http");
const { existsSync, mkdtempSync, readFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { test } = require("node:test");

const root = __dirname;
const chromePath = [
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
].find(path => path && existsSync(path));

test("right-click move preview stays visual and restores the live board", {
  skip: !chromePath
}, async t => {
  const html = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/extension.css"><style>
    * { box-sizing: border-box; }
    .material score { font-family: "Segoe UI", sans-serif; font-weight: 300; }
    html, body { width: 512px; height: 512px; margin: 0; overflow: hidden; }
    .main-board, .is2d, .cg-wrap { position: relative; width: 512px; height: 512px; }
    cg-board { position: absolute; inset: 0; display: block; width: 512px; height: 512px; overflow: hidden; }
    piece, square { position: absolute; display: block; width: 12.5%; height: 12.5%; }
    piece { z-index: 2; }
  </style>
  <script id="page-init-data" type="application/json">{"cfg":{"data":{"game":{"fen":"rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1","variant":{"key":"standard"}}}}}</script>
  <script>window.chrome = { runtime: { getURL: path => location.origin + "/" + path } };</script>
  <script src="/colors.js"></script><script src="/settings.js"></script>
  <script src="/ui-icons.js"></script><script src="/board-overlay.js"></script><script src="/move-preview-board.js"></script><script src="/capture-animation.js"></script><script src="/move-preview-motion.js"></script><script src="/snapshot-shortcut.js"></script><script src="/move-preview.js"></script>
  <script src="/highlight-line-preview.js"></script><script src="/threat-coding.js"></script><script src="/king-movement-fields.js"></script>
  <script src="/selected-piece-wedge.js"></script><script src="/last-move-line.js"></script>
  </head><body data-board><div class="main-board analyse__board"><div class="is2d"><div class="cg-wrap orientation-white">
  <cg-board class="turn-white"></cg-board></div></div></div>
  <script>
    const board = document.querySelector("cg-board");
    const files = "abcdefgh";
    const names = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
    window.setBoardFen = (fen, showTurn = true) => {
      board.replaceChildren();
      const [placement, turn] = fen.split(/\\s+/);
      board.className = showTurn ? "turn-" + (turn === "w" ? "white" : "black") : "";
      for (const [row, rank] of placement.split("/").entries()) {
        let col = 0;
        for (const token of rank) {
          if (/^[1-8]$/.test(token)) { col += Number(token); continue; }
        const piece = document.createElement("piece");
        piece.className = (token === token.toUpperCase() ? "white" : "black") + " " + names[token.toLowerCase()];
        piece.dataset.key = files[col] + (8 - row);
        piece.style.left = (col * 12.5) + "%";
        piece.style.top = (row * 12.5) + "%";
        board.append(piece);
        col++;
        }
      }
      let pageData = document.getElementById("page-init-data");
      if (!pageData) {
        pageData = document.createElement("script");
        pageData.id = "page-init-data";
        pageData.type = "application/json";
        document.head.append(pageData);
      }
      pageData.textContent = JSON.stringify({ cfg: { data: { game: { fen, variant: { key: "standard" } } } } });
    };
    window.setBoardFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
    window.previewSettings = LichessSettings.normalize({
      ...LichessSettings.defaults,
      enabled: true,
      userArrowMode: "rightClickPreview", userArrowDashed: false, userArrowCornerRadiusPercent: 25,
      movePreviewLinesEnabled: true, movePreviewTintBackground: false,
      movePreviewMixColor: "oklch(1 0 0)", movePreviewMixPercent: 20,
      boardFieldShape: "bevel", boardRoundPercent: 0, previewSnapshotHoverScale: 1.4,
      boardFlipReplaySlowdownPercent: 100, previewRewindOverlapPercent: 35,
      analysisEnabled: true, threatMouseEnabled: false, defenseHighlightWhiteMixPercent: 35,
      whitePieceColor: "#e03030",
      blackPieceColor: "#3030e0",
      threatColoringEnabled: true,
      kingMovementFieldsEnabled: true,
      markLastMove: true,
      highlightCascadesEnabled: true,
      defenseHighlightEnabled: true,
      attackHighlightEnabled: true,
      defensePreviewThresholdMs: 0,
      highlightCascadeLinesEnabled: true
    });
    document.documentElement.toggleAttribute("data-lfs-move-outline-mode", previewSettings.moveIndicatorMode === "outline");
    document.documentElement.toggleAttribute("data-lfs-square-move-dots", previewSettings.squareMoveDots);
    LichessMovePreview.update(previewSettings);
    LichessThreatCoding.update(previewSettings);
    LichessKingMovementFields.update(previewSettings);
    LichessSelectedPieceWedge.update(previewSettings);
    LichessLastMoveLine.update(previewSettings);
    window.bubbledRightPresses = 0;
    document.addEventListener("pointerdown", event => {
      if (event.button === 2) window.bubbledRightPresses++;
    });
  </script></body></html>`;
  const observerHtml = html
    .replace('  <script src="/highlight-line-preview.js"></script><script src="/threat-coding.js"></script><script src="/king-movement-fields.js"></script>\n  <script src="/selected-piece-wedge.js"></script><script src="/last-move-line.js"></script>', "")
    .replace("    LichessThreatCoding.update(previewSettings);\n    LichessKingMovementFields.update(previewSettings);\n    LichessSelectedPieceWedge.update(previewSettings);\n    LichessLastMoveLine.update(previewSettings);\n", "");

  const zenHtml = html.replace('main-board analyse__board', 'main-board puzzle__board')
    .replace('<body data-board>', '<body data-board><main class="puzzle">')
    .replace('</body>', `
      <div class="material material-top" style="width:28px;height:20px">+1</div>
      <div class="puzzle__feedback play"><div class="view_solution">
        <button class="button button-empty">Hint</button><button class="button button-empty">Solution</button>
      </div></div></main>
      <style>html, body { width:100%; height:100%; background:#262421; color:#eee }</style>
      <script>
        sessionStorage.removeItem("lfs-preview-lock");
        chrome.runtime.onMessage = { addListener() {} };
        window.storageListeners = [];
        chrome.storage = { local: { get(keys, cb) {
          if (Array.isArray(keys)) setTimeout(() => cb({ ...previewSettings, autoZenOnSessionStart:true,
            boardFlipEnabled:false, movePreviewTintBackground:true, movePreviewBackgroundPercent:30,
            moveAnimationDuration:300, moveAnimationTimeDistance:true,
            moveAnimationDistanceFactor:.1, moveAnimationCurve:[.2,0,.6,-90] }), 0);
        }, set() {} }, onChanged: { addListener(fn) { storageListeners.push(fn); } } };
      </script>
      <script src="/move-animation.js"></script><script src="/puzzle-scheduler.js"></script>
      <script src="/puzzle-playlist.js"></script><script src="/content.js"></script></body>`);

  const server = createServer((request, response) => {
    const path = new URL(request.url, "http://localhost").pathname;
    if (path === "/" || path === "/observer" || path === "/zen") {
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      response.end(path === "/zen" ? zenHtml : path === "/observer" ? observerHtml : html);
      return;
    }
    const file = path.slice(1);
    if (/^dist\/figure-radii\/\w+\.json$/.test(file)) {
      response.setHeader("Content-Type", "application/json");
      response.end(readFileSync(join(root, file)));
      return;
    }
    if (path.endsWith(".svg")) {
      response.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
      if (/^\/(system_rund(?:_[234])?|system_eckig|system_pixel|rund|rund_comic)\/[a-z0-9_]+\.svg$/.test(path) && existsSync(join(root, path.slice(1)))) {
        response.end(readFileSync(join(root, path.slice(1))));
        return;
      }
      response.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M 10 10 L 90 90"/></svg>');
      return;
    }
    if (["board-flip.mjs", "extension.css", "colors.js", "settings.js", "ui-icons.js", "board-overlay.js", "move-preview-board.js", "capture-animation.js", "move-preview-motion.js", "snapshot-shortcut.js", "move-preview.js", "move-animation.js", "content.js", "puzzle-playlist.js", "puzzle-scheduler.js", "highlight-line-preview.js", "threat-coding.js", "king-movement-fields.js", "selected-piece-wedge.js", "last-move-line.js"].includes(file)) {
      response.setHeader("Content-Type", file.endsWith(".css") ? "text/css; charset=utf-8" : "text/javascript; charset=utf-8");
      response.end(readFileSync(join(root, file)));
      return;
    }
    response.writeHead(404).end();
  });
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", error => error ? reject(error) : resolve()));
  const profile = mkdtempSync(join(tmpdir(), "lfs-move-preview-"));
  const debugPort = await new Promise((resolve, reject) => {
    const probe = require("node:net").createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(error => error ? reject(error) : resolve(port));
    });
  });
  let browser;
  let socket;
  try {
    browser = spawn(chromePath, [
      "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--no-sandbox",
      "--remote-allow-origins=*", `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`,
      "--window-size=512,512", `http://127.0.0.1:${server.address().port}/`
    ], { stdio: "ignore" });
    let page;
    for (let attempt = 0; attempt < 100; attempt++) {
      if (browser.exitCode !== null) throw new Error(`Chromium exited with ${browser.exitCode}`);
      try {
        page = (await fetch(`http://127.0.0.1:${debugPort}/json/list`).then(response => response.json())).find(target => target.type === "page");
        if (page) break;
      } catch {}
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.ok(page, "Chromium DevTools did not start");
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", reject, { once: true });
    });
    let nextId = 0;
    const pending = new Map();
    const runtimeErrors = [];
    socket.addEventListener("message", event => {
      const message = JSON.parse(event.data);
      if (message.method === "Runtime.exceptionThrown") {
        const details = message.params.exceptionDetails;
        runtimeErrors.push(details.exception?.description ?? details.text);
      }
      if (!message.id) return;
      const request = pending.get(message.id);
      if (!request) return;
      pending.delete(message.id);
      if (message.error) request.reject(new Error(message.error.message));
      else request.resolve(message.result);
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
      const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      return result.result.value;
    };
    const settle = () => evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
    const tapControl = () => evaluate(`(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Control", code: "ControlLeft", ctrlKey: true }));
      return document.dispatchEvent(new KeyboardEvent("keyup", { key: "Control", code: "ControlLeft", cancelable: true }));
    })()`);
    const loadSlot = id => evaluate("document.querySelector('#lfs-preview-snapshots " + (id === "s" ? "[data-base]" : '[data-slot="' + id + '"]') + "').click()");
    const waitForSnapshot = async () => {
      await evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 3000;
        function check() {
          if (!document.querySelector('#lfs-preview-snapshots[aria-busy=true]')) return resolve();
          if (performance.now() > deadline) return reject(new Error("Snapshot replay did not settle"));
          requestAnimationFrame(check);
        }
        check();
      })`);
      await settle();
    };
    const mouse = async (type, x, y, button = "right", buttons = button === "right" ? 2 : 1, modifiers = 0, waitForReturn = true) => {
      await send("Input.dispatchMouseEvent", { type, x, y, button, buttons, modifiers });
      if (waitForReturn && type === "mouseReleased" && button === "left" && !modifiers) {
        await evaluate(`new Promise(resolve => {
          const start = performance.now();
          function check() {
            if (!LichessMovePreview.isActive() || performance.now() - start > 1500) return resolve();
            requestAnimationFrame(check);
          }
          check();
        })`);
      }
    };
    const drag = async (from, to, black = false, alt = false) => {
      const logical = key => ({ col: key.charCodeAt(0) - 97, row: 8 - Number(key[1]) });
      const screen = key => {
        const point = logical(key);
        if (black) { point.col = 7 - point.col; point.row = 7 - point.row; }
        return { x: (point.col + 0.5) * 64, y: (point.row + 0.5) * 64 };
      };
      const button = alt ? "left" : "right";
      const modifiers = alt ? 1 : 0;
      const start = screen(from), end = screen(to);
      await mouse("mousePressed", start.x, start.y, button, alt ? 1 : 2, modifiers);
      await mouse("mouseMoved", end.x, end.y, button, alt ? 1 : 2, modifiers);
      await mouse("mouseReleased", end.x, end.y, button, 0, modifiers);
      await settle();
    };

    await send("Page.enable");
    await send("Runtime.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 512, height: 512, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/` });
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await evaluate("Boolean(window.LichessMovePreview && window.LichessThreatCoding && window.LichessKingMovementFields && window.LichessSelectedPieceWedge && window.LichessLastMoveLine)")) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal(await evaluate("Boolean(window.LichessMovePreview)"), true);

    await t.test("confirming a locked line waits for the slide, plays only its first move and rejects a replaced node", async () => {
      await evaluate(`(() => {
        window.played = [];
        window.LichessZenLayout = { waitForSlide: () => new Promise(resolve => { window.land = resolve; }) };
        LichessMovePreview.update({ ...previewSettings, disableAnimations:true, previewMovePauseMs:120 });
        LichessMovePreview.setLocalPosition('self:42', 1, (uci, commit) => {
          if (commit) played.push([uci, LichessMovePreview.isActive()]);
          return true;
        });
        document.querySelector('#lfs-preview-lock').click();
      })()`);
      try {
        await drag("e2", "e4");
        await drag("e7", "e5");
        await drag("g1", "f3");
        const click = `(() => {
          const button = document.querySelector('#lfs-preview-play');
          if (button.textContent || !button.querySelector('svg') || !button.ariaLabel) throw Error('Expected labelled icon');
          button.dispatchEvent(new PointerEvent('pointerdown', { bubbles:true, button:0 }));
          button.click();
          button.click();
          return [button.dataset.uci, document.querySelector('#lfs-preview-lock').ariaPressed, played.length];
        })()`;
        assert.deepEqual(await evaluate(click), ["e2e4", "false", 0]);
        assert.equal(await evaluate("(async () => { land(); await new Promise(resolve => setTimeout(resolve, 35)); return played.length })()"), 0);
        await evaluate("new Promise(resolve => setTimeout(resolve, 160))");
        assert.deepEqual(await evaluate("played"), [["e2e4", false]]);
        await drag("d2", "d4");
        assert.deepEqual(await evaluate(click), ["d2d4", "false", 1]);
        await evaluate("LichessMovePreview.setLocalPosition('self:42', 2); land()");
        await settle();
        assert.equal(await evaluate("played.length"), 1);
      } finally {
        await evaluate(`LichessMovePreview.restore(); LichessMovePreview.setLocalPosition(null, null);
          delete window.land; delete window.played; delete window.LichessZenLayout;
          LichessMovePreview.update(previewSettings)`);
      }
    });

    await t.test("puzzle confirmation preserves a black underpromotion and checks live Chessground destinations", async () => {
      await evaluate(readFileSync(join(root, "move-preview-main.js"), "utf8"));
      await evaluate(`(() => {
        const fen = '4k3/8/8/8/8/8/p7/4K3 b - - 0 1';
        setBoardFen(fen);
        document.querySelector('.main-board').className = 'main-board puzzle__board';
        window.played = [];
        const ground = { getFen: () => fen.split(' ')[0], state: { turnColor:'black', dom:{ elements:{ board } },
          movable:{ color:'black', dests:new Map([['a2',['a1']]]) } } };
        window.lichess = { chessground:() => ground, puzzle:{ playUci:move => played.push(move) } };
        LichessMovePreview.update({ ...previewSettings, disableAnimations:true, previewMovePauseMs:0 });
      })()`);
      try {
        await drag("a2", "a1");
        await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key:'n' }))");
        assert.equal(await evaluate("document.querySelector('#lfs-preview-play').dataset.uci"), "a2a1n");
        await evaluate("document.querySelector('#lfs-preview-play').click()");
        await settle();
        assert.deepEqual(await evaluate("played"), ["a2a1n"]);
        await drag("e8", "d8");
        assert.equal(await evaluate("!!document.querySelector('#lfs-preview-play:not([hidden])')"), false);
      } finally {
        await evaluate(`LichessMovePreview.restore(); delete window.lichess; delete window.played;
          document.querySelector('.main-board').className = 'main-board analyse__board';
          setBoardFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
          LichessMovePreview.update(previewSettings)`);
      }
    });

    await t.test("right Alt works before page handlers on focused controls and only the lock stays highlighted", async () => {
      const results = await evaluate(`(() => {
        const mode = document.querySelector('#lfs-preview-mode'), lock = document.querySelector('#lfs-preview-lock');
        const colors = () => [getComputedStyle(mode).backgroundColor, getComputedStyle(mode.firstChild).opacity];
        const press = (target, key) => {
          target.focus();
          target.dispatchEvent(new KeyboardEvent('keydown', { bubbles:true, cancelable:true, ...key }));
          return lock.ariaPressed;
        };
        const range = document.createElement('input'), text = document.createElement('textarea');
        range.type = 'range';
        document.body.append(range, text);
        const block = event => event.stopImmediatePropagation();
        document.addEventListener('keydown', block, true);
        try {
          const base = colors();
          mode.click();
          const equal = JSON.stringify(base) === JSON.stringify(colors());
          mode.click();
          const alt = { key:'Alt', location:2 };
          return [equal, press(mode, alt), press(mode, { ...alt, repeat:true }), press(text, alt),
            press(range, { key:'AltGraph', ctrlKey:true, altKey:true }), press(mode, { key:'Alt', location:1 })];
        } finally {
          range.remove(); text.remove(); mode.blur();
          document.removeEventListener('keydown', block, true);
          if (lock.ariaPressed === 'true') lock.click();
        }
      })()`);
      assert.deepEqual(results, [true, "true", "true", "true", "false", "false"]);
    });

    await t.test("AltGr reuses one aligned tint without rebuilding or measuring the layers", async () => {
      await settle();
      const result = await evaluate(`(() => {
        const wrapper = board.closest(".cg-wrap");
        const tint = wrapper.querySelector(".lfs-preview-tint");
        const observer = new MutationObserver(() => {});
        observer.observe(wrapper, { childList: true });
        const rect = wrapper.getBoundingClientRect;
        let reads = 0;
        wrapper.getBoundingClientRect = function() { reads++; return rect.call(this); };
        const press = repeat => document.dispatchEvent(new KeyboardEvent("keydown", {
          key: "AltGraph", code: "AltRight", repeat
        }));
        try {
          press(false);
          press(true);
          const same = document.getElementById("lfs-move-preview-mix") === tint;
          const opacity = getComputedStyle(tint).opacity;
          press(false);
          return [same, Number(opacity), Number(getComputedStyle(tint).opacity), reads,
            observer.takeRecords().length, sessionStorage.getItem("lfs-preview-lock")];
        } finally {
          observer.disconnect();
          wrapper.getBoundingClientRect = rect;
          document.querySelector('#lfs-preview-lock[aria-pressed=true]')?.click();
        }
      })()`);
      assert.deepEqual(result, [true, await evaluate("previewSettings.movePreviewMixPercent / 100"), 0, 0, 0, "0"]);
    });

    await t.test("lock tint, native selection and continuation across preview inputs", async () => {
      const toggle = () => evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{code:'AltRight',key:'AltGraph'}))");
      const click = async (y, alt = 0) => {
        await mouse("mousePressed", 288, y, "left", 1, alt);
        await mouse("mouseReleased", 288, y, "left", 0, alt, false);
        await settle();
      };
      const has = key => evaluate(`!!document.querySelector('#lfs-move-preview piece[data-key=${key}]')`);
      const mixCount = () => evaluate("document.querySelectorAll('#lfs-move-preview-mix').length");
      try {
        await toggle();
        assert.equal(await mixCount(), 1);
        await toggle();
        assert.equal(await mixCount(), 0);
        for (const alt of [1, 0]) {
          await evaluate(`document.querySelector('cg-board').addEventListener('mousedown', () => {
            const square = document.createElement('square');
            square.className = 'selected';
            square.style.transform = 'translate(400%,600%)';
            document.querySelector('cg-board').append(square);
          }, { once: true })`);
          await click(416);
          if (!alt) await toggle();
          await click(288, alt);
          assert.equal(await has("e4"), true);
          assert.equal(await mixCount(), 1);
          await evaluate("LichessMovePreview.restore(); document.querySelector('cg-board > square.selected').remove()");
          if (!alt) await toggle();
        }
        for (const alt of [false, true]) {
          await drag("e2", "e4", false, alt);
          await evaluate(`{
            const button = document.querySelector('#lfs-preview-lock');
            button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
            button.click();
          }`);
          await click(96);
          await click(224);
          assert.equal(await has("e4"), true);
          assert.equal(await has("e5"), true);
          await toggle();
          await toggle();
          await settle();
          assert.equal(await has("e5"), true);
          await evaluate("LichessMovePreview.restore()");
          await toggle();
        }
      } finally {
        await evaluate("document.querySelector('cg-board > square.selected')?.remove(); LichessMovePreview.restore(); document.querySelector('#lfs-preview-lock[aria-pressed=true]')?.click()");
      }
    });

    await t.test("Alt clicks and locked clicks preview moves without changing the board", async () => {
      const click = async (y, modifiers) => {
        await mouse("mousePressed", 288, y, "left", 1, modifiers);
        await mouse("mouseReleased", 288, y, "left", 0, modifiers, false);
        await settle();
      };
      try {
        await click(416, 1);
        assert.equal(await evaluate("LichessMovePreview.isActive()"), true);
        await click(288, 1);
        assert.equal(await evaluate("!!document.querySelector('#lfs-move-preview piece.white.pawn[data-key=e4]')"), true);
        await evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{code:'AltRight',key:'AltGraph',ctrlKey:true,altKey:true}))");
        assert.equal(await evaluate("document.querySelector('#lfs-preview-lock').ariaPressed"), "true");
        await click(96, 0);
        const glide = await evaluate(`(async () => {
          const piece = document.querySelector('.lfs-move-preview-drag-piece');
          const frame = () => new Promise(requestAnimationFrame);
          const center = () => piece.getBoundingClientRect().top + 32;
          const move = y => board.dispatchEvent(new PointerEvent('pointermove', {
            bubbles: true, pointerType: 'mouse', clientX: 270, clientY: y
          }));
          move(210);
          const start = await frame();
          while (center() < 125 && performance.now() - start < 500) await frame();
          const midway = center();
          move(290);
          await frame();
          const turning = center();
          while (Math.abs(center() - 96) > 0.1 && performance.now() - start < 1000) await frame();
          return { midway, turning, end: center(), top: piece.style.top };
        })()`);
        assert.ok(glide.midway > 96 && glide.midway < 224, "pawn glides between e7 and e5");
        assert.ok(glide.turning > 96 && glide.turning < 224, "a reversal continues from the moving piece");
        assert.ok(Math.abs(glide.end - 96) < 0.2, "an invalid target returns the pawn to e7");
        assert.equal(glide.top, "18.75%", "the layout box remains anchored on e7");
        await mouse("mouseMoved", 270, 210, "none", 0);
        await settle();
        await click(224, 0);
        assert.equal(await evaluate("!!document.querySelector('#lfs-move-preview piece.black.pawn[data-key=e5]')"), true);
        await evaluate(`{
          const button = document.querySelector('#lfs-preview-lock');
          button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
          button.click();
        }`);
        assert.equal(await evaluate("LichessMovePreview.isActive()"), true);
        await evaluate(`new Promise(resolve => {
          const start = performance.now();
          function check() {
            if (!LichessMovePreview.isActive() || performance.now() - start > 2000) return resolve();
            requestAnimationFrame(check);
          }
          check();
        })`);
        assert.equal(await evaluate("LichessMovePreview.isActive()"), false);
        assert.equal(await evaluate("!!document.querySelector('cg-board.turn-white piece.white.pawn[data-key=e2]')"), true);
      } finally {
        await evaluate("document.querySelector('#lfs-preview-lock[aria-pressed=true]')?.click(); LichessMovePreview.restore()");
      }
    });

    await t.test("both hover modes ignore edge tremors while Alt clicks use the exact square", async () => {
      const click = async y => {
        await mouse("mousePressed", 288, y, "left", 1, 1);
        await mouse("mouseReleased", 288, y, "left", 0, 1);
        await settle();
      };
      try {
        await evaluate(`for (const row of [6, 5, 4]) {
          const square = document.createElement('square');
          square.className = row === 6 ? 'selected' : 'move-dest';
          square.style.transform = 'translate(400%, ' + row * 100 + '%)';
          board.append(square);
        }`);
        await settle();
        const path = [352, 321, 319, 321, 319, 315, 321, 325, 319];
        const expected = [5, 5, 5, 5, 5, 4, 4, 5, 5];
        for (const preview of [false, true]) {
          if (preview) {
            await evaluate("board.querySelectorAll('square.selected, square.move-dest').forEach(node => node.remove())");
            await settle();
            await click(416);
          }
          const rows = [];
          for (const y of path) {
            await mouse("mouseMoved", 288, y, "none", 0);
            await settle();
            rows.push(await evaluate(`LichessThreatCoding.getInteractionPreview(
              ${preview ? "document.querySelector('#lfs-move-preview')" : "board"})?.target.row`));
          }
          assert.deepEqual(rows, expected, preview ? "Alt preview" : "normal hover");
        }
        await click(319);
        assert.ok(await evaluate("!!document.querySelector('#lfs-move-preview piece.white.pawn[data-key=e4]')"));
      } finally {
        await evaluate("LichessMovePreview.restore(); board.querySelectorAll('square.selected, square.move-dest').forEach(node => node.remove())");
        await settle();
      }
    });

    await t.test("preview hover crosses diagonals and short knight gaps without accepting an invalid click", async () => {
      const click = async (x, y) => {
        await mouse("mousePressed", x, y, "left", 1, 1);
        await mouse("mouseReleased", x, y, "left", 0, 1);
        await settle();
      };
      const hover = async (x, y) => {
        await mouse("mouseMoved", x, y, "none", 0);
        await settle();
      };
      const target = () => evaluate("document.querySelector('#lfs-move-preview .lfs-move-preview-candidate-piece')?.dataset.key");
      try {
        await evaluate(`LichessMovePreview.update({ ...previewSettings, disableAnimations: true });
          setBoardFen("4k3/8/8/8/8/8/8/B3K3 w - - 0 1")`);
        await settle();
        await click(32, 480);
        await hover(96, 416);
        assert.equal(await target(), "b2");
        await hover(125, 380);
        assert.ok(["b2", "c3"].includes(await target()), "crossing the corner must not pull the bishop back to a1");
        await hover(160, 352);
        assert.equal(await target(), "c3");
        assert.deepEqual(await evaluate(`(() => {
          const box = document.querySelector('.lfs-move-preview-drag-piece').getBoundingClientRect();
          return [box.left, box.top];
        })()`), [128, 320]);
        await hover(125, 380);
        await click(125, 380);
        assert.equal(await evaluate("LichessMovePreview.isActive()"), false, "b3 cannot commit a bishop move");
        await evaluate('setBoardFen("4k3/8/8/8/4N3/8/8/4K3 w - - 0 1")');
        await settle();
        await click(288, 288);
        await hover(224, 160);
        await hover(288, 160);
        assert.equal(await target(), "d6");
        await evaluate("new Promise(resolve => setTimeout(resolve, 300))");
        assert.equal(await target(), "e4", "a stationary knight gap expires");
      } finally {
        await evaluate(`LichessMovePreview.restore(); LichessMovePreview.update(previewSettings);
          setBoardFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1")`);
        await settle();
      }
    });

    await t.test("Control saves per game and node, AltGr reopens without a prompt and game end clears every node", async () => {
      const viewport = width => send("Emulation.setDeviceMetricsOverride", { width, height: 512, deviceScaleFactor: 1, mobile: false });
      const key = name => evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', {
        key: '${name}', bubbles: true, cancelable: true
      }))`);
      const click = async (x, y) => {
        await mouse("mouseMoved", x, y, "none", 0);
        for (const type of ["mousePressed", "mouseReleased"]) {
          await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
        }
        await settle();
      };
      const status = () => evaluate(`[
        document.querySelector('#lfs-preview-lock').ariaPressed, sessionStorage.getItem('lfs-preview-lock') ?? "0",
        document.querySelectorAll('#lfs-preview-snapshots [data-slot]').length,
        document.querySelectorAll('#lfs-preview-lock-prompt:modal').length,
        document.querySelector('#lfs-move-preview')?.dataset.position ?? null
      ]`);
      await viewport(800);
      await evaluate(`document.documentElement.style.width = document.body.style.width = '800px';
        LichessMovePreview.update({ ...previewSettings, disableAnimations: true });
        for (const color of ['w', 'b']) document.documentElement.style.setProperty('--lfs-piece-' + color + 'n',
          'url(/' + LichessSettings.getPieceAsset(previewSettings, color, 'n') + ')')`);
      try {
        await drag("e2", "e4");
        await click(760, 470);
        assert.equal(await evaluate("LichessMovePreview.isActive()"), false, "the base alone is not a saved slot");
        await drag("e2", "e4");

        const local = async (id, node) => {
          await evaluate("LichessMovePreview.setLocalPosition('self:" + id + "'," + node + ")");
          await settle();
        };
        await local(1, 0);
        await key("AltGraph");
        await drag("e2", "e4");
        for (const digit of "0123456789") assert.equal(await key(digit), true);
        assert.equal((await status())[2], 0);
        assert.equal(await tapControl(), false);
        const e4 = (await status())[4];
        await drag("e7", "e5");
        await tapControl();
        const e5 = (await status())[4];
        await click(760, 470);
        assert.equal((await status())[2], 2);
        await key("AltGraph");
        assert.deepEqual(await status(), ["false","0",0,0,null]);
        await key("AltGraph");
        assert.deepEqual((await status()).slice(0,4), ["true","1",2,0]);
        await loadSlot("1");
        assert.equal((await status())[4], e4);
        await loadSlot("2");
        assert.equal((await status())[4], e5);
        await key("ArrowLeft");
        assert.equal((await status())[4], e4);
        await local(1, 4);
        assert.equal((await status())[2], 0);
        await drag("d2", "d4");
        await tapControl();
        await local(2, 0);
        assert.equal((await status())[2], 0);
        await drag("g1", "f3");
        await tapControl();
        await local(1, 0);
        assert.equal((await status())[2], 2);
        await local(1, 4);
        assert.equal((await status())[2], 1);
        await evaluate("LichessMovePreview.endGame('self:1')");
        assert.equal((await status())[2], 0);
        await local(1, 0);
        assert.equal((await status())[2], 0);
        await local(2, 0);
        assert.equal((await status())[2], 1);

      } finally {
        await evaluate(`LichessMovePreview.endGame(); LichessMovePreview.setLocalPosition(null,null); LichessMovePreview.update(previewSettings);
          document.querySelector('#lfs-preview-lock[aria-pressed=true]')?.click();
          document.documentElement.removeAttribute('data-lfs-zen-mode');
          for (const color of ['w', 'b']) document.documentElement.style.removeProperty('--lfs-piece-' + color + 'n');
          document.documentElement.style.width = document.body.style.width = ''`);
        await viewport(512);
        await settle();
      }
    });

    await t.test("snapshot tiles and Control recall independent branches, including from the preview base", async () => {
      const viewport = width => send("Emulation.setDeviceMetricsOverride", { width, height: 512, deviceScaleFactor: 1, mobile: false });
      const key = (key, options = {}) => evaluate(`document.dispatchEvent(new KeyboardEvent("keydown", {
        key: ${JSON.stringify(key)}, bubbles: true, cancelable: true, ...${JSON.stringify(options)}
      }))`);
      const position = () => evaluate("document.querySelector('#lfs-move-preview').dataset.position");
      const panel = "#lfs-preview-snapshots";
      const occupied = () => evaluate(`[...document.querySelectorAll('${panel} [data-slot]')].map(b => b.dataset.slot)`);
      const center = slot => evaluate(`(() => {
        const button = document.querySelector('${panel} ${slot === "+" ? ".lfs-snapshot-add" : slot ? '[data-slot="' + slot + '"]' : "[data-base]"}');
        const { left, top, width, height } = button.getBoundingClientRect();
        return [left + width / 2, top + height / 2];
      })()`);
      const hover = async slot => {
        const [x, y] = slot === "board" ? [288, 288] : await center(slot);
        await mouse("mouseMoved", x, y, "none", 0);
        await waitForSnapshot();
      };
      const click = async slot => {
        const [x, y] = await center(slot);
        for (const type of ["mousePressed", "mouseReleased"]) {
          await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
        }
        await settle();
      };
      await viewport(720);
      await evaluate("document.documentElement.style.width = document.body.style.width = '720px'");
      try {
        assert.equal(await key("1"), true);
        await drag("e2", "e4");
        const e4 = await position();
        assert.deepEqual(await evaluate(`(() => {
          const panel = document.querySelector('${panel}');
          const buttons = [...panel.querySelectorAll("button")];
          const base = panel.querySelector("[data-base]");
          return [buttons.length, base.querySelectorAll('piece').length, !!base.querySelector('svg.lfs-icon path'),
            base.getBoundingClientRect().width, base.getBoundingClientRect().height,
            base.getBoundingClientRect().left - board.getBoundingClientRect().right,
            buttons.every(b => getComputedStyle(b).outlineStyle === "none" && getComputedStyle(b).borderWidth === "0px")];
        })()`), [2, 0, true, 28, 28, 32, true]);
        assert.equal(await key("1", { repeat: true }), true);
        assert.equal(await key("s"), true);
        assert.equal(await key("Control", { repeat: true }), true);
        assert.equal(await key("1", { ctrlKey: true }), true);
        assert.equal(await key("Control", { isComposing: true }), true);
        assert.equal(await key("ArrowUp", { shiftKey: true }), true);
        assert.equal(await position(), e4);
        for (const arrow of ["ArrowDown", "ArrowUp"]) {
          assert.equal(await key(arrow), false);
          assert.match(await position(), /\/PPPPPPPP\/RNBQKBNR w$/);
          assert.equal(await key("ArrowRight"), false);
          assert.equal(await position(), e4, "the preview keeps its moves when jumping to the base");
        }
        assert.equal(await evaluate(`(() => {
          const input = document.createElement('textarea');
          document.body.append(input);
          const allowed = input.dispatchEvent(new KeyboardEvent('keydown', { key: '2', bubbles: true, cancelable: true }));
          input.remove();
          return allowed;
        })()`), true);
        assert.deepEqual(await occupied(), []);
        assert.equal(await tapControl(), false);
        await drag("e7", "e5");
        const e5 = await position();
        await click("+");
        assert.deepEqual(await occupied(), ["1", "2"]);
        assert.deepEqual(await evaluate(`[...document.querySelectorAll('${panel} .lfs-snapshot-board')].map(b =>
          [...b.querySelectorAll('piece.pawn')].filter(p => p.dataset.key.startsWith('e')).map(p => p.dataset.key))`),
          [["e7", "e4"], ["e5", "e4"]]);
        await loadSlot("1");
        assert.equal(await position(), e4);
        await drag("c7", "c5");
        const c5 = await position();
        assert.notEqual(c5, e5);
        await hover("2");
        assert.equal(await position(), e5);
        await hover("1");
        assert.equal(await position(), e4);
        assert.equal(await evaluate("document.querySelectorAll('#lfs-move-preview .lfs-move-preview-paths path').length"), 1);
        await hover("+");
        assert.equal(await position(), c5, "the plus button returns to the unsaved line");
        await hover();
        assert.match(await position(), /8\/PPPPPPPP\/RNBQKBNR w$/);
        await hover("board");
        assert.equal(await position(), c5, "leaving Basis restores the working variation");
        await tapControl();
        await click();
        assert.match(await position(), /8\/PPPPPPPP\/RNBQKBNR w$/);
        assert.equal(await evaluate(`document.querySelector('${panel} .lfs-snapshot-add').disabled`), true);
        await tapControl();
        assert.deepEqual(await occupied(), ["1", "2", "3"]);
        await drag("d2", "d4");
        await hover("2");
        await click("2");
        await hover("board");
        assert.equal(await position(), e5);
        assert.equal(await evaluate("document.querySelectorAll('#lfs-move-preview .lfs-move-preview-paths path').length"), 2);
        await hover("1");
        await loadSlot("3");
        await hover("board");
        assert.equal(await position(), c5);
        await loadSlot("s");
        await drag("g1", "f3");
        await loadSlot("2");
        assert.equal(await position(), e5);
        await drag("g1", "f3");
        assert.match(await position(), /5N2\/PPPP1PPP\/RNBQKB1R b$/);
        assert.equal(await evaluate("!!board.querySelector('piece[data-key=e2]')"), true);
        await key("Escape");
        assert.equal(await evaluate(`!!document.querySelector('${panel}')`), false);
        assert.equal(await tapControl(), true);
        await evaluate("LichessMovePreview.endGame()");
        await drag("d2", "d4");
        assert.deepEqual(await occupied(), []);
        await tapControl();
        await click("+");
        assert.deepEqual(await occupied(), ["1", "2"]);
        await evaluate(`for (let i = 0; i < 8; i++) document.querySelector('${panel} .lfs-snapshot-add').click()`);
        await drag("d7", "d5");
        const d5 = await position();
        await click("+");
        assert.deepEqual(await occupied(), ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"]);
        await loadSlot("s");
        await hover("11");
        assert.equal(await position(), d5);
        await click("11");
        await hover("board");
        assert.equal(await position(), d5);
        await evaluate(`Promise.all(document.querySelector('${panel}').getAnimations({subtree:true}).map(a => a.finished))`);
        assert.deepEqual(await evaluate(`(() => {
          LichessMovePreview.update({ ...previewSettings, previewSnapshotWidthPx: 144 });
          const panel = document.querySelector('${panel}');
          const list = panel.querySelector('.lfs-snapshot-list');
          return [list.scrollHeight <= list.clientHeight, list.scrollWidth <= list.clientWidth,
            panel.getBoundingClientRect().bottom <= board.getBoundingClientRect().bottom,
            [...panel.querySelectorAll('.lfs-snapshot-board')].every(b => b.offsetWidth >= 28 && b.offsetWidth < 96),
            panel.querySelectorAll('[data-slot]').length];
        })()`), [true, true, true, true, 11]);
      } finally {
        await evaluate("LichessMovePreview.endGame(); LichessMovePreview.restore(); LichessMovePreview.update(previewSettings); document.documentElement.style.width = document.body.style.width = ''");
        await viewport(512);
        await settle();
      }
    });

    const clickSnapshotButton = async selector => {
      const [x, y] = await evaluate(`(() => {
        const rect = document.querySelector('#lfs-preview-snapshots ${selector}').getBoundingClientRect();
        return [rect.left + rect.width / 2, rect.top + rect.height / 2];
      })()`);
      await mouse("mouseMoved", x, y, "none", 0);
      for (const type of ["mousePressed", "mouseReleased"]) {
        await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
      }
      await settle();
      return [x, y];
    };

    await t.test("saving a snapshot keeps the new turn when a different branch moves under the plus button", async () => {
      const viewport = width => send("Emulation.setDeviceMetricsOverride", { width, height: 512, deviceScaleFactor: 1, mobile: false });
      const key = name => evaluate(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "${name}" }))`);
      const position = () => evaluate("document.querySelector('#lfs-move-preview').dataset.position");
      await viewport(900);
      await evaluate("document.documentElement.style.width = document.body.style.width = '900px'");
      try {
        await drag("e2", "e4");
        await tapControl();
        await loadSlot("s");
        await drag("d2", "d4");
        const d4 = await position();
        await tapControl();
        await loadSlot("1");
        await drag("e7", "e5");
        await tapControl();
        await loadSlot("1");
        await drag("c7", "c5");
        const c5 = await position();
        const [x, y] = await clickSnapshotButton(".lfs-snapshot-add");
        assert.equal(await evaluate(`document.elementFromPoint(${x}, ${y}).dataset.slot`), "2");
        assert.equal(await position(), c5);
        assert.equal(await evaluate("board.dataset.lfsMovePreviewTurn"), "white");
        await mouse("mouseMoved", x + 1, y, "none", 0);
        await waitForSnapshot();
        assert.equal(await position(), d4);
        await loadSlot("4");
        assert.equal(await position(), c5);
        await drag("g1", "f3");
        assert.match(await position(), /5N2\/PPPP1PPP\/RNBQKB1R b$/);
      } finally {
        await evaluate("LichessMovePreview.endGame(); LichessMovePreview.restore(); document.documentElement.style.width = document.body.style.width = ''");
        await viewport(512);
        await settle();
      }
    });

    await t.test("Control saves the visible reply and its turn while a clicked piece previews a legal target", async () => {
      const key = name => evaluate(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "${name}" }))`);
      const position = () => evaluate("document.querySelector('#lfs-move-preview').dataset.position");
      const viewport = width => send("Emulation.setDeviceMetricsOverride", { width, height: 512, deviceScaleFactor: 1, mobile: false });
      const preview = async (x, y, toX, toY) => {
        await mouse("mousePressed", x, y, "left", 1, 1);
        await mouse("mouseReleased", x, y, "left", 0, 1);
        await mouse("mouseMoved", toX, toY, "none", 0);
        await settle();
      };
      await viewport(900);
      await evaluate("document.documentElement.style.width = document.body.style.width = '900px'");
      try {
        await drag("e2", "e4");
        await tapControl();
        await preview(288, 96, 288, 224); // e7-e5
        const e5 = await position();
        assert.match(e5, /4p3\/4P3\/8\/PPPP1PPP\/RNBQKBNR w$/);
        await tapControl();
        assert.deepEqual(await evaluate(`(() => {
          const tile = document.querySelector('#lfs-preview-snapshots [data-slot="2"]');
          return [tile.dataset.parent, tile.style.getPropertyValue("--lfs-snapshot-turn"),
            !!tile.querySelector("piece.black.pawn[data-key=e5]")];
        })()`), ["1", "var(--lfs-white-piece-color)", true]);
        await mouse("mouseMoved", 288, 160, "none", 0);
        await settle();
        assert.match(await position(), /4p3\/8\/4P3\/8\/PPPP1PPP\/RNBQKBNR w$/, "selection can still preview e6");
        await loadSlot("1");
        assert.equal(await evaluate("board.dataset.lfsMovePreviewTurn"), "black");
        await loadSlot("2");
        assert.equal(await position(), e5);
        assert.equal(await evaluate("board.dataset.lfsMovePreviewTurn"), "white");
        await key("ArrowLeft");
        assert.equal(await evaluate("board.dataset.lfsMovePreviewTurn"), "black");
        await key("ArrowRight");
        assert.equal(await position(), e5);
        await drag("d7", "d5");
        assert.equal(await position(), e5, "Black cannot move twice");
        await preview(416, 480, 352, 352); // g1-f3
        const nf3 = await position();
        assert.match(nf3, /5N2\/PPPP1PPP\/RNBQKB1R b$/);
        await tapControl();
        await loadSlot("2");
        await evaluate("board.closest('.cg-wrap').classList.replace('orientation-white', 'orientation-black')");
        await settle();
        await clickSnapshotButton('[data-slot="3"]');
        await mouse("mouseMoved", 256, 256, "none", 0);
        await settle();
        assert.equal(await position(), nf3);
        assert.equal(await evaluate("board.dataset.lfsMovePreviewTurn"), "black");
        await drag("d2", "d4", true);
        assert.equal(await position(), nf3, "White cannot move twice");
        await drag("b8", "c6", true);
        assert.match(await position(), /^r1bqkbnr\/pppp1ppp\/2n5\/.* w$/);
      } finally {
        await evaluate(`LichessMovePreview.endGame(); LichessMovePreview.restore();
          board.closest('.cg-wrap').classList.replace('orientation-black', 'orientation-white');
          document.documentElement.style.width = document.body.style.width = ''`);
        await viewport(512);
        await settle();
      }
    });

    await t.test("snapshot fields match the preview and hover only outlines the side to move", async () => {
      const viewport = height => send("Emulation.setDeviceMetricsOverride", { width: 512, height, deviceScaleFactor: 1, mobile: false });
      await viewport(720);
      await evaluate(`(() => {
        const root = document.documentElement;
        const css = document.createElement("style");
        css.id = "snapshot-test-style";
        css.textContent = 'html, body { height:720px; background:#111; } .main-board { margin: .5px 0 0 .5px; }' +
          'cg-board::before { content:""; position:absolute; inset:0; }' +
          'html { --lfs-board-outer-clip:inset(0 round 5%); --lfs-board-outer-radius:5%; --lfs-board-corner-shape:round;' +
          '--lfs-board-bevel-mask:radial-gradient(black 70%, transparent 71%);' +
          '--lfs-white-piece-color:#f08020; --lfs-black-piece-color:#2040c0; }';
        document.head.append(css);
        for (const name of ["board-bevel", "remove-gradients", "remove-rounded-corners", "remove-outlines"]) {
          root.setAttribute("data-lfs-" + name, "");
        }
      })()`);
      const appearance = selector => evaluate(`(() => {
        const button = document.querySelector('#lfs-preview-snapshots ${selector}');
        const diagram = button.querySelector('.lfs-snapshot-board');
        const edge = getComputedStyle(button, '::after');
        return [edge.borderWidth, edge.borderColor, edge.borderRadius, diagram && getComputedStyle(diagram, '::after').backgroundColor,
          getComputedStyle(button).backgroundColor, getComputedStyle(button).filter];
      })()`);
      const sameFields = () => evaluate(`(() => {
        const mini = document.querySelector('#lfs-preview-snapshots button:hover .lfs-snapshot-board');
        const main = document.querySelector('#lfs-move-preview');
        const fields = element => {
          const gap = getComputedStyle(element), squares = getComputedStyle(element, "::before");
          return [gap.clipPath, gap.backgroundColor, gap.backgroundImage, squares.maskImage, squares.maskSize,
            squares.backgroundImage, squares.backgroundPosition, squares.backgroundSize, squares.backgroundColor];
        };
        const values = fields(mini);
        return [JSON.stringify(values) === JSON.stringify(fields(main)), values[0], values[3] !== "none",
          values[5] !== "none", mini.hasAttribute("data-lfs-threat-board")];
      })()`);
      try {
        await drag("e2", "e4");
        await evaluate("document.querySelector('.lfs-snapshot-add').click()");
        await settle();
        assert.deepEqual(await evaluate(`[...document.querySelectorAll('#lfs-preview-snapshots button')].map(button =>
          [button.textContent, button.offsetHeight, button.getAttribute("aria-keyshortcuts")])`),
          [["", 28, null], ["", 96, null], ["", 96, "Control"]]);
        assert.equal(await evaluate("document.querySelector('#lfs-preview-snapshots :is([data-base], [data-slot])[title]')"), null);
        const resting = await appearance("[data-slot]");
        assert.deepEqual(resting.slice(0, 2), ["1px", "rgba(255, 255, 255, 0.65)"]);
        assert.equal(resting[5], "none");
        // Check the painted stroke. At half-pixel offsets a clipped border
        // can lose two edges despite reporting the correct computed width.
        const bounds = await evaluate("document.querySelector('#lfs-preview-snapshots [data-slot]').getBoundingClientRect().toJSON()");
        assert.deepEqual([bounds.x % 1, bounds.y % 1], [.5, .5]);
        const { data } = await send("Page.captureScreenshot", { format: "png", clip: {
          x: Math.floor(bounds.x) - 2, y: Math.floor(bounds.y) - 2, width: 101, height: 101, scale: 1
        } });
        const edges = await evaluate(`(async () => {
          const image = new Image();
          image.src = "data:image/png;base64,${data}";
          await image.decode();
          const ctx = document.createElement('canvas').getContext('2d');
          ctx.drawImage(image, 0, 0);
          const white = (x, y, dx, dy) => Math.max(...Array.from({ length: 5 }, (_, i) =>
            Math.min(...ctx.getImageData(x + dx * i, y + dy * i, 1, 1).data)));
          return [white(0,50,1,0), white(50,0,0,1), white(96,50,1,0), white(50,96,0,1)];
        })()`);
        assert.ok(Math.min(...edges) > 170 && Math.max(...edges) - Math.min(...edges) < 25, edges.join(", "));
        await mouse("mouseMoved", 85, 580, "none", 0);
        await settle();
        const hovered = await appearance("[data-slot]");
        assert.deepEqual(hovered.slice(0, 3), ["1px", "rgb(32, 64, 192)", "5%"]);
        assert.deepEqual(hovered.slice(3), resting.slice(3));
        assert.deepEqual(await sameFields(), [true, "inset(0px round 5%)", true, true, true]);
        await mouse("mouseMoved", 14, 558, "none", 0);
        await waitForSnapshot();
        assert.deepEqual(await appearance("[data-slot]"), resting);
        assert.deepEqual((await appearance("[data-base]")).slice(0, 2), ["1px", "rgb(240, 128, 32)"]);
        await mouse("mouseMoved", 85, 580, "none", 0);
        await waitForSnapshot();
        assert.deepEqual(await sameFields(), [true, "inset(0px round 5%)", true, true, true]);
        await evaluate("LichessThreatCoding.update({ ...previewSettings, threatColoringEnabled: false })");
        await settle();
        assert.deepEqual(await sameFields(), [true, "inset(0px round 5%)", true, true, false]);
        await evaluate("document.documentElement.setAttribute('data-lfs-monochrome-board', '')");
        assert.deepEqual(await sameFields(), [true, "inset(0px round 5%)", true, false, false]);
        await evaluate("LichessThreatCoding.update({ ...previewSettings, monochromeBoard: true })");
        await settle();
        assert.deepEqual(await sameFields(), [true, "inset(0px round 5%)", true, true, true]);
        for (const type of ["mousePressed", "mouseReleased"]) {
          await send("Input.dispatchMouseEvent", { type, x: 14, y: 558, button: "left", clickCount: 1 });
        }
        await mouse("mouseMoved", 288, 288, "none", 0);
        for (const type of ["keyDown", "keyUp"]) {
          await send("Input.dispatchKeyEvent", { type, key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
        }
        await settle();
        assert.equal((await appearance("[data-base]"))[0], "0px", "mouse focus must not leave a second outline");
        assert.deepEqual((await appearance("[data-slot]")).slice(0, 2), resting.slice(0, 2));
      } finally {
        await evaluate(`LichessMovePreview.endGame(); LichessMovePreview.restore();
          document.getElementById("snapshot-test-style").remove();
          for (const name of ["board-bevel", "remove-gradients", "remove-rounded-corners", "remove-outlines", "monochrome-board"]) {
            document.documentElement.removeAttribute("data-lfs-" + name);
          }
          LichessThreatCoding.update(previewSettings);`);
        await viewport(512);
        await settle();
      }
    });

    await t.test("snapshot branches grow in rows and arrow steps track the nearest saved ancestor", async () => {
      const viewport = width => send("Emulation.setDeviceMetricsOverride", { width, height: 512, deviceScaleFactor: 1, mobile: false });
      const key = name => evaluate(`document.dispatchEvent(new KeyboardEvent("keydown", {
        key: "${name}", bubbles: true, cancelable: true
      }))`);
      const origin = () => evaluate(`[...document.querySelectorAll('#lfs-preview-snapshots [aria-current=true]')]
        .map(tile => tile.dataset.slot ?? "s").join(",")`);
      const position = () => evaluate("document.querySelector('#lfs-move-preview').dataset.position");
      await viewport(1000);
      await evaluate("document.documentElement.style.width = document.body.style.width = '1000px'");
      try {
        assert.equal(await key("ArrowLeft"), true);
        await drag("e2", "e4");
        await tapControl();
        await drag("e7", "e5");
        assert.equal(await origin(), "1");
        await tapControl();
        const e5 = await position();
        await drag("g1", "f3");
        await tapControl();
        await loadSlot("1");
        await drag("c7", "c5");
        await tapControl();
        await loadSlot("s");
        await drag("d2", "d4");
        assert.equal(await origin(), "s");
        await tapControl();
        await loadSlot("2");
        await drag("f1", "c4");
        await evaluate("document.querySelector('.lfs-snapshot-add').click()");
        const bishop = await position();
        await drag("b8", "c6");
        const tip = await position();
        assert.equal(await origin(), "6");
        await key("ArrowUp");
        assert.equal(await position(), bishop, "first go back to the snapshot the extra move came from");
        await key("ArrowRight");
        assert.equal(await position(), tip, "returning to the snapshot keeps the new move available");
        assert.deepEqual(await evaluate(`(() => {
          const slots = [...document.querySelectorAll('#lfs-preview-snapshots [data-slot]')];
          return slots.map(tile => [tile.dataset.parent ?? null,
            tile.offsetLeft - slots[0].offsetLeft, tile.offsetTop - slots[0].offsetTop]);
        })()`), [[null, 0, 0], ["1", 112, 0], ["2", 224, 0], ["1", 112, 204], [null, 0, 306], ["2", 224, 102]]);
        for (const id of ["6", "2", "1", "s", "s"]) {
          assert.equal(await key("ArrowLeft"), false);
          assert.equal(await origin(), id);
          if (id === "2") assert.equal(await position(), e5);
        }
        for (const id of ["1", "2", "6", "6", "6"]) {
          assert.equal(await key("ArrowRight"), false);
          assert.equal(await origin(), id);
        }
        assert.equal(await position(), tip);
        await key("ArrowLeft");
        await key("ArrowLeft");
        await drag("d2", "d4");
        const between = await position();
        await drag("b8", "c6");
        const branchEnd = await position();
        await tapControl();
        assert.equal(await evaluate("document.querySelector('[data-slot=\"6\"]').dataset.parent"), "2");
        await key("ArrowLeft");
        assert.equal(await position(), between);
        await key("ArrowDown");
        assert.equal(await position(), branchEnd, "skip sibling snapshots and go forward on the current line");
        await key("ArrowLeft");
        await key("ArrowUp");
        assert.equal(await position(), e5, "go back to the saved start of the interval");
        await key("ArrowUp");
        assert.equal(await origin(), "1", "only a second press goes to the preceding snapshot");
        // Returning through the shared base preserves the chosen branch.
        await loadSlot("s");
        for (const id of ["1", "2", "7", "7"]) {
          assert.equal(await key("ArrowDown"), false);
          assert.equal(await origin(), id);
          if (id === "2") assert.equal(await position(), e5);
        }
        for (const id of ["2", "1", "s", "s"]) {
          assert.equal(await key("ArrowUp"), false);
          assert.equal(await origin(), id);
        }
        await evaluate(`document.querySelector('[data-slot="2"]').dispatchEvent(new PointerEvent("pointermove"))`);
        await key("ArrowDown");
        assert.equal(await origin(), "7", "hovering a shared ancestor keeps the active continuation");
        for (const [leaf, parent] of [["3", "2"], ["6", "2"], ["4", "1"], ["5", "s"]]) {
          await loadSlot(leaf);
          await key("ArrowDown");
          assert.equal(await origin(), leaf, "stop at the last snapshot");
          await key("ArrowUp");
          assert.equal(await origin(), parent);
          await key("ArrowDown");
          assert.equal(await origin(), leaf, "return to the same continuation");
        }
        await evaluate(`document.querySelector('[data-slot="3"]').dispatchEvent(new PointerEvent("pointermove"))`);
        await key("ArrowUp");
        await waitForSnapshot();
        assert.equal(await position(), e5, "a keyboard selection replaces a running hover replay");
        await key("ArrowDown");
        assert.equal(await origin(), "3");
        await key("ArrowUp");
        await evaluate(`document.querySelector('[data-slot="3"]').dispatchEvent(new MouseEvent("contextmenu"))`);
        await key("ArrowDown");
        assert.equal(await origin(), "2", "deleting the continuation never selects a sibling");
        await key("Escape");
        assert.equal(await key("ArrowRight"), true);
        assert.equal(await key("ArrowDown"), true);
      } finally {
        await evaluate("LichessMovePreview.endGame(); LichessMovePreview.restore(); document.documentElement.style.width = document.body.style.width = ''");
        await viewport(512);
        await settle();
      }
    });

    await t.test("saving while stepping back inserts intermediate snapshots above every shared continuation", async () => {
      const key = name => evaluate(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'${name}'}))`);
      const parents = () => evaluate(`[1,2,3,4,5].map(n => document.querySelector('[data-slot="'+n+'"]')?.dataset.parent ?? null)`);
      try {
        await drag("e2", "e4"); await drag("e7", "e5"); await drag("g1", "f3"); await drag("b8", "c6");
        await tapControl(); // 1
        await key("ArrowLeft"); await key("ArrowLeft"); await key("ArrowLeft");
        await drag("c7", "c5"); await tapControl(); // 2, shares e4
        await loadSlot("s");
        await drag("d2", "d4"); await tapControl(); // 3, independent
        await loadSlot("2"); await key("ArrowLeft"); await tapControl(); // 4, e4
        assert.deepEqual(await parents(), ["4","4",null,null,null]);
        await loadSlot("1"); await key("ArrowLeft"); await key("ArrowLeft");
        await evaluate("document.querySelector('.lfs-snapshot-add').click()"); // 5, e5
        assert.deepEqual(await parents(), ["5","4",null,null,"4"]);
        await key("ArrowDown");
        assert.equal(await evaluate("document.querySelector('[data-slot][aria-current=true]').dataset.slot"), "1");
        await key("Escape");
        await evaluate("document.getElementById('lfs-preview-lock').click()");
        assert.deepEqual(await parents(), ["5","4",null,null,"4"]);
        await evaluate(`document.querySelector('[data-slot="5"]').dispatchEvent(new MouseEvent('contextmenu'))`);
        assert.deepEqual(await parents(), ["4","4",null,null,null]);
      } finally {
        await evaluate("LichessMovePreview.endGame(); document.querySelector('#lfs-preview-lock[aria-pressed=true]')?.click()");
        await settle();
      }
    });

    await t.test("snapshot hover survives gaps between tiles, branches and the base", async () => {
      const viewport = width => send("Emulation.setDeviceMetricsOverride", { width, height: 512, deviceScaleFactor: 1, mobile: false });
      const key = name => evaluate(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "${name}" }))`);
      const position = () => evaluate("document.querySelector('#lfs-move-preview').dataset.position");
      await viewport(900);
      await evaluate("document.documentElement.style.width = document.body.style.width = '900px'");
      try {
        await drag("e2", "e4");
        const e4 = await position();
        await tapControl();
        await drag("e7", "e5");
        const e5 = await position();
        await tapControl();
        await loadSlot("1");
        await drag("c7", "c5");
        const c5 = await position();
        await tapControl();
        await drag("g1", "f3");
        const current = await position();
        const [x, y] = await evaluate(`(() => {
          const overlay = document.querySelector('#lfs-move-preview');
          window.hoverPositions = [];
          new MutationObserver(() => hoverPositions.push(overlay.dataset.position))
            .observe(overlay, { attributes: true, attributeFilter: ["data-position"] });
          const rect = document.querySelector('#lfs-preview-snapshots [data-slot="1"]').getBoundingClientRect();
          return [rect.left, rect.top];
        })()`);
        const move = async (dx, dy) => {
          await mouse("mouseMoved", x + dx, y + dy, "none", 0);
          await waitForSnapshot();
          return position();
        };
        assert.equal(await move(48, 48), e4);
        assert.equal(await move(104, 48), e4, "horizontal gap");
        assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-slot="1"]'), '::after').borderWidth`), "1px");
        assert.equal(await move(160, 48), e5);
        assert.equal(await move(160, 99), e5, "vertical gap");
        assert.equal(await move(160, 150), c5);
        assert.equal(await move(48, 150), c5, "empty branch cell");
        assert.equal(await move(48, 48), e4);
        assert.equal(await move(48, -3), e4, "gap before the base");
        const base = await move(14, -20);
        assert.match(base, /8\/PPPPPPPP\/RNBQKBNR w$/);
        assert.equal(await move(48, -3), base);
        assert.deepEqual(await evaluate("hoverPositions"), [c5, e4, e5, e4, c5, e4, base]);
        assert.equal(await move(-16, -3), current, "leaving the panel restores the working variation");
        assert.equal(await move(160, 48), e5);
        await move(48, 150);
        await evaluate("new Promise(resolve => setTimeout(resolve, 180))");
        await waitForSnapshot();
        assert.equal(await position(), current, "pausing in an empty branch cell replays the working line");
        assert.equal(await move(160, 48), e5);
        await tapControl();
        assert.equal(await move(-16, -3), current, "saving a hovered snapshot leaves the working variation intact");
        await loadSlot("4");
        assert.equal(await position(), e5);
        assert.equal(await evaluate("board.dataset.lfsMovePreviewTurn"), "white");
        assert.equal(await evaluate(`document.querySelector('[data-slot="4"]').dataset.parent`), "1");
      } finally {
        await evaluate("LichessMovePreview.endGame(); LichessMovePreview.restore(); delete window.hoverPositions; document.documentElement.style.width = document.body.style.width = ''");
        await viewport(512);
        await settle();
      }
    });

    await t.test("snapshot replay follows the fork, cancels stale frames and reattaches children on right-click", async () => {
      const viewport = width => send("Emulation.setDeviceMetricsOverride", { width, height: 512, deviceScaleFactor: 1, mobile: false });
      const key = name => evaluate(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "${name}" }))`);
      const position = () => evaluate("document.querySelector('#lfs-move-preview').dataset.position");
      await viewport(1050);
      await evaluate(`document.documentElement.style.width = document.body.style.width = "1050px";
        LichessMovePreview.update({ ...previewSettings, boardFlipReplayPlyMs: 200, boardFlipRewindPlyMs: 240,
          previewSnapshotSpeed: 2, boardFlipReplaySlowdownPercent: 0, previewRewindOverlapPercent: 0,
          moveAnimationTimeDistance: false, previewSnapshotHoverScale: 1.65 });
        window.tile = id => document.querySelector('#lfs-preview-snapshots [data-slot="' + id + '"]');
        window.hoverTile = id => tile(id).dispatchEvent(new PointerEvent("pointermove", {pointerType:"mouse"}));
        window.replaySounds = [];
        window.LichessSoundCatalog = {
          emit() {}, playReplay(duration) { replaySounds.push(duration); return () => replaySounds.push("cancel"); }
        };`);
      try {
        await drag("e2", "e4");
        await tapControl();
        await drag("e7", "e5");
        await tapControl();
        await drag("g1", "f3");
        await tapControl();
        const tip = await position();
        await loadSlot("1");
        await drag("c7", "c5");
        await tapControl();
        await drag("d2", "d4");
        await tapControl();
        const working = await position();
        const [x, y] = await evaluate(`(() => {
          const preview = document.querySelector('#lfs-move-preview');
          window.steps = [];
          new MutationObserver(() => {
            const mark = document.querySelector('#lfs-preview-snapshots [data-previewing]');
            steps.push([mark?.dataset.slot, preview.querySelectorAll('text[data-move-step]').length]);
          }).observe(preview, {attributes:true, attributeFilter:['data-position']});
          const rect = tile(3).getBoundingClientRect();
          return [rect.x + rect.width/2, rect.y + rect.height/2];
        })()`);
        await mouse("mouseMoved", x, y, "none", 0);
        await settle();
        assert.equal(await evaluate(`[...document.querySelectorAll('#lfs-move-preview > piece')].some(p =>
          p.getAnimations().some(a => a.transitionProperty === 'translate'))`), true);
        await waitForSnapshot();
        assert.deepEqual(await evaluate("steps"), [["4", 2], ["1", 1], ["2", 2], ["3", 3]]);
        assert.deepEqual(await evaluate("replaySounds"), [440]);
        assert.equal(await position(), tip);
        assert.equal(await evaluate("getComputedStyle(tile(3).firstChild).scale"), "1.65");
        assert.equal(await evaluate("tile(5).ariaCurrent"), "true");
        await evaluate("hoverTile(5)");
        await settle();
        await evaluate(`steps.length = 0;
          for (let i=0; i<200; i++) hoverTile(i % 5 + 1);
          hoverTile(4);`);
        await waitForSnapshot();
        assert.deepEqual(await evaluate("steps"), [["4", 2]], "only the latest request reaches the renderer");
        assert.deepEqual(await evaluate("replaySounds"), [440, 440, "cancel"]);
        await mouse("mouseMoved", 288, 288, "none", 0);
        await waitForSnapshot();
        assert.equal(await position(), working);
        const point = await evaluate("tile(2).getBoundingClientRect().toJSON()");
        for (const type of ["mousePressed","mouseReleased"]) {
          await mouse(type, point.x + 12, point.y + 12, "right", type === "mousePressed" ? 2 : 0);
        }
        await settle();
        assert.deepEqual(await evaluate("[!!tile(2), tile(3).dataset.parent, tile(3).style.gridColumn, tile(4).classList.contains('lfs-snapshot-fork')]"),
          [false, "1", "2", true]);
        assert.equal(await position(), working);
        await loadSlot("3");
        assert.equal(await position(), tip);
        await key("ArrowLeft");
        assert.equal(await evaluate("tile(1).ariaCurrent"), "true");
        await tapControl();
        assert.equal(await evaluate("tile(2).dataset.parent"), "1");
        await loadSlot("5");
        assert.equal(await position(), working);
        await evaluate(`LichessMovePreview.update({...previewSettings, disableAnimations:true});
          hoverTile(3);`);
        assert.equal(await position(), tip);
        assert.deepEqual(await evaluate("replaySounds"), [440, 440, "cancel", 100]);
      } finally {
        await evaluate(`LichessMovePreview.endGame(); LichessMovePreview.restore(); LichessMovePreview.update(previewSettings);
          delete window.LichessSoundCatalog; delete window.tile; delete window.hoverTile;
          delete window.steps; delete window.replaySounds;
          document.documentElement.style.width = document.body.style.width = ''`);
        await viewport(512);
        await settle();
      }
    });

    await t.test("capture styles animate actual snapshot pairs in both directions and clean up on retarget", async () => {
      const viewport = width => send("Emulation.setDeviceMetricsOverride", { width, height: 512, deviceScaleFactor: 1, mobile: false });
      const key = name => evaluate(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "${name}" }))`);
      await viewport(1050);
      try {
        await evaluate(`document.documentElement.style.width = document.body.style.width = "1050px";
          window.captureTest = { ...previewSettings, captureStyle:"ring", boardFlipReplayPlyMs:350, boardFlipRewindPlyMs:350,
            previewSnapshotSpeed:1, boardFlipReplaySlowdownPercent:0, previewRewindOverlapPercent:55 };
          LichessMovePreview.update(captureTest);
          window.captureCount = () => document.querySelectorAll('canvas[data-lfs-board-overlay="capture"]').length;
          window.playSlot = id => document.querySelector('#lfs-preview-snapshots [data-slot="'+id+'"]')
            .dispatchEvent(new PointerEvent("pointermove",{pointerType:"mouse"}));
          window.waitCapture = () => new Promise(resolve => {
            const start = performance.now();
            function check() {
              if (captureCount() || performance.now() - start > 1000)
                return resolve([captureCount(),document.querySelectorAll('[data-lfs-capture-hidden]').length]);
              requestAnimationFrame(check);
            }
            check();
          });`);
        await drag("e2", "e4");
        await drag("d7", "d5");
        await tapControl();
        await drag("e4", "d5");
        await drag("d8", "d5");
        await tapControl();
        await key("ArrowLeft");
        assert.deepEqual(await evaluate("waitCapture()"), [1, 1]);
        await key("ArrowRight");
        assert.deepEqual(await evaluate("waitCapture()"), [1, 0]);
        assert.deepEqual(await evaluate("playSlot(1); waitCapture()"), [1, 1]);
        await waitForSnapshot();
        assert.equal(await evaluate("captureCount()"), 0);
        assert.deepEqual(await evaluate("playSlot(2); waitCapture()"), [1, 0]);
        await waitForSnapshot();
        assert.deepEqual(await evaluate("playSlot(1); waitCapture()"), [1, 1]);
        assert.equal(await evaluate("LichessMovePreview.update({...captureTest, captureStyle:'off'}); captureCount()"), 0);
        assert.equal(await evaluate("document.querySelectorAll('[data-lfs-capture-hidden]').length"), 0);
        await evaluate("LichessMovePreview.restore()");
        await settle();
        assert.equal(await evaluate("captureCount()"), 0);
      } finally {
        await evaluate(`LichessMovePreview.endGame(); LichessMovePreview.restore(); LichessMovePreview.update(previewSettings);
          delete window.captureTest; delete window.captureCount; delete window.playSlot; delete window.waitCapture;
          document.documentElement.style.width = document.body.style.width = ''`);
        await viewport(512);
        await settle();
      }
    });

    await t.test("rapid replay uses piece transitions only and restores the final overlays after cancellation", async () => {
      const viewport = width => send("Emulation.setDeviceMetricsOverride", { width, height: 512, deviceScaleFactor: 1, mobile: false });
      await viewport(1050);
      try {
        await evaluate(`document.documentElement.style.width = document.body.style.width = "1050px";
          LichessMovePreview.update({ ...previewSettings, boardFlipReplayPlyMs:155, boardFlipRewindPlyMs:155,
            previewSnapshotSpeed:1, boardFlipReplaySlowdownPercent:0, previewRewindOverlapPercent:55 });
          window.fastSlot = n => document.querySelector('#lfs-preview-snapshots [data-slot="'+n+'"]')
            .dispatchEvent(new PointerEvent("pointermove",{pointerType:"mouse"}));`);
        await drag("e2", "e4");
        await drag("d7", "d5");
        await tapControl();
        await drag("e4", "d5");
        await drag("d8", "d5");
        await tapControl();
        const check = () => evaluate(`(() => {
          const b = document.querySelector('#lfs-move-preview');
          return [b.querySelectorAll('piece').length,b.querySelectorAll('[data-move-step]').length,
            !!b.dataset.lfsRapidReplay,!!b.querySelector('canvas, [data-lfs-capture-hidden], piece[style*="opacity: 0"]')];
        })()`);
        for (const id of [1,2]) {
          const details = await evaluate(`new Promise(resolve => {
            const b = document.querySelector('#lfs-move-preview');
            const original = b.querySelector('.lfs-move-preview-paths');
            const started = performance.now();
            fastSlot(${id});
            function inspect() {
              if (b.dataset.lfsRapidReplay || performance.now() - started > 900) {
                resolve([b.dataset.lfsRapidReplay,!!b.querySelector("canvas"), original.isConnected,
                  getComputedStyle(original).display,
                  b.getAnimations({subtree:true}).some(a=>a.effect.getKeyframes().some(k=>'opacity' in k))]);
              } else requestAnimationFrame(inspect);
            }
            inspect();
          })`);
          assert.deepEqual(details, ["pieces",false,true,"none",true]);
          await waitForSnapshot();
          assert.deepEqual(await check(), id === 1 ? [32,2,false,false] : [30,4,false,false]);
        }
        await evaluate("fastSlot(1)");
        await settle();
        await evaluate("document.querySelector('#lfs-preview-snapshots').dispatchEvent(new PointerEvent('pointerleave'))");
        assert.equal(await evaluate("document.querySelector('#lfs-preview-snapshots').getAttribute('aria-busy')"), "true");
        await waitForSnapshot();
        assert.deepEqual(await check(), [30,4,false,false]);
      } finally {
        await evaluate(`LichessMovePreview.endGame(); LichessMovePreview.restore(); LichessMovePreview.update(previewSettings);
          delete window.fastSlot;
          document.documentElement.style.width = document.body.style.width = ''`);
        await viewport(512);
        await settle();
      }
    });

    await t.test("all capture styles share a bounded pool and release hidden victims on interruption", async () => {
      const result = await evaluate(`(async () => {
        const api = LichessCaptureAnimation;
        const styles = Object.keys(LichessSettings.captureStyles).filter(style => style !== "off");
        await Promise.all(["bn", "wr"].map(key => api.imageFor(key, previewSettings).decode()));
        const board = document.createElement('cg-board');
        const mover = document.createElement("piece"), victim = document.createElement("piece");
        mover.className = "white rook";
        victim.className = "black knight";
        board.append(mover, victim);
        const layers = new Set();
        for (let i=0; i<300; i++) {
          const values = { ...previewSettings, captureStyle: styles[i % styles.length] };
          api.start(board, mover, victim, values, 350, true, 3, 3, 0, 0, [3.51, 3]);
          const canvas = board.querySelector('canvas');
          if (!canvas || !victim.hasAttribute("data-lfs-capture-hidden")) throw Error("missing capture " + values.captureStyle);
          layers.add(canvas);
          api.clear(board);
          if (board.querySelector("canvas") || victim.hasAttribute("data-lfs-capture-hidden")) throw Error("capture leaked");
        }
        // Short captures use native opacity only. A reversal can replace
        // the victim, and must immediately retire the old forward mask.
        document.body.append(board);
        api.start(board, mover, victim, previewSettings, 165, false, 3, 3);
        if (!board.querySelector("i[data-lfs-board-overlay=capture]")) throw Error("missing handoff");
        const restored = victim.cloneNode();
        board.append(restored);
        api.start(board, mover, restored, previewSettings, 98, true, 3, 3);
        if (board.querySelector("canvas, i") || !restored.getAnimations().length) throw Error("stale mask");
        api.clear(board);
        if (restored.getAnimations().length) throw Error("short animation leaked");
        board.remove();
        for (const patch of [{enabled:false}, {disableAnimations:true}, {captureStyle:"off"}]) {
          api.start(board, mover, victim, { ...previewSettings, ...patch }, 100, true, 3, 3);
          if (board.querySelector("canvas")) throw Error("disabled capture");
        }
        api.start(board, mover, victim, previewSettings, 1000, true, 3, 3);
        await new Promise(requestAnimationFrame);
        return [layers.size, !!board.querySelector("canvas"), victim.hasAttribute("data-lfs-capture-hidden")];
      })()`);
      assert.deepEqual(result, [1, false, false]);
    });

    await t.test("numbering counts all plies, keeps repeated stops separate and survives hiding the lines", async () => {
      try {
        await drag("e2", "e4");
        await drag("d7", "d5");
        await drag("e4", "d5");
        await drag("d8", "d5");
        const labels = () => evaluate(`Array.from(document.querySelectorAll('#lfs-move-preview text[data-move-step]'),
          el => [el.dataset.square, el.textContent])`);
        const expected = [["e4","1"], ["d5","2"], ["d5","3"], ["d5","4"]];
        assert.deepEqual(await labels(), expected);
        assert.equal(await evaluate(`new Set(Array.from(document.querySelectorAll('text[data-square=d5]'),
          el => el.getAttribute('x') + '/' + el.getAttribute('y'))).size`), 3);
        const size = () => evaluate("Number(document.querySelector('text[data-move-step]').getAttribute('font-size'))");
        const before = await size();
        assert.deepEqual(await evaluate(`(() => {
          const style = getComputedStyle(document.querySelector("text[data-move-step]"));
          return [style.fontWeight, style.textRendering.toLowerCase()];
        })()`), ["400", "optimizelegibility"]);
        await evaluate(`LichessMovePreview.update({ ...previewSettings, movePreviewLinesEnabled:false,
          previewNumberSizePercent:125, movePreviewTintBackground:true, movePreviewBackgroundColor:"#51a060", movePreviewBackgroundPercent:36 })`);
        assert.deepEqual(await labels(), expected);
        assert.ok(Math.abs((await size()) / before - 1.25) < .001);
        assert.equal(await evaluate("document.querySelectorAll('#lfs-move-preview .lfs-move-preview-paths path').length"), 0);
        assert.deepEqual(await evaluate(`(() => {
          const mix = getComputedStyle(document.getElementById("lfs-move-preview-mix"));
          return [mix.backgroundColor, mix.boxShadow.includes("rgb(81, 160, 96)"), mix.opacity, mix.clipPath];
        })()`), ["rgba(0, 0, 0, 0)", true, "0.36", "none"]);
        await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowLeft'}))");
        assert.deepEqual(await labels(), expected.slice(0, 3));
        await mouse("mousePressed", 224, 32);
        assert.equal(await evaluate("document.querySelectorAll('#lfs-move-preview-drag .lfs-move-preview-drag-paths path').length"), 0);
        await mouse("mouseReleased", 224, 32, "right", 0);
      } finally {
        await evaluate("LichessMovePreview.restore(); LichessMovePreview.update(previewSettings)");
        await settle();
      }
    });

    await t.test("route snapshots restore piece paths in Zen and disappear when switching modes", async () => {
      const key = key => evaluate(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "${key}" }))`);
      await key("p");
      try {
        await drag("b8", "d4");
        await tapControl();
        await loadSlot("s");
        await drag("a1", "a4");
        await loadSlot("1");
        assert.equal(await evaluate("document.querySelector('#lfs-move-preview text[data-route-end]')?.textContent"), "2");
        assert.equal(await evaluate(`document.documentElement.setAttribute('data-lfs-zen-mode', '');
          getComputedStyle(document.querySelector('#lfs-preview-snapshots [data-slot] .lfs-snapshot-board')).visibility`), "visible");
      } finally {
        await key("p");
        await evaluate("document.documentElement.removeAttribute('data-lfs-zen-mode')");
      }
      assert.equal(await evaluate("!!document.querySelector('#lfs-preview-snapshots')"), false);
    });

    await t.test("P switches between free route analysis and normal moves", async () => {
      const toggle = () => evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p' }))");
      await toggle();
      try {
        await drag("b8", "d4");
        assert.equal(await evaluate("document.querySelector('#lfs-move-preview text[data-route-end]')?.textContent"), "2");
        assert.ok(await evaluate(`!!document.querySelector('#lfs-move-preview text[data-route-step="1"]')`));
        assert.ok(await evaluate("!!document.querySelector('#lfs-move-preview path[stroke-dasharray]')"));
        const counts = () => evaluate("[...document.querySelectorAll('#lfs-move-preview text[data-route-end]')].map(label => label.textContent).sort()");
        const paths = () => evaluate("new Set([...document.querySelectorAll('#lfs-move-preview .lfs-move-preview-paths path[stroke-dasharray]')].map(path => path.dataset.routePiece)).size");
        await drag("b1", "a3", false, true);
        assert.deepEqual(await counts(), ["1", "2"]);
        assert.equal(await paths(), 2);
        await drag("a3", "c4");
        assert.deepEqual(await counts(), ["2", "2"]);
        const lines = await evaluate("[...document.querySelectorAll('#lfs-move-preview .lfs-move-preview-paths path')].map(path => path.getAttribute('d'))");
        assert.ok(lines.some(d => d.startsWith("M 18.75 93.75 ") && d.includes(" C ")));
        assert.ok(lines.some(d => d.startsWith("M 18.75 6.25 ") && d.includes(" C ")));
        assert.equal(await paths(), 2);
        await drag("a1", "a5", false, true);
        assert.deepEqual(await counts(), ["2", "2", "\u221e"]);
        assert.ok(await evaluate("!!document.querySelector('#lfs-move-preview piece.rook[data-key=a5]')"));
        await drag("a5", "c4");
        assert.deepEqual(await counts(), ["6", "\u221e"]);
        assert.equal(await paths(), 1);
        await drag("d4", "e2");
        assert.deepEqual(await counts(), ["7", "\u221e"]);
        assert.ok(await evaluate("!!document.querySelector('#lfs-move-preview piece.black.knight[data-key=e2]')"));
        assert.ok(await evaluate("!!document.querySelector('#lfs-move-preview rect[data-threat=e2]')"));
        assert.equal(await evaluate("document.querySelectorAll('#lfs-move-preview piece[data-key=e2]').length"), 1);
        const glow = await evaluate("getComputedStyle(document.querySelector('#lfs-move-preview rect[data-threat=e2]')).filter");
        assert.match(glow, /lfs-route-threat-glow/);
        assert.equal(await evaluate("getComputedStyle(document.querySelector('#lfs-move-preview rect[data-threat=e2]')).fill"), "none");
      } finally {
        await toggle();
      }
      assert.equal(await evaluate("!!document.querySelector('#lfs-move-preview')"), false);
    });

    await t.test("moving a blocker updates an existing rook path during drag, on drop and on return", async () => {
      const toggle = () => evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p' }))");
      const rookCount = () => evaluate("document.querySelector('#lfs-move-preview text[data-square=a4]')?.textContent");
      const rookLine = () => evaluate("document.querySelector('#lfs-move-preview path[data-route-piece=w-7-0]')?.getAttribute('d') ?? null");
      await toggle();
      try {
        await drag("a1", "a4");
        assert.equal(await rookCount(), "\u221e");
        assert.equal(await rookLine(), null);
        await mouse("mousePressed", 32, 416, "right", 2);
        await mouse("mouseMoved", 32, 224, "right", 2);
        await settle();
        assert.equal(await rookCount(), "1");
        const line = await rookLine();
        assert.match(line, /^M 6[.]25 93[.]75 C /);
        const endY = Number(line.split(" ").at(-1));
        assert.ok(endY > 56.25 && endY < 62.5, "the line ends just before the centered number");
        await mouse("mouseReleased", 32, 224, "right", 0);
        await settle();
        assert.equal(await rookCount(), "1");
        await drag("a5", "a2");
        assert.equal(await rookCount(), "\u221e");
        assert.equal(await rookLine(), null);
      } finally {
        await toggle();
      }
    });

    await t.test("route overlay omits the extra attacked corner when the goal is defended", async () => {
      const toggle = () => evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p' }))");
      const original = await evaluate("JSON.parse(document.getElementById('page-init-data').textContent).cfg.data.game.fen");
      await evaluate("setBoardFen('8/8/8/8/1p2k3/8/8/R6K w - - 0 1')");
      await settle();
      await toggle();
      try {
        await drag("a1", "d3");
        assert.equal(await evaluate("document.querySelectorAll('#lfs-move-preview path[data-route-step]').length"), 2);
        assert.deepEqual(await evaluate("[...document.querySelectorAll('#lfs-move-preview text[data-square]')].map(label => [label.dataset.square, label.textContent]).sort()"),
          [["d1", "1"], ["d3", "2"]]);
        assert.deepEqual(await evaluate("[...document.querySelectorAll('#lfs-move-preview rect[data-threat]')].map(rect => rect.dataset.threat)"), ["d3"]);
      } finally {
        await toggle();
        await evaluate("setBoardFen(" + JSON.stringify(original) + ")");
        await settle();
      }
    });

    await t.test("Alt and right-click previews match an inset board without shifting it", async () => {
      await evaluate("board.style.cssText = 'inset: 12px auto auto 24px; width: 448px; height: 448px'");
      await settle();
      const bounds = selector => evaluate(
        "(() => { const { x, y, width, height } = document.querySelector(" +
        JSON.stringify(selector) + ").getBoundingClientRect(); return { x, y, width, height }; })()"
      );
      const original = await bounds("cg-board");
      try {
        for (const [button, buttons, modifiers] of [["right", 2, 0], ["left", 1, 1]]) {
          const x = original.x + original.width * 4.5 / 8;
          const fromY = original.y + original.height * 6.5 / 8;
          const toY = original.y + original.height * 4.5 / 8;
          await mouse("mousePressed", x, fromY, button, buttons, modifiers);
          await mouse("mouseMoved", x, toY, button, buttons, modifiers);
          await settle();
          for (const selector of ["cg-board", "#lfs-move-preview", "#lfs-move-preview-drag", "#lfs-move-preview-mix"]) {
            assert.deepEqual(await bounds(selector), original, selector);
          }
          await mouse("mouseReleased", x, toY, button, 0, modifiers);
          await settle();
          assert.deepEqual(await bounds("#lfs-move-preview"), original);
          await evaluate("LichessMovePreview.restore()");
          assert.deepEqual(await bounds("cg-board"), original);
        }
      } finally {
        await evaluate("LichessMovePreview.restore(); board.removeAttribute('style')");
        await settle();
      }
    });

    await t.test("Chromium paints drags above board overlays, including clipped edges and Zen", async t => {
      await send("Emulation.setDeviceMetricsOverride", { width: 640, height: 640, deviceScaleFactor: 1, mobile: false });
      await evaluate(`(() => {
        document.body.style.cssText = 'width:640px;height:640px';
        document.querySelector('.main-board').style.margin = '48px';
        document.documentElement.style.setProperty('--lfs-white-piece-color', '#e03030');
        document.documentElement.style.setProperty('--lfs-black-piece-color', '#3030e0');
      })()`);
      for (const pieceSet of ["system_rund", "system_rund_2", "system_rund_3", "system_rund_4", "system_eckig", "system_pixel", "rund", "rund_comic"]) {
        for (const shape of ["square", "bevel", "round"]) {
          for (const zen of [false, true]) {
            const label = `${pieceSet}/${shape}/${zen ? "zen" : "normal"}`;
            await evaluate(`(() => {
              const root = document.documentElement;
              root.toggleAttribute('data-lfs-rund-comic', ${pieceSet === "rund_comic"});
              root.toggleAttribute('data-lfs-board-bevel', ${shape !== "square"});
              root.toggleAttribute('data-lfs-zen-mode', ${zen});
              root.style.setProperty('--lfs-board-outer-clip', ${JSON.stringify(shape === "round" ? "inset(0 round 28px)" : "polygon(5% 0,95% 0,100% 5%,100% 95%,95% 100%,5% 100%,0 95%,0 5%)")});
              for (const color of ['w', 'b']) for (const role of ['k', 'r']) {
                root.style.setProperty('--lfs-piece-' + color + role, 'url(/${pieceSet}/b' + role + '.svg)');
              }
              document.querySelector('.cg-wrap').toggleAttribute('data-lfs-zen-board', ${zen});
              document.querySelector('.cg-wrap').style.transform = ${JSON.stringify(zen ? "translate(3px, 4px)" : "none")};
              previewSettings.pieceSet = ${JSON.stringify(pieceSet)};
              LichessKingMovementFields.update(previewSettings);
              setBoardFen('7k/8/8/8/8/8/8/R3K3 w - - 0 1');
            })()`);
            await settle();
            const offset = zen ? { x: 51, y: 52 } : { x: 48, y: 48 };
            for (const role of ["king", "rook"]) {
              await mouse("mousePressed", offset.x + (role === "king" ? 288 : 32), offset.y + 480);
              for (const point of [{ x: offset.x + 288, y: offset.y + 416 }, { x: offset.x + 2, y: offset.y + 2 }]) {
                await mouse("mouseMoved", point.x, point.y);
                await settle();
                const result = await evaluate(`(() => {
                  const layer = document.querySelector('#lfs-move-preview-drag');
                  const piece = layer?.querySelector('piece');
                  if (!piece) return { missing: true };
                  // Temporarily enable hit testing on visual-only layers to measure paint order.
                  const nodes = [...document.querySelectorAll('.cg-wrap, .cg-wrap *')].filter(node => !node.matches('#lfs-move-preview-mix'));
                  const saved = nodes.map(node => [node, node.style.getPropertyValue('pointer-events'), node.style.getPropertyPriority('pointer-events')]);
                  for (const node of nodes) node.style.setProperty('pointer-events', 'auto', 'important');
                  const hit = document.elementFromPoint(${point.x}, ${point.y});
                  const outsideHit = document.elementFromPoint(${point.x - 12}, ${point.y});
                  const above = layer.contains(hit);
                  const outside = layer.contains(outsideHit);
                  for (const [node, value, priority] of saved) {
                    if (value) node.style.setProperty('pointer-events', value, priority);
                    else node.style.removeProperty('pointer-events');
                  }
                  const rect = piece.getBoundingClientRect();
                  const group = piece.querySelector('.lfs-king-movement-group');
                   return { above, outside, opacity: getComputedStyle(piece).opacity,
                     center: [rect.x + rect.width / 2, rect.y + rect.height / 2],
                     parentMask: getComputedStyle(piece).maskImage,
                    groupImage: group && getComputedStyle(group, '::before').backgroundImage,
                    groupMask: group && getComputedStyle(group, '::before').maskImage };
                })()`);
                assert.equal(result.above, true, `${label}/${role}: drag must paint above board and threat/king overlays`);
                assert.equal(result.outside, true, `${label}/${role}: drag must not be clipped at the board edge`);
                assert.equal(result.opacity, "1", `${label}/${role}: dragged pieces must remain fully opaque`);
                assert.deepEqual(result.center, [point.x, point.y], `${label}/${role}: pointer and figure stay aligned`);
                if (role === "king") {
                  assert.equal(result.parentMask, "none", `${label}: king sectors must not be masked by the parent`);
                  assert.notEqual(pieceSet === "rund_comic" ? result.groupImage : result.groupMask, "none", `${label}: king retains its actual figure`);
                }
              }
              await mouse("mouseReleased", offset.x + 2, offset.y + 2, "right", 0);
              await evaluate("window.dispatchEvent(new Event('blur')); LichessMovePreview.restore()");
              await settle();
            }
          }
        }
      }
      await t.test("black round king screenshot retains an open center instead of a solid blue disc", async () => {
        await evaluate(`(() => {
          document.documentElement.removeAttribute('data-lfs-rund-comic');
          document.documentElement.removeAttribute('data-lfs-zen-mode');
          document.documentElement.removeAttribute('data-lfs-board-bevel');
          document.querySelector('.cg-wrap').style.transform = 'none';
          document.querySelector('.cg-wrap').removeAttribute('data-lfs-zen-board');
          document.documentElement.style.setProperty('--lfs-piece-bk', 'url(/system_rund/bk.svg)');
          previewSettings.pieceSet = 'system_rund';
          LichessKingMovementFields.update(previewSettings);
          setBoardFen('8/8/8/8/4k3/8/8/4K3 b - - 0 1');
        })()`);
        await settle();
        const captureRing = async y => {
          const shot = await send('Page.captureScreenshot', {
            format: 'png', clip: { x: 304, y, width: 64, height: 64, scale: 1 }
          });
          return evaluate(`(async () => {
            const image = new Image();
            image.src = 'data:image/png;base64,${shot.data}';
            await image.decode();
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 64;
            const context = canvas.getContext('2d');
            context.drawImage(image, 0, 0);
            return [...context.getImageData(59, 32, 1, 1).data];
          })()`);
        };
        const boardKingRing = await captureRing(304);
        await mouse('mousePressed', 336, 336);
        await mouse('mouseMoved', 336, 272);
        await settle();
        assert.equal(await evaluate(`getComputedStyle(document.querySelector('#lfs-move-preview-drag .lfs-king-movement-group'), '::before').transform`), 'matrix(-1, 0, 0, -1, 0, 0)');
        const screenshot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 304, y: 240, width: 64, height: 64, scale: 1 } });
        const draggedPixels = await evaluate(`(async () => {
          const image = new Image();
          image.src = 'data:image/png;base64,${screenshot.data}';
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 64;
          const context = canvas.getContext('2d');
          context.drawImage(image, 0, 0);
          return { center: [...context.getImageData(32, 32, 1, 1).data], ring: [...context.getImageData(59, 32, 1, 1).data] };
        })()`);
        assert.deepEqual(draggedPixels.ring, boardKingRing.slice(0, 3).map(channel => Math.round(channel * 0.8 + 255 * 0.2)).concat(255),
          'the dragged king and its movement fields must receive the configured white mix');
        assert.notDeepEqual(draggedPixels.center, draggedPixels.ring, 'the center must remain open, not become a solid blue circle');
        await mouse('mouseReleased', 336, 272, 'right', 0);
        await evaluate('LichessMovePreview.restore()');
        await evaluate(`(() => {
          document.documentElement.style.setProperty('--lfs-piece-wk', 'url(/system_rund/bk.svg)');
          previewSettings.pieceSet = 'system_rund';
          LichessKingMovementFields.update(previewSettings);
          const wrap = document.querySelector('.cg-wrap');
          wrap.classList.remove('orientation-black');
          wrap.classList.add('orientation-white');
          setBoardFen('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
        })()`);
        await settle();
        const boardWhiteRing = await captureRing(496);
        assert.deepEqual(boardWhiteRing, [224, 48, 48, 255], "the board king uses the fully opaque player color");
        await mouse('mousePressed', 336, 528, 'right', 2);
        await mouse('mouseMoved', 336, 464, 'right', 2);
        await settle();
        const draggedWhiteScreenshot = await send('Page.captureScreenshot', {
          format: 'png', clip: { x: 304, y: 432, width: 64, height: 64, scale: 1 }
        });
        const draggedWhiteRing = await evaluate(`(async () => {
          const image = new Image(); image.src = 'data:image/png;base64,${draggedWhiteScreenshot.data}'; await image.decode();
          const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
          const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
          return [...context.getImageData(59, 32, 1, 1).data];
        })()`);
        assert.deepEqual(draggedWhiteRing, boardWhiteRing.slice(0, 3).map(channel => Math.round(channel * 0.8 + 255 * 0.2)).concat(255),
          "the white king receives the configured board mix while right-dragging");
        await mouse('mouseReleased', 336, 464, 'right', 0);
        await evaluate('LichessMovePreview.restore()');
      });
      await evaluate(`(() => {
        for (const name of ['data-lfs-rund-comic', 'data-lfs-board-bevel', 'data-lfs-zen-mode']) document.documentElement.removeAttribute(name);
        document.querySelector('.cg-wrap').removeAttribute('data-lfs-zen-board');
        document.querySelector('.cg-wrap').style.removeProperty('transform');
        document.querySelector('.main-board').style.removeProperty('margin');
        document.body.style.cssText = '';
        previewSettings.pieceSet = LichessSettings.defaults.pieceSet;
        LichessKingMovementFields.update(previewSettings);
        setBoardFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
      })()`);
      await send("Emulation.setDeviceMetricsOverride", { width: 512, height: 512, deviceScaleFactor: 1, mobile: false });
    });

    await t.test("all piece types stay fully opaque during right-click dragging", async () => {
      await evaluate("setBoardFen('7k/8/8/8/8/8/P7/RNBQK2R w - - 0 1')");
      await settle();
      const pieces = [
        { role: "king", from: [288, 480], to: [288, 416] },
        { role: "queen", from: [224, 480], to: [224, 416] },
        { role: "bishop", from: [160, 480], to: [96, 416] },
        { role: "knight", from: [96, 480], to: [160, 352] },
        { role: "rook", from: [480, 480], to: [480, 416] },
        { role: "pawn", from: [32, 416], to: [32, 352] }
      ];
      for (const { role, from, to } of pieces) {
        await mouse("mousePressed", ...from, "right", 2);
        await mouse("mouseMoved", ...to, "right", 2);
        await settle();
        const opacity = await evaluate(`(() => {
          const piece = document.querySelector('#lfs-move-preview-drag > piece.lfs-move-preview-drag-piece');
          return { role: piece?.classList.contains('${role}'), opacity: piece && getComputedStyle(piece).opacity,
            fields: piece?.querySelector('.lfs-king-movement-group') && getComputedStyle(piece.querySelector('.lfs-king-movement-group')).opacity };
        })()`);
        assert.equal(opacity.role, true, `${role} should be the dragged figure`);
        assert.equal(opacity.opacity, "1", `${role} should stay fully opaque`);
        if (role === "king") assert.equal(opacity.fields, "1", "king segments should stay fully opaque");
        await mouse("mouseReleased", ...to, "right", 0);
        await evaluate("LichessMovePreview.restore()");
        await settle();
      }
    });

    await t.test("opponent figures keep their rotation without king fields and 3D remains unchanged", async () => {
      await evaluate(`(() => {
        previewSettings.kingMovementFieldsEnabled = false;
        LichessKingMovementFields.update(previewSettings);
        setBoardFen('4k3/8/8/8/8/8/8/4K3 b - - 0 1');
      })()`);
      await settle();
      await mouse('mousePressed', 288, 32);
      await mouse('mouseMoved', 288, 96);
      await settle();
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('#lfs-move-preview-drag > piece'), '::before').transform`), 'matrix(-1, 0, 0, -1, 0, 0)');
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview-drag .lfs-king-movement-group')"), null);
      await mouse('mouseReleased', 288, 96, 'right', 0);
      await evaluate(`(() => {
        LichessMovePreview.restore();
        document.querySelector('.is2d').className = 'is3d';
        previewSettings.kingMovementFieldsEnabled = true;
        LichessKingMovementFields.update(previewSettings);
        setBoardFen('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
      })()`);
      await settle();
      await mouse('mousePressed', 288, 480);
      await mouse('mouseMoved', 288, 416);
      await settle();
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview-drag, #lfs-move-preview, .lfs-king-movement-group')"), null,
        'the existing 2D-only preview must not replace native 3D figures');
      await mouse('mouseReleased', 288, 416, 'right', 0);
      await evaluate(`document.querySelector('.is3d').className = 'is2d'; setBoardFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')`);
      await settle();
    });

    await t.test("right and Alt previews show net material and restore the live rows", async () => {
      await evaluate(`board.closest(".analyse__board").insertAdjacentHTML("beforeend",
        '<div class="material material-top" hidden></div><div class="material material-bottom" hidden></div>')`);
      try {
        await drag("e2", "e4");
        await drag("d7", "d5");
        await drag("e4", "d5", false, true);
        assert.equal(await evaluate("document.querySelector('.material-bottom score')?.textContent"), "+1");
        assert.equal(await evaluate("document.querySelectorAll('.material-bottom mpiece.pawn').length"), 1);
        assert.ok(await evaluate(`(() => {
          const score = getComputedStyle(document.querySelector(".material-bottom score"));
          const label = getComputedStyle(document.querySelector("text[data-move-step]"));
          return label.fontWeight === "300" && label.fontWeight === score.fontWeight && label.fontFamily === score.fontFamily;
        })()`));
        await drag("d8", "d5");
        assert.equal(await evaluate("document.querySelectorAll('.material mpiece, .material score').length"), 0);
        await drag("d2", "d4");
        await drag("d5", "d4");
        assert.equal(await evaluate("document.querySelector('.material-top score')?.textContent"), "+1");
        await evaluate("LichessMovePreview.restore()");
        assert.equal(await evaluate("document.querySelectorAll('.material > *').length"), 0);
      } finally {
        await evaluate("LichessMovePreview.restore(); document.querySelectorAll('.material').forEach(row => row.remove())");
      }
    });

    await t.test("drag sequence, highlights, wheel and restore preserve the original board", async () => {
      await evaluate("(() => { const piece = document.querySelector('.main-board cg-board > piece.white.pawn[data-key=e2]'); piece.removeAttribute('data-key'); piece.style.left = '0%'; piece.style.top = '0%'; piece.style.transform = 'translate(400%, 600%)'; })()");
      await drag("e2", "e5");
      assert.equal(await evaluate("document.getElementById('lfs-move-preview')"), null);
      assert.equal(await evaluate("document.getElementById('lfs-move-preview-drag')"), null);

       await mouse("mousePressed", 288, 416, "left", 1, 1);
       await mouse("mouseMoved", 288, 288, "left", 1, 1);
       await settle();
       assert.equal(await evaluate("document.querySelector('#lfs-move-preview-drag > piece')?.style.left"), "56.25%");
       assert.equal(await evaluate("document.querySelector('#lfs-move-preview-drag > square.selected')"), null);
       await mouse("mouseReleased", 288, 288, "left", 0, 1);
      await settle();
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview > piece.white.pawn[data-key=e4]')?.dataset.key"), "e4");
      assert.equal(await evaluate("document.querySelector('.main-board cg-board > piece.white.pawn') !== null"), true);
      await evaluate("LichessMovePreview.restore()");
      await settle();

      await mouse("mousePressed", 288, 416, "right", 2);
       await mouse("mouseMoved", 288, 288, "right", 2);
       await settle();
       assert.equal(await evaluate("document.querySelector('#lfs-move-preview-drag > piece')?.style.left"), "56.25%");
       assert.equal(await evaluate("document.querySelector('#lfs-move-preview-drag > square.selected')"), null);
       assert.equal(await evaluate("document.querySelectorAll('#lfs-move-preview-drag > square.move-dest').length"), 2);
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview-drag > svg[data-lfs-board-overlay] path[fill=none]') !== null"), true);
      assert.deepEqual(await evaluate(`(() => { const mix = document.querySelector('#lfs-move-preview-mix'); const style = getComputedStyle(mix); return { color: style.backgroundColor, opacity: style.opacity }; })()`), {
        color: "oklch(1 0 0)", opacity: "0.2"
      });
      assert.match(await evaluate("document.querySelector('#lfs-move-preview-drag > svg.lfs-move-preview-drag-paths path')?.getAttribute('d')"), /L 56\.25 56\.25$/);
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview-drag > svg.lfs-move-preview-drag-paths path').getAttribute('stroke-linecap')"), "butt");
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview-drag > square.valid-drop-target')"), null);
      assert.equal(await evaluate("document.querySelectorAll('#lfs-move-preview > square.last-move').length"), 2);
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview svg[data-lfs-board-overlay=between-pieces]') !== null"), true);
      assert.equal(await evaluate("getComputedStyle(document.querySelector('#lfs-move-preview > piece.lfs-move-preview-candidate-piece')).opacity"), "0");
      assert.equal(await evaluate("document.querySelectorAll('#lfs-move-preview .lfs-move-preview-paths path').length"), 0);
      assert.equal(await evaluate("getComputedStyle(document.querySelector('#lfs-move-preview svg.lfs-last-move-outline')).opacity"), "0");
      await mouse("mouseReleased", 288, 288, "right", 0);
      await settle();
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview > piece.white.pawn[data-key=e4]')?.dataset.key"), "e4");
      assert.equal(await evaluate("getComputedStyle(document.querySelector('#lfs-move-preview > piece.white.pawn[data-key=e4]')).opacity"), "1");
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview').hasAttribute('data-lfs-threat-board')"), true);
      assert.ok(await evaluate("document.querySelectorAll('#lfs-move-preview [data-lfs-king-movement-fields]').length > 0"));
      assert.equal(await evaluate("[...document.querySelectorAll('.main-board cg-board > piece.white.pawn')].some(piece => piece.style.transform.includes('400%'))"), true);

      await drag("e7", "e5");
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview > piece.black.pawn[data-key=e5]') !== null"), true);
      assert.equal(await evaluate("document.querySelectorAll('#lfs-move-preview .lfs-move-preview-paths path').length"), 2);
      assert.deepEqual(await evaluate("({ colors: [...document.querySelectorAll('#lfs-move-preview .lfs-move-preview-paths path')].map(path => path.getAttribute('stroke')), expected: [previewSettings.whitePieceColor, previewSettings.blackPieceColor] })"), {
        colors: await evaluate("[...document.querySelectorAll('#lfs-move-preview .lfs-move-preview-paths path')].map(path => path.getAttribute('stroke'))"),
        expected: await evaluate("[previewSettings.whitePieceColor, previewSettings.blackPieceColor]")
      });
      assert.equal(await evaluate("document.querySelector('.main-board cg-board > piece.black.pawn[data-key=e7]') !== null"), true);
      await evaluate("Object.assign(previewSettings, { userArrowDashed: true, userArrowWidthPercent: 6, userArrowOpacity: 60, userArrowDashLengthPercent: 10, userArrowDashGapPercent: 5 }); LichessMovePreview.update(previewSettings)");
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview .lfs-move-preview-paths path').getAttribute('stroke-width')"), "0.75");
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview .lfs-move-preview-paths path').getAttribute('stroke-dasharray')"), "1.25 0.625");
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview .lfs-move-preview-paths path').getAttribute('stroke-opacity')"), "0.6");
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview .lfs-move-preview-paths path').getAttribute('stroke-linecap')"), "butt");
      assert.equal(await evaluate("[...document.querySelectorAll('#lfs-move-preview .lfs-move-preview-paths path')].every(path => !path.hasAttribute('marker-end'))"), true);

      assert.equal(await evaluate(`(() => {
        const event = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -120 });
        document.querySelector("#lfs-move-preview").dispatchEvent(event);
        return event.defaultPrevented;
      })()`), false, "plain wheel input must remain available for page scrolling");
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview > piece.black.pawn[data-key=e5]') !== null"), true,
        "plain wheel input must not step the preview");

      await send("Input.dispatchMouseEvent", { type: "mouseWheel", x: 288, y: 288, deltaX: 0, deltaY: -120, modifiers: 1 });
      await settle();
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview > piece.black.pawn[data-key=e7]') !== null"), true);
      await send("Input.dispatchMouseEvent", { type: "mouseWheel", x: 288, y: 288, deltaX: 0, deltaY: 120, modifiers: 1 });
      await settle();
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview > piece.black.pawn[data-key=e5]') !== null"), true);

      await evaluate("previewSettings.boardFlipRewindPlyMs = 350");
      await mouse("mousePressed", 32, 32, "left", 1);
      await mouse("mouseReleased", 32, 32, "left", 0, 0, false);
      await evaluate("new Promise(resolve => setTimeout(resolve, 140))");
      assert.equal(await evaluate("!!document.querySelector('#lfs-move-preview piece[data-key=e7]') && !!document.querySelector('#lfs-move-preview piece[data-key=e4]')"), true);
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview piece[data-key=e7]').getAnimations().some(a => a.transitionProperty === 'translate')"), true);
      assert.equal(await evaluate(`new Promise(resolve => {
        const check = () => {
          const board = document.querySelector('#lfs-move-preview');
          if (!board) return resolve(false);
          const moving = [...board.querySelectorAll('piece')].filter(piece =>
            piece.getAnimations().some(animation => animation.transitionProperty === 'translate'));
          if (moving.length === 2) return resolve(true);
          requestAnimationFrame(check);
        };
        check();
      })`), true, "both pawns move simultaneously during the overlap");
      await evaluate("new Promise(resolve => setTimeout(resolve, 850))");
      assert.equal(await evaluate("LichessMovePreview.isActive()"), false);
      await evaluate("previewSettings.boardFlipRewindPlyMs = LichessSettings.defaults.boardFlipRewindPlyMs; document.documentElement.setAttribute('data-lfs-zen-mode','')");
      assert.equal(await evaluate("getComputedStyle(document.querySelector('#lfs-preview-mode svg')).visibility"), "visible");
      assert.deepEqual(await evaluate(`(() => {
        const menu = LichessBoardOverlay.getIconMenu();
        const actions = document.createElement('div');
        actions.className = 'lfs-self-play-zen-actions';
        actions.append(document.createElement('button'), document.createElement('button'));
        menu.append(actions);
        const icons = [...menu.querySelectorAll('button')].map(button => button.getBoundingClientRect());
        const rect = menu.getBoundingClientRect();
        actions.remove();
        return [icons.length, icons.every(r => r.right === innerWidth),
          icons.every((r, i) => !i || r.top >= icons[i - 1].bottom), rect.top + rect.bottom === innerHeight];
      })()`), [4, true, true, true]);
      assert.equal(await evaluate("document.getElementById('lfs-preview-mode').click(); document.getElementById('lfs-preview-mode').dataset.mode"), "Wegeanalyse");
      assert.equal(await evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{key:'p'})); document.getElementById('lfs-preview-mode').dataset.mode"), "Zugvorschau");
      await evaluate("document.documentElement.removeAttribute('data-lfs-zen-mode')");
      assert.equal(await evaluate("document.getElementById('lfs-move-preview')"), null);
      assert.equal(await evaluate("[...document.querySelectorAll('.main-board cg-board > piece.white.pawn')].some(piece => piece.style.transform.includes('400%'))"), true);
      assert.equal(await evaluate("document.querySelector('.main-board cg-board > piece.black.pawn[data-key=e7]') !== null"), true);
      await evaluate("Object.assign(previewSettings, { userArrowDashed: false, userArrowWidthPercent: 3, userArrowOpacity: 100, userArrowDashLengthPercent: 5, userArrowDashGapPercent: 3 }); LichessMovePreview.update(previewSettings)");
    });

    await t.test("drag hides only its candidate until a legal drop commits it", async () => {
      await evaluate("setBoardFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')");
      await settle();
      await drag("e2", "e4");
      assert.equal(await evaluate("document.querySelectorAll('#lfs-move-preview .lfs-move-preview-paths path').length"), 1);

      await mouse("mousePressed", 288, 96, "right", 2);
      await mouse("mouseMoved", 288, 224, "right", 2);
      await settle();
      assert.equal(await evaluate("getComputedStyle(document.querySelector('#lfs-move-preview > piece.black.pawn[data-key=e5]')).opacity"), "0");
      assert.equal(await evaluate("document.querySelectorAll('#lfs-move-preview .lfs-move-preview-paths path').length"), 1);
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview-drag > piece.black.pawn') !== null"), true);
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview-drag > svg.lfs-move-preview-drag-paths path') !== null"), true);
      await mouse("mouseReleased", 288, 224, "right", 0);
      await settle();
      assert.equal(await evaluate("getComputedStyle(document.querySelector('#lfs-move-preview > piece.black.pawn[data-key=e5]')).opacity"), "1");
      assert.equal(await evaluate("document.querySelectorAll('#lfs-move-preview .lfs-move-preview-paths path').length"), 2);
      assert.equal(await evaluate("document.getElementById('lfs-move-preview-drag')"), null);

      await mouse("mousePressed", 288, 288, "right", 2);
      await mouse("mouseMoved", 288, 224, "right", 2);
      await settle();
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview-drag > square.valid-drop-target')"), null);
      assert.equal(await evaluate("getComputedStyle(document.querySelector('#lfs-move-preview > piece.white.pawn[data-key=e4]')).opacity"), "0");
      await mouse("mouseReleased", 288, 224, "right", 0);
      await settle();
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview > piece.white.pawn[data-key=e4]') !== null"), true);
      assert.equal(await evaluate("document.querySelectorAll('#lfs-move-preview .lfs-move-preview-paths path').length"), 2);
      await mouse("mousePressed", 32, 32, "left", 1);
      await mouse("mouseReleased", 32, 32, "left", 0);
      await settle();
      assert.equal(await evaluate("document.getElementById('lfs-move-preview')"), null);
    });

    await t.test("king movement fields follow a right-click king drag", async () => {
      await evaluate("document.documentElement.style.setProperty('--lfs-piece-wk', 'url(/white-king.svg)')");
      await evaluate("setBoardFen('7k/5r2/8/8/8/8/8/4K3 w - - 0 1')");
      await settle();
      await mouse("mousePressed", 288, 480, "right", 2);
      await settle();
      const initialPath = await evaluate("document.querySelector('#lfs-move-preview > piece.white.king[data-key=e1] .lfs-king-movement-fields path')?.getAttribute('d')");
      assert.ok(initialPath);
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview-drag > piece.white.king .lfs-king-movement-fields path')?.getAttribute('d')"), initialPath,
        "the dragged king keeps its sectors while the pointer is on its origin field");
      assert.deepEqual(await evaluate(`(() => {
        const preview = LichessThreatCoding.getInteractionPreview(document.querySelector('#lfs-move-preview'));
        return { source: [preview?.source.row, preview?.source.col], target: [preview?.target.row, preview?.target.col], legal: preview?.legal };
      })()`), { source: [7, 4], target: [7, 4], legal: false });
      await evaluate("window.previewPointerUpdates = 0; document.addEventListener('lfs-move-preview-pointermove', () => window.previewPointerUpdates++)");

      await mouse("mouseMoved", 288, 416, "right", 2);
      await settle();
      const draggedKing = await evaluate("document.querySelector('#lfs-move-preview > piece.white.king[data-key=e2] .lfs-king-movement-fields path')?.getAttribute('d')");
      assert.ok(draggedKing);
      assert.notEqual(draggedKing, initialPath, "king segments should reflect the dragged destination");
      assert.deepEqual(await evaluate(`(() => {
        const preview = LichessThreatCoding.getInteractionPreview(document.querySelector('#lfs-move-preview'));
        return { source: [preview?.source.row, preview?.source.col], target: [preview?.target.row, preview?.target.col], legal: preview?.legal };
      })()`), { source: [7, 4], target: [6, 4], legal: true });
      assert.equal(await evaluate("getComputedStyle(document.querySelector('#lfs-move-preview > piece.white.king[data-key=e2]')).opacity"), "0");
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview-drag > piece.white.king > span.lfs-king-movement-group > svg.lfs-king-movement-fields path')?.getAttribute('d')"), draggedKing);
      const dragFieldsStyle = await evaluate(`(() => {
        const group = document.querySelector('#lfs-move-preview-drag > piece.white.king > span.lfs-king-movement-group');
        const svg = group.querySelector('svg.lfs-king-movement-fields');
        const source = document.querySelector('.main-board cg-board > piece.white.king[data-key=e1]');
        const sourceGroup = source.querySelector(':scope > span.lfs-king-movement-group');
        const sourceSvg = sourceGroup.querySelector('svg.lfs-king-movement-fields');
        return { zIndex: getComputedStyle(svg).zIndex, mask: getComputedStyle(group, '::before').maskImage,
          shape: getComputedStyle(group, '::before').content, fill: getComputedStyle(svg.querySelector('path')).fill,
          dragOpacity: getComputedStyle(group, '::before').opacity, sourceOpacity: getComputedStyle(sourceGroup, '::before').opacity,
          dragColor: getComputedStyle(group, '::before').backgroundColor, sourceColor: getComputedStyle(sourceGroup, '::before').backgroundColor,
          dragPathOpacity: getComputedStyle(svg.querySelector('path')).opacity,
          sourcePathOpacity: getComputedStyle(sourceSvg.querySelector('path')).opacity };
      })()`);
      assert.equal(dragFieldsStyle.zIndex, "3");
      assert.notEqual(dragFieldsStyle.mask, "none");
      assert.equal(dragFieldsStyle.shape, '""');
      assert.notEqual(dragFieldsStyle.fill, "none");
      assert.equal(dragFieldsStyle.dragOpacity, dragFieldsStyle.sourceOpacity);
      assert.equal(dragFieldsStyle.dragColor, dragFieldsStyle.sourceColor);
      assert.equal(dragFieldsStyle.dragPathOpacity, dragFieldsStyle.sourcePathOpacity);

      await mouse("mouseMoved", 224, 480, "right", 2);
      await settle();
      const updatedKing = await evaluate("document.querySelector('#lfs-move-preview > piece.white.king[data-key=d1] .lfs-king-movement-fields path')?.getAttribute('d')");
      assert.ok(updatedKing);
      assert.notEqual(updatedKing, draggedKing, "king segments should update as the pointer enters another field");
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview-drag > piece.white.king > span.lfs-king-movement-group > svg.lfs-king-movement-fields path')?.getAttribute('d')"), updatedKing);
      await mouse("mouseMoved", 226, 482, "right", 2);
      await mouse("mouseMoved", 230, 485, "right", 2);
      await settle();
      assert.equal(await evaluate("window.previewPointerUpdates"), 2, "updates are limited to changes between board fields");

      await mouse("mouseMoved", 288, 480, "right", 2);
      await settle();
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview-drag > piece.white.king .lfs-king-movement-fields path')?.getAttribute('d')"), initialPath,
        "returning to the origin restores the king sectors");
      await mouse("mouseMoved", 290, 482, "right", 2);
      await settle();
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview-drag > piece.white.king .lfs-king-movement-fields path')?.getAttribute('d')"), initialPath);
      await mouse("mouseMoved", 224, 480, "right", 2);
      await settle();

      await mouse("mouseReleased", 224, 480, "right", 0);
      await settle();
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview > piece.white.king[data-key=d1] .lfs-king-movement-fields path')?.getAttribute('d')"), updatedKing);
      assert.equal(await evaluate("getComputedStyle(document.querySelector('#lfs-move-preview > piece.white.king[data-key=d1]')).opacity"), "1");
      await mouse("mousePressed", 32, 32, "left", 1);
      await mouse("mouseReleased", 32, 32, "left", 0);
      await settle();
    });

    await t.test("king nodes and visible sectors stay stable over repeated moves and animation frames", async () => {
      await evaluate("setBoardFen('7k/5r2/8/8/8/8/8/4K3 w - - 0 1')");
      await settle();
      await mouse("mousePressed", 288, 480);
      await settle();
      await evaluate(`(() => {
        window.stableKings = [...document.querySelectorAll('#lfs-move-preview > piece.king, #lfs-move-preview-drag > piece.king')]
          .map(piece => ({ piece, group: piece.querySelector('.lfs-king-movement-group'),
            svg: piece.querySelector('.lfs-king-movement-fields'), path: piece.querySelector('.lfs-king-movement-fields path') }));
        const previewCarrier = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        previewCarrier.setAttribute('data-lfs-board-overlay', 'king-preview-stability-test');
        previewCarrier.setAttribute('viewBox', '0 0 8 8');
        previewCarrier.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
        window.previewKingGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        previewCarrier.append(previewKingGroup);
        document.querySelector('#lfs-move-preview').append(previewCarrier);
        LichessKingMovementFields.renderPreview(previewKingGroup,
          LichessMovePreview.getDragPreviewState(document.querySelector('#lfs-move-preview')), null);
        const previewSvg = previewKingGroup.querySelector(':scope > svg.lfs-king-preview-fields');
        window.stablePreviewKingFields = { svg: previewSvg, path: previewSvg?.querySelector('path') };
        if (!stablePreviewKingFields.path) throw new Error('right-drag hover preview must render king fields');
        window.kingDetachments = 0;
        window.kingObserver = new MutationObserver(records => {
          for (const record of records) for (const removed of record.removedNodes) {
            const trackedNodeRemoved = stableKings.some(ref =>
              [ref.piece, ref.group, ref.svg, ref.path].some(node => node && (removed === node || removed.contains(node))))
              || [stablePreviewKingFields.svg, stablePreviewKingFields.path]
                .some(node => node && (removed === node || removed.contains(node)));
            if (trackedNodeRemoved) kingDetachments++;
          }
        });
        kingObserver.observe(document.querySelector('.cg-wrap'), { childList: true, subtree: true });
      })()`);
      for (let cycle = 0; cycle < 5; cycle++) {
        for (const [x, y] of [[288, 480], [288, 416], [224, 480], [288, 480]]) {
          for (let move = 0; move < 3; move++) {
            await mouse("mouseMoved", x + move, y + move);
            const result = await evaluate(`(async () => {
              const failures = [];
              for (let frame = 0; frame < 4; frame++) {
                await new Promise(resolve => requestAnimationFrame(resolve));
                for (const ref of stableKings) {
                  if (!ref.piece.isConnected || ref.piece.querySelector('.lfs-king-movement-group') !== ref.group
                    || ref.group.querySelector('svg') !== ref.svg || ref.svg.querySelector('path') !== ref.path) failures.push('identity');
                }
                const previewFields = stablePreviewKingFields;
                LichessKingMovementFields.renderPreview(previewKingGroup,
                  LichessMovePreview.getDragPreviewState(document.querySelector('#lfs-move-preview')), null);
                if (!previewFields.svg.isConnected
                  || previewKingGroup.querySelector(':scope > svg.lfs-king-preview-fields') !== previewFields.svg
                  || previewFields.svg.querySelector('path') !== previewFields.path) failures.push('preview identity');
                const previewStyle = getComputedStyle(previewFields.path);
                if (previewStyle.visibility !== 'visible' || previewStyle.display === 'none' || previewStyle.fill === 'none'
                  || !previewFields.path.getBoundingClientRect().width) failures.push('preview visibility');
                const ref = stableKings.find(ref => ref.piece.closest('#lfs-move-preview-drag'));
                const preview = LichessMovePreview.getDragPreviewState(document.querySelector('#lfs-move-preview'));
                const oracle = document.createElement('piece');
                LichessKingMovementFields.renderDragPreview(oracle, preview.position, preview.target, preview.blackOrientation);
                if (ref.path.getAttribute('d') !== oracle.querySelector('path')?.getAttribute('d')) failures.push('segments');
                const style = getComputedStyle(ref.path);
                if (style.visibility !== 'visible' || style.display === 'none' || style.fill === 'none'
                  || Number(style.opacity) !== 1 || Number(getComputedStyle(ref.piece).opacity) !== 1
                  || !ref.path.getBoundingClientRect().width) failures.push('visibility');
              }
              return { failures, detachments: kingDetachments, kings: stableKings.length };
            })()`);
            assert.deepEqual(result, { failures: [], detachments: 0, kings: 3 }, `cycle ${cycle}, field ${x}/${y}, move ${move}`);
          }
        }
      }
      assert.equal(await evaluate("kingDetachments"), 0, "neither dragged nor interaction-preview king fields detach during updates");
      await evaluate("kingObserver.disconnect()");
      await mouse("mouseReleased", 288, 480, "right", 0);
      await evaluate("previewKingGroup.parentElement?.remove()");
      await evaluate("LichessMovePreview.restore()");
      await settle();
    });

    await t.test("wedge and last-move highlights follow the preview board during drag and hover", async () => {
      await evaluate("setBoardFen('4k3/8/p7/8/8/R7/8/R3K3 w - - 0 1')");
      await settle();
      await mouse("mousePressed", 32, 352, "right", 2);
      await settle();
      await evaluate("new Promise(resolve => setTimeout(resolve, 80))");
      const sourceLines = await evaluate("document.querySelectorAll('svg.lfs-threat-arc path').length");
      assert.ok(sourceLines >= 2, "the origin field should show attack and defense lines");
      assert.ok(await evaluate(`(() => {
        window.dragCascadeLines = [...document.querySelectorAll('#lfs-move-preview svg[data-lfs-board-overlay] g > path[stroke^="url(#lfs-highlight-line-"]')];
        window.detachedDragLines = 0;
        window.checkDragLines = event => {
          if (event.detail?.id === 'lfs-move-preview' && dragCascadeLines.some(path => !path.isConnected)) detachedDragLines++;
        };
        document.addEventListener('lfs-hover-preview-change', checkDragLines);
        return dragCascadeLines.length;
      })()`), "the test must exercise animated cascade lines, not static threat arcs");
      await mouse("mouseMoved", 32, 288, "right", 2);
      await settle();
      await evaluate("new Promise(resolve => setTimeout(resolve, 80))");
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview > piece.white.rook[data-key=a4]') !== null"), true);
      assert.equal(await evaluate("getComputedStyle(document.querySelector('#lfs-move-preview > piece.white.rook[data-key=a4]')).opacity"), "0");
      assert.ok(await evaluate("document.querySelectorAll('#lfs-move-preview piece[data-lfs-defense-highlight]').length > 0"));
      const firstTargetLines = await evaluate("document.querySelectorAll('svg.lfs-threat-arc path').length");
      assert.ok(firstTargetLines >= 2, "attack and defense lines should persist on the first destination");
      assert.ok(await evaluate("document.querySelectorAll('#lfs-move-preview g > path[stroke^=\"url(#lfs-highlight-line-\"]').length"),
        "a field change must keep attack/defense cascade lines on the board");
      assert.equal(await evaluate("detachedDragLines"), 0, "rebuilding the board must not interrupt active lines before their renderer updates");
      await evaluate("dragCascadeLines = [...document.querySelectorAll('#lfs-move-preview g > path[stroke^=\"url(#lfs-highlight-line-\"]')]");
      assert.deepEqual(await evaluate(`(() => {
        const preview = LichessThreatCoding.getInteractionPreview(document.querySelector('#lfs-move-preview'));
        return { source: [preview?.source.row, preview?.source.col], target: [preview?.target.row, preview?.target.col], legal: preview?.legal };
      })()`), { source: [5, 0], target: [4, 0], legal: true });
      await mouse("mouseMoved", 32, 224, "right", 2);
      await settle();
      await evaluate("new Promise(resolve => setTimeout(resolve, 80))");
      assert.ok(await evaluate("document.querySelectorAll('svg.lfs-threat-arc path').length >= 2"),
        "attack and defense lines should persist when entering another destination");
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview > piece.white.rook[data-key=a5]') !== null"), true);
      assert.ok(await evaluate("document.querySelectorAll('#lfs-move-preview g > path[stroke^=\"url(#lfs-highlight-line-\"]').length"),
        "active cascade lines survive multiple field changes without another pointer move");
      assert.equal(await evaluate("detachedDragLines"), 0, "subsequent field changes also preserve active overlays");
      await evaluate("document.removeEventListener('lfs-hover-preview-change', checkDragLines)");

      await mouse("mouseReleased", 32, 224, "right", 0);
      await settle();
      assert.equal(await evaluate("getComputedStyle(document.querySelector('#lfs-move-preview > piece.white.rook[data-key=a5]')).opacity"), "1");
      await mouse("mouseMoved", 96, 416, "left", 0);
      await mouse("mouseMoved", 34, 416, "left", 0);
      await settle();
      await evaluate("new Promise(resolve => setTimeout(resolve, 80))");
      assert.ok(await evaluate("document.querySelectorAll('#lfs-move-preview piece[data-lfs-defense-highlight]').length > 0"));
      await mouse("mousePressed", 32, 480, "left", 1);
      await mouse("mouseReleased", 32, 480, "left", 0);
      await settle();
      assert.equal(await evaluate("document.getElementById('lfs-move-preview')"), null);
    });

    await t.test("right-click and Alt drags match left-click move-field indicators", async () => {
      const fen = "7k/8/3p4/8/4Q3/8/8/4R2K w - - 0 1";
      const setup = black => evaluate(`(() => {
        setBoardFen(${JSON.stringify(fen)});
        document.querySelector('.cg-wrap').classList.toggle('orientation-black', ${black});
        if (${black}) for (const piece of board.querySelectorAll('piece')) {
          piece.style.left = (87.5 - parseFloat(piece.style.left)) + '%';
          piece.style.top = (87.5 - parseFloat(piece.style.top)) + '%';
        }
      })()`);
      const capture = async boardExpression => evaluate(`(() => {
        const board = ${boardExpression};
        const interaction = LichessThreatCoding.getInteractionPreview(board);
        const paths = [...board.querySelectorAll(':scope > svg.lfs-threat-arc path')]
          .map(path => path.getAttribute('stroke') + ':' + path.getAttribute('d')).sort();
        return { legalTargets: interaction?.legalTargets?.map(({ row, col }) => ({ row, col })) ?? null, paths };
      })()`);
      for (const blackOrientation of [false, true]) {
        const screenSource = blackOrientation ? { x: 224, y: 224 } : { x: 288, y: 288 };
        let legalTargets;
        const previewPaths = [];

        for (const { button, buttons, modifiers, label } of [
          { button: "right", buttons: 2, modifiers: 0, label: "right-click" },
          { button: "left", buttons: 1, modifiers: 1, label: "Alt" }
        ]) {
          await setup(blackOrientation);
          await settle();
          await mouse("mousePressed", screenSource.x, screenSource.y, button, buttons, modifiers);
          await settle();
          const preview = await capture("document.querySelector('#lfs-move-preview')");
          assert.ok(preview.legalTargets?.some(target => target.row === 3 && target.col === 4),
            `${label}/${blackOrientation ? "black" : "white"}: the e5 move field is included`);
          assert.ok(preview.paths.length >= 2, `${label}/${blackOrientation ? "black" : "white"}: attack and defense lines are rendered`);
          legalTargets ??= preview.legalTargets;
          previewPaths.push({ label, paths: preview.paths });
          await mouse("mouseReleased", screenSource.x, screenSource.y, button, 0, modifiers);
          await evaluate("LichessMovePreview.restore()");
          await settle();
        }

        await setup(blackOrientation);
        await evaluate(`(() => {
          const blackOrientation = ${blackOrientation};
          const board = document.querySelector('.cg-wrap > cg-board');
          for (const { row, col } of ${JSON.stringify(legalTargets)}) {
            const screenRow = blackOrientation ? 7 - row : row;
            const screenCol = blackOrientation ? 7 - col : col;
            const square = document.createElement('square');
            square.className = 'move-dest';
            square.style.left = (screenCol * 12.5) + '%';
            square.style.top = (screenRow * 12.5) + '%';
            board.append(square);
          }
        })()`);
        await settle();
        await mouse("mousePressed", screenSource.x, screenSource.y, "left", 1);
        await mouse("mouseMoved", screenSource.x, screenSource.y, "left", 1);
        await settle();
        const leftClick = await capture("document.querySelector('.cg-wrap > cg-board')");
        await mouse("mouseReleased", screenSource.x, screenSource.y, "left", 0);
        await evaluate("LichessMovePreview.restore(); document.querySelector('.cg-wrap').classList.remove('orientation-black')");
        for (const preview of previewPaths) {
          assert.deepEqual(preview.paths, leftClick.paths,
            `${preview.label}/${blackOrientation ? "black" : "white"} should match left-click move-field indicators`);
        }
        await settle();
      }
    });

    await t.test("page FEN supplies the black turn when the board has no turn class", async () => {
      await evaluate("setBoardFen('4k3/8/8/8/8/4p3/8/4K3 b - - 0 1', false)");
      await settle();
      await drag("e3", "e2");
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview > piece.black.pawn[data-key=e2]') !== null"), true);
      await mouse("mousePressed", 32, 32, "left", 1);
      await mouse("mouseReleased", 32, 32, "left", 0);
      await settle();
    });

    await t.test("promotion offers and applies underpromotion", async () => {
      await evaluate("setBoardFen('4k3/P7/8/8/8/8/8/4K3 w - - 0 1')");
      await settle();
      await drag("a7", "a8");
      assert.deepEqual(await evaluate("[...document.querySelectorAll('#lfs-move-promotion-choice button')].map(button => button.dataset.promotion)"), ["Q", "R", "B", "N"]);
      assert.deepEqual(await evaluate("[...document.querySelectorAll('#lfs-move-promotion-choice button piece')].map(piece => piece.classList[1])"), ["queen", "rook", "bishop", "knight"]);
      const clip = await evaluate(`(() => {
        const root = document.documentElement;
        root.setAttribute('data-lfs-board-bevel', '');
        root.style.setProperty('--lfs-board-outer-clip', 'inset(0 round 6.25%)');
        root.style.setProperty('--lfs-board-bevel-clip', 'inset(0 round 50%)');
        const panel = document.querySelector('#lfs-move-promotion-choice');
        const native = document.createElement('div');
        native.id = 'promotion-choice';
        native.innerHTML = '<square></square><button data-lfs-promotion-tone="light"></button>';
        document.body.append(native);
        const paths = [native, panel.parentNode, ...native.children, panel.firstChild].map(el => getComputedStyle(el).clipPath);
        const hit = (x, y) => !!document.elementFromPoint(x, y)?.closest('#lfs-move-promotion-choice button');
        const hits = [hit(1, 1), hit(32, 32), hit(1, 65), hit(32, 96)];
        native.remove();
        root.removeAttribute('data-lfs-board-bevel');
        root.style.removeProperty('--lfs-board-outer-clip');
        root.style.removeProperty('--lfs-board-bevel-clip');
        return { paths, hits };
      })()`);
      assert.deepEqual(clip.paths, ["inset(0px round 6.25%)", "inset(0px round 6.25%)", ...Array(3).fill("inset(0px round 50%)")]);
      assert.deepEqual(clip.hits, [false, true, false, true]);
      await mouse("mousePressed", 32, 224, "left", 1);
      await mouse("mouseReleased", 32, 224, "left", 0);
      await settle();
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview > piece.white.knight[data-key=a8]') !== null"), true);
      await mouse("mousePressed", 32, 32, "left", 1);
      await mouse("mouseReleased", 32, 32, "left", 0);
      await settle();

      await evaluate("setBoardFen('4k3/P7/8/8/8/8/8/4K3 w - - 0 1')");
      await settle();
      await drag("a7", "a8", false, true);
      assert.deepEqual(await evaluate("[...document.querySelectorAll('#lfs-move-promotion-choice button')].map(button => button.dataset.promotion)"), ["Q", "R", "B", "N"]);
      await mouse("mousePressed", 32, 32, "left", 1);
      await mouse("mouseReleased", 32, 32, "left", 0);
      await settle();
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview > piece.white.queen[data-key=a8]') !== null"), true);
      await mouse("mousePressed", 32, 32, "left", 1);
      await mouse("mouseReleased", 32, 32, "left", 0);
      await settle();
    });

    await t.test("complete FEN rights allow castling without turn classes", async () => {
      await evaluate("setBoardFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', false)");
      await settle();
      await drag("e1", "e3");
      assert.equal(await evaluate("document.getElementById('lfs-move-preview')"), null);
      await evaluate("document.getElementById('page-init-data').remove()");
      await drag("e1", "g1");
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview > piece.white.king[data-key=g1]') !== null"), true);
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview > piece.white.rook[data-key=f1]') !== null"), true);
      await mouse("mousePressed", 32, 32, "left", 1);
      await mouse("mouseReleased", 32, 32, "left", 0);
      await settle();
    });

    await t.test("last-move geometry recovers en passant without a full FEN", async () => {
      await evaluate(`(() => {
        setBoardFen('4k3/8/8/3pP3/8/8/8/4K3 w - - 0 2', false);
        const board = document.querySelector('cg-board');
        for (const transform of ['translate(300%, 100%)', 'translate(300%, 300%)']) {
          const square = document.createElement('square');
          square.className = 'last-move';
          square.style.transform = transform;
          board.append(square);
        }
        document.getElementById('page-init-data').remove();
      })()`);
      await drag("e5", "d6");
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview > piece.white.pawn[data-key=d6]') !== null"), true);
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview > piece.black.pawn[data-key=d5]')"), null);
      await mouse("mousePressed", 32, 32, "left", 1);
      await mouse("mouseReleased", 32, 32, "left", 0);
      await settle();
    });

    await t.test("candidate variations reuse configured dashed piece paths", async () => {
      const result = await evaluate(`(() => {
        const previous = {
          userArrowDashed: previewSettings.userArrowDashed,
          userArrowWidthPercent: previewSettings.userArrowWidthPercent,
          userArrowOpacity: previewSettings.userArrowOpacity,
          userArrowDashLengthPercent: previewSettings.userArrowDashLengthPercent,
          userArrowDashGapPercent: previewSettings.userArrowDashGapPercent,
          userArrowCornerRadiusPercent: previewSettings.userArrowCornerRadiusPercent
        };
        Object.assign(previewSettings, {
          userArrowDashed: true,
          userArrowWidthPercent: 6,
          userArrowOpacity: 60,
          userArrowDashLengthPercent: 10,
          userArrowDashGapPercent: 5,
          userArrowCornerRadiusPercent: 0
        });
        LichessMovePreview.update(previewSettings);
        const board = document.createElement('cg-board');
        board.id = 'lfs-pv-preview';
        const svg = LichessMovePreview.createVariationPathSvg(
          '7k/8/8/8/8/8/8/R6K w - - 0 1', ['a1a2', 'h8g8', 'a2a4'], false);
        board.append(svg);
        document.body.append(board);
        const paths = [...svg.querySelectorAll('path')];
        const output = {
          count: paths.length,
          white: paths.find(path => path.dataset.pieceColor === 'w')?.getAttribute('d'),
          black: paths.find(path => path.dataset.pieceColor === 'b')?.getAttribute('d'),
          dash: paths[0]?.getAttribute('stroke-dasharray'),
          position: getComputedStyle(svg).position
        };
        board.remove();
        Object.assign(previewSettings, previous);
        LichessMovePreview.update(previewSettings);
        return output;
      })()`);
      assert.deepEqual(result, {
        count: 2,
        white: "M 6.25 93.75 L 6.25 81.25 L 6.25 56.25",
        black: "M 93.75 6.25 L 81.25 6.25",
        dash: "1.25 0.625",
        position: "absolute"
      });
    });

    await t.test("Wegeanalyse numbers every landing and separates two knights on c2", async () => {
      await evaluate("setBoardFen('7k/8/8/8/8/8/8/N3N2K w - - 0 1')");
      await settle();
      await evaluate("document.getElementById('lfs-preview-mode').click()");
      try {
        await drag("a1", "d4");
        await drag("e1", "b4");
        const layout = await evaluate(`(() => {
          const svg = document.querySelector('#lfs-move-preview .lfs-move-preview-paths');
          const labels = [...svg.querySelectorAll('text[data-square]')];
          const shared = labels.filter(label => label.dataset.square === 'c2').map(label => label.getBBox());
          const target = labels.find(label => label.dataset.square === 'd4').getBBox();
          return {
            steps: labels.map(label => label.dataset.square + label.textContent).sort(),
            segments: svg.querySelectorAll('path[data-route-step]').length,
            separate: shared[0].x + shared[0].width < shared[1].x,
            target: target.x > 43.75 && target.y + target.height < 56.25,
            distinct: new Set(labels.filter(label => label.dataset.square === 'c2').map(label => label.getAttribute('fill'))).size,
            base: labels.filter(label => label.hasAttribute('data-route-end')).every(label => label.getAttribute('fill') === previewSettings.whitePieceColor)
          };
        })()`);
        assert.deepEqual(layout, {
          steps: ["b31", "b42", "c21", "c21", "d31", "d42"], segments: 8, separate: true, target: true, distinct: 2, base: true
        });
        assert.ok(await evaluate(`(() => {
          const previous = previewSettings.routeColorVariationPercent;
          try {
            previewSettings.routeColorVariationPercent = 0;
            LichessMovePreview.update(previewSettings);
            const svg = document.querySelector('#lfs-move-preview .lfs-move-preview-paths');
            return [...svg.querySelectorAll('path[data-route-step],text[data-square]')].every(node =>
              node.getAttribute(node.localName === 'text' ? 'fill' : 'stroke') === previewSettings.whitePieceColor);
          } finally {
            previewSettings.routeColorVariationPercent = previous;
            LichessMovePreview.update(previewSettings);
          }
        })()`));
      } finally {
        await evaluate("document.getElementById('lfs-preview-mode').click()");
      }
    });

    await t.test("route targets stay above and to the right in the rounded corner after a flip", async () => {
      await evaluate("setBoardFen('4k3/5N2/8/8/8/1N6/8/6K1 w - - 0 1')");
      await settle();
      await evaluate("document.getElementById('lfs-preview-mode').click()");
      try {
        for (const black of [false, true]) {
          await evaluate("LichessMovePreview.restore(); document.querySelector('.cg-wrap').classList.toggle('orientation-black', " + black + ")");
          await settle();
          await drag(black ? "b3" : "f7", black ? "a1" : "h8", black);
          const corner = await evaluate(`(() => {
            const label = document.querySelector('#lfs-move-preview text[data-route-end]');
            const box = label.getBBox();
            return [label.dataset.square, box.x > 93.75, box.y + box.height < 6.25,
              Math.hypot(box.x + box.width - 93.75, box.y - 6.25) < 6.25];
          })()`);
          assert.deepEqual(corner, [black ? "a1" : "h8", true, true, true]);
        }
      } finally {
        await evaluate("document.getElementById('lfs-preview-mode').click(); document.querySelector('.cg-wrap').classList.remove('orientation-black')");
      }
    });

    await t.test("same-piece turns share a configurable rounded path", async () => {
      await evaluate("setBoardFen('4k3/8/8/8/8/8/8/R3K3 w - - 0 1')");
      await settle();
      await drag("a1", "a2");
      await drag("e8", "e7");
      await drag("a2", "d2");
      const whitePath = "document.querySelector('#lfs-move-preview path[data-piece-color=w]')";
      assert.match(await evaluate(`${whitePath}.getAttribute('d')`), / Q /);
      await evaluate("previewSettings.userArrowCornerRadiusPercent = 0; LichessMovePreview.update(previewSettings)");
      assert.doesNotMatch(await evaluate(`${whitePath}.getAttribute('d')`), / Q /);
      await evaluate("previewSettings.userArrowCornerRadiusPercent = 100; LichessMovePreview.update(previewSettings)");
      assert.match(await evaluate(`${whitePath}.getAttribute('d')`), / Q /);
      await mouse("mousePressed", 32, 32, "left", 1);
      await mouse("mouseReleased", 32, 32, "left", 0);
      await settle();
      await evaluate("previewSettings.userArrowCornerRadiusPercent = 25; LichessMovePreview.update(previewSettings)");
    });

    await t.test("board changes and setting changes discard stale previews", async () => {
      await evaluate("setBoardFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')");
      await settle();
      await drag("e2", "e4");
      assert.equal(await evaluate("Boolean(document.getElementById('lfs-move-preview'))"), true);
      await evaluate("setBoardFen('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1')");
      await settle();
      assert.equal(await evaluate("document.getElementById('lfs-move-preview')"), null);
      assert.equal(await evaluate("document.querySelector('.main-board cg-board > piece.white.pawn[data-key=e4]') !== null"), true);

      await evaluate("setBoardFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')");
      await settle();
      await drag("e2", "e4");
      await evaluate("previewSettings.userArrowMode = 'normal'; LichessMovePreview.update(previewSettings)");
      assert.equal(await evaluate("document.getElementById('lfs-move-preview')"), null);
      await evaluate("previewSettings.userArrowMode = 'rightClickPreview'; LichessMovePreview.update(previewSettings)");
    });

    await t.test("preview skips unrelated history, checks the live node, and intersects ambiguous rights", async () => {
      const result = await evaluate(`(() => {
        const fen = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";
        setBoardFen(fen);
        const data = document.getElementById("page-init-data");
        data.textContent = JSON.stringify({ moves: [
          { fen }, { fen: fen.replace("KQkq", "Qkq") },
          ...Array.from({ length: 200 }, (_, i) => ({ fen: "4k3/8/8/8/8/8/8/4K3 w - - 0 " + (i + 1) }))
        ] });
        const sendFen = (value, identity) => window.dispatchEvent(new MessageEvent("message", {
          source: window, origin: location.origin, data: { channel: "lfs-move-preview-fen",
            fen: value, variant: "standard", identity }
        }));
        const original = LichessMovePreviewBoard.parseFen;
        const query = document.querySelectorAll;
        let parsed = 0, scans = 0;
        LichessMovePreviewBoard.parseFen = value => { parsed++; return original(value); };
        document.querySelectorAll = function(selector) {
          if (selector.includes(".analyse__moves")) scans++;
          return query.call(this, selector);
        };
        const select = () => {
          parsed = scans = 0;
          board.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 2,
            pointerId: 7, clientX: 288, clientY: 480 }));
          const canCastle = !!document.querySelector("#lfs-move-preview-drag square[data-key=g1]");
          return { canCastle, parsed, scans };
        };
        try {
          sendFen("4k3/8/8/8/8/8/8/4K3 w - - 0 1", "stale");
          const fallback = select();
          LichessMovePreview.restore();
          sendFen(fen, "live");
          const live = select();
          sendFen(fen, "live");
          const stillActive = LichessMovePreview.isActive();
          sendFen(fen, "different-node");
          return { fallback, live, stillActive, stopped: !LichessMovePreview.isActive() };
        } finally {
          LichessMovePreview.restore();
          document.querySelectorAll = query;
          LichessMovePreviewBoard.parseFen = original;
        }
      })()`);
      assert.equal(result.fallback.canCastle, false);
      assert.equal(result.fallback.parsed, 2);
      assert.deepEqual(result.live, { canCastle: true, parsed: 0, scans: 0 });
      assert.equal(result.stillActive && result.stopped, true);
    });

    await t.test("animated piece style writes skip snapshots but real position changes still restore", async () => {
      await send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/observer` });
      for (let attempt = 0; attempt < 100; attempt++) {
        if (await evaluate("Boolean(window.LichessMovePreview)")) break;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      await evaluate("setBoardFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')");
      await settle();
      await drag("e2", "e4");
      const animationReads = await evaluate(`(async () => {
        const board = document.querySelector('.main-board cg-board');
        const originalRect = board.getBoundingClientRect.bind(board);
        const pawn = board.querySelector('piece.white.pawn[data-key=e2]');
        board.getBoundingClientRect = () => { window.previewBoardRectReads++; window.lastBoardRead = new Error().stack; return originalRect(); };
        const results = {};
        for (const motionClass of ['anim', 'dragging']) {
          window.previewBoardRectReads = 0;
          pawn.classList.add(motionClass);
          for (let frame = 0; frame < 5; frame++) {
            pawn.style.transform = 'translate(' + frame * 10 + '%, 600%)';
            await new Promise(resolve => requestAnimationFrame(resolve));
          }
          results[motionClass] = { during: window.previewBoardRectReads, trace: window.lastBoardRead };
          pawn.classList.remove(motionClass);
          await new Promise(resolve => requestAnimationFrame(resolve));
          results[motionClass].settled = window.previewBoardRectReads;
        }
        return results;
      })()`);
      for (const motionClass of ["anim", "dragging"]) {
        assert.equal(animationReads[motionClass].during, 0, animationReads[motionClass].trace);
        assert.ok(animationReads[motionClass].settled > 0);
      }
      assert.equal(await evaluate("Boolean(document.getElementById('lfs-move-preview'))"), true);

      await evaluate("window.previewBoardRectReads = 0; setBoardFen('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1')");
      await settle();
      assert.ok(await evaluate("window.previewBoardRectReads > 0"));
      assert.equal(await evaluate("document.getElementById('lfs-move-preview')"), null);
    });

    await t.test("losing window focus does not reset a completed preview", async () => {
      await evaluate("setBoardFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')");
      await settle();
      await drag("e2", "e4");
      await evaluate("window.dispatchEvent(new Event('blur'))");
      assert.equal(await evaluate("Boolean(document.getElementById('lfs-move-preview'))"), true);
      await mouse("mousePressed", 32, 32, "left", 1);
      await mouse("mouseReleased", 32, 32, "left", 0);
      await settle();
    });

    await t.test("black orientation works and normal arrow mode receives right-click input", async () => {
      await evaluate("setBoardFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')");
      await settle();
      await evaluate("document.querySelector('.cg-wrap').classList.replace('orientation-white', 'orientation-black')");
      await settle();
      await drag("e2", "e4", true);
      assert.equal(await evaluate("document.querySelector('#lfs-move-preview > piece.white.pawn[data-key=e4]')?.style.left"), "37.5%");
      await mouse("mousePressed", 32, 32, "left", 1);
      await mouse("mouseReleased", 32, 32, "left", 0);
      await settle();

      await evaluate("previewSettings.userArrowMode = 'normal'; LichessMovePreview.update(previewSettings)");
      await drag("e2", "e4", true);
      assert.equal(await evaluate("document.getElementById('lfs-move-preview')"), null);
      assert.equal(await evaluate("window.bubbledRightPresses > 0"), true);
    });

    await t.test("locked Zen preview slides as a unit, packs branches and mirrors puzzle controls", async () => {
      const viewport = width => send("Emulation.setDeviceMetricsOverride", { width, height: 720, deviceScaleFactor: 1, mobile: false });
      await viewport(1280);
      await evaluate("sessionStorage.removeItem('lfs-preview-lock')");
      await send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/zen` });
      for (let i = 0; i < 80; i++) {
        if (await evaluate("!!document.querySelector('html[data-lfs-zen-mode]:not([data-lfs-board-layout-pending]) #lfs-zen-hint')")) break;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      assert.deepEqual(runtimeErrors, []);
      assert.equal(await evaluate("document.querySelector('cg-board').getBoundingClientRect().left"), 384);
      const home = () => evaluate(`(() => {
        const link = document.getElementById("lfs-zen-home");
        const rect = link.getBoundingClientRect();
        return [link.getAttribute("href"), link.getAttribute("aria-label"), !!link.querySelector("svg.lfs-icon path"),
          getComputedStyle(link).position, rect.left, rect.top, document.elementFromPoint(28,28) === link];
      })()`);
      assert.deepEqual(await home(), ["/", "Zur Lichess-Startseite", true, "fixed", 6, 6, true]);
      const motion = await evaluate(`(async () => {
        window.el = selector => document.querySelector(selector);
        window.box = selector => el(selector).getBoundingClientRect();
        window.lock = () => el('#lfs-preview-lock').click();
        const frame = () => new Promise(requestAnimationFrame);
        const sample = () => {
          const rect = box("cg-board");
          return [rect.left, box("piece[data-key=e2]").left - rect.left,
            box(".lfs-zen-puzzle-outline").left - rect.left, box(".material").left - rect.right,
            box("#lfs-move-preview-mix").left - rect.left, rect.top];
        };
        lock();
        const host = el('[data-lfs-zen-board]');
        const timing = host.getAnimations()[0].effect.getTiming();
        const tint = el('.lfs-preview-tint');
        const fade = tint.getAnimations().find(a => a.transitionProperty === "opacity");
        const samples = [sample()];
        while (host.getAnimations().length && samples.length < 120) {
          await frame();
          document.dispatchEvent(new Event('lfs-game-clock-change'));
          samples.push(sample());
        }
        await fade.finished;
        return { samples, duration: timing.duration, easing: timing.easing,
          fadeMs:fade.effect.getTiming().duration, opacity:getComputedStyle(tint).opacity };
      })()`);
      const { samples } = motion;
      assert.equal(motion.easing, "cubic-bezier(0.36, 0, 0.64, 1)");
      assert.equal(motion.duration, 360);
      assert.equal(motion.fadeMs, 500);
      assert.equal(motion.opacity, "0.3");
      assert.ok(samples.some(([x]) => x > 384 && x < 469));
      assert.equal(samples.at(-1)[0], 469);
      for (const [i, frame] of samples.entries()) {
        if (i) assert.ok(frame[0] >= samples[i - 1][0] - .01, JSON.stringify(frame));
        assert.ok(frame.slice(1).every((value, j) => Math.abs(value - samples[0][j + 1]) < .1), JSON.stringify([frame, samples[0]]));
      }
      const origin = () => evaluate(`(() => {
        const root = box('[data-base]'), board = box('cg-board');
        return [root.left + root.width / 2 - board.left / 2, root.top - board.top, root.width, root.height,
          getComputedStyle(el('[data-base]')).borderRadius, el('#lfs-preview-snapshots').dataset.side];
      })()`);
      const treeOrigin = [0, 0, 36, 36, "50%", "tree"];
      assert.deepEqual(await origin(), treeOrigin);
      const slideDone = () => evaluate("Promise.all(el('[data-lfs-zen-board]').getAnimations().map(a=>a.finished.catch(()=>{}))).then(()=>box('cg-board').left)");
      const changeShift = async value => {
        await evaluate(`storageListeners.forEach(fn => fn({zenPreviewShiftPercent:{newValue:${value}}}, 'local'))`);
        await settle();
        return slideDone();
      };
      assert.equal(await changeShift(100), 666);
      assert.deepEqual(await origin(), treeOrigin);
      assert.equal(await changeShift(30), 469);
      assert.deepEqual(await evaluate(`(async () => {
        window.configureSlide = (duration, curve, fade) => storageListeners.forEach(fn => fn({
          zenPreviewSlideMs:{newValue:duration}, zenPreviewSlideCurve:{newValue:curve}, zenPreviewFadeMs:{newValue:fade}
        }, 'local'));
        configureSlide(270,[.21,-9,.82,-81],640);
        lock();
        const timing = el('[data-lfs-zen-board]').getAnimations()[0].effect.getTiming();
        const tint = el('.lfs-preview-tint');
        const fade = tint.getAnimations().find(a => a.transitionProperty === "opacity");
        fade.pause();
        fade.currentTime = 320;
        const middle = getComputedStyle(tint);
        const result = [timing.duration, timing.easing, fade.effect.getTiming().duration,
          Number(middle.opacity).toFixed(2), middle.boxShadow !== "none"];
        fade.play();
        await fade.finished;
        return [...result,getComputedStyle(tint).opacity];
      })()`), [270,"cubic-bezier(0.21, 0.1, 0.82, 0.9)",640,"0.15",true,"0"]);
      assert.equal(await slideDone(), 384);
      assert.deepEqual(await evaluate(`(() => {
        configureSlide(0,[0,0,1,-90],0);
        lock();
        const tint = el('.lfs-preview-tint');
        const result = [box('cg-board').left,el('[data-lfs-zen-board]').getAnimations().length,
          getComputedStyle(tint).opacity, tint.getAnimations().length];
        lock();
        return [...result,box('cg-board').left,getComputedStyle(tint).opacity];
      })()`), [469,0,"0.3",0,384,"0"]);
      await evaluate("configureSlide(360,[.36,0,.64,-90],500)");
      for (const [button, modifiers] of [["left", 1], ["right", 0]]) {
        const top = await evaluate("box('cg-board').top");
        const buttons = button === "right" ? 2 : 1;
        const move = (type, rank) => mouse(type, 384 + 4.5 * 64, top + (8.5 - rank) * 64,
          button, type === "mouseReleased" ? 0 : buttons, modifiers, false);
        await move("mousePressed", 2);
        await move("mouseReleased", 5);
        assert.deepEqual(await evaluate("[LichessMovePreview.isActive(),box('cg-board').left,!!el('[data-base]')]"), [false,384,false]);
        await move("mousePressed", 2);
        await move("mouseMoved", 4);
        await settle();
        assert.deepEqual(await evaluate("[box('cg-board').left,!!el('[data-base]')]"), [384,false]);
        await move("mouseReleased", 4);
        assert.equal(await evaluate("el('[data-lfs-zen-board]').getAnimations().length"), 1);
        assert.equal(await slideDone(), 469);
        assert.deepEqual(await origin(), treeOrigin);
        assert.deepEqual(await evaluate(`[el('#lfs-preview-lock').ariaPressed,box('.lfs-snapshot-add').width,
          box('#lfs-move-preview').left,box('#lfs-move-preview-mix').left]`), ["false",32,469,469]);
        if (button === "left") {
          await tapControl();
          await loadSlot("s");
          assert.deepEqual(await origin(), treeOrigin);
          assert.equal(await evaluate("box('cg-board').left"), 469);
          await evaluate("el('[data-slot]').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true}))");
          await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key:'Escape' }))");
        } else {
          await mouse("mousePressed", 500, top + 32, "left", 1);
          await mouse("mouseReleased", 500, top + 32, "left", 0);
        }
        assert.equal(await slideDone(), 384);
        assert.equal(await evaluate("!!el('[data-base]')"), false);
      }
      await evaluate("lock()");
      assert.equal(await slideDone(), 469);
      const play = async (from, to) => {
        const { left, top } = await evaluate("box('cg-board').toJSON()");
        for (const [type, key] of [["mousePressed", from], ["mouseMoved", to], ["mouseReleased", to]]) {
          await mouse(type, left + (key.charCodeAt(0) - 96.5) * 64, top + (8.5 - Number(key[1])) * 64,
            "left", type === "mouseReleased" ? 0 : 1, 0, false);
        }
        await settle();
      };
      const settledTree = () => evaluate("Promise.all(el('#lfs-preview-snapshots').getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{}))).then(()=>true)");
      const step = async key => {
        await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'${key}'}))`);
        await settledTree();
        return evaluate(`el('.lfs-tree-progress') ? -parseFloat(getComputedStyle(el('.lfs-tree-progress')).strokeDashoffset) : null`);
      };
      await play("e2", "e4"); await tapControl();
      await play("e7", "e5"); await play("g1", "f3"); await play("b8", "c6"); await play("f1", "c4");
      await tapControl();
      for (const distance of [75,50,25,null]) assert.equal(await step("ArrowLeft"), distance);
      for (const distance of [25,50,75,null]) assert.equal(await step("ArrowRight"), distance);
      await loadSlot("1");
      await play("c7", "c5");
      assert.equal(await evaluate("!!el('.lfs-tree-progress')"), false);
      await evaluate("LichessMovePreview.endGame()");
      await settle();

      const dragGrip = async vertical => {
        const axis = vertical ? "vertical" : "horizontal";
        const pos = () => evaluate("el('.lfs-snapshot-list')." + (vertical ? "scrollTop" : "scrollLeft"));
        const data = await evaluate(`(() => {
          window.grip = el('.lfs-tree-grip[aria-orientation=${axis}]');
          const r = grip.getBoundingClientRect();
          const style = getComputedStyle(grip,'::before');
          return [r.left+r.width/2, r.top+r.height/2,style.${vertical ? "width" : "height"},style.borderWidth,style.borderRadius];
        })()`);
        const [x,y,...rest] = data;
        assert.deepEqual(rest, ["4px","0px","999px"]);
        const before = await pos();
        await mouse("mouseMoved", x, y, "none", 0);
        await settledTree();
        assert.equal(await evaluate(`getComputedStyle(grip,'::before').${vertical ? "width" : "height"}`), "8px");
        await mouse("mousePressed", x, y, "left", 1);
        await mouse("mouseMoved", x - (vertical ? 0 : 20), y - (vertical ? 20 : 0), "left", 1);
        assert.equal(await evaluate("grip.hasAttribute('data-dragging')"), true);
        await mouse("mouseReleased", x, y, "left", 0, 0, false);
        await settle();
        assert.ok(await pos() < before, axis + " grip moves the tree");
        assert.equal(await evaluate("grip.hasAttribute('data-dragging')"), false);
        await mouse("mouseMoved", 10, 10, "none", 0);
      };
      for (const move of ["e2e4","e7e5","g1f3","b8c6","f1c4","g8f6","d2d3","f8c5","c2c3","d7d6"]) {
        await play(move.slice(0,2),move.slice(2)); await tapControl();
      }
      await settledTree();
      await dragGrip(true);
      await evaluate("LichessMovePreview.endGame()");
      await settle();
      await play("e2", "e4");
      assert.equal(await evaluate(`(() => {
        const key = (type, key, ctrlKey = true) => document.dispatchEvent(new KeyboardEvent(type, {key, ctrlKey}));
        key('keydown','s',false);
        key('keydown','Control'); key('keydown','c'); key('keyup','c'); key('keyup','Control',false);
        key('keydown','Control'); window.dispatchEvent(new Event('blur')); key('keyup','Control',false);
        key('keydown','Control'); window.dispatchEvent(new WheelEvent('wheel')); key('keyup','Control',false);
        const input = document.createElement('textarea');
        document.body.append(input);
        for (const type of ['keydown','keyup']) input.dispatchEvent(new KeyboardEvent(type, { key:'Control', bubbles:true }));
        input.remove();
        return document.querySelectorAll('[data-slot]').length;
      })()`), 0);
      // A held right Control saves once, on release.
      assert.equal(await evaluate(`(() => {
        for (const repeat of [false,true]) document.dispatchEvent(new KeyboardEvent('keydown', {
          key:'Control', code:'ControlRight', ctrlKey:true, repeat
        }));
        const count = document.querySelectorAll('[data-slot]').length;
        document.dispatchEvent(new KeyboardEvent('keyup', {key:'Control', code:'ControlRight'}));
        return count;
      })()`), 0);
      await play("e7", "e5"); await tapControl();
      await play("g1", "f3"); await tapControl();
      await loadSlot("1");
      await play("c7", "c5"); await tapControl();
      await loadSlot("s");
      await play("d2", "d4"); await tapControl();
      await settledTree();
      assert.deepEqual(await origin(), treeOrigin);
      const tree = await evaluate(`(() => {
        window.slot = n => el('[data-slot="'+n+'"]');
        const rects = [1,2,3,4,5].map(n => slot(n).getBoundingClientRect());
        const [one,two,three,four,five] = rects;
        const cx = r => r.left + r.width / 2;
        return [document.querySelectorAll('.lfs-snapshot-lines path').length,
          Math.abs(cx(one) - (cx(two)+cx(four))/2) < .1, cx(two) === cx(three), two.right < four.left,
          one.top === five.top, one.bottom < two.top, two.bottom < three.top, one.right < five.left,
          rects.every(r => r.left > 0 && r.right < box('.lfs-snapshot-add').left && r.bottom < box('cg-board').bottom),
          document.elementFromPoint(cx(two),two.top+10)?.dataset.slot];
      })()`);
      assert.deepEqual(tree, [5,true,true,true,true,true,true,true,true,"2"]);
      const saveButton = () => evaluate(`(() => {
        const board = box('cg-board'), add = box('.lfs-snapshot-add');
        const x = add.left + add.width/2, y = add.top + add.height/2;
        return [board.left - add.right, Math.abs(y - board.top - board.height/2) < .01,
          document.elementFromPoint(x,y) === el('.lfs-snapshot-add')];
      })()`);
      assert.deepEqual(await saveButton(), [8,true,true]);
      const aligned = (...ids) => evaluate(`${JSON.stringify(ids)}.every(id => {
        const rect = slot(id).getBoundingClientRect();
        return Math.abs(rect.left + rect.width/2 - box('cg-board').left/2) < 1;
      })`);
      assert.ok(await aligned(5));
      await loadSlot("3");
      await settledTree();
      assert.ok(await aligned(1,2,3));
      for (const [value, expected] of [[0,384], [50,525], [30,469]]) {
        assert.equal(await changeShift(value), expected);
        await settledTree();
        assert.deepEqual(await origin(), treeOrigin);
        assert.ok(await aligned(1,2,3));
      }
      await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowDown'}))");
      await settledTree();
      assert.ok(await aligned(1,2,3), 'the last snapshot keeps its branch centered');
      await loadSlot("4");
      await settledTree();
      assert.ok(await aligned(1,4));
      await loadSlot("5");
      await settledTree();
      await evaluate("slot(2).dispatchEvent(new MouseEvent('contextmenu', {bubbles:true}))");
      await settledTree();
      assert.equal(await evaluate("slot(3).dataset.parent"), "1");
      await viewport(960);
      await settle(); await settle();
      assert.deepEqual(await origin(), treeOrigin);
      assert.deepEqual(await saveButton(), [8,true,true]);
      await evaluate("for (let i=0;i<20;i++) el('.lfs-snapshot-add').click()");
      await settledTree();
      assert.equal(await evaluate("el('.lfs-snapshot-list').scrollWidth > el('.lfs-snapshot-list').clientWidth"), true);
      assert.equal(await evaluate("Math.abs(box('[data-slot]:last-child').left + 20 - box('cg-board').left/2) < 1"), true);
      await dragGrip(false);
      const scrolled = await evaluate(`(() => {
        const list = el('.lfs-snapshot-list');
        const before = list.scrollLeft;
        list.dispatchEvent(new WheelEvent('wheel', {deltaY:-300, cancelable:true}));
        return [before, list.scrollLeft];
      })()`);
      assert.ok(scrolled[1] < scrolled[0]);
      await settle();
      assert.equal(await evaluate("el('.lfs-snapshot-list').scrollLeft"), scrolled[1]);
      await loadSlot("3");
      await settledTree();
      for (let i=0; i<35 && !(await aligned(1,3)); i++) await settle();
      assert.ok(await aligned(1,3), "selecting after manual scrolling centers the whole branch");
      const zenKey = () => evaluate("document.dispatchEvent(new KeyboardEvent('keydown', {key:'z'}))");
      await zenKey(); await settle();
      assert.deepEqual(await evaluate("[!!el('.lfs-snapshot-lines'), !!el('#lfs-zen-hint'), box('cg-board').left]"), [false,false,0]);
      assert.equal(await evaluate("getComputedStyle(el('#lfs-zen-home')).display"), "none");
      await zenKey(); await settle(); await settledTree();
      assert.deepEqual(await home(), ["/", "Zur Lichess-Startseite", true, "fixed", 6, 6, true]);
      assert.ok(await aligned(1,3));
      await evaluate(`window.actions = [];
        el('.view_solution').addEventListener('click', e => {
          actions.push(e.target.textContent);
          e.target.classList.toggle('button-empty');
        });
        el('#lfs-zen-solution').click();
        el('.view_solution').classList.add('show')`);
      await settle();
      assert.deepEqual(await evaluate(`[actions.length, ...[...document.querySelectorAll('.lfs-zen-puzzle-actions button')].map(b =>
        [b.title, !!b.querySelector('svg.lfs-icon path'), getComputedStyle(b).visibility, b.disabled])]`),
        [0, ["Hinweis anzeigen", true, "visible", false], ["Lösung anzeigen", true, "visible", false]]);
      await evaluate("el('#lfs-zen-hint').click()");
      await settle();
      assert.deepEqual(await evaluate("[actions, el('#lfs-zen-hint').ariaPressed, LichessMovePreview.isActive()]"), [["Hint"], "true", false]);
      await evaluate("el('#lfs-zen-solution').click(); el('.puzzle__feedback').className='puzzle__feedback after'");
      await settle();
      assert.deepEqual(await evaluate("[actions, !!el('#lfs-zen-hint')]"), [["Hint","Solution"],false]);
      assert.equal(await evaluate(`(async () => {
        lock();
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        const before = box('cg-board').left;
        lock();
        const delta = Math.abs(before - box('cg-board').left);
        lock();
        await Promise.all(el('[data-lfs-zen-board]').getAnimations().map(a=>a.finished));
        return delta < .1 && box('cg-board').left === (innerWidth - 512) / 2;
      })()`), true);
      await send("Emulation.setEmulatedMedia", { features: [{name:"prefers-reduced-motion", value:"reduce"}] });
      assert.deepEqual(await evaluate(`(() => {
        for (const [type,key,code] of [['keydown','Control','ControlLeft'],['keydown','AltGraph','AltRight'],
            ['keyup','AltGraph','AltRight'],['keyup','Control','ControlLeft']]) {
          document.dispatchEvent(new KeyboardEvent(type, {key, code, ctrlKey:type==='keydown',altKey:key==='AltGraph'}));
        }
        return [el('#lfs-preview-lock').ariaPressed, el('[data-lfs-zen-board]').getAnimations().length,
          box('cg-board').left, document.querySelectorAll('[data-slot]').length];
      })()`), ["true",0,267,24]);
      // Reopening retains every slot but only draws diagrams near the viewport.
      await settle(); await settle();
      const mounted = () => evaluate("document.querySelectorAll('[data-slot] .lfs-snapshot-board').length");
      const visible = await mounted();
      assert.ok(visible > 0 && visible < 24, "no full rebuild of offscreen diagrams");
      await evaluate("el('.lfs-snapshot-list').scrollLeft = 0");
      for (let i=0; i<10 && (await mounted()) === visible; i++) await settle();
      assert.ok(await mounted() > visible, "panning loads the next visible diagrams");
      await viewport(660);
      await settle(); await settle();
      assert.deepEqual(await home(), ["/", "Zur Lichess-Startseite", true, "fixed", 6, 6, true]);
      await evaluate("el('#lfs-zen-home').click()");
      for (let i=0; i<80; i++) {
        if (await evaluate("location.pathname === '/' && document.readyState === 'complete'")) break;
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      assert.equal(await evaluate("location.pathname"), "/");
    });

    assert.deepEqual(runtimeErrors, []);
  } finally {
    socket?.close();
    if (browser && browser.exitCode === null) {
      await new Promise(resolve => {
        browser.once("exit", resolve);
        browser.kill();
      });
    }
    await new Promise(resolve => server.close(resolve));
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
