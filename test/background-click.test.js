const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { createBackgroundClicker, press } = require("../app/background-click");

// A fake PowerShell that answers each point with the given replies.
function fake(replies, { ready = true } = {}) {
  const written = [];
  const spawn = () => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stdout.setEncoding = () => {};
    child.stdin = new EventEmitter();
    child.stdin.write = (line) => {
      written.push(line);
      const reply = replies.shift();
      if (reply !== undefined)
        setImmediate(() => child.stdout.emit("data", reply + "\r\n"));
    };
    child.kill = () => child.emit("exit");
    if (ready) setImmediate(() => child.stdout.emit("data", "READY\r\n"));
    return child;
  };
  return { spawn, written };
}
const settle = () => new Promise((r) => setImmediate(r));

test("a pressed control reports how, and the mouse is never involved", async () => {
  const { spawn, written } = fake(["invoke\tSave"]);
  const clicker = createBackgroundClicker({ spawn });
  clicker.warm();
  await settle();
  assert.equal(clicker.ready, true);
  assert.deepEqual(await clicker.press({ x: 10.4, y: 20.6 }), {
    how: "invoke",
    name: "Save",
  });
  assert.deepEqual(written, ["10 21\n"]);
});

test("a control Windows can't press falls back to a normal click", async () => {
  const { spawn } = fake(["none"]);
  const clicker = createBackgroundClicker({ spawn });
  clicker.warm();
  await settle();
  assert.equal(await clicker.press({ x: 1, y: 1 }), null);
});

test("a cold helper never sends a press, so nothing happens twice", async () => {
  const { spawn, written } = fake([], { ready: false });
  const clicker = createBackgroundClicker({ spawn });
  assert.equal(await clicker.press({ x: 1, y: 1 }), null);
  assert.deepEqual(written, []);
});

test("a press that never answers is treated as maybe sent", async () => {
  const { spawn } = fake([]);
  const clicker = createBackgroundClicker({ spawn, timeout: 30 });
  clicker.warm();
  await settle();
  await assert.rejects(clicker.press({ x: 1, y: 1 }), /did not answer/);
  assert.equal(clicker.ready, false);
});

test("only plain controls are pressed, never text boxes, pages or windows", () => {
  for (const type of ["Window", "Pane", "Document", "Edit", "Custom", "TitleBar"])
    assert.match(press, new RegExp("ControlType\\." + type));
  assert.match(press, /IsEnabled/);
  assert.match(press, /IsOffscreen/);
  assert.match(press, /BoundingRectangle\.Contains\(point\)/);
  assert.match(press, /t\.Join\(700\)/);
});
