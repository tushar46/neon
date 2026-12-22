const test = require("node:test");
const assert = require("node:assert/strict");
const { transcribe, useCloudSpeech } = require("../app/local-services");

const wav = "data:audio/wav;base64," + Buffer.alloc(64).toString("base64");
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

test("with a Groq key, speech goes to Groq Whisper Large v3 Turbo", async (t) => {
  t.after(() => useCloudSpeech(null));
  useCloudSpeech("gsk_test");
  const calls = [];
  const text = await transcribe(
    wav,
    async (url, init) => {
      calls.push({ url, init });
      return json({ text: " Open Chrome. " });
    },
    new AbortController().signal,
    "en",
  );
  assert.equal(text, "Open Chrome");
  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].url,
    "https://api.groq.com/openai/v1/audio/transcriptions",
  );
  assert.equal(calls[0].init.headers.Authorization, "Bearer gsk_test");
  assert.equal(calls[0].init.body.get("model"), "whisper-large-v3-turbo");
  assert.equal(calls[0].init.body.get("language"), "en");
});

test("if Groq fails, the local speech server takes over", async (t) => {
  t.after(() => useCloudSpeech(null));
  useCloudSpeech("gsk_test");
  const urls = [];
  const text = await transcribe(
    wav,
    async (url) => {
      urls.push(String(url));
      return String(url).includes("groq")
        ? json({ error: "x" }, 500)
        : json({ text: "scroll down" });
    },
    new AbortController().signal,
    "en",
  );
  assert.equal(text, "scroll down");
  assert.match(urls[0], /groq/);
  assert.match(urls[1], /\/inference$/);
});

test("without a key, nothing goes to Groq", async () => {
  useCloudSpeech(null);
  const urls = [];
  await transcribe(
    wav,
    async (url) => {
      urls.push(String(url));
      return json({ text: "hello" });
    },
    new AbortController().signal,
    "en",
  );
  assert.ok(urls.every((u) => !u.includes("groq")));
});
