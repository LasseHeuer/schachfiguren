import { POLICY_SETTINGS, boardPriority, boardProbabilities, boardSpacing, policyValue, preferOldestBranch, reviewPriority, reviewSpacing } from "./self-play-policy.mjs";
import { selfPlaySettings, chooseSelfPlayTurn, nextTaskSlot, replacementDelay, reviewBudget } from "./self-play.mjs";

// A miniature scheduling fixture. Only the structure and age of decisions
// matter here. It contains neither saved games nor real engine evaluations.
export function exampleTurns(key, percent, values) {
  const settings = selfPlaySettings({ ...values, reviewPercent: key === "reviewPercent" ? percent : 0 });
  const games = [1, 2].map(id => ({
    id, turns: 22, lastStep: 42 + id,
    nodes: Array.from({ length: 23 }, (_, i) => ({
      parent: i ? i - 1 : null, reviews: 0, lastStep: i < 22 ? i * 2 + id : -1, lastAt: 0
    }))
  }));
  const state = { games, step: 44 + settings.reviewMoves, reviewProgress: 0, settings };
  const turns = [];
  let progress = 0;
  while (turns.length < 20) {
    const { gameId, nodeId } = chooseSelfPlayTurn(state, 0, () => undefined, () => .5);
    const game = games[gameId - 1];
    const node = game.nodes[nodeId];
    const review = nodeId < game.nodes.length - 1;
    turns.push({ gameId, review });
    game.lastStep = node.lastStep = ++state.step;
    game.turns++;
    if (review) node.reviews++;
    else game.nodes.push({ parent: nodeId, reviews: 0, lastStep: -1 });
    state.active = { gameId, nodeId };
    state.reviewProgress = reviewBudget(state.reviewProgress, state.settings.reviewPercent, review);
    if (key === "taskPercent" && turns.length < 20) {
      const slot = nextTaskSlot(progress, percent);
      progress = slot.progress;
      if (slot.due) turns.push({ task: true });
    }
  }
  return turns;
}

const moves = n => n === 1 ? "1 Zug" : n + " Züge";
// Scores are computed for fixed positions. They do not sample the user's
// collection or draw random numbers, so the comparison stays stable on drag.
function exampleScores(key, settings) {
  if (key === "mistakeWeight" || key === "tacticalWeight") {
    const cases = [
      { name: "Fehler", difficulty: .65, children: 1, capture: false, due: 1 },
      { name: "Abzweig", difficulty: .1, children: 3, capture: true, due: 1.5 },
      { name: "Überfällig", difficulty: .05, children: 1, capture: false, due: 8 }
    ];
    return cases.map(item => ({ name: item.name, value: reviewPriority(settings, { ...item, reviews: 0, score: 20 }) }));
  }
  const cases = [
    { name: "Selten", turns: 2, depth: 2, age: 8 },
    { name: "Mittelspiel", turns: 24, depth: 24, age: 10 },
    { name: key === "exploration" ? "Lange Linie" : "Endspiel", turns: 52, depth: 52, age: 6, endgame: key !== "exploration" }
  ];
  const scores = cases.map(item => boardPriority(settings, { ...item, step: 600, color: 0 }));
  const values = key === "temperature" ? boardProbabilities(scores, settings.temperature).map(p => p * 100) : scores;
  return cases.map(({ name }, i) => ({ name, value: values[i] }));
}

const scoringHelp = {
  exploration: "Wenig gespielte Partien erhalten einen Bonus. Grün zeigt den höchsten Punktwert.",
  endgameWeight: "Ab 20 geschlagenen Figuren gibt es einen Bonus. Grün zeigt den höchsten Punktwert.",
  temperature: "Mehr Streuung gibt auch schwächer gewichteten Partien eine Chance. Die Zahlen zeigen die Auswahlwahrscheinlichkeit.",
  mistakeWeight: "Größere Fehler laut Engine geben mehr Punkte. Grün zeigt die bevorzugte Wiederholung.",
  tacticalWeight: "Schlagzüge und mehrere Fortsetzungen geben mehr Punkte. Grün zeigt die bevorzugte Wiederholung."
};

