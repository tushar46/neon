const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createActivityLog } = require("../app/activity-log");

test("the activity log keeps one line per event and never a key", () => {
  const file = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), "neon-log-")),
    "a.log",
  );
  const log = createActivityLog(file);
  log("task ai=google");
  log("stopped: bad key AIzaSyA1234567890abcdefghijklmnop\nsecond line");
  const lines = fs.readFileSync(file, "utf8").trim().split("\n");
  assert.equal(lines.length, 2);
  assert.match(lines[1], /stopped: bad key <redacted> second line$/);
});
