import { squareName } from "./maia-chess.mjs";

// Lc0 indexes ray and knight moves in source/destination square order,
// followed by the three explicit promotion roles. Knight uses the base index.
const policy = new Map();
for (let from = 0; from < 64; from++) {
  for (let to = 0; to < 64; to++) {
    if (from === to) continue;
    const dx = Math.abs((from & 7) - (to & 7));
    const dy = Math.abs((from >> 3) - (to >> 3));
    if (!dx || !dy || dx === dy || dx * dy === 2) {
      policy.set(squareName(from) + squareName(to), policy.size);
    }
  }
}
for (let from = 48; from < 56; from++) {
  for (let to = Math.max(56, from + 7); to <= Math.min(63, from + 9); to++) {
    for (const role of "qrb") policy.set(squareName(from) + squareName(to) + role, policy.size);
  }
}

export function lc0Orientation(position, frc) {
  const orient = position.turn === "black" ? square => square ^ 56 : square => square;
  if (!frc || position.castles.castlingRights.nonEmpty()) return orient;

  // T71.4 uses the canonical input format from the original Lc0 weights.
  const king = orient(position.board.kingOf(position.turn));
  let mask = (king & 7) < 4 ? 7 : 0;
  if (position.board.pawn.nonEmpty()) return square => orient(square) ^ mask;
  if (king >= 32) mask ^= 56;
  const transform = square => orient(square) ^ mask;
  const transpose = square => 63 - ((square & 7) * 8 + (square >> 3));
  const canonicalKing = king ^ mask;
  if (canonicalKing !== transpose(canonicalKing)) {
    return canonicalKing > transpose(canonicalKing) ? square => transpose(transform(square)) : transform;
  }
  const board = position.board;
  for (const pieces of [board.occupied, board[position.turn], board.king, board.queen, board.rook, board.knight, board.bishop]) {
    let before = 0n;
    let after = 0n;
    for (const square of pieces) {
      const current = transform(square);
      before |= 1n << BigInt(current);
      after |= 1n << BigInt(transpose(current));
    }
    if (before !== after) return before > after ? square => transpose(transform(square)) : transform;
  }
  return transform;
}

export function lc0MoveIndex(move, black, orient = square => square ^ (black ? 56 : 0)) {
  const suffix = { queen: "q", rook: "r", bishop: "b" }[move.promotion] ?? "";
  return policy.get(squareName(orient(move.from)) + squareName(orient(move.to)) + suffix);
}

export function encodeLc0(position, history, frc, orient = lc0Orientation(position, frc)) {
  const planes = new Float32Array(112 * 64);
  const black = position.turn === "black";
  const roles = ["pawn", "knight", "bishop", "rook", "queen", "king"];
  const colors = [position.turn, black ? "white" : "black"];
  const fill = (plane, value = 1) => planes.fill(value, plane * 64, (plane + 1) * 64);
  const recent = history.slice(-8).reverse();
  for (const [index, entry] of recent.entries()) {
    if (frc && index && (!entry.position.castles.castlingRights.equals(position.castles.castlingRights)
      || entry.position.epSquare !== undefined)) break;
    colors.forEach((color, side) => roles.forEach((role, channel) => {
      for (const square of entry.position.board.pieces(color, role)) {
        planes[(index * 13 + side * 6 + channel) * 64 + orient(square)] = 1;
      }
    }));
    if (entry.repeated) fill(index * 13 + 12);
    if (frc && entry.position.halfmoves === 0) break;
  }
  colors.forEach((color, side) => ["a", "h"].forEach((direction, index) => {
    const rook = position.castles.rook[color][direction];
    if (rook === undefined) return;
    if (frc) planes[(104 + index) * 64 + orient(rook)] = 1;
    else fill(104 + side * 2 + index);
  }));
  if (frc && position.epSquare !== undefined) {
    const epFile = position.epSquare & 7;
    planes[108 * 64 + orient(epFile + (black ? 0 : 56))] = 1;
  } else if (!frc && black) fill(108);
  fill(109, position.halfmoves);
  fill(111);
  return planes;
}
