// Temporary: why a search right after "Open YouTube" stays on the start page.
const { app, clipboard, ClipboardItem, nativeImage } = require("electron");
const cp = require("node:child_process");
const fs = require("node:fs");
const { setTimeout: delay } = require("node:timers/promises");
const driver = require("../app/native");
const neon = require("../app/neon");
const { paste } = require("../app/paste");
const { Desktop } = require("../app/desktop-state");
const { tabReader } = require("../app/controls/windows");
const say = (line) => fs.writeSync(1, line + "\n");
process.on("uncaughtException", (e) => { say("UNCAUGHT " + e.stack); app.exit(3); });
const camera = cp.spawn("powershell.exe", ["-NoProfile", "-Command", String.raw`
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
while ($null -ne [Console]::In.ReadLine()) {
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $m = New-Object System.IO.MemoryStream
  $bmp.Save($m, [System.Drawing.Imaging.ImageFormat]::Jpeg)
  [Console]::Out.WriteLine([Convert]::ToBase64String($m.ToArray()))
}`], { stdio: ["pipe", "pipe", "ignore"] });
const waiting = [];
require("node:readline").createInterface({ input: camera.stdout }).on("line", (l) => waiting.shift()?.(l.trim()));
const shots = [];
const shot = async (name) => {
  const at = Date.now();
  const data = await new Promise((r) => { waiting.push(r); camera.stdin.write("\n"); });
  shots.push([name + " +" + (at - t0), data]);
};
let t0 = Date.now();
app.whenReady().then(async () => {
  const windows = new Desktop({ self: ["electron.exe"] });
  const title = async () => (await windows.fresh())[0]?.title;
  cp.spawn(neon.chrome(), ["--start-maximized", "--no-first-run", "--no-default-browser-check", "https://example.com/"], { stdio: "ignore", detached: true }).unref();
  for (let i = 0; i < 40 && !/Example/.test(await title()); i++) await delay(300);
  say("front " + (await title()));
  await delay(1000);
  for (const pause of [350, 5000]) {
    t0 = Date.now();
    await neon.startChrome(["--new-tab", "https://www.youtube.com/"]);
    for (let i = 0; i < 40 && !/^YouTube/.test(await title()); i++) await delay(150);
    say(pause + " title " + (await title()) + " +" + (Date.now() - t0));
    await delay(pause);
    await driver.press("primary+l");
    if (pause === 350) await shot("after Ctrl+L");
    await paste("https://www.youtube.com/results?search_query=lofi%20beats", {
      places: [clipboard], ClipboardItem, hold: 3000,
      beforeSend: () => delay(40),
      send: async () => { await driver.press("primary+v"); await delay(200); },
    });
    await shot(pause + " after paste");
    await driver.press("enter");
    for (const ms of [150, 500, 1200, 3000]) { await delay(ms); say(pause + " title " + (await title()) + " +" + (Date.now() - t0)); if (ms !== 500) await shot(pause + " after enter"); }
  }
  for (const [name, data] of shots) {
    const small = nativeImage.createFromDataURL("data:image/jpeg;base64," + data).resize({ width: 800 }).toJPEG(40).toString("base64");
    for (let i = 0; i < small.length; i += 4000) say(`SHOT ${JSON.stringify(name)} ${small.slice(i, i + 4000)}`);
  }
  cp.spawnSync("taskkill", ["/F", "/T", "/IM", "chrome.exe"], { stdio: "ignore" });
  camera.kill();
  app.exit(0);
});
setTimeout(() => { say("timeout"); app.exit(2); }, 100000).unref();
