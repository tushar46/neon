const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { wakeFailure } = require("../app/neon");

test("Hey Neon says exactly why it couldn't start", () => {
  assert.match(wakeFailure("NORECOGNIZER"), /English .*Speech recognition/);
  assert.match(wakeFailure("NOMIC"), /no microphone/);
  assert.match(wakeFailure(), /microphone access/);
});

test("the listener falls back to any installed English recognizer", () => {
  const ps = fs.readFileSync(path.join(__dirname, "../app/wake.ps1"), "utf8");
  assert.match(ps, /InstalledRecognizers\(\)/);
  assert.match(ps, /TwoLetterISOLanguageName -eq 'en'/);
  assert.match(ps, /WriteLine\('NORECOGNIZER'\)/);
  assert.match(ps, /WriteLine\('NOMIC'\)/);
  assert.doesNotMatch(ps, /GetCultureInfo\('en-US'\)/);
});
