import { Chess, castlingSide } from "chessops/chess";
import { makeFen, parseFen } from "chessops/fen";
import { kingCastlesTo, makeSquare, makeUci, parseSquare, squareFile, squareRank } from "chessops/util";

const PIECE_CHANNELS = { pawn: 0, knight: 1, bishop: 2, rook: 3, queen: 4, king: 5 };
const PROMOTION_CHANNELS = { queen: 0, rook: 1, bishop: 2, knight: 3 };
const PROMOTION_ROLES = Object.keys(PROMOTION_CHANNELS);
export const DEFAULT_MAIA_STYLE = Object.freeze({ aggression: 50, defense: 50, sacrifice: 50, risk: 50, exchanges: 50 });
const MATERIAL_VALUES = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };

export function normalizeMaiaStyle(value = {}) {
  return Object.fromEntries(Object.keys(DEFAULT_MAIA_STYLE).map((key) => {
    const setting = Number(value?.[key]);
    return [key, Number.isFinite(setting) ? Math.round(Math.max(0, Math.min(100, setting))) : DEFAULT_MAIA_STYLE[key]];
  }));
}

export function estimateMaiaElo(elo, style) {
  const deviation = Object.values(normalizeMaiaStyle(style)).reduce((sum, value) => sum + Math.abs(value - 50), 0);
  return Math.max(600, Math.round(elo - deviation / 2));
}

export function positionFromFen(value) {
  const parsed = parseFen(value);
  if (parsed.isErr) throw parsed.error;
  const position = Chess.fromSetup(parsed.value);
  if (position.isErr) throw position.error;
  return position.value;
}

export function positionToFen(position) {
  return makeFen(position.toSetup());
}

export function getLegalMoves(position) {
  const legal = [];
  const context = position.ctx();
  for (const [from, destinations] of position.allDests(context)) {
    const piece = position.board.get(from);
    if (!piece) continue;
    for (const to of destinations) {
      if (piece.role === "pawn" && (squareRank(to) === 0 || squareRank(to) === 7)) {
        for (const promotion of PROMOTION_ROLES) {
          const move = { from, to, promotion };
          if (position.isLegal(move, context)) legal.push(move);
        }
      } else {
        const move = { from, to };
        if (position.isLegal(move, context)) legal.push(move);
      }
    }
  }
  return legal;
}

export function movePolicyIndex(position, move) {
  const side = castlingSide(position, move);
  const destination = side ? kingCastlesTo(position.turn, side) : move.to;
  let fromRank = squareRank(move.from);
  let toRank = squareRank(destination);
  if (position.turn === "black") {
    fromRank = 7 - fromRank;
    toRank = 7 - toRank;
  }
  const fromFile = squareFile(move.from);
  const toFile = squareFile(destination);
  if (move.promotion) {
    return 4096 + 4 * (8 * fromFile + toFile) + PROMOTION_CHANNELS[move.promotion];
  }
  return 64 * (8 * fromRank + fromFile) + 8 * toRank + toFile;
}

export function encodeMaiaBoard(position) {
  const tokens = new Float32Array(64 * 12);
  const blackToMove = position.turn === "black";
  for (const [square, piece] of position.board) {
    const rank = blackToMove ? 7 - squareRank(square) : squareRank(square);
    const modelSquare = rank * 8 + squareFile(square);
    const colorChannel = piece.color === position.turn ? 0 : 6;
    tokens[modelSquare * 12 + colorChannel + PIECE_CHANNELS[piece.role]] = 1;
  }
  return tokens;
}

function tacticalSummary(position, color) {
  const opponent = color === "white" ? "black" : "white";
  let attackedOpponentMaterial = 0;
  let exposedOwnMaterial = 0;
  for (const [square, piece] of position.board) {
    if (piece.role === "king") continue;
    const attackers = position.kingAttackers(square, piece.color === color ? opponent : color, position.board.occupied).size();
    if (!attackers) continue;
    const defenders = position.kingAttackers(square, piece.color, position.board.occupied).size();
    if (attackers <= defenders) continue;
    const value = MATERIAL_VALUES[piece.role] * Math.min(2, attackers - defenders);
    if (piece.color === color) exposedOwnMaterial += value;
    else attackedOpponentMaterial += value;
  }
  return { attackedOpponentMaterial, exposedOwnMaterial, givesCheck: position.isCheck() };
}

function styleAdjustment(before, after, captureValue, style) {
  const pressureGain = Math.max(-1, Math.min(1, (after.attackedOpponentMaterial - before.attackedOpponentMaterial) / 9));
  const exposureChange = (after.exposedOwnMaterial - before.exposedOwnMaterial) / 9;
  const safetyGain = Math.max(-1, Math.min(1, -exposureChange));
  const aggression = (style.aggression - 50) / 50;
  const defense = (style.defense - 50) / 50;
  const sacrifice = (style.sacrifice - 50) / 50;
  const exchanges = (style.exchanges - 50) / 50;
  const newExposure = Math.max(0, Math.min(1, exposureChange));
  const initiative = Math.max(0, Math.min(1, pressureGain + (after.givesCheck ? 0.75 : 0)));

  let adjustment = aggression * ((after.givesCheck ? 0.9 : 0) + pressureGain * 0.7);
  adjustment += defense * safetyGain * 1.1;
  adjustment -= Math.max(0, -sacrifice) * newExposure * 1.1;
  adjustment += Math.max(0, sacrifice) * newExposure * initiative * 0.8;
  if (captureValue) adjustment += exchanges * Math.min(1, captureValue / 9) * 0.7;
  return adjustment;
}

