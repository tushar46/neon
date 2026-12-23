// Windows check, run in Electron: the real app starts with its bar resting above
// the taskbar, grows and shrinks around the same center, can be dragged by its
// mark, carries out a typed command and uses no CPU while it waits.
//   npx electron scripts/check-look.js [folder for pictures]
const {
  app,
  BrowserWindow,
  dialog,
  nativeTheme,
  screen,
  shell,
} = require("electron");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");

if (process.platform !== "win32") return app.exit(0);
const folder = process.argv.slice(2).find((arg) => !arg.startsWith("-"));
if (folder) fs.mkdirSync(folder, { recursive: true });
// Printed at once, also when something blocks this process right after.
const say = (line) => fs.writeSync(1, line + "\n");
const fail = (error) => {
  say(String(error?.stack || error));
  app.exit(1);
};
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "neon-look-"));
app.setPath("userData", profile);
// Started from a script, Electron would answer with its own version.
const { version } = require("../package.json");
app.getVersion = () => version;
fs.writeFileSync(
  path.join(profile, "preferences.json"),
  JSON.stringify({
    automaticUpdates: false,
    onboarded: true,
    // As if an update from 1.13.0 had just restarted Neon.
    seenVersion: "1.13.0",
    resume: { at: Date.now(), bar: true },
    autoListen: false,
    show: "both",
  }),
);
fs.writeFileSync(path.join(profile, "neon-sound.txt"), "off");
for (const key of Object.keys(process.env))
  if (/API_KEY|^NEON_/.test(key)) delete process.env[key];
dialog.showErrorBox = (title, text) => fail(title + " " + text);
let opened;
shell.openExternal = async (url) => {
  if (url !== "https://github.com/tushar46/neon")
    fail("Unexpected external browser launch");
  opened = url;
};
process.on("unhandledRejection", fail);
setTimeout(() => fail("The check took too long"), 100000).unref();

const windowOf = async (name) => {
  for (let i = 0; i < 100; i++) {
    const win = BrowserWindow.getAllWindows().find((w) =>
      w.webContents.getURL().endsWith("/" + name),
    );
    if (win && !win.webContents.isLoading()) return win;
    await wait(100);
  }
  throw Error(name + " did not open");
};
const until = async (what, check, tries = 60) => {
  for (let i = 0; i < tries; i++) {
    if (await check()) return;
    await wait(100);
  }
  throw Error("Waited too long: " + what);
};
// The whole screen, as a person sees it.
const picture = async (name) => {
  if (!folder) return;
  // The camera stops this process, so the last change has to be drawn first.
  await wait(400);
  const file = path.resolve(folder, name + ".png");
  spawnSync("powershell.exe", [
    "-NoProfile",
    "-Command",
    `Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.SystemInformation]::VirtualScreen
$p = New-Object System.Drawing.Bitmap $b.Width, $b.Height
[System.Drawing.Graphics]::FromImage($p).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$p.Save('${file.replaceAll("'", "''")}')`,
  ]);
};

