import { dailyAccuracy, playedMoves } from "./self-play-days.mjs";
﻿const find = selector => document.querySelector(selector);
const games = find("#game");
const colors = ["white", "black"];
const phases = ["opening", "middlegame", "endgame"];
const names = ["Eröffnung", "Mittelspiel", "Endspiel"];
const styles = ["", "8 5", "1 5"];
const date = item => new Date(item.date).toLocaleDateString("de-DE");
const label = item => date(item) + " · " + percent(item.accuracy) + " (" + item.moves.length + ")";
const percent = value => value == null ? "–" : Math.round(value) + " %";
const root = document.documentElement;
let rows = [];
let charts = [];
let selectedKey;

window.addEventListener("message", ({ source, origin, data }) => {
  if (source !== parent || origin !== "https://lichess.org" || data?.type !== "lfs-maia-theme") return;
  for (const key of ["--c-bg-page", "--c-bg-box", "--c-border", "--c-font", "--c-font-dim"]) {
    const value = data.variables?.[key];
    if (value && CSS.supports("color", value)) root.style.setProperty(key, value);
  }
  if (data.fontFamily && CSS.supports("font-family", data.fontFamily)) {
    root.style.setProperty("--maia-font-family", data.fontFamily);
  }
  root.classList.toggle("light", data.light === true);
});

async function applyColors() {
  const keys = colors.map(color => color + "PieceColor");
  const settings = LichessSettings.normalize(await chrome.storage.local.get(keys));
  colors.forEach((color, i) => root.style.setProperty("--" + color, settings[keys[i]]));
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.whitePieceColor || changes.blackPieceColor)) void applyColors();
});
void applyColors();

function plot(box, labels, series, side) {
  box.replaceChildren();
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const width = Math.max(300, box.clientWidth || find("#white .chart").clientWidth);
  const height = Math.min(196, Math.max(155, width / 4.5));
  svg.setAttribute("viewBox", [0, 0, width, height].join(" "));
  box.append(svg);
  function draw(tag, attrs, content) {
    const el = document.createElementNS(svg.namespaceURI, tag);
    for (const [key, val] of Object.entries(attrs)) el.setAttribute(key, val);
    if (content) el.textContent = content;
    svg.append(el);
    return el;
  }
  const left = 64, span = width - left - 40;
  const x = i => left + span * (labels.length === 1 ? .5 : i / (labels.length - 1));
  const y = n => 13 + (height - 44) * (1 - n / 100);
  for (const n of [0, 25, 50, 75, 100]) {
    draw("line", { x1: 48, x2: width - 8, y1: y(n), y2: y(n), class: "grid" });
    draw("text", { x: 41, y: y(n) + 4, "text-anchor": "end" }, n + " %");
  }
  const count = Math.min(Math.floor(span / 110) + 1, labels.length);
  let previous;
  for (let j = 0; j < count; j++) {
    const i = Math.round(j * (labels.length - 1) / Math.max(1, count - 1));
    if (labels[i] !== previous) draw("text", { x:x(i), y:height - 7, "text-anchor":"middle" }, labels[i]);
    previous = labels[i];
  }
  const guide = draw("line", { y1:y(100), y2:y(0), class:"guide", visibility:"hidden" });
  const markers = series.map((values, k) => {
    const color = side ? ["var(--side)", "color-mix(in oklch,var(--side) 68%,var(--text))",
      "color-mix(in oklch,var(--side) 65%,var(--panel))"][k] : "var(--" + colors[k] + ")";
    const points = values.flatMap((v, i) => Number.isFinite(v) ? [[x(i),y(v)]] : []);
    if (points.length) {
      draw("polyline", { points:points.map(p => p.join(",")).join(" "), fill:"none", stroke:color,
        "stroke-width":k === 2 ? 3 : 2.2, "stroke-linejoin":"round", "stroke-linecap":"round",
        "stroke-dasharray":side && k ? styles[k] : "none" });
      if (points.length < 45) for (const [cx,cy] of points) {
        draw("circle", { cx,cy,r:points.length === 1 ? 4 : 2.5, fill:color });
      }
    }
    return draw("circle", { r:4.5, fill:color, stroke:"var(--panel)", "stroke-width":1.5, visibility:"hidden" });
  });
  const indexAt = event => {
    const rect = svg.getBoundingClientRect();
    const fraction = ((event.clientX - rect.left) * width / rect.width - left) / span;
    return Math.round(Math.max(0, Math.min(1, fraction)) * (labels.length - 1));
  };
  if (!side) {
    const footer = find("#engine");
    const day = rows.find(row => row.key === selectedKey);
    const summary = footer.textContent;
    svg.onpointermove = event => {
      const i = indexAt(event);
      const move = day.moves[i];
      footer.textContent = new Date(move.at).toLocaleTimeString("de-DE") + "   #" + move.gameId + " · " + move.san + " · " + percent(move.accuracy);
    };
    svg.onpointerleave = () => { footer.textContent = summary; };
    return;
  }
  const output = find("#" + side + " output");
  output.replaceChildren();
  const fields = names.map((name, k) => {
    const span = document.createElement("span");
    const line = document.createElement("i");
    line.className = ["", "mid", "end"][k];
    span.title = name;
    const value = document.createTextNode("");
    span.append(line, value);
    output.append(span);
    return value;
  });
  svg.onpointermove = event => highlight(indexAt(event));
  svg.onpointerleave = () => highlight(rows.findIndex(row => row.key === selectedKey));
  svg.onclick = event => {
    games.value = rows[indexAt(event)].key;
    detail();
  };
  return i => {
    guide.setAttribute("x1", x(i));
    guide.setAttribute("x2", x(i));
    guide.setAttribute("visibility", "visible");
    series.forEach((values, k) => {
      const v = values[i];
      fields[k].data = percent(v);
      markers[k].setAttribute("visibility", v == null ? "hidden" : "visible");
      markers[k].setAttribute("cx", x(i));
      markers[k].setAttribute("cy", y(v ?? 0));
    });
  };
}

