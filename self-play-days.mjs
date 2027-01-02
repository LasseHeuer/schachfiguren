export function playedMoves(game) {
  if (game.played) return game.played;

  const older = [];
  const children = new Uint32Array(game.nodes.length);
  for (const node of game.nodes) if (node.parent !== null) children[node.parent]++;
  for (const [nodeId, node] of game.nodes.entries()) {
    if (!nodeId) continue;
    const parent = game.nodes[node.parent];
    if (parent.reviews || children[node.parent] !== 1) continue;
    if (Number.isFinite(parent.lastAt)) older.push({ nodeId, at: parent.lastAt });
  }
  return older;
}

const mean = moves => moves.length ? moves.reduce((sum, move) => sum + move.accuracy, 0) / moves.length : undefined;

export function dailyAccuracy(records) {
  const days = new Map();
  for (const record of records) {
    for (const move of record.moves ?? []) {
      const date = new Date(move.at).setHours(0, 0, 0, 0);
      if (!days.has(date)) days.set(date, { date, key: String(date), moves: [] });
      days.get(date).moves.push({ ...move, gameId: record.id });
    }
  }
  return [...days.values()].sort((a, b) => a.date - b.date).map(day => {
    day.moves.sort((a, b) => a.at - b.at);
    day.accuracy = mean(day.moves);
    for (const color of ["white", "black"]) {
      const moves = day.moves.filter(move => move.color === color);
      const phases = {};
      for (const phase of ["opening", "middlegame", "endgame"]) {
        phases[phase] = mean(moves.filter(move => move.phase === phase));
      }
      day[color] = { accuracy: mean(moves), phases };
    }
    return day;
  });
}
