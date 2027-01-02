(() => {
  // node_modules/chessops/dist/types.js
  var FILE_NAMES = ["a", "b", "c", "d", "e", "f", "g", "h"];
  var RANK_NAMES = ["1", "2", "3", "4", "5", "6", "7", "8"];
  var COLORS = ["white", "black"];
  var ROLES = ["pawn", "knight", "bishop", "rook", "queen", "king"];
  var CASTLING_SIDES = ["a", "h"];
  var isDrop = (v) => "role" in v;

  // node_modules/chessops/dist/util.js
  var defined = (v) => v !== void 0;
  var opposite = (color) => color === "white" ? "black" : "white";
  var squareRank = (square) => square >> 3;
  var squareFile = (square) => square & 7;
  var squareFromCoords = (file, rank) => 0 <= file && file < 8 && 0 <= rank && rank < 8 ? file + 8 * rank : void 0;
  var roleToChar = (role) => {
    switch (role) {
      case "pawn":
        return "p";
      case "knight":
        return "n";
      case "bishop":
        return "b";
      case "rook":
        return "r";
      case "queen":
        return "q";
      case "king":
        return "k";
    }
  };
  function charToRole(ch) {
    switch (ch.toLowerCase()) {
      case "p":
        return "pawn";
      case "n":
        return "knight";
      case "b":
        return "bishop";
      case "r":
        return "rook";
      case "q":
        return "queen";
      case "k":
        return "king";
      default:
        return;
    }
  }
  function parseSquare(str) {
    if (str.length !== 2)
      return;
    return squareFromCoords(str.charCodeAt(0) - "a".charCodeAt(0), str.charCodeAt(1) - "1".charCodeAt(0));
  }
  var makeSquare = (square) => FILE_NAMES[squareFile(square)] + RANK_NAMES[squareRank(square)];
  var parseUci = (str) => {
    if (str[1] === "@" && str.length === 4) {
      const role = charToRole(str[0]);
      const to = parseSquare(str.slice(2));
      if (role && defined(to))
        return { role, to };
    } else if (str.length === 4 || str.length === 5) {
      const from = parseSquare(str.slice(0, 2));
      const to = parseSquare(str.slice(2, 4));
      let promotion;
      if (str.length === 5) {
        promotion = charToRole(str[4]);
        if (!promotion)
          return;
      }
      if (defined(from) && defined(to))
        return { from, to, promotion };
    }
    return;
  };
  var makeUci = (move) => isDrop(move) ? `${roleToChar(move.role).toUpperCase()}@${makeSquare(move.to)}` : makeSquare(move.from) + makeSquare(move.to) + (move.promotion ? roleToChar(move.promotion) : "");
  var kingCastlesTo = (color, side) => color === "white" ? side === "a" ? 2 : 6 : side === "a" ? 58 : 62;
  var rookCastlesTo = (color, side) => color === "white" ? side === "a" ? 3 : 5 : side === "a" ? 59 : 61;

  // node_modules/@badrap/result/dist/mjs/index.mjs
  var _Result = class {
    unwrap(ok, err) {
      const r = this._chain((value) => Result.ok(ok ? ok(value) : value), (error) => err ? Result.ok(err(error)) : Result.err(error));
      if (r.isErr) {
        throw r.error;
      }
      return r.value;
    }
    map(ok, err) {
      return this._chain((value) => Result.ok(ok(value)), (error) => Result.err(err ? err(error) : error));
    }
    chain(ok, err) {
      return this._chain(ok, err !== null && err !== void 0 ? err : ((error) => Result.err(error)));
    }
  };
  var _Ok = class extends _Result {
    constructor(value) {
      super();
      this.value = value;
      this.isOk = true;
      this.isErr = false;
    }
    _chain(ok, _err) {
      return ok(this.value);
    }
  };
  var _Err = class extends _Result {
    constructor(error) {
      super();
      this.error = error;
      this.isOk = false;
      this.isErr = true;
    }
    _chain(_ok, err) {
      return err(this.error);
    }
  };
  var Result;
  (function(Result2) {
    function ok(value) {
      return new _Ok(value);
    }
    Result2.ok = ok;
    function err(error) {
      return new _Err(error || new Error());
    }
    Result2.err = err;
    function all(obj) {
      if (Array.isArray(obj)) {
        const res2 = [];
        for (let i = 0; i < obj.length; i++) {
          const item = obj[i];
          if (item.isErr) {
            return item;
          }
          res2.push(item.value);
        }
        return Result2.ok(res2);
      }
      const res = {};
      const keys = Object.keys(obj);
      for (let i = 0; i < keys.length; i++) {
        const item = obj[keys[i]];
        if (item.isErr) {
          return item;
        }
        res[keys[i]] = item.value;
      }
      return Result2.ok(res);
    }
    Result2.all = all;
  })(Result || (Result = {}));

  // node_modules/chessops/dist/squareSet.js
  var popcnt32 = (n) => {
    n = n - (n >>> 1 & 1431655765);
    n = (n & 858993459) + (n >>> 2 & 858993459);
    return Math.imul(n + (n >>> 4) & 252645135, 16843009) >> 24;
  };
  var bswap32 = (n) => {
    n = n >>> 8 & 16711935 | (n & 16711935) << 8;
    return n >>> 16 & 65535 | (n & 65535) << 16;
  };
  var rbit32 = (n) => {
    n = n >>> 1 & 1431655765 | (n & 1431655765) << 1;
    n = n >>> 2 & 858993459 | (n & 858993459) << 2;
    n = n >>> 4 & 252645135 | (n & 252645135) << 4;
    return bswap32(n);
  };
  var SquareSet = class _SquareSet {
    constructor(lo, hi) {
      this.lo = lo | 0;
      this.hi = hi | 0;
    }
    static fromSquare(square) {
      return square >= 32 ? new _SquareSet(0, 1 << square - 32) : new _SquareSet(1 << square, 0);
    }
    static fromRank(rank) {
      return new _SquareSet(255, 0).shl64(8 * rank);
    }
    static fromFile(file) {
      return new _SquareSet(16843009 << file, 16843009 << file);
    }
    static empty() {
      return new _SquareSet(0, 0);
    }
    static full() {
      return new _SquareSet(4294967295, 4294967295);
    }
    static corners() {
      return new _SquareSet(129, 2164260864);
    }
    static center() {
      return new _SquareSet(402653184, 24);
    }
    static backranks() {
      return new _SquareSet(255, 4278190080);
    }
    static backrank(color) {
      return color === "white" ? new _SquareSet(255, 0) : new _SquareSet(0, 4278190080);
    }
    static lightSquares() {
      return new _SquareSet(1437226410, 1437226410);
    }
    static darkSquares() {
      return new _SquareSet(2857740885, 2857740885);
    }
    complement() {
      return new _SquareSet(~this.lo, ~this.hi);
    }
    xor(other) {
      return new _SquareSet(this.lo ^ other.lo, this.hi ^ other.hi);
    }
    union(other) {
      return new _SquareSet(this.lo | other.lo, this.hi | other.hi);
    }
    intersect(other) {
      return new _SquareSet(this.lo & other.lo, this.hi & other.hi);
    }
    diff(other) {
      return new _SquareSet(this.lo & ~other.lo, this.hi & ~other.hi);
    }
    intersects(other) {
      return this.intersect(other).nonEmpty();
    }
    isDisjoint(other) {
      return this.intersect(other).isEmpty();
    }
    supersetOf(other) {
      return other.diff(this).isEmpty();
    }
    subsetOf(other) {
      return this.diff(other).isEmpty();
    }
    shr64(shift) {
      if (shift >= 64)
        return _SquareSet.empty();
      if (shift >= 32)
        return new _SquareSet(this.hi >>> shift - 32, 0);
      if (shift > 0)
        return new _SquareSet(this.lo >>> shift ^ this.hi << 32 - shift, this.hi >>> shift);
      return this;
    }
    shl64(shift) {
      if (shift >= 64)
        return _SquareSet.empty();
      if (shift >= 32)
        return new _SquareSet(0, this.lo << shift - 32);
      if (shift > 0)
        return new _SquareSet(this.lo << shift, this.hi << shift ^ this.lo >>> 32 - shift);
      return this;
    }
    bswap64() {
      return new _SquareSet(bswap32(this.hi), bswap32(this.lo));
    }
    rbit64() {
      return new _SquareSet(rbit32(this.hi), rbit32(this.lo));
    }
    minus64(other) {
      const lo = this.lo - other.lo;
      const c = (lo & other.lo & 1) + (other.lo >>> 1) + (lo >>> 1) >>> 31;
      return new _SquareSet(lo, this.hi - (other.hi + c));
    }
    equals(other) {
      return this.lo === other.lo && this.hi === other.hi;
    }
    size() {
      return popcnt32(this.lo) + popcnt32(this.hi);
    }
    isEmpty() {
      return this.lo === 0 && this.hi === 0;
    }
    nonEmpty() {
      return this.lo !== 0 || this.hi !== 0;
    }
    has(square) {
      return (square >= 32 ? this.hi & 1 << square - 32 : this.lo & 1 << square) !== 0;
    }
    set(square, on) {
      return on ? this.with(square) : this.without(square);
    }
    with(square) {
      return square >= 32 ? new _SquareSet(this.lo, this.hi | 1 << square - 32) : new _SquareSet(this.lo | 1 << square, this.hi);
    }
    without(square) {
      return square >= 32 ? new _SquareSet(this.lo, this.hi & ~(1 << square - 32)) : new _SquareSet(this.lo & ~(1 << square), this.hi);
    }
    toggle(square) {
      return square >= 32 ? new _SquareSet(this.lo, this.hi ^ 1 << square - 32) : new _SquareSet(this.lo ^ 1 << square, this.hi);
    }
    last() {
      if (this.hi !== 0)
        return 63 - Math.clz32(this.hi);
      if (this.lo !== 0)
        return 31 - Math.clz32(this.lo);
      return;
    }
    first() {
      if (this.lo !== 0)
        return 31 - Math.clz32(this.lo & -this.lo);
      if (this.hi !== 0)
        return 63 - Math.clz32(this.hi & -this.hi);
      return;
    }
    withoutFirst() {
      if (this.lo !== 0)
        return new _SquareSet(this.lo & this.lo - 1, this.hi);
      return new _SquareSet(0, this.hi & this.hi - 1);
    }
    moreThanOne() {
      return this.hi !== 0 && this.lo !== 0 || (this.lo & this.lo - 1) !== 0 || (this.hi & this.hi - 1) !== 0;
    }
    singleSquare() {
      return this.moreThanOne() ? void 0 : this.last();
    }
    *[Symbol.iterator]() {
      let lo = this.lo;
      let hi = this.hi;
      while (lo !== 0) {
        const idx = 31 - Math.clz32(lo & -lo);
        lo ^= 1 << idx;
        yield idx;
      }
      while (hi !== 0) {
        const idx = 31 - Math.clz32(hi & -hi);
        hi ^= 1 << idx;
        yield 32 + idx;
      }
    }
    *reversed() {
      let lo = this.lo;
      let hi = this.hi;
      while (hi !== 0) {
        const idx = 31 - Math.clz32(hi);
        hi ^= 1 << idx;
        yield 32 + idx;
      }
      while (lo !== 0) {
        const idx = 31 - Math.clz32(lo);
        lo ^= 1 << idx;
        yield idx;
      }
    }
  };

  // node_modules/chessops/dist/board.js
  var Board = class _Board {
    constructor() {
    }
    static default() {
      const board = new _Board();
      board.reset();
      return board;
    }
    /**
     * Resets all pieces to the default starting position for standard chess.
     */
    reset() {
      this.occupied = new SquareSet(65535, 4294901760);
      this.promoted = SquareSet.empty();
      this.white = new SquareSet(65535, 0);
      this.black = new SquareSet(0, 4294901760);
      this.pawn = new SquareSet(65280, 16711680);
      this.knight = new SquareSet(66, 1107296256);
      this.bishop = new SquareSet(36, 603979776);
      this.rook = new SquareSet(129, 2164260864);
      this.queen = new SquareSet(8, 134217728);
      this.king = new SquareSet(16, 268435456);
    }
    static empty() {
      const board = new _Board();
      board.clear();
      return board;
    }
    clear() {
      this.occupied = SquareSet.empty();
      this.promoted = SquareSet.empty();
      for (const color of COLORS)
        this[color] = SquareSet.empty();
      for (const role of ROLES)
        this[role] = SquareSet.empty();
    }
    clone() {
      const board = new _Board();
      board.occupied = this.occupied;
      board.promoted = this.promoted;
      for (const color of COLORS)
        board[color] = this[color];
      for (const role of ROLES)
        board[role] = this[role];
      return board;
    }
    getColor(square) {
      if (this.white.has(square))
        return "white";
      if (this.black.has(square))
        return "black";
      return;
    }
    getRole(square) {
      for (const role of ROLES) {
        if (this[role].has(square))
          return role;
      }
      return;
    }
    get(square) {
      const color = this.getColor(square);
      if (!color)
        return;
      const role = this.getRole(square);
      const promoted = this.promoted.has(square);
      return { color, role, promoted };
    }
    /**
     * Removes and returns the piece from the given `square`, if any.
     */
    take(square) {
      const piece = this.get(square);
      if (piece) {
        this.occupied = this.occupied.without(square);
        this[piece.color] = this[piece.color].without(square);
        this[piece.role] = this[piece.role].without(square);
        if (piece.promoted)
          this.promoted = this.promoted.without(square);
      }
      return piece;
    }
    /**
     * Put `piece` onto `square`, potentially replacing an existing piece.
     * Returns the existing piece, if any.
     */
    set(square, piece) {
      const old = this.take(square);
      this.occupied = this.occupied.with(square);
      this[piece.color] = this[piece.color].with(square);
      this[piece.role] = this[piece.role].with(square);
      if (piece.promoted)
        this.promoted = this.promoted.with(square);
      return old;
    }
    has(square) {
      return this.occupied.has(square);
    }
    *[Symbol.iterator]() {
      for (const square of this.occupied) {
        yield [square, this.get(square)];
      }
    }
    pieces(color, role) {
      return this[color].intersect(this[role]);
    }
    rooksAndQueens() {
      return this.rook.union(this.queen);
    }
    bishopsAndQueens() {
      return this.bishop.union(this.queen);
    }
    steppers() {
      return this.knight.union(this.pawn).union(this.king);
    }
    sliders() {
      return this.bishop.union(this.rook).union(this.queen);
    }
    /**
     * Finds the unique king of the given `color`, if any.
     */
    kingOf(color) {
      return this.pieces(color, "king").singleSquare();
    }
  };

  // node_modules/chessops/dist/setup.js
  var MaterialSide = class _MaterialSide {
    constructor() {
    }
    static empty() {
      const m = new _MaterialSide();
      for (const role of ROLES)
        m[role] = 0;
      return m;
    }
    static fromBoard(board, color) {
      const m = new _MaterialSide();
      for (const role of ROLES)
        m[role] = board.pieces(color, role).size();
      return m;
    }
    clone() {
      const m = new _MaterialSide();
      for (const role of ROLES)
        m[role] = this[role];
      return m;
    }
    equals(other) {
      return ROLES.every((role) => this[role] === other[role]);
    }
    add(other) {
      const m = new _MaterialSide();
      for (const role of ROLES)
        m[role] = this[role] + other[role];
      return m;
    }
    subtract(other) {
      const m = new _MaterialSide();
      for (const role of ROLES)
        m[role] = this[role] - other[role];
      return m;
    }
    nonEmpty() {
      return ROLES.some((role) => this[role] > 0);
    }
    isEmpty() {
      return !this.nonEmpty();
    }
    hasPawns() {
      return this.pawn > 0;
    }
    hasNonPawns() {
      return this.knight > 0 || this.bishop > 0 || this.rook > 0 || this.queen > 0 || this.king > 0;
    }
    size() {
      return this.pawn + this.knight + this.bishop + this.rook + this.queen + this.king;
    }
  };
  var Material = class _Material {
    constructor(white, black) {
      this.white = white;
      this.black = black;
    }
    static empty() {
      return new _Material(MaterialSide.empty(), MaterialSide.empty());
    }
    static fromBoard(board) {
      return new _Material(MaterialSide.fromBoard(board, "white"), MaterialSide.fromBoard(board, "black"));
    }
    clone() {
      return new _Material(this.white.clone(), this.black.clone());
    }
    equals(other) {
      return this.white.equals(other.white) && this.black.equals(other.black);
    }
    add(other) {
      return new _Material(this.white.add(other.white), this.black.add(other.black));
    }
    subtract(other) {
      return new _Material(this.white.subtract(other.white), this.black.subtract(other.black));
    }
    count(role) {
      return this.white[role] + this.black[role];
    }
    size() {
      return this.white.size() + this.black.size();
    }
    isEmpty() {
      return this.white.isEmpty() && this.black.isEmpty();
    }
    nonEmpty() {
      return !this.isEmpty();
    }
    hasPawns() {
      return this.white.hasPawns() || this.black.hasPawns();
    }
    hasNonPawns() {
      return this.white.hasNonPawns() || this.black.hasNonPawns();
    }
  };
  var RemainingChecks = class _RemainingChecks {
    constructor(white, black) {
      this.white = white;
      this.black = black;
    }
    static default() {
      return new _RemainingChecks(3, 3);
    }
    clone() {
      return new _RemainingChecks(this.white, this.black);
    }
    equals(other) {
      return this.white === other.white && this.black === other.black;
    }
  };

  // node_modules/chessops/dist/fen.js
  var INITIAL_BOARD_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
  var INITIAL_EPD = INITIAL_BOARD_FEN + " w KQkq -";
  var INITIAL_FEN = INITIAL_EPD + " 0 1";
  var EMPTY_BOARD_FEN = "8/8/8/8/8/8/8/8";
  var EMPTY_EPD = EMPTY_BOARD_FEN + " w - -";
  var EMPTY_FEN = EMPTY_EPD + " 0 1";
  var InvalidFen;
  (function(InvalidFen2) {
    InvalidFen2["Fen"] = "ERR_FEN";
    InvalidFen2["Board"] = "ERR_BOARD";
    InvalidFen2["Pockets"] = "ERR_POCKETS";
    InvalidFen2["Turn"] = "ERR_TURN";
    InvalidFen2["Castling"] = "ERR_CASTLING";
    InvalidFen2["EpSquare"] = "ERR_EP_SQUARE";
    InvalidFen2["RemainingChecks"] = "ERR_REMAINING_CHECKS";
    InvalidFen2["Halfmoves"] = "ERR_HALFMOVES";
    InvalidFen2["Fullmoves"] = "ERR_FULLMOVES";
  })(InvalidFen || (InvalidFen = {}));
  var FenError = class extends Error {
  };
  var nthIndexOf = (haystack, needle, n) => {
    let index = haystack.indexOf(needle);
    while (n-- > 0) {
      if (index === -1)
        break;
      index = haystack.indexOf(needle, index + needle.length);
    }
    return index;
  };
  var parseSmallUint = (str) => /^\d{1,4}$/.test(str) ? parseInt(str, 10) : void 0;
  var charToPiece = (ch) => {
    const role = charToRole(ch);
    return role && { role, color: ch.toLowerCase() === ch ? "black" : "white" };
  };
  var parseBoardFen = (boardPart) => {
    const board = Board.empty();
    let rank = 7;
    let file = 0;
    for (let i = 0; i < boardPart.length; i++) {
      const c = boardPart[i];
      if (c === "/" && file === 8) {
        file = 0;
        rank--;
      } else {
        const step2 = parseInt(c, 10);
        if (step2 > 0)
          file += step2;
        else {
          if (file >= 8 || rank < 0)
            return Result.err(new FenError(InvalidFen.Board));
          const square = file + rank * 8;
          const piece = charToPiece(c);
          if (!piece)
            return Result.err(new FenError(InvalidFen.Board));
          if (boardPart[i + 1] === "~") {
            piece.promoted = true;
            i++;
          }
          board.set(square, piece);
          file++;
        }
      }
    }
    if (rank !== 0 || file !== 8)
      return Result.err(new FenError(InvalidFen.Board));
    return Result.ok(board);
  };
  var parsePockets = (pocketPart) => {
    if (pocketPart.length > 64)
      return Result.err(new FenError(InvalidFen.Pockets));
    const pockets = Material.empty();
    for (const c of pocketPart) {
      const piece = charToPiece(c);
      if (!piece)
        return Result.err(new FenError(InvalidFen.Pockets));
      pockets[piece.color][piece.role]++;
    }
    return Result.ok(pockets);
  };
  var parseCastlingFen = (board, castlingPart) => {
    let castlingRights = SquareSet.empty();
    if (castlingPart === "-")
      return Result.ok(castlingRights);
    for (const c of castlingPart) {
      const lower = c.toLowerCase();
      const color = c === lower ? "black" : "white";
      const rank = color === "white" ? 0 : 7;
      if ("a" <= lower && lower <= "h") {
        castlingRights = castlingRights.with(squareFromCoords(lower.charCodeAt(0) - "a".charCodeAt(0), rank));
      } else if (lower === "k" || lower === "q") {
        const rooksAndKings = board[color].intersect(SquareSet.backrank(color)).intersect(board.rook.union(board.king));
        const candidate = lower === "k" ? rooksAndKings.last() : rooksAndKings.first();
        castlingRights = castlingRights.with(defined(candidate) && board.rook.has(candidate) ? candidate : squareFromCoords(lower === "k" ? 7 : 0, rank));
      } else
        return Result.err(new FenError(InvalidFen.Castling));
    }
    if (COLORS.some((color) => SquareSet.backrank(color).intersect(castlingRights).size() > 2)) {
      return Result.err(new FenError(InvalidFen.Castling));
    }
    return Result.ok(castlingRights);
  };
  var parseRemainingChecks = (part) => {
    const parts = part.split("+");
    if (parts.length === 3 && parts[0] === "") {
      const white = parseSmallUint(parts[1]);
      const black = parseSmallUint(parts[2]);
      if (!defined(white) || white > 3 || !defined(black) || black > 3) {
        return Result.err(new FenError(InvalidFen.RemainingChecks));
      }
      return Result.ok(new RemainingChecks(3 - white, 3 - black));
    } else if (parts.length === 2) {
      const white = parseSmallUint(parts[0]);
      const black = parseSmallUint(parts[1]);
      if (!defined(white) || white > 3 || !defined(black) || black > 3) {
        return Result.err(new FenError(InvalidFen.RemainingChecks));
      }
      return Result.ok(new RemainingChecks(white, black));
    } else
      return Result.err(new FenError(InvalidFen.RemainingChecks));
  };
  var parseFen = (fen) => {
    const parts = fen.split(/[\s_]+/);
    const boardPart = parts.shift();
    let board;
    let pockets = Result.ok(void 0);
    if (boardPart.endsWith("]")) {
      const pocketStart = boardPart.indexOf("[");
      if (pocketStart === -1)
        return Result.err(new FenError(InvalidFen.Fen));
      board = parseBoardFen(boardPart.slice(0, pocketStart));
      pockets = parsePockets(boardPart.slice(pocketStart + 1, -1));
    } else {
      const pocketStart = nthIndexOf(boardPart, "/", 7);
      if (pocketStart === -1)
        board = parseBoardFen(boardPart);
      else {
        board = parseBoardFen(boardPart.slice(0, pocketStart));
        pockets = parsePockets(boardPart.slice(pocketStart + 1));
      }
    }
    let turn;
    const turnPart = parts.shift();
    if (!defined(turnPart) || turnPart === "w")
      turn = "white";
    else if (turnPart === "b")
      turn = "black";
    else
      return Result.err(new FenError(InvalidFen.Turn));
    return board.chain((board2) => {
      const castlingPart = parts.shift();
      const castlingRights = defined(castlingPart) ? parseCastlingFen(board2, castlingPart) : Result.ok(SquareSet.empty());
      const epPart = parts.shift();
      let epSquare;
      if (defined(epPart) && epPart !== "-") {
        epSquare = parseSquare(epPart);
        if (!defined(epSquare))
          return Result.err(new FenError(InvalidFen.EpSquare));
      }
      let halfmovePart = parts.shift();
      let earlyRemainingChecks;
      if (defined(halfmovePart) && halfmovePart.includes("+")) {
        earlyRemainingChecks = parseRemainingChecks(halfmovePart);
        halfmovePart = parts.shift();
      }
      const halfmoves = defined(halfmovePart) ? parseSmallUint(halfmovePart) : 0;
      if (!defined(halfmoves))
        return Result.err(new FenError(InvalidFen.Halfmoves));
      const fullmovesPart = parts.shift();
      const fullmoves = defined(fullmovesPart) ? parseSmallUint(fullmovesPart) : 1;
      if (!defined(fullmoves))
        return Result.err(new FenError(InvalidFen.Fullmoves));
      const remainingChecksPart = parts.shift();
      let remainingChecks = Result.ok(void 0);
      if (defined(remainingChecksPart)) {
        if (defined(earlyRemainingChecks))
          return Result.err(new FenError(InvalidFen.RemainingChecks));
        remainingChecks = parseRemainingChecks(remainingChecksPart);
      } else if (defined(earlyRemainingChecks)) {
        remainingChecks = earlyRemainingChecks;
      }
      if (parts.length > 0)
        return Result.err(new FenError(InvalidFen.Fen));
      return pockets.chain((pockets2) => castlingRights.chain((castlingRights2) => remainingChecks.map((remainingChecks2) => {
        return {
          board: board2,
          pockets: pockets2,
          turn,
          castlingRights: castlingRights2,
          remainingChecks: remainingChecks2,
          epSquare,
          halfmoves,
          fullmoves: Math.max(1, fullmoves)
        };
      })));
    });
  };
  var makePiece = (piece) => {
    let r = roleToChar(piece.role);
    if (piece.color === "white")
      r = r.toUpperCase();
    if (piece.promoted)
      r += "~";
    return r;
  };
  var makeBoardFen = (board) => {
    let fen = "";
    let empty = 0;
    for (let rank = 7; rank >= 0; rank--) {
      for (let file = 0; file < 8; file++) {
        const square = file + rank * 8;
        const piece = board.get(square);
        if (!piece)
          empty++;
        else {
          if (empty > 0) {
            fen += empty;
            empty = 0;
          }
          fen += makePiece(piece);
        }
        if (file === 7) {
          if (empty > 0) {
            fen += empty;
            empty = 0;
          }
          if (rank !== 0)
            fen += "/";
        }
      }
    }
    return fen;
  };
  var makePocket = (material) => ROLES.map((role) => roleToChar(role).repeat(material[role])).join("");
  var makePockets = (pocket) => makePocket(pocket.white).toUpperCase() + makePocket(pocket.black);
  var makeCastlingFen = (board, castlingRights) => {
    let fen = "";
    for (const color of COLORS) {
      const backrank = SquareSet.backrank(color);
      let king = board.kingOf(color);
      if (defined(king) && !backrank.has(king))
        king = void 0;
      const candidates = board.pieces(color, "rook").intersect(backrank);
      for (const rook of castlingRights.intersect(backrank).reversed()) {
        if (rook === candidates.first() && defined(king) && rook < king) {
          fen += color === "white" ? "Q" : "q";
        } else if (rook === candidates.last() && defined(king) && king < rook) {
          fen += color === "white" ? "K" : "k";
        } else {
          const file = FILE_NAMES[squareFile(rook)];
          fen += color === "white" ? file.toUpperCase() : file;
        }
      }
    }
    return fen || "-";
  };
  var makeRemainingChecks = (checks) => `${checks.white}+${checks.black}`;
  var makeFen = (setup2, opts) => [
    makeBoardFen(setup2.board) + (setup2.pockets ? `[${makePockets(setup2.pockets)}]` : ""),
    setup2.turn[0],
    makeCastlingFen(setup2.board, setup2.castlingRights),
    defined(setup2.epSquare) ? makeSquare(setup2.epSquare) : "-",
    ...setup2.remainingChecks ? [makeRemainingChecks(setup2.remainingChecks)] : [],
    ...(opts === null || opts === void 0 ? void 0 : opts.epd) ? [] : [Math.max(0, Math.min(setup2.halfmoves, 9999)), Math.max(1, Math.min(setup2.fullmoves, 9999))]
  ].join(" ");

  // node_modules/chessops/dist/attacks.js
  var computeRange = (square, deltas) => {
    let range = SquareSet.empty();
    for (const delta of deltas) {
      const sq = square + delta;
      if (0 <= sq && sq < 64 && Math.abs(squareFile(square) - squareFile(sq)) <= 2) {
        range = range.with(sq);
      }
    }
    return range;
  };
  var tabulate = (f) => {
    const table = [];
    for (let square = 0; square < 64; square++)
      table[square] = f(square);
    return table;
  };
  var KING_ATTACKS = tabulate((sq) => computeRange(sq, [-9, -8, -7, -1, 1, 7, 8, 9]));
  var KNIGHT_ATTACKS = tabulate((sq) => computeRange(sq, [-17, -15, -10, -6, 6, 10, 15, 17]));
  var PAWN_ATTACKS = {
    white: tabulate((sq) => computeRange(sq, [7, 9])),
    black: tabulate((sq) => computeRange(sq, [-7, -9]))
  };
  var kingAttacks = (square) => KING_ATTACKS[square];
  var knightAttacks = (square) => KNIGHT_ATTACKS[square];
  var pawnAttacks = (color, square) => PAWN_ATTACKS[color][square];
  var FILE_RANGE = tabulate((sq) => SquareSet.fromFile(squareFile(sq)).without(sq));
  var RANK_RANGE = tabulate((sq) => SquareSet.fromRank(squareRank(sq)).without(sq));
  var DIAG_RANGE = tabulate((sq) => {
    const diag = new SquareSet(134480385, 2151686160);
    const shift = 8 * (squareRank(sq) - squareFile(sq));
    return (shift >= 0 ? diag.shl64(shift) : diag.shr64(-shift)).without(sq);
  });
  var ANTI_DIAG_RANGE = tabulate((sq) => {
    const diag = new SquareSet(270549120, 16909320);
    const shift = 8 * (squareRank(sq) + squareFile(sq) - 7);
    return (shift >= 0 ? diag.shl64(shift) : diag.shr64(-shift)).without(sq);
  });
  var hyperbola = (sq, range, occupied) => {
    const o = range.intersect(occupied);
    const fwd = o.minus64(SquareSet.fromSquare(sq));
    const rev = o.bswap64().minus64(SquareSet.fromSquare(56 ^ sq));
    return fwd.xor(rev.bswap64()).intersect(range);
  };
  var rankAttacks = (sq, occupied) => {
    const range = RANK_RANGE[sq];
    const o = range.intersect(occupied);
    const fwd = o.minus64(SquareSet.fromSquare(sq));
    const rev = o.rbit64().minus64(SquareSet.fromSquare(63 - sq));
    return fwd.xor(rev.rbit64()).intersect(range);
  };
  var bishopAttacks = (square, occupied) => {
    return hyperbola(square, DIAG_RANGE[square], occupied).xor(hyperbola(square, ANTI_DIAG_RANGE[square], occupied));
  };
  var rookAttacks = (square, occupied) => hyperbola(square, FILE_RANGE[square], occupied).xor(rankAttacks(square, occupied));
  var queenAttacks = (square, occupied) => bishopAttacks(square, occupied).xor(rookAttacks(square, occupied));
  var attacks = (piece, square, occupied) => {
    switch (piece.role) {
      case "pawn":
        return pawnAttacks(piece.color, square);
      case "knight":
        return knightAttacks(square);
      case "bishop":
        return bishopAttacks(square, occupied);
      case "rook":
        return rookAttacks(square, occupied);
      case "queen":
        return queenAttacks(square, occupied);
      case "king":
        return kingAttacks(square);
    }
  };
  var ray = (a, b) => {
    const other = SquareSet.fromSquare(b);
    if (RANK_RANGE[a].intersects(other))
      return RANK_RANGE[a].with(a);
    if (ANTI_DIAG_RANGE[a].intersects(other))
      return ANTI_DIAG_RANGE[a].with(a);
    if (DIAG_RANGE[a].intersects(other))
      return DIAG_RANGE[a].with(a);
    if (FILE_RANGE[a].intersects(other))
      return FILE_RANGE[a].with(a);
    return SquareSet.empty();
  };
  var between = (a, b) => ray(a, b).intersect(SquareSet.full().shl64(a).xor(SquareSet.full().shl64(b))).withoutFirst();

  // node_modules/chessops/dist/chess.js
  var IllegalSetup;
  (function(IllegalSetup2) {
    IllegalSetup2["Empty"] = "ERR_EMPTY";
    IllegalSetup2["OppositeCheck"] = "ERR_OPPOSITE_CHECK";
    IllegalSetup2["PawnsOnBackrank"] = "ERR_PAWNS_ON_BACKRANK";
    IllegalSetup2["Kings"] = "ERR_KINGS";
    IllegalSetup2["Variant"] = "ERR_VARIANT";
  })(IllegalSetup || (IllegalSetup = {}));
  var PositionError = class extends Error {
  };
  var attacksTo = (square, attacker, board, occupied) => board[attacker].intersect(rookAttacks(square, occupied).intersect(board.rooksAndQueens()).union(bishopAttacks(square, occupied).intersect(board.bishopsAndQueens())).union(knightAttacks(square).intersect(board.knight)).union(kingAttacks(square).intersect(board.king)).union(pawnAttacks(opposite(attacker), square).intersect(board.pawn)));
  var Castles = class _Castles {
    constructor() {
    }
    static default() {
      const castles = new _Castles();
      castles.castlingRights = SquareSet.corners();
      castles.rook = {
        white: { a: 0, h: 7 },
        black: { a: 56, h: 63 }
      };
      castles.path = {
        white: { a: new SquareSet(14, 0), h: new SquareSet(96, 0) },
        black: { a: new SquareSet(0, 234881024), h: new SquareSet(0, 1610612736) }
      };
      return castles;
    }
    static empty() {
      const castles = new _Castles();
      castles.castlingRights = SquareSet.empty();
      castles.rook = {
        white: { a: void 0, h: void 0 },
        black: { a: void 0, h: void 0 }
      };
      castles.path = {
        white: { a: SquareSet.empty(), h: SquareSet.empty() },
        black: { a: SquareSet.empty(), h: SquareSet.empty() }
      };
      return castles;
    }
    clone() {
      const castles = new _Castles();
      castles.castlingRights = this.castlingRights;
      castles.rook = {
        white: { a: this.rook.white.a, h: this.rook.white.h },
        black: { a: this.rook.black.a, h: this.rook.black.h }
      };
      castles.path = {
        white: { a: this.path.white.a, h: this.path.white.h },
        black: { a: this.path.black.a, h: this.path.black.h }
      };
      return castles;
    }
    add(color, side, king, rook) {
      const kingTo = kingCastlesTo(color, side);
      const rookTo = rookCastlesTo(color, side);
      this.castlingRights = this.castlingRights.with(rook);
      this.rook[color][side] = rook;
      this.path[color][side] = between(rook, rookTo).with(rookTo).union(between(king, kingTo).with(kingTo)).without(king).without(rook);
    }
    static fromSetup(setup2) {
      const castles = _Castles.empty();
      const rooks = setup2.castlingRights.intersect(setup2.board.rook);
      for (const color of COLORS) {
        const backrank = SquareSet.backrank(color);
        const king = setup2.board.kingOf(color);
        if (!defined(king) || !backrank.has(king))
          continue;
        const side = rooks.intersect(setup2.board[color]).intersect(backrank);
        const aSide = side.first();
        if (defined(aSide) && aSide < king)
          castles.add(color, "a", king, aSide);
        const hSide = side.last();
        if (defined(hSide) && king < hSide)
          castles.add(color, "h", king, hSide);
      }
      return castles;
    }
    discardRook(square) {
      if (this.castlingRights.has(square)) {
        this.castlingRights = this.castlingRights.without(square);
        for (const color of COLORS) {
          for (const side of CASTLING_SIDES) {
            if (this.rook[color][side] === square)
              this.rook[color][side] = void 0;
          }
        }
      }
    }
    discardColor(color) {
      this.castlingRights = this.castlingRights.diff(SquareSet.backrank(color));
      this.rook[color].a = void 0;
      this.rook[color].h = void 0;
    }
  };
  var Position = class {
    constructor(rules) {
      this.rules = rules;
    }
    reset() {
      this.board = Board.default();
      this.pockets = void 0;
      this.turn = "white";
      this.castles = Castles.default();
      this.epSquare = void 0;
      this.remainingChecks = void 0;
      this.halfmoves = 0;
      this.fullmoves = 1;
    }
    setupUnchecked(setup2) {
      this.board = setup2.board.clone();
      this.board.promoted = SquareSet.empty();
      this.pockets = void 0;
      this.turn = setup2.turn;
      this.castles = Castles.fromSetup(setup2);
      this.epSquare = validEpSquare(this, setup2.epSquare);
      this.remainingChecks = void 0;
      this.halfmoves = setup2.halfmoves;
      this.fullmoves = setup2.fullmoves;
    }
    // When subclassing overwrite at least:
    //
    // - static default()
    // - static fromSetup()
    // - static clone()
    //
    // - dests()
    // - isVariantEnd()
    // - variantOutcome()
    // - hasInsufficientMaterial()
    // - isStandardMaterial()
    kingAttackers(square, attacker, occupied) {
      return attacksTo(square, attacker, this.board, occupied);
    }
    playCaptureAt(square, captured) {
      this.halfmoves = 0;
      if (captured.role === "rook")
        this.castles.discardRook(square);
      if (this.pockets)
        this.pockets[opposite(captured.color)][captured.promoted ? "pawn" : captured.role]++;
    }
    ctx() {
      const variantEnd = this.isVariantEnd();
      const king = this.board.kingOf(this.turn);
      if (!defined(king)) {
        return { king, blockers: SquareSet.empty(), checkers: SquareSet.empty(), variantEnd, mustCapture: false };
      }
      const snipers = rookAttacks(king, SquareSet.empty()).intersect(this.board.rooksAndQueens()).union(bishopAttacks(king, SquareSet.empty()).intersect(this.board.bishopsAndQueens())).intersect(this.board[opposite(this.turn)]);
      let blockers = SquareSet.empty();
      for (const sniper of snipers) {
        const b = between(king, sniper).intersect(this.board.occupied);
        if (!b.moreThanOne())
          blockers = blockers.union(b);
      }
      const checkers = this.kingAttackers(king, opposite(this.turn), this.board.occupied);
      return {
        king,
        blockers,
        checkers,
        variantEnd,
        mustCapture: false
      };
    }
    clone() {
      var _a, _b;
      const pos = new this.constructor();
      pos.board = this.board.clone();
      pos.pockets = (_a = this.pockets) === null || _a === void 0 ? void 0 : _a.clone();
      pos.turn = this.turn;
      pos.castles = this.castles.clone();
      pos.epSquare = this.epSquare;
      pos.remainingChecks = (_b = this.remainingChecks) === null || _b === void 0 ? void 0 : _b.clone();
      pos.halfmoves = this.halfmoves;
      pos.fullmoves = this.fullmoves;
      return pos;
    }
    validate() {
      if (this.board.occupied.isEmpty())
        return Result.err(new PositionError(IllegalSetup.Empty));
      if (this.board.king.size() !== 2)
        return Result.err(new PositionError(IllegalSetup.Kings));
      if (!defined(this.board.kingOf(this.turn)))
        return Result.err(new PositionError(IllegalSetup.Kings));
      const otherKing = this.board.kingOf(opposite(this.turn));
      if (!defined(otherKing))
        return Result.err(new PositionError(IllegalSetup.Kings));
      if (this.kingAttackers(otherKing, this.turn, this.board.occupied).nonEmpty()) {
        return Result.err(new PositionError(IllegalSetup.OppositeCheck));
      }
      if (SquareSet.backranks().intersects(this.board.pawn)) {
        return Result.err(new PositionError(IllegalSetup.PawnsOnBackrank));
      }
      return Result.ok(void 0);
    }
    dropDests(_ctx) {
      return SquareSet.empty();
    }
    dests(square, ctx) {
      ctx = ctx || this.ctx();
      if (ctx.variantEnd)
        return SquareSet.empty();
      const piece = this.board.get(square);
      if (!piece || piece.color !== this.turn)
        return SquareSet.empty();
      let pseudo, legal;
      if (piece.role === "pawn") {
        pseudo = pawnAttacks(this.turn, square).intersect(this.board[opposite(this.turn)]);
        const delta = this.turn === "white" ? 8 : -8;
        const step2 = square + delta;
        if (0 <= step2 && step2 < 64 && !this.board.occupied.has(step2)) {
          pseudo = pseudo.with(step2);
          const canDoubleStep = this.turn === "white" ? square < 16 : square >= 64 - 16;
          const doubleStep = step2 + delta;
          if (canDoubleStep && !this.board.occupied.has(doubleStep)) {
            pseudo = pseudo.with(doubleStep);
          }
        }
        if (defined(this.epSquare) && canCaptureEp(this, square, ctx)) {
          legal = SquareSet.fromSquare(this.epSquare);
        }
      } else if (piece.role === "bishop")
        pseudo = bishopAttacks(square, this.board.occupied);
      else if (piece.role === "knight")
        pseudo = knightAttacks(square);
      else if (piece.role === "rook")
        pseudo = rookAttacks(square, this.board.occupied);
      else if (piece.role === "queen")
        pseudo = queenAttacks(square, this.board.occupied);
      else
        pseudo = kingAttacks(square);
      pseudo = pseudo.diff(this.board[this.turn]);
      if (defined(ctx.king)) {
        if (piece.role === "king") {
          const occ = this.board.occupied.without(square);
          for (const to of pseudo) {
            if (this.kingAttackers(to, opposite(this.turn), occ).nonEmpty())
              pseudo = pseudo.without(to);
          }
          return pseudo.union(castlingDest(this, "a", ctx)).union(castlingDest(this, "h", ctx));
        }
        if (ctx.checkers.nonEmpty()) {
          const checker = ctx.checkers.singleSquare();
          if (!defined(checker))
            return SquareSet.empty();
          pseudo = pseudo.intersect(between(checker, ctx.king).with(checker));
        }
        if (ctx.blockers.has(square))
          pseudo = pseudo.intersect(ray(square, ctx.king));
      }
      if (legal)
        pseudo = pseudo.union(legal);
      return pseudo;
    }
    isVariantEnd() {
      return false;
    }
    variantOutcome(_ctx) {
      return;
    }
    hasInsufficientMaterial(color) {
      if (this.board[color].intersect(this.board.pawn.union(this.board.rooksAndQueens())).nonEmpty())
        return false;
      if (this.board[color].intersects(this.board.knight)) {
        return this.board[color].size() <= 2 && this.board[opposite(color)].diff(this.board.king).diff(this.board.queen).isEmpty();
      }
      if (this.board[color].intersects(this.board.bishop)) {
        const sameColor = !this.board.bishop.intersects(SquareSet.darkSquares()) || !this.board.bishop.intersects(SquareSet.lightSquares());
        return sameColor && this.board.pawn.isEmpty() && this.board.knight.isEmpty();
      }
      return true;
    }
    // The following should be identical in all subclasses
    toSetup() {
      var _a, _b;
      return {
        board: this.board.clone(),
        pockets: (_a = this.pockets) === null || _a === void 0 ? void 0 : _a.clone(),
        turn: this.turn,
        castlingRights: this.castles.castlingRights,
        epSquare: legalEpSquare(this),
        remainingChecks: (_b = this.remainingChecks) === null || _b === void 0 ? void 0 : _b.clone(),
        halfmoves: Math.min(this.halfmoves, 150),
        fullmoves: Math.min(Math.max(this.fullmoves, 1), 9999)
      };
    }
    isInsufficientMaterial() {
      return COLORS.every((color) => this.hasInsufficientMaterial(color));
    }
    hasDests(ctx) {
      ctx = ctx || this.ctx();
      for (const square of this.board[this.turn]) {
        if (this.dests(square, ctx).nonEmpty())
          return true;
      }
      return this.dropDests(ctx).nonEmpty();
    }
    isLegal(move, ctx) {
      if (isDrop(move)) {
        if (!this.pockets || this.pockets[this.turn][move.role] <= 0)
          return false;
        if (move.role === "pawn" && SquareSet.backranks().has(move.to))
          return false;
        return this.dropDests(ctx).has(move.to);
      } else {
        if (move.promotion === "pawn")
          return false;
        if (move.promotion === "king" && this.rules !== "antichess")
          return false;
        if (!!move.promotion !== (this.board.pawn.has(move.from) && SquareSet.backranks().has(move.to)))
          return false;
        const dests = this.dests(move.from, ctx);
        return dests.has(move.to) || dests.has(normalizeMove(this, move).to);
      }
    }
    isCheck() {
      const king = this.board.kingOf(this.turn);
      return defined(king) && this.kingAttackers(king, opposite(this.turn), this.board.occupied).nonEmpty();
    }
    isEnd(ctx) {
      if (ctx ? ctx.variantEnd : this.isVariantEnd())
        return true;
      return this.isInsufficientMaterial() || !this.hasDests(ctx);
    }
    isCheckmate(ctx) {
      ctx = ctx || this.ctx();
      return !ctx.variantEnd && ctx.checkers.nonEmpty() && !this.hasDests(ctx);
    }
    isStalemate(ctx) {
      ctx = ctx || this.ctx();
      return !ctx.variantEnd && ctx.checkers.isEmpty() && !this.hasDests(ctx);
    }
    outcome(ctx) {
      const variantOutcome = this.variantOutcome(ctx);
      if (variantOutcome)
        return variantOutcome;
      ctx = ctx || this.ctx();
      if (this.isCheckmate(ctx))
        return { winner: opposite(this.turn) };
      else if (this.isInsufficientMaterial() || this.isStalemate(ctx))
        return { winner: void 0 };
      else
        return;
    }
    allDests(ctx) {
      ctx = ctx || this.ctx();
      const d = /* @__PURE__ */ new Map();
      if (ctx.variantEnd)
        return d;
      for (const square of this.board[this.turn]) {
        d.set(square, this.dests(square, ctx));
      }
      return d;
    }
    play(move) {
      const turn = this.turn;
      const epSquare = this.epSquare;
      const castling = castlingSide(this, move);
      this.epSquare = void 0;
      this.halfmoves += 1;
      if (turn === "black")
        this.fullmoves += 1;
      this.turn = opposite(turn);
      if (isDrop(move)) {
        this.board.set(move.to, { role: move.role, color: turn });
        if (this.pockets)
          this.pockets[turn][move.role]--;
        if (move.role === "pawn")
          this.halfmoves = 0;
      } else {
        const piece = this.board.take(move.from);
        if (!piece)
          return;
        let epCapture;
        if (piece.role === "pawn") {
          this.halfmoves = 0;
          if (move.to === epSquare) {
            epCapture = this.board.take(move.to + (turn === "white" ? -8 : 8));
          }
          const delta = move.from - move.to;
          if (Math.abs(delta) === 16 && 8 <= move.from && move.from <= 55) {
            this.epSquare = move.from + move.to >> 1;
          }
          if (move.promotion) {
            piece.role = move.promotion;
            piece.promoted = !!this.pockets;
          }
        } else if (piece.role === "rook") {
          this.castles.discardRook(move.from);
        } else if (piece.role === "king") {
          if (castling) {
            const rookFrom = this.castles.rook[turn][castling];
            if (defined(rookFrom)) {
              const rook = this.board.take(rookFrom);
              this.board.set(kingCastlesTo(turn, castling), piece);
              if (rook)
                this.board.set(rookCastlesTo(turn, castling), rook);
            }
          }
          this.castles.discardColor(turn);
        }
        if (!castling) {
          const capture = this.board.set(move.to, piece) || epCapture;
          if (capture)
            this.playCaptureAt(move.to, capture);
        }
      }
      if (this.remainingChecks) {
        if (this.isCheck())
          this.remainingChecks[turn] = Math.max(this.remainingChecks[turn] - 1, 0);
      }
    }
  };
  var Chess = class extends Position {
    constructor() {
      super("chess");
    }
    static default() {
      const pos = new this();
      pos.reset();
      return pos;
    }
    static fromSetup(setup2) {
      const pos = new this();
      pos.setupUnchecked(setup2);
      return pos.validate().map((_) => pos);
    }
    clone() {
      return super.clone();
    }
  };
  var validEpSquare = (pos, square) => {
    if (!defined(square))
      return;
    const epRank = pos.turn === "white" ? 5 : 2;
    const forward = pos.turn === "white" ? 8 : -8;
    if (squareRank(square) !== epRank)
      return;
    if (pos.board.occupied.has(square) || pos.board.occupied.has(square + forward))
      return;
    const pawn = square - forward;
    if (!pos.board.pawn.has(pawn) || !pos.board[opposite(pos.turn)].has(pawn))
      return;
    return square;
  };
  var legalEpSquare = (pos) => {
    if (!defined(pos.epSquare))
      return;
    const ctx = pos.ctx();
    const ourPawns = pos.board.pieces(pos.turn, "pawn");
    const candidates = ourPawns.intersect(pawnAttacks(opposite(pos.turn), pos.epSquare));
    for (const candidate of candidates) {
      if (pos.dests(candidate, ctx).has(pos.epSquare))
        return pos.epSquare;
    }
    return;
  };
  var canCaptureEp = (pos, pawnFrom, ctx) => {
    if (!defined(pos.epSquare))
      return false;
    if (!pawnAttacks(pos.turn, pawnFrom).has(pos.epSquare))
      return false;
    if (!defined(ctx.king))
      return true;
    const delta = pos.turn === "white" ? 8 : -8;
    const captured = pos.epSquare - delta;
    return pos.kingAttackers(ctx.king, opposite(pos.turn), pos.board.occupied.toggle(pawnFrom).toggle(captured).with(pos.epSquare)).without(captured).isEmpty();
  };
  var castlingDest = (pos, side, ctx) => {
    if (!defined(ctx.king) || ctx.checkers.nonEmpty())
      return SquareSet.empty();
    const rook = pos.castles.rook[pos.turn][side];
    if (!defined(rook))
      return SquareSet.empty();
    if (pos.castles.path[pos.turn][side].intersects(pos.board.occupied))
      return SquareSet.empty();
    const kingTo = kingCastlesTo(pos.turn, side);
    const kingPath = between(ctx.king, kingTo);
    const occ = pos.board.occupied.without(ctx.king);
    for (const sq of kingPath) {
      if (pos.kingAttackers(sq, opposite(pos.turn), occ).nonEmpty())
        return SquareSet.empty();
    }
    const rookTo = rookCastlesTo(pos.turn, side);
    const after = pos.board.occupied.toggle(ctx.king).toggle(rook).toggle(rookTo);
    if (pos.kingAttackers(kingTo, opposite(pos.turn), after).nonEmpty())
      return SquareSet.empty();
    return SquareSet.fromSquare(rook);
  };
  var castlingSide = (pos, move) => {
    if (isDrop(move))
      return;
    const delta = move.to - move.from;
    if (Math.abs(delta) !== 2 && !pos.board[pos.turn].has(move.to))
      return;
    if (!pos.board.king.has(move.from))
      return;
    return delta > 0 ? "h" : "a";
  };
  var normalizeMove = (pos, move) => {
    const side = castlingSide(pos, move);
    if (!side)
      return move;
    const rookFrom = pos.castles.rook[pos.turn][side];
    return {
      from: move.from,
      to: defined(rookFrom) ? rookFrom : move.to
    };
  };

  // node_modules/chessops/dist/san.js
  var makeSanWithoutSuffix = (pos, move) => {
    let san = "";
    if (isDrop(move)) {
      if (move.role !== "pawn")
        san = roleToChar(move.role).toUpperCase();
      san += "@" + makeSquare(move.to);
    } else {
      const role = pos.board.getRole(move.from);
      if (!role)
        return "--";
      if (role === "king" && (pos.board[pos.turn].has(move.to) || Math.abs(move.to - move.from) === 2)) {
        san = move.to > move.from ? "O-O" : "O-O-O";
      } else {
        const capture = pos.board.occupied.has(move.to) || role === "pawn" && squareFile(move.from) !== squareFile(move.to);
        if (role !== "pawn") {
          san = roleToChar(role).toUpperCase();
          let others;
          if (role === "king")
            others = kingAttacks(move.to).intersect(pos.board.king);
          else if (role === "queen")
            others = queenAttacks(move.to, pos.board.occupied).intersect(pos.board.queen);
          else if (role === "rook")
            others = rookAttacks(move.to, pos.board.occupied).intersect(pos.board.rook);
          else if (role === "bishop")
            others = bishopAttacks(move.to, pos.board.occupied).intersect(pos.board.bishop);
          else
            others = knightAttacks(move.to).intersect(pos.board.knight);
          others = others.intersect(pos.board[pos.turn]).without(move.from);
          if (others.nonEmpty()) {
            const ctx = pos.ctx();
            for (const from of others) {
              if (!pos.dests(from, ctx).has(move.to))
                others = others.without(from);
            }
            if (others.nonEmpty()) {
              let row = false;
              let column = others.intersects(SquareSet.fromRank(squareRank(move.from)));
              if (others.intersects(SquareSet.fromFile(squareFile(move.from))))
                row = true;
              else
                column = true;
              if (column)
                san += FILE_NAMES[squareFile(move.from)];
              if (row)
                san += RANK_NAMES[squareRank(move.from)];
            }
          }
        } else if (capture)
          san = FILE_NAMES[squareFile(move.from)];
        if (capture)
          san += "x";
        san += makeSquare(move.to);
        if (move.promotion)
          san += "=" + roleToChar(move.promotion).toUpperCase();
      }
    }
    return san;
  };
  var makeSanAndPlay = (pos, move) => {
    var _a;
    const san = makeSanWithoutSuffix(pos, move);
    pos.play(move);
    if ((_a = pos.outcome()) === null || _a === void 0 ? void 0 : _a.winner)
      return san + "#";
    if (pos.isCheck())
      return san + "+";
    return san;
  };
  var makeSan = (pos, move) => makeSanAndPlay(pos.clone(), move);

  // node_modules/chessops/dist/compat.js
  var scalachessCharPair = (move) => isDrop(move) ? String.fromCharCode(35 + move.to, 35 + 64 + 8 * 5 + ["queen", "rook", "bishop", "knight", "pawn"].indexOf(move.role)) : String.fromCharCode(35 + move.from, move.promotion ? 35 + 64 + 8 * ["queen", "rook", "bishop", "knight", "king"].indexOf(move.promotion) + squareFile(move.to) : 35 + move.to);

  // bot-analysis-phases.mjs
  var mixednessScores = [
    [
      () => 0,
      (rank) => 1 + rank,
      (rank) => rank < 6 ? 8 - rank : 0,
      (rank) => 10 - rank,
      (rank) => 10 - rank
    ],
    [(rank) => 9 - rank, (rank) => 5 + Math.abs(4 - rank), (rank) => 11 - rank, (rank) => 12 - rank],
    [(rank) => rank > 2 ? rank : 0, (rank) => 3 + rank, () => 7],
    [(rank) => rank > 1 ? 2 + rank : 0, (rank) => 4 + rank],
    [(rank) => rank > 1 ? 2 + rank : 0]
  ];
  function mixedness(board) {
    const colors = Array.from({ length: 64 }, (_, square) => board.get(square)?.color);
    let score = 0;
    for (let rank = 0; rank < 7; rank++) {
      for (let file = 0; file < 7; file++) {
        const start = rank * 8 + file;
        const region = [colors[start], colors[start + 1], colors[start + 8], colors[start + 9]];
        const white = region.filter((color) => color === "white").length;
        const black = region.filter((color) => color === "black").length;
        score += mixednessScores[white][black]?.(rank + 1) ?? 0;
      }
    }
    return score;
  }
  function gameDivision(nodes) {
    let middle;
    let end;
    for (const { fen, ply } of nodes) {
      const { board } = parseFen(fen).unwrap();
      const reserve = fen.match(/\[([^\]]*)\]/)?.[1];
      if (reserve && /[kqrbn]/i.test(reserve)) continue;
      const pieces = board.occupied.diff(board.king.union(board.pawn)).size();
      if (pieces <= 6) {
        end = ply;
        break;
      }
      if (middle !== void 0) continue;
      const backrankCount = (squares, rank) => Array.from(squares).filter((square) => square >> 3 === rank).length;
      if (pieces <= 10 || backrankCount(board.white, 0) < 4 || backrankCount(board.black, 7) < 4 || mixedness(board) > 150) middle = ply;
    }
    return { middle, end, plies: nodes.at(-1)?.ply ?? 0 };
  }
  function gamePhase(ply, { middle, end }) {
    if (end !== void 0 && ply >= end) return "endgame";
    if (middle !== void 0 && ply >= middle) return "middlegame";
    return "opening";
  }

  // bot-analysis-review.mjs
  var factor = 368208e-8;
  var win = (cp) => 100 / (1 + Math.exp(-factor * cp));
  var clamp = (x, min2, max2) => Math.min(max2, Math.max(min2, x));
  function variation(parent2, moves, positionFromFen) {
    const pos = positionFromFen(parent2.fen);
    let first;
    let previous;
    for (const [index, uci] of moves.slice(0, 12).entries()) {
      const move = parseUci(uci);
      if (!move || !pos.isLegal(move)) break;
      const san = makeSanAndPlay(pos, move);
      const node = {
        id: scalachessCharPair(move),
        ply: parent2.ply + index + 1,
        san,
        uci: makeUci(move),
        fen: makeFen(pos.toSetup()),
        comp: true,
        children: []
      };
      if (previous) previous.children.push(node);
      else first = node;
      previous = node;
    }
    return first;
  }
  function makeReview(nodes, evaluations, name, modelBased, id, options = {}) {
    const division = options.division ?? gameDivision(nodes);
    const positionFromFen = options.positionFromFen ?? ((fen) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap());
    const tree = nodes.map(({ id: id2, ply, fen, san, uci }, index) => {
      const { cp, mate } = evaluations[index];
      return { id: id2, ply, fen, san, uci, eval: { cp, mate }, children: [] };
    });
    const summaries = { white: [], black: [] };
    const labels = [
      { id: 6, name: "Ungenauigkeit", symbol: "?!" },
      { id: 2, name: "Fehler", symbol: "?" },
      { id: 4, name: "Patzer", symbol: "??" }
    ];
    const score = ({ cp, mate }) => clamp(cp === void 0 ? Math.sign(mate || 0) * 1e3 : cp - (options.baseline ?? 0), -1e3, 1e3);
    tree.slice(1).forEach((node, index) => {
      const previous = tree[index];
      previous.children.push(node);
      const sign = node.ply % 2 ? 1 : -1;
      const before = score(previous.eval) * sign;
      const after = score(node.eval) * sign;
      const loss = Math.max(0, win(before) - win(after));
      const moves = evaluations[index].pvs?.[0]?.moves ?? [];
      const judgment = loss >= 30 ? 2 : loss >= 20 ? 1 : loss >= 10 ? 0 : -1;
      if (judgment >= 0 && (modelBased || moves.length && moves[0] !== node.uci)) {
        node.glyphs = [{ ...labels[judgment], comp: true }];
        const line = variation(previous, moves, positionFromFen);
        if (line && line.id !== node.id) {
          node.eval.best = line.uci;
          previous.children.push(line);
        }
      }
      summaries[sign === 1 ? "white" : "black"].push({
        accuracy: loss === 0 ? 100 : clamp(103.1668100711649 * Math.exp(-0.04354415386753951 * loss) - 2.166924740191411, 0, 100),
        cpLoss: Math.max(0, before - after),
        glyph: node.glyphs?.[0]?.id,
        index: index + 1,
        phase: gamePhase(node.ply, division)
      });
    });
    const winPercents = tree.map((node) => win(score(node.eval)));
    function accuracy(values, start = 1, end = tree.length - 1) {
      if (!values.length) return void 0;
      const positions = winPercents.slice(start - 1, end + 1);
      const size = Math.min(positions.length, clamp(Math.floor((positions.length - 1) / 10), 2, 8));
      let sum = 0;
      let weights = 0;
      for (const entry of values) {
        const offset = clamp(entry.index - start - size + 2, 0, positions.length - size);
        const window2 = positions.slice(offset, offset + size);
        const mean = window2.reduce((acc, value) => acc + value, 0) / window2.length;
        const weight = clamp(Math.sqrt(window2.reduce((acc, value) => acc + (value - mean) ** 2, 0) / window2.length), 0.5, 12);
        sum += entry.accuracy * weight;
        weights += weight;
      }
      const harmonic = values.some((item) => item.accuracy === 0) ? 0 : values.length / values.reduce((acc, item) => acc + 1 / item.accuracy, 0);
      return Math.round((sum / weights + harmonic) / 2);
    }
    function summary(values) {
      const phases = {};
      for (const phase of options.division ? [] : ["opening", "middlegame", "endgame"]) {
        const phaseMoves = values.filter((entry) => entry.phase === phase);
        if (!phaseMoves.length) continue;
        const first = tree.findIndex((node, index) => index > 0 && gamePhase(node.ply, division) === phase);
        const last = tree.findLastIndex((node) => gamePhase(node.ply, division) === phase);
        const value = accuracy(phaseMoves, first, last);
        if (value !== void 0) phases[phase] = value;
      }
      return {
        acpl: Math.round(values.reduce((sum, entry) => sum + entry.cpLoss, 0) / (values.length || 1)),
        accuracy: accuracy(values),
        ...options.includeMoves && { moves: values },
        phases,
        inaccuracy: values.filter((item) => item.glyph === 6).length,
        mistake: values.filter((item) => item.glyph === 2).length,
        blunder: values.filter((item) => item.glyph === 4).length
      };
    }
    return {
      tree: tree[0],
      division,
      analysis: {
        id,
        white: summary(summaries.white),
        black: summary(summaries.black),
        partial: false,
        engine: { version: name, nodesPerMove: modelBased ? void 0 : 3e5 }
      }
    };
  }

  // deployment-engine.mjs
  var DEPLOYMENT_ELO = { min: 500, max: 2850, step: 25, initial: 1350 };

  // lc0-game.mjs
  var ODDS_ROLES = { queen: ["Dame", 1], rook: ["Turm", 2], knight: ["Springer", 2], bishop: ["L\xE4ufer", 2], pawn: ["Bauer", 8] };

  // figure-odds.mjs
  function renderFigureOdds(container, odds2, playerColor, pieceSettings2, pieceAssetUrl, onChange) {
    container.replaceChildren();
    for (const [role, [label, max2]] of Object.entries(ODDS_ROLES)) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button button-metal";
      const count = Number(odds2[role]) || 0;
      const icon = document.createElement("span");
      icon.className = "lc0-odds-piece";
      icon.setAttribute("aria-hidden", "true");
      const active = count > 0;
      const botColor = playerColor === "black" ? "white" : "black";
      const color = active && playerColor !== "random" ? playerColor : botColor;
      button.setAttribute("aria-pressed", String(active));
      icon.style.maskImage = 'url("' + pieceAssetUrl(color, role) + '")';
      if (playerColor !== "random") {
        const pieceColor = pieceSettings2[color + "PieceColor"];
        if (pieceColor) button.style.setProperty("--lc0-odds-color", pieceColor);
      }
      const value = document.createElement("span");
      value.textContent = "\u2212" + count;
      button.title = label;
      button.append(icon, value);
      button.setAttribute("aria-label", label + ": " + count + " fehlen. Zum \xC4ndern dr\xFCcken.");
      button.addEventListener("click", () => {
        onChange({ ...odds2, [role]: (count + 1) % (max2 + 1) });
        container.children[[...Object.keys(ODDS_ROLES)].indexOf(role)]?.focus();
      });
      container.append(button);
    }
  }

  // deployment-chess.mjs
  var DEPLOYMENT_START_FEN = "8/8/8/8/8/8/8/8[KQRRBBNNPPPPPPPPkqrrbbnnpppppppp] w - - 0 1";
  var DEPLOYMENT_ROLES = ["king", "queen", "rook", "bishop", "knight", "pawn"];
  var home = {
    white: SquareSet.fromRank(0).union(SquareSet.fromRank(1)).union(SquareSet.fromRank(2)).union(SquareSet.fromRank(3)),
    black: SquareSet.fromRank(4).union(SquareSet.fromRank(5)).union(SquareSet.fromRank(6)).union(SquareSet.fromRank(7))
  };
  var Deployment = class _Deployment extends Chess {
    static fromFen(fen = DEPLOYMENT_START_FEN, noCheckDrops = false) {
      const setup2 = parseFen(fen).unwrap();
      const position = new _Deployment();
      position.setupUnchecked(setup2);
      position.noCheckDrops = noCheckDrops;
      position.pockets = setup2.pockets;
      position.castles = Castles.empty();
      position.epSquare = void 0;
      if (!position.pockets || position.board.pawn.intersects(SquareSet.backranks()) || ["white", "black"].some((color) => position.pockets[color].king + position.board.pieces(color, "king").size() !== 1)) {
        throw new Error("Ung\xFCltige Platzierschach-Stellung.");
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
      if (this.pockets[this.turn][role] <= 0 || this.pockets[this.turn].king > 0 !== (role === "king")) return SquareSet.empty();
      let targets = home[this.turn].diff(this.board.occupied);
      if (role === "king") {
        for (const to of targets) {
          if (this.kingAttackers(to, opposite(this.turn), this.board.occupied).nonEmpty()) targets = targets.without(to);
        }
      } else if (ctx.checkers.nonEmpty()) {
        const checker = ctx.checkers.singleSquare();
        targets = checker === void 0 ? SquareSet.empty() : targets.intersect(between(ctx.king, checker));
      }
      if (role === "pawn") targets = targets.diff(SquareSet.backranks());
      const enemyKing = this.board.kingOf(opposite(this.turn));
      if (this.noCheckDrops && enemyKing !== void 0) {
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
      if (!move.role) this.pockets = void 0;
      super.play(move);
      this.pockets = pockets;
      if (move.role) this.halfmoves = 0;
    }
  };

  // maia-chess.mjs
  var PROMOTION_CHANNELS = { queen: 0, rook: 1, bishop: 2, knight: 3 };
  var PROMOTION_ROLES = Object.keys(PROMOTION_CHANNELS);
  var DEFAULT_MAIA_STYLE = Object.freeze({ aggression: 50, defense: 50, sacrifice: 50, risk: 50, exchanges: 50 });
  function positionToFen(position) {
    return makeFen(position.toSetup());
  }
  function getLegalMoves(position) {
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
  function squareName(square) {
    return makeSquare(square);
  }

  // deployment-game.mjs
  var names = { king: "K\xF6nig", queen: "Dame", rook: "Turm", bishop: "L\xE4ufer", knight: "Springer", pawn: "Bauer" };
  var setup = document.querySelector("#setup-screen");
  var elo = setup.elements.elo;
  var { min, max, step, initial } = DEPLOYMENT_ELO;
  Object.assign(elo, { min, max, step, value: initial });
  var eloOutput = setup.querySelector("output");
  function showElo() {
    eloOutput.value = elo.value + " Elo";
    elo.setAttribute("aria-valuetext", eloOutput.value);
  }
  elo.addEventListener("input", showElo);
  showElo();
  var setupStorageKey = "deploymentChessSetup";
  var odds = {};
  var settingsTouched = false;
  var game;
  function send(type, data = {}) {
    parent.postMessage({ type: "lfs-maia-" + type, ...data }, "https://lichess.org");
  }
  var pieceSettings = LichessSettings.defaults;
  function renderOdds() {
    const playerGives = setup.elements.side.value === "player";
    const color = setup.elements.color.value;
    const letters = { queen: "q", rook: "r", bishop: "b", knight: "n", pawn: "p" };
    setup.querySelector("legend").textContent = playerGives ? "Figurenvorgabe \xB7 Diese Figuren fehlen dir" : "Figurenvorgabe \xB7 Diese Figuren fehlen dem Bot";
    renderFigureOdds(
      document.querySelector("#lc0-odds"),
      odds,
      playerGives && color !== "random" ? opposite(color) : color,
      pieceSettings,
      (side, role) => chrome.runtime.getURL(LichessSettings.getPieceAsset(pieceSettings, side[0], letters[role])),
      (next) => {
        odds = next;
        settingsTouched = true;
        renderOdds();
      }
    );
  }
  setup.onchange = () => {
    settingsTouched = true;
    renderOdds();
  };
  elo.addEventListener("input", () => {
    settingsTouched = true;
  });
  document.querySelector("#close").onclick = () => send("close");
  renderOdds();
  var setupLoaded = chrome.storage.local.get([...Object.keys(pieceSettings), setupStorageKey]).then((stored) => {
    pieceSettings = LichessSettings.normalize(stored);
    const saved = stored[setupStorageKey];
    if (!settingsTouched && saved && typeof saved === "object") {
      if (["white", "black", "random"].includes(saved.color)) setup.elements.color.value = saved.color;
      if (["bot", "player"].includes(saved.side)) setup.elements.side.value = saved.side;
      if (Number.isFinite(saved.elo)) elo.value = Math.max(min, Math.min(max, saved.elo));
      const limits = { queen: 1, rook: 2, bishop: 2, knight: 2, pawn: 8 };
      for (const [role, limit] of Object.entries(limits)) {
        const count = saved.odds?.[role];
        if (Number.isInteger(count) && count >= 0 && count <= limit) odds[role] = count;
      }
      setup.elements.noCheckDrops.checked = saved.noCheckDrops === true;
      showElo();
    }
    renderOdds();
  }).catch(() => {
    renderOdds();
  });
  setup.onsubmit = async (event) => {
    event.preventDefault();
    await setupLoaded;
    const data = new FormData(setup);
    void chrome.storage.local.set({ [setupStorageKey]: {
      color: data.get("color"),
      side: data.get("side"),
      elo: Number(data.get("elo")),
      noCheckDrops: data.has("noCheckDrops"),
      odds: { ...odds }
    } });
    const player = data.get("color") === "random" ? Math.random() < 0.5 ? "white" : "black" : data.get("color");
    const position = Deployment.fromFen(void 0, data.has("noCheckDrops"));
    const side = data.get("side");
    const giver = side === "player" ? player : opposite(player);
    for (const [role, count] of Object.entries(odds)) position.pockets[giver][role] -= count;
    game = { player, elo: Number(data.get("elo")), line: [{ position }], view: 0, previewGame: "bot:" + crypto.randomUUID() };
    send("game-started");
    advance();
  };
  function advance(view = game.line.length - 1) {
    game.view = view;
    const { position } = game.line.at(-1);
    const key = (pos) => positionToFen(pos).split(" ").slice(0, 4).join(" ");
    const current = key(position);
    const repeated = game.line.filter((entry) => key(entry.position) === current).length >= 3;
    const outcome = position.outcome();
    game.end = null;
    game.error = null;
    game.promotions = null;
    resetSelection();
    if (outcome || repeated || position.halfmoves >= 100) {
      game.end = {
        reason: outcome?.winner ? "mate" : position.isStalemate() ? "stalemate" : "draw",
        winner: outcome?.winner ?? "draw"
      };
    }
    render();
    if (!game.end && position.turn !== game.player) void search(game);
  }
  async function search(current) {
    const token = current.search = {};
    current.error = null;
    render();
    try {
      const result = await chrome.runtime.sendMessage({
        type: "deployment-search",
        elo: current.elo,
        noCheckDrops: current.line[0].position.noCheckDrops,
        fen: positionToFen(current.line[0].position),
        history: current.line.slice(1).map((entry) => makeUci(entry.move))
      });
      if (game !== current || current.search !== token || current.end) return;
      if (!result?.move) throw new Error(result?.error || "Engine nicht erreichbar");
      play(parseUci(result.move), current.line.length - 1, current.view < current.line.length - 1);
    } catch (error) {
      if (game !== current || current.search !== token || current.end) return;
      current.error = error.message;
      render();
    }
  }
  function play(move, from = game.view, keepView = false) {
    const position = game.line[from].position.clone();
    if (!move || !position.isLegal(move)) throw new Error("Ung\xFCltiger Zug");
    const san = makeSan(position, move);
    position.play(move);
    game.search = null;
    game.line.splice(from + 1);
    game.line.push({ position, move, san });
    send("sound", { san });
    advance(keepView ? game.view : game.line.length - 1);
  }
  function resetSelection() {
    const { position } = game.line[game.view];
    game.role = position.pockets[position.turn].king ? "king" : null;
  }
  function playable() {
    if (game.review) return false;
    const { position } = game.line[game.view];
    return position.turn === game.player && (game.view < game.line.length - 1 || !game.end);
  }
  function render() {
    const { player, view, line, end, role, promotions } = game;
    const { position, move } = line[view];
    const live = view === line.length - 1;
    const enabled = playable() && !promotions;
    const reserve = {};
    for (const color of ["white", "black"]) {
      reserve[color] = DEPLOYMENT_ROLES.map((piece) => ({
        role: piece,
        label: names[piece],
        count: position.pockets[color][piece],
        selected: enabled && color === position.turn && role === piece,
        enabled: enabled && color === player && position.dropTargets(piece).nonEmpty()
      }));
    }
    const dests = /* @__PURE__ */ new Map();
    if (enabled && !role) {
      for (const candidate of getLegalMoves(position)) {
        const from = squareName(candidate.from);
        const to = squareName(candidate.to);
        if (!dests.has(from)) dests.set(from, []);
        if (!dests.get(from).includes(to)) dests.get(from).push(to);
      }
    }
    send("board-state", {
      previewGame: game.previewGame,
      previewNode: view,
      fen: positionToFen(position).replace(/\[.*\]/, ""),
      variant: "deploymentchess",
      orientation: player,
      turn: position.turn,
      check: position.isCheck(),
      reserve,
      lastMove: move ? [move.from, move.to].filter(Number.isInteger).map(squareName) : null,
      color: enabled ? player : void 0,
      dests: [...dests],
      endgame: live ? end : null,
      dropTargets: enabled && role ? [...position.dropTargets(role)].map(squareName) : [],
      promotion: promotions?.map((m) => names[m.promotion]),
      promotionPieces: promotions?.map((m) => m.promotion),
      promotionSquare: promotions && squareName(promotions[0].to),
      pendingPromotion: !!promotions
    });
    let status = "Fairy-Stockfish rechnet \u2026";
    if (!live) status = "Partieverlauf";
    else if (end) status = end.winner === "draw" ? end.reason === "stalemate" ? "Patt" : "Remis" : end.winner === player ? "Schachmatt \xB7 Du gewinnst" : end.reason === "resign" ? "Aufgegeben" : "Schachmatt \xB7 Du verlierst";
    else if (game.error) status = game.error;
    else if (playable()) status = role === "king" ? "K\xF6nig platzieren" : position.isCheck() ? "Schach" : "Dein Zug";
    if (game.review) status = "Analyse: " + (game.review.results.get(view) ?? game.review.error ?? "Fairy-Stockfish rechnet \u2026");
    send("table", {
      reviewData: game.review && { completed: game.review.results.size, total: line.length, report: game.review.report, error: game.review.error, deep: game.review.deep },
      deploymentReview: game.review ? "active" : end ? "available" : null,
      status: "Platzierschach \xB7 " + status,
      moves: line.slice(1).map((entry) => entry.san),
      ply: view,
      resign: !end,
      undo: !end && line.length > (player === "white" ? 1 : 2),
      retry: !!game.error && !end,
      choices: []
    });
  }
  window.addEventListener("message", (event) => {
    if (event.source !== parent || event.origin !== "https://lichess.org") return;
    const { type, action, index, role, square, from, to } = event.data ?? {};
    if (type === "lfs-maia-theme") {
      document.documentElement.style.setProperty("--maia-font-family", event.data.fontFamily);
      document.documentElement.classList.toggle("light", !!event.data.light);
      for (const [key, value] of Object.entries(event.data.variables)) {
        if (/^--(c|lfs)-/.test(key) && CSS.supports("color", value)) document.documentElement.style.setProperty(key, value);
      }
      return;
    }
    if (!game) return;
    const { position } = game.line[game.view];
    if (type === "lfs-maia-board-ready") render();
    else if (type === "lfs-maia-table-action") {
      if (action === "back") {
        game = null;
        send("setup");
        return;
      }
      if (action === "deployment-review" && game.end) {
        game.review = game.review ? null : { results: /* @__PURE__ */ new Map() };
        if (game.review) game.view = 0;
        resetSelection();
      } else if (action === "deployment-review-deep" && game.review?.report && !game.review.deep) {
        game.review = { results: /* @__PURE__ */ new Map(), deep: true };
      } else if (action === "view" && Number.isInteger(index) && game.line[index]) {
        if (game.view === index) return;
        game.view = index;
        game.promotions = null;
        resetSelection();
      } else if (action === "resign" && !game.end) {
        game.end = { reason: "resign", winner: opposite(game.player) };
        game.view = game.line.length - 1;
        game.promotions = null;
      } else if (action === "undo" && !game.end) {
        const count = game.line.at(-1).position.turn === game.player ? 2 : 1;
        if (game.line.length <= count) return;
        game.search = null;
        game.line.splice(-count);
        return advance();
      } else if (action === "retry" && game.error && !game.end) return void search(game);
      else if (action === "promotion" && playable() && game.promotions?.[index]) return play(game.promotions[index]);
      render();
      if (game.review) void runReview(game);
    } else if (playable() && !game.promotions) {
      if (type === "lfs-maia-reserve-role" && DEPLOYMENT_ROLES.includes(role) && position.dropTargets(role).nonEmpty()) {
        game.role = game.role === role && role !== "king" ? null : role;
        render();
      } else if (type === "lfs-maia-drop-square" && game.role && /^[a-h][1-8]$/.test(square)) {
        const target = parseSquare(square);
        if (position.dropTargets(game.role).has(target)) play({ role: game.role, to: target });
      } else if (type === "lfs-maia-board-move" && !game.role) {
        const { preview, promotion } = event.data;
        if (preview && (preview.game !== game.previewGame || preview.node !== game.view || preview.fen !== positionToFen(position).replace(/\[.*\]/, ""))) return;
        const matches = getLegalMoves(position).filter((m) => squareName(m.from) === from && squareName(m.to) === to && (!promotion || m.promotion === promotion));
        if (matches.length === 1) return play(matches[0]);
        if (matches.length) game.promotions = matches;
        render();
      }
    }
  });
  async function runReview(current) {
    const { review, line } = current;
    if (review.running || review.report || review.error) return;
    review.running = true;
    const active = () => game === current && current.review === review;
    const nodes = line.map(({ position, move, san }, ply) => ({
      id: String(ply),
      ply,
      fen: positionToFen(position),
      san,
      uci: move && makeUci(move)
    }));
    const evaluations = [];
    try {
      while (active() && review.results.size < nodes.length) {
        const index = review.results.has(current.view) ? nodes.findIndex((node) => !review.results.has(node.ply)) : current.view;
        const position = line[index].position;
        const outcome = position.outcome();
        if (outcome || index === nodes.length - 1 && current.end.winner === "draw") {
          evaluations[index] = outcome?.winner ? { mate: outcome.winner === "white" ? 1 : -1 } : { cp: 0 };
          review.results.set(index, "Partieende");
        } else {
          const response = await chrome.runtime.sendMessage({
            type: "deployment-search",
            analyze: true,
            deep: review.deep,
            noCheckDrops: line[0].position.noCheckDrops,
            fen: nodes[0].fen,
            history: nodes.slice(1, index + 1).map((node) => node.uci)
          });
          if (!active()) return;
          const { pv, score, unit, depth } = response?.analysis ?? {};
          if (!Number.isFinite(score)) throw new Error(response?.error ?? "Keine Stellungsbewertung erhalten.");
          const whiteScore = position.turn === "white" ? score : -score;
          evaluations[index] = { [unit === "mate" ? "mate" : "cp"]: whiteScore, pvs: [{ moves: pv ?? [] }] };
          const preview = position.clone();
          const moves = [];
          for (const uci of (pv ?? []).slice(0, 7)) {
            const move = parseUci(uci);
            if (!move || !preview.isLegal(move)) break;
            moves.push(makeSan(preview, move));
            preview.play(move);
          }
          const value = unit === "mate" ? "Matt " + whiteScore : new Intl.NumberFormat("de", { signDisplay: "always", minimumFractionDigits: 2 }).format(whiteScore / 100);
          review.results.set(index, [value, "Tiefe " + depth, moves.join(" ")].join(" | "));
        }
        render();
      }
      if (!active()) return;
      const { pockets } = line[0].position;
      const hasOdds = DEPLOYMENT_ROLES.some((role) => pockets.white[role] !== pockets.black[role]);
      const baseline = hasOdds ? evaluations[0].cp ?? 0 : 0;
      const { tree, analysis } = makeReview(nodes, evaluations, "Fairy-Stockfish", false, void 0, {
        baseline,
        positionFromFen: (fen) => Deployment.fromFen(fen, line[0].position.noCheckDrops),
        division: { plies: nodes.length - 1 }
      });
      const symbols = [];
      for (let node = tree; node; node = node.children.find((child) => !child.comp)) {
        symbols[node.ply] = node.glyphs?.[0] ?? null;
      }
      review.report = {
        white: analysis.white,
        black: analysis.black,
        symbols,
        baseline,
        mates: evaluations.map((entry) => entry.mate),
        scores: evaluations.map(({ cp, mate }) => cp === void 0 ? Math.sign(mate) * 1e3 : cp - baseline)
      };
    } catch (error) {
      review.error = error.message;
    } finally {
      review.running = false;
      if (active()) render();
    }
  }
})();