const scoringOff = {
  exploration: "Kein Bonus für selten gespielte Partien. Wartezeit und Spielfortschritt zählen weiter.",
  endgameWeight: "Kein Bonus für Endspiele. Die Länge der Partie zählt weiterhin.",
  temperature: "Ohne Streuung gewinnt die höchste Punktzahl. Wiederholungen folgen ihrer eigenen Priorität.",
  mistakeWeight: "Fehler geben keine Zusatzpunkte. Die Zugqualität beeinflusst weiterhin die Wiederholungsabstände.",
  tacticalWeight: "Schlagzüge und Abzweige geben keine Zusatzpunkte für die Wiederholung."
};

function policyExample(key, settings, counts, original) {
  const value = settings[key];
  if (scoringHelp[key]) {
    const ranking = exampleScores(key, settings);
    const previous = exampleScores(key, { ...settings, [key]: original });
    ranking.forEach((item, i) => { item.before = previous[i].value; });
    const text = value ? scoringHelp[key] : scoringOff[key];
    return { ranking, percent: key === "temperature", text };
  }
  if (key === "oldestBranchPercent") {
    const branches = Array.from({ length: 20 }, (_, i) => preferOldestBranch(i, value));
    const count = branches.filter(Boolean).length;
    return { branches, text: `Bei ${count} von 20 Zügen mit mehreren offenen Ästen hat der am längsten wartende Ast Vorrang. Sonst zählt die Tiefe.` };
  }
  if (key === "boardGap") {
    const gap = boardSpacing(settings, Math.max(1, counts.active));
    const text = gap === value ? `Vor der Rückkehr zur selben Partie spielst du möglichst ${moves(value)} auf anderen Brettern.`
      : gap ? `Du möchtest ${moves(value)} Abstand. Bei ${counts.active} Partien sind bis zu ${moves(gap)} als Mindestabstand möglich.`
      : "Mit nur einer spielbaren Partie entfällt der Abstand.";
    return { gap, requested: value, text };
  }
  const minutes = key === "reviewMinutes";
  const intervals = [0, 1].map(difficulty => [0, 1, 2].map(n => {
    const factor = reviewSpacing(settings, n, difficulty);
    return minutes ? Math.round(settings.reviewMinutes * factor * 10) / 10 : Math.ceil(settings.reviewMoves * factor - 1e-9);
  }));
  let text = `Die erste Wiederholung ist nach ${settings.reviewMoves} ${settings.reviewMoves === 1 ? "Zug" : "Zügen"} oder ${settings.reviewMinutes} min möglich. Die Reihen zeigen drei Abstände in ${minutes ? "Minuten" : "Zügen"}.`;
  if (key === "reviewGrowth") {
    text = value === 1 ? "Bei 1× bleiben die Wartezeiten in Zügen und Minuten gleich." :
      "Nach präzisen Zügen wächst der Abstand stärker. Die Reihen zeigen die nächsten drei Wartezeiten in Zügen.";
  }
  return { intervals, base: minutes ? settings.reviewMinutes : settings.reviewMoves, minutes, text };
}

