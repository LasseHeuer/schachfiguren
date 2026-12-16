(() => {
  // lc0-game-models.mjs
  var LC0_MODELS = {
    "11258-96x8-se": "Pr\xE4zise Taktik, solides Positionsspiel \xB7 ca. 2150\u20132250 Elo",
    "evilgyal-6": "Chaotisch, gambitfreudig \xB7 ca. 1700\u20131800 Elo",
    "mean-girl-8": "Aggressiv, ungew\xF6hnliche Opfer \xB7 ca. 1200\u20131400 Elo",
    "tiny-gyal": "Anf\xE4ngerfreundlich, macht viele Fehler \xB7 ca. 800\u20131000 Elo",
    "t70-703810": "Klassisches Leela-Selbstspiel \xB7 ca. 2200\u20132350 Elo",
    t42850: "Strategisch, tiefes Positionsspiel \xB7 ca. 2525\u20132581 STS",
    "t71-frc": "Fischer Random \xB7 ca. 2500 Elo"
  };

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
        const step = parseInt(c, 10);
        if (step > 0)
          file += step;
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
  var makeFen = (setup, opts) => [
    makeBoardFen(setup.board) + (setup.pockets ? `[${makePockets(setup.pockets)}]` : ""),
    setup.turn[0],
    makeCastlingFen(setup.board, setup.castlingRights),
    defined(setup.epSquare) ? makeSquare(setup.epSquare) : "-",
    ...setup.remainingChecks ? [makeRemainingChecks(setup.remainingChecks)] : [],
    ...(opts === null || opts === void 0 ? void 0 : opts.epd) ? [] : [Math.max(0, Math.min(setup.halfmoves, 9999)), Math.max(1, Math.min(setup.fullmoves, 9999))]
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
    static fromSetup(setup) {
      const castles = _Castles.empty();
      const rooks = setup.castlingRights.intersect(setup.board.rook);
      for (const color of COLORS) {
        const backrank = SquareSet.backrank(color);
        const king = setup.board.kingOf(color);
        if (!defined(king) || !backrank.has(king))
          continue;
        const side = rooks.intersect(setup.board[color]).intersect(backrank);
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
    setupUnchecked(setup) {
      this.board = setup.board.clone();
      this.board.promoted = SquareSet.empty();
      this.pockets = void 0;
      this.turn = setup.turn;
      this.castles = Castles.fromSetup(setup);
      this.epSquare = validEpSquare(this, setup.epSquare);
      this.remainingChecks = void 0;
      this.halfmoves = setup.halfmoves;
      this.fullmoves = setup.fullmoves;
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
        const step = square + delta;
        if (0 <= step && step < 64 && !this.board.occupied.has(step)) {
          pseudo = pseudo.with(step);
          const canDoubleStep = this.turn === "white" ? square < 16 : square >= 64 - 16;
          const doubleStep = step + delta;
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
    static fromSetup(setup) {
      const pos = new this();
      pos.setupUnchecked(setup);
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
  var clamp = (x, min, max) => Math.min(max, Math.max(min, x));
  function modelEval(node, value) {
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
        id: scalachessCharPair(move),
        ply: parent.ply + index + 1,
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
  function clearReview(ctrl) {
    ctrl.tree.walkUntilTrue((node) => {
      delete node.eval;
      if (node.glyphs) node.glyphs = node.glyphs.filter((glyph) => !glyph.comp);
      return false;
    });
    delete ctrl.data.analysis;
  }

  // bot-analysis-main.mjs
  var sessionId = new URLSearchParams(location.search).get("lfs-bot-analysis");
  if (location.pathname === "/analysis" && sessionId) {
    document.addEventListener("lfs-bot-analysis-session", (event) => {
      void mount(JSON.parse(event.detail)).catch((error) => {
        const status = document.createElement("p");
        status.setAttribute("role", "alert");
        status.textContent = "Lokale Bot-Analyse: " + error.message;
        (document.querySelector("main") || document.body).append(status);
      });
    }, { once: true });
    const request = () => document.dispatchEvent(new Event("lfs-bot-analysis-request"));
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", request, { once: true });
    else request();
  }
  async function nativeAnalysis() {
    for (let attempt = 0; attempt < 160; attempt++) {
      const ctrl = (typeof site === "undefined" ? window.site : site)?.analysis;
      if (ctrl?.asyncReady && ctrl.chessground && ctrl.changePgn) return ctrl;
      await new Promise((resolve) => setTimeout(resolve, 125));
    }
    throw new Error("Das Lichess-Analysebrett konnte nicht geladen werden.");
  }
  function localOnly(ctrl) {
    const blockCache = () => {
      if (!ctrl.evalCache) return;
      ctrl.evalCache.fetch = () => {
      };
      ctrl.evalCache.onLocalCeval = () => {
      };
      ctrl.evalCache.onCloudEval = () => {
      };
    };
    if (typeof ctrl.instanciateEvalCache === "function") {
      const makeCache = ctrl.instanciateEvalCache.bind(ctrl);
      ctrl.instanciateEvalCache = () => {
        makeCache();
        blockCache();
      };
    }
    blockCache();
    const init = ctrl.initCeval.bind(ctrl);
    ctrl.initCeval = (options) => init({ ...options, externalEngines: [] });
    return blockCache;
  }
  function modelProvider() {
    const originOf = (frame) => frame.src.slice(0, frame.src.lastIndexOf("/"));
    let loading;
    const pending = /* @__PURE__ */ new Map();
    let nextId = 0;
    window.addEventListener("message", (event) => {
      const frame = document.getElementById("lfs-bot-analysis-model");
      if (!frame || event.source !== frame.contentWindow || event.origin !== originOf(frame) || event.data?.type !== "lfs-model-result") return;
      pending.get(event.data.id)?.(event.data);
    });
    const stop = () => {
      const frame = document.getElementById("lfs-bot-analysis-model");
      if (frame) frame.contentWindow.postMessage({ type: "lfs-model-stop" }, originOf(frame));
      for (const resolve of pending.values()) resolve({ error: "Analyse abgebrochen." });
    };
    async function evaluate(model, nodes, signal) {
      signal?.throwIfAborted();
      loading ??= new Promise((resolve) => {
        document.addEventListener("lfs-bot-analysis-model-ready", resolve, { once: true });
        document.dispatchEvent(new Event("lfs-bot-analysis-model"));
      });
      await loading;
      signal?.throwIfAborted();
      const frame = document.getElementById("lfs-bot-analysis-model");
      const id = ++nextId;
      const data = await new Promise((resolve) => {
        const timer = setTimeout(() => finish({ error: "Zeitlimit beim Laden oder Berechnen des Modells." }), 9e4);
        const abort = () => finish({ error: "Analyse abgebrochen." });
        function finish(result) {
          clearTimeout(timer);
          pending.delete(id);
          signal?.removeEventListener("abort", abort);
          resolve(result);
        }
        signal?.addEventListener("abort", abort, { once: true });
        pending.set(id, finish);
        frame.contentWindow.postMessage(
          { type: "lfs-model-position", model, id, history: nodes.map((node) => node.fen) },
          originOf(frame)
        );
      });
      if (data.error) throw new Error(data.error);
      return data.result;
    }
    return { evaluate, stop };
  }
  function stockfishProvider(ctrl) {
    let receive;
    const engine = new ctrl.ceval.constructor({
      variant: ctrl.data.game.variant,
      initialFen: ctrl.data.game.initialFen,
      externalEngines: [],
      emit: (ev) => {
        if (!ev || ev.bestmove) receive?.(ev);
      },
      redraw: () => {
      },
      onUciHover: () => {
      },
      localEval: () => null,
      custom: { canBackground: true, search: () => ({ by: { nodes: 3e5 }, multiPv: 1 }) }
    });
    return {
      evaluate(nodes, signal) {
        signal.throwIfAborted();
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => finish(new Error("Stockfish hat das Zeitlimit erreicht.")), 9e4);
          const abort = () => finish(signal.reason);
          function finish(error, ev) {
            clearTimeout(timer);
            signal.removeEventListener("abort", abort);
            receive = void 0;
            engine.reset();
            if (error) reject(error);
            else resolve(ev);
          }
          signal.addEventListener("abort", abort, { once: true });
          receive = (ev) => finish(ev ? void 0 : new Error("Stockfish konnte nicht rechnen."), ev);
          if (!engine.start(nodes.slice(1).map((node) => node.id).join(""), nodes)) receive();
        });
      },
      stop: () => engine.unload?.()
    };
  }
  function button(label) {
    const element = document.createElement("button");
    element.type = "button";
    element.className = "button button-empty";
    element.textContent = label;
    return element;
  }
  function modelArrows(moves) {
    const arrows = [];
    for (const { uci } of moves.slice(0, 3)) {
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) continue;
      const orig = uci.slice(0, 2);
      const dest = uci.slice(2, 4);
      if (orig !== dest && !arrows.some((arrow) => arrow.orig === orig && arrow.dest === dest)) {
        arrows.push(arrows.length === 0 ? { orig, dest, brush: "paleBlue" } : { orig, dest, brush: "paleGrey", modifiers: { lineWidth: 7 } });
      }
    }
    return arrows;
  }
  function modelCandidates(fen, moves, play) {
    const box = document.createElement("div");
    box.className = "pv_box lfs-bot-analysis-candidates";
    box.dataset.fen = fen;
    const position = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    for (const { uci, probability } of moves.slice(0, 3)) {
      const move = parseUci(uci);
      if (!move || !position.isLegal(move)) continue;
      const next = position.clone();
      const san = makeSanAndPlay(next, move);
      const row = document.createElement("div");
      row.className = "pv";
      const score = document.createElement("strong");
      const choice = button(`${san} \xB7 ${(probability * 100).toFixed(1)} %`);
      choice.onclick = () => play(uci);
      score.append(choice);
      const preview = document.createElement("span");
      preview.className = "pv-san";
      preview.textContent = san;
      preview.dataset.board = `${makeFen(next.toSetup())}|${uci}`;
      row.append(score, preview);
      box.append(row);
    }
    return box;
  }
  async function mount(session) {
    if (session?.id !== sessionId) {
      await nativeAnalysis();
      throw new Error("Diese Bot-Partie ist in diesem Tab nicht mehr verf\xFCgbar.");
    }
    const ctrl = await nativeAnalysis();
    const blockCache = localOnly(ctrl);
    ctrl.ceval.reset();
    const data = ctrl.changePgn(session.pgn, false);
    if (!data) throw new Error("Die Partie konnte nicht gelesen werden.");
    data.orientation = session.color;
    data.externalEngines = [];
    const namesByColor = Object.fromEntries(["white", "black"].map((color) => {
      const header = session.pgn.match(color === "white" ? /^\[White "(.+)"\]/m : /^\[Black "(.+)"\]/m)?.[1];
      return [color, session.names?.[color] || header || "Spieler"];
    }));
    for (const player of [data.player, data.opponent]) {
      player.name = namesByColor[player.color];
    }
    const result = session.pgn.match(/^\[Result "(1-0|0-1|1\/2-1\/2)"\]/m)?.[1];
    if (result) {
      const statuses = { mate: 30, resign: 31, stalemate: 32, draw: 34 };
      const name = Object.hasOwn(statuses, session.endReason) ? session.endReason : result === "1/2-1/2" ? "draw" : "resign";
      data.game.status = { id: statuses[name], name };
      data.game.winner = result === "1-0" ? "white" : result === "0-1" ? "black" : void 0;
    }
    ctrl.reloadData(data, false);
    blockCache();
    ctrl.jumpToMain(ctrl.tree.lastPly());
    ctrl.redraw();
    const originalNodes = ctrl.mainline.slice();
    const nativeJumpToIndex = ctrl.jumpToIndex.bind(ctrl);
    ctrl.jumpToIndex = (index) => {
      if (ctrl.tree.root !== originalNodes[0]) return nativeJumpToIndex(index);
      if (!Number.isInteger(index) || index < 0 || index >= originalNodes.length - 1) return;
      const path = originalNodes.slice(1, index + 2).map((node) => node.id).join("");
      if (!ctrl.tree.pathExists(path)) return;
      ctrl.userJump(path);
      ctrl.redraw();
    };
    const model = modelProvider();
    const originalCeval = ctrl.cevalEnabled.bind(ctrl);
    const originalStart = ctrl.startCevalIfEnabled.bind(ctrl);
    let selected = "stockfish";
    ctrl.cevalEnabled = (...args) => selected === "stockfish" ? originalCeval(...args) : false;
    ctrl.startCevalIfEnabled = () => {
      if (selected === "stockfish") originalStart();
    };
    const engineSelect = document.createElement("select");
    engineSelect.setAttribute("aria-label", "Lokale Analyse-Engine");
    const names = { stockfish: "Stockfish", maia: "Maia 3", nova: "NovaChess" };
    for (const [id, label] of Object.entries(LC0_MODELS)) {
      if (ctrl.variantKey === "chess960" === (id === "t71-frc")) names[id] = `LC0 \xB7 ${id} \xB7 ${label}`;
    }
    for (const [value, label] of Object.entries(names)) engineSelect.add(new Option(label, value));
    const engineRow = document.createElement("div");
    engineRow.className = "lfs-bot-analysis-engine";
    const engineLabel = document.createElement("label");
    engineLabel.textContent = "Analyse-Engine ";
    engineLabel.append(engineSelect);
    engineRow.append(engineLabel);
    const suggestions = document.createElement("div");
    suggestions.className = "lfs-bot-analysis-suggestions";
    suggestions.setAttribute("aria-live", "polite");
    suggestions.hidden = true;
    const formats = document.createElement("details");
    formats.className = "lfs-bot-analysis-formats";
    const formatsLabel = document.createElement("summary");
    formatsLabel.textContent = "FEN und PGN";
    formatsLabel.setAttribute("aria-controls", "lfs-bot-analysis-copyables");
    formats.append(formatsLabel);
    document.documentElement.dataset.lfsBotAnalysis = "";
    const playerLabels = ["top", "bottom"].map((side) => {
      const label = document.createElement("span");
      label.className = "lfs-bot-analysis-player-name";
      return [side, label];
    });
    const panel = document.createElement("section");
    panel.className = "lfs-bot-analysis-review";
    const run = button("Analyse starten");
    engineRow.append(run);
    run.disabled = originalNodes.length < 2;
    const progress = document.createElement("div");
    progress.setAttribute("role", "status");
    engineRow.append(progress);
    const chartBox = document.createElement("div");
    chartBox.className = "analysis-chart";
    const canvas = document.createElement("canvas");
    chartBox.append(canvas);
    panel.hidden = true;
    panel.append(chartBox);
    document.querySelector(".analyse__underboard")?.prepend(panel);
    let review;
    let positionRequest;
    let lastNode;
    let predictions = /* @__PURE__ */ new Map();
    let chart;
    const sameGame = () => ctrl.tree.root === originalNodes[0];
    let shownArrows;
    const nativeAutoShapes = ctrl.setAutoShapes.bind(ctrl);
    ctrl.setAutoShapes = () => {
      nativeAutoShapes();
      const ground = ctrl.chessground;
      if (!ground || site.blindMode || !sameGame() || selected === "stockfish" || shownArrows?.node !== ctrl.node || shownArrows.path !== ctrl.path || ctrl.showBestMoveArrows?.() === false) return;
      const existing = ground.state.drawable.autoShapes ?? [];
      const arrows = shownArrows.arrows;
      ground.setAutoShapes([
        ...existing.filter((shape) => !arrows.some((arrow) => arrow.orig === shape.orig && arrow.dest === shape.dest)),
        ...arrows
      ]);
    };
    const notify = (phase, detail) => document.dispatchEvent(new CustomEvent(`lfs-bot-analysis-${phase}`, { detail }));
    let observedPath;
    async function updatePosition() {
      const tools = document.querySelector(".analyse__tools");
      const underboard = document.querySelector(".analyse__underboard");
      const side = document.querySelector(".analyse__side");
      const host = side ?? tools ?? underboard ?? ctrl.element;
      if (host && engineRow.parentElement !== host) host.prepend(engineRow);
      if (tools && suggestions.parentElement !== tools) tools.prepend(suggestions);
      const copyables = underboard?.querySelector(":scope > .copyables");
      formats.hidden = !copyables;
      if (copyables) {
        copyables.id = "lfs-bot-analysis-copyables";
        if (formats.nextElementSibling !== copyables) copyables.before(formats);
      }
      const variantMenu = side && Array.from(side.children).find((child) => child.querySelector('a[href="/analysis/standard"]') && child.querySelector('a[href="/analysis/chess960"]'));
      variantMenu?.remove();
      const board = document.querySelector(".analyse__board");
      if (board) {
        const bottom = ctrl.bottomColor();
        for (const [position, label] of playerLabels) {
          const color = position === "bottom" ? bottom : bottom === "white" ? "black" : "white";
          const strip = board.querySelector(`.analyse__player_strip.${position}`);
          if (strip && label.parentElement !== strip) strip.prepend(label);
          const name = namesByColor[color];
          if (label.textContent !== name) label.textContent = name;
        }
      }
      if (sameGame() && underboard && panel.parentElement !== underboard) underboard.prepend(panel);
      if (!sameGame()) {
        run.disabled = true;
        panel.hidden = true;
        review?.abort();
        positionRequest?.abort();
        suggestions.hidden = true;
        if (suggestions.firstChild) suggestions.replaceChildren();
        return;
      }
      const node = ctrl.node;
      if (observedPath !== ctrl.path) {
        observedPath = ctrl.path;
        notify("position", { fen: node.fen, path: ctrl.path });
      }
      if (lastNode === node || selected === "stockfish") return;
      lastNode = node;
      positionRequest?.abort();
      shownArrows = void 0;
      ctrl.setAutoShapes();
      const engine = selected;
      const request = new AbortController();
      positionRequest = request;
      suggestions.replaceChildren();
      suggestions.hidden = true;
      if (node.outcome()) return;
      if (review && !predictions.has(node)) return;
      suggestions.hidden = false;
      suggestions.textContent = `${names[engine]} rechnet\u2026`;
      try {
        const prediction = predictions.get(node) ?? await model.evaluate(engine, ctrl.nodeList, request.signal);
        if (request.signal.aborted || ctrl.node !== node || selected !== engine) return;
        shownArrows = { node, path: ctrl.path, arrows: modelArrows(prediction.moves) };
        ctrl.setAutoShapes();
        suggestions.replaceChildren();
        if (prediction.wdl) {
          const [win2, draw, loss] = prediction.wdl.map((value) => Math.round(value * 100));
          suggestions.append(`Sieg ${win2} % \xB7 Remis ${draw} % \xB7 Niederlage ${loss} % `);
        } else if (Number.isFinite(prediction.value)) {
          suggestions.append(`Erwarteter Punktanteil ${Math.round((1 + prediction.value) * 50)} % `);
        }
        suggestions.append(modelCandidates(node.fen, prediction.moves, (uci) => {
          if (ctrl.node !== node || selected !== engine) return;
          ctrl.playUci(uci);
          ctrl.redraw();
          void updatePosition();
        }));
        const played = originalNodes[originalNodes.indexOf(node) + 1];
        if (originalNodes.includes(node) && played) {
          const chance = prediction.moves.find((move) => move.uci === played.uci)?.probability;
          if (chance !== void 0) suggestions.append(` Gespielt: ${played.san} (${(chance * 100).toFixed(1)} %)`);
        }
      } catch (error) {
        if (!request.signal.aborted) suggestions.textContent = error.message;
      }
    }
    engineSelect.onchange = () => {
      review?.abort();
      positionRequest?.abort();
      model.stop();
      predictions = /* @__PURE__ */ new Map();
      lastNode = void 0;
      selected = engineSelect.value;
      shownArrows = void 0;
      ctrl.ceval.reset();
      if (sameGame()) clearReview(ctrl);
      panel.hidden = true;
      progress.textContent = "";
      suggestions.hidden = true;
      suggestions.replaceChildren();
      if (selected === "stockfish") ctrl.startCevalIfEnabled();
      ctrl.setAutoShapes();
      ctrl.redraw();
      void updatePosition();
    };
    run.onclick = async () => {
      if (review) {
        review.abort();
        return;
      }
      if (!sameGame() || originalNodes.length < 2) return;
      const request = new AbortController();
      review = request;
      positionRequest?.abort();
      lastNode = void 0;
      const engine = selected;
      const modelBased = engine !== "stockfish" && engine !== "nova";
      const source = engine === "nova" ? "Stockfish + NovaChess" : names[engine];
      let stockfish;
      const scores = [];
      run.textContent = "Abbrechen";
      run.blur();
      try {
        if (!modelBased) stockfish = stockfishProvider(ctrl);
        for (const [index, node] of originalNodes.entries()) {
          request.signal.throwIfAborted();
          if (!sameGame()) throw new Error("Die Partie wurde gewechselt.");
          progress.textContent = `${source} \xB7 ${index + 1}/${originalNodes.length}`;
          const outcome = node.outcome();
          if (outcome) {
            scores.push(outcome.winner ? { mate: outcome.winner === "white" ? 1 : -1 } : { cp: 0 });
            continue;
          }
          const history = originalNodes.slice(0, index + 1);
          let prediction;
          if (engine !== "stockfish") {
            prediction = predictions.get(node) ?? await model.evaluate(engine, history, request.signal);
            predictions.set(node, prediction);
          }
          scores.push(modelBased ? { ...modelEval(node, prediction.value), pvs: [{ moves: prediction.moves.slice(0, 1).map((move) => move.uci) }] } : await stockfish.evaluate(history, request.signal));
        }
        request.signal.throwIfAborted();
        const update = makeReview(originalNodes, scores, modelBased ? names[engine] : "Stockfish", modelBased, session.id);
        ctrl.settings.set("showMainlineAnalysis", true);
        ctrl.mergeMainlineAnalysisData(update);
        const charts = chart ? void 0 : await site.asset.loadEsm("chart.game");
        request.signal.throwIfAborted();
        panel.hidden = false;
        if (chart) chart.updateData(ctrl.data, originalNodes);
        else chart = await charts.acpl(canvas, ctrl.data, originalNodes);
        if (request.signal.aborted) {
          panel.hidden = true;
          return;
        }
        chart.selectPly(ctrl.node.ply, ctrl.onMainline);
        const { white, black } = update.analysis;
        const accuracy = (value) => value === void 0 ? "\u2013" : `${value} %`;
        progress.textContent = `${source} \xB7 ${modelBased ? "Modellgenauigkeit" : "Genauigkeit"} Wei\xDF ${accuracy(white.accuracy)} \xB7 Schwarz ${accuracy(black.accuracy)}`;
        lastNode = void 0;
        notify("review", { engine, analysis: update.analysis });
      } catch (error) {
        if (engine === selected) progress.textContent = request.signal.aborted ? "Analyse abgebrochen." : error.message;
      } finally {
        stockfish?.stop();
        review = void 0;
        run.textContent = "Analyse starten";
        run.disabled = !sameGame() || originalNodes.length < 2;
        lastNode = void 0;
        void updatePosition();
      }
    };
    const timer = setInterval(updatePosition, 200);
    window.addEventListener("pagehide", (event) => {
      if (event.persisted) return;
      clearInterval(timer);
      positionRequest?.abort();
      review?.abort();
      model.stop();
    }, { once: true });
    notify("ready", { variant: ctrl.variantKey });
    void updatePosition();
  }
  var deploymentCharts = /* @__PURE__ */ new WeakMap();
  var deploymentChartStyles;
  document.addEventListener("lfs-deployment-chart", async (event) => {
    const canvas = event.target;
    if (!canvas.matches?.(".lfs-deployment-graph-slot canvas#acpl-chart")) return;
    let pending = deploymentCharts.get(canvas);
    if (!pending) {
      pending = mountDeploymentChart(canvas);
      deploymentCharts.set(canvas, pending);
    }
    try {
      const chart = await pending;
      if (canvas.isConnected) chart?.selectPly(Number(canvas.dataset.ply), true);
    } catch (error) {
      if (!canvas.isConnected) return;
      const message = document.createElement("p");
      message.setAttribute("role", "status");
      message.textContent = "Lichess-Bewertungsgraph konnte nicht geladen werden.";
      canvas.replaceWith(message);
      console.warn("Platzierschach-Analyse", error);
    }
  });
  async function mountDeploymentChart(canvas) {
    const host = typeof site === "undefined" ? window.site : site;
    if (!host?.asset?.loadEsm) throw new Error("Lichess chart loader unavailable");
    deploymentChartStyles ??= Promise.resolve().then(() => host.asset.loadCss?.("analyse.free")).catch(() => {
    });
    const { acpl } = await host.asset.loadEsm("chart.game");
    if (!canvas.isConnected) return;
    const nodes = JSON.parse(canvas.dataset.nodes);
    const chart = await acpl(canvas, {
      game: { variant: { key: "deploymentchess" }, division: {} },
      player: { color: "white" },
      opponent: { color: "black" },
      analysis: { partial: false }
    }, nodes);
    chart.options.onClick = (_event, elements) => {
      const point = elements.find((element) => element.datasetIndex === 0);
      if (point) canvas.dispatchEvent(new CustomEvent("lfs-deployment-chart-select", { detail: nodes[point.index + 1].ply }));
    };
    const observer = new MutationObserver(() => {
      if (canvas.isConnected) return;
      observer.disconnect();
      host.pubsub?.off?.("ply", chart.selectPly);
      chart.destroy();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    if (!canvas.isConnected) {
      observer.disconnect();
      host.pubsub?.off?.("ply", chart.selectPly);
      chart.destroy();
    }
    return chart;
  }
})();
