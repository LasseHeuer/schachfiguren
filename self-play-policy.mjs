// The same weights drive the real rotation and the examples in the settings.
// Keep separate keys for the old, inactive interval settings in version 1 saves.
export const POLICY_SETTINGS = {
  exploration: { group: "selection", label: "Seltene Partien", min: 0, max: 3, step: 0.1, initial: 1, unit: "×" },
  endgameWeight: { group: "selection", label: "Endspiele", min: 0, max: 3, step: 0.1, initial: 1, unit: "×" },
  temperature: { group: "selection", label: "Streuung", min: 0, max: 8, step: 0.2, initial: 0, unit: "" },
  boardGap: { group: "rotation", label: "Partieabstand", min: 1, max: 12, step: 1, initial: 5, unit: " Züge" },
  oldestBranchPercent: { group: "rotation", label: "Ältester Ast", min: 0, max: 100, step: 5, initial: 25, unit: " %" },
  mistakeWeight: { group: "review", label: "Eigene Fehler", min: 0, max: 3, step: 0.1, initial: 1, unit: "×" },
  tacticalWeight: { group: "review", label: "Abzweige & Schlagzüge", min: 0, max: 4, step: 0.1, initial: 1, unit: "×" },
  reviewMoves: { group: "spacing", label: "Nach Zügen", min: 1, max: 60, step: 1, initial: 8, unit: " Züge" },
  reviewMinutes: { group: "spacing", label: "Oder nach Zeit", min: 1, max: 180, step: 1, initial: 15, unit: " min" },
  reviewGrowth: { group: "spacing", label: "Abstand vergrößern", min: 1, max: 3, step: 0.1, initial: 2, unit: "×" }
};

export function policyValue(key, value) {
  const { unit } = POLICY_SETTINGS[key];
  if (key === "temperature" && !value) return "Aus";
  return value.toLocaleString("de-DE") + (unit === " Züge" && value === 1 ? " Zug" : unit);
}

export function preferOldestBranch(turns, percent) {
  return (turns % 100) * percent % 100 + percent >= 100;
}

export function boardSpacing(settings, count) {
  return Math.min(settings.boardGap, count - 1);
}

export function boardPriority(settings, { age, step, turns, depth, endgame, color }) {
  // A visit bonus for underplayed games, plus unbounded waiting time so
  // even a quiet opening eventually outranks a busy endgame.
  const exploration = settings.exploration * 4 * Math.sqrt(Math.log(step + 2) / (1 + turns));
  const progress = Math.min(depth, 80) / 8 + (endgame ? settings.endgameWeight * 8 : 0);
  return age + exploration + progress + color;
}

// Softmax over the eligible boards only. Subtract the maximum before
// exponentiation, since a long-running collection can have very large ages.
export function boardProbabilities(scores, temperature) {
  const best = Math.max(...scores);
  if (!temperature) {
    const first = scores.indexOf(best);
    return scores.map((_, i) => Number(i === first));
  }
  const weights = scores.map(score => Math.exp((score - best) / temperature));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return weights.map(weight => weight / total);
}

export function reviewSpacing(settings, reviews, difficulty) {
  const growth = 1 + (settings.reviewGrowth - 1) * (1 - 0.75 * difficulty);
  return Math.min(32, growth ** reviews);
}

export function reviewPriority(settings, { difficulty, children, capture, due, reviews, score }) {
  const decision = Math.min(2, children - 1) + Number(capture);
  return difficulty * 8 * settings.mistakeWeight + decision * settings.tacticalWeight +
    Math.min(3, Math.log2(due)) + 2 / (1 + reviews) + Math.min(score, 40) / 40;
}
