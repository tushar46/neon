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
  openPage("https://en.wikipedia.org/wiki/India");
  await bring(/India/);
  await delay(2500);
  const reader = tabReader();
  const ask = async (name, request, only) => {
    const t = Date.now();
    const reply = await reader.query({ self: process.pid, lookup: true, ...request }, undefined, 30000);
    const list = (reply?.controls || []).filter((c) => !only || only.test(c.name));
    say(name + " " + (Date.now() - t) + " ms " + (reply ? reply.controls.length + " rows " + JSON.stringify(list.map((c) => c.role + ":" + c.name)).slice(0, 500) : reply));
    return list;
  };
  await ask("cold", {});
  for (const name of ["talk", "read", "view source", "view history", "create account", "log in", "search", "donate", "main menu", "contents"])
    await ask("Wikipedia, seek " + name, { name }, new RegExp(name, "i"));
  const shot = cp.spawnSync("powershell.exe", ["-NoProfile", "-Command", `Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $bmp=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); $m=New-Object System.IO.MemoryStream; $bmp.Save($m,[System.Drawing.Imaging.ImageFormat]::Jpeg); [Convert]::ToBase64String($m.ToArray())`], { encoding: "utf8", maxBuffer: 1e8 }).stdout.trim();
  const small = require("electron").nativeImage.createFromDataURL("data:image/jpeg;base64," + shot).resize({ width: 900 }).toJPEG(45).toString("base64");
  for (let i = 0; i < small.length; i += 4000) say('SHOT "wikipedia" ' + small.slice(i, i + 4000));
  openPage("https://github.com/electron/electron");
  await bring(/electron\/electron/);
  await delay(2500);
  for (const name of ["issues", "code", "star", "pull requests", "sign in"])
    await ask("GitHub, seek " + name, { name }, new RegExp(name, "i"));
  reader.stop();
  for (const image of ["chrome.exe"]) cp.spawnSync("taskkill", ["/F", "/T", "/IM", image], { stdio: "ignore" });
  app.exit(0);
});
setTimeout(() => { say("reader timeout"); app.exit(2); }, 110000).unref();