export function trainingExample(key, settings, counts, original = settings[key]) {
  if (POLICY_SETTINGS[key]) return policyExample(key, settings, counts, original);
  const { active, tasks, elapsed } = counts;
  const value = settings[key];
  switch (key) {
    case "reviewPercent": {
      const turns = exampleTurns(key, value, settings);
      const count = turns.filter(turn => turn.review).length;
      const text = value ? count
        ? `Grün markiert ${count === 1 ? "einen Rücksprung" : count + " Rücksprünge"} in 20 Zügen, wenn genug Stellungen fällig sind.`
        : `Bei genügend fälligen Stellungen kommt der erste Rücksprung nach ${Math.ceil(100 / value) - 1} Zügen.`
        : "Du spielst offene Linien weiter. Automatische Rücksprünge sind aus.";
      return { turns, text };
    }
    case "taskPercent": {
      const turns = exampleTurns(key, value, settings);
      const count = turns.filter(turn => turn.task).length;
      const effect = count ? `Grün markiert ${count === 1 ? "eine Aufgabe" : count + " Aufgaben"} in 20 Schritten.` :
        value ? `Bis zur ersten Aufgabe spielst du ${moves(Math.ceil((100 - value) / value))}.` : "Es erscheinen nur Schachzüge.";
      return { turns, text: effect + (value && !tasks ? " Dein Fundus enthält noch keine Aufgaben." : "") };
    }
    case "maxGames": {
      const excess = active - value;
      const text = excess > 0 ? `Alle ${active} Partien bleiben. Erst nach ${excess + 1} Abschlüssen ist Platz für Ersatz.`
        : `${active} von ${value} Plätzen belegt. ` + (settings.newGameEvery
          ? "Neue Partien ersetzen nur abgeschlossene Spiele." : "Automatischer Ersatz ist aus.");
      return { active, limit: value, text };
    }
    case "newGameEvery": {
      const delay = replacementDelay(settings, Math.max(0, active - 1), elapsed + 1);
      const text = !value ? "Beendete Partien bleiben im Archiv. Es kommt kein Ersatz dazu."
        : delay === null ? "Nach dem nächsten Abschluss blockiert das Partielimit noch den Ersatz."
        : !delay ? "Endet die nächste Partie jetzt, ist sofort Platz für Ersatz."
        : `Endet eine Partie im nächsten Zug, ${delay === 1 ? "bleibt noch 1 Zug" : "bleiben noch " + moves(delay)} bis zum Ersatz.`;
      return { delay, interval: value, text };
    }
    case "sessionMinutes":
      return { minutes: value, text: (settings.sessionTimer ? "" : "Timer aus. ") +
        `Bei aktivem Timer ertönt nach ${value} Minuten ein Signal. Die Partie läuft weiter.` };
  }
}

