// Windows check: show a window with a typed password, then confirm Neon finds
// the password box and that the picture it would send is painted over there.
//   node scripts/check-password-mask.js
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { createPasswordScanner } = require("../app/password-mask");
const { createScreen } = require("../app/headless/capture");

const form = String.raw`
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Namespace Fg -Name W -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);'
$f = New-Object System.Windows.Forms.Form
$f.Text = 'Neon password check'; $f.TopMost = $true; $f.StartPosition = 'Manual'
$f.Location = New-Object System.Drawing.Point(200, 200); $f.Size = New-Object System.Drawing.Size(520, 260)
$f.BackColor = [System.Drawing.Color]::White
$t = New-Object System.Windows.Forms.TextBox
$t.UseSystemPasswordChar = $true; $t.Text = 'hunter2hunter2hunter2'
$t.Font = New-Object System.Drawing.Font('Segoe UI', 20)
$t.Location = New-Object System.Drawing.Point(40, 60); $t.Width = 420
$t.BackColor = [System.Drawing.Color]::White
$f.Controls.Add($t)
$f.Add_Shown({ $f.Activate(); [void][Fg.W]::SetForegroundWindow($f.Handle); $t.Focus() })
$timer = New-Object System.Windows.Forms.Timer; $timer.Interval = 60000; $timer.Add_Tick({ $f.Close() }); $timer.Start()
[void]$f.ShowDialog()
`;

(async () => {
  const window = spawn(
    "powershell.exe",
    ["-NoProfile", "-Sta", "-Command", form],
    { stdio: "ignore" },
  );
  await delay(6000);
  const scanner = createPasswordScanner();
  let rects = [];
  for (let i = 0; i < 5 && !rects.length; i++) {
    rects = await scanner.scan();
    if (!rects.length) await delay(1500);
  }
  scanner.close();
  console.log("password boxes:", JSON.stringify(rects));
  if (!rects.length) {
    // Say why: which window is in front, and what UI Automation sees.
    const { finder } = require("../app/password-mask");
    const probe =
      finder.replace("catch {}", "catch { Write-Output ('error: ' + $_) }") +
      String.raw`
Add-Type -Namespace Diag -Name T -MemberDefinition '[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);'
$h=[NeonMask.Win]::GetForegroundWindow(); $sb=New-Object System.Text.StringBuilder 256; [void][Diag.T]::GetWindowText($h,$sb,256)
Write-Output ('foreground: ' + $h + ' ' + $sb.ToString())
$root=[System.Windows.Automation.AutomationElement]::FromHandle($h)
foreach($e in $root.FindAll([System.Windows.Automation.TreeScope]::Subtree,[System.Windows.Automation.Condition]::TrueCondition)){ $c=$e.Current; Write-Output ('  ' + $c.ControlType.ProgrammaticName + ' pw=' + $c.IsPassword + ' off=' + $c.IsOffscreen + ' ' + $c.BoundingRectangle) }
$r = & $NeonSecrets
Write-Output ('found: ' + ($r | ConvertTo-Json -Compress))`;
    try {
      console.log(
        execFileSync("powershell.exe", [
          "-NoProfile",
          "-Command",
          probe,
        ]).toString(),
      );
    } catch (e) {
      console.log(String(e.stdout), String(e.stderr));
    }
    throw Error("Neon found no password box in the foreground window.");
  }
  const box = rects[0];
  // Crop the middle of the box the way the headless capture does, then read
  // its centre pixel: it must be the mask colour, not white field or dots.
  const screen = createScreen();
  const crop = await screen.crop({
    x: box.x + box.w * 0.25,
    y: box.y + box.h * 0.3,
    w: box.w * 0.5,
    h: box.h * 0.4,
  });
  const file = path.join(os.tmpdir(), "neon-mask.png");
  fs.writeFileSync(file, Buffer.from(crop.split(",")[1], "base64"));
  const pixel = execFileSync("powershell.exe", [
    "-NoProfile",
    "-Command",
    `Add-Type -AssemblyName System.Drawing; $b=[System.Drawing.Bitmap]::FromFile('${file}'); $c=$b.GetPixel([int]($b.Width/2),[int]($b.Height/2)); "$($c.R),$($c.G),$($c.B)"`,
  ])
    .toString()
    .trim();
  console.log("centre of the password box in the picture:", pixel);
  const [r, g, b] = pixel.split(",").map(Number);
  if (!(r < 40 && g < 40 && b < 50))
    throw Error("The password box was not painted over.");
  const frame = await screen.frame();
  if (!frame.startsWith("data:image/jpeg;base64,"))
    throw Error("Full frame capture failed.");
  window.kill();
  console.log("Passwords are hidden from screenshots.");
  process.exit(0);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
