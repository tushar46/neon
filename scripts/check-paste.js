// Windows check, run in Electron: Neon's paste typing puts the whole text in a
// real text box at once, Hindi included, and gives the person's clipboard back.
//   npx electron scripts/check-paste.js
const { app, clipboard, ClipboardItem } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");

const appDir = path.join(__dirname, "../app");
const driver = require(path.join(appDir, "native.js"));
const { paste } = require(path.join(appDir, "paste.js"));

const out = path.join(os.tmpdir(), "neon-paste-check.txt");
const form = String.raw`
Add-Type -AssemblyName System.Windows.Forms
$f = New-Object System.Windows.Forms.Form
$f.Text = 'Neon paste check'; $f.TopMost = $true; $f.Size = New-Object System.Drawing.Size(520, 200)
$t = New-Object System.Windows.Forms.TextBox
$t.Location = New-Object System.Drawing.Point(20, 40); $t.Size = New-Object System.Drawing.Size(460, 30)
$t.Add_KeyDown({ if ($_.KeyCode -eq 'Enter') { [IO.File]::WriteAllText($env:NEON_OUT, 'enter ' + $t.Text, (New-Object Text.UTF8Encoding($false))); $_.SuppressKeyPress = $true } })
$f.Controls.Add($t)
$f.Add_Shown({ $f.Activate(); [void]$t.Focus(); [IO.File]::WriteAllText($env:NEON_OUT, 'shown', (New-Object Text.UTF8Encoding($false))) })
$timer = New-Object System.Windows.Forms.Timer; $timer.Interval = 60000; $timer.Add_Tick({ $f.Close() }); $timer.Start()
[void]$f.ShowDialog()
`;

app.whenReady().then(async () => {
  let code = 0;
  try {
    fs.rmSync(out, { force: true });
    await clipboard.writeText("the person's own copy");
    const window = spawn(
      path.join(
        process.env.SystemRoot || "C:\\Windows",
        "System32\\WindowsPowerShell\\v1.0\\powershell.exe",
      ),
      ["-NoProfile", "-Sta", "-Command", form],
      { stdio: "ignore", env: { ...process.env, NEON_OUT: out } },
    );
    for (let i = 0; i < 40 && !fs.existsSync(out); i++) await delay(250);
    await delay(600);
    const text = "Dear team, the meeting is at 5 PM. धन्यवाद 🙏";
    const started = Date.now();
    await paste(text, {
      places: [clipboard],
      ClipboardItem,
      beforeSend: () => delay(40),
      send: async () => {
        await driver.press("primary+v");
        await delay(200);
      },
    });
    await delay(150);
    await driver.press("enter");
    await delay(800);
    window.kill();
    const log = fs.existsSync(out) ? fs.readFileSync(out, "utf8") : "";
    const back = await clipboard.readText();
    console.log(
      "pasted in",
      Date.now() - started,
      "ms; result:",
      JSON.stringify(log),
      "clipboard after:",
      JSON.stringify(back),
    );
    if (log !== "enter " + text)
      throw Error("The text box did not get the pasted text.");
    if (back !== "the person's own copy")
      throw Error("The person's clipboard was not put back.");
    console.log("Paste typing works.");
  } catch (e) {
    console.error(e.message);
    code = 1;
  }
  app.exit(code);
});