export function chooseMaiaMove(position, logits, random = Math.random, style = DEFAULT_MAIA_STYLE) {
  const moves = getLegalMoves(position);
  if (!moves.length) return null;
  if (!logits || logits.length < 4352) throw new RangeError("Maia returned an invalid move policy");

  const settings = normalizeMaiaStyle(style);
  const usesTacticalScoring = settings.aggression !== 50 || settings.defense !== 50 || settings.sacrifice !== 50;
  const before = usesTacticalScoring ? tacticalSummary(position, position.turn) : null;
  const scores = moves.map((move) => {
    const score = Number(logits[movePolicyIndex(position, move)]);
    if (Object.values(settings).every((value) => value === 50)) return score;

    const enPassantSquare = position.turn === "white" ? move.to - 8 : move.to + 8;
    const target = position.board.get(move.to);
    const captured = target?.color !== position.turn ? target : (position.epSquare === move.to ? position.board.get(enPassantSquare) : undefined);
    const captureValue = captured ? MATERIAL_VALUES[captured.role] : 0;
    if (!usesTacticalScoring) return score + (settings.exchanges - 50) / 50 * Math.min(1, captureValue / 9) * 0.7;
    const afterPosition = position.clone();
    afterPosition.play(move);
    const after = tacticalSummary(afterPosition, position.turn);
    return score + styleAdjustment(before, after, captureValue, settings);
  });
  const max = Math.max(...scores);
  const temperature = 0.65 + settings.risk / 100 * 0.7;
  const weights = scores.map((score) => Math.exp((score - max) / temperature));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let threshold = Math.max(0, Math.min(0.999999, random())) * total;
  for (let index = 0; index < moves.length; index += 1) {
    threshold -= weights[index];
    if (threshold <= 0) return moves[index];
  }
  return moves[moves.length - 1];
}

export function moveToUci(move) {
  return makeUci(move);
}

export function parseUciMove(value) {
  const from = parseSquare(value.slice(0, 2));
  const to = parseSquare(value.slice(2, 4));
  if (from === undefined || to === undefined) return null;
  const promotion = value[4] ? { q: "queen", r: "rook", b: "bishop", n: "knight" }[value[4]] : undefined;
  return { from, to, ...(promotion ? { promotion } : {}) };
}

export function moveDestination(position, move) {
  const side = castlingSide(position, move);
  return side ? kingCastlesTo(position.turn, side) : move.to;
}

export function boardMoveDestination(position, move, variant) {
  const destination = moveDestination(position, move);
  return variant === "chess960" && destination === move.from ? move.to : destination;
}

export function capturedPiece(position, move) {
  const target = position.board.get(move.to);
  if (target) return target;
  if (position.epSquare !== move.to) return undefined;
  return position.board.get(move.to + (position.turn === "white" ? -8 : 8));
}

export function squareName(square) {
  return makeSquare(square);
}

export function createChess960Fen(index = Math.floor(Math.random() * 960)) {
  let seed = Math.max(0, Math.min(959, Math.trunc(Number(index) || 0)));
  const backRank = Array(8).fill("");
  backRank[(seed % 4) * 2 + 1] = "b";
  seed = Math.floor(seed / 4);
  backRank[(seed % 4) * 2] = "b";
  seed = Math.floor(seed / 4);

  const emptyFiles = () => backRank.flatMap((piece, file) => piece ? [] : [file]);
  const queenFiles = emptyFiles();
  backRank[queenFiles[seed % 6]] = "q";
  seed = Math.floor(seed / 6);

  const knightFiles = emptyFiles();
  const pairs = [];
  for (let first = 0; first < knightFiles.length; first += 1) {
    for (let second = first + 1; second < knightFiles.length; second += 1) {
      pairs.push([knightFiles[first], knightFiles[second]]);
    }
  }
  for (const file of pairs[seed % 10]) backRank[file] = "n";
  const [queenRook, kingFile, kingRook] = emptyFiles();
  backRank[queenRook] = "r";
  backRank[kingFile] = "k";
  backRank[kingRook] = "r";

  const whiteBackRank = backRank.map((piece) => piece.toUpperCase()).join("");
  const blackBackRank = backRank.join("");
  const castling = `${String.fromCharCode(65 + queenRook)}${String.fromCharCode(65 + kingRook)}${String.fromCharCode(97 + queenRook)}${String.fromCharCode(97 + kingRook)}`;
  const fen = `${blackBackRank}/pppppppp/8/8/8/8/PPPPPPPP/${whiteBackRank} w ${castling} - 0 1`;
  positionFromFen(fen);
  return { fen, index: Math.max(0, Math.min(959, Math.trunc(Number(index) || 0))) };
}
