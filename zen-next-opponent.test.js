const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

function makeElement(tagName, className = "") {
  return {
    tagName: tagName.toUpperCase(),
    className,
    parentElement: null,
    children: [],
    textContent: "",
    appendChild(child) {
      if (child.parentElement) child.remove();
      this.children.push(child);
      child.parentElement = this;
      return child;
    },
    remove() {
      if (!this.parentElement) return;
      this.parentElement.children = this.parentElement.children.filter(child => child !== this);
      this.parentElement = null;
    },
  };
}

function loadModule({ resultText = null, zen = true, pluginEnabled = true, rootDisabled = false, boardPresent = true } = {}) {
  const attrs = new Set();
  if (zen) attrs.add("data-lfs-zen-mode");
  if (rootDisabled) attrs.add("data-lfs-disabled");
  const result = resultText === null ? null : { textContent: resultText };
  const boardMount = boardPresent ? makeElement("div", "main-board") : null;
  const document = {
    documentElement: {
      hasAttribute: name => attrs.has(name),
      setAttribute: (name, _value) => attrs.add(name),
      removeAttribute: name => attrs.delete(name),
    },
    querySelector(selector) {
      if (selector === ".main-board") return boardMount;
      return null;
    },
    createElement: tagName => makeElement(tagName),
  };
  Object.defineProperty(document, "_result", { get: () => currentResult(), set: value => { currentResultValue = value; } });
  let currentResultValue = result;
  function currentResult() { return currentResultValue; }
  const originalQuerySelector = document.querySelector.bind(document);
  document.querySelector = selector => {
    if (selector === ".game__result") return currentResultValue;
    return originalQuerySelector(selector);
  };
  const callbacks = [];
  class MutationObserver {
    constructor(callback) { callbacks.push(callback); }
    observe() {}
    disconnect() {}
  }
  const context = vm.createContext({ document, MutationObserver });
  vm.runInContext(readFileSync(join(__dirname, "zen-next-opponent.js"), "utf8"), context);
  const api = context.LichessZenNextOpponent;
  api.update({ enabled: pluginEnabled });
  const fireMutation = () => { for (const callback of callbacks) callback(); };
  return { api, attrs, boardMount, fireMutation, setResult(value) { currentResultValue = value; } };
}

test("zen-modus mit beendeter partie zeigt den button unter dem brett", () => {
  const { attrs, boardMount } = loadModule({ resultText: "Weiss gewinnt" });
  assert.ok(attrs.has("data-lfs-game-over"));
  assert.equal(boardMount.children.length, 1);
  const button = boardMount.children[0];
  assert.equal(button.className, "button lfs-zen-next-opponent");
  assert.equal(button.href, "https://lichess.org/");
  assert.equal(button.textContent, "Nächster Gegner");
});

test("ohne ergebnis oder ausserhalb des zen-modus erscheint kein button", () => {
  const noResult = loadModule({ resultText: null });
  assert.equal(noResult.boardMount.children.length, 0);
  assert.equal(noResult.attrs.has("data-lfs-game-over"), false);

  const notZen = loadModule({ resultText: "Weiss gewinnt", zen: false });
  assert.equal(notZen.boardMount.children.length, 0);
  assert.equal(notZen.attrs.has("data-lfs-game-over"), false);
});

test("wird das spiel während des zen-modus beendet, erscheint der button nachträglich", () => {
  const { attrs, boardMount, fireMutation, setResult } = loadModule({ resultText: null });
  assert.equal(boardMount.children.length, 0);
  setResult({ textContent: "Schwarz gewinnt" });
  fireMutation();
  assert.ok(attrs.has("data-lfs-game-over"));
  assert.equal(boardMount.children.length, 1);
  assert.equal(boardMount.children[0].textContent, "Nächster Gegner");
});

test("startet eine neue partie, wird der button entfernt", () => {
  const { attrs, boardMount, fireMutation, setResult } = loadModule({ resultText: "Weiss gewinnt" });
  assert.equal(boardMount.children.length, 1);
  setResult(null);
  fireMutation();
  assert.equal(attrs.has("data-lfs-game-over"), false);
  assert.equal(boardMount.children.length, 0);
});

test("deaktivierte erweiterung und fehlendes brett erscheinen ohne button", () => {
  const disabled = loadModule({ resultText: "Weiss gewinnt", rootDisabled: true });
  assert.equal(disabled.boardMount.children.length, 0);
  assert.equal(disabled.attrs.has("data-lfs-game-over"), false);

  const noBoard = loadModule({ resultText: "Weiss gewinnt", boardPresent: false });
  assert.equal(noBoard.attrs.has("data-lfs-game-over"), false);
});

test("modul ist in manifest, content.js und css verdrahtet", () => {
  const manifest = readFileSync(join(__dirname, "manifest.json"), "utf8");
  const content = readFileSync(join(__dirname, "content.js"), "utf8");
  const css = readFileSync(join(__dirname, "extension.css"), "utf8");
  assert.ok(manifest.indexOf("zen-next-opponent.js") > -1);
  assert.ok(manifest.indexOf("zen-next-opponent.js") < manifest.indexOf('"content.js"'));
  assert.equal(content.split("globalThis.LichessZenNextOpponent?.update(settings)").length - 1, 2);
  assert.match(css, /\[data-lfs-zen-mode\]\[data-lfs-game-over\] \.lfs-zen-next-opponent/);
  assert.match(css, /visibility: visible !important/);
});
