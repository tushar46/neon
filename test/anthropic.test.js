const test = require("node:test");
const assert = require("node:assert/strict");
const {
  Claude,
  anthropicModels,
  checkAnthropicKey,
  toParams,
  toChoice,
} = require("../app/anthropic");
const { recognize } = require("../app/ai");
const { saveConfig } = require("../app/providers");

const reply = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
const callbacks = {
  status() {},
  arm() {},
  cancel() {},
  error() {},
  done() {},
  frame: async () => "data:image/jpeg;base64,AAAA",
};
const body = {
  model: "claude-opus-5-5",
  messages: [
    { role: "system", content: "Be Neon." },
    {
      role: "user",
      content: [
        { type: "text", text: "open chrome" },
        { type: "image_url", image_url: { url: "data:image/png;base64,QUJD" } },
      ],
    },
  ],
  tools: [
    {
      type: "function",
      function: {
        name: "desktop",
        description: "d",
        parameters: { type: "object" },
      },
    },
  ],
};

test("chat-completions requests become Messages API requests", () => {
  const params = toParams({
    ...body,
    messages: [
      ...body.messages,
      {
        role: "assistant",
        content: null,
        tool_calls: [
          {
            id: "t1",
            type: "function",
            function: { name: "desktop", arguments: '{"steps":[]}' },
          },
        ],
      },
      { role: "tool", tool_call_id: "t1", content: "Executed" },
      { role: "user", content: [{ type: "text", text: "Updated screen" }] },
    ],
  });
  assert.equal(params.system, "Be Neon.");
  assert.equal(params.model, "claude-opus-5-5");
  assert.deepEqual(params.output_config, { effort: "medium" });
  assert.equal(params.fallbacks, "default");
  assert.deepEqual(params.cache_control, { type: "ephemeral" });
  assert.deepEqual(params.tool_choice, {
    type: "auto",
    disable_parallel_tool_use: true,
  });
  assert.deepEqual(params.tools[0], {
    name: "desktop",
    description: "d",
    input_schema: { type: "object" },
  });
  assert.deepEqual(params.messages[0].content[1], {
    type: "image",
    source: { type: "base64", media_type: "image/png", data: "QUJD" },
  });
  assert.deepEqual(params.messages[1].content, [
    { type: "tool_use", id: "t1", name: "desktop", input: { steps: [] } },
  ]);
  // The tool result and the next screen share one user turn, result first.
  assert.equal(params.messages.length, 3);
  assert.equal(params.messages[2].content[0].type, "tool_result");
  assert.equal(params.messages[2].content[1].text, "Updated screen");
});

test("non-screenshot images and raw audio are never sent", () => {
  assert.throws(() =>
    toParams({
      messages: [
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: "https://x.test/a.png" } },
          ],
        },
      ],
    }),
  );
  assert.throws(() =>
    toParams({
      messages: [
        { role: "user", content: [{ type: "input_audio", input_audio: {} }] },
      ],
    }),
  );
});

test("Messages replies become chat-completions messages", () => {
  const tool = toChoice({
    stop_reason: "tool_use",
    content: [
      { type: "thinking", thinking: "", signature: "s" },
      { type: "text", text: "Opening." },
      { type: "tool_use", id: "a", name: "desktop", input: { steps: [1] } },
    ],
  });
  assert.equal(tool.content, "Opening.");
  assert.deepEqual(tool.tool_calls, [
    {
      id: "a",
      type: "function",
      function: { name: "desktop", arguments: '{"steps":[1]}' },
    },
  ]);
  const refused = toChoice({ stop_reason: "refusal", content: [] });
  assert.equal(refused.tool_calls, undefined);
  assert.match(refused.content, /declined/);
});

