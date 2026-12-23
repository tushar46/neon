// Temporary: does reading a label from the screen work in Electron on Windows?
const fs = require("node:fs");
const path = require("node:path");
const { app, nativeImage, BrowserWindow } = require("electron");
const say = (line) => fs.writeSync(1, line + "\n");
process.on("uncaughtException", (e) => { say("UNCAUGHT " + e.stack); app.exit(3); });
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1000, height: 700, show: false, webPreferences: { offscreen: true } });
  await win.loadURL("data:text/html,<body style='font:30px sans-serif'><h1>Neon check page</h1><button style='font:30px sans-serif'>Approve plan</button><p>Some other words here");
  await new Promise((r) => setTimeout(r, 800));
  const image = await win.webContents.capturePage();
  say("page " + JSON.stringify(image.getSize()));
  const frame = "data:image/jpeg;base64," + image.toJPEG(85).toString("base64");
  const { zoomTarget, closeVision } = require("../app/visual-target");
  for (let i = 0; i < 3; i++) {
    const t = Date.now();
    say("start " + i);
    const point = await zoomTarget(frame, "Approve plan", new AbortController().signal);
    say("ocr " + i + " " + JSON.stringify(point) + " in " + (Date.now() - t) + " ms");
  }
  closeVision();
  say("closed");
  app.exit(0);
});
setTimeout(() => { say("ocr timeout"); app.exit(2); }, 60000).unref();
