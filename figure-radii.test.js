const { test } = require("node:test");
const assert = require("node:assert/strict");
const { sets, sources } = require("./scripts/build-figure-radii.cjs");

test("the bundled contour tables match every shipped piece set", () => {
  const { web_accessible_resources } = require("./manifest.json");
  assert.ok(web_accessible_resources.some(group => group.resources.includes("dist/figure-radii/*.json")));
  for (const pieceSet of sets) {
    const table = require("./dist/figure-radii/" + pieceSet + ".json");
    const { shapes, digest } = sources(pieceSet);
    assert.equal(table.digest, digest, "regenerate " + pieceSet + " with npm run build:radii");
    assert.deepEqual(Object.keys(table.radii), Object.keys(shapes));
    for (const [type, radii] of Object.entries(table.radii)) {
      assert.equal(radii.length, 720, pieceSet + " " + type);
      assert.ok(radii.every(radius => Number.isFinite(radius) && radius >= 0));
    }
  }
});
