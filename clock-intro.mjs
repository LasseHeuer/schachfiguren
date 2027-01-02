// A pair of quarter circles and three straight segments can describe both
// a half dial and a half-board timeline, including bevelled corners.
function halfPath(x, y, radius, rounded, side) {
  const control = rounded ? radius * .55228475 : 0;
  const edge = y * side, bend = (y - radius) * side;
  const end = x - radius;
  return `M${-x} 0 L${-x} ${bend} C${-x} ${bend + side * control} ${-end - control} ${edge} ${-end} ${edge} ` +
    `L${end} ${edge} C${end + control} ${edge} ${x} ${bend + side * control} ${x} ${bend} L${x} 0`;
}

export function createClockIntro(face, settings, orientation, preview = false) {
  const duration = settings.boardFlipClockDurationMs;
  if (!duration || settings.disableAnimations || document.hidden ||
      matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const strength = settings.boardFlipClockEasePercent / 100;
  const x = .25 + .25 * strength, y = .25 * (1 - strength);
  const easing = `cubic-bezier(${x},${y},${1 - x},${1 - y})`;
  function node(parent, tag, attributes) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    parent.append(element);
    return element;
  }
  const svg = node(face, "svg", { class: "lfs-clock-intro", viewBox: "-500 -500 1000 1000", "aria-hidden": "true" });
  svg.style.cssText = "position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:2147483647";
  const color = side => preview ? settings[side + "PieceColor"] :
    `var(--lfs-${side}-piece-color, ${settings[side + "PieceColor"]})`;
  const opponent = orientation === "white" ? "black" : "white";
  const radius = preview ? 106 : 64;
  const scale = radius / 8;
  const details = node(svg, "g", { transform: `scale(${scale})`, fill: color(orientation),
    stroke: color(orientation), "stroke-width": ".65", "stroke-linejoin": "round" });
  node(details, "circle", { r: 8, fill: "var(--c-bg-box, #262626)", stroke: "none" });
  node(details, "path", { d: "M-3 -12H3L2 -10H.9V-8H-.9V-10H-2Z M5 -8L6.5 -9.5L9 -7L7.5 -5.5Z",
    fill: color(opponent), stroke: color(opponent) });
  node(details, "path", { d: "M-5.8 -.55H-4.3V.55H-5.8Z M-.55 4.3H.55V5.8H-.55Z M4.3 -.55H5.8V.55H4.3Z" });
  const hand = node(details, "path", { d: "M0 -6.2L1.1 .2L0 1.6L-1.1 .2Z" });
  hand.animate({ transform: ["rotate(-50deg)", "rotate(310deg)"] }, { duration: 1050, iterations: Infinity });
  const halves = [-1, 1].map(side => node(svg, "path", {
    d: halfPath(radius, radius, radius, true, side), pathLength: 100,
    fill: "none", stroke: color(side < 0 ? opponent : orientation), "stroke-width": scale * 2
  }));
  let end;
  function remove() {
    if (end) end.onfinish = end.oncancel = null;
    for (const animation of svg.getAnimations({ subtree: true })) animation.cancel();
    svg.remove();
  }
  return {
    remove,
    expand(live, target, finish) {
      if (live !== face) live.append(svg);
      const { halfWidth = 495, halfHeight = 495, corner = settings.boardRoundPercent * .625,
        rounded = true, thickness = 10, progress = [100, 100] } = target ?? {};
      details.animate({ opacity: [1, 0] }, { duration: duration * .4, easing: "ease-out", fill: "forwards" });
      halves.forEach((path, i) => {
        const to = halfPath(halfWidth, halfHeight, corner, rounded, i ? 1 : -1);
        end = path.animate([
          { d: `path("${path.getAttribute("d")}")`, strokeWidth: scale * 2, strokeDasharray: "100 100" },
          { d: `path("${to}")`, strokeWidth: thickness, strokeDasharray: progress[i] + " 100" }
        ], { duration, easing, fill: "both" });
      });
      end.onfinish = end.oncancel = () => { remove(); finish(); };
    }
  };
}