function highlight(i) {
  if (!rows[i]) return;
  charts.forEach(update => update(i));
  games.selectedIndex = rows.length - 1 - i;
}

function detail() {
  const i = rows.findIndex(row => row.key === games.value);
  const row = rows[i];
  if (!row) return;
  selectedKey = row.key;
  highlight(i);
  const labels = row.moves.map((_, i) => String(i + 1));
  find("#engine").textContent = "Weiß " + percent(row.white.accuracy) + " · Schwarz " + percent(row.black.accuracy);
  plot(find("#moves"), labels, colors.map(color => row.moves.map(move => move.color === color ? move.accuracy : null)));
}

function trend() {
  if (!rows.length) return;
  charts = colors.map(color => plot(find("#" + color + " .chart"), rows.map(date),
    phases.map(phase => rows.map(row => row[color].phases[phase])), color));
  detail();
}
games.onchange = detail;
window.addEventListener("resize", trend);
let resume = true, timer;
async function refresh() {
  const { localSelfPlay } = await chrome.storage.local.get("localSelfPlay");
  const { records, error } = await chrome.runtime.sendMessage({ type: "self-play-records", resume });
  resume = false;
  if (error) throw Error(error);
  const failed = records.filter(record => record.error);
  rows = dailyAccuracy(records);
  const pending = localSelfPlay?.games.some(game => {
    const events = playedMoves(game);
    if (!events.length) return false;
    const saved = records.find(row => row.key === "moves:" + events[0].at + ":" + game.id);
    return !saved || (!saved.error && saved.moves.length < events.length);
  });
  find("#status").textContent = failed.length ? "Analyse fehlgeschlagen bei " + failed.map(row => "#" + row.id).join(", ")
    : pending ? "Analyse läuft …" : rows.length ? "" : "Noch keine Züge.";
  if (rows.length) {
    find("main").hidden = false;
    const previous = selectedKey;
    games.replaceChildren(...rows.slice().reverse().map(row => new Option(label(row), row.key)));
    if (rows.some(row => row.key === previous)) games.value = previous;
    trend();
  }
  clearTimeout(timer);
  if (pending) timer = setTimeout(load, 1500);
}
function load() {
  refresh().catch(error => { find("#status").textContent = error.message; });
}
load();



chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.localSelfPlay) load();
});
