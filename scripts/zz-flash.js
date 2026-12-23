// Records the strip the bar lives in while it opens and closes, and prints where the dark pill is.
const { app, BrowserWindow } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (l) => fs.writeSync(1, l + "\n");
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "neon-flash-"));
app.setPath("userData", profile);
fs.writeFileSync(path.join(profile, "preferences.json"), JSON.stringify({ automaticUpdates: false, onboarded: true, autoListen: false, show: "both" }));
fs.writeFileSync(path.join(profile, "neon-sound.txt"), "off");
setTimeout(() => app.exit(1), 90000);
const ps = `
Add-Type -ReferencedAssemblies System.Drawing @"
using System; using System.Drawing; using System.Collections.Generic; using System.Diagnostics;
public static class Cam { public static void Run(int x,int y,int w,int ms){
 var l=new List<Bitmap>(); var t=new List<long>(); var s=Stopwatch.StartNew(); Console.WriteLine("GO");
 while(s.ElapsedMilliseconds<ms){ var b=new Bitmap(w,3); using(var g=Graphics.FromImage(b)) g.CopyFromScreen(x,y,0,0,b.Size); l.Add(b); t.Add(s.ElapsedMilliseconds); System.Threading.Thread.Sleep(4);}
 string last=""; for(int i=0;i<l.Count;i++){ int a=-1,z=-1; for(int k=0;k<w;k++){ var c=l[i].GetPixel(k,1); if(c.R<14&&c.G<14&&c.B<20){ if(a<0)a=k; z=k; } } var o=a+".."+z+" width "+(z-a+1)+" center "+((a+z)/2); if(o!=last) Console.WriteLine(t[i]+"ms "+o); last=o; }
 Console.WriteLine("frames "+l.Count+" END"); } }
"@
while($line=[Console]::In.ReadLine()){ $p=$line.Split(' '); [Cam]::Run([int]$p[0],[int]$p[1],[int]$p[2],[int]$p[3]) }`;
app.whenReady().then(async () => {
  let bar;
  while (!bar) { await wait(200); bar = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith("/bar.html")); }
  const run = (c) => bar.webContents.executeJavaScript(c);
  await wait(6500);
  const cam = spawn("powershell.exe", ["-NoProfile", "-Command", ps]);
  let out = "";
  cam.stdout.on("data", (d) => { out += d; });
  cam.stderr.on("data", (d) => say(String(d)));
  const b = bar.getBounds();
  const film = async (name, act) => {
    out = "";
    cam.stdin.write(`${b.x - 300} ${b.y + 6} 664 1100\n`);
    while (!out.includes("GO")) await wait(5);
    await wait(120);
    await run(act);
    while (!out.includes("END")) await wait(20);
    say("== " + name + "\n" + out.replace("GO", "").trim());
  };
  await film("warm up", "1");
  for (const n of [1, 2, 3]) {
    await film("open " + n, "over = true; refresh()");
    await film("close " + n, "over = false; refresh()");
  }
  cam.kill();
  app.exit(0);
});
require("../app/main");
