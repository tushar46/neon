// Temporary: how long the control reader takes on a real Windows machine.
const cp = require("node:child_process");
const real = cp.spawn;
cp.spawn = (f, a, o) =>
  real(f, a, /powershell/i.test(f) ? { ...o, stdio: ["pipe", "pipe", "inherit"] } : o);
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { app } = require("electron");
const { setTimeout: delay } = require("node:timers/promises");
const { tabReader, controlReader } = require("../app/controls/windows");
const { Access } = require("../app/controls/platform");
const { controlMap } = require("../app/controls/map");
const neon = require("../app/neon");
const { Desktop } = require("../app/desktop-state");
const say = (line) => fs.writeSync(1, line + "\n");
process.on("uncaughtException", (e) => { say("UNCAUGHT " + e.stack); app.exit(3); });
const text = fs.readFileSync(path.join(__dirname, "check-voice.js"), "utf8");
const page = /const page = `([\s\S]*?)`;/.exec(text)[1];
const big = page.replace("<script>", "<div>" + Array.from({ length: 400 }, (_, i) => `<a href="#${i}">Story number ${i}</a> <button>Like ${i}</button>`).join("\n") + "<button>Last button here</button></div><script>");
app.whenReady().then(async () => {
  const windows = new Desktop({ self: ["electron.exe"] });
  const server = http.createServer((req, res) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(req.url === "/big" ? big : page);
  }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const local = `http://127.0.0.1:${server.address().port}/`;
  const openPage = (url) =>
    real(neon.chrome(), ["--start-maximized", "--no-first-run", "--no-default-browser-check", url], { stdio: "ignore", detached: true }).unref();
  openPage(local);
  for (let i = 0; i < 40; i++) {
    await delay(500);
    const list = await windows.fresh();
    if (/Neon check/.test(list[0]?.title)) break;
    const mine = list.find((w) => /Neon check/.test(w.title));
    if (mine) await windows.focus(mine);
  }
  say("front " + (await windows.fresh())[0]?.title);
  await delay(1000);
  const reader = tabReader();
  const ask = async (name, request) => {
    const t = Date.now();
    const reply = await reader.query({ self: process.pid, ...request }, undefined, 30000);
    say(name + " " + (Date.now() - t) + " ms " + (reply ? (reply.controls?.length ?? reply.tabs?.length) + " rows " + JSON.stringify((reply.controls || reply.tabs).map((c) => c.role + ":" + c.name)).slice(0, 700) : reply));
  };
  await ask("cold lookup", { lookup: true });
  for (let i = 0; i < 3; i++) await ask("warm lookup", { lookup: true });
  await ask("tabs", { tabs: true });
  openPage(local + "big");
  await delay(2500);
  for (let i = 0; i < 3; i++) await ask("big page", { lookup: true });
  reader.stop();
  // The way Neon asks.
  const access = new Access(controlReader(tabReader()), 4250);
  for (let i = 0; i < 4; i++) {
    const t = Date.now();
    const snap = await access.run("snapshot");
    say("snapshot " + i + " " + (Date.now() - t) + " ms " + (snap ? controlMap(snap, { x: 0, y: 0, width: 5000, height: 5000 }).length + " controls" : snap));
    await delay(165);
  }
  cp.spawnSync("taskkill", ["/F", "/T", "/IM", "chrome.exe"], { stdio: "ignore" });
  app.exit(0);
});
setTimeout(() => { say("reader timeout"); app.exit(2); }, 100000).unref();
