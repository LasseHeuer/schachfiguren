import { parseUci, makeUci } from "chessops/util";
import { parseFen, makeFen } from "chessops/fen";
import { Chess } from "chessops/chess";
import { makeSanAndPlay } from "chessops/san";
import { scalachessCharPair } from "chessops/compat";
import { gameDivision, gamePhase } from "./bot-analysis-phases.mjs";

const factor = 0.00368208;
const win = cp => 100 / (1 + Math.exp(-factor * cp));
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));

export function modelEval(node, value) {
  if (!Number.isFinite(value)) throw new Error("Das Netz liefert keine Stellungsbewertung.");
  const odds = clamp((1 + value) / 2, 0.025, 0.975);
  const cp = Math.round(Math.log(odds / (1 - odds)) / factor);
  return { cp: node.ply % 2 ? -cp : cp };
}

function variation(parent, moves, positionFromFen) {
  const pos = positionFromFen(parent.fen);
  let first;
  let previous;
  for (const [index, uci] of moves.slice(0, 12).entries()) {
    const move = parseUci(uci);
    if (!move || !pos.isLegal(move)) break;
    const san = makeSanAndPlay(pos, move);
    const node = {
      id: scalachessCharPair(move), ply: parent.ply + index + 1,
      san, uci: makeUci(move), fen: makeFen(pos.toSetup()), comp: true, children: [],
    };
    if (previous) previous.children.push(node);
    else first = node;
    previous = node;
  }
  return first;
}

export function makeReview(nodes, evaluations, name, modelBased, id, options = {}) {
  const division = options.division ?? gameDivision(nodes);
  const positionFromFen = options.positionFromFen ?? (fen => Chess.fromSetup(parseFen(fen).unwrap()).unwrap());
  const tree = nodes.map(({ id, ply, fen, san, uci }, index) => {
    const { cp, mate } = evaluations[index];
    return { id, ply, fen, san, uci, eval: { cp, mate }, children: [] };
  });
  const summaries = { white: [], black: [] };
  const labels = [
    { id: 6, name: "Ungenauigkeit", symbol: "?!" },
    { id: 2, name: "Fehler", symbol: "?" },
    { id: 4, name: "Patzer", symbol: "??" },
  ];
  const score = ({ cp, mate }) => clamp(cp === undefined ? Math.sign(mate || 0) * 1000 : cp - (options.baseline ?? 0), -1000, 1000);
  tree.slice(1).forEach((node, index) => {
    const previous = tree[index];
    previous.children.push(node);
    const sign = node.ply % 2 ? 1 : -1;
    const before = score(previous.eval) * sign;
    const after = score(node.eval) * sign;
    const loss = Math.max(0, win(before) - win(after));
    const moves = evaluations[index].pvs?.[0]?.moves ?? [];
    const judgment = loss >= 30 ? 2 : loss >= 20 ? 1 : loss >= 10 ? 0 : -1;
    if (judgment >= 0 && (modelBased || (moves.length && moves[0] !== node.uci))) {
      node.glyphs = [{ ...labels[judgment], comp: true }];
      const line = variation(previous, moves, positionFromFen);
      if (line && line.id !== node.id) {
        node.eval.best = line.uci;
        previous.children.push(line);
      }
    }
    summaries[sign === 1 ? "white" : "black"].push({
      accuracy: loss === 0 ? 100 : clamp(103.1668100711649 * Math.exp(-0.04354415386753951 * loss) - 2.166924740191411, 0, 100),
      cpLoss: Math.max(0, before - after), glyph: node.glyphs?.[0]?.id,
      index: index + 1, phase: gamePhase(node.ply, division),
    });
  });
  const winPercents = tree.map(node => win(score(node.eval)));
  function accuracy(values, start = 1, end = tree.length - 1) {
    if (!values.length) return undefined;
    const positions = winPercents.slice(start - 1, end + 1);
    const size = Math.min(positions.length, clamp(Math.floor((positions.length - 1) / 10), 2, 8));
    let sum = 0;
    let weights = 0;
    for (const entry of values) {
      const offset = clamp(entry.index - start - size + 2, 0, positions.length - size);
      const window = positions.slice(offset, offset + size);
      const mean = window.reduce((acc, value) => acc + value, 0) / window.length;
      const weight = clamp(Math.sqrt(window.reduce((acc, value) => acc + (value - mean) ** 2, 0) / window.length), 0.5, 12);
      sum += entry.accuracy * weight;
      weights += weight;
    }
    const harmonic = values.some(item => item.accuracy === 0) ? 0 :
      values.length / values.reduce((acc, item) => acc + 1 / item.accuracy, 0);
    return Math.round((sum / weights + harmonic) / 2);
  }
  function summary(values) {
    const phases = {};
    for (const phase of options.division ? [] : ["opening", "middlegame", "endgame"]) {
      const phaseMoves = values.filter(entry => entry.phase === phase);
      if (!phaseMoves.length) continue;
      const first = tree.findIndex((node, index) => index > 0 && gamePhase(node.ply, division) === phase);
      const last = tree.findLastIndex(node => gamePhase(node.ply, division) === phase);
      const value = accuracy(phaseMoves, first, last);
      if (value !== undefined) phases[phase] = value;
    }
    return {
      acpl: Math.round(values.reduce((sum, entry) => sum + entry.cpLoss, 0) / (values.length || 1)),
      accuracy: accuracy(values),
      ...(options.includeMoves && { moves: values }),
      phases,
      inaccuracy: values.filter(item => item.glyph === 6).length,
      mistake: values.filter(item => item.glyph === 2).length,
      blunder: values.filter(item => item.glyph === 4).length,
    };
  }
  return {
    tree: tree[0],
    division,
    analysis: {
      id, white: summary(summaries.white), black: summary(summaries.black),
      partial: false, engine: { version: name, nodesPerMove: modelBased ? undefined : 300000 },
    },
  };
}

export function clearReview(ctrl) {
  ctrl.tree.walkUntilTrue(node => {
    delete node.eval;
    if (node.glyphs) node.glyphs = node.glyphs.filter(glyph => !glyph.comp);
    return false;
  });
  delete ctrl.data.analysis;
}
