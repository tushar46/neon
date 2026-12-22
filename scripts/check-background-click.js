// Windows check: background mode presses a real button and ticks a real
// checkbox through UI Automation while the mouse pointer stays where it is,
// and fills a text box without the keyboard.
//   node scripts/check-background-click.js
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { createBackgroundClicker } = require("../app/background-click");

const out = path.join(os.tmpdir(), "neon-background-check.txt");
const form = String.raw`
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Namespace Dpi -Name A -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();'
[void][Dpi.A]::SetProcessDPIAware()
$f = New-Object System.Windows.Forms.Form
$f.Text = 'Neon background check - YouTube'; $f.TopMost = $true; $f.StartPosition = 'Manual'
$f.Location = New-Object System.Drawing.Point(300, 200); $f.Size = New-Object System.Drawing.Size(420, 260)
$b = New-Object System.Windows.Forms.Button
$b.Text = 'Press me'; $b.Location = New-Object System.Drawing.Point(40, 40); $b.Size = New-Object System.Drawing.Size(200, 50)
$b.Add_Click({ Add-Content -Path $env:NEON_OUT -Value 'pressed' })
$c = New-Object System.Windows.Forms.CheckBox
$c.Text = 'Tick me'; $c.Location = New-Object System.Drawing.Point(40, 120); $c.Size = New-Object System.Drawing.Size(200, 40)
$c.Add_CheckedChanged({ Add-Content -Path $env:NEON_OUT -Value ('ticked ' + $c.Checked) })
$t = New-Object System.Windows.Forms.TextBox
$t.Location = New-Object System.Drawing.Point(260, 40); $t.Size = New-Object System.Drawing.Size(130, 30)
$t.Add_TextChanged({ [IO.File]::AppendAllText($env:NEON_OUT, 'typed ' + $t.Text + [Environment]::NewLine, [Text.Encoding]::UTF8) })
$w = New-Object System.Windows.Forms.TextBox
$w.UseSystemPasswordChar = $true; $w.Location = New-Object System.Drawing.Point(260, 120); $w.Size = New-Object System.Drawing.Size(130, 30)
$k = New-Object System.Windows.Forms.Button
$k.Text = 'Skip'; $k.Location = New-Object System.Drawing.Point(40, 170); $k.Size = New-Object System.Drawing.Size(120, 30)
$k.Add_Click({ [IO.File]::AppendAllText($env:NEON_OUT, 'skipped' + [Environment]::NewLine) })
$f.Controls.Add($b); $f.Controls.Add($c); $f.Controls.Add($t); $f.Controls.Add($w); $f.Controls.Add($k)
$f.Add_Shown({
  $f.Activate(); [void]$t.Focus()
  $p = $b.PointToScreen([System.Drawing.Point]::new(100, 25))
  $q = $c.PointToScreen([System.Drawing.Point]::new(10, 20))
  Set-Content -Path $env:NEON_OUT -Value ('at ' + $p.X + ' ' + $p.Y + ' ' + $q.X + ' ' + $q.Y)
})
$timer = New-Object System.Windows.Forms.Timer; $timer.Interval = 60000; $timer.Add_Tick({ $f.Close() }); $timer.Start()
[void]$f.ShowDialog()
`;
const cursor = String.raw`
Add-Type -AssemblyName System.Windows.Forms
$p = [System.Windows.Forms.Cursor]::Position; Write-Output ($p.X.ToString() + ' ' + $p.Y)`;
const pointer = () =>
  require("node:child_process")
    .execFileSync("powershell.exe", ["-NoProfile", "-Command", cursor])
    .toString()
    .trim();

(async () => {
  fs.rmSync(out, { force: true });
  const window = spawn(
    "powershell.exe",
    ["-NoProfile", "-Sta", "-Command", form],
    {
      stdio: "ignore",
      env: { ...process.env, NEON_OUT: out },
    },
  );
  const clicker = createBackgroundClicker({ timeout: 4000 });
  clicker.warm();
  for (let i = 0; i < 40 && !(clicker.ready && fs.existsSync(out)); i++)
    await delay(500);
  if (!clicker.ready)
    throw Error(
      "The background click helper never started: " +
        (clicker.failure ?? "no answer"),
    );
  const [, bx, by, cx, cy] = fs
    .readFileSync(out, "utf8")
    .trim()
    .split(/\s+/)
    .map(Number);
  console.log("button at", bx, by, "checkbox at", cx, cy);
  const before = pointer();
  const text = "Hello Neon नमस्ते";
  const filled = await clicker.fill(text);
  // Not empty and not selected now: the keyboard has to type the rest.
  const again = await clicker.fill(" more");
  const skipped = await clicker.skipAd();
  const pressed = await clicker.press({ x: bx, y: by });
  const ticked = await clicker.press({ x: cx, y: cy });
  // Empty form background: a window, never pressed.
  const empty = await clicker.press({ x: bx + 150, y: by });
  await delay(800);
  const after = pointer();
  clicker.close();
  window.kill();
  const log = fs.readFileSync(out, "utf8");
  console.log(
    "text box:",
    JSON.stringify(filled),
    "second fill:",
    JSON.stringify(again),
  );
  console.log(
    "button:",
    JSON.stringify(pressed),
    "checkbox:",
    JSON.stringify(ticked),
  );
  console.log("log:", JSON.stringify(log), "pointer:", before, "->", after);
  if (pressed?.how !== "invoke" || !/pressed/.test(log))
    throw Error("Background mode did not press the button.");
  if (ticked?.how !== "toggle" || !/ticked True/.test(log))
    throw Error("Background mode did not tick the checkbox.");
  if (filled?.how !== "set" || !log.includes("typed " + text))
    throw Error("Background mode did not fill the text box.");
  if (again !== null)
    throw Error("Background mode replaced text it shouldn't.");
  console.log("ad skip:", JSON.stringify(skipped));
  if (skipped?.how !== "skipped" || !/skipped/.test(log))
    throw Error("The ad check did not press Skip.");
  if (empty !== null)
    throw Error("Background mode pressed something it shouldn't.");
  if (before !== after) throw Error("Background mode moved the mouse.");
  console.log(
    "Background mode pressed both controls and filled the text box without the mouse or keyboard.",
  );
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
