const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { setOption } = require("../app/options");

test("Guide mode and overlay colour are settings people can change", () => {
  assert.equal(setOption({}, "guide", true).guide, true);
  for (const color of ["blue", "cyan", "pink", "green", "amber"])
    assert.equal(setOption({}, "overlayColor", color).overlayColor, color);
  assert.throws(() => setOption({}, "overlayColor", "red; x"));
  assert.throws(() => setOption({}, "guide", "yes"));
});

test("Guide mode only lets pointing steps through", () => {
  const main = fs.readFileSync(path.join(__dirname, "../app/main.js"), "utf8");
  assert.match(main, /const pointing = \["label", "line", "box", "wait"\]/);
  assert.match(
    main,
    /if \(config\.guide && !steps\.every\(\(s\) => pointing\.includes\(s\.action\)\)\)\s*return guideRefusal;/,
  );
});
