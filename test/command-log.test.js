const assert = require("node:assert/strict");
const test = require("node:test");
const { CommandLog } = require("../app/command-log");

test("the command log times each step and what came before it", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  const log = new CommandLog();
  log.turn();
  log.sound();
  t.mock.timers.tick(800);
  log.heard("open notepad");
  t.mock.timers.tick(200);
  log.begin("open notepad");
  t.mock.timers.tick(300);
  log.step("Opening Notepad");
  t.mock.timers.tick(500);
  log.step("Typing");
  t.mock.timers.tick(100);
  log.end("done", "Notepad is open");
  const now = log.snapshot();
  assert.equal(now.text, "open notepad");
  assert.equal(now.state, "done");
  assert.deepEqual(
    now.steps.map(({ name, ms }) => [name, ms]),
    [
      ["Opening Notepad", 500],
      ["Typing", 100],
    ],
  );
});

test("the command log never keeps a secret on the dashboard", () => {
  const log = new CommandLog();
  log.begin("type my password hunter2");
  assert.doesNotMatch(JSON.stringify(log.snapshot()), /hunter2/);
});
