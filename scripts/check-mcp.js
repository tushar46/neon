// Start the installed Neon.exe as an MCP server, the way Claude Desktop does,
// and check that it answers initialize, tools/list and neon_observe.
//   node scripts/check-mcp.js <path to Neon.exe>
const { spawn } = require("node:child_process");
const path = require("node:path");
const { createInterface } = require("node:readline");

const exe = process.argv[2];
if (!exe) throw Error("Pass the path to Neon.exe");
const script = path.join(
  path.dirname(exe),
  "resources",
  "app.asar",
  "app",
  "headless",
  "mcp.js",
);
const child = spawn(exe, [script], {
  env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
  stdio: ["pipe", "pipe", "inherit"],
});
const waiting = new Map();
createInterface({ input: child.stdout }).on("line", (line) => {
  const message = JSON.parse(line);
  waiting.get(message.id)?.(message);
});
let next = 0;
const ask = (method, params) =>
  new Promise((resolve, reject) => {
    const id = ++next;
    const timer = setTimeout(() => reject(Error(method + " timed out")), 30000);
    waiting.set(id, (m) => {
      clearTimeout(timer);
      resolve(m);
    });
    child.stdin.write(
      JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n",
    );
  });

(async () => {
  const init = await ask("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "ci", version: "1" },
  });
  if (init.result?.serverInfo?.name !== "neon")
    throw Error("Bad initialize: " + JSON.stringify(init));
  console.log("initialize:", init.result.serverInfo);
  child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  const list = await ask("tools/list", {});
  const names = list.result.tools.map((t) => t.name);
  console.log("tools:", names.join(", "));
  for (const name of ["neon_run_task", "neon_observe", "neon_stop"])
    if (!names.includes(name)) throw Error("Missing tool " + name);
  const stop = await ask("tools/call", { name: "neon_stop", arguments: {} });
  console.log("neon_stop:", stop.result.content[0].text);
  const seen = await ask("tools/call", { name: "neon_observe", arguments: {} });
  const part = seen.result?.content?.[0];
  console.log(
    "neon_observe:",
    part?.type,
    part?.mimeType ?? part?.text,
    part?.data ? part.data.length + " base64 chars" : "",
  );
  child.stdin.end();
  child.kill();
  console.log("Neon MCP server works from the installed app.");
})().catch((e) => {
  child.kill();
  console.error(e.message);
  process.exit(1);
});
