// Windows check: Neon's keyboard typing reaches a real text box, its own keys
// never look like the person typing (which would pause Neon), and Enter works.
//   node scripts/check-typing.js
// On an installed Neon, with no Node:
//   $env:ELECTRON_RUN_AS_NODE=1; & "$env:LOCALAPPDATA\Programs\neon\Neon.exe" check-typing.js "$env:LOCALAPPDATA\Programs\neon\resources\app.asar\app"
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");

const appDir = process.argv[2] || path.join(__dirname, "../app");
const driver = require(path.join(appDir, "native.js"));
const { typeWindowsText } = require(path.join(appDir, "input-guard.js"));

const out = path.join(os.tmpdir(), "neon-typing-check.txt");
const form = String.raw`
Add-Type -AssemblyName System.Windows.Forms
$f = New-Object System.Windows.Forms.Form
$f.Text = 'Neon typing check'; $f.TopMost = $true; $f.Size = New-Object System.Drawing.Size(520, 200)
$t = New-Object System.Windows.Forms.TextBox
$t.Location = New-Object System.Drawing.Point(20, 40); $t.Size = New-Object System.Drawing.Size(460, 30)
$t.Add_KeyDown({ if ($_.KeyCode -eq 'Enter') { [IO.File]::WriteAllText($env:NEON_OUT, 'enter ' + $t.Text, (New-Object Text.UTF8Encoding($false))); $_.SuppressKeyPress = $true } })
$f.Controls.Add($t)
$f.Add_Shown({ $f.Activate(); [void]$t.Focus(); [IO.File]::WriteAllText($env:NEON_OUT, 'shown', (New-Object Text.UTF8Encoding($false))) })
$timer = New-Object System.Windows.Forms.Timer; $timer.Interval = 60000; $timer.Add_Tick({ $f.Close() }); $timer.Start()
[void]$f.ShowDialog()
`;

(async () => {
  fs.rmSync(out, { force: true });
  const window = spawn(
    path.join(
      process.env.SystemRoot || "C:\\Windows",
      "System32\\WindowsPowerShell\\v1.0\\powershell.exe",
    ),
    ["-NoProfile", "-Sta", "-Command", form],
    { stdio: "ignore", env: { ...process.env, NEON_OUT: out } },
  );
  const before = driver.active();
  for (let i = 0; i < 40 && !fs.existsSync(out); i++) await delay(250);
  await delay(600);
  const target = driver.active();
  console.log("foreground before", String(before), "now", String(target));
  const text = "Hello from Neon, 123 नमस्ते";
  let ownKeysLookedLikeTyping = 0;
  const started = Date.now();
  try {
    await typeWindowsText(
      text,
      driver,
      async () => {
        if (driver.typing()) ownKeysLookedLikeTyping++;
      },
      (ms) => delay(ms),
      target,
    );
    await delay(150);
    await driver.press("enter");
  } catch (e) {
    console.log("typing threw:", e.message);
  }
  await delay(800);
  window.kill();
  const log = fs.existsSync(out) ? fs.readFileSync(out, "utf8") : "";
  console.log(
    "typed in",
    Date.now() - started,
    "ms; result:",
    JSON.stringify(log),
  );
  console.log(
    "checks where Neon's own keys looked like the person typing:",
    ownKeysLookedLikeTyping,
  );
  if (log !== "enter " + text)
    throw Error("The text box did not get the typed text.");
  if (ownKeysLookedLikeTyping)
    throw Error(
      "Neon's own keys looked like the person typing, which pauses Neon.",
    );
  console.log("Typing works.");
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