app.whenReady().then(async () => {
  const bar = await windowOf("bar.html");
  const home = await windowOf("neon.html");
  const run = (code) => bar.webContents.executeJavaScript(code);
  const page = (code) => home.webContents.executeJavaScript(code);
  await until("the bar is on screen", () => bar.isVisible());
  // What is new, once.
  await until("the news of this version", () =>
    page("document.getElementById('newsDialog').open"),
  );
  await picture("0-news");
  await until("the star opens the repository", async () => {
    if (opened) return true;
    home.focus();
    await page("document.getElementById('star').click()");
    return !!opened;
  });
  await page("document.getElementById('newsClose').click()");
  const saved = () =>
    JSON.parse(fs.readFileSync(path.join(profile, "preferences.json"), "utf8"));
  await until(
    "the news is marked as read",
    () => saved().seenVersion === app.getVersion(),
  );
  assert.equal(saved().resume, undefined);
  // The dashboard may open in front. The bar rests once nobody types in it.
  await until(
    "the first hint goes away and only the mark is left",
    () => run("panel.classList.contains('rest') && innerWidth === 64"),
    90,
  );
  const { workArea } = screen.getPrimaryDisplay();
  const rest = bar.getBounds();
  say("At rest " + JSON.stringify(rest) + " in " + JSON.stringify(workArea));
  assert.ok(Math.abs(rest.width - 64) <= 1 && Math.abs(rest.height - 64) <= 1);
  assert.ok(
    Math.abs(rest.x + rest.width / 2 - workArea.x - workArea.width / 2) <= 2,
  );
  const below = workArea.y + workArea.height - rest.y - rest.height;
  assert.ok(below >= 10 && below <= 16, "The gap below is " + below);
  await picture("1-rest");

  // The first reading only starts the clock.
  app.getAppMetrics();
  await wait(5000);
  const used = app
    .getAppMetrics()
    .reduce((sum, { cpu }) => sum + cpu.percentCPUUsage, 0);
  const memory = app
    .getAppMetrics()
    .reduce((sum, { memory }) => sum + memory.privateBytes / 1024, 0);
  say(
    `At rest Neon uses ${used.toFixed(1)}% CPU, ${Math.round(memory)} MB in ${app.getAppMetrics().length} processes`,
  );
  assert.ok(used < 8, "Neon is busy while it waits");

  const width = async (expected, what) => {
    await until(what, async () => {
      const wide = await run("innerWidth");
      return Math.abs(wide - expected) <= 1;
    });
    const now = bar.getBounds();
    assert.ok(
      Math.abs(now.x + now.width / 2 - rest.x - rest.width / 2) <= 2,
      what + " moved sideways",
    );
    assert.ok(Math.abs(now.y - rest.y) <= 1, what + " moved up or down");
  };
  await run("over = true; refresh()");
  await width(400, "The open bar");
  await picture("2-open");
  await run("over = false; refresh()");
  await width(64, "The bar at rest again");

  await run("voice = true; show('listening'); said = 'Play Ghost'; refresh()");
  await wait(300);
  for (let i = 0; i < 12; i++) {
    await run("wave.set(0.7)");
    await wait(30);
  }
  await picture("3-listening");
  await run("voice = false; show('idle')");

  // A sheet opens upward and keeps the room above the taskbar.
  await run(
    `notice({ title: "Paused", text: "You took over. Ask again when you are ready.", left: { label: "Stop", act: "dismiss" }, right: { label: "Carry on", act: "carry" } })`,
  );
  await until("the sheet opens", () => run("innerWidth === 372"));
  await wait(400);
  const sheet = bar.getBounds();
  assert.ok(sheet.height > 120);
  assert.ok(
    Math.abs(sheet.y + sheet.height - rest.y - rest.height) <= 2,
    "The sheet left its place: " + JSON.stringify(sheet),
  );
  await picture("4-sheet");
  await run("closeSheet(); refresh()");
  await width(64, "The bar after a sheet");

  // Hold the mark and move it.
  const drag = (type, x, y) =>
    run(
      `$("orb").setPointerCapture = () => {}; $("orb").releasePointerCapture = () => {};
       $("orb").dispatchEvent(new PointerEvent(${JSON.stringify(type)}, { button: 0, pointerId: 1, screenX: ${x}, screenY: ${y}, bubbles: true }))`,
    );
  await drag("pointerdown", 500, 500);
  await drag("pointermove", 420, 380);
  await wait(200);
  const moved = bar.getBounds();
  assert.ok(Math.abs(moved.x - rest.x + 80) <= 2, JSON.stringify(moved));
  assert.ok(Math.abs(moved.y - rest.y + 120) <= 2, JSON.stringify(moved));
  await drag("pointermove", 500, 500);
  await drag("pointerup", 500, 500);
  await wait(200);
  assert.ok(Math.abs(bar.getBounds().x - rest.x) <= 2);
  await run("delete $('orb').dataset.moved");

  // A typed command from start to end, on the bar and on Home.
  await run("input.value = 'open notepad'; $('command').requestSubmit()");
  await until(
    "Neon opens Notepad",
    () => run("mode === 'done' || mode === 'idle' && !busy"),
    200,
  );
  await picture("5-done");
  const log = await page("pilot.send('state').then((s) => s.command)");
  say("Command " + JSON.stringify(log));
  assert.equal(log.text, "open notepad");
  assert.ok(log.steps.length > 0);
  spawnSync("taskkill", ["/im", "notepad.exe", "/f"]);

  home.show();
  home.focus();
  await wait(1200);
  await picture("6-home");
  for (const [name, tab] of [
    ["7-activity", "history"],
    ["8-settings", "settings"],
  ]) {
    await page(`document.querySelector("nav [data-tab=${tab}]").click()`);
    await wait(500);
    await picture(name);
  }
  nativeTheme.themeSource = "dark";
  await page(`document.querySelector("nav [data-tab=home]").click()`);
  await picture("9-dark");
  say("The bar and the dashboard look right on Windows");
  app.exit(0);
}, fail);
require("../app/main");
