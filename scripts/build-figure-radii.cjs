// Run npm run build:radii after changing a piece outline. The regular build
// uses the checked-in tables, so it does not depend on a browser installation.
const { readFileSync, writeFileSync, mkdirSync } = require("node:fs");
const { join } = require("node:path");
const { createHash } = require("node:crypto");
require("../settings.js");

const root = join(__dirname, "..");
const sets = ["system_rund", "system_rund_2", "system_rund_3", "system_rund_4",
  "system_pixel", "system_eckig", "cage", "rund", "rund_comic"];
const letters = { pawn: "p", knight: "n", bishop: "b", rook: "r", queen: "q", king: "k" };

function sources(pieceSet) {
  const shapes = {};
  const hash = createHash("sha256");
  for (const [type, letter] of Object.entries(letters)) {
    if (pieceSet.startsWith("system_rund") && type !== "pawn") continue;
    if (pieceSet === "cage" && type === "king") continue;
    const files = new Set(["w", "b"].map(color => LichessSettings.getPieceAsset({ pieceSet }, color, letter)));
    shapes[type] = [...files].map(file => {
      const svg = readFileSync(join(root, file), "utf8").replace(/\r\n/g, "\n");
      hash.update(file).update(svg);
      return svg;
    });
  }
  return { shapes, digest: hash.digest("hex") };
}

// Sample the original outlines in Chrome, in the SVG's own coordinate system.
function measureOutlineRadii(svgText) {
  const parsed = new DOMParser().parseFromString(svgText, "image/svg+xml").documentElement;
  const svg = document.importNode(parsed, true);
  const { x, y, width, height } = svg.viewBox.baseVal;
  svg.style.cssText = "position:fixed;left:-10000px;top:0;visibility:hidden;pointer-events:none";
  document.documentElement.append(svg);
  const svgMatrix = svg.getScreenCTM().inverse();
  const center = { x: x + width / 2, y: y + height / 2 };
  const angularSteps = 720;
  const radii = Array(angularSteps).fill(0);
  for (const path of svg.querySelectorAll("path")) {
    const toViewBox = svgMatrix.multiply(path.getScreenCTM());
    const length = path.getTotalLength();
    const steps = 2000;
    for (let step = 0; step <= steps; step++) {
      const point = path.getPointAtLength(length * step / steps).matrixTransform(toViewBox);
      const dx = point.x - center.x;
      const dy = point.y - center.y;
      const angle = (Math.atan2(dy, dx) + Math.PI * 2) % (Math.PI * 2);
      const bucket = Math.round(angle / (Math.PI * 2) * angularSteps) % angularSteps;
      const radius = Math.hypot(dx, dy);
      for (const offset of [-1, 0, 1]) {
        const index = (bucket + offset + angularSteps) % angularSteps;
        radii[index] = Math.max(radii[index], radius);
      }
    }
  }
  svg.remove();
  return radii.map(radius => radius / Math.max(width, height));
}

async function build() {
  const { chromium } = require(process.env.PLAYWRIGHT_CORE || "playwright-core");
  const browser = await chromium.launch({ channel: process.env.CHROME_PATH ? undefined : "chrome",
    executablePath: process.env.CHROME_PATH, headless: true });
  const dir = join(root, "dist", "figure-radii");
  try {
    mkdirSync(dir, { recursive: true });
    const page = await browser.newPage();
    for (const pieceSet of sets) {
      const { shapes, digest } = sources(pieceSet);
      const radii = {};
      const start = performance.now();
      for (const [type, images] of Object.entries(shapes)) {
        for (const svg of images) {
          const measured = await page.evaluate(measureOutlineRadii, svg);
          const previous = radii[type];
          radii[type] = previous ? measured.map((r, i) => Math.max(r, previous[i])) : measured;
        }
      }
      const table = JSON.stringify({ digest, radii });
      writeFileSync(join(dir, pieceSet + ".json"), table + "\n");
      console.log(pieceSet, table.length, "bytes,", Math.round(performance.now() - start), "ms");
    }
  } finally { await browser.close(); }
}

module.exports = { sets, sources };
if (require.main === module) build().catch(error => { console.error(error); process.exitCode = 1; });
