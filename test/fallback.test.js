const test = require("node:test");
const assert = require("node:assert/strict");
const { fallbackProvider } = require("../app/providers");
const { kind } = require("../app/trouble");

test("a limit hands the task to another saved AI, never one sharing the same key", () => {
  const config = { geminiSecret: "a", routerSecret: "b", anthropicSecret: "c" };
  assert.equal(fallbackProvider("google", config, {}), "openrouter");
  // Gemini Live uses the Google key, so Google can't stand in for it.
  assert.equal(fallbackProvider("gemini", config, {}), "openrouter");
  assert.equal(fallbackProvider("openrouter", config, {}), "google");
  assert.equal(
    fallbackProvider("google", config, {}, ["openrouter"]),
    "anthropic",
  );
  assert.equal(
    fallbackProvider("anthropic", config, {}, ["google", "routerlive"]),
    null,
  );
  // ChatGPT sign-in has no key, so any saved key can carry on.
  assert.equal(fallbackProvider("chatgpt", { secret: "x" }, {}), "openai");
});

test("keys from the environment count, and a custom key needs its address", () => {
  assert.equal(
    fallbackProvider(
      "google",
      { geminiSecret: "a" },
      { DEEPSEEK_API_KEY: "k" },
    ),
    "deepseek",
  );
  assert.equal(fallbackProvider("google", { customSecret: "x" }, {}), null);
  assert.equal(
    fallbackProvider(
      "google",
      { customSecret: "x", customBaseUrl: "https://ai.example" },
      {},
    ),
    "custom",
  );
  assert.equal(fallbackProvider("google", {}, {}), null);
});

test("rate limits, used-up quotas and empty credit all count as a limit", () => {
  for (const message of [
    "Google rate limit reached. Try again shortly.",
    "Google daily quota is used up. It resets tomorrow, or add billing to your Google account. You can also switch to another AI.",
    "OpenRouter needs more credits.",
  ])
    assert.equal(kind(message, "google"), "limit", message);
  assert.notEqual(kind("Check your Google API key.", "google"), "limit");
});
