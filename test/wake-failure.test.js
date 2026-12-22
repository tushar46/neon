const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { wakeFailure } = require("../app/neon");

test("Hey Neon says exactly why it couldn't start", () => {
  assert.match(wakeFailure("NORECOGNIZER"), /English .*Speech recognition/);
  assert.match(wakeFailure("NOMIC"), /no microphone/);
  assert.match(wakeFailure("PRIVACY"), /Online speech recognition/);
  assert.match(wakeFailure("NOACCESS"), /microphone access for desktop apps/);
  assert.match(wakeFailure(), /microphone access/);
});

test("the listener falls back to any installed English recognizer", () => {
  const ps = fs.readFileSync(path.join(__dirname, "../app/wake.ps1"), "utf8");
  assert.match(ps, /InstalledRecognizers\(\)/);
  assert.match(ps, /TwoLetterISOLanguageName -ne 'en'/);
  assert.match(ps, /WriteLine\('NORECOGNIZER'\)/);
  assert.match(ps, /WriteLine\('NOMIC'\)/);
  assert.doesNotMatch(ps, /GetCultureInfo\('en-US'\)/);
});

test("PCs without the classic recognizer use the newer Windows speech, English first, then Hindi", () => {
  const ps = fs.readFileSync(path.join(__dirname, "../app/wake.ps1"), "utf8");
  assert.match(ps, /Windows\.Media\.SpeechRecognition\.SpeechRecognizer/);
  assert.match(ps, /SpeechRecognitionListConstraint/);
  assert.match(ps, /'en-US'/);
  assert.match(ps, /'hi-\*'/);
  // The PC's own English comes first, so an Indian PC uses English (India).
  assert.match(ps, /-eq \$here/);
  assert.match(ps, /WriteLine\('PRIVACY'\)/);
  assert.match(ps, /WriteLine\('NOACCESS'\)/);
});

test("Hinglish wake words and commands are understood", () => {
  const { Listener } = require("../app/wake");
  const s = new Listener();
  assert.equal(s.hear("Suno Neon, chrome khol do", 0), "open chrome");
  assert.equal(s.hear("neeche jao", 1), "scroll down");
  assert.equal(s.hear("upar scroll karo", 2), "scroll up");
  assert.equal(s.hear("ruk jao", 3), "stop");
  assert.equal(s.hear("namaste neon", 4), "wake");
  assert.equal(s.hear("so jao", 5), "sleep");
});
