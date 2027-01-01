const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
require("./colors.js");
require("./settings.js");

function textNode(text, parent) {
  return { nodeType: 3, textContent: text, parentNode: parent ?? null, parentElement: parent ?? null };
}

function element(tagName, { className = "", children = [], attrs = {}, style = {} } = {}) {
  const el = {
    nodeType: 1,
    tagName: tagName.toUpperCase(),
    className,
    childNodes: [],
    style,
    attrs,
    parentNode: null,
    parentElement: null,
    closest(selector) {
      const wantsLink = selector.includes("a") || selector.includes("user-link");
      if (wantsLink && (this.tagName === "A" || this.className.includes("user-link"))) return this;
      return null;
    },
    querySelector(selector) {
      if (selector === "a") return this._link ?? null;
      return null;
    },
    querySelectorAll(selector) {
      if (selector === "p") return this._rows ?? [];
      return [];
    },
    getAttribute(name) { return this.attrs[name] ?? null; },
    setAttribute(name, value) { this.attrs[name] = value; },
  };
  for (const child of children) {
    el.childNodes.push(child);
    child.parentNode = el;
    child.parentElement = el;
  }
  return el;
}

function linkRow(href) {
  const link = element("a", { attrs: { href } });
  const row = element("p", { children: [textNode("Training #abc")] });
  row._link = link;
  return row;
}

function loadModule({ containers = [], infosList = [], perfSpans = [], pluginEnabled = true, hideEnabled = true, rootDisabled = false } = {}) {
  const observerCallbacks = [];
  const document = {
    documentElement: { hasAttribute: name => name === "data-lfs-disabled" && rootDisabled },
    querySelectorAll(selector) {
      if (selector === ".infos.puzzle") return infosList;
      if (selector === ".perf-stat span[title]") return perfSpans;
      return containers;
    },
  };
  class MutationObserver {
    constructor(callback) { observerCallbacks.push(callback); }
    observe() {}
    disconnect() {}
  }
  const context = vm.createContext({ document, MutationObserver });
  vm.runInContext(readFileSync(join(__dirname, "elo-hide.js"), "utf8"), context);
  const api = context.LichessEloHide;
  api.update({ enabled: pluginEnabled, hideEloRatings: hideEnabled });
  const fireMutation = records => { for (const callback of observerCallbacks) callback(records); };
  return { api, fireMutation };
}

test("klammer und nackte elo-werte sowie spielgewinn und -verlust werden entfernt, benutzername bleibt", () => {
  const username = textNode("DrSchach", null);
  const paren = textNode(" (1850)", null);
  const link = element("a", { className: "user-link", children: [username, paren] });
  const player = element("div", { className: "player", children: [link] });

  const bareText = textNode("1850", null);
  const zeroText = textNode("±0", null);
  const playerBox = element("div", { className: "player", children: [bareText, zeroText] });

  const diffText = textNode("+12", null);
  const session = element("div", { className: "puzzle__session", children: [element("a", { className: "result-win", children: [diffText] })] });

  loadModule({ containers: [player, playerBox, session] });
  assert.equal(paren.textContent, "");
  assert.equal(username.textContent, "DrSchach");
  assert.equal(bareText.textContent, "");
  assert.equal(zeroText.textContent, "");
  assert.equal(diffText.textContent, "");
});

test("rein numerischer benutzername in einem link bleibt erhalten", () => {
  const link = element("a", { className: "user-link" });
  const numericName = textNode("12345", link);
  link.childNodes.push(numericName);
  numericName.parentElement = link;
  numericName.parentNode = link;
  const player = element("div", { className: "player", children: [link] });
  loadModule({ containers: [player] });
  assert.equal(numericName.textContent, "12345");
});

test("ruchtstreifen und spielzaehlung bleiben sichtbar, nur die rätselbewertung wird versteckt", () => {
  const idRow = linkRow("/training/AbC12");
  const ratingRow = element("p", { children: [textNode("Wertung "), textNode("1850")] });
  const playsRow = element("p", { children: [textNode("Gespielt "), textNode("1234")] });
  const infos = element("div", { className: "infos puzzle" });
  infos._rows = [idRow, ratingRow, playsRow];
  loadModule({ infosList: [infos] });
  assert.equal(ratingRow.style.display, "none");
  assert.equal(playsRow.style.display ?? "", "");
  assert.equal(idRow.style.display ?? "", "");
});