function drawTree(svg, sample) {
  const elements = document.createDocumentFragment();
  function add(tag, props, tone, index = 0) {
    const el = document.createElementNS(svg.namespaceURI, tag);
    for (const [key, val] of Object.entries(props)) el.setAttribute(key, val);
    el.setAttribute("class", tone);
    el.style.setProperty("--i", index);
    elements.append(el);
    return el;
  }
  const link = (x, y, x2, y2, tone, i) => {
    const m = (x + x2) / 2;
    add("path", { d: `M${x} ${y} C${m} ${y} ${m} ${y2} ${x2} ${y2}`, pathLength: 1 }, tone, i);
  };
  const dot = (cx, cy, tone, i, r = 3.5) => add("circle", { cx, cy, r }, tone, i);
  const label = (x, y, text, tone = "quiet") => { add("text", { x, y }, tone).textContent = text; };
  const fork = (y, i) => link(12, 42, 48, y, "quiet", i);
  const tip = (x, y, i) => {
    dot(x, y, "accent halo", i, 8);
    dot(x, y, "accent", i, 4.5);
  };
  if (sample.ranking) {
    const best = Math.max(...sample.ranking.map(item => item.value));
    const scale = 91 / (sample.percent ? 100 : Math.max(best, ...sample.ranking.map(item => item.before)));
    sample.ranking.forEach(({ name, value, before }, i) => {
      const y = 15 + i * 28;
      const tone = value === best ? "accent" : "normal";
      link(12, 42, 34, y, "quiet", i);
      dot(34, y, tone, i * 2);
      label(80, y + 4, name, tone);
      add("rect", { x: 122, y: y - 3, width: 91, height: 6, rx: 3 }, "track");
      add("rect", { x: 122, y: y - 3, width: value * scale, height: 6, rx: 3 }, tone, 2 * i);
      const oldX = 122 + before * scale;
      add("line", { x1: oldX, x2: oldX, y1: y - 6, y2: y + 6 }, "prior");
      label(240, y + 4, sample.percent ? Math.round(value) + " %" : value.toFixed(1).replace(".", ","), tone);
    });
  } else if (sample.branches) {
    for (const y of [23, 63]) {
      fork(y, 0);
      link(48, y, 250, y, "quiet", 0);
    }
    label(67, 12, "Tiefster Ast");
    label(69, 82, "Ältester Ast", "accent");
    sample.branches.forEach((oldest, i) => dot(52 + i * 10, oldest ? 63 : 23, oldest ? "accent" : "normal", i));
  } else if (sample.requested) {
    const end = 38 + 17 * sample.gap;
    link(12, 42, 250, 42, "quiet", 0);
    for (let i = 1; i <= 12; i++) {
      const tone = i <= sample.gap ? "normal" : i <= sample.requested ? "warning" : "track";
      dot(15 + i * 17, 42, tone, i);
    }
    link(end - 17, 42, end, 19, "accent", sample.gap + 1);
    tip(end, 19, sample.gap + 2);
    label(130, 73, sample.gap ? moves(sample.gap) + " Abstand" : "Direkt weiter", "accent");
  } else if (sample.intervals) {
    const scale = Math.sqrt(sample.base / (sample.minutes ? 180 : 60));
    sample.intervals.forEach((intervals, row) => {
      const y = 21 + row * 42;
      const tone = row ? "accent" : "normal";
      link(12, 42, 32, y, "quiet", row);
      label(59, y + 4, row ? "Fehler" : "Präzise", tone);
      let x = 89;
      dot(x, y, tone, 0);
      intervals.forEach((interval, i) => {
        const to = x + 29 + 10 * scale + 8 * Math.sqrt(interval / sample.base);
        link(x, y, to, y, tone, i * 4);
        dot(to, y, tone, i * 4 + 2);
        label((x + to) / 2, y + (row ? 17 : -8), interval.toLocaleString("de-DE"), tone);
        x = to;
      });
    });
  } else if (sample.turns) {
    const x = [0, 40, 40];
    fork(23, 0);
    fork(61, 0);
    const step = 196 / Math.max(...[1, 2].map(id => sample.turns.filter(t => t.gameId === id).length));
    let lane = 1;
    sample.turns.forEach(({ gameId, review, task }, i) => {
      lane = gameId ?? lane;
      const y = lane === 1 ? 23 : 61;
      if (task || review) {
        const top = task ? 42 : lane === 1 ? 6 : 78;
        const end = x[lane] + step * (task && lane === 2 ? .2 : .5);
        link(x[lane], y, end, top, "accent", i);
        if (task) add("rect", { x: end - 4, y: top - 4, width: 8, height: 8, rx: 2 }, "accent", i);
        else tip(end, top, i);
        if (task) return;
      }
      link(x[lane], y, x[lane] + step, y, "quiet", i);
      x[lane] += step;
      dot(x[lane], y, review ? "quiet" : "normal", i);
    });
  } else if (sample.limit) {
    const capacity = Math.max(sample.limit, sample.active);
    const count = Math.min(5, capacity);
    const used = Math.min(sample.limit, sample.active);
    const width = 114 * used / capacity;
    for (let i = 0; i < count; i++) {
      const y = 42 + (i - (count - 1) / 2) * 16;
      const slot = Math.ceil((i + 1) * capacity / count);
      const tone = slot > sample.limit ? "warning" : slot > sample.active ? "quiet free" : "normal";
      const end = 62 + width * .65;
      link(12, 42, 58, y, tone, i);
      link(58, y, end, y, tone, i + 2);
      dot(58, y, tone, i + 2);
      dot(end, y, tone, i + 4);
    }
    label(200, 30, sample.active + " aktiv", "normal");
    label(200, 68, "Limit " + sample.limit, "normal");
    add("rect", { x: 143, y: 40, width: 114, height: 6, rx: 3 }, "quiet");
    if (width > 0) add("rect", { x: 143, y: 40, width, height: 6, rx: 3 }, "accent");
    if (sample.active > sample.limit) add("rect", { x: 143 + width, y: 40, width: 114 - width, height: 6, rx: 3 }, "warning");
  } else if (sample.minutes) {
    const end = 43 + 206 * sample.minutes / 60;
    for (const y of [26, 58]) {
      fork(y, 0);
      link(48, y, 250, y, "quiet", 0);
      link(48, y, end, y, "accent", 2);
      for (let i = 1; i <= 6; i++) dot(43 + 206 * i / 6, y, i * 10 <= sample.minutes ? "accent" : "quiet", i);
    }
    link(end, 12, end, 68, "accent", 5);
    label(Math.min(243, end), 81, sample.minutes + " min", "accent");
  } else {
    const end = 100 + Math.sqrt(sample.interval / 500) * 125;
    fork(24, 0);
    fork(60, 0);
    link(48, 24, 250, 24, "quiet", 1);
    for (let i = 0; i < 7; i++) dot(48 + 33 * i, 24, "normal", i);
    dot(48, 60, "warning", 1, 5);
    label(48, 80, sample.interval ? "Start" : "Ende");
    if (sample.interval) {
      link(48, 60, end, 60, "quiet free", 2);
      tip(end, 60, 6);
      link(end, 60, 250, 60, "accent", 8);
      label(end, 80, "Neu", "accent");
      label((end + 48) / 2, 50, "+" + sample.interval);
    } else label(154, 64, "Kein Ersatz", "normal");
  }
  dot(12, 42, "normal", 0, 5);
  svg.replaceChildren(elements);
}

