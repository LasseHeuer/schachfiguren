const { test } = require("node:test");
const assert = require("node:assert/strict");
require("./colors.js");
require("./settings.js");
require("./threat-coding.js");
require("./highlight-line-preview.js");
const colors = globalThis.LichessColors;
const settings = globalThis.LichessSettings;
const threats = globalThis.LichessThreatCoding;

test("piece hover reacts immediately and only checks the latest fallback position", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const frames = new Map();
  let nextFrame = 0;
  class Element {
    constructor(isPiece = false) {
      this.isPiece = isPiece;
      this.isConnected = true;
      this.classList = { contains: () => false };
      this.animateCount = 0;
    }
    closest(selector) {
      if (this.isPiece && selector.includes("piece.white")) return this;
      return selector === ".main-board, .mini-game" ? container : null;
    }
    matches() { return false; }
    querySelector() { return null; }
    setAttribute() {}
    removeAttribute() {}
    animate() {
      this.animateCount++;
      return { finished: new Promise(() => {}), cancel() {} };
    }
    getBoundingClientRect() { return this.rect; }
  }
  const pieceA = new Element(true);
  pieceA.rect = { left: 75, top: 75, width: 50, height: 50 };
  const pieceB = new Element(true);
  pieceB.rect = { left: 275, top: 75, width: 50, height: 50 };
  const board = {
    getBoundingClientRect: () => ({ width: 400, height: 400 }),
    querySelectorAll: () => [pieceA, pieceB]
  };
  const container = { querySelector: () => board };
  const overlay = new Element();
  const handlers = {};
  const context = vm.createContext({
    Element,
    document: { documentElement: {}, addEventListener(type, handler) { handlers[type] = handler; }, elementFromPoint: () => overlay },
    window: { addEventListener() {} },
    MutationObserver: class { observe() {} },
    requestAnimationFrame(callback) { frames.set(++nextFrame, callback); return nextFrame; },
    cancelAnimationFrame(id) { frames.delete(id); }
  });
  const source = readFileSync(join(__dirname, "piece-bounce.js"), "utf8");
  vm.runInContext(source, context);
  const api = context.LichessPieceBounce;
  api.update({ enabled: true, pieceBounceEnabled: true, disableAnimations: false, pieceBounceLoop: false,
    pieceBounceStyle: "wiggle-only", pieceBounceWiggleCurve: [0.2, -14, 0.6, -88],
    pieceBounceWiggleAngle: 5, pieceBounceWiggleDuration: 500, pieceBounceTiming: 0 });
  const move = (target, clientX) => handlers.pointermove({ type: "pointermove", pointerType: "mouse", target, clientX, clientY: 100 });

  move(pieceA, 100);
  assert.equal(pieceA.animateCount, 1, "direct piece hits start without waiting for an animation frame");
  move(overlay, 100);
  move(overlay, 300);
  assert.equal(frames.size, 1, "fallback hit tests share one pending frame instead of queuing mouse events");
  const callback = frames.values().next().value;
  frames.clear();
  callback();
  assert.equal(pieceA.animateCount, 1, "the obsolete fallback position is discarded");
  assert.equal(pieceB.animateCount, 1, "the most recent fallback position determines the hover target");
});

test("game analysis publishes only known mainline clock states", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const messages = [];
  const events = {};
  let observing = false;
  const nodes = [{ ply: 0, clock: 6000, fen: "start" }, { ply: 1, clock: 3000, fen: "one" },
    { ply: 2, clock: 4500, fen: "two" }, { ply: 3, clock: 0, fen: "three" }];
  const analysis = { asyncReady: true, chessground: {}, data: { game: { id: "abcdefgh" } },
    mainline: nodes, nodeList: nodes.slice(0, 3), node: nodes[2] };
  const window = { site: { analysis }, lichess: { events: { on(name, fn) { events[name] = fn; } } },
    postMessage(value) { messages.push(value); }, addEventListener(name, fn) { events[name] = fn; } };
  const context = vm.createContext({ window, location: { pathname: "/game/abcdefgh/white", origin: "https://lichess.org" },
    document: { addEventListener() {} }, MutationObserver: class { observe() { observing = true; } disconnect() {} },
    requestAnimationFrame(fn) { fn(); } });
  vm.runInContext(readFileSync(join(__dirname, "move-preview-main.js"), "utf8"), context);
  assert.equal(observing, true);
  const clocks = () => JSON.parse(JSON.stringify(messages.filter(message => message.channel === "lfs-analysis-clocks").at(-1).clocks));
  assert.deepEqual(clocks(), { white: 50, black: 75 });
  const before = messages.length;
  events.message({ source: window, origin: context.location.origin,
    data: { channel: "lfs-move-preview-state-request", fenOnly: true } });
  assert.deepEqual(messages.slice(before).map(value => value.channel), ["lfs-move-preview-fen"]);
  assert.equal(messages.at(-1).fen, "two");
  analysis.nodeList = nodes.slice(0, 4); analysis.node = nodes[3]; events.ply();
  assert.deepEqual(clocks(), { white: 0, black: 75 });
  analysis.nodeList = [nodes[0], { ply: 1, clock: 1000 }]; events.ply();
  assert.equal(clocks(), null);
  delete nodes[2].clock; analysis.nodeList = nodes.slice(0, 3); events.ply();
  assert.deepEqual(clocks(), { white: 50 });
  analysis.ongoing = true; events.ply();
  assert.equal(clocks(), null);
  // Clock values from Lichess game HqjDTU4A, in centiseconds; initial is in seconds.
  const gameNodes = [{ ply: 0, clock: 18000, fen: "start" }, { ply: 1, clock: 18000, fen: "one" },
    { ply: 2, clock: 18000, fen: "two" }, { ply: 3, clock: 17776, fen: "three" },
    { ply: 4, clock: 17928, fen: "four" }];
  analysis.ongoing = false;
  analysis.data = { game: { id: "HqjDTU4A" }, clock: { initial: 180, increment: 0 } };
  analysis.mainline = gameNodes; analysis.nodeList = gameNodes.slice(); analysis.node = gameNodes[4];
  events.ply();
  assert.deepEqual(clocks(), { white: 17776 / 18000 * 100, black: 17928 / 18000 * 100 });
  analysis.nodeList = gameNodes.slice(0, 1); analysis.node = gameNodes[0]; events.ply();
  assert.deepEqual(clocks(), { white: 100, black: 100 });
});

test("fullscreen board size cap survives a content-script restart", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const source = readFileSync(join(__dirname, "content.js"), "utf8");
  const marker = "  chrome.runtime.onMessage.addListener";
  const createStorage = (initial, storageKey = "lfsPuzzleBoardSizeCap") => {
    const values = new Map(initial ? [[storageKey, initial]] : []);
    return {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, String(value)),
      removeItem: key => values.delete(key)
    };
  };
  const createBoard = (width, height, boardWidth = width * 0.75, boardHeight = height * 0.75) => {
    const attributes = new Set();
    const properties = new Map();
    const wrapper = {
      closest: () => null,
      style: {
        setProperty: (key, value) => properties.set(key, value),
        getPropertyValue: key => properties.get(key) ?? "",
        removeProperty: key => properties.delete(key)
      },
      getBoundingClientRect: () => ({ width, height }),
      setAttribute: name => attributes.add(name),
      removeAttribute: name => attributes.delete(name),
      hasAttribute: name => attributes.has(name)
    };
    const board = {
      closest: selector => selector === ".cg-wrap" ||
        (selector === "[data-lfs-self-play-flipping]" && attributes.has("data-lfs-self-play-flipping")) ? wrapper : null,
      getBoundingClientRect: () => ({ width: boardWidth, height: boardHeight })
    };
    return { board, wrapper, resize(size) { width = height = size; boardWidth = boardHeight = size * 0.75; } };
  };
  const createPage = (sessionStorage, innerHeight, board) => {
    const normalLayoutCalls = { clear: 0, sync: [] };
    const timers = new Map();
    let nextTimer = 0;
    const rootAttributes = new Set();
    const documentElement = {
      hasAttribute: name => rootAttributes.has(name),
      setAttribute: name => rootAttributes.add(name),
      removeAttribute: name => rootAttributes.delete(name)
    };
    const document = {
      documentElement,
      readyState: "complete",
      querySelectorAll: () => [board],
      addEventListener() {}
    };
    const windowListeners = new Map();
    const window = {
      innerHeight,
      addEventListener: (name, listener) => windowListeners.set(name, listener),
      postMessage() {}
    };
    const context = vm.createContext({
      window,
      screen: { height: 800, availHeight: 760 },
      document,
      sessionStorage,
      LichessSettings: settings,
      normalLayoutCalls,
      setTimeout(callback) { timers.set(++nextTimer, callback); return nextTimer; },
      clearTimeout(id) { timers.delete(id); },
      getComputedStyle: () => ({ display: "block", visibility: "visible" }),
      chrome: { runtime: { getURL: path => path, sendMessage() {} } },
      location: { href: "https://lichess.org/game/test", origin: "https://lichess.org" }
    });
    assert.ok(source.includes(marker));
    vm.runInContext(source.replace(marker, `
      scheduleBoardAnchoredElements = () => {};
      clearNormalRoundLayout = () => { normalLayoutCalls.clear++; };
      syncNormalRoundLayout = wait => { normalLayoutCalls.sync.push(wait); };
      schedulePvPreviewSync = () => {};
      scheduleZenClockUpdate = () => {};
      globalThis.boardCapTesting = { syncBoardSizeCap, handleViewportChange };
      return;
${marker}`), context);
    return {
      documentElement,
      syncBoardSizeCap: context.boardCapTesting.syncBoardSizeCap,
      handleViewportChange: context.boardCapTesting.handleViewportChange,
      window,
      screen: context.screen,
      normalLayoutCalls,
      runLatestTimer() {
        const [id, callback] = [...timers].at(-1) ?? [];
        assert.ok(callback, "a delayed layout sync is pending");
        timers.delete(id);
        callback();
      },
      pagehide: () => windowListeners.get("pagehide")?.()
    };
  };

  const session = createStorage();
  const game = createBoard(320, 320);
  const gamePage = createPage(session, 700, game.board);
  gamePage.syncBoardSizeCap(game.board);
  assert.equal(session.getItem("lfsPuzzleBoardSizeCap"), null);
  assert.equal(game.wrapper.hasAttribute("data-lfs-board-size-cap"), false);

  game.resize(480);
  gamePage.window.innerHeight = 760;
  gamePage.handleViewportChange();
  assert.deepEqual(gamePage.normalLayoutCalls, { clear: 1, sync: [] },
    "windowed layout fitting waits until viewport resizing settles");
  gamePage.handleViewportChange();
  assert.deepEqual(gamePage.normalLayoutCalls, { clear: 2, sync: [] },
    "repeated resize events do not reapply the fitted layout mid-transition");
  gamePage.runLatestTimer();
  assert.deepEqual(gamePage.normalLayoutCalls, { clear: 2, sync: [true] });
  assert.equal(game.wrapper.hasAttribute("data-lfs-board-size-cap"), false,
    "a window filling the available desktop is not F11 fullscreen");

  game.resize(600);
  gamePage.window.innerHeight = 800;
  gamePage.handleViewportChange();
  assert.equal(game.wrapper.style.getPropertyValue("--lfs-board-size-cap-width"), "480px");
  assert.equal(session.getItem("lfsPuzzleBoardSizeCap"), null);
  assert.equal(session.getItem("lfsFullscreenBoardSizeCap"), "480,480,360,360");
  gamePage.pagehide();
  assert.equal(session.getItem("lfsFullscreenBoardSizeCap"), "480,480,360,360");

  const analysis = createBoard(500, 500);
  const analysisPage = createPage(session, 800, analysis.board);
  analysisPage.syncBoardSizeCap(analysis.board);
  assert.equal(analysis.wrapper.hasAttribute("data-lfs-board-size-cap"), true);
  assert.equal(analysis.wrapper.style.getPropertyValue("--lfs-board-size-cap-width"), "480px");
  assert.equal(analysis.wrapper.style.getPropertyValue("--lfs-board-size-cap-height"), "480px");

  gamePage.window.innerHeight = 700;
  game.resize(240);
  gamePage.handleViewportChange();
  assert.equal(game.wrapper.hasAttribute("data-lfs-board-size-cap"), false);
  assert.equal(session.getItem("lfsFullscreenBoardSizeCap"), null);
  game.resize(600);
  gamePage.window.innerHeight = 800;
  gamePage.handleViewportChange();
  assert.equal(game.wrapper.style.getPropertyValue("--lfs-board-size-cap-width"), "240px",
    "entering fullscreen again uses the latest smaller windowed board");

  const local = createBoard(400, 400);
  const localSession = createStorage();
  const localPage = createPage(localSession, 700, local.board);
  local.wrapper.closest = selector => selector === ".lfs-maia-board-stack" ? local.wrapper : null;
  localPage.documentElement.setAttribute("data-lfs-zen-mode", "");
  localPage.syncBoardSizeCap(local.board);
  local.wrapper.setAttribute("data-lfs-self-play-flipping", "");
  local.resize(0.25);
  localPage.syncBoardSizeCap(local.board);
  assert.equal(local.wrapper.style.getPropertyValue("--lfs-board-size-cap-width"), "400px");
  assert.equal(localSession.getItem("lfsPuzzleBoardSizeCap"), "400,400,300,300");
  local.wrapper.removeAttribute("data-lfs-self-play-flipping");
  local.resize(360);
  localPage.syncBoardSizeCap(local.board);
  assert.equal(local.wrapper.style.getPropertyValue("--lfs-board-size-cap-width"), "360px");

  const legacySession = createStorage("600,600,450,450");
  const freshBoard = createBoard(320, 320);
  createPage(legacySession, 800, freshBoard.board).syncBoardSizeCap(freshBoard.board);
  assert.equal(legacySession.getItem("lfsPuzzleBoardSizeCap"), null);
  assert.equal(freshBoard.wrapper.style.getPropertyValue("--lfs-board-size-cap-width"), "320px");

  const staleSession = createStorage("320,320,240,240", "lfsFullscreenBoardSizeCap");
  const normalBoard = createBoard(500, 500);
  createPage(staleSession, 700, normalBoard.board).syncBoardSizeCap(normalBoard.board);
  assert.equal(staleSession.getItem("lfsFullscreenBoardSizeCap"), null);
  assert.equal(normalBoard.wrapper.hasAttribute("data-lfs-board-size-cap"), false);

  const zoomed = createBoard(320, 320);
  const zoomedPage = createPage(createStorage(), 600, zoomed.board);
  zoomedPage.syncBoardSizeCap(zoomed.board);
  zoomedPage.screen.width = 1200;
  Object.assign(zoomedPage.window, { outerWidth: 1200, outerHeight: 800, innerWidth: 960 });
  zoomedPage.handleViewportChange();
  assert.equal(zoomed.wrapper.hasAttribute("data-lfs-board-size-cap"), false,
    "a maximized zoomed window with browser chrome remains resizable");
  zoomed.resize(560);
  zoomedPage.window.innerHeight = 640;
  zoomedPage.handleViewportChange();
  assert.equal(zoomed.wrapper.style.getPropertyValue("--lfs-board-size-cap-width"), "320px",
    "F11 at 125 percent browser zoom preserves the windowed board size");

  Object.assign(zoomedPage.window, { outerHeight: 760, innerHeight: 600 });
  zoomedPage.handleViewportChange();
  assert.equal(zoomed.wrapper.hasAttribute("data-lfs-board-size-cap"), false);
  zoomed.resize(700);
  zoomedPage.window.matchMedia = query => ({ matches: query === "(display-mode: fullscreen)" });
  zoomedPage.handleViewportChange();
  assert.equal(zoomed.wrapper.style.getPropertyValue("--lfs-board-size-cap-width"), "560px",
    "the browser fullscreen display mode also locks during a viewport transition");
});

test("promotion preview cycles through promotion pieces at its configured interval", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const timers = new Map();
  let nextTimer = 0;
  const context = vm.createContext({
    document: { addEventListener() {} },
    LichessSettings: settings,
    chrome: { runtime: { getURL: path => path } },
    setInterval(callback, interval) {
      const id = ++nextTimer;
      timers.set(id, { callback, interval });
      return id;
    },
    clearInterval: id => timers.delete(id)
  });
  const source = readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8");
  const marker = "  documentObserver = new MutationObserver";
  assert.ok(source.includes(marker));
  vm.runInContext(source.replace(marker, `
    globalThis.testing = { updatePromotionPreview, configure(value) { settings = value; } };
    return;
${marker}`), context);
  const api = context.testing;
  const options = settings.normalize({ pieceSet: "system_eckig", promotionPreviewIntervalMs: 320 });
  api.configure(options);
  const image = { attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } };
  const entry = { previewPieceImage: image };
  const sourceSquare = { row: 1, col: 4 };
  const targetSquare = { row: 0, col: 4 };

  assert.equal(api.updatePromotionPreview(entry, "w", "wP", sourceSquare, targetSquare, true), "Q");
  assert.equal([...timers.values()][0].interval, 320);
  for (const expected of ["R", "B", "N", "Q"]) {
    [...timers.values()][0].callback();
    assert.equal(api.updatePromotionPreview(entry, "w", "wP", sourceSquare, targetSquare, true), expected);
  }
  assert.equal(image.attributes.href, "system_eckig/wq.svg");
  assert.equal(api.updatePromotionPreview(entry, "w", "wN", sourceSquare, targetSquare, true), null);
  assert.equal(timers.size, 0);
  assert.equal(settings.normalize({ promotionPreviewIntervalMs: 5000 }).promotionPreviewIntervalMs, 2000);
});

test("threat wedges point at the piece and share line placement in both display roles", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const element = (_, tag) => ({
    tag, attributes: {}, children: [],
    setAttribute(key, value) { this.attributes[key] = value; },
    append(child) { this.children.push(child); }
  });
  const context = vm.createContext({ document: { addEventListener() {}, createElementNS: element } });
  const source = readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8");
  vm.runInContext(source.replace("  documentObserver = new MutationObserver", `
    getFigureRadii = () => new Map([["pawn", Array(720).fill(0.2)]]);
    globalThis.testing = { renderThreatSegmentsInto, configure(value) { settings = value; } };
    return;
    documentObserver = new MutationObserver`), context);
  const api = context.testing;
  const options = settings.normalize({ threatAttackDisplayMode: "wedge", threatDefenseDisplayMode: "wedge", threatWedgeLengthPercent: 12 });
  assert.equal(options.threatAttackDisplayMode, "wedge");
  assert.equal(options.threatDefenseDisplayMode, "wedge");
  const clamped = settings.normalize({ threatWedgeLengthPercent: -5, threatWedgeWidthPercent: 200 });
  assert.equal(clamped.threatWedgeLengthPercent, 1);
  assert.equal(clamped.threatWedgeWidthPercent, 30);
  const points = polygon => polygon.attributes.points.split(" ").map(point => point.split(",").map(Number));
  const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`);
  for (const angle of [0, Math.PI / 4, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    api.configure(options);
    const segment = { target: { row: 3, col: 3 }, type: "pawn", angle, color: "#20cc60" };
    for (const role of ["attack", "defense"]) {
      const attacks = role === "attack" ? [segment] : [];
      const defenses = role === "defense" ? [segment] : [];
      const lines = element();
      api.renderThreatSegmentsInto(lines, attacks, defenses, "lines", "lines");
      const wedges = element();
      api.renderThreatSegmentsInto(wedges, attacks, defenses, "wedge", "wedge");
      assert.equal(wedges.children.length, 1);
      const triangle = wedges.children[0];
      assert.equal(triangle.tag, "polygon");
      assert.equal(triangle.attributes.fill, segment.color);
      const [tip, left, right] = points(triangle);
      const line = lines.children[0].attributes;
      close(tip[0], Number(line.x2));
      close(tip[1], Number(line.y2));
      close((left[0] + right[0]) / 2, Number(line.x1));
      close((left[1] + right[1]) / 2, Number(line.y1));
      close(Math.hypot(left[0] - right[0], left[1] - right[1]), 0.1);
    }
  }
  const segment = { target: { row: 3, col: 3 }, type: "pawn", angle: 0, color: "#20cc60", sourceType: "knight" };
  for (const length of [1, 8, 30]) {
    api.configure(settings.normalize({ ...options, threatWedgeLengthPercent: length, threatWedgeWidthPercent: 18 }));
    const svg = element();
    api.renderThreatSegmentsInto(svg, [segment], [], "wedge", "lines");
    const [tip, left, right] = points(svg.children[0]);
    close((left[0] + right[0]) / 2 - tip[0], length / 100);
    close(Math.hypot(left[0] - right[0], left[1] - right[1]), 0.18);
  }
  api.configure(options);
  const lines = element();
  const mixed = element();
  api.renderThreatSegmentsInto(lines, [{ ...segment, sourceType: "rook" }], [segment], "lines", "lines");
  api.renderThreatSegmentsInto(mixed, [segment], [segment], "wedge", "lines");
  assert.equal(mixed.children.length, 2);
  close(points(mixed.children[0])[0][1], Number(lines.children[0].attributes.y2));
  assert.equal(mixed.children[1].tag, "path");
});

test("threat dots share spacing and highlight endpoints in both display roles", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const element = (_, tag) => ({
    tag, attributes: {}, children: [],
    setAttribute(key, value) { this.attributes[key] = value; },
    append(child) { this.children.push(child); }
  });
  const context = vm.createContext({ document: { addEventListener() {}, createElementNS: element } });
  const source = readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8");
  vm.runInContext(source.replace("  documentObserver = new MutationObserver", `
    getFigureRadii = () => new Map([["pawn", Array(720).fill(0.2)]]);
    globalThis.testing = { renderThreatSegmentsInto, configure(value) { settings = value; } };
    return;
    documentObserver = new MutationObserver`), context);
  const api = context.testing;
  const options = settings.normalize({
    threatAttackDisplayMode: "dots", threatDefenseDisplayMode: "dots",
    threatDotSizePercent: 8, threatLineThickness: 0.02, threatLineGap: 0.01, threatDotGap: 0.07
  });
  assert.equal(options.threatAttackDisplayMode, "dots");
  assert.equal(options.threatDefenseDisplayMode, "dots");
  assert.equal(settings.normalize({ threatDotSizePercent: 50 }).threatDotSizePercent, 25);
  assert.equal(settings.normalize().threatDotSizePercent, 6.5);
  assert.equal(settings.normalize().threatDotGap, 0.07);
  assert.equal(settings.normalize({ threatLineGap: 0.11 }).threatDotGap, 0.11, "saved shared gaps carry over to dots");
  assert.equal(settings.normalize({ threatLineGap: 0.11, threatDotGap: 0.05 }).threatDotGap, 0.05);
  for (const file of ["options.html", "popup.html"]) {
    const html = readFileSync(join(__dirname, file), "utf8");
    assert.equal((html.match(/<option value="dots">Punkte<\/option>/g) ?? []).length, 2);
    const dotGroups = [...html.matchAll(/<div[^>]*data-threat-display-group="dots"[^>]*>([\s\S]*?)<\/div>/g)];
    assert.equal(dotGroups.length, file === "popup.html" ? 2 : 1);
    for (const [, group] of dotGroups) {
      assert.match(group, /data-setting="threatDotSizePercent"/);
      assert.match(group, /data-setting="threatDotGap"/);
      assert.doesNotMatch(group, /data-setting="threatLineGap"/);
    }
    const wedgeGroups = [...html.matchAll(/<div[^>]*data-threat-display-group="wedge"[^>]*>([\s\S]*?)<\/div>/g)];
    assert.equal(wedgeGroups.length, file === "popup.html" ? 2 : 1);
    for (const [, group] of wedgeGroups) assert.match(group, /data-setting="threatLineGap"/);
  }
  api.configure(options);
  const segment = {
    target: { row: 3, col: 3 }, source: { row: 3, col: 6 },
    type: "pawn", angle: 0, color: "#20cc60"
  };
  const svg = element();
  const endpoints = api.renderThreatSegmentsInto(svg, [segment], [segment], "dots", "dots");
  assert.equal(svg.children.length, 2);
  assert.ok(svg.children.every(dot => dot.tag === "circle"));
  for (const dot of svg.children) {
    assert.equal(dot.attributes.r, "0.04");
    assert.equal(dot.attributes.fill, segment.color);
  }
  const centerDistance = Math.abs(Number(svg.children[0].attributes.cy) - Number(svg.children[1].attributes.cy));
  assert.ok(Math.abs(centerDistance - options.threatLineThickness - options.threatDotGap) < 1e-10);
  const endpoint = endpoints.get("3,3:3,6");
  assert.ok(svg.children.some(dot => Number(dot.attributes.cx) === endpoint.x && Number(dot.attributes.cy) === endpoint.y));

  const singleDotSvg = element();
  const singleDotEndpoints = api.renderThreatSegmentsInto(singleDotSvg, [segment], [], "dots", "wedge");
  const singleWedgeSvg = element();
  api.renderThreatSegmentsInto(singleWedgeSvg, [segment], [], "wedge", "dots");
  const [wedgeTip, wedgeLeft, wedgeRight] = singleWedgeSvg.children[0].attributes.points.split(" ")
    .map(point => point.split(",").map(Number));
  const wedgeMidpoint = {
    x: (wedgeTip[0] + (wedgeLeft[0] + wedgeRight[0]) / 2) / 2,
    y: (wedgeTip[1] + (wedgeLeft[1] + wedgeRight[1]) / 2) / 2
  };
  const singleDotPoint = singleDotEndpoints.get("3,3:3,6");
  assert.ok(Math.abs(singleDotPoint.x - wedgeMidpoint.x) < 1e-10);
  assert.ok(Math.abs(singleDotPoint.y - wedgeMidpoint.y) < 1e-10);

  const wedgeSvg = element();
  api.renderThreatSegmentsInto(wedgeSvg, [segment], [segment], "wedge", "wedge");
  const baseCenters = wedgeSvg.children.map(wedge => {
    const [, left, right] = wedge.attributes.points.split(" ").map(point => point.split(",").map(Number));
    return (left[1] + right[1]) / 2;
  });
  assert.ok(Math.abs(Math.abs(baseCenters[0] - baseCenters[1]) - options.threatLineThickness - options.threatLineGap) < 1e-10);
});

test("empty move-field attacks and defenses share their configured radius in every display mode", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const element = (_, tag) => ({
    tag, attributes: {}, children: [],
    setAttribute(key, value) { this.attributes[key] = value; },
    append(child) { this.children.push(child); }
  });
  const context = vm.createContext({ document: { addEventListener() {}, createElementNS: element } });
  const source = readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8");
  vm.runInContext(source.replace("  documentObserver = new MutationObserver", `
    getFigureRadii = () => new Map([["pawn", Array(720).fill(0.2)]]);
    globalThis.testing = { renderThreatSegmentsInto, advanceFigureBlends, configure(value) { settings = value; } };
    return;
    documentObserver = new MutationObserver`), context);
  const api = context.testing;
  const options = settings.normalize({ threatMoveFieldRadius: 0.42, threatSquareCornerRadiusPercent: 50 });
  api.configure(options);
  const segment = {
    target: { row: 3, col: 3 }, source: { row: 3, col: 4 }, angle: 0,
    type: "pawn", color: "#20cc60", figureBlend: 0, moveFieldRadius: 0.42
  };
  const expectedRadii = {
    lines: 0.42 + options.threatLineLength,
    wedge: 0.42 + options.threatWedgeLengthPercent / 100,
    dots: 0.42 + options.threatWedgeLengthPercent / 200,
    segments: 0.42 + options.threatArcThickness,
    square: 0.42 + options.threatSquareThickness / 2
  };
  const blendEntry = { figureBlends: new Map() };
  assert.equal(api.advanceFigureBlends(blendEntry, "3,3"), true);
  assert.equal(blendEntry.figureBlends.get("3,3"), 0, "the configured radius is rendered before the figure arrives");
  while (api.advanceFigureBlends(blendEntry, "3,3")) {}
  assert.equal(blendEntry.figureBlends.get("3,3"), 1, "the line radius animates to the figure clearance");
  for (const [mode, expectedRadius] of Object.entries(expectedRadii)) for (const role of ["attack", "defense"]) {
    const svg = element();
    const endpoints = api.renderThreatSegmentsInto(svg,
      role === "attack" ? [segment] : [], role === "defense" ? [segment] : [], mode, mode);
    const point = endpoints.get("3,3:3,4");
    assert.ok(point, `${role} ${mode} should expose its rendered endpoint`);
    assert.ok(Math.abs(Math.hypot(point.x - 3.5, point.y - 3.5) - expectedRadius) < 1e-9,
      `${role} ${mode} endpoint should use the shared radius`);
  }
});

test("hover and drag previews expand the same empty destination field", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const context = vm.createContext({ document: { addEventListener() {} } });
  const source = readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8");
  vm.runInContext(source.replace("  documentObserver = new MutationObserver", `
    globalThis.testing = { getExpandedMoveFieldKey };
    return;
    documentObserver = new MutationObserver`), context);
  const position = Array.from({ length: 8 }, () => Array(8).fill(null));
  const preview = { target: { row: 3, col: 3 }, legal: true };

  assert.equal(context.testing.getExpandedMoveFieldKey({ ...preview, isHoverPreview: true }, position, false), "3,3");
  assert.equal(context.testing.getExpandedMoveFieldKey({ ...preview, isDragging: true }, position, false), "3,3");
  assert.equal(context.testing.getExpandedMoveFieldKey({ ...preview, isDragging: true, legal: false }, position, false), null);
  position[3][3] = "wP";
  assert.equal(context.testing.getExpandedMoveFieldKey({ ...preview, isDragging: true }, position, false), null);
});

test("king move fields do not show defense lines or wedges", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const context = vm.createContext({ document: { addEventListener() {} } });
  const source = readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8");
  vm.runInContext(source.replace("  documentObserver = new MutationObserver", `
    getScreenSquare = square => square;
    globalThis.testing = { getMoveDestinationLines, configure(value) { settings = value; } };
    return;
    documentObserver = new MutationObserver`), context);
  const api = context.testing;
  const target = { row: 3, col: 4, setAttribute() {} };
  const board = { querySelectorAll: () => [target] };
  const positionFor = type => {
    const position = Array.from({ length: 8 }, () => Array(8).fill(null));
    position[4][4] = { color: "w", type };
    position[7][4] = { color: "w", type: "rook" };
    return position;
  };
  api.configure(settings.normalize({ defenseCirclesEnabled: true, threatMoveFieldDisplayMode: "lines" }));

  const kingMove = api.getMoveDestinationLines(board, positionFor("king"), { row: 4, col: 4 }, false);
  assert.equal(kingMove.defenseSegments.length, 0);
  assert.equal(kingMove.targetKeys.size, 0);

  const queenMove = api.getMoveDestinationLines(board, positionFor("queen"), { row: 4, col: 4 }, false);
  assert.equal(queenMove.defenseSegments.length, 1, "other pieces still show defended move fields");
  assert.deepEqual([...queenMove.targetKeys], ["3,4"]);
});

test("move-field attacks and defenses update from move to premove destinations", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const context = vm.createContext({ document: { addEventListener() {} } });
  const source = readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8");
  vm.runInContext(source.replace("  documentObserver = new MutationObserver", `
    getScreenSquare = square => square;
    globalThis.testing = { getMoveDestinationLines, configure(value) { settings = value; } };
    return;
    documentObserver = new MutationObserver`), context);
  const api = context.testing;
  const moveDestination = { row: 3, col: 4, markers: [], setAttribute(name) { this.markers.push(name); } };
  const premoveDestination = { row: 3, col: 4, markers: [], setAttribute(name) { this.markers.push(name); } };
  let premove = false;
  const board = {
    querySelectorAll(selector) {
      if (premove) return selector.includes(".premove-dest") ? [premoveDestination] : [];
      return selector.includes(".move-dest") ? [moveDestination] : [];
    }
  };
  const position = Array.from({ length: 8 }, () => Array(8).fill(null));
  position[4][4] = { color: "w", type: "queen" };
  position[7][4] = { color: "w", type: "rook" };
  position[2][3] = { color: "b", type: "pawn" };
  api.configure(settings.normalize({
    threatenedPieceOutlineEnabled: true,
    defenseCirclesEnabled: true,
    threatMoveFieldDisplayMode: "lines"
  }));

  const sourceSquare = { row: 4, col: 4 };
  const movePreview = api.getMoveDestinationLines(board, position, sourceSquare, false);
  premove = true;
  const premovePreview = api.getMoveDestinationLines(board, position, sourceSquare, false);

  assert.equal(premovePreview.threats.length, 1, "premove field is marked as attacked");
  assert.equal(premovePreview.defenseSegments.length, 1, "premove field is marked as defended");
  assert.deepEqual([...premovePreview.targetKeys], [...movePreview.targetKeys]);
  assert.deepEqual(premoveDestination.markers, ["data-lfs-contested-move-dest"], "cached indicators are attached to the new premove field");
});

test("move-field attacks and defenses use explicit drag destinations", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const context = vm.createContext({ document: { addEventListener() {} } });
  const source = readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8");
  vm.runInContext(source.replace("  documentObserver = new MutationObserver", `
    getScreenSquare = square => square;
    globalThis.testing = { getMoveDestinationLines, configure(value) { settings = value; } };
    return;
    documentObserver = new MutationObserver`), context);
  const api = context.testing;
  const position = Array.from({ length: 8 }, () => Array(8).fill(null));
  position[4][4] = { color: "w", type: "queen" };
  position[7][4] = { color: "w", type: "rook" };
  position[2][3] = { color: "b", type: "pawn" };
  api.configure(settings.normalize({
    threatenedPieceOutlineEnabled: true,
    defenseCirclesEnabled: true,
    threatMoveFieldDisplayMode: "lines"
  }));

  const preview = api.getMoveDestinationLines(
    { querySelectorAll: () => [] }, position, { row: 4, col: 4 }, false, [{ row: 3, col: 4 }]
  );
  assert.equal(preview.threats.length, 1, "e5 is attacked after the queen moves there");
  assert.equal(preview.defenseSegments.length, 1, "e5 is defended after the queen moves there");
  assert.deepEqual([...preview.targetKeys], ["3,4"]);
});

test("highlight lines meet the rendered markers in either animation direction", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const element = (_, tag) => ({
    tag, attributes: {}, children: [],
    setAttribute(key, value) { this.attributes[key] = value; },
    append(child) { this.children.push(child); }
  });
  const context = vm.createContext({
    document: { addEventListener() {}, createElementNS: element }, performance: { now: () => 500 },
    LichessHighlightLinePreview: globalThis.LichessHighlightLinePreview
  });
  vm.runInContext(readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8")
    .replace("  documentObserver = new MutationObserver", `
      getFigureRadii = () => new Map([["pawn", Array(720).fill(0.2)]]);
      globalThis.testing = { renderThreatSegmentsInto, syncHighlightLineEndpoints, configure(value) { settings = value; } };
      return;
      documentObserver = new MutationObserver`), context);
  const api = context.testing;
  const root = { row: 3, col: 3 };
  const source = { row: 3, col: 6 };
  const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`);
  for (const mode of ["lines", "wedge", "dots", "segments", "square"]) for (const reverse of [false, true]) {
    for (const sourceType of ["rook", "knight"]) {
      api.configure(settings.normalize({ highlightCascadeLinesHoldEnabled: true }));
      const svg = element();
      const marker = { target: root, source, type: "pawn", angle: 0, color: "#20cc60", sourceType };
      const endpoints = api.renderThreatSegmentsInto(svg, [marker], [], mode, "lines");
      const drawn = svg.children[0];
      let expected;
      if (mode === "wedge") {
        const [, left, right] = drawn.attributes.points.split(" ").map(point => point.split(",").map(Number));
        expected = { x: (left[0] + right[0]) / 2, y: (left[1] + right[1]) / 2 };
      } else if (mode === "dots") {
        expected = { x: Number(drawn.attributes.cx), y: Number(drawn.attributes.cy) };
      } else if (mode === "segments") {
        const [, radius] = /A ([\d.e+-]+)/.exec(drawn.attributes.d);
        expected = { x: root.col + 0.5 + Number(radius), y: root.row + 0.5 };
      } else if (mode === "square") {
        const points = [...drawn.attributes.d.matchAll(/[ML] ([\d.e+-]+) ([\d.e+-]+)/g)];
        expected = { x: root.col + 0.5 + Number(points[0][1]), y: root.row + 0.5 };
      } else if (sourceType === "knight") {
        const [, x, y] = /^M ([\d.e+-]+) ([\d.e+-]+)/.exec(drawn.attributes.d);
        expected = { x: Number(x), y: Number(y) };
      } else expected = { x: Number(drawn.attributes.x1), y: Number(drawn.attributes.y1) };
      const [startSquare, endSquare] = reverse ? [source, root] : [root, source];
      const line = {
        path: element(), gradient: element(), stops: Array.from({ length: 10 }, element), color: marker.color,
        depth: 1, wave: 1, held: true, startSquare, endSquare,
        fromX: startSquare.col + 0.5, fromY: startSquare.row + 0.5,
        toX: endSquare.col + 0.5, toY: endSquare.row + 0.5, length: 3
      };
      const entry = { highlightLineEndpoints: endpoints,
        defenseHighlightRuns: [{ lines: [line], startedAt: 0, maxDepth: 1, reverse, holding: true }] };
      api.syncHighlightLineEndpoints(entry);
      close(reverse ? line.toX : line.fromX, expected.x);
      close(reverse ? line.toY : line.fromY, expected.y);
      close(reverse ? line.fromX : line.toX, source.col + 0.5);
      close(line.length, Math.hypot(line.toX - line.fromX, line.toY - line.fromY));
      assert.ok(line.length < 3);
      assert.equal(line.path.attributes["stroke-linecap"], "butt");
      assert.ok(!line.gradient.attributes.gradientTransform.includes("NaN"));
      const geometry = () => JSON.stringify({
        fromX: line.fromX, fromY: line.fromY, toX: line.toX, toY: line.toY, length: line.length,
        path: line.path.attributes, gradient: line.gradient.attributes
      });
      const previousGeometry = geometry();
      entry.highlightLineEndpoints = null;
      const run = entry.defenseHighlightRuns[0];
      run.retiring = true;
      run.waitingForReplacement = true;
      api.syncHighlightLineEndpoints(entry);
      assert.equal(geometry(), previousGeometry, "held lines retain their geometry while waiting for a new hover preview");
      run.retiring = false;
      run.waitingForReplacement = false;
      line.fadeOut = { startedAt: 400, opacity: 1, progress: 1, duration: 180, reverse: true };
      api.syncHighlightLineEndpoints(entry);
      assert.equal(geometry(), previousGeometry, "fading lines must not extend to the center when their marker disappears");
      entry.highlightLineEndpoints = new Map([[`${root.row},${root.col}:${source.row},${source.col}`, { x: 4.2, y: 3.8 }]]);
      api.syncHighlightLineEndpoints(entry);
      assert.equal(geometry(), previousGeometry, "a replacement preview must not move fading lines");
      delete line.fadeOut;
      entry.highlightLineEndpoints = null;
      api.syncHighlightLineEndpoints(entry);
      close(line.fromX, startSquare.col + 0.5);
      close(line.toX, endSquare.col + 0.5);
      close(line.length, 3);
      assert.equal(line.path.attributes["stroke-linecap"], "round");
    }
  }
  for (const attackMode of ["lines", "wedge", "dots", "segments", "square"]) {
    for (const defenseMode of ["lines", "wedge", "dots", "segments", "square"]) for (const reverse of [false, true]) {
      api.configure(settings.normalize({ highlightCascadeLinesHoldEnabled: true }));
      const marker = { target: root, source, type: "pawn", angle: 0, color: "#20cc60", sourceType: "rook" };
      const endpoints = api.renderThreatSegmentsInto(element(), [marker],
        [{ ...marker, target: source, source: root, angle: Math.PI }], attackMode, defenseMode);
      const [startSquare, endSquare] = reverse ? [source, root] : [root, source];
      const line = {
        path: element(), gradient: element(), stops: Array.from({ length: 10 }, element), color: marker.color,
        depth: 1, wave: 1, held: true, startSquare, endSquare,
        fromX: startSquare.col + 0.5, fromY: startSquare.row + 0.5,
        toX: endSquare.col + 0.5, toY: endSquare.row + 0.5, length: 3
      };
      api.syncHighlightLineEndpoints({ highlightLineEndpoints: endpoints,
        defenseHighlightRuns: [{ lines: [line], startedAt: 0, maxDepth: 1, reverse, holding: true }] });
      const from = endpoints.get(`${startSquare.row},${startSquare.col}:${endSquare.row},${endSquare.col}`);
      const to = endpoints.get(`${endSquare.row},${endSquare.col}:${startSquare.row},${startSquare.col}`);
      assert.ok(from && to, `${attackMode}/${defenseMode} supplies both ends`);
      close(line.fromX, from.x);
      close(line.fromY, from.y);
      close(line.toX, to.x);
      close(line.toY, to.y);
      close(line.length, Math.hypot(to.x - from.x, to.y - from.y));
      assert.ok(line.length > 0 && line.length < 3);
    }
  }
});

test("segment highlight endpoints stay on rendered geometry across directions, lanes and mixed display roles", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const element = (_, tag) => ({
    tag, attributes: {}, children: [],
    setAttribute(key, value) { this.attributes[key] = value; },
    append(child) { this.children.push(child); }
  });
  const context = vm.createContext({ document: { addEventListener() {}, createElementNS: element } });
  vm.runInContext(readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8")
    .replace("  documentObserver = new MutationObserver", `
      getFigureRadii = () => new Map([["pawn", Array(720).fill(0.65)]]);
      globalThis.testing = { renderThreatSegmentsInto, configure(value) { settings = value; } };
      return;
      documentObserver = new MutationObserver`), context);
  const api = context.testing;
  const target = { row: 3, col: 3 };
  const modes = ["segments", "square", "lines", "wedge", "dots"];
  let clampedEndpoints = 0;
  for (const mode of ["segments", "square"]) for (const otherMode of modes) {
    for (const role of ["attack", "defense"]) for (const cornerRadius of [0, 6, 50]) {
      api.configure(settings.normalize({
        threatSquareCornerRadiusPercent: cornerRadius, threatSquareRadialGapPercent: 100,
        threatArcRadialGapPercent: 200, threatSquareThickness: 0.08, threatArcThickness: 0.08
      }));
      const directions = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1],
        [2, 1], [1, 2], [-1, 2], [-2, 1], [-2, -1], [-1, -2], [1, -2], [2, -1]];
      for (const [dx, dy] of directions) for (const figureBlend of [0, 0.5, 1]) {
        const angle = Math.atan2(dy, dx);
        const segments = Array.from({ length: 4 }, (_, lane) => ({
          target, source: { row: target.row + dy * (lane + 1), col: target.col + dx * (lane + 1) },
          type: "pawn", sourceType: Math.abs(dx * dy) === 2 ? "knight" : "queen",
          angle, color: "#20cc60", figureBlend
        }));
        // This neighbour shortens only one side, shifting outer square lanes away from the source ray.
        const neighbour = { ...segments[0], source: undefined, angle: angle + 0.12 };
        const other = { ...segments[0], target: { row: 6, col: 6 }, source: { row: 6, col: 7 }, angle: 0 };
        const svg = element();
        const own = [...segments, neighbour];
        const endpoints = api.renderThreatSegmentsInto(svg,
          role === "attack" ? own : [other], role === "attack" ? [other] : own,
          role === "attack" ? mode : otherMode, role === "attack" ? otherMode : mode);
        const drawn = svg.children.filter(child => child.attributes.d && !child.attributes.d.includes(" Q "));
        const ownPaths = role === "attack" ? drawn.slice(0, 4) : drawn.slice(-5, -1);
        assert.equal(ownPaths.length, 4);
        for (const [index, segment] of segments.entries()) {
          const point = endpoints.get(`3,3:${segment.source.row},${segment.source.col}`);
          assert.ok(point && Number.isFinite(point.x) && Number.isFinite(point.y));
          const x = point.x - 3.5;
          const y = point.y - 3.5;
          const path = ownPaths[index].attributes.d;
          if (mode === "segments") {
            const radius = Number(/A ([\d.e+-]+)/.exec(path)[1]);
            assert.ok(Math.abs(Math.hypot(x, y) - radius) < 1e-9);
            assert.ok(Math.abs(x * Math.sin(angle) - y * Math.cos(angle)) < 1e-9);
          } else {
            const points = [...path.matchAll(/[ML] ([\d.e+-]+) ([\d.e+-]+)/g)]
              .map(match => ({ x: Number(match[1]), y: Number(match[2]) }));
            let closest = Infinity;
            for (let i = 1; i < points.length; i++) {
              const a = points[i - 1];
              const b = points[i];
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const fraction = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
              closest = Math.min(closest, Math.hypot(x - a.x - fraction * dx, y - a.y - fraction * dy));
            }
            assert.ok(closest < 1e-9, JSON.stringify({ role, otherMode, cornerRadius, angle, index, closest }));
            if (Math.abs(x * Math.sin(angle) - y * Math.cos(angle)) > 1e-6) clampedEndpoints++;
          }
        }
        assert.ok(endpoints.has("6,6:6,7"), "the other display role also supplies its endpoint");
        assert.equal(endpoints.size, 5, "markers without a source must not create highlight connections");
      }
    }
  }
  assert.ok(clampedEndpoints > 0, "asymmetric outer lanes exercise endpoint clamping");
});

test("System Rund sets share SVG assets and the new set is the default", () => {
  const { existsSync } = require("node:fs");
  const { join } = require("node:path");
  assert.equal(settings.defaults.pieceSet, "system_rund_4");
  assert.equal(settings.normalize({ pieceSet: "unknown" }).pieceSet, "system_rund_4");
  for (const pieceSet of ["system_rund", "system_rund_2", "system_rund_3", "system_rund_4"]) {
    for (const complexPawn of [false, true]) {
      const options = settings.normalize({ pieceSet, complexPawn });
      assert.equal(options.pieceSet, pieceSet);
      for (const letter of ["p", "n", "b", "r", "q", "k"]) {
        const asset = settings.getPieceAsset(options, "w", letter);
        assert.equal(asset, settings.getPieceAsset(options, "b", letter));
        assert.ok(existsSync(join(__dirname, asset)), asset);
      }
      assert.equal(settings.getPieceAsset(options, "w", "p"), `${pieceSet}/bp_2.svg`);
    }
  }
  for (const pieceSet of ["system_pixel", "system_eckig", "rund", "rund_comic", "cage"]) {
    for (const color of ["w", "b"]) for (const complexPawn of [false, true]) {
      for (const letter of ["p", "n", "b", "r", "q", "k"]) {
        if (pieceSet === "cage" && letter === "k") continue;
        const options = settings.normalize({ pieceSet, complexPawn });
        const suffix = complexPawn && letter === "p" && pieceSet.startsWith("system_") ? "_2" : "";
        const expected = pieceSet === "cage" ? `cage/cage_${letter}.svg` : `${pieceSet}/${color}${letter}${suffix}.svg`;
        assert.equal(settings.getPieceAsset(options, color, letter), expected);
      }
    }
  }
});

test("king movement fields stay at the preview source until animation completes", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const element = () => ({
    attributes: {}, children: [],
    get firstElementChild() { return this.children[0] ?? null; },
    getAttribute(key) { return this.attributes[key] ?? null; },
    setAttribute(key, value) { this.attributes[key] = value; },
    removeAttribute(key) { delete this.attributes[key]; },
    className: "",
    classList: { add(name) { this.element.className = name; }, element: null },
    querySelector(selector) {
      if (selector === ":scope > svg.lfs-king-preview-fields") return this.children.find(child => child.className === "lfs-king-preview-fields") ?? null;
      return null;
    },
    append(child) { child.parentNode = this; this.children.push(child); },
    remove() { this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1); this.parentNode = null; },
    replaceChildren() { this.children = []; }
  });
  const createElement = element;
  const createElementWithClass = () => {
    const node = createElement();
    node.classList.element = node;
    return node;
  };
  const context = vm.createContext({ document: { addEventListener() {}, createElementNS: createElementWithClass } });
  const source = readFileSync(join(__dirname, "king-movement-fields.js"), "utf8");
  vm.runInContext(source.replace("  globalThis.LichessKingMovementFields = {", `
    globalThis.testing = { fillOverlay, getDestinationState, readPosition, renderBoard, renderPreview, configure(value) { settings = value; } };
    globalThis.LichessKingMovementFields = {`), context);
  const api = context.testing;
  let previewKingRect = { left: 0, top: 0, width: 100, height: 100 };
  const previewKing = {
    dataset: { square: "e4", piece: "white king" },
    classList: { contains: name => name === "white" || name === "king" },
    getBoundingClientRect: () => previewKingRect
  };
  let previewRookRect = { left: 600, top: 600, width: 100, height: 100 };
  const previewRook = {
    dataset: { square: "e8", piece: "black rook" },
    classList: { contains: name => name === "black" || name === "rook" },
    getBoundingClientRect: () => previewRookRect
  };
  const previewBoard = {
    closest: selector => selector === ".is2d" ? {} : { classList: { contains: () => false } },
    querySelectorAll: () => [previewKing, previewRook],
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 800 })
  };
  const parsedPreview = api.readPosition(previewBoard);
  assert.equal(parsedPreview.complete, true);
  assert.equal(parsedPreview.kings[0].row, 4);
  assert.equal(parsedPreview.kings[0].col, 4);
  assert.equal(parsedPreview.position[0][4], "bR");
  assert.equal(api.getDestinationState(parsedPreview.position, parsedPreview.kings[0], { row: 3, col: 4 }), "threat");
  previewKing.dataset.square = "d4";
  const nextParsedPreview = api.readPosition(previewBoard);
  assert.equal(nextParsedPreview.kings[0].col, 3);
  assert.equal(api.getDestinationState(nextParsedPreview.position, nextParsedPreview.kings[0], { row: 3, col: 3 }), "open");

  api.configure(settings.normalize({ enabled: true, kingMovementFieldsEnabled: true, pieceSet: "system_rund" }));
  const overlaySvg = element();
  const overlay = { group: { parentNode: previewKing }, svg: overlaySvg };
  Object.assign(previewKing, {
    attributes: {},
    getAnimations: () => [{ playState: "running" }],
    setAttribute(name, value) { this.attributes[name] = value; },
    removeAttribute(name) { delete this.attributes[name]; }
  });
  previewKing.dataset.square = "f4";
  previewKing.dataset.lfsPvAnimationSourceSquare = "e4";
  previewKingRect = { left: 437.5, top: 437.5, width: 25, height: 25 };
  const animationBoard = {
    id: "lfs-pv-preview",
    closest: selector => selector === ".is2d" ? {} : { classList: { contains: () => false } },
    querySelectorAll: () => [previewKing, previewRook],
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 800 })
  };
  const entry = { overlays: new Map([[previewKing, overlay]]) };
  api.renderBoard(animationBoard, entry);
  const sectorsBeforeMove = overlaySvg.children[0].attributes.d;
  previewKingRect = { ...previewKingRect, left: 517.5 };
  const kingAfterMidpoint = api.readPosition(animationBoard).kings[0];
  assert.equal(kingAfterMidpoint.row, 4);
  assert.equal(kingAfterMidpoint.col, 4);
  api.renderBoard(animationBoard, entry);
  assert.equal(overlaySvg.children[0].attributes.d, sectorsBeforeMove);

  previewKing.dataset.square = "f4";
  delete previewKing.dataset.lfsPvAnimationSourceSquare;
  previewKing.getAnimations = () => [];
  previewKingRect = { left: 537.5, top: 437.5, width: 25, height: 25 };
  assert.equal(api.readPosition(animationBoard).kings[0].col, 5);
  api.renderBoard(animationBoard, entry);
  assert.notEqual(overlaySvg.children[0].attributes.d, sectorsBeforeMove);

  previewKing.dataset.square = "e4";
  previewKingRect = { left: 437.5, top: 437.5, width: 25, height: 25 };
  previewRook.dataset.lfsPvAnimationSourceSquare = "a8";
  previewRook.getAnimations = () => [{ playState: "running" }];
  previewRookRect = { left: 37.5, top: 37.5, width: 25, height: 25 };
  api.renderBoard(animationBoard, entry);
  assert.equal(overlaySvg.children.length, 0);
  previewRookRect = { ...previewRookRect, left: 437.5 };
  assert.equal(api.readPosition(animationBoard).position[0][0], "bR");
  assert.equal(api.readPosition(animationBoard).position[0][4], "");
  api.renderBoard(animationBoard, entry);
  assert.equal(overlaySvg.children.length, 0);
  delete previewRook.dataset.lfsPvAnimationSourceSquare;
  previewRook.getAnimations = () => [];
  assert.equal(api.readPosition(animationBoard).position[0][4], "bR");
  api.renderBoard(animationBoard, entry);
  assert.ok(overlaySvg.children.length > 0);

  const position = Array.from({ length: 8 }, () => Array(8).fill(""));
  const king = { row: 4, col: 4, color: "w" };
  position[4][4] = "wK";
  position[3][4] = "wP";
  for (const pieceSet of ["system_rund", "system_rund_2", "system_rund_3", "system_rund_4"]) for (const blackOrientation of [false, true]) {
    api.configure(settings.normalize({ pieceSet, kingMovementCornerRadiusPercent: 0 }));
    const svg = element();
    api.fillOverlay(svg, position, king, blackOrientation);
    const path = svg.children[0].attributes;
    assert.equal(path["shape-rendering"], "geometricPrecision");
    assert.equal((path.d.match(/A/g) ?? []).length, 1);
    const coordinates = /^M0.5 0.5L([\d.e+-]+) ([\d.e+-]+)A([\d.e+-]+)/.exec(path.d);
    assert.ok(coordinates);
    const [, x, y, radius] = coordinates.map(Number);
    assert.ok(Math.abs(Math.hypot(x - 0.5, y - 0.5) - 5 / 14) < 1e-12);
    assert.ok(Math.abs(radius - 5 / 14) < 1e-12);
    assert.equal(y > 0.5, blackOrientation);

    api.configure(settings.normalize({ pieceSet, kingMovementCornerRadiusPercent: 20 }));
    api.fillOverlay(svg, position, king, blackOrientation);
    assert.equal(path["fill-rule"], "evenodd");
    assert.equal((path.d.match(/M/g) ?? []).length, 2, "adjacent free sectors share one cutout");
    assert.equal((path.d.match(/Q/g) ?? []).length, 3, "the cutout has three rounded corners");
    const roundedPath = path.d;
    api.configure(settings.normalize({ pieceSet, kingMovementCornerRadiusPercent: 100 }));
    api.fillOverlay(svg, position, king, blackOrientation);
    assert.notEqual(path.d, roundedPath);

    api.configure(settings.normalize({ pieceSet, kingMovementCornerRadiusPercent: 0 }));
    api.fillOverlay(svg, position, king, blackOrientation);
    assert.equal(path["fill-rule"], "nonzero");
    assert.equal((path.d.match(/Q/g) ?? []).length, 0);
  }
  api.configure(settings.normalize({ pieceSet: "system_eckig" }));
  const squareSvg = element();
  api.fillOverlay(squareSvg, position, king, false);
  assert.equal(squareSvg.children[0].attributes.d, "M0.38 0.14H0.62V0.38H0.38Z");
  assert.equal(squareSvg.children[0].attributes["shape-rendering"], "crispEdges");
  const previewPosition = Array.from({ length: 8 }, () => Array(8).fill(""));
  previewPosition[3][3] = "wK";
  previewPosition[2][3] = "wP";
  const previewGroup = element();
  api.renderPreview(previewGroup, {
    position: previewPosition,
    source: { row: 4, col: 4 },
    target: { row: 3, col: 3 },
    blackOrientation: false
  }, "preview-highlight");
  assert.equal(previewGroup.children[0].attributes.x, "4");
  assert.equal(previewGroup.children[0].attributes.y, "4");
  assert.equal(previewGroup.children[0].attributes.filter, "url(#preview-highlight)");
  assert.equal(previewGroup.children[0].children[0].attributes.fill, settings.normalize({ pieceSet: "system_eckig" }).whitePieceColor);
  const previewSvg = previewGroup.children[0];
  const previewPath = previewSvg.children[0];
  const previewPathData = previewPath.attributes.d;
  previewPosition[3][3] = "";
  previewPosition[2][2] = "wK";
  api.renderPreview(previewGroup, {
    position: previewPosition,
    source: { row: 4, col: 4 },
    target: { row: 2, col: 2 },
    blackOrientation: true
  }, null);
  assert.equal(previewGroup.children.length, 1, "preview updates retain one persistent SVG");
  assert.equal(previewGroup.children[0], previewSvg, "preview updates keep the SVG connected");
  assert.equal(previewSvg.children[0], previewPath, "preview updates keep the path connected");
  assert.equal(previewSvg.attributes.x, "3");
  assert.equal(previewSvg.attributes.y, "3");
  assert.notEqual(previewPath.attributes.d, previewPathData, "the same path node refreshes sectors");
  previewPosition[2][2] = "";
  api.renderPreview(previewGroup, {
    position: previewPosition,
    source: { row: 4, col: 4 },
    target: { row: 2, col: 2 },
    blackOrientation: true
  }, null);
  assert.equal(previewGroup.children.length, 0, "the preview SVG is removed only when there is no king");
  api.configure(settings.normalize({ pieceSet: "system_rund", kingMovementCornerRadiusPercent: 0 }));
  position[3][4] = "";
  const emptySvg = element();
  api.fillOverlay(emptySvg, position, king, false);
  assert.equal(emptySvg.children.length, 0);
  position[0][0] = "wK";
  position[4][4] = "";
  const cornerSvg = element();
  api.fillOverlay(cornerSvg, position, { row: 0, col: 0, color: "w" }, false);
  assert.equal((cornerSvg.children[0].attributes.d.match(/A/g) ?? []).length, 5);
  position[4][0] = "bR";
  assert.equal(api.getDestinationState(position, { row: 0, col: 0, color: "w" }, { row: 1, col: 0 }), "threat");
  api.fillOverlay(cornerSvg, position, { row: 0, col: 0, color: "w" }, false);
  assert.equal((cornerSvg.children[0].attributes.d.match(/A/g) ?? []).length, 6);

  for (const [color, enemy] of [["w", "b"], ["b", "w"]]) {
    const capturePosition = Array.from({ length: 8 }, () => Array(8).fill(""));
    const captureKing = { row: 1, col: 3, color };
    const target = { row: 0, col: 4 };
    capturePosition[1][3] = `${color}K`;
    capturePosition[0][4] = `${enemy}R`;
    assert.equal(api.getDestinationState(capturePosition, captureKing, target), "open");
    for (const blackOrientation of [false, true]) {
      const captureSvg = element();
      api.fillOverlay(captureSvg, capturePosition, captureKing, blackOrientation);
      assert.equal((captureSvg.children[0].attributes.d.match(/A/g) ?? []).length, 4);
      assert.equal(capturePosition[0][4], `${enemy}R`);
    }
    capturePosition[0][7] = `${enemy}R`;
    assert.equal(api.getDestinationState(capturePosition, captureKing, target), "threat");
    const defendedSvg = element();
    api.fillOverlay(defendedSvg, capturePosition, captureKing, false);
    assert.equal((defendedSvg.children[0].attributes.d.match(/A/g) ?? []).length, 5);
    capturePosition[0][7] = "";
    capturePosition[2][2] = `${enemy}B`;
    assert.equal(api.getDestinationState(capturePosition, captureKing, target), "threat");
    capturePosition[0][4] = `${color}R`;
    assert.equal(api.getDestinationState(capturePosition, captureKing, target), "piece");
    capturePosition[0][4] = `${enemy}K`;
    assert.equal(api.getDestinationState(capturePosition, captureKing, target), "piece");
  }
});

test("preview filters respect custom colors and both System Rund sets use circular geometry", async () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const assets = [];
  const element = () => ({
    attributes: {}, children: [],
    setAttribute(key, value) { this.attributes[key] = value; },
    removeAttribute(key) { delete this.attributes[key]; },
    append(...children) { this.children.push(...children); },
    insertBefore(child) { this.children.unshift(child); }
  });
  const context = vm.createContext({
    document: { addEventListener() {}, createElementNS: element },
    chrome: { runtime: { getURL: asset => asset } },
    LichessSettings: settings,
    fetch: async asset => { assets.push(asset); return { json: async () => ({ radii: { pawn: Array(720).fill(0.2) } }) }; }
  });
  const source = readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8");
  vm.runInContext(source.replace("  documentObserver = new MutationObserver", `
    globalThis.cageBounds = [];
    const originalClearance = getLineFigureClearance;
    getLineFigureClearance = (...args) => { cageBounds.push(args[5]); return originalClearance(...args); };
    globalThis.testing = { getFigureRadii, getLineFigureClearance, renderLineSet, segmentWriter, syncPreviewDefenseFilter,
      configure(value) { settings = value; } };
    return;
    documentObserver = new MutationObserver`), context);
  const api = context.testing;
  for (const pieceSet of ["system_rund", "system_rund_2", "system_rund_3", "system_rund_4", "system_eckig", "system_pixel", "rund", "cage", "rund_comic"]) {
    const options = settings.normalize({ pieceSet, whitePieceColor: "#20cc60", blackPieceColor: "#c040a0" });
    api.configure(options);
    for (const side of ["w", "b"]) {
      const previewFields = element();
      const entry = {
        previewPieceSvg: element(), previewPieceImage: element(), previewPieceColor: side,
        previewPieceGroup: { querySelector: () => previewFields }
      };
      api.syncPreviewDefenseFilter(entry);
      if (pieceSet === "rund_comic") {
        assert.equal(entry.previewPieceImage.attributes.filter, undefined);
        assert.equal(previewFields.attributes.filter, undefined);
        entry.defensePreviewMix = 0.5;
        api.syncPreviewDefenseFilter(entry);
        assert.equal(entry.previewDefenseFilter.transfer.attributes.in, "SourceGraphic");
        assert.equal(previewFields.attributes.filter, entry.previewPieceImage.attributes.filter);
      } else {
        const { flood, transfer, channels, colors: filters } = entry.previewDefenseFilter;
        assert.equal(flood.attributes["flood-color"], side === "w" ? options.whitePieceColor : options.blackPieceColor);
        assert.equal(transfer.attributes.in, "piece-color");
        assert.equal(filters.w.flood.attributes["flood-color"], options.whitePieceColor);
        assert.equal(filters.b.flood.attributes["flood-color"], options.blackPieceColor);
        assert.ok(channels.every(channel => channel.attributes.slope === "1" && channel.attributes.intercept === "0"));
        assert.equal(previewFields.attributes.filter, entry.previewPieceImage.attributes.filter);
        entry.defensePreviewMix = 0.5;
        api.syncPreviewDefenseFilter(entry);
        assert.ok(channels.every(channel => channel.attributes.slope === "0.5" && channel.attributes.intercept === "0.5"));
        assert.equal(previewFields.attributes.filter, entry.previewPieceImage.attributes.filter);
      }
    }
  }
  const roundSets = ["system_rund", "system_rund_2", "system_rund_3", "system_rund_4"];
  const radiiBySet = [];
  for (const pieceSet of roundSets) {
    radiiBySet.push([pieceSet, api.getFigureRadii(pieceSet)]);
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.deepEqual(assets, roundSets.map(pieceSet => `dist/figure-radii/${pieceSet}.json`));
  for (const [pieceSet, radii] of radiiBySet) {
    for (const type of ["knight", "bishop", "rook", "queen", "king"]) {
      assert.equal(radii.get(type).length, 720);
      assert.ok(radii.get(type).every(radius => radius === 5 / 14));
      const clearance = api.getLineFigureClearance(radii.get(type), 0, 0, 0, 0);
      assert.equal(api.getLineFigureClearance(radii.get(type), Math.PI / 4, 0, 0, 0), clearance);
    }
    assert.ok(radii.get("pawn").every(radius => radius === 0.2));
    api.configure(settings.normalize({ pieceSet }));
    context.cageBounds.length = 0;
    api.renderLineSet(api.segmentWriter(element()), ["queen", "knight"].map((type, index) => ({
      type, target: { row: index * 3, col: index * 3 }, angle: Math.PI / 4, color: "#20cc60"
    })), radii);
    assert.ok(context.cageBounds.length > 0);
    assert.ok(context.cageBounds.every(bound => bound === undefined), `${pieceSet} queens and knights must not use square clearance`);
  }
});

const reportedQueenOutline = {
  source: [4, 6],
  targets: [[4, 0], [4, 1], [4, 2], [4, 3], [4, 4], [4, 5], [4, 7], [1, 6], [2, 6], [3, 6],
    [5, 6], [6, 6], [7, 6], [2, 4], [3, 5], [5, 5], [6, 4], [7, 3], [3, 7], [5, 7]],
  pieces: [[0, 2], [0, 4], [1, 4], [1, 6], [2, 4], [2, 7], [3, 3], [3, 4], [4, 6],
    [5, 2], [6, 1], [6, 2], [7, 1], [7, 5]]
};

test("move outlines keep rounded joins and share formatting with last-move previews", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const context = vm.createContext({
    document: { addEventListener() {}, createElementNS: () => ({ setAttribute() {} }) },
    LichessBoardOverlay: { place() {} }
  });
  const source = readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8");
  vm.runInContext(source.replace("  documentObserver = new MutationObserver", `
    getScreenSquare = square => square.hidden ? null : square;
    globalThis.testing = { renderMoveOutline, renderLastMoveOutline, createLastMovePreview, getLastMoveSquares, getLastMoveOutlineCells, configure(value) { settings = value; } };
    return;
    documentObserver = new MutationObserver`), context);
  const render = (cells, selected = [], pieces = [], premoves = [], sourceSquare = null) => {
    const board = { closest: () => true, querySelectorAll: selector => selector.includes("selected") ? selected
      : selector.includes("current-premove") ? premoves : selector.includes("piece:") ? pieces : cells };
    const entry = {};
    context.testing.renderMoveOutline(board, entry, null, sourceSquare);
    const html = entry.moveOutlineSvg.innerHTML;
    return { html, path: [...html.matchAll(/<path d="([^"]*)" fill="none"/g)][0][1] };
  };
  for (const percent of [20, 60, 100]) {
    context.testing.configure(settings.normalize({
      enabled: true, boardBevelEnabled: true, boardFieldShape: "round",
      boardRoundPercent: percent, moveIndicatorMode: "outline"
    }));
    const radius = percent / 200;
    const horizontal = render([{ row: 2, col: 2 }, { row: 2, col: 3 }, { row: 2, col: 4 }]);
    assert.equal((horizontal.path.match(/A/g) ?? []).length, 4);
    assert.ok(horizontal.path.includes("M3 2H4"));
    assert.ok(horizontal.path.includes("M4 3H3"));
    assert.ok(horizontal.html.includes('<path d="M3 2H4L4 2V3L4 3H3L3 3V2L3 2Z"/>'));
    const vertical = render([{ row: 2, col: 2 }, { row: 3, col: 2 }, { row: 4, col: 2 }]);
    assert.equal((vertical.path.match(/A/g) ?? []).length, 4);
    assert.ok(vertical.path.includes("M3 3V4"));
    assert.ok(vertical.path.includes("M2 4V3"));
    const selected = render([{ row: 2, col: 3 }], [{ row: 2, col: 2 }]);
    assert.equal((selected.path.match(/A/g) ?? []).length, 4);
    const separate = render([{ row: 2, col: 2 }, { row: 2, col: 4 }]);
    assert.equal((separate.path.match(/A/g) ?? []).length, 8);
    const diagonal = render([{ row: 2, col: 2 }, { row: 3, col: 3 }]);
    assert.equal((diagonal.path.match(/A/g) ?? []).length, 8);
    const corner = render([{ row: 2, col: 2 }, { row: 2, col: 3 }, { row: 3, col: 2 }]);
    assert.equal((corner.path.match(/A/g) ?? []).length, 6);
    assert.ok(corner.path.includes(`M3 ${3 + radius}A${radius} ${radius} 0 0 1 ${3 + radius} 3`));
    const block = render([{ row: 2, col: 2 }, { row: 2, col: 3 }, { row: 3, col: 2 }, { row: 3, col: 3 }]);
    assert.equal((block.path.match(/A/g) ?? []).length, 4);
  }
  assert.equal(settings.normalize().moveOutlineStraightDiagonals, false);
  assert.equal(settings.normalize({ moveOutlineStraightDiagonals: 0 }).moveOutlineStraightDiagonals, false);
  assert.equal(settings.normalize({ moveOutlineStraightDiagonals: 100 }).moveOutlineStraightDiagonals, true);
  for (const file of ["options.html", "popup.html"]) {
    const html = readFileSync(join(__dirname, file), "utf8");
    const control = html.match(/<input[^>]*data-setting="moveOutlineStraightDiagonals"[^>]*>/)?.[0];
    assert.match(control, /type="checkbox"/);
    assert.match(control, /role="switch"/);
  }
  for (const boardFieldShape of ["round", "bevel"]) {
    const options = settings.normalize({ enabled: true, boardBevelEnabled: true, boardFieldShape,
      boardRoundPercent: 100, boardBevelPercent: 100, moveOutlineStraightDiagonals: true });
    context.testing.configure(options);
    for (const direction of [-1, 1]) {
      const cells = [0, 1, 2].map(index => ({ row: 2 + index, col: 3 + direction * index }));
      const straight = render(cells).path;
      const blocked = render(cells, [], [{ row: 3, col: 3 }]).path;
      assert.match(straight, /^M[^MZ]*Z$/);
      assert.match(blocked, /^M[^MZ]*Z$/);
      if (boardFieldShape === "round") assert.notEqual(straight, blocked, "a neighboring piece preserves the field shape on its side");
      assert.equal(render(cells, [], [{ row: 1, col: 3 }]).path, straight, "other neighboring fields do not block connections");
      const firstPair = cells.slice(0, 2);
      assert.doesNotMatch(render(firstPair, [], [{ row: 2, col: 3 + direction }, { row: 3, col: 3 }]).path, /Z/);
    }

    const square = ([row, col]) => ({ row, col });
    const sourceSquare = square(reportedQueenOutline.source);
    const cells = reportedQueenOutline.targets.map(square);
    const pieces = reportedQueenOutline.pieces.map(square);
    for (const size of [40, 100]) {
      context.testing.configure({ ...options, boardRoundPercent: size, boardBevelPercent: 60 });
      assert.match(render(cells, [sourceSquare], pieces).path, /^M[^MZ]*Z$/, "the queen's connected destinations have one closed outline");
    }
    assert.doesNotMatch(render([{ row: 2, col: 2 }, { row: 2, col: 3 }]).path, /Z/);
    context.testing.configure({ ...options, moveOutlineStraightDiagonals: false });
    assert.doesNotMatch(render([{ row: 2, col: 2 }, { row: 3, col: 3 }]).path, /Z/);
  }
  for (const moveIndicatorMode of ["dots", "outline"]) {
    context.testing.configure(settings.normalize({ enabled: true, moveIndicatorMode, boardBevelEnabled: false }));
    const entry = {};
    const board = { closest: () => true, querySelectorAll: selector => selector.includes("current-premove")
      ? [{ row: 6, col: 4 }, { row: 4, col: 4 }] : [] };
    context.testing.renderMoveOutline(board, entry, null);
    assert.ok(entry.premoveOutlineSvg.innerHTML.includes("M4 4L5 4"));
    assert.ok(!entry.premoveOutlineSvg.innerHTML.includes("M4 5L5 5"));
    let removed = false;
    entry.premoveOutlineSvg.remove = () => { removed = true; };
    board.querySelectorAll = () => [];
    context.testing.renderMoveOutline(board, entry, null);
    assert.equal(entry.premoveOutlineSvg, null);
    assert.equal(removed, true);
  }
  context.testing.configure(settings.normalize({ enabled: true, moveOutlineStraightDiagonals: true, boardBevelEnabled: false }));
  const squareDiagonal = render([{ row: 2, col: 2 }, { row: 3, col: 3 }]);
  assert.match(squareDiagonal.path, /A0\.12 0\.12/, "straight diagonals keep rounded ends on square boards");
  const dragOutline = render([{ row: 2, col: 3 }], [], [], [], { row: 2, col: 2 });
  assert.ok(dragOutline.path.includes("M2 2L3 2"), "the drag outline includes the source field edge");
  assert.ok(dragOutline.path.includes("M2 3L2 2"), "the drag outline encloses the source field");
  const outlineSettings = settings.normalize({
    enabled: true, markLastMove: true, moveDotsPlayerColor: true,
    whitePieceColor: "#abcdef", moveOutlineColor: "#123456", moveOutlineWidthPx: 3,
    moveGlowOpacity: 20, moveGlowRadiusPercent: 5, boardBevelEnabled: false,
    lastMoveLineWidthPercent: 1, lastMoveLineOpacityPercent: 65
  });
  context.testing.configure(outlineSettings);
  const preview = context.testing.createLastMovePreview({}, "e2e4", false, "w");
  assert.ok(preview.innerHTML.includes(`stroke="${outlineSettings.whitePieceColor}" stroke-width="0.08"`));
  assert.match(preview.innerHTML, /<g opacity="0\.65">/);
  assert.doesNotMatch(preview.innerHTML, /non-scaling-stroke/);
  assert.doesNotMatch(preview.innerHTML, /feGaussianBlur/);
  assert.ok(preview.innerHTML.includes("M4 4L5 4"));
  assert.ok(preview.innerHTML.includes("M5 7L4 7"));
  assert.ok(!preview.innerHTML.includes("M4 5L5 5"));
  assert.ok(!preview.innerHTML.includes("M4 6L5 6"));
  const cells = (source, target) => Array.from(context.testing.getLastMoveOutlineCells(source, target), cell => [cell.row, cell.col]);
  assert.deepEqual(cells({ row: 6, col: 4 }, { row: 3, col: 4 }), [[6, 4], [5, 4], [4, 4], [3, 4]]);
  assert.deepEqual(cells({ row: 6, col: 1 }, { row: 1, col: 6 }), [[6, 1], [5, 2], [4, 3], [3, 4], [2, 5], [1, 6]]);
  assert.deepEqual(cells({ row: 7, col: 1 }, { row: 5, col: 2 }), [[7, 1], [5, 2]]);
  const board = {
    closest: selector => selector === ".is2d" ? true : { classList: { contains: () => false } },
    classList: { contains: name => name === "turn-white" },
    querySelectorAll: selector => selector.includes("piece") ? [movedPiece] : [{ row: 6, col: 4 }, { row: 4, col: 4 }]
  };
  let movedPieceColor = "white";
  const movedPiece = {
    classList: { contains: name => name === movedPieceColor || name === "pawn" },
    dataset: { key: "e4" },
    getAttribute: () => null
  };
  const entry = {};
  context.testing.renderLastMoveOutline(board, entry);
  assert.ok(entry.lastMoveOutlineSvg.innerHTML.includes(`stroke="${outlineSettings.whitePieceColor}" stroke-width="0.08"`));
  assert.doesNotMatch(entry.lastMoveOutlineSvg.innerHTML, /feGaussianBlur/);
  assert.ok(entry.lastMoveOutlineSvg.innerHTML.includes("M4 4L5 4"));
  assert.ok(!entry.lastMoveOutlineSvg.innerHTML.includes("M4 6L5 6"));
  const roundBoard = {
    closest: selector => selector === ".round__app .main-board" ? {} : selector === ".cg-wrap"
      ? { classList: { contains: () => false } } : null,
    classList: { contains: name => name === "turn-white" },
    querySelectorAll: selector => selector.includes("piece") ? [movedPiece] : [{ row: 6, col: 4 }, { row: 4, col: 4 }]
  };
  const roundEntry = {};
  context.testing.renderLastMoveOutline(roundBoard, roundEntry);
  assert.ok(roundEntry.lastMoveOutlineSvg.innerHTML.includes("M4 4L5 4"),
    "the running game's main board is eligible without an .is2d ancestor");
  const rotatingBoard = {
    closest: () => ({ classList: { contains: () => true } }),
    querySelectorAll: () => [{ cgKey: "e2" }, { cgKey: "e4" }]
  };
  assert.deepEqual(Array.from(context.testing.getLastMoveSquares(rotatingBoard), cell => [cell.row, cell.col]),
    [[1, 3], [3, 3]], "the incoming black orientation uses board keys even without measurable squares");
  rotatingBoard.closest = () => ({ classList: { contains: () => false } });
  assert.deepEqual(Array.from(context.testing.getLastMoveSquares(rotatingBoard), cell => [cell.row, cell.col]),
    [[6, 4], [4, 4]]);
  rotatingBoard.querySelectorAll = () => [{ cgKey: "c3" }];
  assert.deepEqual(Array.from(context.testing.getLastMoveSquares(rotatingBoard), cell => [cell.row, cell.col]),
    [[5, 2]], "a local drop highlights only its destination");
  rotatingBoard.querySelectorAll = () => [];
  assert.equal(context.testing.getLastMoveSquares(rotatingBoard), null);
  const boardWithStaleSquares = {
    querySelectorAll: () => [{ hidden: true }, { row: 6, col: 4 }, { row: 4, col: 4 }]
  };
  assert.deepEqual(Array.from(context.testing.getLastMoveSquares(boardWithStaleSquares), ({ row, col }) => ({ row, col })),
    [{ row: 6, col: 4 }, { row: 4, col: 4 }],
    "hidden stale Chessground squares do not suppress the current move outline");
  movedPieceColor = "black";
  context.testing.renderLastMoveOutline(board, entry);
  assert.ok(entry.lastMoveOutlineSvg.innerHTML.includes(`stroke="${outlineSettings.blackPieceColor}" stroke-width="0.08"`));

  const extensionCss = readFileSync(join(__dirname, "extension.css"), "utf8");
  assert.match(extensionCss, /\.cg-wrap > cg-container\s*\{\s*overflow:\s*visible\s*!important;/);
  assert.doesNotMatch(extensionCss, /\.cg-wrap > cg-container,\s*html[^\n]*\.cg-wrap > cg-board\s*\{\s*clip-path:/);
  assert.match(extensionCss, /\.cg-wrap > cg-container > cg-board\s*\{\s*clip-path:/);
  assert.match(extensionCss, /\.cg-wrap > cg-container > \.cg-custom-svgs\s*\{\s*z-index:\s*2147483647\s*!important;/);
});

test("endgame badges stay above the zen clock timelines", () => {
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const css = readFileSync(join(__dirname, "extension.css"), "utf8");
  const layer = pattern => Number(css.match(pattern)?.[1]);
  const tint = layer(/html:not\(\[data-lfs-disabled\]\)::after\s*\{[^}]*?z-index:\s*(\d+);/);
  const overlay = layer(/#lfs-zen-clock-overlay\[data-active\][\s\S]*?z-index:\s*(\d+)\s*!important;/);
  const board = layer(/body \.cg-wrap\s*\{\s*position:\s*relative;\s*z-index:\s*(\d+)\s*!important;/);
  const badges = layer(/\.cg-wrap > cg-container > \.cg-custom-svgs\s*\{\s*z-index:\s*(\d+)\s*!important;/);
  assert.ok(Number.isFinite(overlay) && Number.isFinite(board) && Number.isFinite(badges));
  assert.ok(tint < overlay, "the desaturation layer must stay below the player colors");
  assert.ok(overlay < board, "the timelines must stay below the board so the badges on the king remain on top");
  assert.equal(badges, 2147483647, "the endgame badges keep the highest layer inside the board");
});

test("Maia promotion choices stay above Chessground and clickable", () => {
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const css = readFileSync(join(__dirname, "extension.css"), "utf8");
  const layer = pattern => Number(css.match(pattern)?.[1]);
  const board = layer(/body \.cg-wrap\s*\{\s*position:\s*relative;\s*z-index:\s*(\d+)\s*!important;/);
  const promotion = layer(/\.lfs-maia-promotion-menu\s*\{[\s\S]*?z-index:\s*(\d+)\s*!important;/);
  assert.ok(Number.isFinite(board) && Number.isFinite(promotion));
  assert.ok(promotion > board, "promotion choices must render and receive clicks above the board");
});

test("TV mini-game cards keep their native board layout", () => {
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const css = readFileSync(join(__dirname, "extension.css"), "utf8");
  assert.match(css, /\.now-playing\s*>\s*a:not\(\.mini-game\)\s*\{\s*display:\s*flex/);
  assert.doesNotMatch(css, /\.now-playing\s*>\s*a\s*\{\s*display:\s*flex/);
});

test("last-move outlines redraw after viewport and fullscreen changes", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const listeners = { global: new Map(), viewport: new Map(), document: new Map() };
  const frames = new Map();
  let nextFrame = 0;
  let renders = 0;
  const wrapper = {};
  const board = {
    closest: selector => selector === ".cg-wrap" ? wrapper : null,
    getBoundingClientRect: () => ({ width: 80, height: 80 })
  };
  class MutationObserver { observe() {} disconnect() {} }
  class ResizeObserver { observe() {} disconnect() {} }
  const context = vm.createContext({
    document: {
      querySelectorAll: () => [board],
      addEventListener: (type, listener) => listeners.document.set(type, listener)
    },
    addEventListener: (type, listener) => listeners.global.set(type, listener),
    visualViewport: { addEventListener: (type, listener) => listeners.viewport.set(type, listener) },
    MutationObserver,
    ResizeObserver,
    requestAnimationFrame(callback) { frames.set(++nextFrame, callback); return nextFrame; },
    cancelAnimationFrame(id) { frames.delete(id); },
    LichessSelectedPieceWedge: { renderLastMoveOutline() { renders++; } }
  });
  vm.runInContext(readFileSync(join(__dirname, "last-move-line.js"), "utf8"), context);

  const flushFrame = () => {
    const [id, callback] = frames.entries().next().value ?? [];
    assert.ok(callback, "a redraw was scheduled");
    frames.delete(id);
    callback();
  };
  flushFrame();
  for (const [group, type] of [["global", "resize"], ["viewport", "resize"], ["document", "fullscreenchange"]]) {
    const previousRenders = renders;
    listeners[group].get(type)();
    flushFrame();
    assert.equal(renders, previousRenders + 1, `${group} ${type} schedules a fresh outline measurement`);
  }
});

const previousColors = {
  boardLightLight: "#dedae6", boardDarkLight: "#d6dbd5", lastMoveLight: "#dae0d7",
  selectedLight: "#ffffff", checkSquareLight: "#e57373", engineArrowLight: "#4a4a4a",
  hoverMixLight: "#d4d2d2", boardLightDark: "#424240", boardDarkDark: "#3e3d40",
  lastMoveDark: "#2f2d30", selectedDark: "#252823", checkSquareDark: "#8c3434",
  engineArrowDark: "#000000", hoverMixDark: "#282727", whitePieceColor: "#d1521d",
  blackPieceColor: "#2ba4d1", primaryButtonColor: "#3692e7", onlineIndicatorLight: "#7c9e4f", onlineIndicatorDark: "#7c9e4f", buttonBackgroundDark: "#333332",
  buttonBackgroundLight: "#bdbdbd", threatPinnedOutlineDark: "#383838", threatPinnedOutlineLight: "#f0f0f0"
};

test("board bevel defaults and limits", () => {
  const defaults = settings.normalize();
  assert.equal(defaults.boardBevelEnabled, true);
  assert.equal(defaults.boardFieldShape, "round");
  assert.equal(defaults.boardBevelPercent, 40);
  assert.equal(defaults.boardRoundPercent, 99);
  assert.equal(settings.normalize({ boardBevelPercent: -10 }).boardBevelPercent, 0);
  assert.equal(settings.normalize({ boardBevelPercent: 120 }).boardBevelPercent, 100);
  assert.equal(settings.normalize({ boardFieldShape: "unknown" }).boardFieldShape, "round");
  assert.equal(settings.normalize({ boardFieldShape: "round", boardRoundPercent: -10 }).boardRoundPercent, 0);
  assert.equal(settings.normalize({ boardRoundPercent: 120 }).boardRoundPercent, 100);
  assert.equal(settings.normalize({ boardBevelEnabled: true }).boardBevelEnabled, true);
  for (const key of ["boardGapLight", "boardGapDark"]) {
    assert.equal(colors.parse(defaults[key]).alpha, 1);
    assert.equal(colors.toHex(settings.normalize({ [key]: "#123456" })[key]), "#123456");
    assert.equal(settings.normalize({ [key]: "invalid" })[key], settings.defaults[key]);
  }
});

test("gap colors equally mix adjacent fields and only include existing edge neighbors", () => {
  const grid = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => [0, 0, 0]));
  grid[0][0] = [200, 0, 0];
  grid[0][1] = [0, 100, 0];
  grid[1][0] = [0, 0, 80];
  grid[1][1] = [40, 20, 0];
  assert.deepEqual(threats.getThreatGapColor(grid, 1, 1), [60, 30, 20]);
  assert.deepEqual(threats.getThreatGapColor(grid, 0, 1), [100, 50, 0]);
  assert.deepEqual(threats.getThreatGapColor(grid, 1, 0), [100, 0, 40]);
  assert.deepEqual(threats.getThreatGapColor(grid, 0, 0), [200, 0, 0]);
  grid[7][7] = [12, 34, 56];
  assert.deepEqual(threats.getThreatGapColor(grid, 8, 8), [12, 34, 56]);
  const rotated = grid.map(row => [...row].reverse()).reverse();
  assert.deepEqual(threats.getThreatGapColor(rotated, 7, 7), [60, 30, 20]);
});

test("gap mixing preserves the chosen base without threats and combines both player tints", () => {
  for (const threatBlendMode of ["oklab", "normal", "multiply", "screen", "overlay", "soft-light", "hard-light", "darken", "lighten", "difference"]) {
    const options = { ...settings.defaults, threatBlendMode };
    const base = "#778899";
    const neutral = colors.toRgb(threats.getOpacityColor(0, options, base));
    const grid = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => neutral));
    assert.equal(colors.toHex(colors.fromRgb(threats.getThreatGapColor(grid, 1, 1))), base);
    grid[0][0] = colors.toRgb(threats.getOpacityColor(5, options, base));
    grid[0][1] = colors.toRgb(threats.getOpacityColor(-5, options, base));
    const mixed = threats.getThreatGapColor(grid, 1, 1);
    mixed.forEach((channel, index) => assert.ok(Math.abs(channel - (grid[0][0][index] + grid[0][1][index] + 2 * neutral[index]) / 4) < 0.000001));
  }
});

test("sRGB primary colors match the published Oklab reference", () => {
  for (const [hex, expected] of [
    ["#ff0000", [0.62795536, 0.25768331, 29.23388519]],
    ["#00ff00", [0.86643961, 0.29482724, 142.49533889]],
    ["#0000ff", [0.45201372, 0.31321437, 264.05202064]]
  ]) {
    const actual = colors.parse(hex);
    [actual.l, actual.c, actual.h].forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 0.000001));
  }
});

test("OKLCH round trips an sRGB grid without changing any 8-bit channels", () => {
  for (let r = 0; r <= 255; r += 15) {
    for (let g = 0; g <= 255; g += 15) {
      for (let b = 0; b <= 255; b += 15) {
        const hex = `#${[r, g, b].map(channel => channel.toString(16).padStart(2, "0")).join("")}`;
        const converted = colors.toOklch(hex);
        assert.equal(colors.toHex(converted), hex);
        colors.toRgb(converted).forEach((channel, index) => assert.ok(Math.abs(channel - [r, g, b][index]) < 0.001));
      }
    }
  }
});

test("neutral colors have no chroma or arbitrary hue", () => {
  for (let channel = 0; channel <= 255; channel++) {
    const color = colors.fromRgb([channel, channel, channel]);
    assert.equal(color.c, 0);
    assert.equal(color.h, 0);
    assert.equal(colors.toHex(color), `#${channel.toString(16).padStart(2, "0").repeat(3)}`);
  }
  assert.equal(colors.toOklch("#fff"), "oklch(1 0 0)");
  assert.equal(colors.toOklch("#000"), "oklch(0 0 0)");
});

test("default and saved custom colors remain valid and retain their appearance", () => {
  const migrated = settings.normalize(previousColors);
  for (const [key, hex] of Object.entries(previousColors)) {
    assert.equal(colors.parse(settings.defaults[key]).alpha, 1, key);
    assert.equal(colors.toHex(migrated[key]), hex, key);
    assert.equal(settings.normalize(migrated)[key], migrated[key], key);
    assert.equal(colors.toHex(settings.normalize({ [key]: "#12abef" })[key]), "#12abef", key);
    assert.equal(settings.normalize({ [key]: "invalid" })[key], settings.defaults[key], key);
  }
});

test("hover preview corridor width and origin opacity retain saved values and valid limits", () => {
  assert.equal(settings.normalize().movePreviewCorridorWidthPercent, 185);
  for (const [saved, expected] of [[0, 0], [60, 60], [150, 150], [-5, 0], [250, 200], ["invalid", 185]]) {
    const normalized = settings.normalize({ movePreviewCorridorWidthPercent: saved });
    assert.equal(normalized.movePreviewCorridorWidthPercent, expected);
    assert.equal(settings.normalize(normalized).movePreviewCorridorWidthPercent, expected);
  }
  for (const opacity of [0, 0.25, 1]) {
    assert.equal(settings.normalize({ movePreviewOriginOpacity: opacity }).movePreviewOriginOpacity, opacity);
  }
});

test("hover preview anticipation uses the configured default and clamps saved values", () => {
  assert.equal(settings.normalize().movePreviewAnticipationPercent, 9);
  for (const [saved, expected] of [[0, 0], [35, 35], [100, 100], [-5, 0], [150, 100], ["invalid", 9]]) {
    const normalized = settings.normalize({ movePreviewAnticipationPercent: saved });
    assert.equal(normalized.movePreviewAnticipationPercent, expected);
    assert.equal(settings.normalize(normalized).movePreviewAnticipationPercent, expected);
  }
});

test("candidate slider controls are configurable in both settings views", () => {
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  assert.equal(settings.normalize().pvSliderHoverThresholdPx, 20);
  assert.equal(settings.normalize().pvSliderAreaHeightPx, 50);
  assert.equal(settings.normalize().pvPreviewDashed, true);
  assert.equal(settings.normalize({ pvSliderSpacingPx: 6 }).pvSliderSpacingPx, undefined);
  for (const [saved, expected] of [[0, 0], [24, 24], [60, 60], [-5, 0], [80, 60], ["invalid", 20]]) {
    assert.equal(settings.normalize({ pvSliderHoverThresholdPx: saved }).pvSliderHoverThresholdPx, expected);
  }
  for (const [saved, expected] of [[24, 24], [48, 48], [72, 72], [0, 24], [90, 72], ["invalid", 50]]) {
    assert.equal(settings.normalize({ pvSliderAreaHeightPx: saved }).pvSliderAreaHeightPx, expected);
  }
  assert.equal(settings.normalize({ pvPreviewDashed: false }).pvPreviewDashed, false);
  for (const file of ["options.html", "popup.html"]) {
    const html = readFileSync(join(__dirname, file), "utf8");
    assert.match(html, /type="range"[^>]*data-setting="pvSliderHoverThresholdPx"/);
    assert.match(html, /type="range"[^>]*data-setting="pvSliderAreaHeightPx"/);
    assert.match(html, /type="checkbox"[^>]*data-setting="pvPreviewDashed"/);
  }
  const stylesheet = readFileSync(join(__dirname, "extension.css"), "utf8");
  assert.match(stylesheet, /\.pv_box\[data-lfs-pv-sliders\] \.pv-wrap-toggle\s*\{\s*display:\s*none\s*!important;/);
  assert.match(stylesheet, /height:\s*var\(--lfs-pv-slider-area-height/);
  assert.match(stylesheet, /repeating-linear-gradient\(to right/);
});

test("candidate preview keeps overlays when animation analysis skips an unchanged position", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const source = readFileSync(join(__dirname, "content.js"), "utf8");
  const replaceFunction = source.match(/function replacePvPreviewChildren\(fragment, pieces\) \{[\s\S]*?\n  \}/)?.[0];
  assert.ok(replaceFunction, "candidate replacement must retain board analysis overlays");

  const overlay = (name, layer) => ({
    name,
    localName: "svg",
    dataset: { lfsBoardOverlay: layer },
    hasAttribute: attribute => attribute === "data-lfs-board-overlay"
  });
  const piece = name => ({ name, localName: "piece", dataset: {} });
  const betweenPieces = overlay("between-pieces", "between-pieces");
  const abovePieces = overlay("above-pieces", "above-pieces");
  const oldPath = { name: "old-preview-path", localName: "svg", dataset: {}, hasAttribute: () => false };
  const retained = piece("retained-piece");
  const removed = piece("removed-piece");
  const added = piece("new-piece");
  const board = {
    children: [oldPath, betweenPieces, retained, removed, abovePieces],
    get firstChild() { return this.children[0] ?? null; },
    insertBefore(node, reference) {
      assert.notEqual(node.parentElement, this, "retained nodes must not be detached and reinserted");
      const index = reference ? this.children.indexOf(reference) : this.children.length;
      this.children.splice(index, 0, node);
      node.parentElement = this;
    }
  };
  for (const child of board.children) {
    child.parentElement = board;
    child.remove = () => {
      assert.notEqual(child, retained, "retained piece must remain connected");
      assert.notEqual(child, betweenPieces, "analysis overlay must remain connected");
      assert.notEqual(child, abovePieces, "analysis overlay must remain connected");
      board.children.splice(board.children.indexOf(child), 1);
      child.parentElement = null;
    };
  }
  const context = vm.createContext({ pvPreview: board });
  vm.runInContext(`${replaceFunction}\nglobalThis.replace = replacePvPreviewChildren;`, context);
  const fragment = {
    childNodes: [
      { name: "new-last-move", localName: "svg" },
      { name: "new-variation-path", localName: "svg" }
    ]
  };
  context.replace(fragment, [retained, added]);

  assert.deepEqual(board.children.map(child => child.name), [
    "new-last-move", "new-variation-path", "between-pieces", "retained-piece", "new-piece", "above-pieces"
  ]);
  assert.equal(retained.parentElement, board);
  assert.equal(betweenPieces.parentElement, board);
  assert.equal(abovePieces.parentElement, board);
  assert.equal(removed.parentElement, null);
});

test("candidate first-move setup maps the initial FEN for either board orientation", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const source = readFileSync(join(__dirname, "content.js"), "utf8");
  const helper = source.match(/function getPvPreviewPieces\([^)]*\) \{[\s\S]*?\n  \}/)?.[0];
  assert.ok(helper, "candidate preview can read its FEN position");
  const context = vm.createContext({});
  const getPieces = vm.runInContext(`${helper}\ngetPvPreviewPieces`, context);
  const summarize = pieces => JSON.parse(JSON.stringify(pieces?.map(({ square, piece, left, top }) => ({ square, piece, left, top }))));
  const fen = "8/8/8/8/8/8/R7/7k w - - 0 1";

  assert.deepEqual(summarize(getPieces(fen, false)), [
    { square: "a2", piece: "white rook", left: 0, top: 75 },
    { square: "h1", piece: "black king", left: 87.5, top: 87.5 }
  ]);
  assert.deepEqual(summarize(getPieces(fen, true)), [
    { square: "a2", piece: "white rook", left: 87.5, top: 12.5 },
    { square: "h1", piece: "black king", left: 0, top: 0 }
  ]);
  assert.equal(getPieces("7k/8/8/8/8/8/R7/Q~6K w - - 0 1", false)?.some(piece => piece.square === "a1"), true);
  assert.equal(getPieces("invalid", false), null);
});

test("candidate preview aligns with the actual board inside a scaled container", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const source = readFileSync(join(__dirname, "content.js"), "utf8");
  const helper = source.match(/function alignPvPreview\([^)]*\) \{[\s\S]*?\n  \}/)?.[0];
  assert.ok(helper);
  const align = vm.runInNewContext(`${helper}\nalignPvPreview`);
  const properties = new Map();
  const parent = {
    offsetWidth: 200, offsetHeight: 100, clientWidth: 190, clientHeight: 90, clientLeft: 5, clientTop: 5,
    getBoundingClientRect: () => ({ left: 100, top: 50, width: 400, height: 200 })
  };
  const preview = { offsetParent: parent, style: {
    getPropertyValue: name => properties.get(name) ?? "",
    setProperty: (name, value) => properties.set(name, value)
  } };
  const board = { getBoundingClientRect: () => ({ left: 130, top: 70, width: 360, height: 160 }) };
  align(board, preview);
  assert.equal(parseFloat(properties.get("--lfs-pv-left")), 20 / 380 * 100);
  assert.equal(parseFloat(properties.get("--lfs-pv-top")), 10 / 180 * 100);
  assert.equal(parseFloat(properties.get("--lfs-pv-width")), 360 / 380 * 100);
  assert.equal(parseFloat(properties.get("--lfs-pv-height")), 160 / 180 * 100);
});

test("candidate preview prepares analysis before switching boards and retains pieces", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const source = readFileSync(join(__dirname, "content.js"), "utf8");
  const extract = name => {
    const match = source.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}`));
    assert.ok(match, name);
    return match[0];
  };
  const calls = [];
  class Element {
    constructor(localName) {
      this.localName = localName;
      this.children = [];
      this.dataset = {};
      this.style = {};
      this.attributes = {};
      this.isConnected = true;
    }
    get firstChild() { return this.children[0] ?? null; }
    setAttribute(name, value) { this.attributes[name] = value; if (name === "data-lfs-pv-preview") calls.push("show"); }
    hasAttribute(name) { return Object.hasOwn(this.attributes, name); }
    removeAttribute(name) { delete this.attributes[name]; }
    append(...nodes) { for (const node of nodes) this.insertBefore(node, null); }
    insertBefore(node, reference) {
      if (node.parentElement) node.remove();
      const index = reference ? this.children.indexOf(reference) : this.children.length;
      this.children.splice(index, 0, node);
      node.parentElement = this;
    }
    remove() {
      if (!this.parentElement) return;
      this.parentElement.children.splice(this.parentElement.children.indexOf(this), 1);
      this.parentElement = null;
    }
    replaceChildren(...nodes) { for (const node of [...this.children]) node.remove(); this.append(...nodes); }
    querySelectorAll() { return this.children.filter(child => child.localName === "piece"); }
    animate(frames) { calls.push(`animate:${this.dataset.lfsPvAnimationSourceSquare}`); this.frames = frames; return { cancel() {} }; }
  }
  const wrapper = { classList: { contains: () => false } };
  const container = new Element("cg-container");
  const board = new Element("cg-board");
  board.closest = () => wrapper;
  board.getBoundingClientRect = () => ({ left: 40, top: 0, width: 800, height: 800 });
  container.append(board);
  const box = { dataset: { fen: "7k/8/8/8/8/8/R7/7K w - - 0 1" } };
  const move = { dataset: { board: "7k/8/8/8/8/R7/8/7K b - - 1 1|a2a3" } };
  const row = { isConnected: true, closest: () => box, querySelectorAll: () => [move] };
  const slider = { isConnected: true, value: "0", _lfsPvRow: row };
  const document = {
    querySelectorAll: () => [board],
    createElement: name => new Element(name),
    createDocumentFragment: () => ({ childNodes: [], append(node) { this.childNodes.push(node); } })
  };
  const prepare = name => ({ prepareCandidatePreview(preview) {
    assert.equal(preview.parentElement, container);
    assert.equal(board.hasAttribute("data-lfs-pv-preview"), false);
    assert.ok(preview.children.some(piece => piece.dataset.square === "a2"));
    calls.push(name);
  } });
  const context = vm.createContext({
    document, Element,
    settings: { enabled: true, disableAnimations: false, moveAnimationDuration: 200, moveAnimationCurve: [0, 0, 1, -90] },
    isAnalysisAutoDisabled: () => false,
    pvMoveSelector: ":scope > :is(.pv-san, san[data-board])",
    pvPreview: null, pvPreviewBoard: null, pvPreviewSlider: slider, pvPreviewFen: box.dataset.fen,
    pvPreviewSourceIndex: -1, pvPreviewSourceSlider: null, pvPreviewSourceRow: null,
    pvPreviewSourceFen: null, pvPreviewSourceOrientation: null, pvPreviewStepDuration: undefined,
    syncPvLineSliders() {}, clearPvPreview() {}, resetPvAnimationPositionTracking() {}, schedulePvAnimationPositionTracking() {},
    LichessLastMoveLine: { createPreviewLine: () => null },
    LichessThreatCoding: prepare("threat"), LichessKingMovementFields: prepare("king"),
    LichessSelectedPieceWedge: prepare("lines")
  });
  vm.runInContext(["replacePvPreviewChildren", "getPvPreviewPieces", "preparePvPreviewAnalysis", "alignPvPreview", "syncPvPreview"].map(extract).join("\n")
    + "\nglobalThis.sync = syncPvPreview;", context);
  context.sync();
  assert.deepEqual(calls, ["threat", "king", "lines", "animate:a2", "show"]);
  const preview = container.children[1];
  const rook = preview.children.find(piece => piece.dataset.piece === "white rook");
  assert.equal(rook.dataset.square, "a3");
  assert.deepEqual(JSON.parse(JSON.stringify(rook.frames)), [
    { left: "0%", top: "75%" }, { left: "0%", top: "62.5%" }
  ]);
  assert.equal(rook.parentElement, preview);
});

test("candidate board mount does not redraw the original analysis", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const source = readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8");
  const observer = source.match(/documentObserver = new MutationObserver\(mutations => \{([\s\S]*?)\n  \}\);/)?.[1];
  assert.ok(observer);
  const board = id => ({ id, nodeType: 1, matches: () => true, querySelectorAll: () => [], closest: () => wrapper });
  const original = board("original");
  const candidate = board("lfs-pv-preview");
  const wrapper = { querySelectorAll: () => [original, candidate] };
  const scheduled = [];
  let scans = 0;
  const context = vm.createContext({
    Node: { ELEMENT_NODE: 1 }, boardSelector: "cg-board",
    scanBoards: () => scans++,
    observedBoards: new Map([[original, {}], [candidate, {}]]),
    scheduleRender: board => scheduled.push(board.id)
  });
  const helper = source.match(/  function getChangedBoards\(mutations\) \{[\s\S]*?\n  \}/)[0];
  const update = vm.runInContext(`${helper}\nmutations => {${observer}}`, context);
  update([{ addedNodes: [candidate], removedNodes: [] }]);
  update([{ addedNodes: [], removedNodes: [candidate] }]);
  assert.equal(scans, 2);
  assert.deepEqual(scheduled, []);
  update([{ addedNodes: [original], removedNodes: [] }]);
  assert.deepEqual(scheduled, ["original"], "an unrelated candidate needs no second render");
});

test("candidate slider follows the pointer across overlapping rows", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const source = readFileSync(join(__dirname, "content.js"), "utf8");
  const hoverRange = source.match(/function isPvSliderPointerWithinHoverRange\(slider, event\) \{[\s\S]*?\n  \}/)?.[0];
  const beginHover = source.match(/function beginPvSliderHover\(slider, event\) \{[\s\S]*?\n  \}/)?.[0];
  const pointerMove = source.match(/function handlePvSliderPointerMove\(event\) \{[\s\S]*?\n  \}/)?.[0];
  assert.ok(hoverRange && beginHover && pointerMove, "candidate slider hover tracking is present");
  const slider = { id: "first", getBoundingClientRect: () => ({ left: 100, right: 300, top: 20, bottom: 42 }) };
  const nextSlider = { id: "second", getBoundingClientRect: () => ({ left: 100, right: 300, top: 38, bottom: 60 }) };
  const thirdSlider = { id: "third", getBoundingClientRect: () => ({ left: 100, right: 300, top: 56, bottom: 78 }) };
  const thirdSliderTarget = { closest: () => thirdSlider };
  const context = vm.createContext({
    settings: { pvSliderHoverThresholdPx: 0 },
    isAnalysisAutoDisabled: () => false,
    pvHoveredSlider: slider,
    previewedX: [],
    cleared: false
  });
  vm.runInContext(`
    function previewPvMoveAtPointer(slider, clientX) { previewedX.push(slider.id + ":" + clientX); }
    function clearPvPreview() { pvHoveredSlider = null; cleared = true; }
    ${hoverRange}\n${beginHover}\n${pointerMove}
    globalThis.begin = beginPvSliderHover;
    globalThis.update = handlePvSliderPointerMove;
  `, context);
  context.begin(slider, { pointerType: "mouse", clientX: 120, clientY: 31 });
  context.begin(nextSlider, { pointerType: "mouse", clientX: 280, clientY: 40 });
  context.update({ pointerType: "mouse", target: { closest: () => nextSlider }, clientX: 200, clientY: 40 });
  assert.equal(context.pvHoveredSlider, nextSlider);
  assert.deepEqual(Array.from(context.previewedX), ["first:120", "second:280", "second:200"]);
  context.update({ pointerType: "mouse", target: thirdSliderTarget, clientX: 260, clientY: 70 });
  context.update({ pointerType: "mouse", target: thirdSliderTarget, clientX: 160, clientY: 70 });
  assert.equal(context.pvHoveredSlider, thirdSlider);
  assert.deepEqual(Array.from(context.previewedX), [
    "first:120", "second:280", "second:200", "third:260", "third:160"
  ]);
  context.update({ pointerType: "mouse", clientX: 280, clientY: 79 });
  assert.equal(context.pvHoveredSlider, null);
  assert.equal(context.cleared, true);
});

test("candidate preview overlays update only after all animations settle", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const source = readFileSync(join(__dirname, "content.js"), "utf8");
  const extract = name => {
    const match = source.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}`));
    assert.ok(match, `${name} must remain available for candidate animation tracking`);
    return match[0];
  };
  let geometryReads = 0;
  const pieces = [
    { dataset: { lfsPvAnimationSourceSquare: "e1" }, animations: [{ playState: "running" }],
      getAnimations() { return this.animations; }, getBoundingClientRect() { geometryReads++; } },
    { dataset: { lfsPvAnimationSourceSquare: "h1" }, animations: [{ playState: "running" }],
      getAnimations() { return this.animations; }, getBoundingClientRect() { geometryReads++; } }
  ];
  const board = { isConnected: true, querySelectorAll: () => pieces };
  const frameCallbacks = [];
  const events = [];
  const context = vm.createContext({
    settings: { enabled: true, analysisEnabled: true, kingMovementFieldsEnabled: true },
    isAnalysisAutoDisabled: () => false,
    pvPreview: board,
    pvAnimationPositionFrame: 0,
    pvAnimationInProgress: false,
    document: { dispatchEvent: event => events.push(event) },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init.detail; } },
    requestAnimationFrame(callback) { frameCallbacks.push(callback); return frameCallbacks.length; }
  });
  vm.runInContext(`${extract("hasPvAnimationInProgress")}\n${extract("hasPvAnimationAnalysis")}\n${extract("schedulePvAnimationPositionTracking")}\nglobalThis.start = schedulePvAnimationPositionTracking;`, context);

  const runFrame = () => frameCallbacks.shift()();
  context.start();
  runFrame();
  runFrame();
  assert.equal(events.length, 0, "movement within the animation must not dispatch redraws");
  assert.equal(geometryReads, 0, "tracking does not read animated layout geometry");

  pieces[0].dataset.lfsPvAnimationSourceSquare = "";
  pieces[0].animations = [];
  runFrame();
  assert.equal(events.length, 0, "one finished piece must wait while another is still moving");
  pieces[1].dataset.lfsPvAnimationSourceSquare = "";
  pieces[1].animations = [];
  runFrame();
  assert.deepEqual(events.map(event => event.type), ["lfs-pv-animation-position"]);
  assert.equal(frameCallbacks.length, 0);
});

test("candidate previews draw configured piece paths across their variation", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  require("./move-preview-board.js");
  const boardLogic = globalThis.LichessMovePreviewBoard;
  const source = readFileSync(join(__dirname, "move-preview.js"), "utf8");
  const extract = name => {
    const match = source.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}`));
    assert.ok(match, `${name} must remain available for candidate variation paths`);
    return match[0];
  };
  const createdElements = [];
  const context = vm.createContext({
    boardLogic,
    settings: {
      enabled: true,
      userArrowWidthPercent: 6,
      userArrowOpacity: 60,
      userArrowDashed: true,
      pvPreviewDashed: true,
      userArrowDashLengthPercent: 10,
      userArrowDashGapPercent: 5,
      userArrowCornerRadiusPercent: 0,
      whitePieceColor: "#ffffff",
      blackPieceColor: "#000000"
    },
    svgNamespace: "http://www.w3.org/2000/svg",
    document: {
      createElementNS(namespace, name) {
        const element = {
          namespace,
          name,
          attributes: {},
          dataset: {},
          children: [],
          classes: [],
          classList: { add: value => element.classes.push(value) },
          setAttribute(key, value) { this.attributes[key] = String(value); },
          append(...nodes) { this.children.push(...nodes); }
        };
        createdElements.push(element);
        return element;
      }
    }
  });
  const helpers = ["createSvgElement", "getArrowAttributes", "screenSquare", "getPathPointsData",
    "updateArrowPath", "createPieceIds", "movePieceIds", "createVariationPathSvg"].map(extract).join("\n");
  vm.runInContext(`${helpers}\nglobalThis.create = createVariationPathSvg;`, context);

  const svg = context.create("7k/8/8/8/8/8/8/R6K w - - 0 1", ["a1a2", "h8g8", "a2a4"], false);
  assert.equal(svg.classes.includes("lfs-move-preview-paths"), true);
  const whitePath = svg.children.find(path => path.dataset.pieceColor === "w");
  const blackPath = svg.children.find(path => path.dataset.pieceColor === "b");
  assert.equal(whitePath.attributes.stroke, "#ffffff");
  assert.equal(whitePath.attributes["stroke-width"], "0.75");
  assert.equal(whitePath.attributes["stroke-opacity"], "0.6");
  assert.equal(whitePath.attributes["stroke-dasharray"], "1.25 0.625");
  assert.equal(whitePath.attributes.d, "M 6.25 93.75 L 6.25 81.25 L 6.25 56.25");
  assert.equal(blackPath.attributes.d, "M 93.75 6.25 L 81.25 6.25");
  context.settings.userArrowDashed = false;
  const dashedDespiteArrowPreference = context.create("7k/8/8/8/8/8/8/R6K w - - 0 1", ["a1a2"], false);
  assert.equal(dashedDespiteArrowPreference.children[0].attributes["stroke-dasharray"], "1.25 0.625");
  context.settings.pvPreviewDashed = false;
  const solidPreview = context.create("7k/8/8/8/8/8/8/R6K w - - 0 1", ["a1a2"], false);
  assert.equal(solidPreview.children[0].attributes["stroke-dasharray"], undefined);
  assert.equal(context.create("invalid", [], false), null);
  assert.ok(createdElements.length > 0);
});

test("candidate analysis skips identical source positions during piece animation", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const source = readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8");
  const extract = name => {
    const match = source.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}`));
    assert.ok(match, `${name} must remain available for candidate render stability`);
    return match[0];
  };
  const context = vm.createContext({ settingsRevision: 0 });
  vm.runInContext(`${extract("getPreviewAnimationState")}\n${extract("shouldSkipCandidateAnimationRender")}\nglobalThis.shouldSkip = shouldSkipCandidateAnimationRender;`, context);
  const piece = {
    dataset: { lfsPvAnimationSourceSquare: "e2" },
    getAnimations: () => [{ playState: "running" }]
  };
  const board = { id: "lfs-pv-preview", querySelectorAll: () => [piece] };
  const entry = { hoveredSquare: null };
  const parsed = { position: [["wK"]], selected: null, blackOrientation: false };
  assert.equal(context.shouldSkip(board, entry, parsed), false, "the first source state still renders");
  assert.equal(context.shouldSkip(board, entry, parsed), true, "repeated animation frames retain the existing overlays");
  parsed.position[0][0] = "bK";
  assert.equal(context.shouldSkip(board, entry, parsed), false, "a changed position must render");
  context.settingsRevision++;
  assert.equal(context.shouldSkip(board, entry, parsed), false, "changed settings must render");
  piece.getAnimations = () => [{ playState: "pending" }];
  assert.equal(context.shouldSkip(board, entry, parsed), true, "pending animations also retain the source overlays");
  piece.getAnimations = () => [];
  assert.equal(context.shouldSkip(board, entry, parsed), false, "the settled destination gets a final render");
});

test("candidate attack and defense analysis keeps animated pieces at their source square", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const source = readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8");
  const extract = name => {
    const match = source.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}`));
    assert.ok(match, `${name} must remain available for candidate position analysis`);
    return match[0];
  };
  const pieceSquareFunction = source.match(/function getPieceScreenSquare[\s\S]*?\n  \}/)?.[0];
  assert.ok(pieceSquareFunction, "getPieceScreenSquare must remain available for candidate position analysis");
  const context = vm.createContext({ globalThis: {} });
  vm.runInContext(`${extract("getPreviewAnimationState")}\n${pieceSquareFunction}\n${extract("logicalToScreen")}\nglobalThis.getPieceScreenSquare = getPieceScreenSquare;`, context);
  const piece = {
    dataset: { lfsPvAnimationSourceSquare: "e2", square: "f4" },
    getAnimations: () => [{ playState: "running" }]
  };
  const board = { id: "lfs-pv-preview" };
  const whiteSquare = context.getPieceScreenSquare(piece, board, false, {});
  const blackSquare = context.getPieceScreenSquare(piece, board, true, {});
  assert.deepEqual([whiteSquare.row, whiteSquare.col], [6, 4]);
  assert.deepEqual([blackSquare.row, blackSquare.col], [1, 3]);
});

test("puzzle rating maximum has a stable default and supported limits", () => {
  assert.equal(settings.normalize().puzzleRatingMaxPosition, 1);
  for (const [saved, expected] of [[0.2, 0.2], [0.65, 0.65], [1, 1], [0, 0.2], [1.5, 1], ["invalid", 1]]) {
    const normalized = settings.normalize({ puzzleRatingMaxPosition: saved });
    assert.equal(normalized.puzzleRatingMaxPosition, expected);
    assert.equal(settings.normalize(normalized).puzzleRatingMaxPosition, expected);
  }
});

test("frequency slider time display and automatic Zen are opt-in", () => {
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  assert.equal(settings.normalize().showPuzzleRatingInterval, false);
  assert.equal(settings.normalize({ showPuzzleRatingInterval: false }).showPuzzleRatingInterval, false);
  assert.equal(settings.normalize({ showPuzzleRatingInterval: true }).showPuzzleRatingInterval, true);
  assert.equal(settings.normalize().autoZenOnSessionStart, false);
  assert.equal(settings.normalize({ autoZenOnSessionStart: false }).autoZenOnSessionStart, false);
  for (const file of ["options.html", "popup.html"]) {
    const html = readFileSync(join(__dirname, file), "utf8");
    assert.match(html, /type="checkbox"[^>]*data-setting="showPuzzleRatingInterval"/);
    assert.match(html, /Zeit beim Häufigkeitsslider anzeigen/);
    assert.match(html, /type="checkbox"[^>]*data-setting="autoZenOnSessionStart"/);
    assert.match(html, /Zenmodus bei Spiel- oder Rätselstart aktivieren/);
  }
});

test("auto zen activates once per game or puzzle route", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const source = readFileSync(join(__dirname, "content.js"), "utf8");
  const helper = source.match(/function autoEnableZenForSession\(board\) \{[\s\S]*?\n  \}/)?.[0];
  assert.ok(helper, "automatic Zen startup must be implemented");
  const calls = [];
  const context = vm.createContext({
    location: { pathname: "/game-one" },
    zenModePreferences: {},
    activeZenMode: null,
    autoZenPath: "/game-one",
    autoZenPageKey: null,
    zenBoard: {},
    settings: { enabled: true, autoZenOnSessionStart: true },
    restorePlaylistZenMode: false,
    restoreZenRound: false,
    setZenMode: enabled => calls.push(enabled),
  });
  vm.runInContext(`${helper}\nglobalThis.runAutoZen = autoEnableZenForSession;`, context);
  const board = type => ({ closest: selector => selector === ".round__app, .bot-game"
    ? type === "game" ? {} : null
    : selector === ".puzzle" && type === "puzzle" ? {} : null });

  context.runAutoZen(board("game"));
  context.runAutoZen(board("game"));
  assert.deepEqual(calls, [true], "same game route must not re-enable Zen after manual toggle");
  context.location.pathname = "/game-two";
  context.runAutoZen(board("game"));
  context.location.pathname = "/training/puzzle-one";
  context.runAutoZen(board("puzzle"));
  assert.deepEqual(calls, [true, true, true]);

  context.location.pathname = "/training/cMldo";
  context.zenBoard = null;
  context.runAutoZen(board("none"));
  assert.deepEqual(calls, [true, true, true], "must wait until the puzzle board is ready");
  context.zenBoard = {};
  context.runAutoZen(board("none"));
  assert.deepEqual(calls, [true, true, true, true]);

  context.restorePlaylistZenMode = true;
  context.location.pathname = "/training/puzzle-two";
  context.runAutoZen(board("puzzle"));
  assert.deepEqual(calls, [true, true, true, true], "playlist Zen restoration should not be overridden");
  context.restorePlaylistZenMode = false;
  context.location.pathname = "/";
  const localBoard = mode => ({ closest: selector => selector === "[data-lfs-local-mode]" ? { getAttribute: () => mode } : null });
  context.zenModePreferences = { "self-play:standard": false, "maia:standard": true };
  context.runAutoZen(localBoard("self-play:standard"));
  context.settings.autoZenOnSessionStart = false;
  context.runAutoZen(localBoard("maia:standard"));
  context.runAutoZen(localBoard("self-play:standard"));
  assert.deepEqual(calls.slice(-3), [false, true, false]);

});

test("Zen restores both manual choices per mode after reopening, ignoring automatic exits", () => {
  const vm = require("node:vm");
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "content.js"), "utf8");
  const functions = ["autoEnableZenForSession", "setZenMode"].map(name => {
    const start = source.indexOf("  function " + name + "(");
    return source.slice(start, source.indexOf("\n  }", start) + 4);
  }).join("\n");
  let stored = {};
  const noop = () => {};
  function open(mode, autoZen) {
    const attributes = {};
    const context = vm.createContext({
      settings: { enabled: true, autoZenOnSessionStart: autoZen }, zenBoard: {},
      autoZenPath: "", autoZenPageKey: null, activeZenMode: null, zenModePreferences: { ...stored },
      restoreZenRound: false, restorePlaylistZenMode: false,
      chrome: { storage: { local: { set: value => { stored = { ...value.lfsZenByMode }; } } } },
      zenToggle: { setAttribute: (name, value) => { attributes[name] = value; } },
      document: { documentElement: { toggleAttribute: noop, removeAttribute: noop } },
      syncBoardSizeCap: noop, persistBoardSizeCap: noop, centerZenBoard: noop, clearZenOffset: noop,
      syncBoardAnchoredElements: noop, syncNormalRoundLayout: noop, scheduleZenClockUpdate: noop,
    });
    vm.runInContext(functions, context);
    context.autoEnableZenForSession({ closest: () => ({ getAttribute: () => mode }) });
    return { pressed: attributes["aria-pressed"], set: context.setZenMode };
  }
  open("self-play:standard", false).set(true, true);
  open("self-play:standard", false).set(false);
  open("maia:standard", true).set(false, true);
  assert.equal(open("self-play:standard", false).pressed, "true");
  assert.equal(open("maia:standard", true).pressed, "false");
  assert.equal(open("lc0:chess960", true).pressed, "true");
});

test("user arrow settings use stable defaults and supported limits", () => {
  const defaults = settings.normalize();
  assert.equal(defaults.userArrowMode, "rightClickPreview");
  assert.equal(defaults.userArrowWidthPercent, 4);
  assert.equal(defaults.userArrowOpacity, 40);
  assert.equal(defaults.userArrowCornerRadiusPercent, 60);
  assert.equal(defaults.routeColorVariationPercent, 18);
  assert.equal(defaults.previewSnapshotWidthPx, 96);
  assert.equal(defaults.zenPreviewShiftPercent, 30);
  assert.deepEqual(defaults.zenPreviewSlideCurve, [.36, 0, .64, -90]);
  assert.deepEqual(settings.normalize({ zenPreviewSlideCurve: [.8, 20, .2, -140] }).zenPreviewSlideCurve, [.8, 0, .8, -90]);
  assert.deepEqual(settings.normalize({ zenPreviewSlideCurve: [NaN] }).zenPreviewSlideCurve, defaults.zenPreviewSlideCurve);
  assert.equal(defaults.userArrowDashLengthPercent, 6);
  assert.equal(defaults.userArrowDashGapPercent, 11);
  assert.equal(defaults.userArrowDashed, true);
  for (const mode of ["normal", "rightClickPreview"]) {
    assert.equal(settings.normalize({ userArrowMode: mode }).userArrowMode, mode);
  }
  assert.equal(settings.normalize({ userArrowMode: "unsupported" }).userArrowMode, "rightClickPreview");
  for (const [key, entries] of Object.entries({
    userArrowWidthPercent: [[0.5, 0.5], [12, 12], [25, 20], [-1, 0.5], ["invalid", 4]],
    userArrowOpacity: [[0, 0], [45, 45], [120, 100], [-1, 0], ["invalid", 40]],
    routeColorVariationPercent: [[0, 0], [45, 45], [-5, 0], [120, 100], ["invalid", 18]],
    zenPreviewSlideMs: [[-1, 0], [430, 430], [1500, 1000], ["invalid", 360]],
    zenPreviewFadeMs: [[-1, 0], [650, 650], [3000, 2000], ["invalid", 500]],
    zenPreviewShiftPercent: [[-5, 0], [0, 0], [37, 37], [100, 100], [140, 100], ["invalid", 30]],
    previewSnapshotWidthPx: [[32, 64], [96, 96], [109, 112], [224, 192], ["invalid", 96]],
    userArrowCornerRadiusPercent: [[0, 0], [25, 25], [100, 100], [-1, 0], [120, 100], ["invalid", 60]],
    userArrowDashLengthPercent: [[1, 1], [50, 50], [120, 100], [0, 1], ["invalid", 6]],
    userArrowDashGapPercent: [[0, 0], [30, 30], [120, 100], [-1, 0], ["invalid", 11]]
  })) {
    for (const [saved, expected] of entries) {
      const normalized = settings.normalize({ [key]: saved });
      assert.equal(normalized[key], expected, `${key}=${saved}`);
      assert.equal(settings.normalize(normalized)[key], expected, `${key} normalization is stable`);
    }
  }
  assert.equal(settings.normalize({ userArrowDashed: 0 }).userArrowDashed, false);
  assert.equal(settings.normalize({ userArrowDashed: 1 }).userArrowDashed, true);
});

test("move preview board mix defaults to gray at 7 percent and exposes both controls", () => {
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  assert.equal(settings.normalize().movePreviewMixPercent, 7);
  assert.equal(settings.normalize().movePreviewMixColor, "oklch(0.7882741408 0 302.2)");
  for (const [saved, expected] of [[0, 0], [20, 20], [100, 100], [-1, 0], [120, 100], ["invalid", 7]]) {
    assert.equal(settings.normalize({ movePreviewMixPercent: saved }).movePreviewMixPercent, expected);
  }
  for (const file of ["options.html", "popup.html"]) {
    const html = readFileSync(join(__dirname, file), "utf8");
    assert.match(html, /<input[^>]*type="range"[^>]*data-setting="movePreviewMixPercent"/);
    assert.match(html, /<input[^>]*type="range"[^>]*data-setting="routeColorVariationPercent"/);
    assert.match(html, /<output data-value-for="routeColorVariationPercent"/);
    assert.match(html, /<input[^>]*type="range" min="64" max="192" step="8" data-setting="previewSnapshotWidthPx"/);
    assert.match(html, /<output data-value-for="previewSnapshotWidthPx"/);
    assert.match(html, /<input[^>]*type="range" min="0" max="100" step="1" data-setting="zenPreviewShiftPercent"/);
    assert.match(html, /<output data-value-for="zenPreviewShiftPercent"/);
    assert.match(html, /data-bezier-editor="zenPreviewSlideCurve" data-bounded-progress data-slide-preview/);
    for (const key of ["zenPreviewSlideMs", "zenPreviewFadeMs"]) {
      assert.match(html, new RegExp(`<input[^>]*type="range"[^>]*data-setting="${key}"`));
      assert.ok(html.includes(`<output data-value-for="${key}"`));
    }
    assert.match(html, /<input[^>]*type="color"[^>]*data-setting="movePreviewMixColor"/);
  }
});

test("empty move-field radius has a stable default and supported limits", () => {
  assert.equal(settings.normalize().threatMoveFieldRadius, 0.3);
  for (const [saved, expected] of [[0.1, 0.1], [0.48, 0.48], [0.7, 0.7], [-1, 0.1], [1, 0.7], ["invalid", 0.3]]) {
    const normalized = settings.normalize({ threatMoveFieldRadius: saved });
    assert.equal(normalized.threatMoveFieldRadius, expected);
    assert.equal(settings.normalize(normalized).threatMoveFieldRadius, expected);
  }
});

test("defense highlight settings have stable defaults and clamp saved values", () => {
  const defaults = settings.normalize();
  assert.equal(defaults.defenseHighlightEnabled, true);
  assert.equal(defaults.attackHighlightEnabled, true);
  assert.equal(defaults.highlightCascadesEnabled, true);
  assert.equal(defaults.highlightCascadeLinesEnabled, true);
  assert.equal(defaults.highlightCascadeLinesHoldEnabled, true);
  assert.equal(defaults.highlightCascadeReverseEnabled, false);
  assert.equal(defaults.defenseHighlightDepth, 3);
  assert.equal(defaults.defenseHighlightWaveIntervalMs, 210);
  assert.equal(defaults.defenseHighlightDurationMs, 700);
  assert.equal(defaults.defenseHighlightWaveDecayPercent, 20);
  assert.equal(defaults.defenseHighlightWhiteMixPercent, 30);
  assert.equal(defaults.defensePreviewThresholdMs, 0);
  assert.equal(defaults.defenseHighlightLineWidthPercent, 4.5);
  assert.equal(defaults.defenseHighlightLineLengthPercent, 69);
  assert.equal(defaults.defenseHighlightLineBlurPercent, 40);
  assert.equal(settings.normalize({ highlightLineDurationMs: 1600 }).highlightLineDurationMs, undefined);
  assert.equal(settings.normalize({ highlightLineArrivalLeadPercent: 45 }).highlightLineArrivalLeadPercent, undefined);
  assert.equal(defaults.highlightLineOpacityPercent, 50);
  assert.equal(defaults.highlightLineDecayPercent, 7);
  assert.equal(defaults.highlightLineHoldStartOpacityPercent, 70);
  assert.equal(defaults.defenseHighlightLineMaskBlurPx, 1);
  assert.equal(settings.normalize({ highlightLineEaseInPercent: 100 }).highlightLineEaseInPercent, undefined);
  assert.equal(settings.normalize({ highlightLineEaseOutPercent: 100 }).highlightLineEaseOutPercent, undefined);
  assert.equal(settings.normalize({ defenseHighlightWaveDecayPercent: 35 }).highlightLineDecayPercent, 35);
  const normalized = settings.normalize({
    defenseHighlightEnabled: true,
    attackHighlightEnabled: false,
    highlightCascadesEnabled: false,
    highlightCascadeLinesEnabled: false,
    highlightCascadeLinesHoldEnabled: "true",
    defenseHighlightDepth: 20,
    defenseHighlightWaveIntervalMs: -5,
    defenseHighlightDurationMs: 2050,
    defenseHighlightWaveDecayPercent: 90,
    defenseHighlightWhiteMixPercent: 120,
    defensePreviewThresholdMs: "invalid",
    defenseHighlightLineWidthPercent: -5,
    defenseHighlightLineLengthPercent: 120,
    defenseHighlightLineBlurPercent: "invalid",
    highlightLineOpacityPercent: -10,
    highlightLineDecayPercent: 70,
    highlightLineHoldStartOpacityPercent: 150,
    defenseHighlightLineMaskBlurPx: 12.38,
    highlightLineEaseInPercent: 150,
    highlightLineEaseOutPercent: -5
  });
  assert.equal(normalized.defenseHighlightEnabled, true);
  assert.equal(normalized.attackHighlightEnabled, false);
  assert.equal(normalized.highlightCascadesEnabled, false);
  assert.equal(normalized.highlightCascadeLinesEnabled, false);
  assert.equal(normalized.highlightCascadeLinesHoldEnabled, true);
  assert.equal(normalized.defenseHighlightDepth, 6);
  assert.equal(normalized.defenseHighlightWaveIntervalMs, 0);
  assert.equal(normalized.defenseHighlightDurationMs, 2000);
  assert.equal(normalized.defenseHighlightWaveDecayPercent, 50);
  assert.equal(normalized.defenseHighlightWhiteMixPercent, 100);
  assert.equal(normalized.defensePreviewThresholdMs, 0);
  assert.equal(normalized.defenseHighlightLineWidthPercent, 0.2);
  assert.equal(normalized.defenseHighlightLineLengthPercent, 100);
  assert.equal(normalized.defenseHighlightLineBlurPercent, 40);
  assert.equal(normalized.highlightLineOpacityPercent, 0);
  assert.equal(normalized.highlightLineDecayPercent, 50);
  assert.equal(normalized.highlightLineHoldStartOpacityPercent, 100);
  assert.equal(normalized.defenseHighlightLineMaskBlurPx, 10);
  assert.equal(normalized.highlightLineEaseInPercent, undefined);
  assert.equal(normalized.highlightLineEaseOutPercent, undefined);
});

test("highlight pulses remain continuous with zero wave spacing and reuse static SVG attributes", () => {
  const animation = globalThis.LichessHighlightLinePreview;
  const options = settings.normalize({ defenseHighlightWaveIntervalMs: 0, highlightCascadeLinesHoldEnabled: false });
  const startedAt = 1000;
  const pulseStart = startedAt;
  for (const duration of [200, 520, 1600]) {
    const values = { ...options, defenseHighlightDurationMs: duration };
    let previousProgress = 0;
    for (let elapsed = 0; elapsed <= duration; elapsed++) {
      const state = animation.getLineMotion(values, 1, startedAt, pulseStart + elapsed);
      assert.ok(Number.isFinite(state.progress) && Number.isFinite(state.opacity));
      assert.ok(state.progress >= previousProgress && state.progress <= 1);
      assert.ok(state.opacity >= 0 && state.opacity <= 1);
      previousProgress = state.progress;
    }
    assert.equal(animation.getLineMotion(values, 1, startedAt, pulseStart).opacity, 0);
    assert.equal(animation.getLineMotion(values, 1, startedAt, pulseStart + duration).opacity, 0);
    assert.ok(animation.getLineMotion(values, 1, startedAt, pulseStart + duration / 2).opacity > 0);
  }
  const writes = [];
  const element = () => ({ attributes: {}, setAttribute(key, value) { this.attributes[key] = value; writes.push(key); } });
  for (const length of [1, 70, 100]) {
    const values = { ...options, defenseHighlightLineLengthPercent: length };
    const line = { path: element(), gradient: element(), stops: Array.from({ length: 9 }, element),
      length: 5, fromX: 1, fromY: 2, toX: 4, toY: 6, color: "red" };
    animation.updateLine(line, { progress: 0, opacity: 0 }, values, 0.01);
    assert.equal(Number(line.path.attributes["stroke-dashoffset"]), 0);
    const [dash, gap] = line.path.attributes["stroke-dasharray"].split(" ").map(Number);
    assert.equal(dash, 0);
    assert.ok(gap > line.length);
    animation.updateLine(line, { progress: 0.4, opacity: 0.6 }, values, 0.01);
    writes.length = 0;
    animation.updateLine(line, { progress: 0.5, opacity: 0.8 }, values, 0.01);
    assert.deepEqual(writes, [
      "gradientTransform",
      ...(length === 1 ? [] : ["stroke-dasharray"]),
      ...(length === 1 ? ["stroke-dashoffset"] : []),
      "stroke-opacity"
    ]);
    assert.ok(Math.abs(Number(line.path.attributes["stroke-dasharray"].split(" ")[0]) - Math.min(2.5, 5 * length / 100)) < 1e-12);
    animation.updateLine(line, { progress: 1, opacity: 0 }, values, 0.01);
    assert.equal(line.path.attributes["stroke-dasharray"], length === 100 ? "none" : `${5 * length / 100} 6`);
    assert.ok(Math.abs(Number(line.path.attributes["stroke-dashoffset"]) + 5 - 5 * length / 100) < 1e-12);
    animation.updateLine(line, { progress: 0.5, opacity: 0.8, shrinking: true }, values, 0.01);
    assert.equal(Number(line.path.attributes["stroke-dashoffset"]), -2.5);
    const matrix = line.gradient.attributes.gradientTransform.slice(7, -1).split(" ").map(Number);
    assert.ok(Math.abs(matrix[0] + matrix[4] - 4) < 1e-12);
    assert.ok(Math.abs(matrix[1] + matrix[5] - 6) < 1e-12);
    animation.updateLine(line, { progress: 0.5, opacity: 0.8 }, { ...values, defenseHighlightLineBlurPercent: 0 }, 0.01);
    assert.ok(line.stops.every(stop => stop.attributes["stop-opacity"] === "1"));
  }
});

test("non-held pulses animate in the destination wave and finish without holding", () => {
  const animation = globalThis.LichessHighlightLinePreview;
  const options = settings.normalize({ highlightCascadeLinesHoldEnabled: false });
  const startedAt = 1000;
  for (const duration of [100, 700, 2000]) {
    const values = { ...options, defenseHighlightDurationMs: duration };
    const travelDuration = duration;
    const pulseStart = startedAt + values.defenseHighlightWaveIntervalMs;
    assert.equal(animation.getLineMotion(values, 1, startedAt, pulseStart).progress, 0);
    const firstFrame = animation.getLineMotion(values, 1, startedAt, pulseStart + 16);
    assert.ok(firstFrame.opacity > 0, "the first rendered frame already shows the pulse");
    assert.ok(firstFrame.progress > 0);
    for (let elapsed = 0; elapsed < travelDuration; elapsed++) {
      const state = animation.getLineMotion(values, 1, startedAt, pulseStart + elapsed);
      const progress = elapsed / travelDuration;
      const opacity = animation.getHighlightMix(progress, 1, values.highlightLineOpacityPercent, values.highlightLineDecayPercent);
      assert.ok(Math.abs(state.progress - progress) < 1e-12);
      assert.ok(Math.abs(state.opacity - opacity) < 1e-12);
      assert.equal(state.finished, false);
    }
    const arrived = animation.getLineMotion(values, 1, startedAt, pulseStart + travelDuration);
    assert.deepEqual({ ...arrived }, { progress: 1, opacity: 0, finished: true });
  }
  const holding = settings.normalize({ highlightCascadeLinesHoldEnabled: true,
    highlightLineOpacityPercent: 20, highlightLineDecayPercent: 0 });
  const heldOpacity = animation.getHighlightMix(0.5, 1, holding.highlightLineOpacityPercent, holding.highlightLineDecayPercent);
  const nearlyComplete = animation.getLineMotion(holding, 1, startedAt,
    startedAt + holding.defenseHighlightWaveIntervalMs + holding.defenseHighlightDurationMs * 0.999);
  assert.equal(nearlyComplete.progress, 1);
  assert.ok(Math.abs(nearlyComplete.opacity - heldOpacity) < 0.001);
  assert.deepEqual({ ...animation.getLineMotion(holding, 1, startedAt,
    startedAt + holding.defenseHighlightWaveIntervalMs + holding.defenseHighlightDurationMs) },
    { progress: 1, opacity: heldOpacity, finished: true, holding: true });
});

test("held lines align with destination highlights while pulses retain their configured duration", () => {
  const animation = globalThis.LichessHighlightLinePreview;
  for (const hold of [false, true]) {
    for (const interval of [0, 210, 1000]) {
      for (const duration of [100, 700, 2000]) {
        const options = settings.normalize({ highlightCascadeLinesHoldEnabled: hold,
          defenseHighlightWaveIntervalMs: interval, defenseHighlightDurationMs: duration,
          highlightLineOpacityPercent: 20, highlightLineDecayPercent: 0 });
        for (let depth = 1; depth <= 6; depth++) {
          const arrival = 1000 + depth * interval;
          const start = hold ? arrival - interval : arrival;
          const lineEnd = hold ? arrival + duration : start + duration;
          if (!hold) {
            assert.ok(animation.getLineMotion(options, depth, 1000, lineEnd - 1).progress < 1);
          }
          const arrived = animation.getLineMotion(options, depth, 1000, lineEnd);
          assert.equal(arrived.progress, 1);
          assert.equal(arrived.finished, true);
          if (hold) {
            const fading = animation.getLineMotion(options, depth, 1000, arrival + duration * 0.75);
            assert.ok(fading.opacity > animation.getHighlightMix(0.5, depth, options.highlightLineOpacityPercent, options.highlightLineDecayPercent));
          } else assert.equal(arrived.opacity, 0);
        }
      }
    }
  }
});

test("non-held pulses follow the highlight and are never briefly held", () => {
  const animation = globalThis.LichessHighlightLinePreview;
  const element = () => ({ attributes: {}, setAttribute(key, value) { this.attributes[key] = value; } });
  for (const duration of [100, 700, 2000]) {
    for (const interval of [0, 210, 1000]) {
      for (const opacityPercent of [0, 20, 100]) {
        const options = settings.normalize({ highlightCascadeLinesHoldEnabled: false,
          highlightLineOpacityPercent: opacityPercent,
          defenseHighlightDurationMs: duration, defenseHighlightWaveIntervalMs: interval });
        for (const depth of [1, 2, 3]) {
          const line = { path: element(), gradient: element(), stops: Array.from({ length: 10 }, element),
            length: 5, fromX: 1, fromY: 2, toX: 4, toY: 6, color: "red" };
          const start = depth * interval;
          const travelDuration = duration;
          const fadeEnd = travelDuration;
          for (let elapsed = 0; elapsed <= interval + duration + 16; elapsed++) {
            const state = animation.getLineMotion(options, depth, 0, start + elapsed);
            animation.updateLine(line, state, options, 0.01);
            const opacity = Number(line.path.attributes["stroke-opacity"]);
            if (elapsed >= fadeEnd) {
              assert.equal(opacity, 0);
              assert.equal(state.finished, true);
              assert.equal(line.path.attributes.visibility, "hidden");
              continue;
            }
            const progress = Math.min(1, elapsed / travelDuration);
            const expectedOpacity = animation.getHighlightMix(progress, depth,
              options.highlightLineOpacityPercent, options.highlightLineDecayPercent);
            assert.ok(Math.abs(opacity - expectedOpacity) < 1e-12);
            assert.notEqual(state.holding, true);
            assert.notEqual(line.path.attributes["stroke-dasharray"], "none", "a short pulse must not become a temporarily held full line");
            assert.equal(line.path.attributes.visibility, opacity > 0 ? "visible" : "hidden");
          }
        }
      }
    }
  }
});

test("held lines use the configured initial opacity and fade to the final opacity with the target highlight", () => {
  const animation = globalThis.LichessHighlightLinePreview;
  const element = () => ({ attributes: {}, setAttribute(key, value) { this.attributes[key] = value; } });
  for (const length of [1, 10, 70, 100]) {
    for (const interval of [0, 210, 1000]) {
      for (const startOpacity of [0, 40, 80, 100]) {
        const options = settings.normalize({ highlightCascadeLinesHoldEnabled: true,
          highlightLineOpacityPercent: 25, highlightLineHoldStartOpacityPercent: startOpacity,
          defenseHighlightLineLengthPercent: length, defenseHighlightWaveIntervalMs: interval });
        const line = { path: element(), gradient: element(), stops: Array.from({ length: 10 }, element),
          length: 100, fromX: 0, fromY: 0, toX: 100, toY: 0, color: "red" };
        const finalOpacity = animation.getHighlightMix(0.5, 1, options.highlightLineOpacityPercent, options.highlightLineDecayPercent);
        for (let timestamp = 0; timestamp <= interval + options.defenseHighlightDurationMs + 16; timestamp++) {
          const state = animation.getLineMotion(options, 1, 0, timestamp);
          animation.updateLine(line, state, options);
          const span = Math.min(1, interval > 0 ? timestamp / interval : 1) * line.length;
          assert.equal(line.path.attributes["stroke-dasharray"], span >= line.length ? "none" : `${span} 101`,
            `length=${length}, interval=${interval}, timestamp=${timestamp}, progress=${state.progress}`);
          assert.equal(Number(line.path.attributes["stroke-dashoffset"]), 0);
          const targetPhase = (timestamp - interval) / options.defenseHighlightDurationMs;
          const fadeProgress = Math.max(0, Math.min(1, (targetPhase - 0.5) * 2));
          const fadeMix = fadeProgress * fadeProgress * (3 - 2 * fadeProgress);
          const initialOpacity = startOpacity / 100;
          const expectedOpacity = initialOpacity + (finalOpacity - initialOpacity) * fadeMix;
          assert.ok(Math.abs(state.opacity - expectedOpacity) < 1e-12);
          assert.equal(state.holding, true);
        }
      }
    }
  }
});

test("mask blur setting keeps pixel precision and clamps to its supported range", () => {
  assert.equal(settings.normalize({ defenseHighlightLineMaskBlurPx: 2.34 }).defenseHighlightLineMaskBlurPx, 2.3);
  assert.equal(settings.normalize({ defenseHighlightLineMaskBlurPx: -1 }).defenseHighlightLineMaskBlurPx, 0);
  assert.equal(settings.normalize({ defenseHighlightLineMaskBlurPx: "invalid" }).defenseHighlightLineMaskBlurPx, 1);
});

test("line length limits only the travelling pulse, width changes its stroke and edges change its fade span", () => {
  const animation = globalThis.LichessHighlightLinePreview;
  const element = () => ({ attributes: {}, setAttribute(key, value) { this.attributes[key] = value; } });
  const line = { path: element(), gradient: element(), stops: Array.from({ length: 10 }, element),
    length: 100, fromX: 0, fromY: 0, toX: 100, toY: 0, color: "red" };
  const values = settings.normalize({ defenseHighlightLineWidthPercent: 0.5, defenseHighlightLineLengthPercent: 10, defenseHighlightLineBlurPercent: 5 });
  animation.updateLine(line, { progress: 0.5, opacity: 0.8 }, values);
  assert.equal(line.path.attributes["stroke-dasharray"], "10 101");
  assert.equal(Number(line.path.attributes["stroke-dashoffset"]), -40);
  assert.equal(Number(line.path.attributes["stroke-width"]), 0.5);
  assert.equal(Number(line.stops[4].attributes.offset), 0.05);
  animation.updateLine(line, { progress: 0.5, opacity: 0.8 }, { ...values,
    defenseHighlightLineLengthPercent: 90, defenseHighlightLineWidthPercent: 8, defenseHighlightLineBlurPercent: 50 });
  assert.equal(line.path.attributes["stroke-dasharray"], "50 101");
  assert.equal(Number(line.path.attributes["stroke-dashoffset"]), 0);
  assert.equal(Number(line.path.attributes["stroke-width"]), 8);
  assert.equal(Number(line.stops[4].attributes.offset), 0.5);
  animation.updateLine(line, { progress: 1, opacity: 0.2, holding: true }, values);
  assert.equal(line.path.attributes["stroke-dasharray"], "none", "a held line must remain full length even with a short pulse");
  assert.equal(Number(line.path.attributes["stroke-dashoffset"]), 0);
});

test("line timing and brightness stay synchronized with each highlight wave", () => {
  const animation = globalThis.LichessHighlightLinePreview;
  for (const duration of [100, 700, 2000]) {
    for (const interval of [0, 210, 1000]) {
      const options = settings.normalize({ highlightCascadeLinesHoldEnabled: false, defenseHighlightDurationMs: duration, defenseHighlightWaveIntervalMs: interval });
      for (let depth = 1; depth <= 6; depth++) {
        const start = 1000 + depth * interval;
        assert.equal(animation.getLineMotion(options, depth, 1000, start - 1).opacity, 0);
        const end = start + duration;
        for (const phase of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 0.99]) {
          const timestamp = start + phase * duration;
          const line = animation.getLineMotion(options, depth, 1000, timestamp);
          const expectedProgress = Math.min(1, (timestamp - start) / duration);
          assert.ok(Math.abs(line.opacity - animation.getHighlightMix(expectedProgress, depth,
            options.highlightLineOpacityPercent, options.highlightLineDecayPercent)) < 1e-12);
          assert.ok(Math.abs(line.progress - expectedProgress) < 1e-12);
        }
        assert.equal(animation.getLineMotion(options, depth, 1000, end - 1).finished, false);
        assert.equal(animation.getLineMotion(options, depth, 1000, end).finished, true);
      }
    }
  }
});

test("board preview updates do not trigger round layout and synthetic scroll feedback", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  let observer;
  let zenMode = false;
  const calls = [];
  const context = vm.createContext({
    LichessSettings: settings,
    window: { addEventListener() {}, postMessage() {} },
    location: { origin: "https://lichess.org" },
    document: { addEventListener() {}, documentElement: { hasAttribute: () => zenMode } },
    chrome: {
      runtime: { onMessage: { addListener() {} } },
      storage: { local: { get() {} }, onChanged: { addListener() {} } }
    },
    Node: { ELEMENT_NODE: 1 },
    MutationObserver: class {
      constructor(callback) { observer = callback; }
      observe() {}
    },
    recordLayout: name => calls.push(name)
  });
  const source = readFileSync(join(__dirname, "content.js"), "utf8");
  vm.runInContext(source.replace("  new MutationObserver(records => {", `
    syncBoardLayout = () => recordLayout("board");
    syncNormalRoundLayout = () => recordLayout("round");
    scheduleZenCenter = () => recordLayout("zen");
    schedulePvPreviewSync = () => recordLayout("pv");
    scheduleZenClockUpdate = () => recordLayout("clock");
    new MutationObserver(records => {`), context);
  const node = { nodeType: 1, matches: () => false, querySelector: () => null, querySelectorAll: () => [], closest: () => null };
  for (zenMode of [false, true]) {
    const board = { ...node, closest: selector => selector === "cg-board" || selector.includes("main") ? board : null };
    const overlay = { ...node, closest: selector => selector === "cg-board" || selector.includes("main") ? board : null };
    for (const target of [board, overlay]) {
      observer([{ type: "childList", target, addedNodes: [node], removedNodes: [] }]);
      assert.deepEqual(calls, [], "board overlays and piece changes must not reset hover anticipation via layout updates");
    }
    const moves = {
      ...node,
      parentElement: { matches: selector => selector === ".round__app" },
      closest: selector => selector.includes("data-lfs-normal-moves") ? moves
        : selector.includes(".round__app") ? roundApp : null
    };
    observer([{ type: "childList", target: moves, addedNodes: [node], removedNodes: [] }]);
    assert.deepEqual(calls, [], "playback move-list changes must not trigger full round layout measurements");
    const round = { ...node, closest: selector => selector.includes("main") ? round : null };
    observer([{ type: "childList", target: round, addedNodes: [node], removedNodes: [] }]);
    assert.deepEqual(calls, ["board", zenMode ? "zen" : "round", "clock"], "real surrounding layout changes must still be handled");
    calls.length = 0;
    const roundApp = {
      ...node,
      matches: selector => selector.includes(".round__app"),
      closest: selector => selector.includes(".round__app") ? roundApp : null
    };
    const moveRow = {
      ...node,
      parentElement: { matches: () => false },
      closest: selector => selector.includes(".round__app") ? roundApp : null
    };
    observer([{ type: "attributes", attributeName: "class", target: moveRow, addedNodes: [], removedNodes: [] }]);
    assert.deepEqual(calls, [], "playback row class changes must not repeatedly recalculate the surrounding layout");
    observer([{ type: "attributes", attributeName: "class", target: moves, addedNodes: [], removedNodes: [] }]);
    assert.deepEqual(calls, [], "move panel class changes must not reset the replay layout");
    observer([{ type: "attributes", attributeName: "class", target: roundApp, addedNodes: [], removedNodes: [] }]);
    assert.deepEqual(calls, ["board", zenMode ? "zen" : "round", "clock"], "changes to the round layout itself must still be handled");
    calls.length = 0;
    const clock = { ...node, textContent: "1:00", closest: selector => selector.includes(".rclock") ? clock : null };
    observer([{ type: "characterData", target: clock, addedNodes: [], removedNodes: [] }]);
    assert.deepEqual(calls, ["clock"], "clock changes must refresh the lines in both display modes");
    calls.length = 0;
  }
});

test("normal round panel alignment does not chase a transitioning offset", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const source = readFileSync(join(__dirname, "content.js"), "utf8");
  const syncFunction = source.match(/  function syncNormalRoundLayout\(waitForReflow = false\) \{[\s\S]*?\n  \}/)?.[0];
  assert.ok(syncFunction, "the normal round layout sync must remain available for regression coverage");

  const frames = new Map();
  let nextFrame = 0;
  let boardTop = 100;
  let boardHeight = 400;
  let displayedOffset = 0;
  let targetOffset = 0;
  let scrollEvents = 0;
  let clearCalls = 0;
  let gameAction = ".resign";
  const sideProperties = new Map();
  const appProperties = new Map();
  const attributes = () => new Set();
  const side = {
    style: {
      getPropertyValue: name => sideProperties.get(name) ?? "",
      setProperty(name, value) {
        sideProperties.set(name, value);
        targetOffset = Number.parseFloat(value);
      }
    },
    setAttribute(name) { this.attributes.add(name); },
    removeAttribute(name) { this.attributes.delete(name); },
    attributes: attributes(),
    getBoundingClientRect: () => ({ left: 0, right: 90, top: displayedOffset, width: 90, height: 200 })
  };
  const table = { setAttribute() {}, removeAttribute() {} };
  const round = { querySelector: () => side };
  const app = {
    children: [],
    style: {
      setProperty(name, value) { appProperties.set(name, value); },
      removeProperty(name) { appProperties.delete(name); }
    },
    closest: () => round,
    querySelector: selector => selector === ".round__app__table" ? table : gameAction ? {} : null,
    setAttribute(name) { this.attributes.add(name); },
    removeAttribute(name) { this.attributes.delete(name); },
    attributes: attributes(),
    getBoundingClientRect: () => ({ right: 600 })
  };
  const board = {
    closest: selector => selector === ".round__app" ? app : null,
    getBoundingClientRect: () => ({ left: 100, top: boardTop, right: 500, width: 400, height: boardHeight })
  };
  const context = vm.createContext({
    document: {
      documentElement: { hasAttribute: () => false },
      querySelector: selector => {
        assert.match(selector, /:not\(\.lfs-maia-game-page\)/, "the normal round fit must not target local Maia games");
        return board;
      },
      dispatchEvent: event => { if (event.type === "scroll") scrollEvents++; }
    },
    Event: class { constructor(type) { this.type = type; } },
    getComputedStyle: element => element === side
      ? { translate: `0px ${displayedOffset}px` }
      : { paddingTop: "0px", paddingBottom: "0px", gridArea: "" },
    requestAnimationFrame(callback) { frames.set(++nextFrame, callback); return nextFrame; },
    cancelAnimationFrame(id) { frames.delete(id); },
    clearNormalRoundLayout() { clearCalls++; },
    schedulePvPreviewSync() {},
    settings: { enabled: true },
    normalRoundLayoutTimer: 0
  });
  vm.runInContext(`let normalRoundApp, normalRoundSide, normalRoundTable, normalRoundFrame = 0;\n${syncFunction}\nglobalThis.sync = syncNormalRoundLayout;`, context);

  const sync = () => {
    context.sync();
    for (let frame = 0; frame < 2; frame++) {
      const [id, callback] = frames.entries().next().value ?? [];
      assert.ok(callback, "each layout sync schedules its measurement frame");
      frames.delete(id);
      callback();
    }
  };

  sync();
  assert.equal(targetOffset, 100);
  assert.equal(scrollEvents, 1);

  displayedOffset = 50;
  sync();
  assert.equal(targetOffset, 100, "an in-flight CSS transition must not change the target offset");
  assert.equal(scrollEvents, 1, "a stable target must not emit another synthetic scroll");

  displayedOffset = 75;
  sync();
  assert.equal(targetOffset, 100);
  assert.equal(scrollEvents, 1);

  boardTop = 120;
  displayedOffset = 100;
  sync();
  assert.equal(targetOffset, 120, "a real board layout change must still reposition the side panel");
  assert.equal(scrollEvents, 2);

  boardHeight = 450;
  sync();
  assert.equal(appProperties.get("--lfs-normal-app-height"), "450px");
  assert.equal(clearCalls, 0, "a settling board size must update the fit without removing and reapplying it");

  gameAction = ".act-confirm";
  sync();
  assert.equal(clearCalls, 0, "the resignation confirmation keeps the fitted layout active");

  gameAction = "";
  context.sync();
  const [endFrameId, endFrame] = frames.entries().next().value;
  frames.delete(endFrameId);
  endFrame();
  assert.equal(clearCalls, 1, "the native layout is restored when the game ends");

  const extensionCss = readFileSync(join(__dirname, "extension.css"), "utf8");
  assert.match(extensionCss, /\.round__side\[data-lfs-normal-fit\]\s*\{[^}]*transition:\s*none\s*!important;/s,
    "the fitted side panel must not animate its position while the page layout settles");
});

test("hover previews ignore stale move keys and respect active move animations", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const context = vm.createContext({
    document: { addEventListener: () => {} },
    getComputedStyle: () => ({ display: "block", visibility: "visible" })
  });
  const threatSource = readFileSync(join(__dirname, "threat-coding.js"), "utf8");
  vm.runInContext(threatSource.replace("  globalThis.LichessThreatCoding = {", `
    globalThis.threatTesting = { getLogicalSquare, getAllowedDestinations, getHoverMoveTarget, getInteractionPreview };
    globalThis.LichessThreatCoding = {`), context);
  const previewSource = readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8");
  vm.runInContext(previewSource.replace("  documentObserver = new MutationObserver", `
    globalThis.previewTesting = { getPieceScreenSquare };
    return;
    documentObserver = new MutationObserver`), context);
  const board = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 80, height: 80 }) };
  const animationKeyPiece = isAnimating => ({
    classList: { contains: name => name === "anim" && isAnimating },
    dataset: { key: "a1" },
    getAttribute: name => name === "data-lfs-move-key" ? "h8" : null,
    getBoundingClientRect: () => ({ left: 30, top: 20, width: 10, height: 10 })
  });
  for (const [isAnimating, expected] of [[false, { row: 2, col: 3 }], [true, { row: 0, col: 7 }]]) {
    const piece = animationKeyPiece(isAnimating);
    assert.deepEqual({ ...context.threatTesting.getLogicalSquare(piece, board, false) }, expected);
    assert.deepEqual({ ...context.previewTesting.getPieceScreenSquare(piece, board, false) }, expected);
  }

  const hiddenDestination = {
    classList: { contains: () => false },
    dataset: {},
    style: { transform: "translate(100%, 100%)" },
    getAttribute: () => null,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 })
  };
  const hiddenMoveBoard = {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 80, height: 80 }),
    querySelectorAll: () => [hiddenDestination]
  };
  const allowed = context.threatTesting.getAllowedDestinations(hiddenMoveBoard, false);
  assert.deepEqual([...allowed], ["1,1"], "CSS-hidden legal fields remain valid move targets");
  assert.deepEqual({ ...context.threatTesting.getHoverMoveTarget(hiddenMoveBoard, allowed, false, 15, 15, { row: 0, col: 0 }) },
    { row: 1, col: 1 }, "hovering a hidden legal destination must preview the move instead of returning to origin");
  const unusedDestination = { ...hiddenDestination, style: { display: "none", transform: "translate(200%, 200%)" } };
  hiddenMoveBoard.querySelectorAll = () => [unusedDestination, hiddenDestination];
  assert.deepEqual([...context.threatTesting.getAllowedDestinations(hiddenMoveBoard, false)], ["1,1"],
    "Chessground's unused inline-hidden destinations must not remain legal targets");

  const sourcePiece = {
    classList: { contains: name => name === "white" || name === "rook" },
    dataset: { key: "a1" },
    getBoundingClientRect: () => ({ left: 30, top: 40, width: 10, height: 10 })
  };
  const selectedSquare = {
    classList: { contains: () => false },
    getBoundingClientRect: () => ({ left: 30, top: 40, width: 10, height: 10 })
  };
  const destinationSquare = {
    classList: { contains: () => false },
    getBoundingClientRect: () => ({ left: 40, top: 40, width: 10, height: 10 })
  };
  const historyBoard = {
    closest: selector => selector === ".is2d" ? {} : null,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 80, height: 80 }),
    querySelector: () => selectedSquare,
    querySelectorAll: selector => selector === ":scope > piece" ? [sourcePiece]
      : selector === ":scope > square.selected" ? [selectedSquare] : [destinationSquare]
  };
  const preview = context.threatTesting.getInteractionPreview(historyBoard, 45, 45);
  assert.deepEqual({ ...preview.source }, { row: 4, col: 3 }, "history navigation must use the piece's current square instead of its stale key");
  assert.deepEqual({ ...preview.target }, { row: 4, col: 4 }, "the selected piece must preview the hovered legal field after history navigation");

  const unusedSelection = { ...hiddenDestination, style: { display: "none", transform: "translate(0%, 0%)" } };
  const historySquares = historyBoard.querySelectorAll;
  historyBoard.querySelector = () => unusedSelection;
  historyBoard.querySelectorAll = selector => selector === ":scope > square.selected"
    ? [unusedSelection, selectedSquare] : historySquares(selector);
  for (const blackOrientation of [false, true]) {
    historyBoard.closest = selector => selector === ".is2d" ? {}
      : selector === ".cg-wrap" ? { classList: { contains: () => blackOrientation } } : null;
    const current = context.threatTesting.getInteractionPreview(historyBoard, 45, 45);
    assert.deepEqual({ ...current.source }, blackOrientation ? { row: 3, col: 4 } : { row: 4, col: 3 },
      "a retained hidden selection must not suppress the current piece preview in either orientation");
    assert.deepEqual({ ...current.target }, blackOrientation ? { row: 3, col: 3 } : { row: 4, col: 4 });
  }
  historyBoard.closest = selector => selector === ".is2d" ? {} : null;
  historyBoard.querySelectorAll = selector => selector === ":scope > square.selected" ? [unusedSelection] : historySquares(selector);
  assert.equal(context.threatTesting.getInteractionPreview(historyBoard, 45, 45), null,
    "deselection must not revive a retained hidden selection");
  historyBoard.querySelectorAll = historySquares;

  const listeners = {};
  const interactionContext = vm.createContext({
    document: {
      addEventListener: (name, callback) => { listeners[name] = callback; },
      querySelector: () => null,
      dispatchEvent() {}
    },
    window: { addEventListener: (name, callback) => { listeners[name] = callback; } },
    requestAnimationFrame: () => 1
  });
  vm.runInContext(threatSource.replace("    if (!documentObserver) {", "    return;\n    if (!documentObserver) {"), interactionContext);
  const interaction = interactionContext.LichessThreatCoding;
  interaction.update(settings.normalize({ enabled: true }));
  listeners.pointermove({ clientX: 45, clientY: 45 });
  assert.deepEqual({ ...interaction.getInteractionPreview(historyBoard).target }, { row: 4, col: 4 });
  listeners.pointerout({ type: "pointerout", relatedTarget: null });
  assert.equal(interaction.getInteractionPreview(historyBoard), null, "leaving the window clears the move preview");
  listeners.pointerover({ clientX: 45, clientY: 45 });
  assert.deepEqual({ ...interaction.getInteractionPreview(historyBoard).target }, { row: 4, col: 4 },
    "re-entering the window restores the move preview without pointermove");
});

test("highlight cascades only follow recaptures on the root square and reveal vacated lines", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const previewSource = readFileSync(join(__dirname, "highlight-line-preview.js"), "utf8");
  const context = vm.createContext({
    document: { addEventListener: () => {} },
    getComputedStyle: () => ({ display: "block", visibility: "visible" })
  });
  const source = readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8");
  vm.runInContext(previewSource, context);
  vm.runInContext(source.replace("  documentObserver = new MutationObserver", `
    globalThis.testing = {
      getDefenseCascadeLayers,
      getAttackCascadeLayers,
      getHighlightCascadeConnections,
      getPositionAnalysis,
      getDefenseHighlightMix,
      getHighlightLineState,
      getPreviewMoveKey,
      getLastMoveSquares,
      getLastMove,
      readDragPreview,
      shouldPlayLastMoveCascade,
      getDefenseLineHoldRoot,
      setSettings: value => { settings = value; },
      isNewDefensePreviewTarget
    };
    return;
    documentObserver = new MutationObserver`), context);
  const position = Array.from({ length: 8 }, () => Array(8).fill(null));
  position[4][4] = { color: "w", type: "pawn" };
  position[2][5] = { color: "w", type: "knight" };
  position[7][5] = { color: "w", type: "rook" };
  position[5][7] = { color: "w", type: "bishop" };
  context.testing.setSettings({ ...settings.normalize(), highlightCascadeLinesEnabled: true, highlightCascadeLinesHoldEnabled: true });
  const noDragBoard = { querySelector: () => null, closest: () => null };
  const hoverEntry = { hoveredSquare: { row: 4, col: 4 } };
  assert.deepEqual({ ...context.testing.getDefenseLineHoldRoot(noDragBoard, hoverEntry, position, null, null, null) }, { row: 4, col: 4 });
  assert.equal(context.testing.getDefenseLineHoldRoot(noDragBoard, { hoveredSquare: { row: 3, col: 3 } }, position, null, null, null), null);
  assert.equal(context.testing.getDefenseLineHoldRoot(noDragBoard, { hoveredSquare: { row: 3, col: 3 } }, position,
    { row: 4, col: 4 }, position[4][4], null), null);
  assert.deepEqual({ ...context.testing.getDefenseLineHoldRoot(noDragBoard,
    { hoveredSquare: { row: 3, col: 3 } }, position, { row: 4, col: 4 }, position[4][4],
    { isHoverPreview: true, source: { row: 6, col: 4 }, target: { row: 4, col: 4 } }) }, { row: 4, col: 4 });
  const draggingBoard = { querySelector: () => ({}), closest: () => null };
  assert.deepEqual({ ...context.testing.getDefenseLineHoldRoot(draggingBoard,
    { hoveredSquare: { row: 3, col: 3 } }, position, { row: 4, col: 4 }, position[4][4], null) }, { row: 4, col: 4 });
  const movedPosition = Array.from({ length: 8 }, () => Array(8).fill(null));
  movedPosition[3][3] = "wR";
  const hoverMove = { position: movedPosition, legal: true, target: { row: 3, col: 3 },
    source: { row: 4, col: 4 }, blackOrientation: false, isHoverPreview: true };
  const hoverMovePosition = context.testing.readDragPreview(hoverMove);
  assert.deepEqual({ ...hoverMovePosition.selected }, { row: 3, col: 3 });
  assert.deepEqual({ ...context.testing.getDefenseLineHoldRoot(noDragBoard,
    { hoveredSquare: { row: 3, col: 3 } }, hoverMovePosition.position, hoverMovePosition.selected,
    hoverMovePosition.position[3][3], hoverMove) }, { row: 3, col: 3 });
  context.testing.setSettings({ ...settings.normalize(), highlightCascadeLinesHoldEnabled: false });
  assert.equal(context.testing.getDefenseLineHoldRoot(noDragBoard, hoverEntry, position, null, null, null), null);
  const layers = context.testing.getDefenseCascadeLayers(position, { row: 4, col: 4 }, false, 6);
  assert.deepEqual(Array.from(layers, layer => Array.from(layer, square => [square.row, square.col])), [
    [[4, 4]], [[2, 5]]
  ]);
  context.testing.setSettings({ threatenedPieceOutlineEnabled: true, defenseCirclesEnabled: true });
  const cachedAnalysis = context.testing.getPositionAnalysis(position, false);
  assert.equal(context.testing.getPositionAnalysis(position, false), cachedAnalysis);
  assert.notEqual(context.testing.getPositionAnalysis(position, true), cachedAnalysis);
  assert.deepEqual(Array.from(context.testing.getHighlightCascadeConnections(position, layers, false, false), edge => [
    [edge.from.row, edge.from.col], [edge.to.row, edge.to.col], edge.depth
  ]), [
    [[4, 4], [2, 5], 1]
  ]);
  const directOnly = context.testing.getDefenseCascadeLayers(position, { row: 4, col: 4 }, false, 1);
  assert.deepEqual(Array.from(directOnly, layer => layer.length), [1, 1]);
  assert.ok(Math.abs(context.testing.getDefenseHighlightMix(0.5, 0, 80, 25) - 0.8) < 1e-12);
  assert.ok(Math.abs(context.testing.getDefenseHighlightMix(0.5, 1, 80, 25) - 0.6) < 1e-12);
  const previewEntry = { defensePreviewLastTargetKey: null };
  assert.equal(context.testing.isNewDefensePreviewTarget(previewEntry, "A"), true);
  assert.equal(context.testing.isNewDefensePreviewTarget(previewEntry, "A"), false);
  assert.equal(context.testing.isNewDefensePreviewTarget(previewEntry, "B"), true);
  assert.equal(context.testing.isNewDefensePreviewTarget(previewEntry, "A"), true);
  const moveEntry = { defenseLastMoveKey: null, defensePlayedMoveKeys: new Set(["1,0:3,0"]) };
  assert.equal(context.testing.getPreviewMoveKey({
    source: { row: 1, col: 0 }, target: { row: 3, col: 0 }, blackOrientation: true
  }), "1,0:3,0");
  const makeSquare = (row, col) => ({
    getBoundingClientRect: () => ({ left: col * 10, top: row * 10, width: 10, height: 10 })
  });
  const board = {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 80, height: 80 }),
    querySelector: () => null,
    querySelectorAll: () => [makeSquare(6, 7), makeSquare(4, 7)]
  };
  const squares = context.testing.getLastMoveSquares(board);
  assert.deepEqual(Array.from(squares, square => [square.row, square.col]), [[6, 7], [4, 7]]);
  const movePosition = Array.from({ length: 8 }, () => Array(8).fill(null));
  movePosition[4][7] = { color: "w", type: "pawn" };
  const lastMove = context.testing.getLastMove(board, movePosition, true);
  assert.deepEqual({ ...lastMove.source }, { row: 6, col: 7 });
  assert.deepEqual({ ...lastMove.target }, { row: 4, col: 7 });
  assert.equal(lastMove.key, "1,0:3,0");
  assert.equal(context.testing.shouldPlayLastMoveCascade(moveEntry, "1,0:3,0"), false);
  assert.equal(moveEntry.defensePlayedMoveKeys.size, 0);
  assert.equal(context.testing.shouldPlayLastMoveCascade(moveEntry, "1,0:3,0"), false);
  assert.equal(context.testing.shouldPlayLastMoveCascade(moveEntry, "1,0:4,0"), true);
  assert.equal(context.testing.shouldPlayLastMoveCascade(moveEntry, "1,0:4,0"), false);
  assert.equal(context.testing.shouldPlayLastMoveCascade(moveEntry, null), false);
  assert.equal(context.testing.shouldPlayLastMoveCascade(moveEntry, "1,0:3,0"), true);
  context.testing.setSettings({
    defenseHighlightWaveIntervalMs: 210,
    defenseHighlightDurationMs: 520,
    defenseHighlightWaveDecayPercent: 20,
    defenseHighlightWhiteMixPercent: 35,
    highlightLineOpacityPercent: 100,
    highlightLineDecayPercent: 20,
  });
  const line = { depth: 2 };
  const run = { startedAt: 1000 };
  assert.deepEqual({ ...context.testing.getHighlightLineState(line, run, 1419) }, { progress: 0, opacity: 0, finished: false });
  const atStart = context.testing.getHighlightLineState(line, run, 1420);
  assert.equal(atStart.progress, 0);
  assert.equal(atStart.opacity, 0);
  assert.equal(atStart.finished, false);
  const atQuarter = context.testing.getHighlightLineState(line, run, 1550);
  assert.ok(Math.abs(atQuarter.progress - 130 / 520) < 1e-12);
  assert.ok(Math.abs(atQuarter.opacity - context.testing.getDefenseHighlightMix(130 / 520, 2, 100, 20)) < 1e-12);
  const atMidpoint = context.testing.getHighlightLineState(line, run, 1680);
  assert.ok(Math.abs(atMidpoint.progress - 0.5) < 1e-12);
  assert.ok(Math.abs(atMidpoint.opacity - 0.64) < 1e-12);
  assert.ok(Math.abs(context.testing.getDefenseHighlightMix(0.5, 2, 35, 20) - 0.224) < 1e-12);
  const atArrival = context.testing.getHighlightLineState(line, run, 1939);
  assert.equal(atArrival.finished, false);
  assert.ok(atArrival.progress > 0.99 && atArrival.opacity > 0);
  assert.deepEqual({ ...context.testing.getHighlightLineState(line, run, 1940) }, { progress: 1, opacity: 0, finished: true });
  context.testing.setSettings({
    defenseHighlightWaveIntervalMs: 210,
    defenseHighlightDurationMs: 520,
    defenseHighlightWaveDecayPercent: 20,
    highlightLineOpacityPercent: 50,
    highlightLineDecayPercent: 0,
  });
  const adjustedLine = context.testing.getHighlightLineState(line, run, 1550);
  assert.ok(Math.abs(adjustedLine.progress - 130 / 520) < 1e-12);
  assert.ok(Math.abs(adjustedLine.opacity - context.testing.getDefenseHighlightMix(130 / 520, 2, 50, 0)) < 1e-12);
  context.testing.setSettings({
    defenseHighlightWaveIntervalMs: 210,
    defenseHighlightDurationMs: 520,
    highlightLineOpacityPercent: 100,
    highlightLineDecayPercent: 20,
  });
  assert.ok(Math.abs(context.testing.getHighlightLineState(line, run, 1550).progress - 130 / 520) < 1e-12);
  const interruptedLine = { depth: 2, fadeOut: { startedAt: 1680, opacity: 0.64, duration: 180 } };
  assert.ok(context.testing.getHighlightLineState(interruptedLine, run, 1770).progress > 0.4);
  assert.ok(Math.abs(context.testing.getHighlightLineState(interruptedLine, run, 1770).opacity - 0.32) < 1e-12);
  assert.equal(context.testing.getHighlightLineState(interruptedLine, run, 1860).finished, true);
  context.testing.setSettings({ defenseHighlightWaveIntervalMs: 210, defenseHighlightDurationMs: 520,
    highlightCascadeLinesHoldEnabled: true, highlightLineOpacityPercent: 100, highlightLineDecayPercent: 20 });
  const heldLine = { depth: 2, held: true,
    fadeOut: { startedAt: 2000, opacity: 0.64, progress: 1, duration: 180, reverse: true } };
  const retracting = context.testing.getHighlightLineState(heldLine, run, 2090);
  assert.equal(retracting.progress, 0.5);
  assert.equal(retracting.opacity, 0.32);
  assert.equal(retracting.shrinking, true);
  assert.equal(retracting.finished, false);
  assert.deepEqual({ ...context.testing.getHighlightLineState(heldLine, run, 2180) },
    { progress: 0, opacity: 0, shrinking: true, finished: true });
  const unprotected = Array.from({ length: 8 }, () => Array(8).fill(null));
  unprotected[4][4] = { color: "w", type: "queen" };
  assert.equal(context.testing.getDefenseCascadeLayers(unprotected, { row: 4, col: 4 }, false, 3).length, 0);

  const attackedPosition = Array.from({ length: 8 }, () => Array(8).fill(null));
  attackedPosition[4][4] = { color: "w", type: "king" };
  attackedPosition[7][4] = { color: "w", type: "rook" };
  attackedPosition[2][5] = { color: "b", type: "knight" };
  attackedPosition[4][7] = { color: "w", type: "bishop" };
  const attackLayers = context.testing.getAttackCascadeLayers(attackedPosition, { row: 4, col: 4 }, false, 3);
  assert.deepEqual(Array.from(attackLayers, layer => Array.from(layer, square => [square.row, square.col])), [
    [[4, 4]], [[2, 5]], [[7, 4]]
  ]);
  assert.deepEqual(Array.from(context.testing.getHighlightCascadeConnections(attackedPosition, attackLayers, true, false), edge => [
    [edge.from.row, edge.from.col], [edge.to.row, edge.to.col], edge.depth
  ]), [
    [[4, 4], [2, 5], 1], [[4, 4], [7, 4], 2]
  ]);
  assert.deepEqual(Array.from(context.testing.getDefenseCascadeLayers(attackedPosition, { row: 4, col: 4 }, false, 3)), [],
    "a king cannot be the root of a defense cascade");
  attackedPosition[7][4] = null;
  assert.equal(context.testing.getAttackCascadeLayers(attackedPosition, { row: 4, col: 4 }, false, 3).length, 2);

  const coordinates = result => Array.from(result, layer => Array.from(layer, square => [square.row, square.col]));
  const battery = Array.from({ length: 8 }, () => Array(8).fill(null));
  battery[6][4] = { color: "w", type: "pawn" };
  battery[4][4] = { color: "w", type: "rook" };
  battery[2][4] = { color: "w", type: "rook" };
  battery[0][4] = { color: "w", type: "queen" };
  battery[2][3] = { color: "w", type: "knight" };
  const unchanged = JSON.stringify(battery);
  const batteryLayers = context.testing.getDefenseCascadeLayers(battery, { row: 6, col: 4 }, false, 6);
  assert.deepEqual(coordinates(batteryLayers), [[[6, 4]], [[4, 4]], [[2, 4]], [[0, 4]]]);
  assert.equal(JSON.stringify(battery), unchanged, "simulations never change the displayed position");
  assert.deepEqual(Array.from(context.testing.getHighlightCascadeConnections(battery, batteryLayers, false, false), edge => [
    [edge.from.row, edge.from.col], [edge.to.row, edge.to.col], edge.depth
  ]), [
    [[6, 4], [4, 4], 1], [[6, 4], [2, 4], 2], [[6, 4], [0, 4], 3]
  ]);
  assert.equal(context.testing.getDefenseCascadeLayers(battery, { row: 6, col: 4 }, false, 1).length, 2);
  battery[3][4] = { color: "b", type: "pawn" };
  assert.deepEqual(coordinates(context.testing.getDefenseCascadeLayers(battery, { row: 6, col: 4 }, false, 6)), [
    [[6, 4]], [[4, 4]]
  ], "a blocker outside earlier waves must stay on the board");
  assert.equal(context.testing.getHighlightCascadeConnections(battery, batteryLayers, false, false).length, 1);

  const diagonal = Array.from({ length: 8 }, () => Array(8).fill(null));
  diagonal[4][4] = { color: "w", type: "knight" };
  diagonal[5][3] = { color: "w", type: "pawn" };
  diagonal[6][2] = { color: "w", type: "bishop" };
  diagonal[7][1] = { color: "w", type: "queen" };
  diagonal[5][0] = { color: "w", type: "rook" };
  const diagonalExpected = [[[4, 4]], [[5, 3]], [[6, 2]], [[7, 1]]];
  assert.deepEqual(coordinates(context.testing.getDefenseCascadeLayers(diagonal, { row: 4, col: 4 }, false, 6)), diagonalExpected);
  const rotatedDiagonal = diagonal.map(row => [...row].reverse()).reverse();
  assert.deepEqual(coordinates(context.testing.getDefenseCascadeLayers(rotatedDiagonal, { row: 3, col: 3 }, true, 6)),
    diagonalExpected.map(layer => layer.map(([row, col]) => [7 - row, 7 - col])));

  const exchange = Array.from({ length: 8 }, () => Array(8).fill(null));
  exchange[4][4] = { color: "w", type: "knight" };
  exchange[3][3] = { color: "b", type: "pawn" };
  exchange[2][2] = { color: "b", type: "bishop" };
  exchange[1][1] = { color: "b", type: "queen" };
  exchange[4][6] = { color: "w", type: "rook" };
  exchange[4][7] = { color: "w", type: "rook" };
  exchange[3][0] = { color: "w", type: "rook" };
  const exchangeLayers = context.testing.getAttackCascadeLayers(exchange, { row: 4, col: 4 }, false, 6);
  const exchangeExpected = [[[4, 4]], [[3, 3]], [[4, 6]], [[2, 2]], [[4, 7]], [[1, 1]]];
  assert.deepEqual(coordinates(exchangeLayers), exchangeExpected,
    "attacking waves alternate sides but always recapture on the root square");
  const exchangeLines = context.testing.getHighlightCascadeConnections(exchange, exchangeLayers, true, false);
  assert.equal(exchangeLines.length, 5);
  assert.ok(exchangeLines.every(edge => edge.from.row === 4 && edge.from.col === 4));
  const rotatedExchange = exchange.map(row => [...row].reverse()).reverse();
  assert.deepEqual(coordinates(context.testing.getAttackCascadeLayers(rotatedExchange, { row: 3, col: 3 }, true, 6)),
    exchangeExpected.map(layer => layer.map(([row, col]) => [7 - row, 7 - col])));
});

test("pins use existing piece values and require one opposing blocker", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const context = vm.createContext({ document: { addEventListener() {} } });
  vm.runInContext(readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8")
    .replace("  documentObserver = new MutationObserver", `
      globalThis.testing = { getPinnedPieces };
      return;
      documentObserver = new MutationObserver`), context);
  const position = Array.from({ length: 8 }, () => Array(8).fill(null));
  position[0][0] = { color: "b", type: "bishop" };
  position[2][2] = { color: "w", type: "pawn" };
  position[4][4] = { color: "w", type: "rook" };
  assert.equal(context.testing.getPinnedPieces(position).get("2,2"), "b");

  position[4][4] = { color: "w", type: "bishop" };
  assert.equal(context.testing.getPinnedPieces(position).has("2,2"), false, "equal-value target is not marked");
  position[4][4] = { color: "b", type: "rook" };
  assert.equal(context.testing.getPinnedPieces(position).has("2,2"), false, "target must be on the blocker side");
  position[4][4] = { color: "w", type: "rook" };
  position[3][3] = { color: "w", type: "knight" };
  assert.equal(context.testing.getPinnedPieces(position).has("2,2"), false, "a second blocker interrupts the pin");
});

test("hover move analysis follows the virtual piece to its destination", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const context = vm.createContext({ document: {
    addEventListener() {},
    documentElement: { hasAttribute: () => false },
    body: { hasAttribute: () => true }
  } });
  vm.runInContext(readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8")
    .replace("  documentObserver = new MutationObserver", `
      globalThis.testing = {
        getPreviewedSquares,
        updateMovePreviewPieceAnalysis,
        configure(value) { settings = value; }
      };
      return;
      documentObserver = new MutationObserver`), context);
  context.testing.configure({
    pinnedPieceOutlineUsePlayerColor: true,
    pinnedPieceOutlineWidthPx: 2,
    pinnedPieceOutlineBlurPx: 1,
    pinnedPieceOutlineOpacity: 50,
    whitePieceColor: "#e03030",
    blackPieceColor: "#3030e0",
    pinnedPieceOutlineColor: "#ffffff"
  });

  const basePosition = Array.from({ length: 8 }, () => Array(8).fill(""));
  basePosition[6][4] = "wP";
  const position = basePosition.map(row => [...row]);
  position[6][4] = "";
  position[4][4] = "wP";
  const preview = {
    isHoverPreview: true,
    legal: true,
    source: { row: 6, col: 4 },
    target: { row: 4, col: 4 },
    blackOrientation: false,
    basePosition,
    position
  };
  assert.deepEqual(Array.from(context.testing.getPreviewedSquares(preview)).sort(), ["4,4", "6,4"]);

  const attributes = new Map();
  const inlineStyles = new Map();
  const image = {
    getAttribute(name) { return attributes.get(name) ?? null; },
    hasAttribute(name) { return attributes.has(name); },
    removeAttribute(name) { attributes.delete(name); },
    setAttribute(name, value) { attributes.set(name, value); },
    style: {
      setProperty(name, value) { inlineStyles.set(name, value); },
      removeProperty(name) { inlineStyles.delete(name); }
    }
  };
  const board = {
    closest: () => ({ querySelector: () => null }),
    getBoundingClientRect: () => ({ width: 512, height: 512 })
  };
  const displayedPosition = Array.from({ length: 8 }, () => Array(8).fill(null));
  displayedPosition[4][4] = { color: "w", type: "pawn" };
  const threatened = { w: new Map([["4,4", [{}]]]), b: new Map() };
  const pinnedPieces = new Map([["4,4", "b"]]);
  attributes.set("filter", "url(#piece-color)");
  const previewEntry = {
    previewPieceImage: image,
    previewPinnedPieceFilters: {
      key: [512, 512, 2, 1, 50, "#e03030", "#3030e0", "#ffffff"].join(":"),
      byColor: { b: { id: "pin-b" } }
    }
  };
  context.testing.updateMovePreviewPieceAnalysis(board, previewEntry, preview,
    displayedPosition, threatened, pinnedPieces);
  assert.equal(attributes.get("data-lfs-threatened-piece"), "w");
  assert.equal(attributes.get("data-lfs-pinned-piece"), "b");
  assert.equal(inlineStyles.get("filter"), "url(#piece-color) url(#pin-b) drop-shadow(0 0 1.5px var(--lfs-threat-pinned-outline-active))");

  context.testing.updateMovePreviewPieceAnalysis(board, previewEntry, { ...preview, legal: false },
    displayedPosition, threatened, pinnedPieces);
  assert.equal(attributes.has("data-lfs-threatened-piece"), false);
  assert.equal(attributes.has("data-lfs-pinned-piece"), false);
  assert.equal(inlineStyles.has("filter"), false);

  const dragAttributes = new Map();
  const dragImage = {
    getAttribute(name) { return dragAttributes.get(name) ?? null; },
    hasAttribute(name) { return dragAttributes.has(name); },
    removeAttribute(name) { dragAttributes.delete(name); },
    setAttribute(name, value) { dragAttributes.set(name, value); }
  };
  const dragBoard = { closest: () => ({ querySelector: () => dragImage }) };
  context.testing.updateMovePreviewPieceAnalysis(dragBoard, {}, { ...preview, isHoverPreview: false, isDragging: true },
    displayedPosition, threatened, pinnedPieces);
  assert.equal(dragAttributes.get("data-lfs-threatened-piece"), "w");
  assert.equal(dragAttributes.get("data-lfs-pinned-piece"), "b");
});

test("left- and right-button piece drags schedule move analysis previews", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const listeners = new Map();
  const dispatched = [];
  let nextFrame = 0;
  class MutationObserver {
    observe() {}
    disconnect() {}
  }
  class CustomEvent {
    constructor(type, options = {}) { this.type = type; this.detail = options.detail; }
  }
  const wrapper = { classList: { contains: () => false } };
  const piece = {
    classList: { contains: name => ["white", "pawn"].includes(name) },
    dataset: {},
    style: {},
    getAnimations: () => [],
    getBoundingClientRect: () => ({ left: 50, top: 50, width: 100, height: 100 })
  };
  const board = {
    id: "main-board",
    matches: () => true,
    closest(selector) { return selector === ".cg-wrap" ? wrapper : selector === ".is2d" ? {} : null; },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 800 }),
    querySelectorAll(selector) { return selector === ":scope > piece" ? [piece] : []; }
  };
  const target = { closest: selector => selector === "cg-board" ? board : null };
  const document = {
    documentElement: {},
    addEventListener(name, listener) { listeners.set(name, listener); },
    dispatchEvent(event) { dispatched.push(event); },
    querySelectorAll: () => []
  };
  const context = vm.createContext({
    document,
    window: { addEventListener() {} },
    MutationObserver,
    CustomEvent,
    requestAnimationFrame() { return ++nextFrame; }
  });
  vm.runInContext(readFileSync(join(__dirname, "threat-coding.js"), "utf8"), context);
  context.LichessThreatCoding.update({ enabled: true });

  for (const button of [0, 2]) {
    listeners.get("pointerdown")({ button, target, clientX: 100, clientY: 100 });
    listeners.get("pointermove")({ clientX: 160, clientY: 160 });
    assert.ok(dispatched.some(event => event.type === "lfs-hover-preview-change" && event.detail === board),
      `${button === 0 ? "left" : "right"} drag updates its analyzed target`);
    dispatched.length = 0;
    listeners.get("pointerup")({ type: "pointerup" });
  }
});

test("pinned outline blur starts at two pixels and clamps to its slider range", () => {
  assert.equal(settings.defaults.pinnedPieceOutlineBlurPx, 2);
  assert.equal(settings.normalize({ pinnedPieceOutlineBlurPx: -1 }).pinnedPieceOutlineBlurPx, 0);
  assert.equal(settings.normalize({ pinnedPieceOutlineBlurPx: 20 }).pinnedPieceOutlineBlurPx, 12);
});

test("defense cascades exclude kings while attack cascades keep safe final recaptures", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const context = vm.createContext({ document: { addEventListener() {} } });
  vm.runInContext(readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8")
    .replace("  documentObserver = new MutationObserver", `
      globalThis.testing = { getDefenseCascadeLayers, getAttackCascadeLayers, getHighlightCascadeConnections };
      return;
      documentObserver = new MutationObserver`), context);
  const scenarios = [
    { pieces: [[5, 4, "w", "king"], [3, 3, "b", "pawn"], [2, 2, "b", "bishop"]],
      defense: [], attack: [[[4, 4]], [[3, 3]]] },
    { pieces: [[5, 4, "w", "king"], [3, 3, "b", "pawn"]],
      defense: [], attack: [[[4, 4]], [[3, 3]], [[5, 4]]] },
    { pieces: [[5, 4, "w", "king"], [4, 6, "w", "rook"], [3, 3, "b", "pawn"], [2, 2, "b", "bishop"]],
      defense: [[[4, 4]], [[4, 6]]],
      attack: [[[4, 4]], [[3, 3]], [[4, 6]], [[2, 2]], [[5, 4]]] },
    { pieces: [[5, 4, "w", "king"], [4, 6, "w", "rook"], [3, 3, "b", "pawn"], [2, 2, "b", "bishop"], [1, 1, "b", "queen"]],
      defense: [[[4, 4]], [[4, 6]]], attack: [[[4, 4]], [[3, 3]], [[4, 6]], [[2, 2]]] },
    { pieces: [[4, 5, "w", "king"], [4, 7, "w", "rook"]], defense: [], attack: [] },
    { pieces: [[5, 5, "w", "king"], [6, 6, "b", "bishop"]], defense: [], attack: [] },
    { pieces: [[5, 4, "w", "king"], [3, 5, "b", "king"]], defense: [], attack: [] },
    { pieces: [[5, 4, "w", "king"], [2, 5, "b", "knight"], [3, 3, "b", "pawn"]],
      defense: [], attack: [[[4, 4]], [[2, 5], [3, 3]]] }
  ];
  for (const scenario of scenarios) for (const rotated of [false, true]) {
    const position = Array.from({ length: 8 }, () => Array(8).fill(null));
    const transform = ([row, col]) => rotated ? [7 - row, 7 - col] : [row, col];
    for (const [row, col, color, type] of [[4, 4, "w", "knight"], ...scenario.pieces]) {
      const [r, c] = transform([row, col]);
      position[r][c] = { color, type };
    }
    const [row, col] = transform([4, 4]);
    const root = { row, col };
    const unchanged = JSON.stringify(position);
    for (const isAttack of [false, true]) for (const depth of [1, 6]) {
      const getLayers = isAttack ? context.testing.getAttackCascadeLayers : context.testing.getDefenseCascadeLayers;
      const layers = getLayers(position, root, rotated, depth);
      const expected = (isAttack ? scenario.attack : scenario.defense).slice(0, depth + 1)
        .map(layer => layer.map(transform).sort((a, b) => a[0] - b[0] || a[1] - b[1]));
      assert.deepEqual(Array.from(layers, layer => Array.from(layer, square => [square.row, square.col])),
        expected);
      const connections = context.testing.getHighlightCascadeConnections(position, layers, isAttack, rotated);
      assert.deepEqual(Array.from(connections, edge => [edge.to.row, edge.to.col, edge.depth]),
        expected.slice(1).flatMap((layer, index) => layer.map(square => [...square, index + 1])));
    }
    assert.equal(JSON.stringify(position), unchanged);
  }
});

test("attack and defense share deduplicated figure and line waves in both directions", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  let now = 1000;
  const element = () => ({
    attributes: {}, children: [], style: {
      values: {}, setProperty(key, value) { this.values[key] = value; },
      removeProperty(key) { delete this.values[key]; }
    },
    setAttribute(key, value) { this.attributes[key] = value; },
    removeAttribute(key) { delete this.attributes[key]; },
    append(...children) { for (const child of children) { child.parent = this; this.children.push(child); } },
    remove() { this.parent?.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
  });
  const context = vm.createContext({
    document: { addEventListener() {}, createElementNS: element }, performance: { now: () => now },
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    LichessBoardOverlay: { place: (board, svg) => board.append(svg) }
  });
  vm.runInContext(readFileSync(join(__dirname, "highlight-line-preview.js"), "utf8"), context);
  vm.runInContext(readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8")
    .replace("  documentObserver = new MutationObserver", `
      globalThis.testing = { startHighlightCascades, advanceDefenseCascade, getDefenseNodeMix,
        getHighlightLineState, endPreviousDefenseWaves, clearDefenseHighlights, configure(value) { settings = value; } };
      return;
      documentObserver = new MutationObserver`), context);
  const api = context.testing;
  const board = { ...element(), querySelectorAll: () => [] };
  const position = Array.from({ length: 8 }, () => Array(8).fill(null));
  for (const [row, color, type] of [[4, "w", "knight"], [6, "w", "rook"], [7, "w", "queen"],
    [1, "b", "rook"], [0, "b", "queen"]]) {
    position[row][4] = { color, type, element: element() };
  }
  const root = { row: 4, col: 4 };
  for (const [defense, attack] of [[true, true], [true, false], [false, true]]) {
    for (const reverse of [false, true]) for (const hold of [false, true]) {
      for (const interval of [0, 210, 1000]) for (const duration of [100, 700]) {
        const options = settings.normalize({ pieceSet: "rund", defenseHighlightDepth: 4,
          defenseHighlightEnabled: defense, attackHighlightEnabled: attack,
          highlightCascadeReverseEnabled: reverse, highlightCascadeLinesHoldEnabled: hold,
          defenseHighlightWaveIntervalMs: interval, defenseHighlightDurationMs: duration,
          defenseHighlightWhiteMixPercent: 100, highlightLineOpacityPercent: 100, highlightLineDecayPercent: 20 });
        api.configure(options);
        const entry = { defenseHighlightedPieces: new Set(), defensePlayedMoveKeys: new Set(), defenseLineHoldRoot: root };
        assert.equal(api.startHighlightCascades(board, entry, position, root, false), true);
        assert.equal(entry.defenseHighlightRuns.length, 1, "both cascades must use one common display plan");
        const run = entry.defenseHighlightRuns[0];
        const nodes = [...run.nodes];
        const lines = [...run.lines];
        assert.equal(nodes.length, attack ? 5 : 3, "each figure is scheduled only once");
        assert.equal(new Set(nodes.map(node => node.element)).size, nodes.length);
        assert.equal(lines.length, nodes.length - 1, "each root connection is drawn only once");
        assert.equal(run.endAt, 1000 + 2 * interval + duration);
        for (const row of attack ? [6, 7, 1, 0] : [6, 7]) {
          const node = nodes.find(node => node.element === position[row][4].element);
          const depth = row === 6 || row === 1 ? 1 : 2;
          assert.equal(node.depth, depth, "attack and defense of the same stage share a depth");
          assert.equal(node.wave, reverse ? 2 - depth : depth);
          const line = lines.find(line => (reverse ? line.fromY : line.toY) === row + 0.5);
          assert.equal(line.depth, depth);
          assert.equal(line.wave, node.wave);
          const atPeak = 1000 + node.wave * interval + duration / 2;
          const nodeMix = api.getDefenseNodeMix(node, run, atPeak);
          if (!hold) {
            const state = api.getHighlightLineState(line, run, atPeak, false);
            assert.ok(Math.abs(state.opacity - nodeMix) < 1e-12, "pulse and figure peak in the same wave");
            assert.equal(state.progress, 0.5);
            assert.equal(state.holding, undefined);
            assert.equal(api.getHighlightLineState(line, run, atPeak + duration / 2, false).finished, true);
          } else {
            const arrival = 1000 + (reverse ? 2 : node.wave) * interval;
            assert.equal(api.getHighlightLineState(line, run, arrival, true).progress, 1);
            if (interval) assert.ok(api.getHighlightLineState(line, run, arrival - 1, true).progress < 1,
              "held lines arrive at the actual target's highlight, including reversed root connections");
          }
        }
        for (let timestamp = 1000; timestamp <= run.endAt + 32; timestamp += 16) {
          entry.defenseHighlightFrame = 0;
          api.advanceDefenseCascade(entry, timestamp);
          for (const node of nodes) {
            const expected = api.getDefenseNodeMix(node, run, timestamp);
            const actual = Number.parseFloat(node.element.style.values["--lfs-defense-highlight-mix"]) || 0;
            assert.ok(Math.abs(actual / 100 - expected) <= 0.000051, "rendered pieces follow their single scheduled wave");
          }
        }
        assert.equal(entry.defenseHighlightRuns.length, hold ? 1 : 0);
        if (hold) assert.ok(run.lines.every(line => line.path.attributes["stroke-dasharray"] === "none"));
        api.clearDefenseHighlights(entry);
      }
    }
  }
  position[5][4] = { color: "w", type: "rook", element: element() };
  for (const reverse of [false, true]) for (const preview of [null, { isHoverPreview: true }, { isHoverPreview: false }]) {
    api.configure(settings.normalize({ pieceSet: "rund", defenseHighlightDepth: 4,
      highlightCascadeReverseEnabled: reverse, defenseHighlightWaveIntervalMs: 1000, defenseHighlightDurationMs: 100 }));
    const entry = { defenseHighlightedPieces: new Set(), defensePlayedMoveKeys: new Set() };
    api.startHighlightCascades(board, entry, position, root, false, preview);
    const run = entry.defenseHighlightRuns[0];
    assert.equal(run.nodes.length, 6);
    assert.equal(run.lines.length, 5);
    assert.equal(run.maxDepth, 3, "unequal cascade lengths use the longest shared display plan");
    assert.equal(run.endAt, 4100);
    const rootNode = run.nodes.find(node => node.depth === 0);
    assert.equal(rootNode.wave, reverse ? 3 : 0, "the root is scheduled exactly once, including reverse previews");
    assert.equal(rootNode.previewRoot, Boolean(preview?.isHoverPreview));
    assert.equal(run.nodes.find(node => node.element === position[5][4].element).wave, reverse ? 2 : 1);
    assert.equal(run.nodes.find(node => node.element === position[1][4].element).wave, reverse ? 2 : 1);
    api.advanceDefenseCascade(entry, 1000 + rootNode.wave * 1000 + 50);
    assert.equal(entry.defensePreviewMix > 0, Boolean(preview?.isHoverPreview));
    api.clearDefenseHighlights(entry);
  }
  position[5][4] = null;
  const reverseHeld = settings.normalize({ pieceSet: "rund", defenseHighlightDepth: 4,
    highlightCascadeReverseEnabled: true, highlightCascadeLinesHoldEnabled: true,
    defenseHighlightWaveIntervalMs: 1000, defenseHighlightDurationMs: 100 });
  api.configure(reverseHeld);
  const entry = { defenseHighlightedPieces: new Set(), defensePlayedMoveKeys: new Set(), defenseLineHoldRoot: root };
  api.startHighlightCascades(board, entry, position, root, false);
  const interrupted = entry.defenseHighlightRuns[0];
  api.advanceDefenseCascade(entry, 1100);
  const growing = interrupted.lines.filter(line => line.path.attributes.visibility === "visible");
  const lengths = growing.map(line => api.getHighlightLineState(line, interrupted, 1100, true).progress);
  assert.equal(growing.length, 2);
  entry.defenseLineHoldRoot = null;
  api.endPreviousDefenseWaves(entry, 1100, false);
  api.advanceDefenseCascade(entry, 1190);
  growing.forEach((line, index) => {
    const state = api.getHighlightLineState(line, interrupted, 1190, false);
    assert.ok(Math.abs(state.progress - lengths[index] / 2) < 1e-12,
      "interrupting reversed growth retracts the existing length without a jump");
    assert.equal(state.shrinking, true);
  });
  api.advanceDefenseCascade(entry, 1280);
  assert.equal(entry.defenseHighlightRuns.length, 0);
  api.clearDefenseHighlights(entry);

  entry.defenseLineHoldRoot = root;
  api.startHighlightCascades(board, entry, position, root, false);
  const previous = entry.defenseHighlightRuns[0];
  api.advanceDefenseCascade(entry, 1100);
  const previousVisible = previous.lines.filter(line => line.path.attributes.visibility === "visible");
  const movedPosition = position.map(rank => rank.slice());
  movedPosition[4][4] = null;
  movedPosition[3][4] = position[4][4];
  const previewRoot = { row: 3, col: 4 };
  entry.defenseLineHoldRoot = previewRoot;
  api.endPreviousDefenseWaves(entry, 1100, true);
  now = 1100;
  api.startHighlightCascades(board, entry, movedPosition, previewRoot, false, { isHoverPreview: true });
  for (const timestamp of [1100, 1116, 2000, 2100]) {
    api.advanceDefenseCascade(entry, timestamp);
    assert.ok(previousVisible.every(line => line.path.parent && line.path.attributes.visibility === "visible"),
      "reversed preview replacement retains visible lines while deeper replacements are still growing");
    assert.equal(previous.waitingForReplacement, true);
  }
  api.advanceDefenseCascade(entry, 2116);
  assert.equal(previous.waitingForReplacement, false);
  api.advanceDefenseCascade(entry, 2296);
  assert.ok(previousVisible.every(line => !line.path.parent));
  api.advanceDefenseCascade(entry, 3150);
  assert.ok(entry.defensePreviewMix > 0, "the replacement preview highlights its root in the final reversed wave");
  api.clearDefenseHighlights(entry);

  const kingPosition = Array.from({ length: 8 }, () => Array(8).fill(null));
  for (const [row, col, color, type] of [[4, 4, "w", "knight"], [5, 4, "w", "king"],
    [4, 6, "w", "rook"], [3, 3, "b", "pawn"], [2, 2, "b", "bishop"]]) {
    kingPosition[row][col] = { color, type, element: element() };
  }
  for (const reverse of [false, true]) for (const attack of [false, true]) {
    api.configure(settings.normalize({ pieceSet: "rund", defenseHighlightDepth: 6,
      attackHighlightEnabled: attack, highlightCascadeReverseEnabled: reverse }));
    api.startHighlightCascades(board, entry, kingPosition, root, false);
    const run = entry.defenseHighlightRuns[0];
    if (!attack) {
      assert.ok(run.nodes.every(node => node.element !== kingPosition[5][4].element),
        "the king never receives a defense highlight");
      assert.ok(run.lines.every(line => line.fromY !== 5.5 && line.toY !== 5.5),
        "defense lines never end at or originate from the king");
    }
    api.clearDefenseHighlights(entry);
  }
  kingPosition[1][1] = { color: "b", type: "queen", element: element() };
  api.startHighlightCascades(board, entry, kingPosition, root, false);
  assert.ok(entry.defenseHighlightRuns[0].nodes.every(node => node.element !== kingPosition[5][4].element));
  assert.ok(entry.defenseHighlightRuns[0].lines.every(line => line.fromY !== 5.5));
  api.clearDefenseHighlights(entry);
});

test("held SVG lines survive selection, preview waits and replacement before retracting", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  let now = 0;
  let dragging = false;
  let nextFrame = 0;
  const frames = new Map();
  const element = () => ({
    attributes: {}, children: [], style: { setProperty() {} },
    get firstElementChild() { return this.children[0] ?? null; },
    setAttribute(key, value) { this.attributes[key] = value; },
    removeAttribute(key) { delete this.attributes[key]; },
    append(...children) { for (const child of children) { child.parent = this; this.children.push(child); } },
    remove() { this.parent?.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
  });
  const board = {
    querySelector: selector => selector.includes("dragging") && dragging ? {} : null,
    querySelectorAll: () => [], closest: () => null,
    getBoundingClientRect: () => ({ width: 640, height: 640 }),
    append(child) { child.parent = this; },
    children: []
  };
  const context = vm.createContext({
    document: { addEventListener() {}, createElementNS: element },
    chrome: { runtime: { getURL: asset => `extension://${asset}` } },
    LichessSettings: settings,
    performance: { now: () => now },
    requestAnimationFrame: callback => { frames.set(++nextFrame, callback); return nextFrame; },
    cancelAnimationFrame: id => frames.delete(id),
    setTimeout: () => 1, clearTimeout() {},
    LichessBoardOverlay: { place: (board, svg) => board.append(svg) }
  });
  vm.runInContext(readFileSync(join(__dirname, "highlight-line-preview.js"), "utf8"), context);
  vm.runInContext(readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8")
    .replace("  documentObserver = new MutationObserver", `
      globalThis.testing = { updateDefenseHighlight, readDragPreview, clearDefenseHighlights,
        configure(value) { settings = value; }, createHighlightLineMask, syncHighlightLineMasks, releaseHighlightLineMask };
      return;
      documentObserver = new MutationObserver`), context);
  const api = context.testing;
  const options = settings.normalize({ highlightCascadeLinesHoldEnabled: true, defensePreviewThresholdMs: 200 });
  api.configure({ ...options, pieceSet: "cage" });
  const maskDefs = element();
  const maskEntry = { highlightLineDefs: maskDefs };
  const maskPosition = Array.from({ length: 8 }, () => Array(8).fill(null));
  maskPosition[2][4] = { color: "b", type: "queen" };
  maskPosition[3][2] = { color: "w", type: "knight" };
  maskPosition[4][4] = { color: "w", type: "rook" };
  maskPosition[5][3] = { color: "b", type: "pawn" };
  maskPosition[6][2] = { color: "w", type: "bishop" };
  maskPosition[7][4] = { color: "w", type: "king" };
  api.configure({ ...options, pieceSet: "cage", defenseHighlightLineMaskBlurPx: 2 });
  const mask = api.createHighlightLineMask(maskEntry, board, maskPosition, false);
  const reusedMask = api.createHighlightLineMask(maskEntry, board, maskPosition, false);
  assert.equal(mask, reusedMask, "identical positions share one static cage mask");
  assert.equal(mask.references, 2);
  assert.equal(mask.blur.attributes.stdDeviation, "0.025 0.025");
  const paths = mask.mask.children[1].children;
  assert.equal(paths.length, 5, "all five available cage-piece bounds become mask paths; no king asset exists");
  const boundsByType = new Map([
    ["queen", "M 4.14241301 2.14241039 H 4.85289572 V 2.85289299 H 4.14241301 Z"],
    ["knight", "M 2.14241435 3.14241039 H 2.85290008 V 3.85289861 H 2.14241435 Z"],
    ["rook", "M 4.14221585 4.14241192 H 4.85309753 V 4.85329284 H 4.14221585 Z"],
    ["pawn", "M 3.19615882 5.29301634 H 3.7967371 V 5.74636993 H 3.19615882 Z"],
    ["bishop", "M 2.14221704 6.1424122 H 2.85309716 V 6.85289664 H 2.14221704 Z"]
  ]);
  for (const [type, pathData] of boundsByType) {
    const path = paths.find(candidate => candidate.attributes.d === pathData);
    assert.ok(path, `${type} uses the normalized bounds of its Cage SVG`);
  }
  const pawnMaskPath = paths.find(path => path.attributes.d === "M 3.19615882 5.29301634 H 3.7967371 V 5.74636993 H 3.19615882 Z");
  assert.equal(pawnMaskPath.attributes.transform, "rotate(180 3.5 5.5)");
  api.configure({ ...options, pieceSet: "cage", defenseHighlightLineMaskBlurPx: 3 });
  api.syncHighlightLineMasks(maskEntry, board);
  assert.equal(mask.blur.attributes.stdDeviation, "0.0375 0.0375");
  api.releaseHighlightLineMask(maskEntry, mask);
  assert.equal(mask.mask.parent, maskDefs, "shared mask stays until its last run releases it");
  api.releaseHighlightLineMask(maskEntry, reusedMask);
  assert.equal(maskDefs.children.length, 0);
  assert.equal(maskEntry.highlightLineMaskCache.size, 0);
  for (const pieceSet of ["system_rund", "system_rund_2", "system_rund_3", "system_rund_4"]) for (const blackOrientation of [false, true]) {
    api.configure({ ...options, pieceSet, defenseHighlightLineMaskBlurPx: 2 });
    const roundMask = api.createHighlightLineMask(maskEntry, board, maskPosition, blackOrientation);
    const reusedRoundMask = api.createHighlightLineMask(maskEntry, board, maskPosition, blackOrientation);
    assert.equal(roundMask, reusedRoundMask);
    assert.equal(roundMask.blur.attributes.stdDeviation, "0.025 0.025");
    const circles = roundMask.mask.children[1].children;
    assert.equal(circles.length, 5, `${pieceSet} masks every figure including the king, but not the pawn`);
    for (const [row, col] of [[2, 4], [3, 2], [4, 4], [6, 2], [7, 4]]) {
      const circle = circles.find(shape => shape.attributes.cx === String(col + 0.5)
        && shape.attributes.cy === String(row + 0.5));
      assert.ok(circle);
      assert.equal(circle.attributes.r, String(5 / 14));
      assert.equal(circle.attributes.fill, "black");
      assert.equal(circle.attributes.transform, undefined);
    }
    api.configure({ ...options, pieceSet: "cage" });
    const cageMask = api.createHighlightLineMask(maskEntry, board, maskPosition, blackOrientation);
    assert.notEqual(cageMask, roundMask, "different figure sets must not share cached masks");
    api.releaseHighlightLineMask(maskEntry, cageMask);
    api.releaseHighlightLineMask(maskEntry, roundMask);
    api.releaseHighlightLineMask(maskEntry, reusedRoundMask);
    api.configure({ ...options, pieceSet, defenseHighlightLineMaskBlurPx: 2 });
  }
  assert.equal(maskDefs.children.length, 0);
  assert.equal(maskEntry.highlightLineMaskCache.size, 0);
  api.configure({ ...options, pieceSet: "cage" });
  const position = Array.from({ length: 8 }, () => Array(8).fill(null));
  for (const [row, col, type] of [[4, 4, "rook"], [5, 3, "pawn"], [6, 2, "bishop"], [7, 4, "rook"]]) {
    position[row][col] = { color: "w", type, element: { ...element(), style: { setProperty() {}, removeProperty() {} } } };
  }
  const entry = {
    hoveredSquare: { row: 4, col: 4 }, defenseHighlightRuns: [],
    defenseHighlightedPieces: new Set(), defensePlayedMoveKeys: new Set(), highlightLineDefs: element()
  };
  const parsed = { position, selected: null, blackOrientation: false };
  function update(time, preview = null, selected = null) {
    now = time;
    api.updateDefenseHighlight(board, entry, preview ? api.readDragPreview(preview) : { ...parsed, selected }, preview);
  }
  function frame(time) {
    now = time;
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach(callback => callback(time));
  }
  function preview(row, col, isHoverPreview = true) {
    const basePosition = position.map(rank => rank.map(piece => piece ? `w${piece.type === "pawn" ? "P" : piece.type === "bishop" ? "B" : "R"}` : null));
    const moved = basePosition.map(rank => [...rank]);
    moved[4][4] = null;
    moved[row][col] = "wR";
    return { source: { row: 4, col: 4 }, target: { row, col }, legal: true,
      blackOrientation: false, isHoverPreview, basePosition, position: moved };
  }
  const visible = line => line.path.parent && line.path.attributes.visibility === "visible"
    && Number(line.path.attributes["stroke-opacity"]) > 0;
  update(0);
  update(200);
  frame(216);
  const initial = entry.defenseHighlightRuns[0];
  const originalLines = [...initial.lines];
  assert.equal(originalLines[0].path.attributes.mask, `url(#${initial.lineMask.mask.id})`,
    "the mask is attached to the rendered line path");
  assert.equal(initial.lineGroup.attributes.mask, undefined, "the group itself is not the masked target");
  assert.ok(Number(originalLines[0].path.attributes["stroke-dasharray"].split(" ")[0]) > 0);
  frame(1320);
  assert.ok(originalLines.every(line => visible(line) && line.path.attributes["stroke-dasharray"] === "none"));

  update(1400, preview(4, 4));
  frame(1600);
  assert.ok(originalLines.every(line => visible(line) && !line.fadeOut), "selection must not start retracting held hover lines");
  update(1700, preview(3, 4));
  frame(1800);
  assert.ok(originalLines.every(visible), "old lines remain during the preview threshold");
  update(1900, preview(3, 4));
  assert.ok(originalLines.every(visible), "replacement is initially hidden, so the existing SVG paths must stay visible");
  assert.deepEqual({ ...entry.defenseLineHoldRoot }, { row: 3, col: 4 });
  const replacement = entry.defenseHighlightRuns.find(run => !run.retiring);
  assert.deepEqual({ ...replacement.root }, { row: 3, col: 4 });
  assert.match(replacement.lines[0].path.attributes.d, /^M 4\.5 3\.5 /);
  frame(1900);
  assert.ok(originalLines.every(visible));
  frame(1916);
  assert.ok(replacement.lines.every(visible));
  frame(2006);
  assert.ok(originalLines.every(line => visible(line) && Number(line.path.attributes["stroke-dashoffset"]) < 0));
  frame(2096);
  assert.ok(originalLines.every(line => !line.path.parent));
  frame(2810);
  assert.equal(replacement.lines[0].path.attributes["stroke-dasharray"], "none");

  update(2900, preview(2, 4));
  frame(3000);
  update(3010, preview(3, 4));
  frame(3110);
  assert.ok(replacement.lines.every(visible), "rapid target changes must not clear the held preview while waiting");
  update(3210, preview(3, 4));
  frame(3226);
  frame(4000);
  const beforeDrag = entry.defenseHighlightRuns.find(run => !run.retiring);
  dragging = true;
  update(4100, preview(4, 4, false));
  frame(4116);
  assert.ok(beforeDrag.lines.every(visible), "hover-to-drag must retain lines until all replacement depths are visible");
  frame(4326);
  assert.ok(beforeDrag.lines.every(visible));
  frame(4506);
  assert.ok(beforeDrag.lines.every(line => !line.path.parent));
  frame(5220);
  const dragged = entry.defenseHighlightRuns.find(run => !run.retiring);
  assert.ok(dragged.lines.every(visible));
  dragging = false;
  entry.hoveredSquare = null;
  update(5300);
  frame(5390);
  assert.ok(dragged.lines.every(line => visible(line) && Number(line.path.attributes["stroke-dashoffset"]) < 0));
  frame(5480);
  assert.equal(entry.defenseHighlightRuns.length, 0);
  assert.equal(entry.highlightLineSvg, null);

  api.clearDefenseHighlights(entry);
  entry.hoveredSquare = { row: 4, col: 4 };
  update(5600, preview(4, 4));
  frame(6720);
  assert.ok(entry.defenseHighlightRuns[0].lines.every(visible), "a selected figure also starts its own hover cascade");
  update(6800, preview(3, 4));
  update(7000, preview(3, 4));
  frame(7016);
  frame(7200);
  frame(7910);
  const targetLines = [...entry.defenseHighlightRuns.find(run => !run.retiring).lines];
  update(8000, preview(4, 4));
  frame(8016);
  assert.ok(targetLines.every(visible), "returning to the source keeps the preview until its replacement grows");
  frame(8226);
  frame(8406);
  frame(9120);
  const sourceRun = entry.defenseHighlightRuns.find(run => !run.retiring);
  assert.deepEqual({ ...sourceRun.root }, { row: 4, col: 4 });
  assert.ok(targetLines.every(line => !line.path.parent));
  entry.hoveredSquare = null;
  update(9200, null, { row: 4, col: 4 });
  frame(9290);
  assert.ok(sourceRun.lines.every(line => visible(line) && Number(line.path.attributes["stroke-dashoffset"]) < 0));
  frame(9380);
  assert.equal(entry.highlightLineSvg, null, "leaving a selected figure retracts without starting another cascade");

  api.clearDefenseHighlights(entry);
  api.configure({ ...options, highlightCascadeLinesHoldEnabled: false });
  entry.hoveredSquare = { row: 4, col: 4 };
  update(10000);
  update(10200);
  frame(10216);
  const transient = [...entry.defenseHighlightRuns[0].lines];
  frame(11320);
  assert.ok(transient.every(line => !line.path.parent), "hold disabled still removes the completed animation");
  assert.equal(entry.highlightLineSvg, null);

  for (const slowClick of [false, true]) {
    api.clearDefenseHighlights(entry);
    if (slowClick) update(12000, null, { row: 4, col: 4 });
    update(12016, preview(4, 4));
    assert.ok(entry.defenseHighlightRuns.length, "both quick and slow selection start the source preview without line holding");
    const selectedRun = entry.defenseHighlightRuns[0];
    update(12032, preview(4, 4));
    assert.equal(entry.defenseHighlightRuns[0], selectedRun, "remaining on the source must not restart the preview");
    frame(13200);
    assert.equal(entry.defenseHighlightRuns.length, 0);
    update(13216, preview(4, 4));
    assert.equal(entry.defenseHighlightRuns.length, 0, "completed source previews must not loop");
    update(13400, preview(3, 4));
    update(13600, preview(3, 4));
    frame(14800);
    update(14816, preview(4, 4));
    assert.ok(entry.defenseHighlightRuns.some(run => run.root.row === 4 && run.root.col === 4),
      "returning from a move destination starts the current figure's preview again");
  }
});

test("hover state follows scrolling, window exit and re-entry without pointer movement", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const listeners = {};
  const frames = new Map();
  let nextFrameId = 0;
  let top = 0;
  const board = {
    closest: () => board, querySelector: () => null,
    getBoundingClientRect: () => ({ left: 0, top, right: 800, bottom: top + 800, width: 800, height: 800 })
  };
  const context = vm.createContext({
    document: {
      addEventListener: (name, callback) => { listeners[name] = callback; },
      elementFromPoint: () => board
    },
    addEventListener: (name, callback) => { listeners[name] = callback; },
    requestAnimationFrame: callback => {
      const id = ++nextFrameId;
      frames.set(id, callback);
      return id;
    },
    cancelAnimationFrame: id => frames.delete(id),
    clearTimeout() {}
  });
  vm.runInContext(readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8")
    .replace("  documentObserver = new MutationObserver", `
      globalThis.testing = { observedBoards };
      return;
      documentObserver = new MutationObserver`), context);
  const entry = {};
  context.testing.observedBoards.set(board, entry);
  const event = { clientX: 450, clientY: 450, target: board };
  listeners.pointermove(event);
  const pointerFrame = nextFrameId;
  listeners.pointermove(event);
  assert.equal(nextFrameId, pointerFrame, "pointer events share one frame");
  frames.get(pointerFrame)();
  frames.delete(pointerFrame);
  assert.deepEqual({ ...entry.hoveredSquare }, { row: 4, col: 4 });
  entry.previewPointerMotion = { smooth: true };
  top = -100;
  listeners.scroll();
  const scrollFrame = nextFrameId;
  listeners.scroll();
  assert.equal(nextFrameId, scrollFrame, "multiple scroll events must coalesce into one frame");
  assert.deepEqual({ ...entry.hoveredSquare }, { row: 4, col: 4 }, "scroll work must be deferred until the frame callback");
  frames.get(scrollFrame)();
  frames.delete(scrollFrame);
  assert.deepEqual({ ...entry.hoveredSquare }, { row: 5, col: 4 }, "scrolling must recompute the square under the stationary pointer");
  assert.equal(entry.previewPointerMotion, null, "scrolling is not pointer anticipation");
  entry.defenseHoverStartedKey = "hover:5,4:wrook";
  listeners.pointerout({ relatedTarget: null });
  assert.equal(entry.hoveredSquare, null);
  assert.equal(entry.defenseHoverStartedKey, null);
  listeners.pointerover(event);
  frames.get(nextFrameId)();
  assert.deepEqual({ ...entry.hoveredSquare }, { row: 5, col: 4 }, "re-entry must restore hover without pointermove");
  listeners.blur();
  assert.equal(entry.hoveredSquare, null);
  listeners.scroll();
  assert.equal(entry.hoveredSquare, null, "scrolling after blur must not restore stale hover");
});

test("threat hatch animation caps its frame rate and pauses under load", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const frames = new Map();
  let retry;
  let nextFrameId = 0;
  const context = vm.createContext({
    document: { addEventListener() {}, hidden: false },
    performance: { now: () => 1000 },
    requestAnimationFrame: callback => {
      const id = ++nextFrameId;
      frames.set(id, callback);
      return id;
    },
    cancelAnimationFrame: id => frames.delete(id),
    setTimeout: callback => { retry = callback; return 1; }
  });
  vm.runInContext(readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8")
    .replace("  documentObserver = new MutationObserver", `
      globalThis.testing = { observedBoards, syncHatchAnimation, setSettings(value) { settings = value; } };
      return;
      documentObserver = new MutationObserver`), context);

  const makePattern = () => ({
    transform: null,
    writes: 0,
    getAttribute() { return this.transform; },
    setAttribute(name, value) { this.transform = value; this.writes++; }
  });
  const hiddenPattern = makePattern();
  const visiblePattern = makePattern();
  context.testing.setSettings({ threatCenterHatchSpeed: 0.1 });
  context.testing.observedBoards.set({}, { isVisible: false, hatchPatterns: [{ pattern: hiddenPattern, spacing: 0.64, angle: 45 }] });
  context.testing.syncHatchAnimation();
  assert.equal(frames.size, 0, "offscreen hatch patterns must not start an animation loop");

  context.testing.observedBoards.set({}, { isVisible: true, hatchPatterns: [{ pattern: visiblePattern, spacing: 0.64, angle: 45 }] });
  context.testing.syncHatchAnimation();
  const runNextFrame = timestamp => {
    const [id, callback] = frames.entries().next().value;
    frames.delete(id);
    callback(timestamp);
  };
  runNextFrame(1000);
  runNextFrame(1016);
  assert.equal(visiblePattern.writes, 1, "hatch transforms must be capped at 30 updates per second");
  runNextFrame(1034);
  assert.equal(visiblePattern.writes, 2);
  assert.equal(hiddenPattern.writes, 0, "offscreen patterns must not be rewritten");

  const extraBoards = Array.from({ length: 4 }, () => ({}));
  for (const board of extraBoards) context.testing.observedBoards.set(board, { isVisible: true, hatchPatterns: [] });
  context.testing.syncHatchAnimation();
  assert.equal(frames.size, 0, "keep hatch patterns static on a busy board grid");

  for (const board of extraBoards) context.testing.observedBoards.delete(board);
  context.testing.syncHatchAnimation();
  for (const timestamp of [1100, 1160, 1220, 1280]) runNextFrame(timestamp);
  assert.equal(frames.size, 0, "sustained slow frames stop the animation");
  assert.equal(typeof retry, "function");
  retry();
  assert.equal(frames.size, 1, "retry after giving the page time to recover");
});

test("board mount changes identify only boards in the changed DOM nodes", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  for (const file of ["selected-piece-wedge.js", "threat-coding.js"]) {
    const source = readFileSync(join(__dirname, file), "utf8");
    const helper = source.match(/  function getChangedBoards\(mutations\) \{[\s\S]*?\n  \}/)?.[0];
    assert.ok(helper, `${file} should collect affected boards directly`);
    const context = vm.createContext({ Node: { ELEMENT_NODE: 1 }, boardSelector: ".test-board", observedBoards: new Map() });
    vm.runInContext(`${helper}\nglobalThis.getChangedBoards = getChangedBoards;`, context);

    const directBoard = { id: "direct", nodeType: 1, matches: () => true, querySelectorAll: () => [] };
    const nestedBoard = { id: "nested", nodeType: 1, matches: () => true, querySelectorAll: () => [] };
    const sourceBoard = { id: "source", nodeType: 1, matches: () => true, querySelectorAll: () => [] };
    const previewBoard = {
      id: "lfs-move-preview",
      nodeType: 1,
      matches: () => true,
      querySelectorAll: () => [],
      closest: () => previewWrapper
    };
    const previewWrapper = { querySelectorAll: () => [sourceBoard, previewBoard] };
    const boardContainer = { nodeType: 1, matches: () => false, querySelectorAll: () => [nestedBoard, previewBoard] };
    const unrelated = { nodeType: 1, matches: () => false, querySelectorAll: () => [] };
    const affected = [...context.getChangedBoards([{
      addedNodes: [directBoard, boardContainer],
      removedNodes: [unrelated]
    }])].map(board => board.id).sort();
    assert.deepEqual(affected, ["direct", "lfs-move-preview", "nested", "source"],
      `${file} must invalidate only changed boards and their move-preview source`);
  }
});

test("hover anticipation waits for sustained motion and zero restores field animations", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const listeners = {};
  let now = 0;
  let targetCol = 1;
  const context = vm.createContext({
    document: { addEventListener: (name, callback) => { listeners[name] = callback; } },
    performance: { now: () => now },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    LichessThreatCoding: { getInteractionPreview: () => ({
      isHoverPreview: true, source: { row: 0, col: 0 }, target: { row: 0, col: targetCol }
    }) }
  });
  vm.runInContext(readFileSync(join(__dirname, "move-preview-motion.js"), "utf8"), context);
  const source = readFileSync(join(__dirname, "selected-piece-wedge.js"), "utf8");
  vm.runInContext(source.replace("  documentObserver = new MutationObserver", `
    globalThis.testing = { observedBoards, updatePointerPosition, setMovePreviewTarget,
      getMovePreviewState: (entry, now) => LichessMovePreviewMotion.stateAt(entry, now, settings),
      configure(value) { settings = value; } };
    return;
    documentObserver = new MutationObserver`), context);
  const api = context.testing;
  const board = {
    closest: () => board, contains: () => true, querySelector: () => null, querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 800 })
  };
  function runMotion(percent, interval = 16) {
    api.configure(settings.normalize({ movePreviewAnticipationPercent: percent }));
    const entry = { previewPieceSvg: {}, previewTargetKey: "0,0:0,1" };
    api.observedBoards.set(board, entry);
    let firstSmooth = null;
    for (let index = 0; index <= 30; index++) {
      now = index * interval;
      targetCol = index ? 2 : 1;
      api.updatePointerPosition({ target: board, clientX: 75 + now * 0.5, clientY: 50 });
      if (entry.previewPointerMotion.confidence === 1 && firstSmooth === null) firstSmooth = now;
    }
    return { entry, firstSmooth };
  }
  assert.equal(runMotion(100).firstSmooth, 48);
  assert.equal(runMotion(50).firstSmooth, 112);
  assert.equal(runMotion(50, 8).firstSmooth, 104);
  assert.equal(runMotion(10).firstSmooth, 192);
  assert.equal(runMotion(0).firstSmooth, null);

  const { entry } = runMotion(50);
  now += 16;
  api.updatePointerPosition({ target: board, clientX: 50, clientY: 50 });
  assert.equal(entry.previewPointerMotion.confidence, 0);

  entry.previewTranslation = { x: 1, y: 0 };
  entry.previewOpacity = 1;
  entry.previewAnimation = {
    tracking: true, to: { x: 1, y: 0 }, source: { row: 0, col: 0 },
    lastTime: now - 16, velocity: { x: 0, y: 0 }, destinations: [{ x: 2, y: 0 }]
  };
  entry.previewPointerMotion = { confidence: 1, time: now, anchor: { time: now }, x: 1.9, y: 0.5, vx: 0.01, vy: 0 };
  api.configure(settings.normalize({ movePreviewAnticipationPercent: 100 }));
  const original = api.getMovePreviewState(entry, now);
  assert.ok(original.x > 1.15 && original.x < 2, "moves promptly toward the next field without overshooting");
  api.configure(settings.normalize({ movePreviewAnticipationPercent: 50 }));
  assert.ok(api.getMovePreviewState(entry, now).x < original.x);

  api.configure(settings.normalize({ movePreviewAnticipationPercent: 0 }));
  entry.previewTranslation = { x: 0.5, y: 0 };
  entry.previewSourceKey = "0,0";
  entry.previewTargetKey = "0,0:0,1";
  entry.previewPieceGroup = { setAttribute: () => {} };
  api.setMovePreviewTarget(entry,
    { source: { row: 0, col: 0 }, target: { row: 0, col: 1 } },
    { row: 0, col: 0 }, { row: 0, col: 1 });
  assert.equal(entry.previewAnimation?.tracking, undefined);
  assert.ok(entry.previewAnimation.duration >= 150 && entry.previewAnimation.duration <= 180);
});

test("OKLCH percentages, hue normalization and alpha survive conversion", () => {
  const color = colors.parse("oklch(50% 25% -30deg / 50%)");
  assert.deepEqual(color, { l: 0.5, c: 0.1, h: 330, alpha: 0.5 });
  assert.equal(colors.parse(colors.toOklch("#abc8")).alpha, Number((136 / 255).toFixed(10)));
  assert.equal(colors.toOklch("oklch(0.5 0.1 390)"), "oklch(0.5 0.1 30)");
  for (const value of [null, "", "red", "oklch(NaN 0 0)", "oklch(0.5 -1 0)", "oklch(1.1 0 0)", "oklch(0.5 0 0 / 2)", "oklch(0.5 0 1e999)"]) {
    assert.equal(colors.parse(value), null);
  }
});

test("gamut mapping reduces chroma without shifting lightness or hue", () => {
  const original = { l: 0.65, c: 0.4, h: 30, alpha: 1 };
  const mapped = colors.toGamut(original);
  assert.equal(mapped.l, original.l);
  assert.equal(mapped.h, original.h);
  assert.equal(mapped.alpha, original.alpha);
  assert.ok(mapped.c > 0 && mapped.c < original.c);
  assert.ok(colors.toRgb(mapped).every(channel => channel >= -0.0001 && channel <= 255.0001));
  const existing = colors.parse("#d1521d");
  assert.equal(colors.toGamut(existing), existing);
});

test("threat mixing retains equal perceptual board contrast for both player colors", () => {
  for (const theme of ["Light", "Dark"]) {
    const light = settings.defaults[`boardLight${theme}`];
    const dark = settings.defaults[`boardDark${theme}`];
    const originalContrast = colors.parse(light).l - colors.parse(dark).l;
    for (const threatMaxMixPercent of [0, 10, 30, 60, 100]) {
      const options = { ...settings.defaults, threatBlendMode: "oklab", threatMaxMixPercent };
      for (const strength of [0, 0.2, 1, 3, 5, 8]) {
        const amount = Math.min(strength / 5, 1) * threatMaxMixPercent / 100;
        for (const sign of [-1, 1]) {
          const mixedLight = colors.parse(threats.getOpacityColor(sign * strength, options, light));
          const mixedDark = colors.parse(threats.getOpacityColor(sign * strength, options, dark));
          assert.ok(Math.abs(mixedLight.l - mixedDark.l - originalContrast * (1 - amount)) < 0.000001,
            `${theme}, ${sign * strength}, ${threatMaxMixPercent}%`);
        }
      }
    }
  }
});

test("threat board base colors keep a1 dark in both themes", () => {
  const previousDocument = globalThis.document;
  try {
    for (const theme of ["light", "dark"]) {
      globalThis.document = {
        documentElement: { classList: { contains: name => name === "light" && theme === "light" } }
      };
      const options = settings.defaults;
      const themeName = theme === "light" ? "Light" : "Dark";
      const light = options[`boardLight${themeName}`];
      const dark = options[`boardDark${themeName}`];
      const assertBoardColor = (row, col, expected) => {
        const actual = threats.getBoardBaseColor(row, col, options);
        colors.toRgb(expected).forEach((channel, index) => assert.ok(Math.abs(actual[index] - channel) < 0.001));
      };
      assertBoardColor(7, 0, dark);
      assertBoardColor(7, 1, light);
      assertBoardColor(6, 0, light);
    }
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test("threat mixing preserves endpoints and accepts RGB board colors", () => {
  const options = { ...settings.defaults, threatMaxMixPercent: 100 };
  for (const base of ["#424240", "#dedae6", "#12abef"]) {
    assert.equal(colors.toHex(threats.getOpacityColor(0, options, base)), base);
    assert.equal(colors.toHex(threats.getOpacityColor(3, { ...options, threatMaxMixPercent: 0 }, base)), base);
    for (const value of [-5, 5]) {
      const tint = value > 0 ? options.whitePieceColor : options.blackPieceColor;
      assert.equal(colors.toHex(threats.getOpacityColor(value, options, base)), colors.toHex(tint));
    }
    const rgb = colors.toRgb(base);
    const fromRgb = colors.toRgb(threats.getOpacityColor(2, options, rgb));
    const fromString = colors.toRgb(threats.getOpacityColor(2, options, base));
    fromRgb.forEach((channel, index) => assert.ok(Math.abs(channel - fromString[index]) < 0.001));
  }
});

test("saturated custom threat colors keep their intended lightness inside the RGB gamut", () => {
  const options = { ...settings.defaults, threatBlendMode: "oklab", whitePieceColor: "#00ff00", blackPieceColor: "#0000ff", threatMaxMixPercent: 60 };
  for (const base of ["#ff0000", "#ffff00", "#0000ff", "#ffffff", "#000000"]) {
    for (const value of [-5, -1, 1, 5]) {
      const tint = colors.parse(value > 0 ? options.whitePieceColor : options.blackPieceColor);
      const amount = Math.abs(value) / 5 * 0.6;
      const expectedLightness = colors.parse(base).l * (1 - amount) + tint.l * amount;
      const mixed = colors.parse(threats.getOpacityColor(value, options, base));
      assert.ok(Math.abs(mixed.l - expectedLightness) < 0.000001);
      assert.ok(colors.toRgb(mixed).every(channel => channel >= -0.001 && channel <= 255.001));
    }
  }
});

test("rasterized threat backgrounds retain balanced contrast within RGB8 precision", () => {
  for (const theme of ["Light", "Dark"]) {
    const options = { ...settings.defaults, threatMaxMixPercent: 20 };
    const originalContrast = colors.parse(options[`boardLight${theme}`]).l - colors.parse(options[`boardDark${theme}`]).l;
    const contrasts = [];
    for (const value of [-5, 5]) {
      const grid = Array.from({ length: 8 }, (_, row) => Array.from({ length: 8 }, (_, col) =>
        colors.toRgb(threats.getOpacityColor(value, options, options[`board${(row + col) % 2 ? "Dark" : "Light"}${theme}`]))
      ));
      const pixels = threats.getThreatPixels(grid, 0);
      const light = colors.fromRgb([...pixels.slice((16 * 256 + 16) * 4, (16 * 256 + 16) * 4 + 3)]);
      const dark = colors.fromRgb([...pixels.slice((16 * 256 + 48) * 4, (16 * 256 + 48) * 4 + 3)]);
      const contrast = light.l - dark.l;
      assert.ok(Math.abs(contrast - originalContrast * (1 - options.threatMaxMixPercent / 100)) < 0.003);
      contrasts.push(contrast);
    }
    assert.ok(Math.abs(contrasts[0] - contrasts[1]) < 0.003);
  }
});

test("blend mode settings survive saving and reject unsupported values", () => {
  assert.equal(settings.normalize().threatBlendMode, "normal");
  for (const mode of ["oklab", "normal", "multiply", "screen", "overlay", "soft-light", "hard-light", "darken", "lighten", "difference"]) {
    const normalized = settings.normalize({ threatBlendMode: mode });
    assert.equal(normalized.threatBlendMode, mode);
    assert.equal(settings.normalize(JSON.parse(JSON.stringify(normalized))).threatBlendMode, mode);
  }
  for (const mode of [undefined, null, "", "invalid", "__proto__", "toString", 1, {}]) {
    const normalized = settings.normalize({ threatBlendMode: mode });
    assert.equal(normalized.threatBlendMode, settings.defaults.threatBlendMode);
    assert.equal(threats.getOpacityColor(3, normalized, "#424240"),
      threats.getOpacityColor(3, settings.defaults, "#424240"));
  }
});

test("standard blend modes follow sRGB formulas and apply strength after blending", () => {
  const base = [0.25, 0.75, 0.125].map(channel => channel * 255);
  const tint = colors.format(colors.fromRgb([0.75, 0.25, 0.75].map(channel => channel * 255)));
  const expected = {
    normal: [0.75, 0.25, 0.75],
    multiply: [0.1875, 0.1875, 0.09375],
    screen: [0.8125, 0.8125, 0.78125],
    overlay: [0.375, 0.625, 0.1875],
    "soft-light": [0.375, 0.65625, 0.234375],
    "hard-light": [0.625, 0.375, 0.5625],
    darken: [0.25, 0.25, 0.125],
    lighten: [0.75, 0.75, 0.75],
    difference: [0.5, 0.5, 0.625]
  };
  for (const [threatBlendMode, blended] of Object.entries(expected)) {
    for (const threatMaxMixPercent of [0, 30, 100]) {
      const options = { ...settings.defaults, threatBlendMode, threatMaxMixPercent, whitePieceColor: tint, blackPieceColor: tint };
      for (const strength of [0, 1, 5, 8]) {
        const amount = Math.min(strength / 5, 1) * threatMaxMixPercent / 100;
        for (const sign of [-1, 1]) {
          const result = colors.toRgb(threats.getOpacityColor(sign * strength, options, base));
          result.forEach((channel, index) => {
            const expectedChannel = base[index] + (blended[index] * 255 - base[index]) * amount;
            assert.ok(Math.abs(channel - expectedChannel) < 0.001, `${threatBlendMode}, ${sign * strength}, channel ${index}`);
          });
        }
      }
    }
  }
});

test("soft light uses the square root branch on bright backgrounds", () => {
  const gray = colors.format(colors.fromRgb([191.25, 191.25, 191.25]));
  const options = { ...settings.defaults, threatBlendMode: "soft-light", threatMaxMixPercent: 100, whitePieceColor: gray };
  const result = colors.toRgb(threats.getOpacityColor(5, options, gray));
  const expected = (0.75 + 0.5 * (Math.sqrt(0.75) - 0.75)) * 255;
  result.forEach(channel => assert.ok(Math.abs(channel - expected) < 0.001));
});

test("z shortcut toggles the plugin zen mode and ignores text inputs", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const source = readFileSync(join(__dirname, "content.js"), "utf8");
  const handler = source.match(/function handleZenShortcut\(event\) \{[\s\S]*?\n  \}/)?.[0];
  assert.ok(handler, "the plugin zen shortcut handler is present");
  const toggles = [];
  let zenMode = false;
  const context = vm.createContext({
    settings: { enabled: true },
    zenBoard: {},
    document: { documentElement: { hasAttribute: () => zenMode } },
    setZenMode: enabled => { zenMode = enabled; toggles.push(enabled); },
  });
  const handle = vm.runInContext(`${handler}\nhandleZenShortcut`, context);
  const keyEvent = properties => ({
    key: "z",
    target: {},
    repeat: false,
    prevented: false,
    stopped: false,
    preventDefault() { this.prevented = true; },
    stopImmediatePropagation() { this.stopped = true; },
    ...properties,
  });

  const enable = keyEvent();
  handle(enable);
  assert.deepEqual(toggles, [true]);
  assert.equal(enable.prevented, true);
  assert.equal(enable.stopped, true);

  handle(keyEvent());
  assert.deepEqual(toggles, [true, false]);
  handle(keyEvent({ target: { tagName: "INPUT" } }));
  handle(keyEvent({ target: { isContentEditable: true } }));
  handle(keyEvent({ ctrlKey: true }));
  handle(keyEvent({ repeat: true }));
  context.zenBoard = null;
  handle(keyEvent());
  assert.deepEqual(toggles, [true, false]);
});

test("a shortcut toggles the analysis display and ignores text inputs and auto-disabled games", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const source = readFileSync(join(__dirname, "content.js"), "utf8");
  const handler = source.match(/function handleZenShortcut\(event\) \{[\s\S]*?\n  \}/)?.[0];
  assert.ok(handler, "the plugin shortcut handler is present");
  const toggles = [];
  const stored = [];
  let autoDisabled = false;
  const context = vm.createContext({
    settings: { enabled: true, analysisEnabled: true },
    zenBoard: {},
    document: { documentElement: {} },
    normalize: value => value,
    apply: () => toggles.push(context.settings.analysisEnabled),
    isAnalysisAutoDisabled: () => autoDisabled,
    chrome: { storage: { local: { set: value => stored.push(value.analysisEnabled) } } },
  });
  const handle = vm.runInContext(`${handler}\nhandleZenShortcut`, context);
  const keyEvent = properties => ({
    key: "a",
    target: {},
    repeat: false,
    prevented: false,
    stopped: false,
    preventDefault() { this.prevented = true; },
    stopImmediatePropagation() { this.stopped = true; },
    ...properties,
  });

  const disable = keyEvent();
  handle(disable);
  assert.deepEqual(toggles, [false]);
  assert.deepEqual(stored, [false]);
  assert.equal(disable.prevented, true);
  assert.equal(disable.stopped, true);

  handle(keyEvent());
  assert.deepEqual(toggles, [false, true]);
  assert.deepEqual(stored, [false, true]);
  handle(keyEvent({ target: { tagName: "INPUT" } }));
  handle(keyEvent({ target: { isContentEditable: true } }));
  handle(keyEvent({ ctrlKey: true }));
  handle(keyEvent({ repeat: true }));
  autoDisabled = true;
  const ignored = keyEvent();
  handle(ignored);
  assert.deepEqual(toggles, [false, true]);
  assert.equal(ignored.prevented, false);
  assert.equal(ignored.stopped, false);
});

test("analysis is unconditionally disabled in human games and its popup override is removed", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const source = readFileSync(join(__dirname, "content.js"), "utf8");
  const isHumanGame = source.match(/function isHumanGame\(\) \{[\s\S]*?\n  \}/)?.[0];
  const analysisGuard = source.match(/function isAnalysisAutoDisabled\(\) \{[\s\S]*?\n  \}/)?.[0];
  assert.ok(isHumanGame && analysisGuard, "the human-game analysis guard is present");

  const state = { round: true, finished: false, liveControls: true, botGame: false, botPlayer: false };
  const context = vm.createContext({
    settings: { analysisAutoDisableVsHumans: false },
    document: {
      querySelector(selector) {
        if (selector === ".bot-game, .bot-game__board") return state.botGame ? {} : null;
        if (selector === ".lfs-maia-game-page[data-lfs-self-play].round") return state.selfPlay ? {} : null;
        if (selector === ".round__app") return state.round ? {} : null;
        if (selector === ".rcontrols .rematch, .game__meta__result, .round__app .game-over") return state.finished ? {} : null;
        if (selector === ".round__app .resign, .round__app .abort, .round__app .act-confirm") return state.liveControls ? {} : null;
        return null;
      },
      querySelectorAll() {
        return state.botPlayer ? [{ classList: { contains: name => name === "bot" }, querySelector: () => null }] : [];
      },
    },
  });
  vm.runInContext(`${isHumanGame}\n${analysisGuard}\nglobalThis.isAnalysisAutoDisabled = isAnalysisAutoDisabled;`, context);

  assert.equal(context.isAnalysisAutoDisabled(), true, "the old false setting cannot enable analysis in a live human game");
  state.selfPlay = true;
  assert.equal(context.isAnalysisAutoDisabled(), false, "local Self Play can show a resignation flag without blocking previews");
  state.selfPlay = false;
  state.finished = true;
  assert.equal(context.isAnalysisAutoDisabled(), false, "finished human games allow analysis again");
  state.finished = false;
  state.botGame = true;
  assert.equal(context.isAnalysisAutoDisabled(), false, "bot games are not classified as human games");
  state.botGame = false;
  state.botPlayer = true;
  assert.equal(context.isAnalysisAutoDisabled(), false, "games against bot accounts are not classified as human games");

  const movePreviewSettings = source.match(/function getMovePreviewSettings\(\) \{[\s\S]*?\n  \}/)?.[0];
  assert.ok(movePreviewSettings, "move preview settings are gated separately");
  const previewContext = vm.createContext({
    settings: { userArrowMode: "rightClickPreview" },
    lastAnalysisAutoDisabled: true,
  });
  vm.runInContext(`${movePreviewSettings}\nglobalThis.get = getMovePreviewSettings;`, previewContext);
  assert.equal(previewContext.get().userArrowMode, "normal", "move previews are disabled during human games");
  previewContext.lastAnalysisAutoDisabled = false;
  assert.equal(previewContext.get().userArrowMode, "rightClickPreview", "move preview settings return after the game");

  const popup = readFileSync(join(__dirname, "popup.html"), "utf8");
  assert.doesNotMatch(popup, /data-setting="analysisAutoDisableVsHumans"/);
  assert.equal(Object.hasOwn(globalThis.LichessSettings.defaults, "analysisAutoDisableVsHumans"), false);

  const toolbarSync = source.match(/function syncAnalysisToolbar\(\) \{[\s\S]*?\n  \}/)?.[0];
  assert.ok(toolbarSync, "the lower analysis toolbar sync is present");
  const attached = [];
  let humanGame = true;
  const toolbar = { isConnected: true, remove() { this.isConnected = false; } };
  let zenRemoved = false;
  const toolbarContext = vm.createContext({
    settings: { enabled: true, analysisEnabled: true },
    isAnalysisAutoDisabled: () => humanGame,
    analysisToolbar: toolbar,
    zenToggle: { remove() { zenRemoved = true; } },
    analysisEnabledInput: { checked: false },
    analysisInputs: new Map(),
    analysisRows: new Map(),
    document: { documentElement: { append(element) { attached.push(element); element.isConnected = true; } } },
  });
  vm.runInContext(`${toolbarSync}\nglobalThis.sync = syncAnalysisToolbar;`, toolbarContext);
  toolbarContext.sync();
  assert.equal(toolbar.isConnected, false, "the lower analysis menu is removed during a live human game");
  assert.equal(zenRemoved, false, "the Zen button stays visible during a live human game");
  humanGame = false;
  toolbarContext.sync();
  assert.equal(attached.includes(toolbar), true, "the analysis menu returns after the game");
  assert.equal(zenRemoved, false, "restoring the analysis menu does not replace the Zen button");
});

test("zen layout observer recenters on class-only puzzle layout changes", () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const source = readFileSync(join(__dirname, "content.js"), "utf8");
  const match = source.match(/const hasLayoutMutation = records\.some\(record => \{([\s\S]*?)\n    \}\);/);
  assert.ok(match, "the production layout-mutation filter is present");
  const context = vm.createContext({
    targetElement: record => record.target,
    isTransientOverlayNode: () => false,
    isInsideTransientOverlay: () => false,
    isZenClockMutation: () => false,
    isZenMaterialMutation: () => false,
    isZenOverlayMutation: () => false,
    containsMatchingElement: () => false,
    boardMountSelector: ".cg-wrap",
    zenResizeObserver: null,
  });
  const hasLayoutMutation = vm.runInContext(`(record, zenMode) => {${match[1]}}`, context);
  const puzzleTarget = insideBoard => ({
    matches: selector => selector.includes(".puzzle"),
    closest: selector => selector === "cg-board" ? (insideBoard ? {} : null)
      : selector.includes(".puzzle") ? {} : null,
  });
  const classMutation = target => ({
    type: "attributes",
    attributeName: "class",
    target,
    addedNodes: [],
    removedNodes: [],
  });

  assert.equal(hasLayoutMutation(classMutation(puzzleTarget(false)), true), true);
  assert.equal(hasLayoutMutation(classMutation(puzzleTarget(true)), true), false);
  assert.equal(hasLayoutMutation({ ...classMutation(puzzleTarget(false)), attributeName: "style" }, true), false);
});

test("all blend modes produce finite in-gamut colors at black and white boundaries", () => {
  for (const threatBlendMode of ["normal", "multiply", "screen", "overlay", "soft-light", "hard-light", "darken", "lighten", "difference"]) {
    for (const base of ["#000000", "#ffffff", "#808080"]) {
      for (const tint of ["#000000", "#ffffff", "#808080"]) {
        const options = { ...settings.defaults, threatBlendMode, threatMaxMixPercent: 100, whitePieceColor: tint, blackPieceColor: tint };
        for (const value of [-5, 5]) {
          const channels = colors.toRgb(threats.getOpacityColor(value, options, base));
          assert.ok(channels.every(channel => Number.isFinite(channel) && channel >= -0.001 && channel <= 255.001));
          assert.equal(colors.toHex(threats.getOpacityColor(0, options, base)), base);
        }
      }
    }
  }
});

test("board SVG rendering preserves piece masks and round king fields", { skip: ![
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
].some(path => path && require("node:fs").existsSync(path)) }, async t => {
  const { spawn } = require("node:child_process");
  const { createServer } = require("node:http");
  const { existsSync, mkdtempSync, readFileSync, rmSync } = require("node:fs");
  const { tmpdir } = require("node:os");
  const { join } = require("node:path");
  const root = __dirname;
  const chromePath = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
  ].find(path => path && existsSync(path));
  const source = readFileSync(join(root, "selected-piece-wedge.js"), "utf8");
  const marker = "  documentObserver = new MutationObserver";
  assert.ok(source.includes(marker), "the production board logic exposes its renderer before installing observers");
  const testSource = source.replace(marker, `
    globalThis.testing = {
      readPosition,
      observeBoard,
      renderBoard,
      observedBoards,
      renderForTest(board) {
        observeBoard(board);
        const entry = observedBoards.get(board);
        if (entry.frame) cancelAnimationFrame(entry.frame);
        entry.frame = 0;
        renderBoard(board, entry);
      },
      renderMoveOutline,
      renderMovePreviewPiece,
      clearMovePreviewPiece,
      createHighlightLineMask,
      updateDefenseHighlight,
      advanceDefenseCascade,
      renderThreatSegmentsInto,
      renderThreatArcs,
      clearDefenseHighlights,
      updatePinnedPieceOutlineFilters,
      configure(value) { settings = value; },
    };
    return;
${marker}`);
  const requestedAssets = new Set();
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/extension.css"><style>
    * { box-sizing: border-box; }
    html, body { width: 512px; height: 512px; margin: 0; overflow: hidden; }
    .cg-wrap { position: relative; width: 512px; height: 512px; }
    cg-board { position: absolute; inset: 0; display: block; width: 512px; height: 512px; overflow: hidden; background: #dddddd; }
    square { position: absolute; z-index: 1; display: block; width: 12.5%; height: 12.5%; }
    piece { position: absolute; z-index: 2; display: block; width: 12.5%; height: 12.5%; }
    svg[data-lfs-board-overlay] { position: absolute !important; inset: 0 !important; width: 100% !important; height: 100% !important; }
  </style></head><body><div class="is2d"><div class="cg-wrap orientation-white"><cg-board>
    <square class="selected" style="left:50%;top:50%"></square>
    <piece class="white pawn" style="left:50%;top:50%"></piece>
    <piece class="white knight" style="left:62.5%;top:25%"></piece>
  </cg-board></div></div>
  <style>:root { --lfs-white-piece-color:#35608d; --lfs-black-piece-color:#35608d;
    --lfs-piece-wp:url('/cage/cage_p.svg'); --lfs-piece-wn:url('/cage/cage_n.svg'); }</style>
  <script>window.chrome = { runtime: { getURL: path => location.origin + '/' + path } };</script>
  <script src="/colors.js"></script><script src="/settings.js"></script><script src="/king-movement-fields.js"></script>
    <script src="/ui-icons.js"></script><script src="/board-overlay.js"></script><script src="/highlight-line-preview.js"></script><script src="/threat-coding.js"></script><script src="/board-hover-cursor.js"></script><script src="/move-preview-motion.js"></script><script src="/selected-piece-wedge.js"></script>
  </body></html>`;
  const server = createServer((request, response) => {
    const path = new URL(request.url, "http://localhost").pathname;
    response.setHeader("Cache-Control", "no-store");
    if (path === "/") {
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      response.end(html);
      return;
    }
    if (["/board-flip.mjs", "/dist/maia-board.js", "/ui-icons.js", "/board-overlay.js", "/highlight-line-preview.js", "/colors.js", "/settings.js", "/king-movement-fields.js", "/threat-coding.js", "/move-preview-motion.js", "/board-hover-cursor.js"].includes(path)) {
      response.setHeader("Content-Type", "text/javascript; charset=utf-8");
      response.end(readFileSync(join(root, path.slice(1))));
      return;
    }
    if (path === "/extension.css") {
      response.setHeader("Content-Type", "text/css; charset=utf-8");
      response.end(readFileSync(join(root, path.slice(1))));
      return;
    }
    if (path === "/selected-piece-wedge.js") {
      response.setHeader("Content-Type", "text/javascript; charset=utf-8");
      response.end(testSource);
      return;
    }
    if (/^\/dist\/figure-radii\/\w+\.json$/.test(path)) {
      requestedAssets.add(path);
      response.setHeader("Content-Type", "application/json");
      response.end(readFileSync(join(root, path.slice(1))));
      return;
    }
    if (/^\/cage\/cage_[pnbrq]\.svg$/.test(path) || /^\/system_rund(?:_[234])?\/b[kqrbn]\.svg$/.test(path)
      || /^\/system_rund(?:_[234])?\/bp_2\.svg$/.test(path) || /^\/system_eckig\/[bw][kqrbnp](?:_2)?\.svg$/.test(path)) {
      requestedAssets.add(path);
      response.setHeader("Content-Type", "image/svg+xml");
      response.end(readFileSync(join(root, path.slice(1))));
      return;
    }
    response.writeHead(404).end();
  });
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", error => error ? reject(error) : resolve()));
  const profile = mkdtempSync(join(tmpdir(), "lfs-cage-mask-"));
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
      "--headless=new", ...(process.env.LFS_TEST_GPU === "1" ? [] : ["--disable-gpu"]), "--no-first-run", "--no-default-browser-check", "--no-sandbox",
      "--remote-allow-origins=*", `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`,
      "--window-size=512,512", `http://127.0.0.1:${server.address().port}/`
    ], { stdio: "ignore" });
    const versionUrl = `http://127.0.0.1:${debugPort}/json/version`;
    let page;
    for (let attempt = 0; attempt < 100; attempt++) {
      if (browser.exitCode !== null) throw new Error(`Chromium exited with ${browser.exitCode}`);
      try {
        const targets = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then(response => response.json());
        page = targets.find(target => target.type === "page");
        if (page) break;
      } catch {}
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.ok(page, `Chromium DevTools did not start at ${versionUrl}`);
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", reject, { once: true });
    });
    let nextCommandId = 0;
    const pending = new Map();
    const runtimeErrors = [];
    socket.addEventListener("message", event => {
      const message = JSON.parse(event.data);
      if (message.method === "Runtime.exceptionThrown") runtimeErrors.push(
        message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
      if (!message.id) return;
      const request = pending.get(message.id);
      if (!request) return;
      pending.delete(message.id);
      if (message.error) request.reject(new Error(message.error.message));
      else request.resolve(message.result);
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++nextCommandId;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
      const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      return result.result.value;
    };
    await send("Page.enable");
    await send("Runtime.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 512, height: 512, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/` });
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        if (await evaluate("Boolean(window.testing)")) break;
      } catch {}
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal(await evaluate("Boolean(window.testing)"), true, "the browser loaded the production renderer");
    await t.test("Lichess board coordinates stay hidden outside the local Maia game", async () => {
      const displays = await evaluate(`(() => {
        const fixture = document.createElement('div');
        const labels = '<coords class="ranks"><coord>8</coord></coords>'
          + '<coords class="files"><coord>a</coord></coords>'
          + '<coords class="squares"><coord>a8</coord></coords>';
        const board = '<div class="cg-wrap"><cg-container><cg-board></cg-board>' + labels + '</cg-container></div>';
        const layouts = ['round', 'puzzle', 'analyse', 'board-editor', 'mini-game', 'lfs-maia-game-page'];
        fixture.innerHTML = layouts.map(layout => '<div class="' + layout + '">' + board + '</div>').join('');
        document.body.append(fixture);
        const result = Array.from(fixture.children, layout =>
          Array.from(layout.querySelectorAll('coords, coord'), label => getComputedStyle(label).display === 'none'));
        fixture.remove();
        return result;
      })()`);
      assert.deepEqual(displays, [
        ...Array.from({ length: 5 }, () => Array(6).fill(true)),
        Array(6).fill(false)
      ]);
    });
    await t.test("live mini boards scroll with independent, size-adjusted timelines", async () => {
      const source = readFileSync(join(root, "content.js"), "utf8");
      const result = await evaluate(`(async () => {
        const frame = document.createElement('iframe');
        frame.style.cssText = 'position:fixed;left:0;top:0;width:500px;height:300px';
        document.body.append(frame);
        const win = frame.contentWindow;
        const doc = win.document;
        win.LichessSettings = { ...LichessSettings, defaults: { ...LichessSettings.defaults, zenClockShowTimeOnlyWhenLow: false } };
        win.postMessage = () => {};
        win.chrome = {
          runtime: { onMessage: { addListener() {} } },
          storage: { local: { get() {} }, onChanged: { addListener() {} } }
        };
        const tick = () => new Promise(resolve => win.requestAnimationFrame(() => win.requestAnimationFrame(resolve)));
        const game = (id, width, time) => {
          const element = doc.createElement('a');
          element.className = 'mini-game';
          element.dataset.live = id;
          element.href = '/' + id + '/white';
          element.style.display = 'block';
          element.innerHTML = '<div class="mini-game__clock">' + time + '</div>'
            + '<div class="cg-wrap orientation-white" style="width:' + width + 'px;height:' + width + 'px">'
            + '<cg-board style="display:block;width:100%;height:100%"></cg-board></div>'
            + '<div class="mini-game__clock">' + time + '</div>';
          return element;
        };
        try {
          const style = doc.createElement('style');
          style.textContent = ${JSON.stringify(readFileSync(join(root, "extension.css"), "utf8"))};
          doc.head.append(style);
          win.eval(${JSON.stringify(source)});
          const list = doc.createElement('main');
          list.style.cssText = 'height:120px;overflow:auto';
          const a = game('game0001', 140, '5:00');
          const b = game('game0002', 480, '1:00');
          b.querySelector('.cg-wrap').className = 'cg-wrap orientation-black';
          list.append(a, b);
          doc.body.append(list);
          await tick();
          const games = [a,b];
          const geometry = () => games.map(game => {
            const board = game.querySelector('cg-board').getBoundingClientRect();
            const bar = game.querySelector('.lfs-zen-clock-bar').getBoundingClientRect();
            const fill = game.querySelector('.lfs-zen-clock-fill');
            return { top: board.top, offset: bar.top - board.top, width: bar.width,
              stroke: parseFloat(win.getComputedStyle(fill).strokeWidth),
              color: fill.closest('.lfs-zen-clock').dataset.playerColor };
          });
          const progress = () => games.map(game => [...game.querySelectorAll('.lfs-zen-clock-fill')]
            .map(path => path.getAttribute('stroke-dasharray')));
          const before = geometry();
          list.scrollTop = 67;
          const after = geometry();
          a.querySelector('.mini-game__clock').firstChild.data = '2:30';
          b.querySelector('.mini-game__clock').firstChild.data = '0:15';
          await tick();
          const updated = progress();
          const gradients = new Set([...list.querySelectorAll('linearGradient')].map(g => g.id)).size;
          const wrapper = a.querySelector('.cg-wrap');
          wrapper.style.width = wrapper.style.height = '480px';
          await tick();
          await tick();
          const resized = geometry()[0];
          list.scrollTop = 0;
          const clock = a.querySelector('.mini-game__clock');
          clock.classList.add('running');
          // The stroke skips changes below 0.01% (30 ms on this five-minute clock).
          for (let n = 0; n < 8 && parseFloat(progress()[0][0]) === 50; n++) await tick();
          const running = progress();
          clock.classList.remove('running');
          a.dataset.live = 'game0003';
          await tick();
          const reused = progress();
          b.querySelectorAll('.mini-game__clock').forEach(clock => clock.remove());
          await tick();
          return { before, after, updated, gradients, resized, running, reused, finished: progress() };
        } finally {
          frame.remove();
        }
      })()`);
      for (const [i, board] of result.before.entries()) {
        assert.equal(result.after[i].top, board.top - 67);
        assert.equal(result.after[i].offset, board.offset, "no animation frame needed to catch up");
        assert.ok(board.offset < 0 && board.offset > -10 && board.width > [140, 480][i]);
      }
      assert.ok(result.before[0].stroke > 0 && result.before[0].stroke < result.before[1].stroke);
      assert.deepEqual(result.before.map(b => b.color), ["black", "white"]);
      assert.equal(result.gradients, 4);
      assert.equal(result.resized.stroke, result.before[1].stroke);
      assert.equal(result.resized.width, result.before[1].width);
      assert.ok(parseFloat(result.running[0][0]) < 50);
      assert.deepEqual(result.running[1], result.updated[1]);
      assert.deepEqual(result.updated, [["50 100", "100 100"], ["25 100", "100 100"]]);
      assert.deepEqual(result.reused, [["100 100", "100 100"], ["25 100", "100 100"]]);
      assert.deepEqual(result.finished, [["100 100", "100 100"], []]);
    });
    await t.test("spectator timelines follow the selected live game on the same page", async () => {
      const source = readFileSync(join(root, "content.js"), "utf8");
      const result = await evaluate(`(async () => {
        const frame = document.createElement('iframe');
        document.body.append(frame);
        const win = frame.contentWindow;
        const doc = win.document;
        win.LichessSettings = { ...LichessSettings, defaults: { ...LichessSettings.defaults, zenClockShowTimeOnlyWhenLow: false } };
        win.postMessage = () => {};
        win.chrome = {
          runtime: { onMessage: { addListener() {} } },
          storage: { local: { get() {} }, onChanged: { addListener() {} } }
        };
        const tick = () => new Promise(resolve => win.requestAnimationFrame(() => win.requestAnimationFrame(resolve)));
        const game = (id, width, time) => {
          const element = doc.createElement('a');
          element.className = 'mini-game';
          element.dataset.live = id;
          element.href = '/' + id + '/white';
          element.style.display = 'block';
          element.innerHTML = '<div class="mini-game__clock">' + time + '</div>'
            + '<div class="cg-wrap orientation-white" style="width:' + width + 'px;height:' + width + 'px">'
            + '<cg-board style="display:block;width:100%;height:100%"></cg-board></div>'
            + '<div class="mini-game__clock">' + time + '</div>';
          return element;
        };
        const rows = () => [...doc.querySelectorAll('#lfs-zen-clock-overlay .lfs-zen-clock')].map(row => ({
          hidden: row.hidden, time: row.querySelector('.lfs-zen-clock-time').textContent,
          progress: row.querySelector('.lfs-zen-clock-fill').getAttribute('stroke-dasharray')
        }));
        try {
          win.eval(${JSON.stringify(source)});
          doc.documentElement.setAttribute('data-lfs-zen-mode', '');
          const main = doc.createElement('main');
          const featured = game('game0001', 140, '5:00');
          const other = game('game9999', 90, '9:00');
          main.append(featured, other);
          doc.body.append(main);
          await tick();
          for (const clock of featured.querySelectorAll('.mini-game__clock')) clock.firstChild.data = '2:30';
          await tick();
          const before = rows();
          const next = game('game0002', 140, '1:00');
          featured.replaceWith(next);
          await tick();
          const replaced = rows();
          const clocks = next.querySelectorAll('.mini-game__clock');
          for (const clock of clocks) clock.firstChild.data = '0:30';
          await tick();
          const countedDown = rows();
          next.dataset.live = 'game0003';
          await tick();
          const reused = rows();
          for (const clock of clocks) clock.replaceWith(doc.createElement('span'));
          await tick();
          const finished = rows();
          return { before, replaced, countedDown, reused, finished };
        } finally {
          frame.remove();
        }
      })()`);
      const both = (time, progress) => Array.from({ length: 2 }, () => ({ hidden: false, time, progress }));
      assert.deepEqual(result.before, both("2:30", "50 100"));
      assert.deepEqual(result.replaced, both("1:00", "100 100"));
      assert.deepEqual(result.countedDown, both("0:30", "50 100"));
      assert.deepEqual(result.reused, both("0:30", "100 100"));
      assert.deepEqual(result.finished.map(row => row.hidden), [true, true], "neighboring clocks never replace the finished game's clocks");
    });
    const capture = async (x, y, orientation, baselineData = null, assetPath = "/system_rund/bp_2.svg") => {
      const screenshot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
      const baselineSrc = baselineData ? `data:image/png;base64,${baselineData}` : null;
      return evaluate(`(async () => {
        const image = new Image(); image.src = ${JSON.stringify(`data:image/png;base64,${screenshot.data}`)}; await image.decode();
        const canvas = document.createElement('canvas'); canvas.width = canvas.height = 560;
        const ctx = canvas.getContext('2d'); ctx.drawImage(image,0,0);
        const data = ctx.getImageData(0,0,560,560).data;
        let baseline=null;
        const baselineSrc=${JSON.stringify(baselineSrc)};
        if(baselineSrc) {
          const before=new Image();before.src=baselineSrc;await before.decode();
          const beforeCanvas=document.createElement('canvas');beforeCanvas.width=beforeCanvas.height=560;
          const beforeCtx=beforeCanvas.getContext('2d');beforeCtx.drawImage(before,0,0);
          baseline=beforeCtx.getImageData(0,0,560,560).data;
        }
        const pixel = (x,y) => [...data.slice((y*560+x)*4,(y*560+x)*4+3)];
        const border = [];
        for (let offset=1;offset<139;offset++) {
          border.push(pixel(${x}-35+offset,${y}-34), pixel(${x}-35+offset,${y}+104),
            pixel(${x}-34,${y}-35+offset), pixel(${x}+104,${y}-35+offset));
        }
        let redPixels = 0;
        for(let y=${y}-30;y<${y}+100;y++) for(let x=${x}-30;x<${x}+100;x++) {
          const p=pixel(x,y); if(p[0]>p[1]+25 && p[0]>p[2]+25) redPixels++;
        }
        // Independent asset silhouette, covering every angle used by either bounce animation.
        const maskCanvas=document.createElement('canvas'); maskCanvas.width=maskCanvas.height=140;
        const maskCtx=maskCanvas.getContext('2d');
        const asset=new Image(); asset.src=${JSON.stringify(assetPath)}; await asset.decode();
        const baseAngle=${orientation === "white" ? 180 : 0};
        for(let angle=baseAngle-5;angle<=baseAngle+5;angle++) {
          maskCtx.save(); maskCtx.translate(70,70); maskCtx.rotate(angle*Math.PI/180);
          maskCtx.drawImage(asset,-35,-35,70,70); maskCtx.restore();
        }
        const alpha=maskCtx.getImageData(0,0,140,140).data;
        const allowed=new Uint8Array(140*140);
        // 2px dilation + 3 sigma of the 2px blur + 2px rasterization tolerance.
        for(let py=0;py<140;py++) for(let px=0;px<140;px++) if(alpha[(py*140+px)*4+3]>0) {
          for(let dy=-10;dy<=10;dy++) for(let dx=-10;dx<=10;dx++) {
            const ax=px+dx,ay=py+dy;
            if(ax>=0&&ay>=0&&ax<140&&ay<140) allowed[ay*140+ax]=1;
          }
        }
        let outsidePixels=0, contaminatedPixels=0, maxOutsideRedExcess=0, changedOutsidePixels=0, maxOutsideDelta=0;
        const examples=[],changeExamples=[];
        for(let py=0;py<140;py++) for(let px=0;px<140;px++) if(!allowed[py*140+px]) {
          outsidePixels++;
          const p=pixel(${x}-35+px,${y}-35+py);
          // The selected-square background is valid; detect red tint, not its green/gray fill.
          const excess=p[0]-Math.max(p[1],p[2]);
          maxOutsideRedExcess=Math.max(maxOutsideRedExcess,excess);
          if(excess>2) { contaminatedPixels++; if(examples.length<3) examples.push([px,py,...p]); }
          if(baseline) {
            const offset=(((${y}-35+py)*560+${x}-35+px)*4);
            const delta=Math.max(Math.abs(p[0]-baseline[offset]),Math.abs(p[1]-baseline[offset+1]),Math.abs(p[2]-baseline[offset+2]));
            maxOutsideDelta=Math.max(maxOutsideDelta,delta);
            if(delta>3) { changedOutsidePixels++;if(changeExamples.length<3)changeExamples.push([px,py,delta]); }
          }
        }
        return { border, redPixels, outsidePixels, contaminatedPixels, maxOutsideRedExcess, examples,
          changedOutsidePixels,maxOutsideDelta,changeExamples };
      })()`);
    };
    await t.test("selected pinned black b2 pawn renders from the complete board position", async t => {
      try {
        await send("Emulation.setDeviceMetricsOverride", { width:560,height:560,deviceScaleFactor:1,mobile:false });
        await evaluate(`(() => {
          document.body.setAttribute('data-board','blue');
          document.body.innerHTML='<div class="is2d main-board"><div class="cg-wrap orientation-black manipulable"><cg-container><cg-board class="turn-black">'
            + '<square class="selected" data-key="b2" style="left:75%;top:12.5%"></square>'
            + '<piece class="black king" data-key="a1" style="left:87.5%;top:0%"></piece>'
            + '<piece class="black pawn" data-key="b2" style="left:75%;top:12.5%"></piece>'
            + '<piece class="white bishop" data-key="g7" style="left:12.5%;top:75%"></piece>'
            + '</cg-board><svg class="cg-shapes"></svg><svg class="cg-custom-svgs"></svg></cg-container></div></div>';
          const native=document.createElement('style');
          native.textContent='.cg-wrap{position:relative}cg-container{position:absolute;inset:0;width:100%;height:100%;display:block}cg-board{position:absolute;top:0;left:0;line-height:0}cg-board square{position:absolute;top:0;left:0;width:12.5%;height:12.5%;pointer-events:none}cg-board square.selected{background-color:rgb(20 85 30 / .5)}cg-board piece{position:absolute;top:0;left:0;width:12.5%;height:12.5%;background-size:cover;z-index:2;will-change:transform;pointer-events:none;color-scheme:light only}html:not(.transp) body:not(.simple-board) cg-board piece,html:not(.transp) body:not(.simple-board) cg-board square{filter:brightness(.9025)}';
          document.head.insertBefore(native,document.querySelector('link[href="/extension.css"]'));
          const style=document.createElement('style');
          style.textContent='html,body,.cg-wrap,cg-container,cg-board{width:560px!important;height:560px!important} cg-board{background:#ddd!important} piece,square{width:70px!important;height:70px!important} :root{--lfs-piece-bp:url("/system_eckig/bp_2.svg");--lfs-black-piece-color:oklch(0.3 0 0);--lfs-white-piece-color:oklch(0.9 0 0)}';
          document.head.append(style);
          testing.configure(LichessSettings.normalize({
            enabled:true,pieceSet:'system_eckig',complexPawn:true,selectedPieceWedgeEnabled:true,selectedPieceWedgeOnlySelected:true,
            moveDotsPlayerColor:true,threatenedPieceOutlineEnabled:false,defenseCirclesEnabled:false,
            pinnedPieceOutlineEnabled:true,pinnedPieceOutlineUsePlayerColor:false,
            pinnedPieceOutlineColor:'oklch(0.627955 0.257683 29.233885)',pinnedPieceOutlineWidthPx:4,
            pinnedPieceOutlineOpacity:50,pinnedPieceOutlineBlurPx:2
          }));
          testing.updatePinnedPieceOutlineFilters();
        })()`);

        const initial = await evaluate(`(() => {
          const board=document.querySelector('.main-board .cg-wrap.orientation-black cg-board');
          const parsed=testing.readPosition(board);
          const key=piece=>piece&&piece.color+piece.type;
          return {
            orientation:board.closest('.cg-wrap').className,blackOrientation:parsed.blackOrientation,
            selected:parsed.selected,pieces:[key(parsed.position[0][7]),key(parsed.position[1][6]),key(parsed.position[6][1])],
            keys:[...board.querySelectorAll(':scope > piece')].map(piece=>piece.dataset.key)
          };
        })()`);
        assert.equal(initial.blackOrientation,true);
        assert.deepEqual(initial.selected,{row:1,col:6});
        assert.deepEqual(initial.pieces,["bking","bpawn","wbishop"]);
        assert.deepEqual(initial.keys,["a1","b2","g7"]);

        await send("Input.dispatchMouseEvent",{type:"mouseMoved",x:550,y:550});
        for(const pinned of [true,false]) for(const selected of [true,false]) {
          const description=`pin=${pinned}, selected=${selected}`;
          const state=await evaluate(`(() => {
            const board=document.querySelector('.main-board .cg-wrap.orientation-black cg-board');
            const pawn=board.querySelector(':scope > piece.black.pawn[data-key="b2"]');
            const bishop=board.querySelector(':scope > piece.white.bishop');
            const square=board.querySelector(':scope > square[data-key="b2"]');
            bishop.dataset.key=${JSON.stringify(pinned?'g7':'h7')};
            bishop.style.left=${JSON.stringify(pinned?'12.5%':'0%')};
            square.classList.toggle('selected',${selected});
            testing.renderForTest(board);
            const parsed=testing.readPosition(board);
            return {
              boardClass:board.className,
              boardAttributes:Object.fromEntries([...board.attributes].map(attribute=>[attribute.name,attribute.value])),
              orientation:board.closest('.cg-wrap').className,
              pawnClass:pawn.className,pawnKey:pawn.dataset.key,pawnStyle:pawn.getAttribute('style'),
              pawnPin:pawn.getAttribute('data-lfs-pinned-piece'),filter:getComputedStyle(pawn).filter,
              mask:getComputedStyle(pawn).maskImage,pseudoMask:getComputedStyle(pawn,'::before').maskImage,
              squareClass:square.className,squareKey:square.dataset.key,selected:parsed.selected,
              position:[parsed.position[0][7]?.type,parsed.position[1][6]?.type,parsed.position[6][1]?.type],
              hover:pawn.matches(':hover'),pinFilterSvg:Boolean(document.getElementById('lfs-pinned-piece-outline-filters')),
              overlayClasses:[...board.querySelectorAll(':scope > svg')].map(svg=>svg.getAttribute('class')),
              wedgeCount:board.querySelectorAll('svg.lfs-selected-piece-wedge path').length
            };
          })()`);
          const actual=await capture(420,70,"black",null,"/system_eckig/bp_2.svg");
          const {border,...pixelSummary}=actual;
          t.diagnostic(`${description}: ${JSON.stringify({...state,pixels:pixelSummary})}`);
          assert.equal(state.hover,false,`${description}: the pointer is away from b2`);
          assert.equal(state.pawnPin,pinned?"custom":null,`${description}: production render derives the pin attribute`);
          assert.equal(state.pinFilterSvg,true,`${description}: production pin filters are installed`);
          assert.equal(state.boardAttributes["data-lfs-selected-piece-color"],selected?"b":undefined,
            `${description}: production render follows the selected square`);
          assert.deepEqual(state.selected,selected?{row:1,col:6}:null,`${description}: selected b2 is read from the real board`);
          if(pinned) {
             assert.match(state.filter,/lfs-pinned-piece-outline-custom/,description);
              assert.match(state.pseudoMask,/system_eckig\/bp_2\.svg/,description);
             assert.ok(actual.redPixels>0,`${description}: the rendered pin filter produces red pixels`);
          } else {
            assert.equal(actual.redPixels,0,`${description}: no pin outline is rendered`);
          }
        }

        for(const pinned of [true,false]) for(const selected of [true,false]) {
          await evaluate(`(() => {
            const board=document.querySelector('.main-board .cg-wrap.orientation-black cg-board');
            const bishop=board.querySelector(':scope > piece.white.bishop');
            const square=board.querySelector(':scope > square[data-key="b2"]');
            bishop.dataset.key='g7';
            bishop.style.left='12.5%';
            square.classList.toggle('selected',${selected});
            const defaults=LichessSettings.normalize({pieceSet:'system_eckig',complexPawn:true,selectedPieceWedgeEnabled:true,
              selectedPieceWedgeOnlySelected:true,moveDotsPlayerColor:true,pinnedPieceOutlineEnabled:${pinned}});
            document.documentElement.style.setProperty('--lfs-black-piece-color',defaults.blackPieceColor);
            document.documentElement.style.setProperty('--lfs-white-piece-color',defaults.whitePieceColor);
            testing.configure(defaults);
            testing.updatePinnedPieceOutlineFilters();
            testing.renderForTest(board);
          })()`);
          const actual=await capture(420,70,"black",null,"/system_eckig/bp_2.svg");
          const state=await evaluate(`(() => {
            const pawn=document.querySelector('.main-board cg-board > piece.black.pawn[data-key="b2"]');
            return {pin:pawn.getAttribute('data-lfs-pinned-piece'),defense:pawn.hasAttribute('data-lfs-defense-highlight'),
              threatened:pawn.getAttribute('data-lfs-threatened-piece'),filter:getComputedStyle(pawn).filter,
              defenseOpacity:getComputedStyle(pawn,'::after').opacity};
          })()`);
          t.diagnostic(`full default analysis pin=${pinned}, selected=${selected}: ${JSON.stringify({...state,...actual,border:undefined})}`);
          assert.equal(state.pin,pinned?'w':null);
          assert.equal(state.threatened,'b',"the underlying threat stays active in both pin states");
        }

        await evaluate(`(() => {
          const board=document.querySelector('.main-board .cg-wrap.orientation-black cg-board');
          const bishop=board.querySelector(':scope > piece.white.bishop');
          const square=board.querySelector(':scope > square[data-key="b2"]');
          bishop.dataset.key='g7';bishop.style.left='12.5%';square.classList.add('selected');
          const defaults=LichessSettings.normalize({pieceSet:'system_eckig',complexPawn:true,selectedPieceWedgeEnabled:true,
            selectedPieceWedgeOnlySelected:true,moveDotsPlayerColor:true,pinnedPieceOutlineEnabled:true});
          document.documentElement.style.setProperty('--lfs-black-piece-color',defaults.blackPieceColor);
          document.documentElement.style.setProperty('--lfs-white-piece-color',defaults.whitePieceColor);
          testing.configure(defaults);testing.updatePinnedPieceOutlineFilters();testing.renderForTest(board);
        })()`);
        const filterOn=await evaluate(`getComputedStyle(document.querySelector('.main-board cg-board > piece.black.pawn')).filter`);
        assert.match(filterOn,/lfs-pinned-piece-outline-w/);
        const baseline=(await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:false})).data;
        await evaluate(`(() => {
          const style=document.createElement('style');style.id='test-disable-pin-filter';
          style.textContent='html:not([data-lfs-disabled]) body[data-board] .is2d .cg-wrap cg-board > piece[data-lfs-pinned-piece="w"]{filter:none !important}';
          document.head.append(style);
        })()`);
        const filterOff=await capture(420,70,"black",baseline,"/system_eckig/bp_2.svg");
        t.diagnostic(`pin filter A/B (${filterOn} -> none): ${JSON.stringify({...filterOff,border:undefined})}`);
        assert.equal(filterOff.changedOutsidePixels,0,
          `the production pin filter does not tint pixels outside the pawn: ${JSON.stringify({...filterOff,border:undefined})}`);
        await evaluate("document.querySelector('#test-disable-pin-filter').remove()");

        await evaluate(`(() => {
          const rectangle=document.createElement('div');rectangle.id='test-selected-pin-rectangle';
          rectangle.style.cssText='position:absolute;left:390px;top:40px;width:130px;height:130px;background:rgba(255,0,0,.02);z-index:999;pointer-events:none';
          document.querySelector('.main-board .cg-wrap.orientation-black cg-board').append(rectangle);
        })()`);
        const control=await capture(420,70,"black",null,"/system_eckig/bp_2.svg");
        assert.ok(control.contaminatedPixels>1000,
          `the off-mask rectangle control remains detectable: ${JSON.stringify({...control,border:undefined})}`);
        t.diagnostic(`Selected-pin inset-rectangle control: ${control.contaminatedPixels} contaminated pixels, max red excess ${control.maxOutsideRedExcess}`);
      } finally {
        await send("Emulation.setDeviceMetricsOverride",{width:512,height:512,deviceScaleFactor:1,mobile:false});
        await send("Page.navigate",{url:`http://127.0.0.1:${server.address().port}/`});
        for(let attempt=0;attempt<100;attempt++) {
          if(await evaluate("Boolean(window.testing)"))break;
          await new Promise(resolve=>setTimeout(resolve,50));
        }
      }
    });
    await t.test("board cursor hover does not add red outside the pinned System Rund pawn on b2", async t => {
      try {
        await send("Emulation.setDeviceMetricsOverride", { width:600,height:600,deviceScaleFactor:1,mobile:false });
        await evaluate(`(() => {
          document.body.setAttribute('data-board','blue');
          document.body.innerHTML='<div class="is2d main-board"><div class="cg-wrap orientation-white"><cg-board><square class="selected"></square><piece class="black pawn" data-lfs-pinned-piece="custom"></piece></cg-board></div></div>';
          const piece=document.querySelector('piece'),square=document.querySelector('square');
          piece.style.left=square.style.left='70px';piece.style.top=square.style.top='420px';
          const style=document.createElement('style');
          style.textContent='html,body,.cg-wrap,cg-board{width:560px!important;height:560px!important} cg-board{background:#ddd!important} piece,square{width:70px!important;height:70px!important} :root{--lfs-piece-bp:url("/system_rund/bp_2.svg");--lfs-black-piece-color:oklch(0.3 0 0);--lfs-white-piece-color:oklch(0.9 0 0)}';
          document.head.append(style);
          testing.configure(LichessSettings.normalize({pieceSet:'system_rund',pinnedPieceOutlineColor:'oklch(0.627955 0.257683 29.233885)',pinnedPieceOutlineWidthPx:4,pinnedPieceOutlineOpacity:50,pinnedPieceOutlineBlurPx:2}));
          testing.updatePinnedPieceOutlineFilters();
        })()`);
        t.diagnostic(await evaluate(`(() => {
          const gl=document.createElement('canvas').getContext('webgl');
          const info=gl?.getExtension('WEBGL_debug_renderer_info');
          return 'GPU renderer: '+(info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):'unavailable');
        })()`));
        const cursorOptions={
          enabled:true,boardCursorEnabled:true,boardCursorOutlineEnabled:true,boardCursorPointerDotEnabled:false,
          boardCursorColor:'oklch(0.82 0.16 153)',boardCursorDiameterPx:14,boardCursorWidthPx:2.5,
          boardCursorOpacity:90,boardCursorGlowPercent:55,boardCursorInsetPercent:4,boardCursorHighlightGapsEnabled:true
        };
        const cursorOn=JSON.stringify(cursorOptions);
        const cursorOff=JSON.stringify({...cursorOptions,boardCursorEnabled:false});
        const dispatchCursorOverB2=async x=>{
          await send("Input.dispatchMouseEvent",{type:"mouseMoved",x,y:455});
          await evaluate("new Promise(resolve=>setTimeout(resolve,1000))");
          return evaluate(`(() => {
            const board=document.querySelector('body[data-board] .main-board .cg-wrap cg-board');
            const cursor=board?.querySelector(':scope > svg.lfs-board-cursor'),piece=document.querySelector('piece');
            return {
              hover:piece.matches(':hover'),attached:cursor?.parentNode===board,
              zIndex:cursor&&getComputedStyle(cursor).zIndex,opacity:cursor&&getComputedStyle(cursor).opacity,
              paths:[...cursor?.querySelectorAll('.lfs-board-cursor-glow,.lfs-board-cursor-outline,.lfs-board-cursor-highlight') ?? []].map(path=>path.getAttribute('d')),
              filter:getComputedStyle(piece).filter
            };
          })()`);
        };
        const compareOutsideMask=async (before,after)=>evaluate(`(async () => {
          const load=async source=>{const image=new Image();image.src='data:image/png;base64,'+source;await image.decode();return image;};
          const first=await load(${JSON.stringify(before)}),second=await load(${JSON.stringify(after)});
          const canvas=document.createElement('canvas');canvas.width=canvas.height=560;
          const context=canvas.getContext('2d');context.drawImage(first,0,0);const firstPixels=context.getImageData(0,0,560,560).data;
          context.clearRect(0,0,560,560);context.drawImage(second,0,0);const secondPixels=context.getImageData(0,0,560,560).data;
          const maskCanvas=document.createElement('canvas');maskCanvas.width=maskCanvas.height=140;
          const maskContext=maskCanvas.getContext('2d'),asset=new Image();asset.src='/system_rund/bp_2.svg';await asset.decode();
          for(let angle=175;angle<=185;angle++){
            maskContext.save();maskContext.translate(70,70);maskContext.rotate(angle*Math.PI/180);
            maskContext.drawImage(asset,-35,-35,70,70);maskContext.restore();
          }
          const alpha=maskContext.getImageData(0,0,140,140).data,allowed=new Uint8Array(140*140);
          for(let py=0;py<140;py++)for(let px=0;px<140;px++)if(alpha[(py*140+px)*4+3]>0){
            for(let dy=-10;dy<=10;dy++)for(let dx=-10;dx<=10;dx++){
              const ax=px+dx,ay=py+dy;if(ax>=0&&ay>=0&&ax<140&&ay<140)allowed[ay*140+ax]=1;
            }
          }
          let changedPixels=0,maxChannelDelta=0;
          for(let py=0;py<140;py++)for(let px=0;px<140;px++)if(!allowed[py*140+px]){
            let delta=0;
            for(let channel=0;channel<3;channel++){
              const offset=((py+385)*560+px+35)*4+channel;delta=Math.max(delta,Math.abs(firstPixels[offset]-secondPixels[offset]));
            }
            maxChannelDelta=Math.max(maxChannelDelta,delta);if(delta>2)changedPixels++;
          }
          return {changedPixels,maxChannelDelta};
        })()`);

        await evaluate(`LichessBoardCursor.update(LichessSettings.normalize(${cursorOn}))`);
        const pinAndCursorState=await dispatchCursorOverB2(105);
        assert.equal(pinAndCursorState.hover,true,"real pointer hover on the pinned b2 pawn");
        assert.equal(pinAndCursorState.attached,true,"production cursor SVG attached to game board");
        assert.equal(pinAndCursorState.zIndex,"2147483646","production overlay layer");
        assert.equal(pinAndCursorState.opacity,"1","cursor is visible");
        assert.equal(pinAndCursorState.paths.length,3,"cursor glow, outline and highlight are present");
        assert.ok(pinAndCursorState.paths.every(Boolean),"all three cursor paths are rendered");
        assert.match(pinAndCursorState.filter,/lfs-pinned-piece-outline-custom/,"pin filter remains active below cursor");
        const pinAndCursor=await capture(70,420,"white");
        const pinAndCursorImage=(await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:false})).data;

        await evaluate(`LichessBoardCursor.update(LichessSettings.normalize(${cursorOff}))`);
        assert.equal(await evaluate("Boolean(document.querySelector('svg.lfs-board-cursor'))"),false,"cursor-off removes the SVG");
        const pinOnly=await capture(70,420,"white");
        const pinOnlyImage=(await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:false})).data;
        await evaluate("document.querySelector('piece').removeAttribute('data-lfs-pinned-piece')");
        const neither=await capture(70,420,"white");
        const neitherImage=(await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:false})).data;

        await evaluate(`LichessBoardCursor.update(LichessSettings.normalize(${cursorOn}))`);
        const cursorOnlyState=await dispatchCursorOverB2(106);
        assert.equal(cursorOnlyState.hover,true,"real pointer remains over b2 without the pin");
        assert.equal(cursorOnlyState.attached,true);
        assert.equal(cursorOnlyState.zIndex,"2147483646");
        const cursorOnly=await capture(70,420,"white");
        const cursorOnlyImage=(await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:false})).data;

        for(const [name,pixels,pinned] of [["pin+cursor",pinAndCursor,true],["pin only",pinOnly,true],["cursor only",cursorOnly,false],["neither",neither,false]]){
          assert.equal(pixels.contaminatedPixels,0,`${name}: no red pixels beyond the pawn silhouette and glow allowance`);
          if(pinned)assert.ok(pixels.redPixels>0,`${name}: pin filter renders red`);
          else assert.equal(pixels.redPixels,0,`${name}: cursor alone renders no red`);
        }
        const changedWithPin=await compareOutsideMask(pinOnlyImage,pinAndCursorImage);
        const changedWithoutPin=await compareOutsideMask(neitherImage,cursorOnlyImage);
        assert.ok(changedWithPin.changedPixels>0,`cursor pixels outside mask with pin: ${JSON.stringify(changedWithPin)}`);
        assert.ok(changedWithoutPin.changedPixels>0,`cursor pixels outside mask without pin: ${JSON.stringify(changedWithoutPin)}`);
        t.diagnostic(`b2 pin/cursor matrix: off-mask red pixels pin+cursor=${pinAndCursor.contaminatedPixels}, pin-only=${pinOnly.contaminatedPixels}, cursor-only=${cursorOnly.contaminatedPixels}, neither=${neither.contaminatedPixels}; cursor changed ${changedWithPin.changedPixels}/${changedWithoutPin.changedPixels} outside-mask pixels with/without pin (max channel deltas ${changedWithPin.maxChannelDelta}/${changedWithoutPin.maxChannelDelta})`);

        await evaluate(`LichessBoardCursor.update(LichessSettings.normalize(${cursorOff}));
          const rectangle=document.createElement('div');rectangle.id='test-cursor-pin-rectangle';
          rectangle.style.cssText='position:absolute;left:40px;top:390px;width:130px;height:130px;background:rgba(255,0,0,.02);z-index:999;pointer-events:none';
          document.querySelector('cg-board').append(rectangle);`);
        const control=await capture(70,420,"white");
        assert.ok(control.contaminatedPixels>1000,`off-mask rectangle sensitization control: ${JSON.stringify({...control,border:undefined})}`);
        t.diagnostic(`Inset-rectangle control: ${control.contaminatedPixels} contaminated pixels, max red excess ${control.maxOutsideRedExcess}`);
      } finally {
        await send("Emulation.setDeviceMetricsOverride",{width:512,height:512,deviceScaleFactor:1,mobile:false});
        await send("Page.navigate",{url:`http://127.0.0.1:${server.address().port}/`});
        for(let attempt=0;attempt<100;attempt++){
          if(await evaluate("Boolean(window.testing)"))break;
          await new Promise(resolve=>setTimeout(resolve,50));
        }
      }
    });
    await t.test("candidate sliders expose both colors to board analysis and render preview markers", async t => {
      let liveAnimationResult = null;
      const contentSource = readFileSync(join(root, "content.js"), "utf8");
      const contentMarker = "  chrome.runtime.onMessage.addListener";
      assert.ok(contentSource.includes(contentMarker));
      await evaluate(contentSource.replace(contentMarker, `
        globalThis.pvTesting = { syncPvLineSliders, previewPvMove, clearPvPreview, schedulePvAnimationPositionTracking, hasPvAnimationAnalysis,
          getHoveredSlider: () => pvHoveredSlider,
          configure(value) { settings = normalize(value); } };
        return;
${contentMarker}`));
      await t.test("candidate slider hover tolerates vertical deviation up to the configured threshold", async () => {
        const result = await evaluate(`(() => {
          const box = document.createElement('div');
          box.className = 'pv_box'; box.dataset.fen = 'base';
          box.innerHTML = '<div class="pv"><span class="pv-san">Ra1</span><span class="pv-san">Re1</span></div>';
          document.body.append(box);
          pvTesting.configure({ enabled: true, pvSliderHoverThresholdPx: 20 });
          pvTesting.syncPvLineSliders();
          const slider = box.querySelector('input[type="range"]');
          Object.defineProperty(slider, 'getBoundingClientRect', { value: () => ({
            left: 100, right: 300, width: 200, top: 20, bottom: 42, height: 22
          }) });
          slider.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse', clientX: 120, clientY: 31 }));
          document.body.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: 280, clientY: 55 }));
          const withinThreshold = { value: slider.value, active: pvTesting.getHoveredSlider() === slider };
          document.body.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: 280, clientY: 63 }));
          const clearedOutsideThreshold = pvTesting.getHoveredSlider() === null;
          pvTesting.clearPvPreview(); box.remove();
          return { withinThreshold, clearedOutsideThreshold };
        })()`);
        assert.deepEqual(result, {
          withinThreshold: { value: "1", active: true },
          clearedOutsideThreshold: true
        });
      });
      await t.test("candidate slider areas grow while keeping each track centered", async () => {
        const result = await evaluate(`(() => {
          const box = document.createElement('div');
          box.className = 'pv_box';
          box.style.cssText = 'position:relative;width:320px';
          box.innerHTML = [0, 1, 2].map(() => '<div class="pv"><span class="pv-san">Ra1</span><span class="pv-san">Re1</span></div>').join('');
          document.body.append(box);
          pvTesting.configure({ enabled: true, pvSliderAreaHeightPx: 56 });
          pvTesting.syncPvLineSliders();
          const rows = [...box.querySelectorAll(':scope > .pv')];
          const sliders = [...box.querySelectorAll('input[type="range"]')];
          const centerOffsets = rows.map((row, index) => {
            const rowRect = row.getBoundingClientRect();
            const sliderRect = sliders[index].getBoundingClientRect();
            return Math.abs((rowRect.top + rowRect.bottom) / 2 - (sliderRect.top + sliderRect.bottom) / 2);
          });
          const result = {
            rowHeights: rows.map(row => row.getBoundingClientRect().height),
            sliderHeights: sliders.map(slider => slider.getBoundingClientRect().height),
            centerOffsets,
            boardTrack: getComputedStyle(sliders[0]).backgroundImage
          };
          box.remove();
          return result;
        })()`);
        assert.deepEqual(result.rowHeights, [56, 56, 56]);
        assert.deepEqual(result.sliderHeights, [56, 56, 56]);
        assert.deepEqual(result.centerOffsets, [0, 0, 0]);
        assert.match(result.boardTrack, /repeating-linear-gradient/);
      });
      for (const size of [512, 320]) for (const orientation of ["white", "black"]) {
        const result = await evaluate(`(async () => {
          const host = document.querySelector('.is2d');
          host.classList.add('analyse__board');
          const wrapper = host.querySelector('.cg-wrap');
          const originalClass = wrapper.className;
          const originalRootStyle = document.documentElement.style.cssText;
          document.documentElement.style.setProperty('--lfs-white-piece-color', '#c02d50');
          document.documentElement.style.setProperty('--lfs-black-piece-color', '#309a70');
          wrapper.className = 'cg-wrap orientation-${orientation}';
          wrapper.style.width = wrapper.style.height = '${size}px';
          const box = document.createElement('div');
          box.className = 'pv_box'; box.dataset.fen = 'base';
          box.innerHTML = '<div class="pv"><number>1.</number><san data-board="q6k/8/8/8/8/8/8/R6K|a2a1">Ra1</san><san data-board="q6k/8/8/8/8/8/8/4R2K|a1e1">Re1</san></div><div class="pv-board"></div>';
          document.body.append(box);
          globalThis.LichessLastMoveLine = { createPreviewLine() { return null; } };
          const options = LichessSettings.normalize({ enabled: true, disableAnimations: true, pieceSet: 'cage',
            analysisEnabled: true, threatMouseEnabled: false, wedgeBasePiecePreviewEnabled: true, wedgeShowAllForksEnabled: false,
            threatenedPieceOutlineEnabled: true, defenseCirclesEnabled: true,
            threatCenterOutlineEnabled: false, kingMovementFieldsEnabled: false, selectedPieceWedgeEnabled: true,
            selectedPieceWedgeOnlySelected: false, threatColoringEnabled: true,
            threatAttackDisplayMode: 'lines', threatDefenseDisplayMode: 'lines' });
          testing.configure(options); pvTesting.configure(options);
          LichessThreatCoding.update(options);
          LichessKingMovementFields.update(options);
          pvTesting.syncPvLineSliders();
          const slider = box.querySelector('input');
          if (slider.hidden || slider.max !== '1' || getComputedStyle(box.querySelector('san')).display !== 'none'
              || getComputedStyle(box.querySelector('number')).display !== 'none'
              || getComputedStyle(box.querySelector('.pv-board')).display !== 'none') {
            throw new Error('Candidate slider should replace the native move text and mini-board');
          }
          pvTesting.previewPvMove(slider, 0);
          await new Promise(resolve => requestAnimationFrame(resolve));
          const preview = document.querySelector('#lfs-pv-preview');
          const parsed = testing.readPosition(preview);
          pvTesting.configure({ ...options, selectedPieceWedgeEnabled: false, kingMovementFieldsEnabled: false,
            threatenedPieceOutlineEnabled: false, pinnedPieceOutlineEnabled: false, defenseCirclesEnabled: false,
            threatCenterOutlineEnabled: false,
            attackHighlightEnabled: false, defenseHighlightEnabled: false, highlightCascadesEnabled: false,
            highlightCascadeLinesEnabled: false });
          const tracksThreatOnly = pvTesting.hasPvAnimationAnalysis();
          pvTesting.configure(options);
          const paint = element => {
            const before = getComputedStyle(element, '::before');
            const style = before.content !== 'none' ? before : getComputedStyle(element);
            return [style.backgroundColor, style.backgroundImage, style.maskImage];
          };
          const matchingColors = ['white rook', 'black queen'].map(classes => {
            const normal = document.createElement('piece');
            normal.className = classes;
            wrapper.querySelector('cg-board').append(normal);
            const candidate = preview.querySelector('piece.' + classes.replace(' ', '.'));
            const matches = JSON.stringify(paint(candidate)) === JSON.stringify(paint(normal));
            normal.remove();
            return matches;
          });
          testing.observeBoard(preview);
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          let liveAnimation = null;
          if ('${orientation}' === 'white' && ${size} === 512) {
            const rook = preview.querySelector(':scope > piece.white.rook');
            const previewRect = preview.getBoundingClientRect();
            const cellWidth = previewRect.width / 8;
            const cellHeight = previewRect.height / 8;
            let screenCol = 0;
            Object.defineProperty(rook, 'getBoundingClientRect', { configurable: true, value: () => ({
              left: previewRect.left + screenCol * cellWidth,
              top: previewRect.top + 7 * cellHeight,
              width: cellWidth,
              height: cellHeight
            }) });
            Object.defineProperty(rook, 'getAnimations', { configurable: true, value: () => [{ playState: 'running' }] });
            rook.dataset.lfsPvAnimationSourceSquare = 'a1';
            pvTesting.schedulePvAnimationPositionTracking();
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            const beforeThreat = preview.style.getPropertyValue('--lfs-threat-background');
            const paths = () => [...preview.querySelectorAll('svg.lfs-threat-arc path, svg.lfs-selected-piece-wedge path')]
              .map(path => path.getAttribute('d')).join('|');
            const beforePaths = paths();
            screenCol = 4;
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            liveAnimation = {
              threatStableDuringAnimation: preview.style.getPropertyValue('--lfs-threat-background') === beforeThreat,
              linesAndWedgesStableDuringAnimation: paths() === beforePaths
            };
            rook.removeAttribute('data-lfs-pv-animation-source-square');
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            liveAnimation.threatUpdatedAtDestination = preview.style.getPropertyValue('--lfs-threat-background') !== beforeThreat;
            liveAnimation.linesAndWedgesUpdatedAtDestination = paths() !== beforePaths;
          }
          const output = {
            matchingColors,
            tracksThreatOnly,
            duplicateFigures: preview.querySelectorAll(':scope > span.lfs-pv-piece').length,
            colors: [...preview.querySelectorAll(':scope > piece')].map(piece =>
              piece.classList.contains('white') ? 'white' : piece.classList.contains('black') ? 'black' : 'unknown'),
            rook: parsed?.position[${orientation === "black" ? 0 : 7}][${orientation === "black" ? 7 : 0}]?.type,
            queen: parsed?.position[${orientation === "black" ? 7 : 0}][${orientation === "black" ? 7 : 0}]?.type,
            markers: preview.querySelectorAll('svg[data-lfs-board-overlay] path').length,
            liveAnimation
          };
          pvTesting.clearPvPreview(); box.remove();
          document.documentElement.style.cssText = originalRootStyle;
          wrapper.className = originalClass;
          wrapper.style.removeProperty('width'); wrapper.style.removeProperty('height');
          host.classList.remove('analyse__board');
          return output;
        })()`);
        assert.deepEqual(result.colors.sort(), ["black", "black", "white", "white"]);
        assert.equal(result.rook, "rook");
        assert.equal(result.queen, "queen");
        assert.deepEqual(result.matchingColors, [true, true], "both player colors must use the normal board rendering");
        assert.equal(result.tracksThreatOnly, false, "static threat overlays must not trigger per-frame animation tracking");
        assert.equal(result.duplicateFigures, 0, "preview pieces must not be drawn twice");
        assert.ok(result.markers > 0, "the candidate position must have visible analysis paths");
        if (result.liveAnimation) liveAnimationResult = result.liveAnimation;
      }
      assert.deepEqual(liveAnimationResult, {
        threatStableDuringAnimation: true,
        linesAndWedgesStableDuringAnimation: true,
        threatUpdatedAtDestination: true,
        linesAndWedgesUpdatedAtDestination: true
      });
      assert.deepEqual(runtimeErrors, []);
    });
    await t.test("zen clocks follow both half-board contours and shrink along their paths", async () => {
      const contentSource = readFileSync(join(root, "content.js"), "utf8");
      const clockMarker = "  chrome.runtime.onMessage.addListener";
      assert.ok(contentSource.includes(clockMarker));
      await evaluate(contentSource.replace(clockMarker, `
        globalThis.clockTesting = {
          ensureZenClockOverlay, positionZenClock, updateZenClock, syncZenClockOverlay,
          configure(value) { settings = normalize(value); },
          setBoard(value) { zenBoard = value; },
          get rows() { return zenClockRows; }
        };
        return;
${clockMarker}`));
      for (const size of [512, 320]) for (const shape of ["round", "bevel", "square"]) {
        await send("Emulation.setDeviceMetricsOverride", { width: size + 100, height: size + 160, deviceScaleFactor: 1, mobile: size === 320 });
        const result = await evaluate(`(() => {
          document.documentElement.setAttribute('data-lfs-zen-mode', '');
          clockTesting.configure({ boardFieldShape: '${shape === "square" ? "round" : shape}', boardBevelEnabled: ${shape !== "square"},
            boardRoundPercent: 100, boardBevelPercent: 100, zenClockMarginPx: 4, zenClockLineThicknessPx: 6,
            zenClockShowTimeOnlyWhenLow: false });
          clockTesting.ensureZenClockOverlay();
          const overlay = document.querySelector('#lfs-zen-clock-overlay');
          overlay.style.setProperty('--lfs-zen-clock-font-size', '27px');
          const rect = { left: 50, top: 80, width: ${size}, height: ${size}, bottom: ${size + 80} };
          document.documentElement.style.setProperty('--lfs-board-ui-scale', '0.25');
          clockTesting.syncZenClockOverlay([], rect, {});
          const configuredThickness = overlay.style.getPropertyValue('--lfs-zen-clock-line-thickness');
          document.documentElement.style.removeProperty('--lfs-board-ui-scale');
          overlay.style.setProperty('--lfs-zen-clock-line-thickness', configuredThickness);
          const results = ['top', 'bottom'].map(side => {
            const source = document.createElement('div');
            source.className = 'clock'; source.textContent = '1:00';
            clockTesting.updateZenClock(side, source, 0);
            clockTesting.positionZenClock(side, rect);
            const { bar, fill, warning, end, time, row } = clockTesting.rows[side];
            const total = fill.getTotalLength();
            const start = fill.getPointAtLength(0), finish = fill.getPointAtLength(total);
            const midpoint = fill.getPointAtLength(total / 2);
            source.textContent = '0:30'; clockTesting.updateZenClock(side, source, 1000);
            const half = fill.getAttribute('stroke-dasharray');
            source.classList.add('running'); clockTesting.updateZenClock(side, source, 1000);
            const runningVisible = getComputedStyle(end).display !== 'none';
            clockTesting.updateZenClock(side, source, 1500);
            const flowing = Number(fill.getAttribute('stroke-dasharray').split(' ')[0]) < 50;
            source.classList.remove('running'); source.textContent = '0:00'; clockTesting.updateZenClock(side, source, 2000);
            return { start: [start.x, start.y], finish: [finish.x, finish.y], middle: [midpoint.x, midpoint.y],
              rounded: fill.getAttribute('d').includes('A '), half, zero: fill.getAttribute('stroke-dasharray'),
              warning: warning.getAttribute('stroke-dasharray'), strokeWidth: getComputedStyle(fill).strokeWidth,
              fill: getComputedStyle(fill).fill, runningVisible, flowing,
              outside: side === 'top' ? row.getBoundingClientRect().bottom <= rect.top - 10 : row.getBoundingClientRect().top >= rect.bottom + 10,
              bar: [bar.getBoundingClientRect().left, bar.getBoundingClientRect().top] };
          });
          document.documentElement.removeAttribute('data-lfs-zen-mode');
          return { results, configuredThickness };
        })()`);
        assert.equal(result.configuredThickness, "6px", "the configured timeline thickness is independent of board UI scaling");
        for (const [index, clock] of result.results.entries()) {
          assert.deepEqual(clock.start, [3, size / 2 + 9]);
          assert.deepEqual(clock.finish, [size + 15, size / 2 + 9]);
          assert.ok(Math.abs(clock.middle[0] - (size / 2 + 9)) < 0.01);
          assert.ok(Math.abs(clock.middle[1] - (index === 0 ? 3 : size + 15)) < 0.01);
          assert.equal(clock.rounded, shape === "round");
          assert.equal(clock.half, "50 100");
          assert.equal(clock.zero, "0 100");
          assert.equal(clock.warning, "0 100");
          assert.equal(clock.strokeWidth, "6px");
          assert.equal(clock.fill, "none");
          assert.equal(clock.runningVisible, true);
          assert.equal(clock.flowing, true);
          assert.equal(clock.outside, true);
          assert.deepEqual(clock.bar, [41, 71]);
        }
      }
      for (const scale of [1, 1.25, 2]) {
        await send("Emulation.setDeviceMetricsOverride", { width: 800, height: 800, deviceScaleFactor: scale, mobile: false });
        const result = await evaluate(`(() => {
          document.documentElement.setAttribute('data-lfs-zen-mode', '');
          clockTesting.configure({ boardBevelEnabled: false, zenClockMarginPx: 0 });
          const overlay = document.querySelector('#lfs-zen-clock-overlay');
          const thickness = Math.round(3 * ${scale}) / ${scale};
          overlay.style.setProperty('--lfs-zen-clock-line-thickness', thickness + 'px');
          const rect = { left: 50.23, top: 80.41, width: 512.37, height: 512.37, bottom: 592.78 };
          return ['top', 'bottom'].map(side => {
            clockTesting.positionZenClock(side, rect);
            const { fill } = clockTesting.rows[side];
            const matrix = fill.getScreenCTM();
            const start = fill.getPointAtLength(0), end = fill.getPointAtLength(fill.getTotalLength());
            const middle = fill.getPointAtLength(fill.getTotalLength() / 2);
            const left = matrix.e + start.x - thickness / 2;
            const right = matrix.e + end.x + thickness / 2;
            const edge = matrix.f + middle.y + (side === 'top' ? -1 : 1) * thickness / 2;
            return { left, right, edge, thickness, rect };
          });
        })()`);
        for (const [index, clock] of result.entries()) {
          for (const edge of [clock.left, clock.right, clock.edge]) {
            assert.ok(Math.abs(edge * scale - Math.round(edge * scale)) < 0.03);
          }
          assert.ok(clock.left + clock.thickness >= clock.rect.left);
          assert.ok(clock.right - clock.thickness <= clock.rect.left + clock.rect.width);
          assert.ok(index === 0 ? clock.edge + clock.thickness >= clock.rect.top : clock.edge - clock.thickness <= clock.rect.bottom);
        }
      }
      const analysisResult = await evaluate(`(() => {
        const wrapper = document.createElement('div');
        wrapper.className = 'cg-wrap orientation-black';
        wrapper.append(document.createElement('cg-board')); document.body.append(wrapper);
        clockTesting.setBoard(wrapper);
        const rect = { left: 50, top: 80, width: 320, height: 320, bottom: 400 };
        clockTesting.syncZenClockOverlay([], rect, { white: 25, black: 75 });
        const rows = clockTesting.rows;
        const result = ['top', 'bottom'].map(side => ({ color: rows[side].row.dataset.playerColor,
          line: rows[side].fill.getAttribute('stroke-dasharray'), hidden: rows[side].time.hidden }));
        clockTesting.syncZenClockOverlay([], rect, { black: 0 });
        result.push({ topHidden: rows.top.row.hidden, bottomHidden: rows.bottom.row.hidden,
          line: rows.bottom.fill.getAttribute('stroke-dasharray') });
        wrapper.remove();
        return result;
      })()`);
      assert.deepEqual(analysisResult, [{ color: "white", line: "25 100", hidden: true },
        { color: "black", line: "75 100", hidden: true }, { topHidden: true, bottomHidden: false, line: "0 100" }]);
      const flipResult = await evaluate(`(() => {
        const wrapper = document.createElement('div');
        wrapper.className = 'cg-wrap orientation-white';
        wrapper.append(document.createElement('cg-board')); document.body.append(wrapper);
        clockTesting.setBoard(wrapper);
        const makeClock = text => {
          const element = document.createElement('div');
          element.className = 'clock'; element.textContent = text; return element;
        };
        const bottomBefore = makeClock('5:00');
        clockTesting.updateZenClock('bottom', bottomBefore, 0);
        bottomBefore.textContent = '2:30';
        clockTesting.updateZenClock('bottom', bottomBefore, 1000);
        const before = clockTesting.rows.bottom.fill.getAttribute('stroke-dasharray');
        wrapper.className = 'cg-wrap orientation-black';
        const topAfter = makeClock('2:30');
        clockTesting.updateZenClock('top', topAfter, 2000);
        const after = clockTesting.rows.top.fill.getAttribute('stroke-dasharray');
        wrapper.remove();
        return { before, after };
      })()`);
      assert.equal(flipResult.before, "50 100", "the timeline shows half the maximum before flipping");
      assert.equal(flipResult.after, "50 100", "flipping the board keeps the player's timeline ratio instead of refilling it");
      await evaluate("document.documentElement.removeAttribute('data-lfs-zen-mode')");
      await send("Emulation.setDeviceMetricsOverride", { width: 512, height: 512, deviceScaleFactor: 1, mobile: false });
      assert.deepEqual(runtimeErrors, []);
    });
    await t.test("timed Self Play uses precise half-board timelines and hides them while flipping and on tasks", async () => {
      const result = await evaluate(`(() => {
        const page = document.createElement('section');
        page.className = 'lfs-maia-game-page';
        page.dataset.lfsSelfPlay = '';
        page.innerHTML = '<div class="round__app" data-lfs-self-play-turn="black"><div class="cg-wrap orientation-black"><cg-board></cg-board></div></div>';
        document.body.append(page);
        const board = page.querySelector('.cg-wrap');
        clockTesting.setBoard(board);
        const rect = { left: 50, top: 80, width: 320, height: 320, bottom: 400 };
        const clocks = [15000, 45000].map(remainingMs => {
          const time = document.createElement('time');
          time.lfsTime = {remainingMs, maximumMs:60000};
          return time;
        });
        const sync = () => {
          clockTesting.syncZenClockOverlay(clocks, rect);
          return Object.values(clockTesting.rows).map(({row, fill}) =>
            row.hidden ? null : [row.dataset.playerColor, fill.getAttribute("stroke-dasharray")]);
        };
        try {
          const visible = sync();
          board.dataset.lfsSelfPlayFlipping = "";
          const flipping = sync();
          delete board.dataset.lfsSelfPlayFlipping;
          page.dataset.lfsMaiaTask = "";
          const task = sync();
          delete page.dataset.lfsMaiaTask;
          clocks[0].lfsTime.maximumMs = 30000;
          const switched = sync();
          page.dataset.lfsTimed = "";
          const reserve = document.createElement('div');
          reserve.className = 'lfs-deployment-reserve material-top';
          reserve.style.cssText = 'position:fixed;left:160px;top:10px;height:50px;width:200px';
          page.append(reserve);
          sync();
          const time = clockTesting.rows.top.row.getBoundingClientRect();
          return [visible, flipping, task, switched, time.width > 0 && time.right < reserve.getBoundingClientRect().left];
        } finally { page.remove(); clockTesting.setBoard(null); }
      })()`);
      assert.deepEqual(result, [
        [["white", "25 100"], ["black", "75 100"]], [null, null], [null, null],
        [["white", "50 100"], ["black", "75 100"]], true,
      ]);
    });

    await t.test("clock and puzzle outlines retain player colors through full hover desaturation with and without Zen", async () => {
      await evaluate(`(() => {
        const style = document.createElement('style');
        style.id = 'outline-test-style';
        style.textContent = 'html::after { transition:none !important; background:#222 !important; backdrop-filter:saturate(0) !important }'
          + 'body > * { display:none !important } #lfs-zen-clock-overlay { --lfs-white-piece-color:#f40; --lfs-black-piece-color:#0cf }';
        document.head.append(style);
        const board = document.createElement('div');
        board.className = 'puzzle puzzle__board cg-wrap orientation-white';
        board.innerHTML = '<cg-board></cg-board>';
        board.dataset.lfsPuzzleTurn = 'white';
        document.body.prepend(board);
        window.testPuzzle = board;
        clockTesting.setBoard(board);
        clockTesting.configure({ zenClockLineThicknessPx: 8, zenClockMarginPx: 0 });
        document.documentElement.setAttribute('data-lfs-board-hover', '');
      })()`);
      try {
        for (const zen of [false, true]) for (const puzzle of [true, false]) {
          await evaluate(`(() => {
            document.documentElement.toggleAttribute('data-lfs-zen-mode', ${zen});
            const rect = { left: 80, top: 80, width: 320, height: 320, bottom: 400 };
            clockTesting.syncZenClockOverlay([], rect, ${puzzle ? 'null' : '{ black: 100, white: 100 }'});
          })()`);
          const { data } = await send("Page.captureScreenshot", {
            format: "png", clip: { x: 240, y: 76, width: 1, height: 1, scale: 1 }
          });
          const pixel = await evaluate(`(async () => {
            const img = new Image();
            img.src = 'data:image/png;base64,${data}';
            await img.decode();
            const ctx = document.createElement('canvas').getContext('2d');
            ctx.drawImage(img, 0, 0);
            return [...ctx.getImageData(0, 0, 1, 1).data];
          })()`);
          assert.deepEqual(pixel, puzzle ? [255, 68, 0, 255] : [0, 204, 255, 255], `zen=${zen} puzzle=${puzzle}`);
        }
      } finally {
        await evaluate(`document.querySelector('#outline-test-style').remove();
          document.documentElement.removeAttribute('data-lfs-board-hover');
          document.documentElement.removeAttribute('data-lfs-zen-mode');
          clockTesting.syncZenClockOverlay([], null);
          testPuzzle.remove(); delete window.testPuzzle;`);
      }
    });
    await t.test("zen controls become opaque on hover", async () => {
      await evaluate(`(() => {
        document.documentElement.setAttribute('data-lfs-zen-mode', '');
        for (const id of ['lfs-analysis-toolbar', 'lfs-zen-toggle']) {
          if (!document.getElementById(id)) {
            const element = document.createElement('div');
            element.id = id;
            element.dataset.testZenControl = '';
            document.documentElement.append(element);
          }
        }
      })()`);
      await send("DOM.enable");
      await send("CSS.enable");
      const { root: documentRoot } = await send("DOM.getDocument");
      for (const id of ["lfs-analysis-toolbar", "lfs-zen-toggle"]) {
        const { nodeId } = await send("DOM.querySelector", { nodeId: documentRoot.nodeId, selector: `#${id}` });
        assert.equal(await evaluate(`getComputedStyle(document.getElementById('${id}')).opacity`), "0.25");
        await send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: ["hover"] });
        assert.equal(await evaluate(`getComputedStyle(document.getElementById('${id}')).opacity`), "1");
        await send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: [] });
      }
      await evaluate("document.documentElement.removeAttribute('data-lfs-zen-mode'); document.querySelectorAll('[data-test-zen-control]').forEach(element => element.remove())");
    });
    await t.test("review thumb grows on hover and drag without covering the track", async () => {
      await evaluate(`(async () => {
        const image = new Image();
        image.src = '/system_rund_4/bq.svg';
        await image.decode();
        const slider = document.createElement('input');
        slider.type = 'range';
        slider.id = 'test-review';
        slider.className = 'lfs-review-slider';
        slider.style.cssText = 'position:fixed;left:64px;top:100px;width:320px;z-index:2147483647;'
          + '--lfs-thumb-transition:none;--lfs-review-thumb-image:url(/system_rund_4/bq.svg);'
          + '--lfs-board-light-active:#444;--lfs-board-dark-active:#444;--lfs-board-gap-active:#444;'
          + '--lfs-engine-arrow-color:transparent;--lfs-check-square-color:transparent';
        document.body.append(slider);
      })()`);
      const mouse = (type, x, buttons) => send('Input.dispatchMouseEvent', {
        type, x, y: 115, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: 1
      });
      const measure = async () => {
        const { data } = await send("Page.captureScreenshot", {
          format: 'png', clip: { x: 64, y: 100, width: 320, height: 30, scale: 1 }
        });
        return evaluate(`(async () => {
          const image = new Image();
          image.src = 'data:image/png;base64,${data}';
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = 320;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(image, 0, 0);
          const pixels = ctx.getImageData(0, 0, 320, 30).data;
          let count = 0;
          for (let i = 0; i < pixels.length; i += 4) {
            if (pixels[i + 2] - pixels[i] > 80) count++;
          }
          return { count, corner: [...ctx.getImageData(147, 7, 1, 1).data] };
        })()`);
      };
      try {
        await mouse('mouseMoved', 10, 0);
        const idle = await measure();
        assert.ok(idle.count > 0);
        assert.deepEqual(idle.corner, [68, 68, 68, 255]);
        await mouse('mouseMoved', 224, 0);
        const hover = await measure();
        await mouse('mousePressed', 224, 1);
        await mouse('mouseMoved', 280, 1);
        const drag = await measure();
        assert.ok(drag.count > hover.count && hover.count > idle.count, JSON.stringify({ idle, hover, drag }));
      } finally {
        await mouse('mouseReleased', 280, 0);
        await evaluate("document.getElementById('test-review').remove()");
      }
    });
    await t.test("zen restore keeps the board and playlist slider hidden until centering is ready", async () => {
      const visibility = await evaluate(`(() => {
        const board = document.createElement('div');
        board.setAttribute('data-lfs-zen-board', '');
        const wrap = document.createElement('div');
        wrap.className = 'cg-wrap';
        const cgBoard = document.createElement('cg-board');
        wrap.append(cgBoard);
        board.append(wrap);
        document.body.append(board);
        const toolbar = document.createElement('div');
        toolbar.id = 'lfs-puzzle-playlist-toolbar';
        const slider = document.createElement('input');
        slider.className = 'lfs-review-slider';
        toolbar.append(slider);
        document.body.append(toolbar);
        document.documentElement.setAttribute('data-lfs-zen-mode', '');
        document.documentElement.setAttribute('data-lfs-zen-restore-pending', '');
        const pending = [board, wrap, cgBoard, toolbar, slider].map(element => getComputedStyle(element).visibility);
        document.documentElement.removeAttribute('data-lfs-zen-restore-pending');
        const unpositioned = [board, wrap, cgBoard, toolbar, slider].map(element => getComputedStyle(element).visibility);
        toolbar.setAttribute('data-lfs-zen-toolbar-positioned', '');
        const ready = [board, wrap, cgBoard, toolbar, slider].map(element => getComputedStyle(element).visibility);
        document.documentElement.removeAttribute('data-lfs-zen-mode');
        board.remove();
        toolbar.remove();
        return { pending, unpositioned, ready };
      })()`);
      assert.deepEqual(visibility, {
        pending: ["hidden", "hidden", "hidden", "hidden", "hidden"],
        unpositioned: ["visible", "visible", "visible", "hidden", "hidden"],
        ready: ["visible", "visible", "visible", "visible", "visible"],
      });
    });
    await t.test("first visible frame waits for preferences, round CSS, position and stable Chessground bounds", async () => {
      const source = file => JSON.stringify(readFileSync(join(root, file), "utf8"));
      const results = await evaluate(`(async () => {
        const samples = [];
        for (const local of [true, false]) for (const zen of [true, false]) {
          const frame = document.createElement('iframe');
          frame.style.cssText = 'position:fixed;inset:0;border:0';
          frame.width = 1000;
          frame.height = 680;
          frame.srcdoc = '<!doctype html><link rel="stylesheet" href="/extension.css"><style>'
            + 'body{margin:0} .cg-wrap,cg-container,cg-board {display:block;width:100%;height:100%}'
            + '.puzzle__board{width:480px;height:480px} .material score{font-size:35px}'
            + '</style><body></body>';
          const loaded = new Promise(resolve => frame.onload = resolve);
          document.body.append(frame);
          try {
            await loaded;
            const w = frame.contentWindow, d = w.document;
            const next = () => new Promise(resolve => w.requestAnimationFrame(resolve));
            const css = Promise.withResolvers(), zoom = Promise.withResolvers();
            let configure;
            w.chrome = {
              runtime: { getURL: path => location.origin + '/' + path, onMessage: { addListener() {} } },
              storage: { local: { get(keys, cb) { if (Array.isArray(keys)) configure = cb; }, set() {} },
                onChanged: { addListener() {} } }
            };
            w.LichessSettings = LichessSettings;
            w.LichessIcons = LichessIcons;
            w.postMessage = () => {}; // srcdoc has no target origin for the analysis bridge.
            w.site = { asset: { loadCssPath: () => css.promise } };
            w.fetch = () => zoom.promise;
            w.eval(${source("move-preview-main.js")});
            w.eval(${source("content.js")});
            const page = d.createElement('main');
            const board = '<div class="cg-wrap orientation-white"><cg-container><cg-board></cg-board></cg-container></div>';
            const material = '<div class="material material-top"><div><mpiece class="pawn"></mpiece></div><score>+1</score></div>';
            if (local) {
              page.className = 'lfs-maia-game-page round';
              page.dataset.lfsLocalMode = 'self-play:standard';
              page.dataset.lfsSelfPlay = page.dataset.lfsMaiaLayoutPending = page.dataset.lfsPositionPending = '';
              page.innerHTML = '<div class="round__app"><div class="lfs-maia-board-stack">' + material
                + '<div class="round__app__board main-board">' + board + '</div></div></div>';
            } else {
              page.className = 'puzzle';
              page.innerHTML = '<div class="puzzle__board">' + board + '</div>' + material;
            }
            d.body.append(page);
            if (local) d.dispatchEvent(new w.Event('lfs-maia-round-layout'));
            const field = page.querySelector('cg-board');
            const visible = node => node.checkVisibility({ opacityProperty: true, visibilityProperty: true });
            const shown = [];
            const sample = async () => {
              await next();
              const rect = field.getBoundingClientRect();
              const side = page.querySelector('.material');
              const show = visible(field);
              if (show !== visible(side)) throw Error('board and material appeared separately');
              if (show) shown.push([rect.left, rect.top, rect.width, rect.height, side.getBoundingClientRect().left]);
            };
            await sample();
            configure({ autoZenOnSessionStart: zen, zenMaterialScalePercent: 125 });
            if (local) {
              const response = { ok: true, text: async () => '<body style="---zoom:50">' };
              if (zen) zoom.resolve(response);
              else css.resolve();
              for (let i = 0; i < 6; i++) await sample();
              const stillWaiting = page.hasAttribute('data-lfs-maia-layout-pending');
              if (!stillWaiting) throw Error('released after only one resource');
              page.style.setProperty('---col2-uniboard-width', '376px');
              css.resolve();
              zoom.resolve(response);
              for (let i = 0; i < 5; i++) await sample();
              page.removeAttribute('data-lfs-position-pending');
            }
            await sample();
            await sample();
            const earlyFrames = shown.length;
            if (local) page.style.setProperty('---col2-uniboard-width', '400px');
            else page.firstChild.style.width = page.firstChild.style.height = '400px';
            for (let i = 0; i < 12; i++) await sample();
            const sizes = [];
            for (const parentSize of [32, 12, 24]) {
              page.style.fontSize = parentSize + 'px';
              await next();
              sizes.push([page.querySelector('mpiece').getBoundingClientRect().width,
                parseFloat(w.getComputedStyle(page.querySelector('score')).fontSize)]);
              d.querySelector('#lfs-zen-toggle').click();
            }
            samples.push({ local, zen, earlyFrames, shown, sizes });
          } finally { frame.remove(); }
        }
        return samples;
      })()`);
      for (const sample of results) {
        const message = JSON.stringify(sample);
        assert.equal(sample.earlyFrames, 0, message);
        assert.ok(sample.shown.length >= 3, message);
        for (const bounds of sample.shown) {
          assert.deepEqual(bounds, sample.shown.at(-1), message);
          assert.ok(bounds.slice(2, 4).every(size => Math.abs(size - 400) < .01), message);
          if (sample.zen) assert.ok(Math.abs(bounds[0] - 300) < .5 && Math.abs(bounds[4] - 706) < .5, message);
        }
        assert.deepEqual(sample.sizes, [[25, 20], [25, 20], [25, 20]], message);
      }
    });
    await t.test("zen mode centers the board independently and keeps material beside it", async () => {
      const contentSource = readFileSync(join(root, "content.js"), "utf8");
      const marker = "  chrome.runtime.onMessage.addListener";
      assert.ok(contentSource.includes(marker));
      await evaluate(contentSource.replace(marker, `
        zenModePreferences = { analysis: true };
        globalThis.zenTesting = {
          roundOutline(face) {
            const before = settings;
            try {
              settings = normalize({ boardFieldShape: "round", boardRoundPercent: 100, boardBevelEnabled: true });
              syncTurnOutline(face);
            } finally { settings = before; }
          },
          centerZenBoard, syncBoardLayout, findMainBoard, setBoard(value) { zenBoard = value; }, clearZenOffset, setZenMode,
          syncBoardSizeCap, observeZenBoardSize, handleViewportChange, syncBoardAnchoredElements, syncPvLineSliders,
          syncZenClockOverlayForBoard, setAnalysisClocks(value) { analysisClocks = value; },
          getClockBar(side) { return zenClockRows[side].bar; },
          beginPlaylistRestore() {
            restorePlaylistZenMode = true;
            beginBoardReveal();
            document.documentElement.setAttribute('data-lfs-zen-mode', '');
            document.documentElement.setAttribute('data-lfs-zen-restore-pending', '');
          }
        };
        return;
${marker}`));
      await send("Emulation.setDeviceMetricsOverride", { width: 800, height: 600, deviceScaleFactor: 1, mobile: false });
      const result = await evaluate(`(async () => {
        const root = document.documentElement;
        const host = document.createElement('div');
        host.className = 'analyse__board';
        host.style.cssText = 'position:absolute;left:40px;top:80px;width:320px;height:320px';
        host.innerHTML = '<div class="cg-wrap" style="width:320px;height:320px"><cg-board style="width:75%;height:75%"></cg-board></div><div class="material material-top" style="width:24px;height:20px">+1</div>';
        document.body.append(host);
        root.setAttribute('data-lfs-zen-mode', '');
        host.setAttribute('data-lfs-zen-board', '');
        zenTesting.setBoard(host);
        zenTesting.observeZenBoardSize(host, host.querySelector('cg-board'));
        zenTesting.syncBoardSizeCap(host.querySelector('cg-board'));
        zenTesting.centerZenBoard();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const board = host.querySelector('cg-board').getBoundingClientRect();
        const material = host.querySelector('.material').getBoundingClientRect();
        const boardCenter = (board.left + board.right) / 2;
        const materialGap = material.left - board.right;
        host.querySelector('.material').style.width = '60px';
        host.querySelector('.material').firstChild.textContent = '+123';
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const resizedBoard = host.querySelector('cg-board').getBoundingClientRect();
        const resizedMaterial = host.querySelector('.material').getBoundingClientRect();
        const resizedBoardCenter = (resizedBoard.left + resizedBoard.right) / 2;
        const resizedMaterialGap = resizedMaterial.left - resizedBoard.right;
        return {
          boardCenter,
          resizedBoardCenter,
          materialGap,
          resizedMaterialGap,
          viewportCenter: window.innerWidth / 2,
          boardWidth: board.width
        };
      })()`);
      assert.ok(Math.abs(result.boardCenter - result.viewportCenter) < 0.5);
      assert.ok(Math.abs(result.resizedBoardCenter - result.viewportCenter) < 0.5);
      assert.ok(result.materialGap > 0 && result.materialGap < 10);
      assert.ok(result.resizedMaterialGap > 0 && result.resizedMaterialGap < 10);
      assert.equal(result.boardWidth, 240);

      const restored = await evaluate(`(async () => {
        const root = document.documentElement;
        const host = document.querySelector('.analyse__board');
        zenTesting.beginPlaylistRestore();
        zenTesting.centerZenBoard();
        for (let index = 0; index < 2; index++) await new Promise(resolve => requestAnimationFrame(resolve));
        const material = host.querySelector('.material');
        material.style.width = '84px';
        material.firstChild.textContent = '+123';
        await new Promise(resolve => requestAnimationFrame(resolve));
        const hiddenState = {
          pending: root.hasAttribute('data-lfs-zen-restore-pending'),
          boardVisibility: getComputedStyle(host.querySelector('.cg-wrap')).visibility
        };
        const stayedHidden = hiddenState.pending && hiddenState.boardVisibility === 'hidden';
        for (let index = 0; index < 12; index++) await new Promise(resolve => requestAnimationFrame(resolve));
        const board = host.querySelector('cg-board').getBoundingClientRect();
        const materialRect = material.getBoundingClientRect();
        const boardCenter = (board.left + board.right) / 2;
        const materialGap = materialRect.left - board.right;
        const pending = root.hasAttribute('data-lfs-zen-restore-pending');
        zenTesting.clearZenOffset(host);
        zenTesting.observeZenBoardSize(null, null);
        host.remove();
        root.removeAttribute('data-lfs-zen-mode');
        root.removeAttribute('data-lfs-zen-restore-pending');
        return { stayedHidden, hiddenState, pending, boardCenter, materialGap, viewportCenter: window.innerWidth / 2 };
      })()`);
      assert.equal(restored.stayedHidden, true, JSON.stringify(restored.hiddenState));
      assert.equal(restored.pending, false);
      assert.ok(Math.abs(restored.boardCenter - restored.viewportCenter) < 0.5);
      assert.ok(restored.materialGap > 0 && restored.materialGap < 10);
      await send("Emulation.setDeviceMetricsOverride", { width: 512, height: 512, deviceScaleFactor: 1, mobile: false });
    });
    await t.test("Self Play replays the selected history during and after rotation", async () => {
      const result = await evaluate(`(async () => {
        const { createBoard } = await import('/dist/maia-board.js');
        const wrap = document.createElement('div');
        wrap.style.cssText = 'position:relative;width:400px;height:400px';
        document.body.append(wrap);
        const board = createBoard(wrap, () => {}, () => {});
        try {
          const base = { orientation:'white', turn:'white', dests:[], fen:'4k3/8/8/8/8/8/4P3/4K3' };
          board.update(base);
          const seen = new Set();
          let overlap = false, inMotion = false;
          board.update({ ...base, flip:true, fen:'5k2/8/8/8/4P3/8/8/4K3',
            replay:[base, {...base, turn:'black', fen:'4k3/8/8/8/4P3/8/8/4K3'}] },
            undefined, LichessSettings.normalize({boardFlipReplayMoves:2, boardFlipReplayPlyMs:350, previewRewindOverlapPercent:50,disableAnimations:false}));
          const limit = performance.now() + 3000;
          while (wrap.inert && performance.now() < limit) {
            await new Promise(resolve => requestAnimationFrame(resolve));
            const buffer = wrap.querySelector('cg-board[data-lfs-puzzle-buffer]');
            if (!buffer || getComputedStyle(buffer.parentElement).opacity === '0') continue;
            let moving = 0;
            for (const piece of buffer.querySelectorAll('piece')) {
              const point = new DOMMatrix(getComputedStyle(piece).transform);
              const row = point.f / piece.offsetHeight, col = point.e / piece.offsetWidth;
              if (piece.cgKey === 'e2' && row < 6 && row > 4) {
                inMotion = true;
                seen.add('e4');
                moving++;
              }
              if (piece.cgKey === 'e8' && col > 4 && col < 5) {
                seen.add('f8');
                moving++;
              }
            }
            if (moving === 2) overlap = true;
          }
          return [seen.has('e4'),seen.has('f8'),overlap,inMotion,wrap.inert,wrap.querySelector('piece.black.king')?.cgKey];
        } finally { board.destroy(); wrap.remove(); }
      })()`);
      assert.deepEqual(result, [true,true,true,true,false,'f8']);
    });
    await t.test("Self Play keeps outgoing piece transforms frozen until the edge and releases on cancellation", async () => {
      const result = await evaluate(`(async () => {
        const { createBoard } = await import('/dist/maia-board.js');
        const fixture = document.createElement('div');
        fixture.className = 'is2d main-board';
        fixture.innerHTML = '<div style="width:400px;height:400px;position:relative"></div>';
        document.body.prepend(fixture);
        const wrap = fixture.firstChild;
        const api = createBoard(wrap);
        const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
        const state = { orientation:'white', turn:'white', dests:[], fen:'4k3/8/8/8/8/8/4P3/4K3', instant:true };
        try {
          api.update(state);
          await frame();
          const pawn = wrap.querySelector('piece.pawn');
          const king = wrap.querySelector('piece.black.king');
          const move = pawn.animate([{ transform:'translate(400%,600%)' },{ transform:'translate(400%,400%)' }], 3000);
          const turn = king.animate([{ transform:'rotate(180deg)' },{ transform:'rotate(270deg)' }],
            { duration:3000, pseudoElement:'::before' });
          move.currentTime = turn.currentTime = 900;
          await frame();
          const pose = () => [getComputedStyle(pawn).transform, getComputedStyle(king,'::before').transform];
          const before = pose();
          const next = { ...state, flip:true, orientation:'black', turn:'black' };
          api.update(next, null, { ...LichessSettings.defaults, boardFlipDurationMs:1500 });
          const away = wrap.querySelector('cg-container').getAnimations()[0];
          const back = wrap.querySelector('[data-lfs-puzzle-buffer]').parentElement.getAnimations()[0];
          const edge = wrap.querySelector('.lfs-board-edge');
          const synced = away.startTime === back.startTime && away.effect.getTiming().duration === back.effect.getTiming().delay &&
            edge?.getAnimations()[0].startTime === away.startTime && wrap.querySelectorAll('.lfs-board-edge').length === 1;
          const same = () => JSON.stringify(before) === JSON.stringify(pose());
          const immediate = same();
          for (let i=0; i<4; i++) await frame();
          const held = same() && pawn.isConnected && king.isConnected && move.playState === 'paused' && turn.playState === 'paused';
          api.cancelFlip();
          const released = !wrap.inert && !wrap.querySelector('[data-lfs-puzzle-intro]') && !edge.isConnected &&
            move.playState === 'running' && turn.playState === 'running';
          move.cancel();
          turn.cancel();
          api.update(next, null, { ...LichessSettings.defaults, boardFlipThicknessPercent:0 });
          const flat = !wrap.querySelector('.lfs-board-edge') &&
            wrap.querySelector('cg-container').getAnimations()[0].effect.getKeyframes().at(-1).transform.includes('89.5deg');
          api.cancelFlip();
          return { synced, immediate, held, released, flat };
        } finally { api.destroy(); fixture.remove(); }
      })()`);
      assert.deepEqual(result, { synced:true, immediate:true, held:true, released:true, flat:true });
    });
    await t.test("Self Play keeps the live board and replay mounted through successive reversals", async () => {
      const result = await evaluate(`(async () => {
        const { createBoard } = await import('/dist/maia-board.js');
        const host = document.createElement('div');
        host.className = 'lfs-maia-game-page is2d';
        host.dataset.lfsSelfPlay = '';
        host.innerHTML = '<div class="round__app"><div class="main-board"><div style="width:400px;height:400px"></div></div></div>'
          + '<style>.main-board :is(cg-board,cg-container){display:block;position:absolute;inset:0;width:100%;height:100%}</style>';
        document.body.prepend(host);
        const wrap = host.querySelector('.main-board').firstChild;
        const api = createBoard(wrap);
        const config = { ...LichessSettings.defaults, selfPlayTurnOutline:true, boardFlipDurationMs:220, boardFlipSound:null };
        const state = { orientation:'white', turn:'white', dests:[], instant:true, fen:'4k3/8/8/8/8/8/4P3/4K3' };
        const sync = () => document.dispatchEvent(new Event('lfs-self-play-turn-change'));
        const removed = new Set();
        const observer = new MutationObserver(records => {
          for (const record of records) for (const node of record.removedNodes) removed.add(node);
        });
        try {
          api.update(state, sync, config);
          await new Promise(resolve => requestIdleCallback(resolve, { timeout: 200 }));
          const live = wrap.querySelector('cg-container');
          const pawn = live.querySelector('piece.pawn');
          const line = live.querySelector('.lfs-self-play-turn-outline');
          const path = line.firstElementChild.getAttribute('d');
          const turns = [];
          observer.observe(wrap, { childList:true });
          for (const orientation of ['black','white']) {
            const done = new Promise(resolve => wrap.addEventListener('lfs-self-play-flip-end', resolve, { once:true }));
            let continuous = false;
            api.update({ ...state, turn:orientation, orientation, flip:true }, () => {
              sync();
              continuous = live.isConnected && layer.isConnected && !removed.has(live) && !removed.has(layer);
            }, config);
            const layer = wrap.querySelector('[data-lfs-puzzle-intro]');
            const incoming = layer.querySelector('cg-container');
            const copy = incoming.querySelector('.lfs-self-play-turn-outline');
            const aligned = copy.firstElementChild.getAttribute('d') === path && copy.lfsFlipRim.width === line.lfsFlipRim.width;
            const visible = getComputedStyle(live).opacity === '1' && getComputedStyle(incoming).opacity === '0';
            await Promise.race([done, new Promise(resolve => setTimeout(resolve, 2000))]);
            const pos = new DOMMatrix(pawn.style.transform);
            turns.push([continuous && !removed.has(live) && line.isConnected && pawn.isConnected,
              aligned, visible, pos.e, pos.f, wrap.inert, wrap.querySelectorAll('cg-board').length]);
          }
          return turns;
        } finally { observer.disconnect(); api.destroy(); host.remove(); }
      })()`);
      assert.deepEqual(result, [[true,true,true,150,50,false,1], [true,true,true,200,300,false,1]]);
    });

    await t.test("Self Play releases the clock only after the dial expands, and replays drops from the new side", async () => {
      const result = await evaluate(`(async () => {
        const { createBoard } = await import('/dist/maia-board.js');
        const host = document.createElement('div');
        host.className = 'lfs-maia-game-page is2d';
        host.dataset.lfsSelfPlay = '';
        host.innerHTML = '<div class="lfs-maia-board-stack"><div class="main-board"><div style="width:400px;height:400px"></div></div>'
          + '<div class="material material-top lfs-deployment-reserve"><button data-reserve-color="white" data-reserve-role="pawn">'
          + '<span style="display:block;width:32px;height:32px"></span>1</button></div></div>'
          + '<style>.main-board :is(cg-board,cg-container){display:block;position:absolute;inset:0;width:100%;height:100%}</style>';
        document.body.prepend(host);
        const stack = host.firstChild;
        const wrap = host.querySelector('.main-board').firstChild;
        const api = createBoard(wrap);
        const config = { ...LichessSettings.defaults, boardFlipDurationMs:200, boardFlipSound:null,
          boardFlipReplayPlyMs:650, boardFlipReplayMoves:1, boardFlipClockDurationMs:1200 };
        const reserve = count => ({ white:[{ role:'pawn', label:'Bauer', count }] });
        const state = { orientation:'white', turn:'white', dests:[], instant:true, fen:'4k3/8/8/8/8/8/8/4K3', reserve:reserve(1) };
        const wait = async fn => {
          const until = performance.now() + 3000;
          while (!fn() && performance.now() < until) await new Promise(requestAnimationFrame);
        };
        let ends = 0;
        wrap.addEventListener('lfs-self-play-flip-end', () => ends++);
        const dial = () => wrap.querySelector('.lfs-clock-intro');
        const expanding = () => wrap.hasAttribute('data-lfs-clock-expanding');
        const drop = () => document.querySelector('.lfs-replay-drop');
        try {
          host.dataset.lfsMaiaLayoutPending = '';
          api.update({ ...state, entering:true, clockId:1 }, null, config);
          const waiting = stack.inert && !dial() && !ends;
          delete host.dataset.lfsMaiaLayoutPending;
          await wait(dial);
          const opening = waiting && !!dial() && !expanding();
          await wait(expanding);
          const held = stack.inert && !ends && !!dial();
          for (const arc of dial().querySelectorAll(':scope > path')) arc.getAnimations()[0].finish();
          await wait(() => ends);
          const released = !stack.inert && !dial() && !expanding() && ends === 1;
          api.update({ ...state, orientation:'black', turn:'black', flip:true, clockId:2,
            lastMove:['e2'], fen:'4k3/8/8/8/8/8/4P3/4K3', reserve:reserve(0), replay:[state] }, null, config);
          await wait(drop);
          const inverted = drop()?.style.transform.includes('rotate(180deg)') &&
            getComputedStyle(stack.querySelector('button span')).rotate === '180deg';
          const replay = !!dial() && !expanding() && ends === 1;
          await wait(expanding);
          const pending = stack.inert && expanding() && !drop() && ends === 1;
          api.cancelFlip();
          const cancelled = !stack.inert && !dial() && !expanding() && ends === 2;
          api.update({ ...state, flip:true }, null, config);
          return { opening, held, released, inverted, replay, pending, cancelled, untimed:!dial() };
        } finally { api.destroy(); host.remove(); }
      })()`);
      assert.deepEqual(result, { opening:true, held:true, released:true, inverted:true, replay:true,
        pending:true, cancelled:true, untimed:true });
    });

    await t.test("task backgrounds follow their timer at both widths and only overflowing text scrolls", async () => {
      const source = readFileSync(join(root, "maia-game.html"), "utf8");
      const card = source.match(/<section id="self-play-task-card"[\s\S]*?<\/section>/)[0];
      const css = ["maia-game.css", "game-controls.css"].map(file => readFileSync(join(root, file), "utf8")).join("\n");
      const page = `<!doctype html><html class="maia-native-board" data-self-play><style>${css}</style>
        <body><div class="maia-shell"><main><section id="game-screen" class="maia-game-screen">
        ${card.replace(" hidden ", " ")}</section></main></div></body></html>`;
      const result = await evaluate(`(async () => {
        const frame = document.createElement('iframe');
        frame.style.border = 'none';
        const loaded = new Promise(resolve => frame.onload = resolve);
        frame.srcdoc = ${JSON.stringify(page)};
        document.body.append(frame);
        try {
          await loaded;
          const doc = frame.contentDocument;
          const card = doc.querySelector('#self-play-task-card');
          const text = doc.querySelector('#self-play-task-text');
          const timer = doc.querySelector('#self-play-task-outline');
          return [[340,661], [660,588]].map(([width,height]) => {
            frame.width = width;
            frame.height = height;
            text.textContent = 'Welche Felder kann der schwarze Springer danach erreichen?';
            const radius = parseFloat(getComputedStyle(card).borderTopLeftRadius);
            const edge = getComputedStyle(timer);
            const fit = () => doc.scrollingElement.scrollHeight === height && doc.scrollingElement.scrollWidth === width;
            const short = fit() && text.scrollHeight === text.clientHeight;
            const aligned = radius > 0 && Math.abs(radius - parseFloat(edge.rx) - parseFloat(edge.strokeWidth) / 2) < .1;
            text.textContent = 'Ein langer Aufgabentext. '.repeat(20);
            text.scrollTop = 100;
            return { short, aligned, long:fit() && text.scrollTop > 0 };
          });
        } finally { frame.remove(); }
      })()`);
      assert.deepEqual(result, Array(2).fill({ short:true, aligned:true, long:true }));
    });

    await t.test("resignation keeps the entire hit area under the pointer in the table and in Zen", async () => {
      const source = readFileSync(join(root, "puzzle-playlist.js"), "utf8");
      const buttons = source.slice(source.indexOf("      const button = (label, action, index)"), source.indexOf("      function createRemoveButton()"));
      const result = await evaluate(`(() => {
        const root = document.documentElement;
        const initial = root.hasAttribute("data-lfs-zen-mode");
        const fixture = document.createElement('div');
        fixture.className = 'lfs-maia-game-page round';
        fixture.innerHTML = '<div class="round__app__table"><div class="ricons"></div></div>';
        document.body.append(fixture);
        const zen = document.createElement('div');
        zen.className = 'lfs-self-play-zen-actions';
        LichessBoardOverlay.getIconMenu().append(zen);
        const sent = [];
        const maiaFrame = {contentWindow:{postMessage: data => sent.push(data.action)}};
        const extensionOrigin = () => location.origin;
        ${buttons}
        try {
          const inside = [];
          for (const host of [fixture.querySelector('.ricons'), zen]) {
            root.toggleAttribute("data-lfs-zen-mode", host === zen);
            const flag = createEndButton(host, "resign");
            host.append(button('A'), button('B'), flag);
            const before = flag.getBoundingClientRect();
            flag.click();
            const yes = host.querySelector('.yes'), no = host.querySelector('.no');
            const raised = yes.getBoundingClientRect(), cross = no.getBoundingClientRect();
            inside.push(raised.top < before.top && raised.bottom >= before.bottom &&
              raised.left <= before.left && raised.right >= before.right &&
              cross.width <= 30 && cross.right <= before.left && getComputedStyle(yes).visibility === "visible");
            no.click();
            inside.push(flag.isConnected && !host.querySelector('.act-confirm'));
            flag.click();
            host.querySelector('.yes').click();
          }
          const draw = createEndButton(zen, "draw", 42);
          zen.append(draw);
          const flag = zen.querySelector(".resign");
          const rect = draw.getBoundingClientRect();
          inside.push(rect.top >= flag.getBoundingClientRect().bottom && !!draw.querySelector("svg"));
          draw.click();
          const yes = zen.querySelector(".yes");
          inside.push(yes.title === "Remis bestätigen" && sent.length === 2 &&
            document.elementFromPoint(rect.left + rect.width/2, rect.top + rect.height/2) === yes);
          yes.dispatchEvent(new KeyboardEvent("keydown", {key:"Escape",bubbles:true}));
          inside.push(draw.isConnected && !zen.querySelector(".act-confirm"));
          flag.click();
          draw.click();
          inside.push(flag.isConnected && zen.querySelectorAll(".act-confirm").length === 1);
          const confirm = zen.querySelector(".yes");
          confirm.click();
          confirm.click();
          return {inside, sent};
        } finally {
          zen.remove();
          fixture.remove();
          root.toggleAttribute('data-lfs-zen-mode', initial);
        }
      })()`);
      assert.deepEqual(result, { inside: Array(8).fill(true), sent: ["resign", "resign", "draw"] });
    });

    await t.test("Self Play statistics icon opens and closes the dialog in the Zen menu", async () => {
      const source = readFileSync(join(root, "puzzle-playlist.js"), "utf8").replaceAll("\r\n", "\n");
      const actions = source.slice(source.indexOf("        const openStatistics ="), source.indexOf("      }\n      if (resign) selfPlayZenActions.append"));
      const result = await evaluate(`(() => {
        const root = document.documentElement;
        const zen = root.hasAttribute("data-lfs-zen-mode");
        root.setAttribute("data-lfs-zen-mode", "");
        const chrome = { runtime: { getURL: () => 'about:blank' } };
        const controls = document.createElement('div');
        const button = () => document.createElement('button');
        const remove = button(), addTask = button(), createRemoveButton = button;
        const sendMaiaTheme = () => {}, maiaTaskActive = false;
        const selfPlayZenActions = document.createElement('div');
        selfPlayZenActions.className = 'lfs-self-play-zen-actions';
        LichessBoardOverlay.getIconMenu().append(selfPlayZenActions);
        try {
          ${actions}
          const icon = document.querySelector('#lfs-board-icon-menu .lfs-self-play-statistics svg');
          const appearance = getComputedStyle(icon);
          icon.parentElement.click();
          const modal = document.querySelector('dialog.lfs-maia-task-dialog[open]');
          const close = modal.querySelector('button');
          const visible = getComputedStyle(close).visibility;
          close.click();
          return [appearance.visibility, appearance.opacity, visible, modal.open, !!controls.querySelector('svg')];
        } finally {
          selfPlayZenActions?.remove();
          root.toggleAttribute("data-lfs-zen-mode", zen);
        }
      })()`);
      assert.deepEqual(result, ['visible', '0.25', 'visible', false, true]);
    });

    await t.test("Puzzle buffering turns and replays on one timeline under load", async () => {
      const boardLogic = readFileSync(join(root, "move-preview-board.js"), "utf8");
      const playlist = readFileSync(join(root, "puzzle-playlist.js"), "utf8").split("  chrome.storage.local.get([storageKey,")[0] +
        "globalThis.playlistFixture = { navigateToPlaylistPuzzle, startPuzzleIntro, stop: () => stopIntro?.(), seed: state => { previousPuzzle = state; }, configure: values => { flipSettings = { ...flipSettings, ...values }; } }; })(); });";
      const result = await evaluate(`(async () => {
        const fixture = document.createElement("main");
        fixture.className = "puzzle is2d";
        fixture.innerHTML = '<div class="puzzle__board cg-wrap orientation-white" style="width:400px;height:400px"><cg-container><cg-board style="display:block;width:400px;height:400px"></cg-board></cg-container></div><div class="puzzle__moves"><move>e4</move><move>e5</move><move>Nf3</move></div>';
        document.body.prepend(fixture);
        const board = fixture.querySelector("cg-board");
        const root = document.documentElement;
        const key = "data-lfs-zen-restore-pending";
        const location = { pathname: "/training/First", assign(path) { location.pathname = path; } };
        const chrome = { runtime: { getURL: path => "/" + path } };
        const mount = () => { ${playlist} };
        ${boardLogic}
        const ResizeObserver = window.ResizeObserver;
        const active = new Set();
        let observed = 0;
        window.ResizeObserver = class extends ResizeObserver {
          observe(target, options) {
            if (target.closest("[data-lfs-puzzle-intro]")) { active.add(this); observed++; }
            return super.observe(target, options);
          }
          disconnect() { active.delete(this); return super.disconnect(); }
        };
        try {
          mount();
          board.closest(".cg-wrap").className = "puzzle__board cg-wrap orientation-black";
          board.closest(".cg-wrap").dataset.lfsPuzzleTurn = "white";
          board.innerHTML = '<piece class="white rook" data-key="a1" style="display:block;width:50px;height:50px;transform:translate(700%, 600%)"></piece>'
            + '<piece class="black knight" style="display:block;width:50px;height:50px;transform:translate(200%, 300%)"></piece>';
          const hovering = document.createElement("piece");
          hovering.className = "white bishop";
          hovering.style.cssText = "width:50px;height:50px;transform:translate(150%, 250%)";
          hovering.setAttribute("data-lfs-bounce-running", "");
          board.append(hovering);
          const spin = hovering.animate([{ transform:"rotate(180deg)" },{ transform:"rotate(270deg)" }],
            { duration:1000, pseudoElement:"::before" });
          spin.pause();
          spin.currentTime = 500;
          playlistFixture.navigateToPlaylistPuzzle("AbC12");
          spin.cancel();
          board.replaceChildren();
          board.closest(".cg-wrap").className = "puzzle__board cg-wrap orientation-white";
          const immediate = location.pathname === "/training/AbC12" && board.parentElement.getAnimations().length === 0;
          mount();
          playlistFixture.configure({ boardFlipDurationMs: 900, boardFlipReplayPlyMs: 260, boardFlipReplaySlowdownPercent: 100 });
          root.setAttribute(key, "");
          const zen = root.hasAttribute("data-lfs-zen-mode");
          root.setAttribute("data-lfs-zen-mode", "");
          const wrap = board.closest(".cg-wrap");
          wrap.setAttribute("data-lfs-zen-board", "");
          const style = getComputedStyle(wrap);
          const previous = wrap.querySelector("[data-lfs-playlist-previous] piece.white.rook");
          const previousLine = wrap.querySelector("[data-lfs-playlist-previous] .lfs-self-play-turn-outline");
          const visible = style.opacity === "1" && style.transitionDuration === "0s" &&
            previous?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
            getComputedStyle(board.parentElement).opacity === "0";
          // A puzzle redraw can remove the entire wrapper a frame before its
          // replacement is available. The same cover must bridge the gap.
          const beforeGap = previous.getBoundingClientRect();
          wrap.remove();
          await new Promise(requestAnimationFrame);
          const duringGap = previous.getBoundingClientRect();
          const covered = previous.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
            ["left", "top", "width", "height"].every(key => Math.abs(beforeGap[key] - duringGap[key]) < .1);
          fixture.prepend(wrap);
          await new Promise(requestAnimationFrame);
          const retained = wrap.contains(previous) && wrap.querySelectorAll("[data-lfs-playlist-previous]").length === 1;
          wrap.removeAttribute("data-lfs-zen-board");
          root.toggleAttribute("data-lfs-zen-mode", zen);
          await playlistFixture.startPuzzleIntro("AbC12", board, fixture);
          const waitingLayer = previous.closest("[data-lfs-puzzle-intro]");
          // Give the hidden replay time to prepare during Zen measurement.
          for (let i = 0; i < 10 && waitingLayer.querySelectorAll("cg-container").length !== 2; i++) {
            await new Promise(requestAnimationFrame);
          }
          const prepared = waitingLayer.querySelector("cg-container");
          const waiting = !!waitingLayer && !fixture.querySelector("[data-lfs-puzzle-playing]");
          root.removeAttribute(key);
          await playlistFixture.startPuzzleIntro("AbC12", board, fixture);
          const overlay = fixture.querySelector("[data-lfs-puzzle-playing]");
          const [incoming, outgoing] = [...overlay.querySelectorAll("cg-container")];
          const [away] = outgoing.getAnimations();
          const [back] = incoming.getAnimations();
          const cut = back.effect.getTiming().delay;
          const clocks = prepared === incoming && away.startTime === back.startTime && cut === away.effect.getTiming().duration;
          const bishop = outgoing.querySelector("piece.white.bishop");
          const oldPosition = bishop.style.transform === "translate(150%, 250%)" &&
            Math.abs((parseFloat(bishop.style.rotate) + 360) % 360 - 45) < .01 &&
            overlay === waitingLayer && outgoing.querySelector("piece.white.rook") === previous &&
            previous.style.transform === "translate(700%, 600%)" &&
            outgoing.parentElement.classList.contains("orientation-black") &&
            getComputedStyle(previous, "::before").transform === "matrix(-1, 0, 0, -1, 0, 0)" &&
            getComputedStyle(outgoing.querySelector("piece.black.knight"), "::before").transform === "none" &&
            getComputedStyle(incoming.querySelector("piece.white.rook"), "::before").transform === "none" &&
            getComputedStyle(incoming.querySelector("piece.black.knight"), "::before").transform === "matrix(-1, 0, 0, -1, 0, 0)" &&
            getComputedStyle(incoming).opacity === "0" && getComputedStyle(board.parentElement).opacity === "0";
          const nextLine = incoming.querySelector(".lfs-self-play-turn-outline");
          const edge = overlay.querySelector(".lfs-board-edge");
          // The side is shaded relative to the line. Both paints must stay
          // fixed while their mix follows the transform on every facet.
          const shade = line => {
            const probe = document.createElement('div');
            probe.style.backgroundColor = 'color-mix(in srgb, ' + line.style.color + ' 82%, black)';
            overlay.append(probe);
            const color = getComputedStyle(probe).backgroundColor;
            probe.remove();
            return color;
          };
          const fromPaint = shade(previousLine), toPaint = shade(nextLine);
          const synchronizedEdge = () => edge.isConnected && edge.getBoundingClientRect().width > 1 &&
            !edge.parentElement.getAnimations().length && [...edge.parentElement.children].every(strip => {
              const paint = strip.firstElementChild;
              const motion = strip.getAnimations()[0], fade = paint?.getAnimations()[0];
              return fade && motion.startTime === back.startTime && fade.startTime === motion.startTime &&
                getComputedStyle(strip).backgroundColor === fromPaint && getComputedStyle(paint).backgroundColor === toPaint &&
                Math.abs(parseFloat(getComputedStyle(paint).opacity) - motion.effect.getComputedTiming().progress) < .001;
            });
          const outlines = !!previousLine && outgoing.contains(previousLine) &&
            previousLine.style.color === "var(--lfs-white-piece-color)" &&
            nextLine?.style.color === "var(--lfs-black-piece-color)" &&
            [incoming, outgoing].every(face => face.querySelector(".lfs-self-play-turn-outline path"));
          const bufferedMoves = incoming.getAnimations({ subtree: true }).filter(animation => animation.effect.target?.localName === "piece");
          const replayReady = bufferedMoves.length === 3 &&
            bufferedMoves.every(animation => Math.abs(animation.startTime - back.startTime - cut) < 1);
          const frameAt = threshold => new Promise(resolve => {
            function check() {
              if (!overlay.isConnected || back.currentTime >= threshold) resolve();
              else requestAnimationFrame(check);
            }
            requestAnimationFrame(check);
          });
          await frameAt(cut - 90);
          const outgoingColor = synchronizedEdge();
          const before = back.currentTime < cut && getComputedStyle(outgoing).opacity === "1";
          const blockUntil = performance.now() + 180;
          while (performance.now() < blockUntil) {}
          await frameAt(cut + 60);
          const edgeColor = outgoingColor && synchronizedEdge();
          const after = before && getComputedStyle(incoming).opacity === "1" &&
            getComputedStyle(outgoing).opacity === "0" && incoming.getBoundingClientRect().width > 20;
          await new Promise(resolve => setTimeout(resolve, 1150));
          const landed = !overlay.isConnected && !edge.parentElement && board.parentElement.style.opacity === "" && active.size === 0;
          for (let i = 0; i < 30; i++) {
            const id = "C" + String(i).padStart(4, "0");
            location.pathname = "/training/" + id;
            await playlistFixture.startPuzzleIntro(id, board, fixture);
            if (i % 2 === 0) document.dispatchEvent(new Event("keydown"));
            else playlistFixture.stop();
          }
          return { visible, covered, retained, immediate, waiting, clocks, oldPosition, outlines, edgeColor, replayReady, after, landed, observed, active: active.size,
            overlays: fixture.querySelectorAll("[data-lfs-puzzle-intro]").length, animations: fixture.getAnimations({ subtree: true }).length, rendered: board.parentElement.style.opacity };
        } finally {
          playlistFixture?.stop();
          window.ResizeObserver = ResizeObserver;
          root.removeAttribute(key);
          fixture.remove();
          delete window.playlistFixture;
        }
      })()`);
      assert.deepEqual(result, { visible: true, covered: true, retained: true, immediate: true, waiting: true, clocks: true, oldPosition: true, outlines: true,
        edgeColor: true, replayReady: true, after: true, landed: true, observed: 0, active: 0, overlays: 0, animations: 0, rendered: "" });
    });

    await t.test("Rounded board edges follow both corners through the flip", async () => {
      const result = await evaluate(`(async () => {
        const { animateBufferedBoardFlip } = await import('/dist/maia-board.js');
        const mount = document.createElement('div');
        mount.style.cssText = 'position:fixed;left:56px;top:56px;width:400px;height:400px;z-index:2147483647';
        mount.innerHTML = '<cg-container style="position:absolute;inset:0"><cg-board style="width:100%;height:100%"></cg-board></cg-container>'.repeat(2);
        document.body.append(mount);
        const settings = { ...LichessSettings.defaults, boardFlipThicknessPercent:5,
          boardFlipDurationMs:1000, boardFlipCurve:[0,0,1,-90], boardFlipWobblePercent:0,
          boardFlipPitchDeg:0, boardFlipTiltDeg:0, boardFlipShrinkPercent:0, boardFlipPerspectivePercent:0 };
        const results = [];
        let cancel;
        try {
          for (const reverse of [false, true]) {
            const [front, back] = mount.children;
            zenTesting.roundOutline(front);
            zenTesting.roundOutline(back);
            cancel = animateBufferedBoardFlip(front, back, { ...settings, boardFlipReverse:reverse }, () => {});
            const rim = mount.querySelector('.lfs-board-rim');
            const strips = [...rim.children];
            const motions = strips.map(strip => strip.getAnimations()[0]);
            results.push(strips.length > 3 && motions.every(m => m.startTime === cancel.startTime &&
              m.effect.getKeyframes().every(k => k.transform && !k.clipPath)));
            for (const strip of strips) strip.style.pointerEvents = 'auto';
            for (const motion of motions) motion.pause();
            const hits = (x, y) => strips.includes(document.elementFromPoint(x, y));
            for (const time of [250, 500, 750]) {
              for (const motion of motions) motion.currentTime = time;
              const side = (reverse ? -1 : 1) * Math.sign(time - 500);
              // At 45 degrees the 25px corner curves inward. The same row
              // just outside the curve must stay empty. At 90 it spans both tips.
              const x = 256 + side * 201 * Math.SQRT1_2;
              for (const y of [58,454]) {
                results.push(hits(x - side * 10, y) && (!side || !hits(x + side * 5, y)));
              }
              // At the pivot there must be one solid surface from tip to tip,
              // including every seam between the corner facets and the body.
              if (!side) results.push(Array.from({ length: 400 }, (_, i) => hits(256, 56.5 + i)).every(Boolean));
            }
            cancel();
            results.push(!rim.isConnected && motions.every(m => m.playState === 'idle'));
          }
          return results;
        } finally { cancel?.(); mount.remove(); }
      })()`);
      assert.deepEqual(result, Array(18).fill(true));
    });

    await t.test("Self Play measures a hidden board before rotating it in", async () => {
      const result = await evaluate(`(async () => {
        const { createBoard } = await import('/dist/maia-board.js');
        const wrap = document.createElement('div');
        wrap.style.cssText = 'display:none;position:relative;width:496px;height:496px';
        document.body.append(wrap);
        const board = createBoard(wrap);
        try {
          wrap.style.display = 'block';
          board.update({ fen: '4k3/8/8/8/8/8/8/4K3', orientation: 'white', turn: 'white',
            dests: [], flip: true, entering: true }, null,
            { ...LichessSettings.defaults, boardFlipPerspectivePercent: 50 });
          const face = wrap.querySelector('cg-container');
          const animation = face.getAnimations().find(a => a.effect.getKeyframes()[0].transform);
          return [face.offsetWidth, animation.effect.getKeyframes()[0].transform];
        } finally { board.destroy(); wrap.remove(); }
      })()`);
      assert.equal(result[0], 496);
      assert.match(result[1], /perspective\(1116px\)/);
    });

    await t.test("Victory sequence and puzzle replay release the board", async () => {
      const result = await evaluate(`(async () => {
        const { createBoard, puzzleHistory } = await import('/dist/maia-board.js');
        const wrap = document.createElement('div');
        wrap.style.cssText = 'position:relative;width:400px;height:400px';
        document.body.append(wrap);
        const board = createBoard(wrap);
        try {
          const start = { fen: '4k3/8/8/8/8/8/8/R2QK3', orientation: 'white', turn: 'white', dests: [] };
          board.update(start);
          await new Promise(resolve => requestAnimationFrame(resolve));
          const settings = { ...LichessSettings.defaults, boardFlipDurationMs: 200, boardFlipReplayPlyMs: 150, boardFlipReplayMoves: 3,
            boardFlipReplaySlowdownPercent: 100, previewRewindOverlapPercent: 35 };
          board.update({ ...start, flip: true, finishedTransition: 'black' }, null, settings);
          const delayedEdge = wrap.querySelector('.lfs-board-edge').getBoundingClientRect().width === 0;
          const timing = selector => wrap.querySelector(selector).getAnimations().find(a =>
            a.effect.getKeyframes().some(k => k.opacity === '0')).effect.getTiming();
          const target = wrap.querySelector('piece.rook');
          const pulse = target.getAnimations().find(a => a.effect.getKeyframes().some(k => '--lfs-finale-mix' in k));
          pulse.pause();
          pulse.currentTime = pulse.effect.getTiming().delay + pulse.effect.getTiming().duration / 2;
          const peak = parseFloat(getComputedStyle(target).getPropertyValue('--lfs-defense-highlight-mix'));
          const queen = timing('piece.queen');
          const rook = timing('piece.rook'), white = timing('piece.white.king'), black = timing('piece.black.king');
          board.cancelFlip();
          const done = new Promise(resolve => wrap.addEventListener('lfs-self-play-flip-end', resolve, { once: true }));
          const line = puzzleHistory('1. e4 d5 2. exd5 Qxd5', 3);
          let intermediateMark = false;
          let approach = false;
          const ranks = [];
          const sample = () => {
            if (!wrap.inert) return;
            const buffer = wrap.querySelector('cg-board[data-lfs-puzzle-buffer]');
            if (buffer?.querySelector('square.last-move')) intermediateMark = true;
            const queen = buffer?.querySelector('piece.black.queen');
            const pawn = [...buffer?.querySelectorAll('piece.white.pawn') ?? []].find(p => p.cgKey === 'e4');
            if (queen && getComputedStyle(buffer.parentElement).opacity === "1") {
              // Black orientation: rank grows down the screen. Measure in
              // board coordinates so perspective cannot mask a reversal.
              const rank = 1 + new DOMMatrix(getComputedStyle(queen).transform).f / queen.offsetHeight;
              ranks.push(rank);
              const visible = pawn && getComputedStyle(pawn).opacity === "1";
              if (visible && rank < 7.99 && rank > 5.01) approach = true;
              if (visible && rank <= 5.01) duplicate = true;
            }
            requestAnimationFrame(sample);
          };
          let duplicate = false;
          const observer = new MutationObserver(() => {
            for (const board of wrap.querySelectorAll('cg-board')) {
              const pieces = [...board.querySelectorAll('piece:not(.ghost)')];
              if (new Set(pieces.map(piece => piece.cgKey)).size < pieces.length) duplicate = true;
            }
          });
          observer.observe(wrap, { childList: true, subtree: true });
          wrap.dataset.lfsPuzzleIntro = '';
          const sync = () => document.dispatchEvent(new Event('lfs-self-play-turn-change'));
          sync();
          const hasOutline = () => !!wrap.querySelector('cg-container > .lfs-self-play-turn-outline path');
          const outgoing = hasOutline();
          board.update({ ...start, ...line, orientation: 'black', flip: true }, sync, { ...settings, selfPlayTurnOutline: true });
          sample();
          await Promise.race([done, new Promise(resolve => setTimeout(resolve, 2000))]);
          observer.disconnect();
          const continuous = ranks.every((rank, i) => rank >= 4.99 && rank <= 8.01 &&
            (!i || rank <= ranks[i - 1] + .01));
          return [delayedEdge, continuous, approach, duplicate, peak === settings.defenseHighlightWhiteMixPercent, queen.delay < rook.delay + rook.duration && rook.duration >= 1200, !target.hasAttribute('data-lfs-finale'), rook.delay + rook.duration < white.delay, white.delay + white.duration < black.delay,
            intermediateMark, [...wrap.querySelectorAll('square.last-move')].map(square => square.cgKey).sort().join(''),
            line.replay.length, line.lastMove.join(''), wrap.inert, wrap.querySelectorAll('piece.pawn').length, outgoing, hasOutline()];
        } finally { board.destroy(); wrap.remove(); }
      })()`);
      assert.deepEqual(result, [true, true, true, false, true, true, true, true, true, false, "d5d8", 4, "d8d5", false, 14, true, true]);
    });

    await t.test("Self Play keeps the new Zen board visible when resizing mid-flip", async () => {
      const result = await evaluate(`(async () => {
        const { createBoard } = await import('/dist/maia-board.js');
        const app = document.createElement('div');
        app.className = 'round__app';
        app.innerHTML = '<div class="lfs-maia-board-stack" style="width:400px"><div class="main-board" style="position:relative;aspect-ratio:1;width:100%"><div style="width:100%;height:100%;position:absolute"></div></div><div class="material material-bottom">+1</div></div>';
        document.body.prepend(app);
        const stack = app.firstChild;
        const wrap = stack.firstChild.firstChild;
        const style = document.createElement('style');
        style.textContent = '.lfs-maia-board-stack :is(cg-container,cg-board){display:block;position:absolute;inset:0;width:100%;height:100%}';
        app.append(style);
        const board = createBoard(wrap, () => {}, () => {});
        const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
        const start = { fen: '4k3/8/8/8/8/8/8/4K3', orientation: 'white', turn: 'white', dests: [] };
        try {
          board.update(start);
          zenTesting.syncBoardLayout();
          zenTesting.setZenMode(true);
          zenTesting.syncBoardLayout();
          await frame();
          await frame();
          let maxError = 0;
          const sample = () => {
            const rook = wrap.querySelector('piece.rook');
            if (rook) {
              const width = parseFloat(wrap.querySelector('cg-container').style.width);
              const x = new DOMMatrix(rook.style.transform).e;
              maxError = Math.max(maxError, Math.abs(x - width * 7 / 8));
            }
            if (stack.inert) requestAnimationFrame(sample);
          };
          const done = new Promise(resolve => wrap.addEventListener('lfs-self-play-flip-end', resolve, { once: true }));
          board.update({ ...start, flip: true, fen: '4k3/8/8/8/8/8/8/R3K3', orientation: 'black', turn: 'black' }, () => {
            requestAnimationFrame(sample);
            // Simulate two layout passes as the incoming face turns toward the player.
            requestAnimationFrame(() => {
              stack.style.width = '392px';
              requestAnimationFrame(() => { stack.style.width = '400px'; });
            });
          });
          if (stack.inert) await Promise.race([done, new Promise(resolve => setTimeout(resolve, 2000))]);
          await frame();
          await frame();
          const field = wrap.querySelector('cg-board');
          const rect = field.getBoundingClientRect();
          const rook = field.querySelector('piece.rook').getBoundingClientRect();

          // An inset surface exposes changes between projected and resting geometry.
          style.textContent += '.lfs-maia-board-stack cg-board{width:97%;height:97%}';
          const transforms = () => [...wrap.querySelectorAll('cg-board:not([data-lfs-puzzle-buffer]) > piece:not(.ghost)')]
            .map(piece => [piece.cgKey, piece.style.transform]);
          board.update({ ...start, flip: true, fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR' });
          const animated = stack.inert;
          let incoming, bufferAligned = true;
          if (animated) {
            const deadline = performance.now() + 2000;
            while (stack.inert && performance.now() < deadline) {
              await frame();
              if (stack.inert && wrap.classList.contains('orientation-white')) {
                incoming = transforms();
                const buffer = wrap.querySelector('cg-board[data-lfs-puzzle-buffer]');
                const pieces = new Map([...buffer.querySelectorAll('piece')].map(p => [p.cgKey, p]));
                bufferAligned &&= pieces.size === 32 && incoming.every(([key, transform]) => {
                  const fixed = new DOMMatrix(transform), shown = new DOMMatrix(getComputedStyle(pieces.get(key)).transform);
                  return Math.hypot(fixed.e - shown.e, fixed.f - shown.f) < .1;
                });
              }
            }
          }
          await frame();
          await frame();
          const resting = transforms();
          const size = wrap.querySelector('cg-board').getBoundingClientRect().width / 8;
          const stableLanding = bufferAligned && resting.length === 32 && !stack.inert &&
            (!animated || JSON.stringify(incoming) === JSON.stringify(resting)) &&
            resting.every(([key, transform]) => {
              const point = new DOMMatrix(transform);
              return Math.abs(point.e - (key.charCodeAt(0) - 97) * size) < .1 &&
                Math.abs(point.f - (8 - Number(key[1])) * size) < .1;
            });
          return { stableLanding, width: rect.width, height: rect.height, visible: getComputedStyle(wrap.querySelector('cg-board')).visibility,
            stable: maxError < 0.1, unlocked: !stack.inert, x: Math.round(rook.left - rect.left), y: Math.round(rook.top - rect.top) };
        } finally {
          board.destroy();
          zenTesting.observeZenBoardSize(null, null);
          zenTesting.setBoard(null);
          document.documentElement.removeAttribute('data-lfs-zen-mode');
          app.remove();
          zenTesting.syncBoardSizeCap(null);
        }
      })()`);
      assert.deepEqual(result, { stableLanding: true, width: 400, height: 400, visible: "visible", stable: true, unlocked: true, x: 350, y: 0 });
    });

    await t.test("the final replay frame stays aligned with a right-anchored Chessground after rounding", async () => {
      const measure = () => evaluate(`(async () => {
        const { createBoard } = await import('/dist/maia-board.js');
        const host = document.createElement('div');
        host.className = 'lfs-maia-game-page is2d';
        host.setAttribute('data-lfs-self-play', '');
        host.innerHTML = '<div class="main-board"><div style="width:405px;height:405px"></div></div>'
          + '<style>.main-board cg-container {display:block;position:absolute;top:0;right:0;width:100%;height:100%}'
          + '.main-board cg-board {width:100%;height:100%}</style>';
        document.body.prepend(host);
        const wrap = host.firstChild.firstChild;
        const api = createBoard(wrap);
        const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
        const start = { orientation:'white', turn:'white', fen:'4k3/8/8/8/8/8/4P3/4K3', dests:[], instant:true };
        const live = () => wrap.querySelector(':scope > cg-container > cg-board');
        const bounds = board => {
          const rect = board.getBoundingClientRect();
          return [rect.left - wrap.getBoundingClientRect().left, rect.width];
        };
        try {
          api.update(start);
          await frame();
          const before = bounds(live());
          api.update({ ...start, flip:true, orientation:'black', turn:'black',
            fen:'4k3/8/8/8/4P3/8/8/4K3', lastMove:['e2','e4'], replay:[start] }, undefined,
            { ...LichessSettings.defaults, boardFlipDurationMs:180, boardFlipReplayPlyMs:450 });
          const buffer = wrap.querySelector('[data-lfs-puzzle-buffer]');
          const [move] = buffer.querySelector('piece.pawn').getAnimations();
          move.pause();
          move.currentTime = move.effect.getTiming().duration - 1;
          await buffer.parentElement.getAnimations()[0].finished;
          await frame();
          const replay = bounds(buffer);
          // At 100% only the offset changes. At 150% the width also becomes fractional.
          wrap.style.width = wrap.style.height = '406.5px';
          await frame();
          await frame();
          const resized = bounds(buffer);
          const done = new Promise(resolve => wrap.addEventListener('lfs-self-play-flip-end', resolve, { once:true }));
          move.finish();
          await done;
          return { before, replay, resized, landed:bounds(live()) };
        } finally {
          api.destroy();
          host.remove();
        }
      })()`);
      assert.deepEqual(await measure(), { before:[5, 400], replay:[5, 400], resized:[6.5, 400], landed:[6.5, 400] });
      const scale = deviceScaleFactor => send("Emulation.setDeviceMetricsOverride", {
        width: 512, height: 512, deviceScaleFactor, mobile: false
      });
      try {
        await scale(1.5);
        const { resized, landed } = await measure();
        assert.ok(!Number.isInteger(landed[1]));
        assert.deepEqual(resized, landed);
      } finally {
        await scale(1);
      }
    });

    await t.test("same-side flips measure a flat live face and match device-pixel rounding at handoff", async () => {
      const result = await evaluate(`(async () => {
        const { createBoard } = await import('/dist/maia-board.js');
        const host = document.createElement('div');
        host.innerHTML = '<div class="main-board" style="width:405px;height:405px"><div style="width:405px;height:405px"></div></div>';
        const wrap = host.firstChild.firstChild;
        const style = document.createElement('style');
        style.textContent = '.main-board :is(cg-container,cg-board){display:block;position:absolute;inset:0;width:100%;height:100%}';
        host.append(style);
        document.body.prepend(host);
        const api = createBoard(wrap);
        const start = { fen: '4k3/8/8/8/8/8/8/4K3', orientation: 'white', turn: 'white', dests: [] };
        try {
          api.update(start);
          const live = wrap.querySelector('cg-container');
          const flatWidth = live.getBoundingClientRect().width;
          let atSwap;
          const done = new Promise(resolve => wrap.addEventListener('lfs-self-play-flip-end', resolve, {once:true}));
          api.update({ ...start, flip:true }, () => {
            const buffer = wrap.querySelector('[data-lfs-puzzle-intro]');
            atSwap = [live.getBoundingClientRect().width, buffer.getBoundingClientRect().width];
          });
          if (wrap.inert) await Promise.race([done, new Promise(resolve => setTimeout(resolve, 2000))]);
          return [flatWidth, ...atSwap, live.getBoundingClientRect().width];
        } finally {
          api.destroy(); host.remove();
        }
      })()`);
      assert.deepEqual(result, [400, 400, 400, 400]);
    });

    await t.test("zen board stays centered while Lichess replaces its container", async () => {
      await send("Emulation.setDeviceMetricsOverride", { width: 800, height: 600, deviceScaleFactor: 1, mobile: false });
      const result = await evaluate(`(() => {
        const root = document.documentElement;
        const createHost = () => {
          const host = document.createElement('div');
          host.className = 'analyse__board lfs-jitter-host';
          host.style.cssText = 'position:absolute;left:40px;top:80px;width:600px;height:500px';
          host.innerHTML = '<div class="main-board" style="position:relative;width:600px;height:500px"><div class="cg-wrap" style="position:absolute;left:0;top:0;width:320px;height:320px"><cg-board style="width:75%;height:75%"></cg-board></div></div><div class="material material-top" style="width:24px;height:20px">+1</div>';
          document.body.append(host);
          return host;
        };
        root.setAttribute('data-lfs-zen-mode', '');
        const first = createHost();
        zenTesting.setBoard(first);
        zenTesting.observeZenBoardSize(first, first.querySelector('cg-board'));
        zenTesting.syncBoardLayout();
        first.remove();
        zenTesting.syncBoardLayout();
        const modeStayedOnDuringGap = root.hasAttribute('data-lfs-zen-mode');
        createHost();
        zenTesting.syncBoardLayout();
        return { modeStayedOnDuringGap };
      })()`);
      assert.equal(result.modeStayedOnDuringGap, true);
      const centers = await evaluate(`(async () => {
        const values = [];
        for (let index = 0; index < 4; index++) {
          await new Promise(resolve => requestAnimationFrame(resolve));
          const host = document.querySelector('.lfs-jitter-host');
          const board = host.querySelector('cg-board').getBoundingClientRect();
          const material = host.querySelector('.material').getBoundingClientRect();
          values.push({ center: (board.left + board.right) / 2, gap: material.left - board.right });
        }
        return { values, viewportCenter: window.innerWidth / 2 };
      })()`);
      assert.ok(centers.values.every(({ center, gap }) => Math.abs(center - centers.viewportCenter) < 0.5 && gap > 0 && gap < 10));
      await evaluate(`(() => {
        zenTesting.setZenMode(false);
        zenTesting.observeZenBoardSize(null, null);
        document.querySelector('.lfs-jitter-host')?.remove();
      })()`);
      await send("Emulation.setDeviceMetricsOverride", { width: 512, height: 512, deviceScaleFactor: 1, mobile: false });
    });
    await t.test("F11 and Zen keep the board size and alignment in every toggle order", async () => {
      await send("Emulation.setDeviceMetricsOverride", {
        width: 800, height: 600, screenWidth: 1200, screenHeight: 800, deviceScaleFactor: 1, mobile: false
      });
      const availableHeight = await evaluate("screen.availHeight");
      const normalHeight = Math.max(100, availableHeight - 100);
      const metrics = height => ({
        width: height >= availableHeight ? 1200 : 800, height,
        screenWidth: 1200, screenHeight: availableHeight, deviceScaleFactor: 1, mobile: false
      });
      await send("Emulation.setDeviceMetricsOverride", metrics(normalHeight));
      await evaluate(`(() => {
        const root = document.documentElement;
        const decoy = document.createElement('main');
        decoy.className = 'lfs-decoy-main';
        decoy.innerHTML = '<div class="cg-wrap lfs-decoy-wrap" style="width:64px;height:64px"><cg-board></cg-board></div>';
        const inactivePuzzle = document.createElement('div');
        inactivePuzzle.className = 'puzzle__board lfs-inactive-puzzle';
        inactivePuzzle.style.cssText = 'display:none;width:900px;height:900px';
        inactivePuzzle.innerHTML = '<div class="cg-wrap lfs-inactive-puzzle-wrap" style="width:900px;height:900px"><cg-board></cg-board></div>';
        document.body.prepend(decoy);
        document.body.prepend(inactivePuzzle);
        const host = document.createElement('div');
        host.className = 'analyse__board main-board lfs-sequence-host';
        host.style.cssText = 'position:relative;left:40px;top:80px;width:320px;height:320px';
        host.innerHTML = '<div class="cg-wrap lfs-sequence-wrap" style="position:absolute;left:0;top:0;width:100%;height:100%"><cg-container style="position:absolute;inset:0"><cg-board style="width:75%;height:75%"></cg-board></cg-container></div><div class="material material-top"><div><mpiece class="pawn"></mpiece></div><score>+1</score></div>';
        const promotion = document.createElement('div');
        promotion.id = 'promotion-choice';
        promotion.style.cssText = 'position:absolute;left:0;top:0;width:40px;height:40px';
        document.body.append(promotion);
        const toolbar = document.createElement('div');
        toolbar.id = 'lfs-puzzle-playlist-toolbar';
        toolbar.dataset.solved = 'true';
        toolbar.innerHTML = '<div class="lfs-review-ratings"><span class="lfs-review-label lfs-review-label-easy">Einfach</span><input class="lfs-review-slider" type="range"><span class="lfs-review-label lfs-review-label-hard">Schwer</span></div>';
        document.body.append(toolbar);
        const pvBox = document.createElement('div');
        pvBox.className = 'pv_box';
        pvBox.style.cssText = 'position:absolute;left:20px;top:20px;width:200px;height:40px';
        pvBox.innerHTML = '<div class="pv"><strong>+1</strong><span class="pv-san">e4</span></div>';
        document.body.append(pvBox);
        zenTesting.syncPvLineSliders();
        const responsiveStyle = document.createElement('style');
        responsiveStyle.id = 'lfs-sequence-style';
        responsiveStyle.textContent = '@media (min-height: ${availableHeight}px) { .lfs-sequence-host { width:400px!important; height:400px!important; } .lfs-sequence-wrap { width:100vw!important; height:100vh!important; min-width:100vw!important; min-height:100vh!important; } }';
        document.head.append(responsiveStyle);
        document.body.append(host);
        host.setAttribute('data-lfs-zen-board', '');
        zenTesting.setBoard(host);
        zenTesting.observeZenBoardSize(host, host.querySelector('cg-board'));
        zenTesting.syncBoardSizeCap();
        return { host, responsiveStyle };
      })()`);
      assert.equal(await evaluate("zenTesting.findMainBoard() === document.querySelector('.lfs-sequence-wrap cg-board')"), true,
        "the visible analysis board takes priority over larger hidden and earlier generic boards");
      assert.equal(await evaluate("document.querySelector('.lfs-decoy-wrap').hasAttribute('data-lfs-board-size-cap')"), false);
      assert.equal(await evaluate("document.querySelector('.lfs-inactive-puzzle-wrap').hasAttribute('data-lfs-board-size-cap')"), false);
      assert.equal(await evaluate("document.querySelector('.lfs-sequence-wrap').hasAttribute('data-lfs-board-size-cap')"), false);

      for (const size of [240, 480, 320]) {
        await evaluate(`(() => {
          const host = document.querySelector('.lfs-sequence-host');
          host.style.width = host.style.height = '${size}px';
          return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        })()`);
        const boardWidth = await evaluate("document.querySelector('.lfs-sequence-wrap cg-board').getBoundingClientRect().width");
        assert.equal(boardWidth, size * 0.75, "windowed boards follow the current available space");
        await send("Emulation.setDeviceMetricsOverride", metrics(availableHeight));
        await evaluate("zenTesting.handleViewportChange()");
        assert.equal(await evaluate("document.querySelector('.lfs-sequence-wrap cg-board').getBoundingClientRect().width"), boardWidth,
          "F11 preserves the most recently resized board, not its initial size");
        await send("Emulation.setDeviceMetricsOverride", metrics(normalHeight));
        await evaluate("zenTesting.handleViewportChange()");
      }

      const sequences = [
        ["zenOn", "zenOff", "fullOn", "fullOff"],
        ["zenOn", "fullOn", "zenOff", "fullOff"],
        ["zenOn", "fullOn", "fullOff", "zenOff"],
        ["fullOn", "fullOff", "zenOn", "zenOff"],
        ["fullOn", "zenOn", "zenOff", "fullOff"],
        ["fullOn", "zenOn", "fullOff", "zenOff"],
        ["zenOn", "fullOn", "fullOff", "fullOn", "fullOff", "zenOff"],
        ["fullOn", "zenOn", "zenOff", "zenOn", "fullOff", "zenOff"]
      ];
      for (const sequence of sequences) {
        await send("Emulation.setDeviceMetricsOverride", metrics(normalHeight));
        await evaluate("zenTesting.setZenMode(false); zenTesting.syncBoardSizeCap();");
        let zenActive = false;
        let fullscreenActive = false;
        for (const step of sequence) {
          if (step === "fullOn" || step === "fullOff") {
            fullscreenActive = step === "fullOn";
            await send("Emulation.setDeviceMetricsOverride", metrics(fullscreenActive ? availableHeight : normalHeight));
            await evaluate("zenTesting.handleViewportChange()");
          } else {
            zenActive = step === "zenOn";
            await evaluate(`zenTesting.setZenMode(${zenActive})`);
          }
          await evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))))");

          const state = await evaluate(`(() => {
            const wrapper = document.querySelector('.lfs-sequence-wrap');
            const board = wrapper.querySelector('cg-board');
            const boardRect = board.getBoundingClientRect();
            const materialElement = wrapper.closest('.lfs-sequence-host').querySelector('.material');
            const material = materialElement.getBoundingClientRect();
            const promotion = document.querySelector('#promotion-choice').getBoundingClientRect();
            const slider = document.querySelector('.lfs-review-slider');
            return {
              zen: document.documentElement.hasAttribute('data-lfs-zen-mode'),
              fullscreen: window.innerHeight >= ${availableHeight},
              locked: wrapper.hasAttribute('data-lfs-board-size-cap'),
              width: boardRect.width,
              height: boardRect.height,
              uiScale: Number(document.documentElement.style.getPropertyValue('--lfs-board-ui-scale')),
              sliderHeight: slider.getBoundingClientRect().height,
              ratingLabelFontSize: Number.parseFloat(getComputedStyle(document.querySelector('.lfs-review-label')).fontSize),
              pvSliderHeight: document.querySelector('.pv_box input[type="range"]').getBoundingClientRect().height,
              pieceSize: materialElement.querySelector('mpiece').getBoundingClientRect().width,
              materialFontSize: Number.parseFloat(getComputedStyle(materialElement.querySelector('score')).fontSize),
              promotionRect: [promotion.left, promotion.top, promotion.width, promotion.height],
              boardRect: [boardRect.left, boardRect.top, boardRect.width, boardRect.height],
              boardCenter: (boardRect.left + boardRect.right) / 2,
              materialGap: material.left - boardRect.right,
              viewportCenter: window.innerWidth / 2
            };
          })()`);
          assert.equal(state.zen, zenActive, `${sequence.join(" -> ")}: Zen state after ${step}`);
          assert.equal(state.fullscreen, fullscreenActive, `${sequence.join(" -> ")}: fullscreen state after ${step}`);
          assert.equal(state.locked, zenActive || fullscreenActive, `${sequence.join(" -> ")}: size cap after ${step}`);
          assert.equal(state.width, 240, `${sequence.join(" -> ")}: board width after ${step}`);
          assert.equal(state.height, 240, `${sequence.join(" -> ")}: board height after ${step}`);
          assert.equal(state.uiScale, 1, `${sequence.join(" -> ")}: board UI scale after ${step}`);
          assert.equal(state.sliderHeight, 30, `${sequence.join(" -> ")}: rating slider scale after ${step}`);
          assert.equal(state.ratingLabelFontSize, 12.8, `${sequence.join(" -> ")}: rating labels stay readable after ${step}`);
          assert.equal(state.pvSliderHeight, settings.defaults.pvSliderAreaHeightPx, `${sequence.join(" -> ")}: candidate slider scale after ${step}`);
          assert.equal(state.pieceSize, 20, `${sequence.join(" -> ")}: captured piece after ${step}`);
          assert.equal(state.materialFontSize, 16,
            `${sequence.join(" -> ")}: captured-material count size after ${step}`);
          assert.ok(state.promotionRect.every((value, index) => Math.abs(value - state.boardRect[index]) < 0.5),
            `${sequence.join(" -> ")}: promotion selector follows the board after ${step}`);
          if (state.zen) {
            assert.ok(Math.abs(state.boardCenter - state.viewportCenter) < 0.5,
              `${sequence.join(" -> ")}: board remains centered after ${step}`);
            assert.ok(state.materialGap > 0 && state.materialGap < 10,
              `${sequence.join(" -> ")}: material remains beside board after ${step}`);
          }
        }
      }

      await evaluate("zenTesting.setZenMode(true)");
      await send("Emulation.setDeviceMetricsOverride", metrics(availableHeight));
      await evaluate("zenTesting.handleViewportChange()");
      const savedCap = await evaluate("sessionStorage.getItem('lfsPuzzleBoardSizeCap')");
      assert.equal(savedCap, "320,320,240,240");

      await evaluate(`(() => {
        document.documentElement.removeAttribute('data-lfs-zen-mode');
        document.documentElement.removeAttribute('data-lfs-zen-restore-pending');
        sessionStorage.setItem('lfsPuzzlePlaylistZenMode', 'true');
        document.querySelector('.lfs-sequence-host').remove();
        const nextHost = document.createElement('div');
        nextHost.className = 'analyse__board lfs-sequence-host';
        nextHost.style.cssText = 'position:absolute;left:40px;top:80px;width:600px;height:500px';
        nextHost.innerHTML = '<div class="main-board lfs-sequence-parent" style="position:relative;width:600px;height:500px"><div class="cg-wrap lfs-sequence-wrap" style="position:absolute;left:0;top:0;width:400px;height:400px"><cg-board style="width:75%;height:75%"></cg-board></div></div><div class="material material-top" style="width:24px;height:20px">+1</div>';
        document.body.append(nextHost);
      })()`);
      const contentSource = readFileSync(join(root, "content.js"), "utf8");
      const marker = "  chrome.runtime.onMessage.addListener";
      assert.ok(contentSource.includes(marker));
      await evaluate(contentSource.replace(marker, `
        zenModePreferences = {};
        globalThis.zenReloadTesting = {
          syncBoardLayout, setZenMode, observeZenBoardSize
        };
        return;
${marker}`));
      await evaluate("zenReloadTesting.syncBoardLayout()");
      await evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))))");
      const nextPuzzle = await evaluate(`(() => {
        const wrapper = document.querySelector('.lfs-sequence-wrap');
        const board = wrapper.querySelector('cg-board');
        const rect = board.getBoundingClientRect();
        const materialElement = wrapper.closest('.lfs-sequence-host').querySelector('.material');
        const material = materialElement.getBoundingClientRect();
        const promotion = document.querySelector('#promotion-choice').getBoundingClientRect();
        return {
          zen: document.documentElement.hasAttribute('data-lfs-zen-mode'),
          width: rect.width,
          height: rect.height,
          uiScale: Number(document.documentElement.style.getPropertyValue('--lfs-board-ui-scale')),
          sliderHeight: document.querySelector('.lfs-review-slider').getBoundingClientRect().height,
          materialFontSize: Number.parseFloat(getComputedStyle(materialElement).fontSize),
          promotionRect: [promotion.left, promotion.top, promotion.width, promotion.height],
          boardRect: [rect.left, rect.top, rect.width, rect.height],
          capped: wrapper.hasAttribute('data-lfs-board-size-cap'),
          boardCenter: (rect.left + rect.right) / 2,
          materialGap: material.left - rect.right,
          viewportCenter: window.innerWidth / 2
        };
      })()`);
      assert.equal(nextPuzzle.zen, true);
      assert.equal(nextPuzzle.capped, true);
      assert.equal(nextPuzzle.width, 240);
      assert.equal(nextPuzzle.height, 240);
      assert.equal(nextPuzzle.uiScale, 1);
      assert.equal(nextPuzzle.sliderHeight, 30);
      assert.equal(nextPuzzle.materialFontSize, 16);
      assert.ok(nextPuzzle.promotionRect.every((value, index) => Math.abs(value - nextPuzzle.boardRect[index]) < 0.5));
      assert.ok(Math.abs(nextPuzzle.boardCenter - nextPuzzle.viewportCenter) < 0.5);
      assert.ok(nextPuzzle.materialGap > 0 && nextPuzzle.materialGap < 10);

      await send("Emulation.setDeviceMetricsOverride", { width: 320, height: normalHeight, screenWidth: 320, screenHeight: availableHeight, deviceScaleFactor: 1, mobile: true });
      await evaluate(`(() => {
        const parent = document.querySelector('.lfs-sequence-parent');
        parent.style.width = '240px';
        parent.style.height = '240px';
        zenTesting.handleViewportChange();
      })()`);
      await evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))))");
      const scaledControls = await evaluate(`(() => {
        const board = document.querySelector('.lfs-sequence-wrap cg-board').getBoundingClientRect();
        const promotion = document.querySelector('#promotion-choice').getBoundingClientRect();
        return {
          board: [board.left, board.top, board.width, board.height],
          promotion: [promotion.left, promotion.top, promotion.width, promotion.height],
          scale: Number(document.documentElement.style.getPropertyValue('--lfs-board-ui-scale')),
          sliderHeight: document.querySelector('.lfs-review-slider').getBoundingClientRect().height,
          ratingLabelFontSize: Number.parseFloat(getComputedStyle(document.querySelector('.lfs-review-label')).fontSize),
          pvSliderHeight: document.querySelector('.pv_box input[type="range"]').getBoundingClientRect().height,
          materialFontSize: Number.parseFloat(getComputedStyle(document.querySelector('.material')).fontSize)
        };
      })()`);
      assert.ok(scaledControls.promotion.every((value, index) => Math.abs(value - scaledControls.board[index]) < 0.5));
      assert.equal(scaledControls.scale, 0.75, JSON.stringify(scaledControls));
      assert.equal(scaledControls.sliderHeight, 30);
      assert.equal(scaledControls.ratingLabelFontSize, 12.8);
      assert.equal(scaledControls.pvSliderHeight, settings.defaults.pvSliderAreaHeightPx);
      assert.equal(scaledControls.materialFontSize, 16);

      await send("Emulation.setDeviceMetricsOverride", metrics(normalHeight));
      await evaluate(`(() => {
        document.documentElement.removeAttribute('data-lfs-zen-mode');
        document.documentElement.removeAttribute('data-lfs-zen-restore-pending');
        sessionStorage.removeItem('lfsPuzzlePlaylistZenMode');
        sessionStorage.removeItem('lfsPuzzleBoardSizeCap');
        zenTesting.observeZenBoardSize(null, null);
        zenReloadTesting.observeZenBoardSize(null, null);
        zenTesting.syncBoardSizeCap(null);
        document.querySelector('.lfs-sequence-host').remove();
        document.querySelector('.lfs-decoy-main')?.remove();
        document.querySelector('.lfs-inactive-puzzle')?.remove();
        document.querySelector('#promotion-choice')?.remove();
        document.querySelector('#lfs-puzzle-playlist-toolbar')?.remove();
        document.querySelector('.pv_box')?.remove();
        document.getElementById('lfs-sequence-style')?.remove();
      })()`);
      await send("Emulation.setDeviceMetricsOverride", { width: 512, height: 512, deviceScaleFactor: 1, mobile: false });
    });
    await t.test("non-Zen F11 locks the native Chessground container and refreshes clock contours after layout", async () => {
      const metrics = height => ({ width: height === 800 ? 1200 : 800, height,
        screenWidth: 1200, screenHeight: 800, deviceScaleFactor: 1, mobile: false });
      await send("Emulation.setDeviceMetricsOverride", metrics(600));
      await evaluate(`(() => {
        document.documentElement.removeAttribute('data-lfs-zen-mode');
        const app = document.createElement('main');
        app.className = 'analyse lfs-native-size-host';
        app.style.cssText = 'position:absolute;left:40px;top:80px;width:320px;height:320px';
        app.innerHTML = '<div class="analyse__board main-board" style="position:relative;width:100%;height:0;padding-bottom:100%">'
          + '<div class="cg-wrap orientation-white" style="width:100%;height:100%">'
          + '<cg-container style="display:block;position:absolute;top:0;right:0;width:320px;height:320px">'
          + '<cg-board style="width:100%;height:100%"></cg-board></cg-container></div></div>';
        document.body.prepend(app);
        const host = app.querySelector('.analyse__board');
        const board = host.querySelector('cg-board');
        zenTesting.setBoard(host);
        zenTesting.setAnalysisClocks({ white: 100, black: 100 });
        zenTesting.observeZenBoardSize(host, board);
        zenTesting.syncBoardSizeCap(board);
        zenTesting.syncZenClockOverlayForBoard();
      })()`);
      const readBounds = `(() => {
        const host = document.querySelector('.lfs-native-size-host');
        const board = host.querySelector('cg-board').getBoundingClientRect();
        const wrapper = host.querySelector('.cg-wrap').getBoundingClientRect();
        const container = host.querySelector('cg-container').getBoundingClientRect();
        const bar = zenTesting.getClockBar('top').getBoundingClientRect();
        return { boardWidth: board.width, boardHeight: board.height,
          wrapperWidth: wrapper.width, wrapperHeight: wrapper.height,
          containerWidth: container.width, containerHeight: container.height,
          barWidth: bar.width, barLeftOffset: bar.left - board.left, barTopOffset: bar.top - board.top };
      })()`;
      const before = await evaluate(readBounds);
      await send("Emulation.setDeviceMetricsOverride", metrics(800));
      await evaluate(`(async () => {
        zenTesting.handleViewportChange();
        await new Promise(resolve => requestAnimationFrame(resolve));
        const host = document.querySelector('.lfs-native-size-host');
        host.style.width = host.style.height = '480px';
        const container = host.querySelector('cg-container');
        container.style.width = container.style.height = '480px';
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      })()`);
      const after = await evaluate(readBounds);
      await send("Emulation.setDeviceMetricsOverride", metrics(600));
      await evaluate(`(async () => {
        zenTesting.handleViewportChange();
        await new Promise(resolve => requestAnimationFrame(resolve));
        const host = document.querySelector('.lfs-native-size-host');
        host.style.width = host.style.height = '400px';
        const container = host.querySelector('cg-container');
        container.style.width = container.style.height = '400px';
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      })()`);
      const resized = await evaluate(readBounds);
      await evaluate(`(() => {
        zenTesting.observeZenBoardSize(null, null);
        zenTesting.setBoard(null);
        zenTesting.setAnalysisClocks(null);
        zenTesting.syncBoardSizeCap(null);
        zenTesting.syncZenClockOverlayForBoard();
        document.querySelector('.lfs-native-size-host').remove();
      })()`);
      for (const key of Object.keys(before)) assert.ok(Math.abs(after[key] - before[key]) < 0.1,
        key + ': ' + JSON.stringify({ before, after }));
      assert.ok(before.barWidth > 0);
      assert.equal(resized.boardWidth, 400);
      assert.ok(Math.abs(resized.barWidth - before.barWidth - 80) < 0.1, JSON.stringify({ before, resized }));
      assert.ok(Math.abs(resized.barLeftOffset - before.barLeftOffset) < 0.1, JSON.stringify({ before, resized }));
      await send("Emulation.setDeviceMetricsOverride", { width: 512, height: 512, deviceScaleFactor: 1, mobile: false });
    });
    await t.test("captured pieces and stacks keep one size across layouts and scale together", async () => {
      const result = await evaluate(`(() => {
        const sandbox = document.createElement('div');
        sandbox.className = 'lfs-material-size-check';
        sandbox.innerHTML = '<style>.lfs-material-size-check .material { display:flex; flex-wrap:nowrap; align-items:center; height:40px; line-height:0; white-space:nowrap } .lfs-material-size-check .material > div { display:inline-block!important; margin-inline-start:10px } .lfs-material-size-check .material mpiece { width:32px; height:32px; margin-inline-start:-10px } .lfs-material-size-check .material mpiece.pawn { margin-inline-start:-15px } .lfs-material-size-check .analyse__player_strip { display:none }</style>';
        document.body.append(sandbox);
        const root = document.documentElement;
        const results = [];
        for (const layout of ['round__app', 'analyse__board', 'puzzle__board', 'study__board', 'bot-game']) {
          const host = document.createElement('div');
          host.className = layout;
          host.style.fontSize = '40px';
          const materialMarkup = side => '<div class="material material-' + side + '" data-lfs-zen-side>'
            + '<div style="display:inline-block"><mpiece class="pawn"></mpiece><mpiece class="pawn"></mpiece></div>'
            + '<div style="display:inline-block"><mpiece class="queen"></mpiece><mpiece class="queen"></mpiece></div><score>+3</score></div>';
          host.innerHTML = '<div class="analyse__player_strip">' + materialMarkup('top') + '</div>'
            + '<div class="analyse__player_strip">' + materialMarkup('bottom') + '</div>';
          sandbox.append(host);
          host.querySelector('.material-bottom').style.cssText = 'writing-mode:vertical-rl;flex-direction:column';
          for (const group of host.querySelectorAll('.material > div')) group.style.setProperty('display', 'inline-block', 'important');
          for (const scale of [1, 1.25, 0.5]) for (const zen of [true, false]) {
            host.style.setProperty('--lfs-material-scale', String(scale));
            root.toggleAttribute('data-lfs-zen-mode', zen);
            root.style.setProperty('--lfs-board-ui-scale', zen ? '0.73' : '1.2');
            results.push({ layout, scale,
              sides: [...host.querySelectorAll('.material')].map(material => {
                const style = getComputedStyle(material);
                const pieces = [...material.querySelectorAll('mpiece')];
                return { top: material.classList.contains('material-top'),
                  flow: [style.display, style.flexDirection, style.flexWrap, style.writingMode],
                  sizes: pieces.map(piece => [parseFloat(getComputedStyle(piece).width), parseFloat(getComputedStyle(piece).height)]),
                  margins: pieces.map(piece => parseFloat(getComputedStyle(piece).marginInlineStart)),
                  groupMargins: [...material.querySelectorAll(':scope > div')].map(group => parseFloat(getComputedStyle(group).marginInlineStart)),
                  scoreSize: parseFloat(getComputedStyle(material.querySelector('score')).fontSize),
                  visible: !zen || pieces.every(piece => piece.getBoundingClientRect().width > 0) };
              })
            });
          }
          host.remove();
        }
        root.removeAttribute('data-lfs-zen-mode');
        root.style.removeProperty('--lfs-board-ui-scale');
        sandbox.remove();
        return results;
      })()`);
      for (const state of result) {
        assert.equal(state.sides.length, 2, state.layout);
        for (const side of state.sides) {
          assert.deepEqual(side.flow, ["flex", "row", "nowrap", "horizontal-tb"], state.layout);
          assert.deepEqual(side.sizes, Array.from({ length: 4 }, () => [20 * state.scale, 20 * state.scale]), state.layout);
          assert.ok(side.margins.every((value, i) => Math.abs(value - (i < 2 ? -9.375 : -6.25) * state.scale) < .001), state.layout);
          assert.deepEqual(side.groupMargins, Array(2).fill(6.25 * state.scale), state.layout);
          assert.equal(side.scoreSize, 16 * state.scale, state.layout);
          assert.equal(side.visible, true, state.layout);
        }
        assert.deepEqual(state.sides[0].flow, state.sides[1].flow, `${state.layout}: both players use the same horizontal layout`);
      }
    });
    await t.test("narrow Zen analysis keeps real captured-piece groups visible without resizing the board", async () => {
      await send("Emulation.setDeviceMetricsOverride", {
        width: 320, height: 600, screenWidth: 320, screenHeight: 800, deviceScaleFactor: 1, mobile: true
      });
      await send("Emulation.setPageScaleFactor", { pageScaleFactor: 1 });
      const result = await evaluate(`(async () => {
        const host = document.createElement('div');
        host.className = 'analyse__board lfs-narrow-material-host';
        host.setAttribute('data-lfs-zen-board', '');
        host.style.cssText = 'position:absolute;left:0;top:0;width:240px;height:240px';
        const pieces = '<div style="display:inline-block">' + '<mpiece class="pawn"></mpiece>'.repeat(8) + '</div>'
          + '<div style="display:inline-block">' + '<mpiece class="queen"></mpiece>'.repeat(3) + '</div><score>+12</score>';
        host.innerHTML = '<style>.lfs-narrow-material-host .analyse__player_strip { display:none }</style>'
          + '<div class="cg-wrap" style="width:100%;height:100%"><cg-board style="width:100%;height:100%"></cg-board></div>'
          + '<div class="analyse__player_strip"><div class="material material-top">' + pieces + '</div></div>'
          + '<div class="analyse__player_strip"><div class="material material-bottom">' + pieces + '</div></div>';
        document.body.append(host);
        for (const group of host.querySelectorAll('.material > div')) group.style.setProperty('display', 'inline-block', 'important');
        for (const piece of host.querySelectorAll('.material mpiece')) piece.style.setProperty('display', 'inline-block', 'important');
        zenTesting.setBoard(host);
        zenTesting.syncBoardSizeCap(host.querySelector('cg-board'));
        document.documentElement.setAttribute('data-lfs-zen-mode', '');
        zenTesting.syncBoardSizeCap(host.querySelector('cg-board'));
        zenTesting.centerZenBoard();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const board = host.querySelector('cg-board').getBoundingClientRect();
        const materials = [...host.querySelectorAll('.material')].map(element => {
          const rect = element.getBoundingClientRect();
          return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
            pieceWidths: [...element.querySelectorAll('mpiece')].map(piece => piece.getBoundingClientRect().width) };
        });
        zenTesting.clearZenOffset(host);
        document.documentElement.removeAttribute('data-lfs-zen-mode');
        document.documentElement.style.removeProperty('--lfs-board-ui-scale');
        zenTesting.setBoard(null);
        zenTesting.syncBoardSizeCap(null);
        host.remove();
        return { width: board.width, height: board.height, center: board.left + board.width / 2, materials };
      })()`);
      assert.ok(Math.abs(result.width - 240) < 0.01);
      assert.ok(Math.abs(result.height - 240) < 0.01);
      assert.ok(Math.abs(result.center - 160) < 0.01, JSON.stringify(result));
      for (const material of result.materials) {
        assert.ok(material.left >= 0 && material.right <= 320, JSON.stringify(material));
        assert.ok(material.top >= 0 && material.bottom <= 600, JSON.stringify(material));
        assert.ok(material.pieceWidths.every(width => Math.abs(width - 20) < 0.01), JSON.stringify(material));
      }
      await send("Emulation.setDeviceMetricsOverride", { width: 512, height: 512, deviceScaleFactor: 1, mobile: false });
    });
    await t.test("rook outlines include occupied a6 destinations from a2 for moves and premoves", async () => {
      for (const destinationClass of ["move-dest", "premove-dest"]) {
        const result = await evaluate(`(() => {
          const board = document.querySelector('cg-board');
          const previous = board.innerHTML;
          const entry = {};
          testing.configure(LichessSettings.normalize({ enabled: true, moveIndicatorMode: 'outline', boardBevelEnabled: false }));
          board.innerHTML = '<square class="selected" style="left:0;top:75%"></square>'
            + '<piece class="white rook" style="left:0;top:75%"></piece>'
            + '<piece class="black pawn" style="left:0;top:25%"></piece>'
            + [2, 3, 4, 5].map(row => '<square class="${destinationClass}' + (row === 2 ? ' oc' : '')
              + '" style="left:0;top:' + row * 12.5 + '%"></square>').join('');
          testing.renderMoveOutline(board, entry, 'w');
          const path = entry.moveOutlineSvg?.querySelector('path[fill="none"]')?.getAttribute('d');
          board.innerHTML = previous;
          return path;
        })()`);
        assert.ok(result?.includes("M0 2L1 2"), `${destinationClass}: the outline must enclose the pawn on a6`);
        assert.ok(!result.includes("M0 3L1 3"), `${destinationClass}: no dividing edge below a6`);
        assert.ok(!result.includes("M0 1L1 1"), `${destinationClass}: no field beyond the capture`);
      }
    });
    await t.test("straight diagonal outlines and queued premoves render at desktop and mobile sizes", async () => {
      for (const size of [512, 320]) for (const shape of ["round", "bevel"]) for (const direction of [-1, 1]) for (const blocked of [false, true]) for (const lineWidth of [2, 6]) {
        await send("Emulation.setDeviceMetricsOverride", { width: size, height: size, deviceScaleFactor: 1, mobile: size === 320 });
        const result = await evaluate(`(async () => {
          const board = document.querySelector('cg-board');
          const previous = board.innerHTML;
          const entry = {};
          testing.configure(LichessSettings.normalize({ enabled: true, moveIndicatorMode: 'outline',
            boardBevelEnabled: true, boardFieldShape: '${shape}', boardRoundPercent: 100, boardBevelPercent: 60,
            moveOutlineStraightDiagonals: true, moveOutlineWidthPx: ${lineWidth}, moveOutlineColor: '#00ff00', moveGlowOpacity: 0 }));
          board.innerHTML = [0, 1, 2].map(index => '<square class="move-dest" style="left:'
            + (3 + ${direction} * index) * 12.5 + '%;top:' + (2 + index) * 12.5 + '%"></square>').join('');
          if (${blocked}) board.insertAdjacentHTML('beforeend', '<piece class="white pawn" style="left:37.5%;top:37.5%"></piece>');
          testing.renderMoveOutline(board, entry, null);
          const svg = entry.moveOutlineSvg;
          svg.setAttribute('width', '${size}');
          svg.setAttribute('height', '${size}');
          const image = new Image();
          image.src = 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = ${size};
          const ctx = canvas.getContext('2d');
          ctx.drawImage(image, 0, 0);
          let thinPixels = 0;
          if ('${shape}' === 'round' && !${blocked}) {
            const reference = document.createElement('canvas'); reference.width = reference.height = ${size};
            const ref = reference.getContext('2d'); ref.scale(${size} / 8, ${size} / 8);
            if (${direction} === -1) { ref.translate(7, 0); ref.scale(-1, 1); }
            ref.lineWidth = ${lineWidth} * 8 / ${size};
            const diagonal = Math.SQRT1_2 / 2;
            ref.beginPath(); ref.moveTo(3.5 + diagonal, 2.5 - diagonal); ref.lineTo(5.5 + diagonal, 4.5 - diagonal);
            ref.arc(5.5, 4.5, 0.5, -Math.PI / 4, 3 * Math.PI / 4); ref.lineTo(3.5 - diagonal, 2.5 + diagonal);
            ref.arc(3.5, 2.5, 0.5, 3 * Math.PI / 4, 7 * Math.PI / 4); ref.closePath(); ref.stroke();
            const actual = ctx.getImageData(0, 0, ${size}, ${size}).data, expected = ref.getImageData(0, 0, ${size}, ${size}).data;
            for (let i = 3; i < actual.length; i += 4) if (expected[i] >= 200 && actual[i] < 140) thinPixels++;
          }
          const alphaAt = (x, y) => {
            if (${direction} === -1) x = 7 - x;
            const pixels = ctx.getImageData(Math.round(x * ${size} / 8) - 1, Math.round(y * ${size} / 8) - 1, 3, 3).data;
            return Math.max(...Array.from(pixels).filter((_, index) => index % 4 === 3));
          };
          const inset = '${shape}' === 'round' ? 0.5 * (1 - Math.SQRT1_2) : 0.15;
          // The unreflected diagonal starts in column 3.
          const line = alphaAt(4.5 - inset, 2.5 + inset);
          const opposite = alphaAt(3.5 + inset, 3.5 - inset);
          const interior = alphaAt('${shape}' === 'round' ? 4.5 - Math.SQRT1_2 / 2 : 4.15,
            '${shape}' === 'round' ? 2.5 + Math.SQRT1_2 / 2 : 2.85);
          svg.remove();
          document.body.setAttribute('data-board', 'brown');
          board.innerHTML = '<square class="current-premove" style="left:50%;top:75%;background:red"></square>'
            + '<square class="current-premove" style="left:50%;top:50%;background:red"></square>';
          testing.renderMoveOutline(board, entry, null);
          const premove = Boolean(entry.premoveOutlineSvg?.querySelector('path[fill="none"]'));
          const transparent = [...board.querySelectorAll('square')].every(square => getComputedStyle(square).backgroundColor === 'rgba(0, 0, 0, 0)');
          entry.premoveOutlineSvg.remove();
          board.innerHTML = previous;
          document.body.removeAttribute('data-board');
          return { line, opposite, interior, premove, transparent, thinPixels };
        })()`);
        assert.ok(result.line > 100, `${size}/${shape}/${direction}: a continuous diagonal side must be visible`);
        if (blocked) assert.equal(result.opposite, 0, `${size}/${shape}/${direction}: only the occupied side retains its original shape`);
        else assert.ok(result.opposite > 100, `${size}/${shape}/${direction}: the opposite free side must also be straight`);
        assert.equal(result.interior, 0, `${size}/${shape}/${direction}: old curves inside the corridor must be hidden`);
        assert.equal(result.premove, true);
        assert.equal(result.transparent, true);
        assert.equal(result.thinPixels, 0, `${size}/${shape}/${direction}/${lineWidth}: rounded end caps and diagonals must have the same width`);
      }
      await send("Emulation.setDeviceMetricsOverride", { width: 512, height: 512, deviceScaleFactor: 1, mobile: false });
      assert.deepEqual(runtimeErrors, []);
    });
    await t.test("outline mode suppresses round and square move dots including captures", async () => {
      const result = await evaluate(`(() => {
        const root = document.documentElement, board = document.querySelector('cg-board');
        const previous = board.innerHTML, attributes = root.getAttributeNames().map(name => [name, root.getAttribute(name)]);
        const bodyBoard = document.body.getAttribute('data-board');
        document.body.setAttribute('data-board', 'brown'); root.removeAttribute('data-lfs-disabled');
        root.style.setProperty('--lfs-square-move-dot-size', '8px'); root.style.setProperty('--lfs-move-dot-size', '20%');
        root.style.setProperty('--lfs-active-move-dot-color', '#00ff00');
        const results = [];
        for (const outline of [false, true]) for (const square of [false, true]) {
          root.toggleAttribute('data-lfs-move-outline-mode', outline); root.toggleAttribute('data-lfs-square-move-dots', square);
          for (const className of ['move-dest', 'premove-dest', 'move-dest oc', 'premove-dest oc']) {
            board.innerHTML = '<square class="' + className + '" style="background-image:radial-gradient(red,red)"></square>';
            const field = board.firstElementChild;
            results.push({ outline, square, className, hidden: getComputedStyle(field).backgroundImage === 'none' });
          }
        }
        board.innerHTML = previous;
        for (const name of root.getAttributeNames()) root.removeAttribute(name);
        for (const [name, value] of attributes) root.setAttribute(name, value);
        if (bodyBoard === null) document.body.removeAttribute('data-board'); else document.body.setAttribute('data-board', bodyBoard);
        return results;
      })()`);
      for (const item of result) assert.equal(item.hidden, item.outline, JSON.stringify(item));
    });
    await t.test("straight diagonal checkbox toggles between the original and straight contours", async () => {
      for (const size of [320, 512]) for (const [shape, rounding] of [["round", 100], ["round", 40], ["bevel", 60], ["bevel", 0]]) for (const arrangement of ["diagonal", "junction", "queen", "reported queen"]) {
        const results = await evaluate(`(async () => {
          const board = document.querySelector('cg-board'), previous = board.innerHTML;
          const reported = '${arrangement}' === 'reported queen' ? ${JSON.stringify(reportedQueenOutline)} : null;
          const origin = reported?.source ?? ('${arrangement}' === 'diagonal' ? [4, 5] : '${arrangement}' === 'junction' ? [7, 3] : [4, 3]);
          const cells = reported?.targets ?? ('${arrangement}' === 'diagonal' ? [[2, 3], [3, 4]] : '${arrangement}' === 'junction'
            ? [[6, 3], [5, 3], [6, 4], [5, 5], [4, 6], [3, 7]] : []);
          if ('${arrangement}' === 'queen') for (const [dr, dc] of [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]]) {
            for (let step = 1; step <= 3; step++) {
              const row = origin[0] + dr * step, col = origin[1] + dc * step;
              if (row >= 0 && row < 8 && col >= 0 && col < 8) cells.push([row, col]);
            }
          }
          board.innerHTML = cells.map(([row, col]) => '<square class="move-dest" style="left:' + col * 12.5 + '%;top:' + row * 12.5 + '%"></square>').join('')
            + '<square class="selected" style="left:' + origin[1] * 12.5 + '%;top:' + origin[0] * 12.5 + '%"></square>';
          if ('${arrangement}' === 'junction') board.insertAdjacentHTML('beforeend', '<piece class="white king" style="left:50%;top:87.5%"></piece>');
          if (reported) for (const [row, col] of reported.pieces) {
            board.insertAdjacentHTML('beforeend', '<piece class="white pawn" style="left:' + col * 12.5 + '%;top:' + row * 12.5 + '%"></piece>');
          }
          const results = [], entry = {};
          for (const strength of [false, true]) {
            testing.configure(LichessSettings.normalize({ enabled: true, moveIndicatorMode: 'outline', boardBevelEnabled: true,
              boardFieldShape: '${shape}', boardRoundPercent: ${rounding}, boardBevelPercent: ${rounding},
              moveOutlineStraightDiagonals: strength, moveOutlineWidthPx: 2, moveOutlineColor: '#00ff00', moveGlowOpacity: 0 }));
            testing.renderMoveOutline(board, entry, null);
            const svg = entry.moveOutlineSvg; svg.setAttribute('width', '${size}'); svg.setAttribute('height', '${size}');
            const image = new Image(); image.src = 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(svg)); await image.decode();
            const canvas = document.createElement('canvas'); canvas.width = canvas.height = ${size};
            const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0); const pixels = ctx.getImageData(0, 0, ${size}, ${size}).data;
            const outside = new Uint8Array(${size} * ${size}), flood = [];
            for (let i = 0; i < ${size}; i++) for (const index of [i, (${size} - 1) * ${size} + i, i * ${size}, i * ${size} + ${size} - 1]) {
              if (!outside[index] && pixels[index * 4 + 3] < 32) { outside[index] = 1; flood.push(index); }
            }
            for (let head = 0; head < flood.length; head++) {
              const current = flood[head], x = current % ${size}, y = Math.floor(current / ${size});
              for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
                const nx = x + dx, ny = y + dy, next = ny * ${size} + nx;
                if (nx < 0 || ny < 0 || nx >= ${size} || ny >= ${size} || outside[next] || pixels[next * 4 + 3] >= 32) continue;
                outside[next] = 1; flood.push(next);
              }
            }
            results.push({ strength, straight: svg.querySelector('path[stroke]').getAttribute('d').endsWith('Z'),
              invalid: /NaN|Infinity|undefined/.test(svg.innerHTML),
              leaks: [...cells, origin].filter(([row, col]) => outside[Math.floor((row + 0.5) * ${size} / 8) * ${size} + Math.floor((col + 0.5) * ${size} / 8)]) });
            svg.remove();
          }
          board.innerHTML = previous; return results;
        })()`);
        for (const result of results) {
          const label = `${size}/${shape}/${rounding}/${arrangement}/${result.strength}`;
          assert.equal(result.invalid, false, label);
          assert.deepEqual(result.leaks, [], `${label}: open outline`);
          if (arrangement === "diagonal") assert.equal(result.straight, result.strength, `${label}: checkbox controls straight diagonals`);
        }
      }
      assert.deepEqual(runtimeErrors, []);
    });
    await t.test("intersecting straight outlines share one outer contour without interior tails", async () => {
      for (const size of [512, 320]) for (const shape of ["round", "bevel"]) for (const crossing of [false, true]) for (const transposed of [false, true]) for (const lineWidth of [1, 2, 6]) for (const roundPercent of shape === "round" ? [40, 100] : [100]) for (const occupiedNeighbor of crossing ? [false] : [false, true]) {
        await send("Emulation.setDeviceMetricsOverride", { width: size, height: size, deviceScaleFactor: 1, mobile: size === 320 });
        const result = await evaluate(`(async () => {
          const board = document.querySelector('cg-board');
          const previous = board.innerHTML;
          const entry = {};
          testing.configure(LichessSettings.normalize({ enabled: true, moveIndicatorMode: 'outline',
            boardBevelEnabled: true, boardFieldShape: '${shape}', boardRoundPercent: ${roundPercent}, boardBevelPercent: 60,
            moveOutlineStraightDiagonals: true, moveOutlineWidthPx: ${lineWidth}, moveOutlineColor: '#00ff00', moveGlowOpacity: 0 }));
          let origin = ${crossing} ? [4, 3] : [7, 3];
          let cells = ${crossing} ? [[3, 2], [2, 1], [3, 4], [2, 5], [5, 2], [6, 1], [5, 4], [6, 5]]
            : [[6, 3], [5, 3], [6, 4], [5, 5], [4, 6], [3, 7]];
          if (${transposed}) { origin.reverse(); cells = cells.map(([row, col]) => [col, row]); }
          board.innerHTML = cells.map(([row, col]) => '<square class="move-dest" style="left:'
            + col * 12.5 + '%;top:' + row * 12.5 + '%"></square>').join('')
            + '<square class="selected" style="left:' + origin[1] * 12.5 + '%;top:' + origin[0] * 12.5 + '%"></square>';
          if (!${crossing}) board.insertAdjacentHTML('beforeend', '<piece class="white king" style="left:${transposed ? 87.5 : 50}%;top:${transposed ? 50 : 87.5}%"></piece>');
          if (${occupiedNeighbor}) board.insertAdjacentHTML('beforeend', '<piece class="white knight" style="left:${transposed ? 37.5 : 75}%;top:${transposed ? 75 : 37.5}%"></piece>');
          testing.renderMoveOutline(board, entry, null);
          const svg = entry.moveOutlineSvg;
          svg.setAttribute('width', '${size}'); svg.setAttribute('height', '${size}');
          const image = new Image();
          image.src = 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = ${size};
          const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
          const alphaAt = (x, y) => {
            if (${transposed}) [x, y] = [y, x];
            const pixels = ctx.getImageData(Math.round(x * ${size} / 8) - 1, Math.round(y * ${size} / 8) - 1, 3, 3).data;
            return Math.max(...Array.from(pixels).filter((_, index) => index % 4 === 3));
          };
          const inset = '${shape}' === 'round' ? ${roundPercent} / 200 * (1 - Math.SQRT1_2) : 0.15;
          let visible = ${crossing} ? [[3.5, 3.5 + 2 * inset], [3.5, 5.5 - 2 * inset]]
            : [[4, 6 + 2 * inset], [4, 5.8], [4.5, 5.5 + 2 * inset]];
          const hidden = ${crossing} ? [[3.5, 4], [3.5, 5], [3, 4.5], [4, 4.5]]
            : [[4.35, 5.35 + 2 * inset], [4, 6.7], [3.8, 6.2 + 2 * inset]];
          const corner = ${crossing} ? [3.5, 3.5 + 2 * inset] : [4, 6 + 2 * inset];
          let edges = ${crossing} ? [[[3.1, 3.1 + 2 * inset], corner], [corner, [3.9, 3.1 + 2 * inset]]]
            : [[[4, 5.5], corner], [corner, [4.8, 5.2 + 2 * inset]]];
          {
            const halfAngle = ${crossing} ? Math.PI / 4 : Math.PI / 8;
            const u = ${crossing} ? [-Math.SQRT1_2, -Math.SQRT1_2] : [0, -1], v = [Math.SQRT1_2, -Math.SQRT1_2];
            const junctionRadius = '${shape}' === 'round' ? ${roundPercent} / 200 : 0.12;
            const trim = ${crossing} ? junctionRadius : Math.min(junctionRadius / Math.tan(halfAngle), (corner[1] - 5.5) * 0.95);
            const radius = trim * Math.tan(halfAngle);
            const bisector = [u[0] + v[0], u[1] + v[1]], length = Math.hypot(...bisector);
            const center = corner.map((value, axis) => value + bisector[axis] / length * radius / Math.sin(halfAngle));
            const a = corner.map((value, axis) => value + u[axis] * trim), b = corner.map((value, axis) => value + v[axis] * trim);
            const startAngle = Math.atan2(a[1] - center[1], a[0] - center[0]);
            const arc = Array.from({ length: 65 }, (_, index) => {
              const angle = startAngle - (Math.PI - 2 * halfAngle) * index / 64;
              return [center[0] + radius * Math.cos(angle), center[1] + radius * Math.sin(angle)];
            });
            edges = [[edges[0][0], a], ...arc.slice(1).map((point, index) => [arc[index], point]), [b, edges[1][1]]];
            visible = [a, arc[32], b];
            if ((radius / Math.sin(halfAngle) - radius) * ${size} / 8 > ${lineWidth} / 2 + 2) hidden.push(corner);
          }
          const result = { visible: visible.map(([x, y]) => alphaAt(x, y)), hidden: hidden.map(([x, y]) => alphaAt(x, y)),
            fillets: /A[^A-Z]+ 0 0 0 /.test(svg.querySelector('path[stroke]').getAttribute('d')) };
          const pixels = ctx.getImageData(0, 0, ${size}, ${size}).data;
          const distance = (x, y, [a, b]) => {
            const dx = b[0] - a[0], dy = b[1] - a[1];
            const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
            return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
          };
          const reference = document.createElement('canvas'); reference.width = reference.height = ${size};
          const ref = reference.getContext('2d'); ref.lineWidth = ${lineWidth}; ref.lineCap = ref.lineJoin = 'round';
          ref.beginPath();
          edges.forEach(([a, b], index) => {
            if (${transposed}) { a = [a[1], a[0]]; b = [b[1], b[0]]; }
            if (!index) ref.moveTo(a[0] * ${size} / 8, a[1] * ${size} / 8);
            ref.lineTo(b[0] * ${size} / 8, b[1] * ${size} / 8);
          }); ref.stroke();
          const expectedPixels = ref.getImageData(0, 0, ${size}, ${size}).data;
          result.thinPixels = [];
          result.extraPixels = [];
          for (let py = 0; py < ${size}; py++) for (let px = 0; px < ${size}; px++) {
            const [x, y] = ${transposed} ? [(py + 0.5) * 8 / ${size}, (px + 0.5) * 8 / ${size}]
              : [(px + 0.5) * 8 / ${size}, (py + 0.5) * 8 / ${size}];
            if (${crossing} ? (x < 3.15 || x > 3.85 || y < 3.15 + 2 * inset || y > 3.7 + 2 * inset)
              : (x < 3.9 || x > 4.6 || y < 5.6 || y > 6.5)) continue;
            const alpha = pixels[(py * ${size} + px) * 4 + 3], expected = expectedPixels[(py * ${size} + px) * 4 + 3];
            if (expected >= 200 && alpha < 140) result.thinPixels.push([x, y, alpha, expected]);
            if (alpha < 32) continue;
            if (Math.min(...edges.map(edge => distance(x, y, edge))) * ${size} / 8 > ${lineWidth} / 2 + 1.5) result.extraPixels.push([x, y]);
          }
          // Limit connectivity to the junction so a detour around the contour cannot hide a gap.
          const connectionPoints = visible;
          const seeds = connectionPoints.map(([x, y]) => {
            if (${transposed}) [x, y] = [y, x];
            const px = Math.round(x * ${size} / 8), py = Math.round(y * ${size} / 8);
            let seed = -1, alpha = 0;
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
              const index = (py + dy) * ${size} + px + dx;
              if (pixels[index * 4 + 3] > alpha) { seed = index; alpha = pixels[index * 4 + 3]; }
            }
            return seed;
          });
          const reached = new Set([seeds[0]]), queue = [seeds[0]];
          for (let head = 0; head < queue.length; head++) {
            const index = queue[head], x = index % ${size}, y = Math.floor(index / ${size});
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
              const nx = x + dx, ny = y + dy, next = ny * ${size} + nx;
              if (nx < 0 || ny < 0 || nx >= ${size} || ny >= ${size} || reached.has(next) || pixels[next * 4 + 3] < 64) continue;
              const [bx, by] = ${transposed} ? [ny * 8 / ${size}, nx * 8 / ${size}] : [nx * 8 / ${size}, ny * 8 / ${size}];
              if (${crossing} ? (bx < 3.1 || bx > 3.9 || by < 3.1 + 2 * inset || by > 3.7 + 2 * inset)
                : (bx < 3.8 || bx > 4.7 || by < 5.3 || by > 6.5)) continue;
              reached.add(next); queue.push(next);
            }
          }
          result.connected = seeds.every(seed => reached.has(seed));
          const allReached = new Set();
          result.fragments = [];
          for (let index = 0; index < ${size} * ${size}; index++) {
            if (allReached.has(index) || pixels[index * 4 + 3] < 64) continue;
            const component = [index]; allReached.add(index);
            for (let head = 0; head < component.length; head++) {
              const current = component[head], x = current % ${size}, y = Math.floor(current / ${size});
              for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                const nx = x + dx, ny = y + dy, next = ny * ${size} + nx;
                if (nx < 0 || ny < 0 || nx >= ${size} || ny >= ${size} || allReached.has(next) || pixels[next * 4 + 3] < 64) continue;
                allReached.add(next); component.push(next);
              }
            }
            if (component.length >= Math.max(3, ${lineWidth} * ${lineWidth})) result.fragments.push({ pixels: component.length,
              x: component[0] % ${size} * 8 / ${size}, y: Math.floor(component[0] / ${size}) * 8 / ${size} });
          }
          const outside = new Uint8Array(${size} * ${size}), flood = [0]; outside[0] = 1;
          for (let head = 0; head < flood.length; head++) {
            const current = flood[head], x = current % ${size}, y = Math.floor(current / ${size});
            for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
              const nx = x + dx, ny = y + dy, next = ny * ${size} + nx;
              if (nx < 0 || ny < 0 || nx >= ${size} || ny >= ${size} || outside[next] || pixels[next * 4 + 3] >= 32) continue;
              outside[next] = 1; flood.push(next);
            }
          }
          result.leaks = [...cells, origin].filter(([row, col]) => outside[Math.floor((row + 0.5) * ${size} / 8) * ${size} + Math.floor((col + 0.5) * ${size} / 8)]);
          svg.remove(); board.innerHTML = previous;
          return result;
        })()`);
        assert.ok(result.visible.every(alpha => alpha > 100), `${size}/${shape}/${crossing}: joined outer edges must remain visible: ${result.visible}`);
        assert.equal(result.fillets, true, "straight outlines receive circular junctions for both field shapes");
        assert.ok(result.hidden.every(alpha => alpha === 0), `${size}/${shape}/${crossing}: interior crossings and shortcuts must be hidden: ${result.hidden}`);
        assert.equal(result.connected, true, `${size}/${shape}/${crossing}/${transposed}/${lineWidth}: all outer edges must form one connected contour`);
        assert.equal(result.extraPixels.length, 0, `${size}/${shape}/${crossing}/${transposed}/${lineWidth}: obsolete contour fragments: ${JSON.stringify(result.extraPixels.slice(0, 5))}`);
        assert.equal(result.fragments.length, 1, `${size}/${shape}/${crossing}/${transposed}/${lineWidth}: disconnected outline fragments: ${JSON.stringify(result.fragments)}`);
        assert.deepEqual(result.leaks, [], `${size}/${shape}/${crossing}/${transposed}/${lineWidth}/${roundPercent}: open contour around fields: ${JSON.stringify(result.leaks)}`);
        assert.equal(result.thinPixels.length, 0, `${size}/${shape}/${crossing}/${transposed}/${lineWidth}/${roundPercent}: narrowed strokes: ${JSON.stringify(result.thinPixels.slice(0, 5))}`);
      }
      await send("Emulation.setDeviceMetricsOverride", { width: 512, height: 512, deviceScaleFactor: 1, mobile: false });
      assert.deepEqual(runtimeErrors, []);
    });
    const options = settings.normalize({
      pieceSet: "cage", highlightCascadesEnabled: true, defenseHighlightEnabled: true, attackHighlightEnabled: false,
      highlightCascadeLinesEnabled: true, highlightCascadeLinesHoldEnabled: true, defenseHighlightDepth: 2,
      defenseHighlightDurationMs: 700, defenseHighlightWaveIntervalMs: 210, defenseHighlightLineWidthPercent: 8,
      defenseHighlightLineLengthPercent: 100, defenseHighlightLineBlurPercent: 0,
      highlightLineHoldStartOpacityPercent: 80, highlightLineOpacityPercent: 100, highlightLineDecayPercent: 20,
      defenseHighlightLineMaskBlurPx: 1, defenseHighlightWhiteMixPercent: 0, whitePieceColor: "#ff00ff"
    });
    await t.test("threat wedges render in both roles at desktop and mobile sizes", async () => {
      for (const size of [512, 320]) {
        await send("Emulation.setDeviceMetricsOverride", { width: size, height: size, deviceScaleFactor: 1, mobile: size === 320 });
        const result = await evaluate(`(() => {
          testing.configure(LichessSettings.normalize({ pieceSet: "system_rund", threatWedgeLengthPercent: 20, threatWedgeWidthPercent: 12 }));
          const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          svg.setAttribute("viewBox", "0 0 8 8");
          svg.style.cssText = "position:fixed;inset:0;width:${size}px;height:${size}px";
          document.body.append(svg);
          const segment = { target: { row: 3, col: 3 }, type: "rook", angle: 0, color: "#20cc60" };
          testing.renderThreatSegmentsInto(svg, [segment], [{ ...segment, angle: Math.PI }], "wedge", "wedge");
          const triangles = [...svg.querySelectorAll("polygon")].map(polygon => {
            const bounds = polygon.getBoundingClientRect();
            return { width: bounds.width, height: bounds.height, fill: polygon.getAttribute("fill"), points: polygon.points.length };
          });
          svg.remove();
          return triangles;
        })()`);
        assert.equal(result.length, 2);
        for (const triangle of result) {
          assert.equal(triangle.points, 3);
          assert.equal(triangle.fill, "#20cc60");
          assert.ok(Math.abs(triangle.width - size / 8 * 0.2) < 0.001);
          assert.ok(Math.abs(triangle.height - size / 8 * 0.12) < 0.001);
        }
      }
      await send("Emulation.setDeviceMetricsOverride", { width: 512, height: 512, deviceScaleFactor: 1, mobile: false });
    });
    await t.test("board highlights connect to the visible marker instead of the piece center", async () => {
      for (const size of [512, 320]) for (const mode of ["lines", "wedge", "dots", "segments", "square"]) for (const reverse of [false, true]) {
        await send("Emulation.setDeviceMetricsOverride", { width: size, height: size, deviceScaleFactor: 1, mobile: size === 320 });
        const result = await evaluate(`(() => {
          testing.configure(LichessSettings.normalize({ pieceSet: "system_rund", defenseHighlightDepth: 1,
            defenseHighlightEnabled: true, attackHighlightEnabled: false, threatDefenseDisplayMode: "${mode}",
            highlightCascadeReverseEnabled: ${reverse}, highlightCascadeLinesHoldEnabled: true }));
          const board = document.querySelector("cg-board");
          const parsed = testing.readPosition(board);
          const entry = { defensePlayedMoveKeys: new Set(), defenseHighlightedPieces: new Set(), hoveredSquare: { row: 4, col: 4 } };
          testing.updateDefenseHighlight(board, entry, parsed, null);
          testing.renderThreatArcs(board, entry, [], [{
            target: { row: 4, col: 4 }, source: { row: 2, col: 5 }, type: "pawn", sourceType: "knight",
            angle: Math.atan2(-2, 1), color: "#20cc60"
          }], [], "lines", "${mode}");
          const line = entry.defenseHighlightRuns[0].lines[0];
          const marker = entry.arcSvg.querySelector("polygon, path, circle");
          let expected;
          if (marker.tagName === "polygon") {
            const [, left, right] = [...marker.points];
            expected = [(left.x + right.x) / 2, (left.y + right.y) / 2];
          } else if ("${mode}" === "dots") {
            expected = [Number(marker.getAttribute("cx")), Number(marker.getAttribute("cy"))];
          } else if ("${mode}" === "segments") {
            const radius = Number(/A ([\\d.e+-]+)/.exec(marker.getAttribute("d"))[1]);
            const angle = Math.atan2(-2, 1);
            expected = [4.5 + Math.cos(angle) * radius, 4.5 + Math.sin(angle) * radius];
          } else if ("${mode}" === "square") {
            const actual = ${reverse} ? [line.toX, line.toY] : [line.fromX, line.fromY];
            if (!marker.isPointInStroke(new DOMPoint(actual[0] - 4.5, actual[1] - 4.5))) {
              throw new Error("The highlight endpoint does not touch the rendered square segment");
            }
            expected = actual;
          } else {
            const [, x, y] = /^M ([\\d.e+-]+) ([\\d.e+-]+)/.exec(marker.getAttribute("d"));
            expected = [Number(x), Number(y)];
          }
          const actual = ${reverse} ? [line.toX, line.toY] : [line.fromX, line.fromY];
          const result = { expected, actual, length: line.length, cap: line.path.getAttribute("stroke-linecap") };
          testing.clearDefenseHighlights(entry);
          entry.arcSvg.remove();
          return result;
        })()`);
        assert.ok(Math.hypot(result.actual[0] - result.expected[0], result.actual[1] - result.expected[1]) < 1e-6, JSON.stringify({ mode, reverse, ...result }));
        assert.ok(result.length > 0 && result.length < Math.sqrt(5));
        assert.equal(result.cap, "butt");
      }
      await send("Emulation.setDeviceMetricsOverride", { width: 512, height: 512, deviceScaleFactor: 1, mobile: false });
    });
    await t.test("Cage mask hides rendered board highlight lines inside the piece silhouette", async () => {
    const setup = await evaluate(`(() => {
      const board = document.querySelector("cg-board");
      const parsed = testing.readPosition(board);
      const position = parsed.position;
      if (position[4][4]?.type !== "pawn" || position[2][5]?.type !== "knight"
        || parsed.selected?.row !== 4 || parsed.selected?.col !== 4) throw new Error("board pieces or selection coordinates were not parsed as expected");
      const entry = { defensePlayedMoveKeys: new Set(), defenseHighlightedPieces: new Set(), hoveredSquare: { row: 4, col: 4 } };
      testing.configure(${JSON.stringify(options)});
      testing.updateDefenseHighlight(board, entry, parsed, null);
      const run = entry.defenseHighlightRuns[0];
      if (!run) throw new Error("selected-piece rendering did not create a highlight line");
      testing.advanceDefenseCascade(entry, run.startedAt + 300);
      if (entry.defenseHighlightFrame) cancelAnimationFrame(entry.defenseHighlightFrame);
      entry.defenseHighlightFrame = 0;
      const originalStacking = { svgZ: getComputedStyle(entry.highlightLineSvg).zIndex,
        svgBeforePiece: Boolean(entry.highlightLineSvg.compareDocumentPosition(board.querySelector("piece")) & Node.DOCUMENT_POSITION_FOLLOWING) };
      globalThis.testLineGroup = run.lineGroup;
      globalThis.testLineSvg = entry.highlightLineSvg;
      const maskPaths = [...run.lineMask.mask.querySelectorAll("path")].map(path => path.getAttribute("d"));
      return { lines: run.lines.length, pathMask: run.lines[0].path.getAttribute("mask"), maskId: run.lineMask.mask.id,
        maskPaths, blur: run.lineMask.blur.getAttribute("stdDeviation"),
        heldOpacity: run.lines[0].path.getAttribute("stroke-opacity"), originalStacking };
    })()`);
    assert.equal(setup.lines, 1);
    assert.equal(setup.pathMask, `url(#${setup.maskId})`);
    assert.equal(setup.maskPaths.length, 2);
    assert.equal(setup.heldOpacity, "0.8", "the held line keeps its configured starting opacity");
    await evaluate("new Promise(resolve => setTimeout(resolve, 300))");
    assert.ok(requestedAssets.has("/cage/cage_p.svg"));
    assert.ok(requestedAssets.has("/cage/cage_n.svg"));
    assert.ok(requestedAssets.has("/dist/figure-radii/cage.json"));
    assert.equal(setup.originalStacking.svgBeforePiece, true, "the board SVG is placed beneath the actual Cage pieces");

    const captureSamples = async () => {
      const screenshot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
      return evaluate(`new Promise(resolve => {
        const image = new Image();
        image.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          const context = canvas.getContext("2d", { willReadFrequently: true });
          context.drawImage(image, 0, 0);
          resolve([[288, 288], [352, 160], [320, 224]].map(([x, y]) => [...context.getImageData(x, y, 1, 1).data].slice(0, 3)));
        };
        image.src = ${JSON.stringify(`data:image/png;base64,${screenshot.data}`)};
      })`);
    };
    const [nativePawn, nativeKnight, nativeOutside] = await captureSamples();
    assert.ok(nativeOutside[0] > 180 && nativeOutside[2] > 180 && nativeOutside[1] < 80,
      `the line must remain visible in the board SVG outside pieces, got ${nativeOutside}`);
    await evaluate("testLineSvg.style.setProperty('z-index', '3', 'important')");
    await evaluate("testLineSvg.style.visibility = 'hidden'");
    const [pawnWithoutLine, knightWithoutLine] = await captureSamples();
    await evaluate("testLineSvg.style.visibility = 'visible'");
    const [insidePawn, insideKnight, outside] = await captureSamples();
    const pixelDifference = (left, right) => Math.max(...left.map((channel, index) => Math.abs(channel - right[index])));
    assert.ok(pixelDifference(nativePawn, pawnWithoutLine) <= 2,
      `the native board stacking must keep the line behind the pawn, got ${nativePawn} vs ${pawnWithoutLine}`);
    assert.ok(pixelDifference(nativeKnight, knightWithoutLine) <= 2,
      `the native board stacking must keep the line behind the knight, got ${nativeKnight} vs ${knightWithoutLine}`);
    assert.ok(pixelDifference(insidePawn, pawnWithoutLine) <= 2,
      `the mask must preserve rendered pawn pixels, got ${insidePawn} vs ${pawnWithoutLine}`);
    assert.ok(pixelDifference(insideKnight, knightWithoutLine) <= 2,
      `the mask must preserve rendered knight pixels, got ${insideKnight} vs ${knightWithoutLine}`);
    assert.ok(outside[0] > 180 && outside[2] > 180 && outside[1] < 80,
      `the same rendered SVG line must remain visible outside silhouettes, got ${outside}`);
    await evaluate("testLineGroup.querySelectorAll('[mask]').forEach(path => path.removeAttribute('mask'))");
    const [unmaskedPawn] = await captureSamples();
    assert.ok(unmaskedPawn[0] > 180 && unmaskedPawn[2] > 180 && unmaskedPawn[1] < 80,
      `the pixel check must detect the actual line when its mask is removed, got ${unmaskedPawn}`);
    assert.ok(setup.blur.includes("0.015625"), `configured pixel blur must reach the board SVG filter, got ${setup.blur}`);
    });

    await t.test("System Rund king sectors render at desktop and mobile sizes in both orientations", async () => {
    const kingOptions = settings.normalize({ pieceSet: "system_rund", kingMovementFieldsEnabled: true, kingMovementCornerRadiusPercent: 20, whitePieceColor: "#ff00ff" });
    await evaluate(`(() => {
      document.body.dataset.board = "";
      const board = document.querySelector("cg-board");
      board.replaceChildren();
      for (const [type, key] of [["king", "e4"], ["pawn", "e5"]]) {
        const piece = document.createElement("piece");
        piece.className = "white " + type;
        piece.dataset.key = key;
        piece.style.left = "50%";
        piece.style.top = key === "e4" ? "50%" : "37.5%";
        board.append(piece);
      }
      document.documentElement.style.setProperty("--lfs-piece-wk", "url('/system_rund/bk.svg')");
      document.documentElement.style.setProperty("--lfs-piece-wp", "url('/system_rund/bp_2.svg')");
      document.documentElement.style.setProperty("--lfs-white-piece-color", "#ff00ff");
      LichessKingMovementFields.update(${JSON.stringify(kingOptions)});
      return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    })()`);
    for (const size of [512, 320]) for (const blackOrientation of [false, true]) {
      await send("Emulation.setDeviceMetricsOverride", { width: size, height: size, deviceScaleFactor: 1, mobile: size === 320 });
      const kingView = await evaluate(`(async () => {
        const board = document.querySelector("cg-board");
        const wrapper = board.closest(".cg-wrap");
        wrapper.className = "cg-wrap orientation-${blackOrientation ? "black" : "white"}";
        for (const node of [document.documentElement, document.body, wrapper, board]) {
          node.style.width = "${size}px"; node.style.height = "${size}px";
        }
        for (const piece of board.querySelectorAll("piece")) {
          piece.style.left = "${blackOrientation ? 37.5 : 50}%";
          piece.style.top = piece.classList.contains("king") ? "${blackOrientation ? 37.5 : 50}%" : "${blackOrientation ? 50 : 37.5}%";
        }
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const svg = board.querySelector(".lfs-king-movement-fields");
        const rect = svg.getBoundingClientRect();
        return { left: rect.left, top: rect.top, width: rect.width, paths: svg.querySelectorAll("path").length,
          d: svg.querySelector("path").getAttribute("d"), mask: getComputedStyle(svg.parentElement, "::before").maskImage };
      })()`);
      assert.equal(kingView.width, size / 8);
      assert.equal(kingView.paths, 1);
      assert.equal((kingView.d.match(/Q/g) ?? []).length, 3);
      assert.ok(kingView.mask.includes("system_rund/bk.svg"), kingView.mask);
      const screenshot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
      const pixels = await evaluate(`new Promise(resolve => {
        const image = new Image();
        image.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
          const context = canvas.getContext("2d");
          context.drawImage(image, 0, 0);
          const centerX = ${kingView.left + kingView.width / 2};
          const centerY = ${kingView.top + kingView.width / 2};
          const offset = ${size} / 40;
          resolve([-offset, offset].map(dy => [...context.getImageData(centerX, centerY + dy, 1, 1).data].slice(0, 3)));
        };
        image.src = ${JSON.stringify(`data:image/png;base64,${screenshot.data}`)};
      })`);
      const blocked = pixels[blackOrientation ? 1 : 0];
      const open = pixels[blackOrientation ? 0 : 1];
      assert.ok(blocked[0] > 240 && blocked[1] < 20 && blocked[2] > 240, `blocked sector: ${blocked}, ${JSON.stringify(kingView)}`);
      assert.ok(open.every(channel => channel > 200 && channel < 235), `open sector: ${open}`);
    }
    assert.ok(requestedAssets.has("/system_rund/bk.svg"));
    assert.deepEqual(runtimeErrors, []);
    });
    await t.test("System Rund cage masks follow the king inner circle, not its bounding square", async () => {
      await send("Emulation.setDeviceMetricsOverride", { width: 512, height: 512, deviceScaleFactor: 1, mobile: false });
      await evaluate(`(() => {
        LichessKingMovementFields.update({ enabled: false });
        const board = document.querySelector("cg-board");
        const wrapper = board.closest(".cg-wrap");
        for (const node of [document.documentElement, document.body, wrapper, board]) {
          node.style.width = "512px"; node.style.height = "512px";
        }
        board.replaceChildren();
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 8 8");
        svg.setAttribute("data-lfs-board-overlay", "");
        const defs = document.createElementNS(svg.namespaceURI, "defs"); svg.append(defs);
        const position = Array.from({ length: 8 }, () => Array(8).fill(null));
        position[3][3] = { color: "w", type: "queen" }; position[3][4] = { color: "b", type: "pawn" };
        testing.configure(LichessSettings.normalize({ pieceSet: "system_rund", defenseHighlightLineMaskBlurPx: 0 }));
        const mask = testing.createHighlightLineMask({ highlightLineDefs: defs }, board, position, false);
        const rect = document.createElementNS(svg.namespaceURI, "rect");
        rect.setAttribute("width", "8"); rect.setAttribute("height", "8"); rect.setAttribute("fill", "#f00000");
        rect.setAttribute("mask", "url(#" + mask.mask.id + ")"); svg.append(rect); board.append(svg);
      })()`);
      const screenshot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
      const pixels = await evaluate(`new Promise(resolve => {
        const image = new Image(); image.onload = () => {
          const canvas = document.createElement("canvas"); canvas.width = 512; canvas.height = 512;
          const context = canvas.getContext("2d"); context.drawImage(image, 0, 0);
          resolve([[3.5, 3.5], [3.8, 3.5], [3.8, 3.8], [4.5, 3.5]].map(([x, y]) =>
            [...context.getImageData(x * 64, y * 64, 1, 1).data].slice(0, 3)));
        }; image.src = ${JSON.stringify(`data:image/png;base64,${screenshot.data}`)};
      })`);
      assert.deepEqual(pixels, [[221, 221, 221], [221, 221, 221], [240, 0, 0], [240, 0, 0]]);
    });
    await t.test("hover previews animate after Chessground retains hidden selections and destinations", async () => {
      for (const size of [512, 320]) for (const blackOrientation of [false, true]) {
        await send("Emulation.setDeviceMetricsOverride", { width: size, height: size, deviceScaleFactor: 1, mobile: size === 320 });
        const result = await evaluate(`(async () => {
          const board = document.querySelector("cg-board");
          const wrapper = board.closest(".cg-wrap");
          wrapper.className = "cg-wrap orientation-${blackOrientation ? "black" : "white"}";
          for (const node of [document.documentElement, document.body, wrapper, board]) {
            node.style.width = "${size}px"; node.style.height = "${size}px";
          }
          const row = ${blackOrientation ? 3 : 4}, col = ${blackOrientation ? 4 : 3}, targetCol = ${blackOrientation ? 2 : 5};
          const at = (r, c) => 'transform:translate(' + c * 100 + '%,' + r * 100 + '%)';
          board.innerHTML = '<square class="selected" style="display:none;transform:translate(0%,0%)"></square>'
            + '<square class="last-move selected" style="' + at(row, col) + '"></square>'
            + '<square class="move-dest" style="display:none;transform:translate(100%,100%)"></square>'
            + '<square class="move-dest" style="' + at(row, targetCol) + '"></square>'
            + '<piece class="white rook" style="' + at(row, col) + '"></piece>';
          const rect = board.getBoundingClientRect();
          const preview = LichessThreatCoding.getInteractionPreview(board,
            rect.left + (targetCol + 0.5) * rect.width / 8, rect.top + (row + 0.5) * rect.height / 8);
          if (!preview) return { missing: true };
          testing.configure(LichessSettings.normalize({ enabled: true, pieceSet: "system_rund", disableAnimations: false,
            moveAnimationLichessSpeed: false, moveAnimationDuration: 100, moveAnimationTimeDistance: false }));
          const entry = {};
          testing.renderMovePreviewPiece(board, entry, preview);
          const started = Boolean(entry.previewAnimation);
          for (let frame = 0; frame < 90 && entry.previewAnimation; frame++) {
            await new Promise(resolve => requestAnimationFrame(resolve));
          }
          const result = { source: preview.source, target: preview.target, started, finished: !entry.previewAnimation,
            x: entry.previewTranslation.x, y: entry.previewTranslation.y, opacity: entry.previewOpacity };
          board.replaceChildren();
          return result;
        })()`);
        assert.deepEqual(result, { source: { row: 4, col: 3 }, target: { row: 4, col: 5 },
          started: true, finished: true, x: blackOrientation ? -2 : 2, y: 0, opacity: 1 });
      }
      assert.deepEqual(runtimeErrors, []);
    });
    await t.test("promotion previews cycle on hover but not while dragging", async () => {
      for (const interaction of ["hover", "drag"]) {
        const result = await evaluate(`(async () => {
          const board = document.querySelector("cg-board");
          board.replaceChildren();
          const wrapper = board.closest(".cg-wrap");
          wrapper.className = "cg-wrap orientation-white";
          const basePosition = Array.from({ length: 8 }, () => Array(8).fill(""));
          basePosition[1][4] = "wP";
          const position = basePosition.map(rank => [...rank]);
          position[1][4] = "";
          position[0][4] = "wQ";
          const options = LichessSettings.normalize({ pieceSet: "system_rund", promotionPreviewIntervalMs: 100,
            movePreviewAnticipationPercent: 0, disableAnimations: false });
          testing.configure(options);
          const entry = {};
          testing.renderMovePreviewPiece(board, entry, { basePosition, position,
            source: { row: 1, col: 4 }, target: { row: 0, col: 4 }, blackOrientation: false, legal: true,
            isHoverPreview: true });
          if (${interaction === "drag"}) {
            const hadHoverPreview = Boolean(entry.previewPieceSvg?.isConnected);
            testing.renderMovePreviewPiece(board, entry, { basePosition, position,
              source: { row: 1, col: 4 }, target: { row: 0, col: 4 }, blackOrientation: false, legal: true,
              isDragging: true });
            const result = { hadHoverPreview, previewRemoved: !entry.previewPieceSvg,
              promotionStopped: !entry.promotionPreview };
            testing.clearMovePreviewPiece(board, entry);
            return result;
          }
          const initial = entry.previewPieceImage.getAttribute("href");
          await new Promise(resolve => setTimeout(resolve, 125));
          const next = entry.previewPieceImage.getAttribute("href");
          testing.clearMovePreviewPiece(board, entry);
          return { initial, next };
        })()`);
        if (interaction === "hover") {
          assert.ok(result.initial.endsWith("system_rund/bq.svg"), `${interaction}: ${result.initial}`);
          assert.ok(result.next.endsWith("system_rund/br.svg"), `${interaction}: ${result.next}`);
        } else {
          assert.deepEqual(result, { hadHoverPreview: true, previewRemoved: true, promotionStopped: true });
        }
      }
      assert.deepEqual(runtimeErrors, []);
    });
    await t.test("move previews recolor both sides, castling, captures and promotions", async () => {
      await send("Emulation.setDeviceMetricsOverride", { width: 512, height: 512, deviceScaleFactor: 1, mobile: false });
      for (const side of ["w", "b"]) for (const blackOrientation of [false, true]) {
        for (const move of ["capture", "castle", "promotion", "en-passant"]) {
          const previewCells = await evaluate(`(async () => {
            LichessKingMovementFields.update({ enabled: false });
            const board = document.querySelector("cg-board");
            const wrapper = board.closest(".cg-wrap");
            wrapper.className = "cg-wrap orientation-${blackOrientation ? "black" : "white"}";
            for (const node of [document.documentElement, document.body, wrapper, board]) {
              node.style.width = "512px"; node.style.height = "512px";
            }
            board.replaceChildren();
            const side = ${JSON.stringify(side)}, move = ${JSON.stringify(move)};
            const enemy = side === "w" ? "b" : "w";
            const basePosition = Array.from({ length: 8 }, () => Array(8).fill(""));
            const home = side === "w" ? 7 : 0;
            const source = move === "castle" ? { row: home, col: 4 }
              : move === "promotion" ? { row: side === "w" ? 1 : 6, col: 0 }
              : { row: side === "w" ? 3 : 4, col: 4 };
            const target = move === "castle" ? { row: home, col: 6 }
              : move === "promotion" ? { row: side === "w" ? 0 : 7, col: 0 }
              : { row: side === "w" ? 2 : 5, col: 3 };
            basePosition[source.row][source.col] = side + (move === "castle" ? "K" : move === "capture" ? "N" : "P");
            if (move === "castle") basePosition[home][7] = side + "R";
            if (move === "capture") basePosition[target.row][target.col] = enemy + "R";
            if (move === "en-passant") basePosition[source.row][target.col] = enemy + "P";
            const position = basePosition.map(rank => [...rank]);
            position[source.row][source.col] = "";
            position[target.row][target.col] = side + (move === "castle" ? "K" : move === "promotion" ? "Q" : move === "capture" ? "N" : "P");
            if (move === "castle") { position[home][7] = ""; position[home][5] = side + "R"; }
            if (move === "en-passant") position[source.row][target.col] = "";
            const options = LichessSettings.normalize({ pieceSet: "system_rund", disableAnimations: true,
              whitePieceColor: "#20cc60", blackPieceColor: "#c040a0", kingMovementFieldsEnabled: false });
            testing.configure(options);
            const entry = { defensePreviewMix: move === "capture" ? 0.5 : 0 };
            testing.renderMovePreviewPiece(board, entry, { basePosition, position, source, target,
              blackOrientation: ${blackOrientation}, isHoverPreview: true, legal: true });
            await Promise.all([...entry.previewPieceSvg.querySelectorAll("image")].map(image => new Promise((resolve, reject) => {
              const asset = new Image(); asset.onload = resolve; asset.onerror = reject; asset.src = image.getAttribute("href");
            })));
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            const screen = square => ${blackOrientation} ? { row: 7 - square.row, col: 7 - square.col } : square;
            return [{ ...screen(target), mix: entry.defensePreviewMix },
              ...(move === "castle" ? [{ ...screen({ row: home, col: 5 }), mix: 0 }] : [])];
          })()`);
          const screenshot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
          const counts = await evaluate(`new Promise(resolve => {
            const image = new Image();
            image.onload = () => {
              const canvas = document.createElement("canvas"); canvas.width = 512; canvas.height = 512;
              const context = canvas.getContext("2d"); context.drawImage(image, 0, 0);
              const color = ${JSON.stringify(side === "w" ? [32, 204, 96] : [192, 64, 160])};
              resolve(${JSON.stringify(previewCells)}.map(cell => {
                const expected = color.map(channel => channel * (1 - cell.mix) + 255 * cell.mix);
                const data = context.getImageData(cell.col * 64, cell.row * 64, 64, 64).data;
                let count = 0;
                for (let index = 0; index < data.length; index += 4) {
                  if (expected.every((channel, offset) => Math.abs(data[index + offset] - channel) < 3)) count++;
                }
                return count;
              }));
            };
            image.src = ${JSON.stringify(`data:image/png;base64,${screenshot.data}`)};
          })`);
          assert.ok(counts.every(count => count > 30), `${side}/${blackOrientation}/${move}: ${counts}`);
        }
      }
      assert.deepEqual(runtimeErrors, []);
    });
    await t.test("captured pieces, promotion choices, pockets and editor pieces use the selected colors", async () => {
      const failures = await evaluate(`(() => {
        const root = document.documentElement;
        const options = LichessSettings.normalize({ pieceSet: "system_rund", whitePieceColor: "#20cc60", blackPieceColor: "#c040a0" });
        root.style.setProperty("--lfs-white-piece-color", options.whitePieceColor);
        root.style.setProperty("--lfs-black-piece-color", options.blackPieceColor);
        const types = { pawn: "p", knight: "n", bishop: "b", rook: "r", queen: "q", king: "k" };
        for (const side of ["w", "b"]) for (const letter of Object.values(types)) {
          root.style.setProperty("--lfs-piece-" + side + letter, 'url("' + chrome.runtime.getURL(LichessSettings.getPieceAsset(options, side, letter)) + '")');
        }
        const sandbox = document.createElement("div"); document.body.append(sandbox);
        const failures = [];
        const context = document.createElement("canvas").getContext("2d");
        const check = (node, side, label) => {
          const style = getComputedStyle(node);
          context.clearRect(0, 0, 1, 1); context.fillStyle = style.backgroundColor; context.fillRect(0, 0, 1, 1);
          const pixel = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
          const expected = side === "w" ? [32, 204, 96] : [192, 64, 160];
          if (pixel.some((channel, index) => Math.abs(channel - expected[index]) > 1)
            || !style.maskImage.includes("system_rund/")) failures.push(label + ": " + pixel + "/" + style.maskImage);
        };
        for (const layout of ["round__app", "analyse__board", "bot-game"]) for (const orientation of ["white", "black"]) {
          sandbox.innerHTML = '<div class="' + layout + '"><div class="main-board"><div class="cg-wrap orientation-' + orientation + '"></div></div><div class="material material-top"></div><div class="material material-bottom"></div></div>';
          if (layout === "analyse__board") sandbox.firstElementChild.prepend(sandbox.querySelector(".cg-wrap"));
          for (const placement of ["top", "bottom"]) for (const type of Object.keys(types)) {
            const node = document.createElement("mpiece"); node.className = type;
            sandbox.querySelector(".material-" + placement).append(node);
            check(node, (orientation === "white") === (placement === "top") ? "w" : "b", layout + "/" + orientation + "/" + placement + "/" + type);
          }
        }
        for (const markup of ['<div id="promotion-choice"></div>', '<div class="pocket"></div>',
          '<div class="board-editor"><div class="spare"></div></div>', '<div class="is2d"><div class="puzzle__feedback"></div></div>']) {
          sandbox.innerHTML = markup;
          const parent = sandbox.querySelector(".spare, .puzzle__feedback") ?? sandbox.firstElementChild;
          for (const side of ["w", "b"]) for (const type of Object.keys(types)) {
            const node = document.createElement("piece"); node.className = (side === "w" ? "white" : "black") + " " + type;
            parent.append(node); check(node, side, markup + "/" + side + "/" + type);
          }
        }
        sandbox.remove(); return failures;
      })()`);
      assert.deepEqual(failures, []);
    });
    await t.test("zen background uses a solid color layer behind the board", async () => {
      await evaluate(`(() => {
        chrome.storage = { local: { get: (_, callback) => callback({ zenBackgroundEnabled: true, zenBackgroundTintPercent: 12 }) },
          onChanged: { addListener() {} } };
        const board = document.querySelector('.cg-wrap');
        board.setAttribute('data-lfs-zen-board', '');
        const top = document.createElement('div'); top.className = 'material material-top'; top.textContent = '+3';
        const bottom = document.createElement('div'); bottom.className = 'material material-bottom';
        board.parentElement.classList.add('analyse__board'); board.parentElement.append(top, bottom);
        document.documentElement.setAttribute('data-lfs-zen-mode', '');
      })()`);
      await evaluate(readFileSync(join(root, "zen-background.js"), "utf8"));
      const result = await evaluate(`(async () => {
        const background = document.querySelector('#lfs-zen-background');
        const rect = background.getBoundingClientRect();
        return { hidden: background.hidden, width: rect.width, height: rect.height,
          color: background.style.backgroundColor,
          boardOnTop: !!document.elementFromPoint(250, 250)?.closest('[data-lfs-zen-board]') };
      })()`);
      assert.equal(result.hidden, false);
      assert.equal(result.width, 512);
      assert.equal(result.height, 512);
      assert.match(result.color, /^color-mix\(/);
      assert.equal(result.boardOnTop, true);
      const hover = await evaluate(`(() => {
        document.documentElement.setAttribute('data-lfs-board-hover', '');
        const overlay = getComputedStyle(document.documentElement, '::after');
        return { background: overlay.backgroundColor, filter: overlay.backdropFilter };
      })()`);
      assert.deepEqual(hover, { background: "rgba(0, 0, 0, 0)", filter: "none" });
      await evaluate("document.documentElement.removeAttribute('data-lfs-board-hover')");
      await evaluate("document.documentElement.removeAttribute('data-lfs-zen-mode')");
      assert.equal(await evaluate("document.querySelector('#lfs-zen-background').hidden"), true);
      assert.deepEqual(runtimeErrors, []);
    });
  } finally {
    socket?.close();
    if (browser && browser.exitCode === null) {
      browser.kill();
      await new Promise(resolve => browser.once("close", resolve));
    }
    server.close();
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
