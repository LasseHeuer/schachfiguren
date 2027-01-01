(globalThis.LichessFigurensetsWhenAllowed ?? (start => start()))(() => {
(() => {
  function getLayer(element) {
    const value = Number.parseInt(getComputedStyle(element).zIndex, 10);
    return Number.isFinite(value) ? value : null;
  }

  function setLayer(svg, layer) {
    if (layer === null) {
      if (svg.style.getPropertyValue("z-index")) svg.style.removeProperty("z-index");
      return;
    }
    const value = String(layer);
    if (svg.style.getPropertyValue("z-index") !== value || svg.style.getPropertyPriority("z-index") !== "important") {
      svg.style.setProperty("z-index", value, "important");
    }
  }

  function precedes(element, reference) {
    return Boolean(element.compareDocumentPosition(reference) & Node.DOCUMENT_POSITION_FOLLOWING);
  }

  function getBoardPoint(board, element, boardRect = board.getBoundingClientRect()) {
    if (!boardRect.width || !boardRect.height) return null;
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: ((rect.left + rect.width / 2 - boardRect.left) / boardRect.width) * 8,
      y: ((rect.top + rect.height / 2 - boardRect.top) / boardRect.height) * 8
    };
  }

  function measureLayers(board) {
    let highestSquareLayer = null, lowestPieceLayer = null, highestPieceLayer = null;
    const pieces = [], squares = [];
    for (const element of board.children) {
      if (element.localName === "piece") {
        pieces.push(element);
        const z = getLayer(element);
        if (z === null) continue;
        if (lowestPieceLayer === null || z < lowestPieceLayer) lowestPieceLayer = z;
        if (highestPieceLayer === null || z > highestPieceLayer) highestPieceLayer = z;
      } else if (element.localName === "square") {
        squares.push(element);
        const z = getLayer(element);
        if (z !== null && (highestSquareLayer === null || z > highestSquareLayer)) highestSquareLayer = z;
      }
    }
    const between = highestSquareLayer === null
      ? lowestPieceLayer === null ? null : lowestPieceLayer - 1
      : lowestPieceLayer === null ? highestSquareLayer : Math.max(highestSquareLayer, lowestPieceLayer - 1);
    return { squares, pieces, between, above: highestPieceLayer === null ? null : highestPieceLayer + 1 };
  }

  function place(board, svg, layer, frame = {}) {
    const { pieces, squares, between, above } = frame.layers ??= measureLayers(board);
    if (svg.dataset.lfsBoardOverlay !== layer) svg.dataset.lfsBoardOverlay = layer;
    if (layer === "above-pieces") {
      setLayer(svg, above);
      if (svg.parentNode !== board || pieces.some(piece => !precedes(piece, svg))
        || squares.some(square => !precedes(square, svg))) board.append(svg);
      return svg;
    }

    setLayer(svg, between);
    const firstPiece = pieces[0];
    if (firstPiece && (svg.parentNode !== board || !precedes(svg, firstPiece))) board.insertBefore(svg, firstPiece);
    else if (!firstPiece && (svg.parentNode !== board || squares.some(square => !precedes(square, svg)))) board.append(svg);
    return svg;
  }

  function getIconMenu() {
    let menu = document.getElementById("lfs-board-icon-menu");
    if (!menu) {
      menu = document.createElement("div");
      menu.id = "lfs-board-icon-menu";
      menu.setAttribute("role", "group");
      menu.setAttribute("aria-label", "Brettaktionen");
      document.body.append(menu);
    }
    return menu;
  }

  globalThis.LichessBoardOverlay = { getBoardPoint, place, getIconMenu };
})();
});
