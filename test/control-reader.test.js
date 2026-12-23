const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { PassThrough } = require("node:stream");
const { setTimeout: delay } = require("node:timers/promises");
const { tabReader } = require("../app/controls/windows");

// Every helper Neon starts. The test decides when each one answers.
function helpers(t) {
  const all = [];
  const reader = tabReader(() => {
    const child = new EventEmitter();
    child.stdin = new PassThrough();
    child.stdout = new PassThrough();
    child.asked = [];
    let rest = "";
    child.stdin.on("data", (chunk) => {
      const lines = (rest + chunk).split("\n");
      rest = lines.pop();
      child.asked.push(...lines.map((line) => JSON.parse(line).n));
    });
    child.answer = async (value) => {
      child.stdout.write(JSON.stringify(value) + "\r\n");
      await delay(5);
    };
    child.kill = () => {
      child.killed = true;
    };
    all.push(child);
    return child;
  });
  t.after(() => reader.stop());
  return { all, reader };
}

test("a slow start isn't thrown away: the second read gets its answer", async (t) => {
  const { all, reader } = helpers(t);
  assert.equal(await reader.query({ n: 1 }, undefined, 20), null);
  const second = reader.query({ n: 2 }, undefined, 500);
  await delay(5);
  const [helper] = all;
  assert.ok(!helper.killed, "still starting");
  assert.deepEqual(helper.asked, [1], "one request at a time");
  await helper.answer("late answer to 1");
  assert.deepEqual(helper.asked, [1, 2]);
  await helper.answer("answer to 2");
  assert.equal(await second, "answer to 2");
  assert.equal(all.length, 1);
});

test("the reader says whether its next answer is quick", async (t) => {
  const { all, reader } = helpers(t);
  assert.equal(reader.ready(), false);
  const first = reader.query({ n: 1 }, undefined, 500);
  assert.equal(reader.ready(), false, "starting");
  await delay(5);
  await all[0].answer(1);
  await first;
  assert.equal(reader.ready(), true);
  reader.stop();
  assert.equal(reader.ready(), false);
});

test("a cancelled read leaves the reader running for the next one", async (t) => {
  const { all, reader } = helpers(t);
  const cancelled = new AbortController();
  const first = reader.query({ n: 1 }, cancelled.signal, 500);
  const second = reader.query({ n: 2 }, undefined, 500);
  cancelled.abort();
  assert.equal(await first, null);
  await delay(5);
  await all[0].answer(1);
  await all[0].answer(2);
  assert.equal(await second, 2);
  assert.ok(!all[0].killed);
  // One that is cancelled before its turn never reaches the helper.
  const waiting = new AbortController();
  const third = reader.query({ n: 3 }, undefined, 500);
  const fourth = reader.query({ n: 4 }, waiting.signal, 500);
  const fifth = reader.query({ n: 5 }, undefined, 500);
  waiting.abort();
  assert.equal(await fourth, null);
  await delay(5);
  await all[0].answer(3);
  await all[0].answer(5);
  assert.deepEqual(await Promise.all([third, fifth]), [3, 5]);
  assert.deepEqual(all[0].asked, [1, 2, 3, 5]);
});

test("Stop cancels every read and keeps the helper", async (t) => {
  const { all, reader } = helpers(t);
  const reads = [reader.query({ n: 1 }), reader.query({ n: 2 })];
  reader.cancel();
  assert.deepEqual(await Promise.all(reads), [null, null]);
  assert.ok(!all[0].killed);
  await all[0].answer(1);
  const next = reader.query({ n: 3 });
  await delay(5);
  await all[0].answer(3);
  assert.equal(await next, 3);
  assert.equal(all.length, 1);
});

test("a reader that hangs after it worked is replaced", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { all, reader } = helpers(t);
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const first = reader.query({ n: 1 });
  all[0].stdout.write("1\n");
  assert.equal(await first, 1);
  const stuck = reader.query({ n: 2 }, undefined, 100);
  t.mock.timers.tick(100);
  assert.equal(await stuck, null);
  const next = reader.query({ n: 3 }, undefined, 5000);
  t.mock.timers.tick(1499);
  assert.equal(all.length, 1);
  t.mock.timers.tick(1);
  assert.ok(all[0].killed);
  await tick();
  assert.deepEqual(all[1].asked, [3]);
  all[1].stdout.write("3\n");
  assert.equal(await next, 3);
});

test("a reader that crashes costs one read, not the ones after it", async (t) => {
  const { all, reader } = helpers(t);
  const first = reader.query({ n: 1 });
  const second = reader.query({ n: 2 });
  all[0].emit("exit", 1);
  assert.equal(await first, null);
  await delay(5);
  await all[1].answer(2);
  assert.equal(await second, 2);
  // Nothing it says is JSON: the same.
  const third = reader.query({ n: 3 });
  all[1].stdout.write("oops\n");
  assert.equal(await third, null);
  assert.ok(all[1].killed);
  reader.stop();
  assert.equal(all.length, 2);
});