test("Claude answers the shared loop through the SDK with the key", async () => {
  const seen = [];
  const fake = async (url, init) => {
    seen.push({ url: String(url), init });
    return reply(200, {
      id: "msg_1",
      type: "message",
      role: "assistant",
      model: "claude-opus-5-5",
      stop_reason: "tool_use",
      content: [
        { type: "tool_use", id: "tu_1", name: "desktop", input: { steps: [] } },
      ],
      usage: { input_tokens: 1, output_tokens: 1 },
    });
  };
  const claude = new Claude("sk-ant-test", callbacks, fake);
  const res = await claude.request("anthropic:messages", {
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(res.ok, true);
  const { choices } = await res.json();
  assert.equal(choices[0].finish_reason, "tool_calls");
  assert.equal(choices[0].message.tool_calls[0].id, "tu_1");
  assert.equal(seen.length, 1);
  assert.match(seen[0].url, /^https:\/\/api\.anthropic\.com\/v1\/messages/);
  const headers = new Headers(seen[0].init.headers);
  assert.ok(
    headers.get("x-api-key") === "sk-ant-test" ||
      headers.get("authorization") === "Bearer sk-ant-test",
  );
  assert.match(
    headers.get("anthropic-beta"),
    /server-side-fallback-2026-07-01/,
  );
  const sent = JSON.parse(seen[0].init.body);
  assert.equal(sent.betas, undefined);
  assert.equal(sent.fallbacks, "default");
  claude.close();
});

test("Claude maps API errors to status codes and passes other requests through", async () => {
  const claude = new Claude("sk-ant-bad", callbacks, async (url) =>
    String(url).includes("anthropic")
      ? reply(401, {
          type: "error",
          error: { type: "authentication_error", message: "x" },
        })
      : reply(200, { local: true }),
  );
  const res = await claude.request("anthropic:messages", {
    body: JSON.stringify(body),
  });
  assert.equal(res.ok, false);
  assert.equal(res.status, 401);
  const local = await claude.request("http://127.0.0.1:8178/health", {});
  assert.deepEqual(await local.json(), { local: true });
  claude.close();
});

test("Anthropic keys are recognized, checked and listed", async () => {
  assert.deepEqual(recognize("sk-ant-api03-abcdefgh"), {
    service: "Anthropic",
  });
  assert.equal(
    await checkAnthropicKey("claude-opus-5-5", "k", async () =>
      reply(200, { id: "claude-opus-5-5", type: "model" }),
    ),
    200,
  );
  assert.equal(
    await checkAnthropicKey("claude-opus-5-5", "k", async () =>
      reply(401, {
        type: "error",
        error: { type: "authentication_error", message: "x" },
      }),
    ),
    401,
  );
  const models = await anthropicModels("k", async () =>
    reply(200, {
      data: [
        { id: "claude-sonnet-5-5", type: "model" },
        { id: "claude-opus-5-5", type: "model" },
      ],
      has_more: false,
      first_id: "a",
      last_id: "b",
    }),
  );
  assert.deepEqual(models, [
    { id: "claude-opus-5-5" },
    { id: "claude-sonnet-5-5" },
  ]);
});

test("Anthropic keys only go to the Anthropic connection", () => {
  const storage = {
    isEncryptionAvailable: () => true,
    encryptString: (s) => Buffer.from(s),
  };
  const prefs = {
    provider: "openai",
    model: "gpt-6.1-terra",
    key: "sk-ant-api03-x",
    preferences: "",
  };
  assert.throws(() => saveConfig({}, prefs, storage, {}), /Choose Anthropic/);
  assert.throws(
    () =>
      saveConfig(
        {},
        {
          provider: "anthropic",
          model: "claude-opus-5-5",
          key: "sk-proj-x",
          preferences: "",
        },
        storage,
        {},
      ),
    /Anthropic API key/,
  );
  const saved = saveConfig(
    {},
    {
      provider: "anthropic",
      model: "claude-opus-5-5",
      key: "sk-ant-api03-x",
      preferences: "",
    },
    storage,
    {},
  );
  assert.equal(saved.provider, "anthropic");
  assert.ok(saved.anthropicSecret);
});

test("Fast speed asks for fast mode at low effort and falls back to standard", async () => {
  assert.equal(toParams(body).speed, undefined);
  assert.equal(toParams(body).output_config.effort, "medium");
  assert.equal(toParams(body, true).speed, "fast");
  assert.equal(toParams(body, true).output_config.effort, "low");
  const sent = [];
  const ok = {
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-5",
    stop_reason: "end_turn",
    content: [{ type: "text", text: "Done" }],
    usage: { input_tokens: 1, output_tokens: 1 },
  };
  const claude = new Claude(
    "sk-ant-test",
    { ...callbacks, speed: "priority" },
    async (url, init) => {
      const json = JSON.parse(init.body);
      sent.push(json);
      return json.speed
        ? reply(429, {
            type: "error",
            error: { type: "rate_limit_error", message: "fast limit" },
          })
        : reply(200, ok);
    },
  );
  const res = await claude.request("anthropic:messages", {
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(res.ok, true);
  assert.equal(sent[0].speed, "fast");
  assert.equal(sent.at(-1).speed, undefined);
  claude.close();
});

test("a stalled or overloaded step is tried once more before the task stops", async () => {
  const { CustomGateway } = require("../app/vercel");
  let calls = 0;
  const events = [];
  const gateway = new CustomGateway(
    "k",
    {
      ...callbacks,
      baseUrl: "http://127.0.0.1:9/v1",
      model: "m",
      preferences: "",
      done: (text) => events.push(text),
      error: (text) => events.push({ error: text }),
    },
    async () => {
      calls++;
      return calls === 1
        ? new Response("busy", { status: 503 })
        : Response.json({
            choices: [{ message: { role: "assistant", content: "Done" } }],
          });
    },
  );
  await gateway.ask("What is on screen?");
  assert.equal(calls, 2);
  assert.deepEqual(events, ["Done"]);
});
