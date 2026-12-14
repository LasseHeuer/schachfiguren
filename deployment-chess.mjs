import { Chess, Castles } from "chessops/chess";
import { parseFen } from "chessops/fen";
import { attacks, between } from "chessops/attacks";
import { SquareSet } from "chessops/squareSet";
import { opposite } from "chessops/util";

export const DEPLOYMENT_START_FEN = "8/8/8/8/8/8/8/8[KQRRBBNNPPPPPPPPkqrrbbnnpppppppp] w - - 0 1";
export const DEPLOYMENT_ROLES = ["king", "queen", "rook", "bishop", "knight", "pawn"];

const home = {
  white: SquareSet.fromRank(0).union(SquareSet.fromRank(1)).union(SquareSet.fromRank(2)).union(SquareSet.fromRank(3)),
  black: SquareSet.fromRank(4).union(SquareSet.fromRank(5)).union(SquareSet.fromRank(6)).union(SquareSet.fromRank(7)),
};

export class Deployment extends Chess {
  static fromFen(fen = DEPLOYMENT_START_FEN, noCheckDrops = false) {
    const setup = parseFen(fen).unwrap();
    const position = new Deployment();
    position.setupUnchecked(setup);
    position.noCheckDrops = noCheckDrops;
    position.pockets = setup.pockets;
    position.castles = Castles.empty();
    position.epSquare = undefined;
    if (!position.pockets || position.board.pawn.intersects(SquareSet.backranks()) ||
        ["white", "black"].some(color => position.pockets[color].king + position.board.pieces(color, "king").size() !== 1)) {
      throw new Error("Ungültige Platzierschach-Stellung.");
    }
    return position;
  }

  clone() {
    const position = super.clone();
    position.noCheckDrops = this.noCheckDrops;
    return position;
  }

  dests(square, ctx) {
    if (this.pockets[this.turn].king) return SquareSet.empty();
    const destinations = super.dests(square, ctx).diff(this.board.king);
    if (this.board.getRole(square) !== "pawn") return destinations;
    const twoSteps = square + (this.turn === "white" ? 16 : -16);
    return twoSteps >= 0 && twoSteps < 64 ? destinations.without(twoSteps) : destinations;
  }

  dropTargets(role, ctx = this.ctx()) {
    if (this.pockets[this.turn][role] <= 0 || (this.pockets[this.turn].king > 0) !== (role === "king")) return SquareSet.empty();
    let targets = home[this.turn].diff(this.board.occupied);
    if (role === "king") {
      for (const to of targets) {
        if (this.kingAttackers(to, opposite(this.turn), this.board.occupied).nonEmpty()) targets = targets.without(to);
      }
    } else if (ctx.checkers.nonEmpty()) {
      const checker = ctx.checkers.singleSquare();
      targets = checker === undefined ? SquareSet.empty() : targets.intersect(between(ctx.king, checker));
    }
    if (role === "pawn") targets = targets.diff(SquareSet.backranks());
    const enemyKing = this.board.kingOf(opposite(this.turn));
    if (this.noCheckDrops && enemyKing !== undefined) {
      for (const to of targets) {
        if (attacks({ role, color: this.turn }, to, this.board.occupied.with(to)).has(enemyKing)) targets = targets.without(to);
      }
    }
    return targets;
  }

  dropDests(ctx) {
    return DEPLOYMENT_ROLES.reduce((targets, role) => targets.union(this.dropTargets(role, ctx)), SquareSet.empty());
  }

  isLegal(move, ctx) {
    return move.role ? this.dropTargets(move.role, ctx).has(move.to) : super.isLegal(move, ctx);
  }

  hasInsufficientMaterial(color) {
    return this.pockets.size() === 0 && super.hasInsufficientMaterial(color);
  }

  play(move) {
    const pockets = this.pockets;
    if (!move.role) this.pockets = undefined;
    super.play(move);
    this.pockets = pockets;
    if (move.role) this.halfmoves = 0;
  }
}
