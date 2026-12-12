import { ODDS_ROLES } from "./lc0-game.mjs";

export function renderFigureOdds(container, odds, playerColor, pieceSettings, pieceAssetUrl, onChange) {
  container.replaceChildren();
  for (const [role, [label, max]] of Object.entries(ODDS_ROLES)) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button button-metal";
    const count = Number(odds[role]) || 0;
    const icon = document.createElement("span");
    icon.className = "lc0-odds-piece";
    icon.setAttribute("aria-hidden", "true");
    const active = count > 0;
    const botColor = playerColor === "black" ? "white" : "black";
    const color = active && playerColor !== "random" ? playerColor : botColor;
    button.setAttribute("aria-pressed", String(active));
    icon.style.maskImage = 'url("' + pieceAssetUrl(color, role) + '")';
    if (playerColor !== "random") {
      const pieceColor = pieceSettings[color + "PieceColor"];
      if (pieceColor) button.style.setProperty("--lc0-odds-color", pieceColor);
    }
    const value = document.createElement("span");
    value.textContent = "−" + count;
    button.title = label;
    button.append(icon, value);
    button.setAttribute("aria-label", label + ": " + count + " fehlen. Zum Ändern drücken.");
    button.addEventListener("click", () => {
      onChange({ ...odds, [role]: (count + 1) % (max + 1) });
      container.children[[...Object.keys(ODDS_ROLES)].indexOf(role)]?.focus();
    });
    container.append(button);
  }
}