export function previewTraining(input, original, settings, counts) {
  const panel = document.querySelector("#self-play-preview");
  const key = input.name;
  const sample = trainingExample(key, settings, counts, original);
  const unit = key.endsWith("Percent") ? " %" : key === "sessionMinutes" ? " min" : key === "newGameEvery" ? (settings[key] === 1 ? " Zug" : " Züge") : "";
  panel.querySelector("strong").textContent = input.labels[0].querySelector("span").textContent;
  panel.querySelector("b").textContent = POLICY_SETTINGS[key] ?
    policyValue(key, original) + " → " + policyValue(key, settings[key]) : original + " → " + settings[key] + unit;
  panel.querySelector("p").textContent = sample.text;
  const review = ["review", "spacing"].includes(POLICY_SETTINGS[key]?.group);
  const note = review && !settings.reviewPercent ? "Wiederholungen sind aus" :
    sample.ranking ? "Strich zeigt den bisherigen Wert" : settings[key] === original ? "aktueller Wert" : "noch nicht gespeichert";
  panel.querySelector("small").textContent = "Beispiel · " + note;
  drawTree(panel.querySelector("svg"), sample);
  panel.hidden = false;
  positionTrainingPreview(input, panel);
}

export function positionTrainingPreview(input, panel) {
  // The settings may be in the narrow Lichess frame or beside the local
  // fallback board. Keep the entire slider free while the pointer is down.
  const rect = input.labels[0].getBoundingClientRect();
  if (rect.bottom <= 0 || rect.top >= innerHeight || !rect.width) {
    panel.hidden = true;
    return;
  }
  const width = panel.offsetWidth, height = panel.offsetHeight;
  const viewport = document.documentElement.clientWidth;
  const right = rect.right + width + 14 < viewport;
  const left = rect.left > width + 14;
  const x = right ? rect.right + 8 : left ? rect.left - width - 8 : (rect.left + rect.right - width) / 2;
  const above = rect.top > height + 12 || rect.top > innerHeight - rect.bottom;
  const y = left || right ? rect.top - height / 2 : above ? rect.top - height - 8 : rect.bottom + 8;
  panel.style.left = Math.max(4, Math.min(viewport - width - 4, x)) + "px";
  panel.style.top = Math.max(4, Math.min(innerHeight - height - 4, y)) + "px";
}
