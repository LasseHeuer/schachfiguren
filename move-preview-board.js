(globalThis.LichessFigurensetsWhenAllowed ?? (start => start()))(() => {
(() => {
  const files = "abcdefgh";
  const promotionTypes = new Set(["Q", "R", "B", "N"]);
  const knightSteps = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const kingSteps = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const rookSteps = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const bishopSteps = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const allSlides = [...rookSteps, ...bishopSteps];

  const isInside = (row, col) => row >= 0 && row < 8 && col >= 0 && col < 8;
  const opposite = color => color === "w" ? "b" : "w";
  const parseSquare = key => {
    const match = /^([a-h])([1-8])$/.exec(String(key ?? "").toLowerCase());
    return match ? { row: 8 - Number(match[2]), col: match[1].charCodeAt(0) - 97 } : null;
  };
  const squareKey = ({ row, col }) => `${files[col]}${8 - row}`;
  const cloneBoard = board => board.map(rank => [...rank]);

  function parseFen(fen) {
    if (typeof fen !== "string") return null;
    const [placement, turn = "w", castling = "-", ep = "-", halfmove = "0", fullmove = "1"] = fen.trim().split(/\s+/);
    const ranks = placement?.split("/");
    if (ranks?.length !== 8 || !["w", "b"].includes(turn) || !/^(?:-|K?Q?k?q?)$/.test(castling)) return null;

    const board = Array.from({ length: 8 }, () => Array(8).fill(""));
    for (const [row, rank] of ranks.entries()) {
      let col = 0;
      for (const symbol of rank) {
        if (/^[1-8]$/.test(symbol)) col += Number(symbol);
        else if (/^[pnbrqkPNBRQK]$/.test(symbol) && col < 8) {
          board[row][col++] = `${symbol === symbol.toUpperCase() ? "w" : "b"}${symbol.toUpperCase()}`;
        } else return null;
      }
      if (col !== 8) return null;
    }
    const enPassant = ep === "-" ? null : parseSquare(ep);
    if (ep !== "-" && !enPassant) return null;
    const whiteKings = board.flat().filter(piece => piece === "wK").length;
    const blackKings = board.flat().filter(piece => piece === "bK").length;
    if (whiteKings !== 1 || blackKings !== 1) return null;

    return {
      board,
      turn,
      castling: new Set(castling === "-" ? "" : castling),
      enPassant,
      halfmove: Math.max(0, Number.parseInt(halfmove, 10) || 0),
      fullmove: Math.max(1, Number.parseInt(fullmove, 10) || 1)
    };
  }

  function isSquareAttacked(board, target, byColor) {
    const pawnRow = target.row + (byColor === "w" ? 1 : -1);
    for (const col of [target.col - 1, target.col + 1]) {
      if (isInside(pawnRow, col) && board[pawnRow][col] === `${byColor}P`) return true;
    }
    for (const [dr, dc] of knightSteps) {
      const row = target.row + dr;
      const col = target.col + dc;
      if (isInside(row, col) && board[row][col] === `${byColor}N`) return true;
    }
    for (const [dr, dc] of kingSteps) {
      const row = target.row + dr;
      const col = target.col + dc;
      if (isInside(row, col) && board[row][col] === `${byColor}K`) return true;
    }
    for (const [dr, dc] of allSlides) {
      let row = target.row + dr;
      let col = target.col + dc;
      let distance = 1;
      while (isInside(row, col)) {
        const piece = board[row][col];
        if (piece) {
          if (piece[0] === byColor && (piece[1] === "Q"
            || (distance === 1 && piece[1] === "K")
            || (dr === 0 || dc === 0 ? piece[1] === "R" : piece[1] === "B"))) return true;
          break;
        }
        row += dr;
        col += dc;
        distance++;
      }
    }
    return false;
  }

  function findKing(board, color) {
    for (let row = 0; row < 8; row++) {
      const col = board[row].indexOf(`${color}K`);
      if (col !== -1) return { row, col };
    }
    return null;
  }

  function isInCheck(board, color) {
    const king = findKing(board, color);
    return !king || isSquareAttacked(board, king, opposite(color));
  }

  function applyUnchecked(state, from, move, promotion = "Q") {
    const next = { ...state, board: cloneBoard(state.board), castling: new Set(state.castling) };
    const { row: fromRow, col: fromCol } = from;
    const { row: toRow, col: toCol } = move;
    const piece = next.board[fromRow][fromCol];
    const captured = move.special === "en-passant" ? next.board[fromRow][toCol] : next.board[toRow][toCol];
    next.board[fromRow][fromCol] = "";
    if (move.special === "en-passant") next.board[fromRow][toCol] = "";
    if (move.special === "castle-kingside" || move.special === "castle-queenside") {
      const rookFrom = move.special === "castle-kingside" ? 7 : 0;
      const rookTo = move.special === "castle-kingside" ? 5 : 3;
      next.board[fromRow][rookTo] = next.board[fromRow][rookFrom];
      next.board[fromRow][rookFrom] = "";
    }
    const promoted = piece[1] === "P" && (toRow === 0 || toRow === 7)
      ? `${piece[0]}${promotionTypes.has(promotion) ? promotion : "Q"}`
      : piece;
    next.board[toRow][toCol] = promoted;

    if (piece[1] === "K") {
      next.castling.delete(piece[0] === "w" ? "K" : "k");
      next.castling.delete(piece[0] === "w" ? "Q" : "q");
    }
    const clearRookRight = (color, row, col) => {
      if (row !== (color === "w" ? 7 : 0)) return;
      if (col === 0) next.castling.delete(color === "w" ? "Q" : "q");
      if (col === 7) next.castling.delete(color === "w" ? "K" : "k");
    };
    if (piece[1] === "R") clearRookRight(piece[0], fromRow, fromCol);
    if (captured?.[1] === "R") clearRookRight(captured[0], move.special === "en-passant" ? fromRow : toRow, toCol);

    next.enPassant = piece[1] === "P" && Math.abs(toRow - fromRow) === 2
      ? { row: (fromRow + toRow) / 2, col: fromCol }
      : null;
    next.halfmove = piece[1] === "P" || captured ? 0 : state.halfmove + 1;
    next.fullmove = state.fullmove + Number(state.turn === "b");
    next.turn = opposite(state.turn);
    return next;
  }

  function getPseudoMoves(state, from) {
    const { row, col } = from;
    const piece = state.board[row]?.[col];
    if (!piece || piece[0] !== state.turn) return [];
    const color = piece[0];
    const moves = [];
    const add = (targetRow, targetCol, special = null) => {
      if (!isInside(targetRow, targetCol)) return;
      const target = state.board[targetRow][targetCol];
      if (target && (target[0] === color || target[1] === "K")) return;
      moves.push({ row: targetRow, col: targetCol, ...(special ? { special } : {}) });
    };

    if (piece[1] === "P") {
      const direction = color === "w" ? -1 : 1;
      const nextRow = row + direction;
      if (isInside(nextRow, col) && !state.board[nextRow][col]) {
        add(nextRow, col);
        const startRow = color === "w" ? 6 : 1;
        const doubleRow = row + direction * 2;
        if (row === startRow && !state.board[doubleRow][col]) add(doubleRow, col);
      }
      for (const targetCol of [col - 1, col + 1]) {
        if (!isInside(nextRow, targetCol)) continue;
        const target = state.board[nextRow][targetCol];
        if (target && target[0] !== color && target[1] !== "K") add(nextRow, targetCol);
        else if (state.enPassant?.row === nextRow && state.enPassant.col === targetCol
          && state.board[row][targetCol] === `${opposite(color)}P`) add(nextRow, targetCol, "en-passant");
      }
    } else if (piece[1] === "N") {
      for (const [dr, dc] of knightSteps) add(row + dr, col + dc);
    } else if (piece[1] === "K") {
      for (const [dr, dc] of kingSteps) add(row + dr, col + dc);
      const homeRow = color === "w" ? 7 : 0;
      const enemy = opposite(color);
      if (row === homeRow && col === 4 && !isSquareAttacked(state.board, { row, col }, enemy)) {
        const kingRight = color === "w" ? "K" : "k";
        const queenRight = color === "w" ? "Q" : "q";
        if (state.castling.has(kingRight) && state.board[row][7] === `${color}R`
          && !state.board[row][5] && !state.board[row][6]
          && !isSquareAttacked(state.board, { row, col: 5 }, enemy)
          && !isSquareAttacked(state.board, { row, col: 6 }, enemy)) add(row, 6, "castle-kingside");
        if (state.castling.has(queenRight) && state.board[row][0] === `${color}R`
          && !state.board[row][1] && !state.board[row][2] && !state.board[row][3]
          && !isSquareAttacked(state.board, { row, col: 3 }, enemy)
          && !isSquareAttacked(state.board, { row, col: 2 }, enemy)) add(row, 2, "castle-queenside");
      }
    } else {
      const directions = piece[1] === "R" ? rookSteps : piece[1] === "B" ? bishopSteps : allSlides;
      for (const [dr, dc] of directions) {
        let targetRow = row + dr;
        let targetCol = col + dc;
        while (isInside(targetRow, targetCol)) {
          const target = state.board[targetRow][targetCol];
          if (!target) moves.push({ row: targetRow, col: targetCol });
          else {
            if (target[0] !== color && target[1] !== "K") moves.push({ row: targetRow, col: targetCol });
            break;
          }
          targetRow += dr;
          targetCol += dc;
        }
      }
    }
    return moves;
  }

  // A capture changes both attack lines and future destinations. Only merge
  // routes that reach the same square with the same pieces remaining.
  function shortestRoutes(state, from, to, allowThreats = false) {
    const board = cloneBoard(state.board);
    const piece = board[from.row][from.col];
    const enemy = opposite(piece[0]);
    const goal = squareKey(to);
    const startKey = squareKey(from);
    if (goal === startKey) return { distance: 0, edges: [] };
    const target = board[to.row][to.col];
    if (piece[1] === "B" && (from.row + from.col + to.row + to.col) % 2) return { distance: Infinity, edges: [] };
    if (target && (target[0] !== enemy || target[1] === "K")) return { distance: Infinity, edges: [] };
    board[from.row][from.col] = "";
    const position = { turn: piece[0], castling: new Set(), enPassant: null };
    // Dijkstra ordered by (attacked landings, moves). A step either stays
    // in the current risk bucket or enters the next one.
    const start = { ...from, distance: 0, risk: 0, parents: [], board, captures: 0n, key: startKey + ":0" };
    const seen = new Map([[start.key, start]]);
    const buckets = [[[start]]];
    const ancestors = new Set();
    let distance = Infinity;
    for (const byDistance of buckets) {
      for (const layer of byDistance) {
        if (!layer) continue;
        for (const current of layer) {
          if (seen.get(current.key) !== current) continue;
          if (squareKey(current) === goal) {
            distance = current.distance;
            ancestors.add(current);
            continue;
          }
          if (distance !== Infinity) continue;
          const { row, col, board } = current;
          board[row][col] = piece;
          const moves = getPseudoMoves({ ...position, board }, current);
          // Check attacks after vacating the previous square.
          board[row][col] = "";
          for (const move of moves) {
            const capture = board[move.row][move.col];
            const captures = capture
              ? current.captures | (1n << BigInt(8 * move.row + move.col))
              : current.captures;
            const key = squareKey(move) + ":" + captures;
            const previous = seen.get(key);
            const threatened = previous?.threatened ?? isSquareAttacked(board, move, enemy);
            if (threatened && !allowThreats) continue;
            const risk = current.risk + Number(threatened);
            const steps = current.distance + 1;
            if (previous && (previous.risk < risk || (previous.risk === risk && previous.distance <= steps))) {
              if (previous.risk === risk && previous.distance === steps) previous.parents.push(current);
              continue;
            }
            const remaining = capture ? cloneBoard(board) : board;
            if (capture) remaining[move.row][move.col] = "";
            const next = { ...move, key, threatened, risk, distance: steps, parents: [current], board: remaining, captures };
            seen.set(key, next);
            const bucket = buckets[risk] ??= [];
            (bucket[steps] ??= []).push(next);
          }
        }
        // All equally safe, equally short goals have now been collected.
        if (ancestors.size) break;
      }
      if (ancestors.size) break;
    }
    const edges = new Map();
    const steps = new Map();
    const threats = new Map();
    const turns = new Map();
    const point = ({ row, col }) => ({ row, col });
    for (const node of ancestors) {
      if (node.threatened) threats.set(squareKey(node), { row: node.row, col: node.col });
      for (const parent of node.parents) {
        const edge = squareKey(parent) + squareKey(node);
        edges.set(edge, [point(parent), point(node)]);
        // Capture histories can reach the same square on different moves.
        steps.set(edge + ":" + node.distance, { from: point(parent), to: point(node), number: node.distance });
        // Keep actual adjacent moves together even when routes branch or merge.
        for (const previous of parent.parents) {
          const key = squareKey(previous) + squareKey(parent) + squareKey(node);
          turns.set(key, {
            points: [point(previous), point(parent), point(node)],
            first: previous === start, last: node.distance === distance
          });
        }
        ancestors.add(parent);
      }
    }
    return { distance, edges: [...edges.values()], steps: [...steps.values()], turns: [...turns.values()], threats: [...threats.values()] };
  }

  function previewRoutes(state, from, to) {
    return shortestRoutes(state, from, to, true);
  }

  // Lay out all routes together in the preview SVG's 100 × 100 view box.
  function layoutPreviewRoutes(entries, blackOrientation, cornerRadiusPercent = 25) {
    const squares = new Map();
    const segments = [];
    for (const { pieceId, color, to, routes } of entries) {
      function stop(square, number) {
        const key = squareKey(square);
        if (!squares.has(key)) squares.set(key, new Map());
        const visits = squares.get(key);
        const id = pieceId + ":" + number;
        if (!visits.has(id)) {
          const x = (square.col + 0.5) * 12.5;
          const y = (square.row + 0.5) * 12.5;
          visits.set(id, {
            key, pieceId, color, number, square, label: number !== 0 || routes.distance === 0,
            tint: 0, spread: 1,
            x: blackOrientation ? 100 - x : x, y: blackOrientation ? 100 - y : y,
            dx: 0, dy: 0, horizontal: 0, vertical: 0, incoming: [], outgoing: []
          });
        }
        return visits.get(id);
      }
      if (!Number.isFinite(routes.distance) || routes.distance === 0) stop(to, routes.distance);
      for (const step of routes.steps ?? []) {
        const a = stop(step.from, step.number - 1);
        const b = stop(step.to, step.number);
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        const direction = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
        a.outgoing.push(direction);
        b.incoming.push(direction);
        for (const point of [a, b]) {
          point.horizontal += Math.abs(direction.x);
          point.vertical += Math.abs(direction.y);
        }
        segments.push({ a, b, branch: a.outgoing.length - 1 });
      }
    }

    const stops = [];
    for (const visits of squares.values()) {
      const group = [...visits.values()];
      // Split across the direction of travel. Sort by approach so parallel
      // routes keep their lanes when they share several consecutive squares.
      const stack = group.reduce((sum, p) => sum + p.horizontal - p.vertical, 0) > 0;
      const axis = stack ? "y" : "x";
      const approach = p => p.incoming.length
        ? -p.incoming.reduce((sum, d) => sum + d[axis], 0) / p.incoming.length
        : p.outgoing[0]?.[axis] ?? 0;
      group.sort((a, b) => approach(a) - approach(b) || a.pieceId.localeCompare(b.pieceId) || a.number - b.number);
      const columns = Math.ceil(Math.sqrt(group.length));
      const rows = Math.ceil(group.length / columns);
      const spacing = Math.min(5.1, 10.5 / columns);
      group.forEach((point, index) => {
        const row = Math.floor(index / columns);
        const count = Math.min(columns, group.length - row * columns);
        const across = (index % columns - (count - 1) / 2) * spacing;
        const along = (row - (rows - 1) / 2) * spacing;
        point.dx = stack ? along : across;
        point.dy = stack ? across : along;
        point.x += point.dx;
        point.y += point.dy;
        point.radius = point.label ? spacing * 0.45 : 0;
        if (point.label) stops.push(point);
      });
    }

    // Split the available colour range only at forks. Each branch keeps
    // its shade until a merge, where the common route returns to neutral.
    // Work in move order without enumerating every possible combination.
    segments.sort((left, right) => left.b.number - right.b.number);
    for (const segment of segments) {
      const { a, b } = segment;
      const n = a.outgoing.length;
      const spread = a.spread / n;
      segment.tint = a.tint + (2 * segment.branch + 1 - n) * spread;
      if (b.incoming.length === 1) {
        b.tint = segment.tint;
        b.spread = spread;
      }
    }

    // When same-colour pieces meet, prefer opposite shades at shared stops.
    // Invert the whole piece's palette so its segments still match its labels.
    const polarity = new Map();
    const shared = stops.filter(p => squares.get(p.key).size > 1);
    const previousTints = new Map();
    for (const { pieceId, color } of entries) {
      const visits = shared.filter(p => p.pieceId === pieceId);
      const similarity = visits.reduce((sum, p) => sum + p.tint * (previousTints.get(color + p.key) ?? 0), 0);
      const sign = similarity > 0 ? -1 : 1;
      polarity.set(pieceId, sign);
      for (const p of visits) {
        const key = color + p.key;
        previousTints.set(key, (previousTints.get(key) ?? 0) + sign * p.tint);
      }
    }
    for (const p of stops) p.tint *= polarity.get(p.pieceId);

    const bend = Math.max(0, Math.min(100, cornerRadiusPercent)) / 100;
    for (const segment of segments) {
      const { a, b } = segment;
      segment.tint *= polarity.get(b.pieceId);
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const direction = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
      // Ease into a shared lane or a turn, leaving a gap for the numeral.
      function end(point, sign, adjacent) {
        const other = adjacent.length === 1 ? adjacent[0] : direction;
        // Leave the number on its own side before crossing into another lane.
        const weight = bend * 0.5;
        let x = direction.x + (other.x - direction.x) * weight + sign * point.dx * 0.18;
        let y = direction.y + (other.y - direction.y) * weight + sign * point.dy * 0.18;
        const norm = Math.hypot(x, y);
        x = sign * (norm > 0.01 ? x / norm : direction.x);
        y = sign * (norm > 0.01 ? y / norm : direction.y);
        const gap = point.radius * 1.12;
        const reach = gap + Math.min(6, (length - a.radius - b.radius) * 0.32);
        return {
          tip: `${point.x + x * gap} ${point.y + y * gap}`,
          control: `${point.x + x * reach} ${point.y + y * reach}`
        };
      }
      const start = end(a, 1, a.incoming);
      const endPoint = end(b, -1, b.outgoing);
      segment.d = `M ${start.tip} C ${start.control} ${endPoint.control} ${endPoint.tip}`;
    }
    return { segments, stops };
  }

  function getLegalMoves(state, from) {
    const piece = state.board[from?.row]?.[from?.col];
    if (!piece || piece[0] !== state.turn) return [];
    return getPseudoMoves(state, from).filter(move => !isInCheck(applyUnchecked(state, from, move).board, piece[0]));
  }

  function applyMove(state, from, to, promotion = "Q") {
    const target = typeof to === "string" ? parseSquare(to) : to;
    if (!target || !from) return null;
    const move = getLegalMoves(state, from).find(candidate => candidate.row === target.row && candidate.col === target.col);
    if (!move) return null;
    return applyUnchecked(state, from, move, promotion);
  }

  function getPlacement(state) {
    return state.board.map(rank => {
      let empty = 0;
      let output = "";
      for (const piece of rank) {
        if (!piece) empty++;
        else {
          if (empty) output += empty;
          empty = 0;
          output += piece[0] === "w" ? piece[1] : piece[1].toLowerCase();
        }
      }
      return output + (empty || "");
    }).join("/");
  }

  const materialRoles = [
    ["P", "pawn", 1], ["N", "knight", 3], ["B", "bishop", 3], ["R", "rook", 5], ["Q", "queen", 9]
  ];

  function materialDifference(fen) {
    const counts = new Map();
    for (const piece of fen.split(/[ \[]/, 1)[0]) {
      const key = piece.toUpperCase();
      counts.set(key, (counts.get(key) ?? 0) + (piece === key ? 1 : -1));
    }
    const result = { white: [], black: [], score: 0 };
    for (const [key, role, value] of materialRoles) {
      const count = counts.get(key) ?? 0;
      if (!count) continue;
      result[count > 0 ? "white" : "black"].push({ role, count: Math.abs(count) });
      result.score += count * value;
    }
    return result;
  }

  function renderMaterial(top, bottom, fen, blackOrientation) {
    const { white, black, score } = materialDifference(fen);
    for (const [element, isWhite] of [[top, blackOrientation], [bottom, !blackOrientation]]) {
      const fragment = document.createDocumentFragment();
      for (const { role, count } of isWhite ? white : black) {
        const group = document.createElement("div");
        for (let index = 0; index < count; index++) {
          const piece = document.createElement("mpiece");
          piece.className = role;
          group.append(piece);
        }
        fragment.append(group);
      }
      const advantage = isWhite ? score : -score;
      if (advantage > 0) {
        const label = document.createElement("score");
        label.textContent = "+" + advantage;
        fragment.append(label);
      }
      element.replaceChildren(fragment);
    }
  }

  globalThis.LichessMovePreviewBoard = {
    materialDifference,
    renderMaterial,
    parseFen,
    parseSquare,
    squareKey,
    shortestRoutes,
    previewRoutes,
    layoutPreviewRoutes,
    getLegalMoves,
    applyMove,
    getPlacement,
    isSquareAttacked
  };
})();
});
