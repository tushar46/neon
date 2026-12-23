const assert = require("node:assert/strict");
const test = require("node:test");
const { lineShapes, markPoints } = require("../app/line");

test("every shape of the live line stays on the canvas", () => {
  const line = { points: markPoints(800, 160), level: 1 };
  assert.ok(line.points.length > 20);
  for (const [name, shape] of Object.entries(lineShapes))
    for (let i = 0; i <= 320; i++) {
      const [x, y] = shape(i / 320, 1.7, line);
      assert.ok(x > -0.05 && x < 1.05, `${name} at ${i}: x ${x}`);
      assert.ok(y > -0.3 && y < 1.3, `${name} at ${i}: y ${y}`);
    }
});

test("the live line starts and ends at the edges in every shape", () => {
  const line = { points: markPoints(800, 160), level: 0 };
  for (const [name, shape] of Object.entries(lineShapes)) {
    assert.ok(Math.abs(shape(0, 0, line)[0]) < 0.03, name);
    assert.ok(Math.abs(shape(1, 0, line)[0] - 1) < 0.03, name);
  }
});
