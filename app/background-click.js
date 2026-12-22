const path = require("node:path");
const { spawn: nodeSpawn } = require("node:child_process");

// Background mode presses a control through Windows UI Automation, so the
// person keeps their mouse. Only plain controls qualify. Text boxes, pages,
// panes and windows always get a normal click instead, as does anything
// disabled, off screen or not exactly under the point. The action runs on its
// own thread so a dialog it opens can't stall Neon.
const press = String.raw`
$ErrorActionPreference = 'Stop'
try {
# Use the installed .NET Framework's WPF assemblies directly. A name-only
# Add-Type can spend its whole start searching for a module.
$wpf = [IO.Path]::Combine([Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory(), 'WPF')
$references = foreach ($lib in 'WindowsBase', 'UIAutomationTypes', 'UIAutomationClient') {
  $file = [IO.Path]::Combine($wpf, $lib + '.dll')
  [void][Reflection.Assembly]::LoadFrom($file)
  $file
}
Import-Module -Name ([IO.Path]::Combine($PSHOME, 'Modules', 'Microsoft.PowerShell.Utility', 'Microsoft.PowerShell.Utility.psd1'))
Add-Type -ReferencedAssemblies $references -TypeDefinition @'
using System;
using System.Threading;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Automation;
public static class NeonPress {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  static readonly ControlType[] Plain = {
    ControlType.Button, ControlType.CheckBox, ControlType.RadioButton,
    ControlType.TabItem, ControlType.MenuItem, ControlType.ListItem,
    ControlType.TreeItem, ControlType.Hyperlink, ControlType.SplitButton,
    ControlType.DataItem
  };
  static readonly ControlType[] Never = {
    ControlType.Window, ControlType.Pane, ControlType.Document,
    ControlType.Edit, ControlType.Custom, ControlType.TitleBar
  };
  public static string At(double x, double y) {
    var point = new Point(x, y);
    AutomationElement e;
    try { e = AutomationElement.FromPoint(point); } catch { return "none"; }
    for (int i = 0; e != null && i < 4; i++) {
      AutomationElement.AutomationElementInformation c;
      try { c = e.Current; } catch { return "none"; }
      if (Array.IndexOf(Never, c.ControlType) >= 0) return "none";
      if (Array.IndexOf(Plain, c.ControlType) >= 0) {
        if (!c.IsEnabled || c.IsOffscreen || !c.BoundingRectangle.Contains(point)) return "none";
        object p;
        Action act = null;
        string how = null;
        if (e.TryGetCurrentPattern(InvokePattern.Pattern, out p)) { act = ((InvokePattern)p).Invoke; how = "invoke"; }
        else if (e.TryGetCurrentPattern(TogglePattern.Pattern, out p)) { act = ((TogglePattern)p).Toggle; how = "toggle"; }
        else if (e.TryGetCurrentPattern(SelectionItemPattern.Pattern, out p)) { act = ((SelectionItemPattern)p).Select; how = "select"; }
        else if (e.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out p)) {
          var x2 = (ExpandCollapsePattern)p;
          act = x2.Current.ExpandCollapseState == ExpandCollapseState.Expanded ? (Action)x2.Collapse : x2.Expand;
          how = "expand";
        }
        if (act == null) return "none";
        var t = new Thread(() => { try { act(); } catch {} });
        t.IsBackground = true;
        t.Start();
        t.Join(700);
        return how + "\t" + (c.Name ?? "").Replace("\t", " ").Replace("\n", " ");
      }
      try { e = TreeWalker.ControlViewWalker.GetParent(e); } catch { return "none"; }
    }
    return "none";
  }
}
'@
[void][NeonPress]::SetProcessDPIAware()
} catch {
  [Console]::Out.WriteLine('FAILED ' + ($_.Exception.Message -replace '\s+', ' '))
  exit 1
}
[Console]::Out.WriteLine('READY')
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  $parts = $line.Split(' ')
  try { $answer = [NeonPress]::At([double]$parts[0], [double]$parts[1]) } catch { $answer = 'none' }
  [Console]::Out.WriteLine($answer)
}
`;

// One persistent helper. A press is only written once the helper is ready,
// so a cold start falls back to a normal click and never acts twice.
function createBackgroundClicker({ spawn = nodeSpawn, timeout = 1500 } = {}) {
  let child = null,
    ready = false,
    failure = null,
    buffer = "",
    waiting = [];
  function start() {
    const { SystemRoot = "C:\\Windows", TEMP, TMP } = process.env;
    const dir = path.join(SystemRoot, "System32", "WindowsPowerShell", "v1.0");
    ready = false;
    child = spawn(
      path.join(dir, "powershell.exe"),
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-Mta", "-Command", press],
      {
        shell: false,
        windowsHide: true,
        stdio: ["pipe", "pipe", "ignore"],
        cwd: dir,
        env: {
          SystemRoot,
          WINDIR: SystemRoot,
          TEMP,
          TMP,
          // PowerShell and the .NET compiler need their per-user caches.
          USERPROFILE: process.env.USERPROFILE,
          APPDATA: process.env.APPDATA,
          LOCALAPPDATA: process.env.LOCALAPPDATA,
          PATH: [path.join(SystemRoot, "System32"), SystemRoot, dir].join(";"),
          PSModulePath: path.join(dir, "Modules"),
        },
      },
    );
    const current = child;
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (text) => {
      buffer += text;
      for (let i; (i = buffer.indexOf("\n")) >= 0; ) {
        const line = buffer.slice(0, i).replace(/\r$/, "");
        buffer = buffer.slice(i + 1);
        if (!ready) {
          if (line === "READY") ready = true;
          else if (line.startsWith("FAILED ")) failure = line.slice(7);
          continue;
        }
        waiting.shift()?.(line);
      }
    });
    const gone = () => {
      if (child !== current) return;
      child = null;
      ready = false;
      buffer = "";
      for (const done of waiting.splice(0)) done(undefined);
    };
    child.once("exit", gone);
    child.once("error", gone);
    child.stdin.on("error", () => {});
  }
  return {
    warm() {
      if (!child) start();
    },
    get ready() {
      return ready;
    },
    // Why the helper couldn't start, for diagnostics.
    get failure() {
      return failure;
    },
    // Resolves { how, name } when the control was pressed, null when it
    // wasn't (use a normal click), and throws when the press may have been
    // sent but Windows never answered.
    async press(point, signal) {
      if (!child) start();
      if (!ready || signal?.aborted) return null;
      let timer;
      const answer = await Promise.race([
        new Promise((resolve) => {
          waiting.push(resolve);
          child.stdin.write(Math.round(point.x) + " " + Math.round(point.y) + "\n");
        }),
        new Promise((resolve) => {
          timer = setTimeout(() => resolve(undefined), timeout);
        }),
      ]);
      clearTimeout(timer);
      if (answer === undefined) {
        // The helper may still act. Start a fresh one for the next press.
        child?.kill();
        child = null;
        ready = false;
        throw Error("The background click did not answer.");
      }
      if (answer === "none") return null;
      const [how, name = ""] = answer.split("\t");
      return { how, name };
    },
    close() {
      child?.kill();
      child = null;
      ready = false;
    },
  };
}

module.exports = { createBackgroundClicker, press };
