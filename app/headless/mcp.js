// Neon as an MCP server, so Claude Desktop, Claude Code, Cursor or any other
// MCP client can hand Neon a desktop task. It speaks MCP over stdio
// (newline-delimited JSON-RPC 2.0) and runs each task through the same
// headless session as neon-cli: the same local commands, safety gate, review
// rule and takeover watch. Guarded steps are approved on this computer, never
// by the calling model.
const { createInterface } = require("node:readline");
const { takeProviderEnvironment } = require("../providers");
const { selectProvider, createSession, providers } = require("./cli");
const { desktopApprover } = require("./approve");
const { redact } = require("../redact");
const { version } = require("../../package.json");

const protocols = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

const tools = [
  {
    name: "neon_run_task",
    title: "Run a desktop task",
    description:
      "Ask Neon to do one task on this computer's desktop, in plain words, for example " +
      '"open Notepad and type hello" or "scroll down two pages". Neon looks at the screen, ' +
      "clicks and types until the task is done, then returns its answer. Clicks and typing " +
      "that need approval are confirmed by the person at the computer. One task runs at a time.",
    inputSchema: {
      type: "object",
      properties: {
        request: {
          type: "string",
          minLength: 1,
          maxLength: 4000,
          description: "The task, as the person would say it.",
        },
      },
      required: ["request"],
      additionalProperties: false,
    },
  },
  {
    name: "neon_observe",
    title: "See the screen",
    description:
      "Return a screenshot of the main display as Neon sees it, without acting.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "neon_stop",
    title: "Stop the current task",
    description: "Stop the task Neon is running, if any.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    annotations: { idempotentHint: true },
  },
];

const text = (value, isError = false) => ({
  content: [{ type: "text", text: redact(String(value)) }],
  ...(isError ? { isError: true } : {}),
});

function createServer({
  env = process.env,
  write,
  table = providers,
  makeSession = createSession,
  approve = desktopApprover(),
  ...deps
}) {
  const settings = takeProviderEnvironment(env);
  let provider;
  try {
    provider = selectProvider({}, settings, table);
  } catch (e) {
    // Built-in commands still work without a model.
    provider = { missing: e };
  }
  let log = [];
  const emit = (event) => {
    if (event.type === "status" || event.type === "action")
      log.push(
        event.type === "action"
          ? "Acting: " + event.steps.map((s) => s.action).join(", ")
          : event.text,
      );
    if (log.length > 40) log = log.slice(-40);
  };
  let session;
  const ensure = () =>
    (session ??= makeSession({ provider, emit, approve, ...deps }));
  let screen;

  async function call(name, args = {}) {
    if (name === "neon_run_task") {
      const request =
        typeof args.request === "string" ? args.request.trim() : "";
      if (!request || request.length > 4000)
        return text("Give the task as text, up to 4000 characters.", true);
      const current = ensure();
      if (current.busy)
        return text(
          "Neon is already running a task. Wait or call neon_stop.",
          true,
        );
      log = [];
      const result = await current.run(request);
      const steps = log.filter(Boolean).slice(-12);
      const trail = steps.length ? "\n\nSteps:\n- " + steps.join("\n- ") : "";
      return result.ok
        ? text((result.text || "Done") + trail)
        : text((result.message || "The task stopped.") + trail, true);
    }
    if (name === "neon_observe") {
      screen ??= (deps.createScreen ?? require("./capture").createScreen)();
      const image = await screen.frame();
      const match = /^data:(image\/\w+);base64,(.*)$/s.exec(image || "");
      if (!match) return text("Neon couldn't capture the screen.", true);
      return {
        content: [{ type: "image", mimeType: match[1], data: match[2] }],
      };
    }
    if (name === "neon_stop") {
      if (!session?.busy) return text("Nothing is running.");
      session.cancel();
      return text("Stopped.");
    }
    return null;
  }

  async function handle(message) {
    const { id, method, params } = message ?? {};
    const reply = (result) =>
      id !== undefined && write({ jsonrpc: "2.0", id, result });
    const fail = (code, msg) =>
      id !== undefined &&
      write({ jsonrpc: "2.0", id, error: { code, message: msg } });
    if (typeof method !== "string") return fail(-32600, "Invalid request");
    switch (method) {
      case "initialize": {
        const asked = params?.protocolVersion;
        return reply({
          protocolVersion: protocols.includes(asked) ? asked : protocols[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "neon", title: "Neon", version },
          instructions:
            "Neon controls this computer's desktop. Use neon_run_task for one task at a time, " +
            "neon_observe to look at the screen, and neon_stop to stop.",
        });
      }
      case "ping":
        return reply({});
      case "tools/list":
        return reply({ tools });
      case "tools/call": {
        try {
          const result = await call(params?.name, params?.arguments ?? {});
          if (!result) return fail(-32602, "Unknown tool: " + params?.name);
          return reply(result);
        } catch (e) {
          return reply(text(e.message || "Neon failed.", true));
        }
      }
      default:
        if (method.startsWith("notifications/")) return;
        return fail(-32601, "Method not found: " + method);
    }
  }

  return {
    handle,
    close: () => session?.close(),
  };
}

async function main({
  stdin = process.stdin,
  stdout = process.stdout,
  ...deps
} = {}) {
  const write = (message) => stdout.write(JSON.stringify(message) + "\n");
  const server = createServer({ write, ...deps });
  const lines = createInterface({ input: stdin, crlfDelay: Infinity });
  const running = new Set();
  for await (const line of lines) {
    if (!line.trim()) continue;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      write({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error" },
      });
      continue;
    }
    // Calls run concurrently so neon_stop can reach a running task.
    const work = server.handle(message).catch(() => {});
    running.add(work);
    work.finally(() => running.delete(work));
  }
  await Promise.allSettled(running);
  await server.close();
}

if (require.main === module)
  main().then(
    () => process.exit(0),
    (e) => {
      process.stderr.write(String(e?.message || e) + "\n");
      process.exit(1);
    },
  );

module.exports = { createServer, main, tools };
