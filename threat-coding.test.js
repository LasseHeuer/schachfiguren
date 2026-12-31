const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");

test("threat rendering reads a changed board once and rescans when boards are removed", () => {
  const listeners = new Map();
  const observers = new Map();
  const frames = [];
  let documentScans = 0;
  function makeBoard() {
    return {
      nodeType: 1,
      isConnected: true,
      positionReads: 0,
      matches(selector) { return selector === "cg-board" || this.isConnected; },
      closest(selector) { return selector === ".is2d" ? this : null; },
      getBoundingClientRect() { this.positionReads++; },
      querySelector: () => null,
      querySelectorAll: () => [],
      removeAttribute() {},
      style: { removeProperty() {} }
    };
  }
  const mainBoard = makeBoard();
  const previewBoard = makeBoard();
  const document = {
    documentElement: {},
    querySelector: () => null,
    querySelectorAll() {
      documentScans++;
      return [mainBoard, previewBoard].filter(board => board.isConnected);
    },
    addEventListener(type, listener) { listeners.set(type, listener); }
  };
  const context = {
    document,
    window: { addEventListener() {} },
    Node: { ELEMENT_NODE: 1 },
    MutationObserver: class {
      constructor(callback) { this.callback = callback; }
      observe(target) { this.target = target; observers.set(target, this); }
      disconnect() { observers.delete(this.target); }
    },
    requestAnimationFrame(callback) { return frames.push(callback); }
  };
  runInNewContext(readFileSync(join(__dirname, "threat-coding.js"), "utf8"), context);
  context.LichessThreatCoding.update({ enabled: true, threatColoringEnabled: true });
  frames.shift()();
  assert.equal(documentScans, 1);

  const mainBoardReads = mainBoard.positionReads;
  const previewBoardReads = previewBoard.positionReads;
  listeners.get("pointermove")({ clientX: 20, clientY: 20 });
  listeners.get("lfs-hover-preview-change")({ detail: mainBoard });
  frames.shift()();
  assert.equal(documentScans, 1);
  assert.equal(mainBoard.positionReads, mainBoardReads + 1);
  assert.equal(previewBoard.positionReads, previewBoardReads);

  previewBoard.isConnected = false;
  observers.get(document).callback([{ addedNodes: [], removedNodes: [previewBoard] }]);
  frames.shift()();
  assert.equal(documentScans, 2);
  assert.equal(observers.has(previewBoard), false);

  previewBoard.isConnected = true;
  observers.get(document).callback([{ addedNodes: [previewBoard], removedNodes: [] }]);
  frames.shift()();
  assert.equal(documentScans, 3);
  assert.equal(observers.has(previewBoard), true);
});