test("deaktivieren stellt alle werte wieder her und bei erneutem lichess-render wird neu entfernt", () => {
  const bareText = textNode("1850", null);
  const player = element("div", { className: "player", children: [bareText] });
  const { api, fireMutation } = loadModule({ containers: [player] });
  assert.equal(bareText.textContent, "");
  api.update({ enabled: true, hideEloRatings: false });
  assert.equal(bareText.textContent, "1850");

  const freshText = textNode("1900", null);
  player.childNodes.push(freshText);
  freshText.parentElement = player;
  freshText.parentNode = player;
  api.update({ enabled: true, hideEloRatings: true });
  fireMutation();
  assert.equal(freshText.textContent, "");
});

test("board effects skip rating scans while a player update in the same batch still hides Elo", () => {
  const rating = textNode("1850");
  const player = element("div", { className: "player", children: [rating] });
  const { fireMutation } = loadModule({ containers: [player] });
  rating.textContent = "1840";
  const board = { nodeType: 1, closest: selector => selector.includes("cg-board") };
  const pieceChange = { target: board, addedNodes: [] };
  fireMutation([pieceChange]);
  assert.equal(rating.textContent, "1840");
  player.closest = selector => selector.includes(".player") ? player : null;
  fireMutation([pieceChange, { target: rating, addedNodes: [] }]);
  assert.equal(rating.textContent, "");
});

test("ausgeschaltete einstellung oder deaktivierte erweiterung entfernt nichts", () => {
  const offText = textNode("1850", null);
  loadModule({ containers: [element("div", { className: "player", children: [offText] })], hideEnabled: false });
  assert.equal(offText.textContent, "1850");

  const disabledText = textNode("1850", null);
  loadModule({ containers: [element("div", { className: "player", children: [disabledText] })], rootDisabled: true });
  assert.equal(disabledText.textContent, "1850");
});

test("profilbewertung wird im tooltip entfernt", () => {
  const span = element("span", { attrs: { title: "1850 in 320 Spielen" }, children: [textNode("1850")] });
  span.textContent = "1850";
  const { api } = loadModule({ perfSpans: [span] });
  assert.equal(span.getAttribute("title"), "");
  api.update({ enabled: true, hideEloRatings: false });
  assert.equal(span.getAttribute("title"), "1850 in 320 Spielen");
});

test("einstellung ist standardmaessig aus und in popup, optionen, manifest und css verdrahtet", () => {
  const settings = globalThis.LichessSettings;
  assert.equal(settings.defaults.hideEloRatings, false);
  assert.equal(settings.normalize({}).hideEloRatings, false);
  assert.equal(settings.normalize({ hideEloRatings: 0 }).hideEloRatings, false);

  const popup = readFileSync(join(__dirname, "popup.html"), "utf8");
  const options = readFileSync(join(__dirname, "options.html"), "utf8");
  const manifest = readFileSync(join(__dirname, "manifest.json"), "utf8");
  const content = readFileSync(join(__dirname, "content.js"), "utf8");
  const css = readFileSync(join(__dirname, "extension.css"), "utf8");
  assert.match(popup, /data-setting="hideEloRatings"/);
  assert.match(popup, /Elo verbergen/);
  assert.ok(popup.indexOf('data-panel="mehr"') < popup.indexOf('data-setting="hideEloRatings"'));
  assert.match(options, /data-setting="hideEloRatings"/);
  assert.ok(manifest.indexOf("elo-hide.js") > -1);
  assert.ok(manifest.indexOf("elo-hide.js") < manifest.indexOf('"content.js"'));
  assert.match(content, /globalThis\.LichessEloHide\?\.\update\(settings\)/);
  assert.equal(content.split("globalThis.LichessEloHide?.update(settings)").length - 1, 2);
  assert.match(content, /data-lfs-hide-elo/);
  assert.match(css, /\[data-lfs-hide-elo\] :is\(\.rating, rating, \.rp, good, bad\)/);
  assert.match(css, /\[data-lfs-hide-elo\] \.upt__info__ratings/);
  assert.match(css, /\[data-lfs-hide-elo\] \.rating-history/);
  assert.match(css, /puzzle__side__user__rating/);
});
