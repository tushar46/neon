const test = require("node:test");
const assert = require("node:assert/strict");
const { Google } = require("../app/openai");

const answer = () =>
  new Response(
    'data: {"choices":[{"index":0,"delta":{"role":"assistant","content":"A budget"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
    { headers: { "Content-Type": "text/event-stream" } },
  );
const limited = (detail) =>
  new Response(
    JSON.stringify({
      error: {
        code: 429,
        status: "RESOURCE_EXHAUSTED",
        message: "You exceeded your current quota.",
        details: [detail],
      },
    }),
    { status: 429, headers: { "Content-Type": "application/json" } },
  );
const perMinute = limited({
  "@type": "type.googleapis.com/google.rpc.RetryInfo",
  retryDelay: "1s",
});
const perDay = limited({
  "@type": "type.googleapis.com/google.rpc.QuotaFailure",
  violations: [
    { quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" },
  ],
});

function client(replies) {
  const log = { done: [], errors: [], statuses: [], calls: 0 };
  const bot = new Google(
    "synthetic",
    {
      model: "mock",
      preferences: "",
      arm() {},
      cancel() {},
      status: (text) => log.statuses.push(text),
      frame: async () => "data:image/jpeg;base64,AA==",
      act: assert.fail,
      error: (text) => log.errors.push(text),
      done: (text) => log.done.push(text),
    },
    async () => {
      log.calls++;
      return replies.shift()();
    },
  );
  return { bot, log };
}

test("a per-minute limit waits as long as Google asks, then carries on", async () => {
  const { bot, log } = client([() => perMinute, answer]);
  await bot.ask("What is this page about?");
  assert.equal(log.calls, 2);
  assert.deepEqual(log.errors, []);
  assert.deepEqual(log.done, ["A budget"]);
  assert(log.statuses.includes("Google is busy. Trying again in 1s…"));
});

test("a used-up daily quota stops at once and says why", async () => {
  const { bot, log } = client([() => perDay, answer]);
  await bot.ask("What is this page about?");
  assert.equal(log.calls, 1);
  assert.equal(log.done.length, 0);
  assert.match(log.errors.join(" "), /daily quota is used up/);
});

test("a limit that never clears gives up after three waits", async () => {
  const replies = [1, 2, 3, 4].map(() => () => limited({ retryDelay: "1s" }));
  const { bot, log } = client(replies);
  await bot.ask("What is this page about?");
  assert.equal(log.calls, 4);
  assert.match(log.errors.join(" "), /rate limit reached/);
});
