const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { PassThrough } = require("node:stream");
const {
  normalize,
  within,
  createPasswordScanner,
  helper,
  finder,
} = require("../app/password-mask");

test("password rectangles become padded thousandths of the display", () => {
  assert.deepEqual(normalize({ w: 2000, h: 1000, r: [[100, 100, 400, 50]] }), [
    { x: 48, y: 96, w: 204, h: 58 },
  ]);
  // Clipped at the screen edge, junk dropped, a broken reply is unknown.
  assert.deepEqual(
    normalize({
      w: 1000,
      h: 1000,
      r: [[0, 0, 10, 10], [1, 2], "x", [5, 5, 0, 9]],
    }),
    [{ x: 0, y: 0, w: 14, h: 14 }],
  );
  assert.equal(normalize({ w: 0, h: 10, r: [] }), null);
  assert.equal(normalize(null), null);
});

test("rectangles are mapped into a crop and dropped outside it", () => {
  const rects = [
    { x: 100, y: 100, w: 100, h: 50 },
    { x: 900, y: 900, w: 50, h: 50 },
  ];
  assert.deepEqual(within(rects), [
    { x: 100, y: 100, w: 100, h: 50 },
    { x: 900, y: 900, w: 50, h: 50 },
  ]);
  assert.deepEqual(within(rects, { x: 0, y: 0, w: 500, h: 500 }), [
    { x: 200, y: 200, w: 200, h: 100 },
  ]);
});

function fakeSpawn(replies) {
  const sent = [];
  const spawn = (cmd, args, options) => {
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stdin = new PassThrough();
    child.kill = () => child.emit("exit", 0);
    child.stdin.on("data", (d) => {
      sent.push(String(d));
      const reply = replies.shift();
      if (reply !== undefined)
        setImmediate(() => child.stdout.write(JSON.stringify(reply) + "\n"));
    });
    spawn.calls.push({ cmd, args, options });
    return child;
  };
  spawn.calls = [];
  return { spawn, sent };
}

test("the scanner asks a fixed word and reuses a recent answer when Windows is slow", async () => {
  let clock = 0;
  const { spawn, sent } = fakeSpawn([
    { w: 1000, h: 1000, r: [[10, 10, 100, 20]] },
  ]);
  const scanner = createPasswordScanner({
    spawn,
    timeout: 20,
    now: () => clock,
  });
  const first = await scanner.scan();
  assert.equal(first.length, 1);
  clock = 1000;
  assert.deepEqual(await scanner.scan(), first);
  clock = 10000;
  assert.deepEqual(await scanner.scan(), []);
  assert.ok(sent.every((line) => line === "scan\n"));
  assert.equal(spawn.calls.length, 1);
  assert.match(spawn.calls[0].cmd, /powershell\.exe$/);
  assert.equal(spawn.calls[0].options.env.ANTHROPIC_API_KEY, undefined);
  scanner.close();
});

test("the finder looks for password fields and nothing reaches it but a word", () => {
  assert.match(finder, /IsPasswordProperty/);
  assert.match(helper, /ReadLine\(\)/);
  assert.doesNotMatch(helper, /Invoke-Expression|iex /i);
});
