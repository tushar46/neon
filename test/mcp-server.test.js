const test = require("node:test");
const assert = require("node:assert/strict");
const { PassThrough } = require("node:stream");
const { createServer, main, tools } = require("../app/headless/mcp");
const { redact } = require("../app/redact");

function fakeServer(runResult = { ok: true, text: "Opened Notepad" }) {
  const written = [];
  const calls = [];
  let busy = false;
  const server = createServer({
    env: { ANTHROPIC_API_KEY: "sk-ant-test-0123456789abcdef" },
    write: (m) => written.push(m),
    approve: async () => {},
    makeSession: ({ provider, emit }) => {
      calls.push(provider.id);
      return {
        get busy() {
          return busy;
        },
        async run(text) {
          busy = true;
          emit({ type: "status", text: "Looking at the screen" });
          emit({ type: "action", steps: [{ action: "open" }] });
          busy = false;
          return { ...runResult, request: text };
        },
        cancel() {},
        close() {},
      };
    },
    createScreen: () => ({ frame: async () => "data:image/jpeg;base64,AAAA" }),
  });
  return { server, written, calls };
}

test("initialize negotiates a protocol and lists the tools", async () => {
  const { server, written } = fakeServer();
  await server.handle({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-06-18" },
  });
  assert.equal(written[0].result.protocolVersion, "2025-06-18");
  assert.equal(written[0].result.serverInfo.name, "neon");
  await server.handle({
    jsonrpc: "2.0",
    id: 2,
    method: "initialize",
    params: { protocolVersion: "1999-01-01" },
  });
  assert.equal(written[1].result.protocolVersion, "2025-11-25");
  await server.handle({ jsonrpc: "2.0", method: "notifications/initialized" });
  assert.equal(written.length, 2);
  await server.handle({ jsonrpc: "2.0", id: 3, method: "tools/list" });
  assert.deepEqual(
    written[2].result.tools.map((t) => t.name),
    ["neon_run_task", "neon_observe", "neon_stop"],
  );
  assert.equal(tools.length, 3);
});

test("a task runs through the session with Claude and returns its steps", async () => {
  const { server, written, calls } = fakeServer();
  await server.handle({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "neon_run_task", arguments: { request: "open notepad" } },
  });
  assert.deepEqual(calls, ["anthropic"]);
  const { content, isError } = written[0].result;
  assert.equal(isError, undefined);
  assert.match(content[0].text, /^Opened Notepad/);
  assert.match(content[0].text, /Acting: open/);
});

test("failures are errors and never leak a key", async () => {
  const { server, written } = fakeServer({
    ok: false,
    message: "401 for key sk-ant-api03-SECRETSECRETSECRET",
  });
  await server.handle({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "neon_run_task", arguments: { request: "x" } },
  });
  assert.equal(written[0].result.isError, true);
  assert.doesNotMatch(written[0].result.content[0].text, /SECRET/);
  await server.handle({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name: "neon_run_task", arguments: { request: "" } },
  });
  assert.equal(written[1].result.isError, true);
});

test("observe returns an image, stop is safe when idle, unknowns are errors", async () => {
  const { server, written } = fakeServer();
  await server.handle({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "neon_observe" },
  });
  assert.deepEqual(written[0].result.content[0], {
    type: "image",
    mimeType: "image/jpeg",
    data: "AAAA",
  });
  await server.handle({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name: "neon_stop" },
  });
  assert.equal(written[1].result.content[0].text, "Nothing is running.");
  await server.handle({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "nope" },
  });
  assert.equal(written[2].error.code, -32602);
  await server.handle({ jsonrpc: "2.0", id: 4, method: "bogus" });
  assert.equal(written[3].error.code, -32601);
});

test("the stdio loop answers line by line", async () => {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  let out = "";
  stdout.on("data", (d) => (out += d));
  const done = main({
    stdin,
    stdout,
    env: {},
    makeSession: () => ({ busy: false, close() {} }),
  });
  stdin.write('{"jsonrpc":"2.0","id":1,"method":"ping"}\n');
  stdin.write("not json\n");
  stdin.end();
  await done;
  const lines = out
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
  assert.deepEqual(lines[0], { jsonrpc: "2.0", id: 1, result: {} });
  assert.equal(lines[1].error.code, -32700);
});

test("redact scrubs keys, headers, queries and URL passwords", () => {
  const out = redact(
    "Authorization: Bearer abc.def.ghi https://x.io/v1?key=AIzaSyA1234567890123456789012 " +
      "gsk_abcdefghijklmnopqrstuvwx sk-proj-abcdefghijkl http://user:pass@proxy:8080 ghp_abcdefghijklmnopqrstuvwxyz",
    ["mysecretvalue"],
  );
  assert.doesNotMatch(out, /abc\.def|AIza|gsk_a|sk-proj-a|user:pass|ghp_a/);
  assert.match(out, /Bearer \[redacted\]/);
  assert.equal(redact("plain 401 Unauthorized"), "plain 401 Unauthorized");
  assert.equal(
    redact("x mysecretvalue y", ["mysecretvalue"]),
    "x [redacted] y",
  );
});

test("the Windows approval box decides, and step text never reaches the command line", async () => {
  const { EventEmitter } = require("node:events");
  const { dialogApprover } = require("../app/headless/approve");
  const runs = [];
  const fake = (code) => (cmd, args, options) => {
    const child = new EventEmitter();
    child.kill = () => {};
    runs.push({ cmd, args, text: options.env.NEON_APPROVAL });
    setImmediate(() => child.emit("exit", code));
    return child;
  };
  const steps = [{ action: "type", text: "'; Remove-Item C:\\ -Recurse" }];
  await dialogApprover({ spawn: fake(0) })(steps);
  await assert.rejects(
    dialogApprover({ spawn: fake(1) })(steps),
    /Action cancelled/,
  );
  assert.equal(runs[0].cmd, "powershell.exe");
  assert.ok(!runs[0].args.join(" ").includes("Remove-Item"));
  assert.match(runs[0].text, /Remove-Item/);
});
