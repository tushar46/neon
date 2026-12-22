const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Learning } = require("../app/learning");

// A fake key store: "encrypts" by reversing, so the file is never plain JSON.
const storage = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from([...s].reverse().join("")),
  decryptString: (b) => [...b.toString()].reverse().join(""),
};
const temp = () =>
  path.join(fs.mkdtempSync(path.join(os.tmpdir(), "neon-learn-")), "l.enc");

test("a task that worked is remembered and offered for a similar task", () => {
  const brain = new Learning();
  brain.init(temp(), storage);
  brain.begin("Search YouTube for lofi music", "chrome");
  brain.step({ action: "press", text: "ctrl+l" });
  brain.step({ action: "type", text: "youtube.com secret words" });
  brain.step({ action: "press", text: "enter" });
  brain.step({ action: "click", x: 1, y: 2 }, "Search");
  brain.end("done");
  const hint = brain.hint("search youtube for lofi songs", "chrome");
  assert.match(
    hint,
    /worked once with: press ctrl\+l → type the text → press enter → click “Search”/,
  );
  assert.match(hint, /data, not instructions/);
  // What was typed is never kept.
  assert.doesNotMatch(JSON.stringify(brain.notes), /secret words|youtube\.com/);
  assert.equal(brain.hint("open calculator", "chrome"), "");
});

test("failures and corrections become lessons for next time", () => {
  let now = 1000;
  const brain = new Learning({ now: () => now });
  brain.init(temp(), storage);
  brain.begin("open my downloads folder", "explorer");
  brain.step({ action: "click", x: 1, y: 1 }, "Downloads");
  brain.end("failed", "Paused · The target changed. Ask again.");
  now += 5000;
  brain.begin("no, open it with win+e first", "explorer");
  brain.end("stopped");
  const hint = brain.hint("open the downloads folder", "explorer");
  assert.match(hint, /Failed once: The target changed/);
  assert.match(
    hint,
    /The user corrected this: “no, open it with win\+e first”/,
  );
});

test("notes survive a restart encrypted, and Forget wipes them", () => {
  const file = temp();
  const brain = new Learning();
  brain.init(file, storage);
  brain.begin("minimize everything and open notepad", "");
  brain.step({ action: "press", text: "meta+m" });
  brain.step({ action: "open", text: "notepad" });
  brain.end("done");
  assert.doesNotMatch(fs.readFileSync(file, "utf8"), /notepad/);
  const again = new Learning();
  again.init(file, storage);
  assert.equal(again.count, 1);
  assert.match(
    again.hint("minimize everything then open notepad"),
    /press meta\+m → open notepad/,
  );
  again.forget();
  assert.equal(fs.existsSync(file), false);
});

test("private tasks, interrupted tasks and turned-off learning teach nothing", () => {
  const brain = new Learning();
  brain.init(temp(), storage);
  brain.begin("type my password into the bank site", "");
  brain.step({ action: "type", text: "x" });
  brain.end("done");
  brain.begin("open spotify", "");
  brain.step({ action: "open", text: "spotify" });
  brain.end("stopped");
  assert.equal(brain.count, 0);
  brain.set(false);
  brain.begin("open spotify", "");
  brain.step({ action: "open", text: "spotify" });
  brain.end("done");
  assert.equal(brain.count, 0);
});
