// Temporary: how the control reader does on a real Windows machine.
const cp = require("node:child_process");
const real = cp.spawn;
cp.spawn = (f, a, o) =>
  real(f, a, /powershell/i.test(f) ? { ...o, stdio: ["pipe", "pipe", "inherit"] } : o);
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { app } = require("electron");
const { setTimeout: delay } = require("node:timers/promises");
const { tabReader, controlReader } = require("../app/controls/windows");
const { Access } = require("../app/controls/platform");
const { controlMap } = require("../app/controls/map");
const driver = require("../app/native");
const neon = require("../app/neon");
const { Desktop } = require("../app/desktop-state");
const say = (line) => fs.writeSync(1, line + "\n");
process.on("uncaughtException", (e) => { say("UNCAUGHT " + e.stack); app.exit(3); });
const text = fs.readFileSync(path.join(__dirname, "check-voice.js"), "utf8");
const page = /const page = `([\s\S]*?)`;/.exec(text)[1];
const rows = (n) => page.replace("<script>", "<div>" + Array.from({ length: n }, (_, i) => `<a href="#${i}">Story number ${i}</a> <button>Like ${i}</button>`).join("\n") + `</div><button style="position:fixed;right:20px;bottom:20px" aria-label="Send &#x202a;(Ctrl-Enter)&#x202c;">Send</button><button style="position:fixed;right:20px;bottom:120px" aria-label="Subscribe to Neon">Subscribe</button><script>`);
app.whenReady().then(async () => {
  const windows = new Desktop({ self: ["electron.exe"] });
  const server = http.createServer((req, res) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(rows(+req.url.slice(1) || 0));
  }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const local = `http://127.0.0.1:${server.address().port}/`;
  const openPage = (url) =>
    real(neon.chrome(), ["--start-maximized", "--no-first-run", "--no-default-browser-check", url], { stdio: "ignore", detached: true }).unref();
  const bring = async (re) => {
    for (let i = 0; i < 40; i++) {
      await delay(300);
      const list = await windows.fresh();
      if (re.test(list[0]?.title)) break;
      const mine = list.find((w) => re.test(w.title));
      if (mine) await windows.focus(mine);
    }
    say("front " + (await windows.fresh())[0]?.title);
  };
  openPage(local + "400");
  await bring(/Neon check/);
  await delay(1000);
  const reader = tabReader();
  const ask = async (name, request, only) => {
    const t = Date.now();
    const reply = await reader.query({ self: process.pid, lookup: true, ...request }, undefined, 30000);
    const list = (reply?.controls || []).filter((c) => !only || only.test(c.name));
    say(name + " " + (Date.now() - t) + " ms " + (reply ? reply.controls.length + " rows " + JSON.stringify(list.map((c) => c.role + ":" + c.name)).slice(0, 500) : reply));
    return list;
  };
  await ask("cold", {});
  await ask("warm", {});
  for (const name of ["send", "subscribe", "like 399", "approve plan"])
    await ask("400 rows, seek " + name, { name }, new RegExp(name, "i"));
  openPage(local + "4000");
  await delay(3500);
  for (let i = 0; i < 3; i++) await ask("4000 rows, seek send", { name: "send" }, /send/i);
  openPage("https://en.wikipedia.org/wiki/India");
  await bring(/India/);
  await delay(2500);
  for (let i = 0; i < 2; i++) await ask("Wikipedia, seek talk", { name: "talk" }, /talk/i);
  openPage("https://www.youtube.com/results?search_query=lofi+beats");
  await bring(/YouTube/);
  await delay(5000);
  say("title " + (await windows.fresh())[0]?.title);
  for (let i = 0; i < 2; i++) await ask("YouTube", { name: "search" });
  // Files and the desktop.
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "neon-files-"));
  fs.mkdirSync(path.join(folder, "Photos"));
  fs.writeFileSync(path.join(folder, "report.txt"), "hello");
  real("explorer.exe", [folder], { stdio: "ignore", detached: true }).unref();
  await bring(/neon-files-/);
  await delay(1500);
  for (const name of ["photos", "report", "downloads"]) await ask("Explorer, seek " + name, { name }, new RegExp(name, "i"));
  const [file] = await ask("Explorer again", { name: "photos" }, /photos/i);
  if (file) {
    const access = new Access(controlReader(reader), 4250);
    const snap = await access.run("snapshot", { name: "photos" });
    const item = controlMap(snap, { x: 0, y: 0, width: 5000, height: 5000 }).find((c) => c.name === "Photos");
    say("matches " + JSON.stringify(item && (await access.run("matches", item.target))) + " " + JSON.stringify(item));
  }
  await driver.press("meta+d");
  await delay(1500);
  await ask("desktop, seek recycle bin", { name: "recycle bin" });
  await ask("desktop, seek chrome", { name: "chrome" });
  reader.stop();
  for (const image of ["chrome.exe"]) cp.spawnSync("taskkill", ["/F", "/T", "/IM", image], { stdio: "ignore" });
  app.exit(0);
});
setTimeout(() => { say("reader timeout"); app.exit(2); }, 110000).unref();
