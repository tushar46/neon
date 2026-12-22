// Claude by Anthropic, through the official Anthropic SDK.
// The shared request loop speaks the chat-completions shape, so this module
// translates each request to the Messages API and each reply back. The loop
// trims old screenshots from history, so thinking blocks are not replayed:
// each turn sends only text, tool calls and tool results.
const { Anthropic: Client, APIError } = require("@anthropic-ai/sdk");
const { WhisperGateway } = require("./vercel");

const defaultModel = "claude-opus-5-5";
// Opus 5.5 defaults to medium effort. Say so, so a later default can't change it.
const effort = "medium";
const betas = ["server-side-fallback-2026-07-01"];

function client(key, request) {
  return new Client({
    apiKey: key,
    maxRetries: 1,
    ...(request && request !== fetch ? { fetch: request } : {}),
  });
}

// "data:image/jpeg;base64,…" → an image block. Other URLs are not sent.
function imageBlock(url) {
  const match = /^data:(image\/(?:jpeg|png|gif|webp));base64,(.+)$/s.exec(
    url ?? "",
  );
  if (!match) throw Error("Claude needs a screenshot it can read.");
  return {
    type: "image",
    source: { type: "base64", media_type: match[1], data: match[2] },
  };
}

function userBlocks(content) {
  if (typeof content === "string") return [{ type: "text", text: content }];
  return content.map((part) => {
    if (part.type === "text") return { type: "text", text: part.text };
    if (part.type === "image_url") return imageBlock(part.image_url?.url);
    if (part.type === "input_audio")
      throw Error("Claude needs the local speech server to hear you.");
    throw Error("Unsupported request content.");
  });
}

function assistantBlocks(message) {
  const blocks = [];
  if (typeof message.content === "string" && message.content.trim())
    blocks.push({ type: "text", text: message.content });
  for (const call of message.tool_calls ?? [])
    blocks.push({
      type: "tool_use",
      id: call.id,
      name: call.function.name,
      input: JSON.parse(call.function.arguments || "{}"),
    });
  return blocks;
}

// Chat-completions messages → { system, messages } for the Messages API.
function toMessages(list) {
  const system = [];
  const messages = [];
  const push = (role, blocks) => {
    const last = messages.at(-1);
    if (last?.role === role) last.content.push(...blocks);
    else messages.push({ role, content: [...blocks] });
  };
  for (const message of list) {
    if (message.role === "system") system.push(String(message.content ?? ""));
    else if (message.role === "user") push("user", userBlocks(message.content));
    else if (message.role === "assistant")
      push("assistant", assistantBlocks(message));
    else if (message.role === "tool")
      push("user", [
        {
          type: "tool_result",
          tool_use_id: message.tool_call_id,
          content: String(message.content ?? ""),
        },
      ]);
  }
  return { system: system.join("\n").trim(), messages };
}

// Fast: Claude's fast mode (up to 2.5x quicker output) at low effort, so each
// step comes back sooner. Normal: standard speed at medium effort.
function toParams(body, fast = false) {
  const { system, messages } = toMessages(body.messages);
  const tools = (body.tools ?? []).map(({ function: fn }) => ({
    name: fn.name,
    description: fn.description,
    input_schema: fn.parameters,
  }));
  return {
    model: body.model || defaultModel,
    max_tokens: 16000,
    ...(system ? { system } : {}),
    messages,
    output_config: { effort: fast ? "low" : effort },
    ...(fast ? { speed: "fast" } : {}),
    // Each step resends the same system prompt, tools and earlier turns.
    cache_control: { type: "ephemeral" },
    betas,
    fallbacks: "default",
    ...(tools.length
      ? {
          tools,
          tool_choice: { type: "auto", disable_parallel_tool_use: true },
        }
      : {}),
  };
}

// A Messages reply → the chat-completions message the shared loop expects.
function toChoice(response) {
  if (response.stop_reason === "refusal")
    return {
      role: "assistant",
      content: "Claude declined this request.",
    };
  const text = response.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
  const calls = response.content.filter((b) => b.type === "tool_use");
  const message = { role: "assistant", content: text || null };
  if (calls.length) {
    message.tool_calls = calls.map((b) => ({
      id: b.id,
      type: "function",
      function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) },
    }));
  }
  return message;
}

const json = (status, value) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => "application/json" },
  body: null,
  json: async () => value,
});

class Claude extends WhisperGateway {
  static label = "Claude";
  static endpoint = "anthropic:messages";

  constructor(key, options, request = fetch) {
    const sdk = client(key, request);
    // Set after super(); read when each request runs.
    let self;
    // The shared loop calls this.request(endpoint, init) with a
    // chat-completions body. Answer it through the SDK instead.
    // Anything else (the local speech server) still goes over plain fetch.
    const viaSdk = async (endpoint, init) => {
      if (endpoint !== Claude.endpoint) return request(endpoint, init);
      const fast = ["priority", "ultrafast"].includes(self?.speed);
      const params = toParams(JSON.parse(init.body), fast);
      try {
        let response;
        try {
          response = await sdk.beta.messages.create(params, {
            signal: init.signal,
          });
        } catch (error) {
          // Fast mode has its own rate limit and may not be on every
          // account. Then this step runs at standard speed instead.
          if (
            !fast ||
            !(error instanceof APIError) ||
            ![400, 403, 429].includes(error.status) ||
            init.signal?.aborted
          )
            throw error;
          const { speed, ...standard } = params;
          response = await sdk.beta.messages.create(standard, {
            signal: init.signal,
          });
        }
        const message = toChoice(response);
        return json(200, {
          choices: [
            {
              index: 0,
              message,
              finish_reason: message.tool_calls ? "tool_calls" : "stop",
            },
          ],
        });
      } catch (error) {
        if (error instanceof APIError && error.status)
          return json(error.status, {});
        throw error;
      }
    };
    super(null, options, viaSdk);
    self = this;
  }
}

async function anthropicModels(key, request = fetch) {
  if (!key) return [];
  const models = [];
  for await (const model of client(key, request).models.list())
    if (/^claude-/.test(model.id)) models.push({ id: model.id });
  return models.sort((a, b) => a.id.localeCompare(b.id));
}

// Proves a key works without sending anything but the model name.
async function checkAnthropicKey(model, key, request = fetch) {
  try {
    await client(key, request).models.retrieve(model || defaultModel);
    return 200;
  } catch (error) {
    if (error instanceof APIError && error.status) return error.status;
    throw error;
  }
}

module.exports = {
  Claude,
  anthropicModels,
  checkAnthropicKey,
  toParams,
  toChoice,
  defaultModel,
};
