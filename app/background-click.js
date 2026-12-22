const path = require("node:path");
const { spawn: nodeSpawn } = require("node:child_process");

// Background mode presses a control through Windows UI Automation, so the
// person keeps their mouse. Only plain controls qualify. Text boxes, pages,
// panes and windows always get a normal click instead, as does anything
// disabled, off screen or not exactly under the point. The action runs on its
// own thread so a dialog it opens can't stall Neon.
//
// Background typing fills the focused text box through its Value pattern, in
// one go, without the keyboard. Only an editable, non-password Edit that is
// empty or fully selected qualifies, so the text never lands in the wrong
// place. Anything else is typed the usual way.
const press = String.raw`
$ErrorActionPreference = 'Stop'
# Control names can be in any language. Node reads UTF-8.
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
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
using System.Text;
using System.Threading;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Automation;
public static class NeonPress {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  // The names YouTube gives its Skip button, in English and Hindi.
  static readonly string[] SkipNames = {
    "Skip", "Skip Ad", "Skip Ads", "Skip ad", "Skip ads", "Skip ad \u203a",
    "\u0935\u093f\u091c\u094d\u091e\u093e\u092a\u0928 \u091b\u094b\u0921\u093c\u0947\u0902",
    "\u0938\u094d\u0915\u093f\u092a \u0915\u0930\u0947\u0902"
  };
  // Press YouTube's Skip button when one shows in the window in front.
  // Only a window whose title says YouTube is ever looked at.
  public static string Skip() {
    var h = GetForegroundWindow();
    if (h == IntPtr.Zero) return "none";
    var title = new StringBuilder(512);
    GetWindowText(h, title, 512);
    if (title.ToString().IndexOf("YouTube", StringComparison.OrdinalIgnoreCase) < 0) return "none";
    try {
      var w = AutomationElement.FromHandle(h);
      var names = new Condition[SkipNames.Length];
      for (int i = 0; i < names.Length; i++) names[i] = new PropertyCondition(AutomationElement.NameProperty, SkipNames[i]);
      var b = w.FindFirst(TreeScope.Descendants, new AndCondition(
        new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
        new OrCondition(names)));
      if (b == null) return "none";
      var c = b.Current;
      if (!c.IsEnabled || c.IsOffscreen) return "none";
      object p;
      if (!b.TryGetCurrentPattern(InvokePattern.Pattern, out p)) return "none";
      var t = new Thread(() => { try { ((InvokePattern)p).Invoke(); } catch {} });
      t.IsBackground = true;
      t.Start();
      t.Join(700);
      return "skipped\t" + c.Name;
    } catch { return "none"; }
  }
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
  public static string Fill(string text) {
    AutomationElement e;
    try { e = AutomationElement.FocusedElement; } catch { return "none"; }
    if (e == null) return "none";
    try {
      var c = e.Current;
      if (c.ControlType != ControlType.Edit || c.IsPassword || !c.IsEnabled) return "none";
      object p;
      if (!e.TryGetCurrentPattern(ValuePattern.Pattern, out p)) return "none";
      var v = (ValuePattern)p;
      if (v.Current.IsReadOnly) return "none";
      string before = v.Current.Value ?? "";
      if (before.Length > 0 && !AllSelected(e, before)) return "none";
      var t = new Thread(() => { try { v.SetValue(text); } catch {} });
      t.IsBackground = true;
      t.Start();
      t.Join(700);
      string after = v.Current.Value ?? "";
      // The box ignored us (some pages put their own text back). Type instead.
      if (after == before && text.Length > 0) return "none";
      ToEnd(e);
      return "set\t" + (c.Name ?? "").Replace("\t", " ").Replace("\n", " ");
    } catch { return "none"; }
  }
  static bool AllSelected(AutomationElement e, string value) {
    object p;
    if (!e.TryGetCurrentPattern(TextPattern.Pattern, out p)) return false;
    var ranges = ((TextPattern)p).GetSelection();
    return ranges.Length == 1 && ranges[0].GetText(-1) == value;
  }
  // Put the caret after the new text, so what is typed next follows it.
  static void ToEnd(AutomationElement e) {
    try {
      object p;
      if (!e.TryGetCurrentPattern(TextPattern.Pattern, out p)) return;
      var r = ((TextPattern)p).DocumentRange;
      r.MoveEndpointByRange(System.Windows.Automation.Text.TextPatternRangeEndpoint.Start, r, System.Windows.Automation.Text.TextPatternRangeEndpoint.End);
      r.Select();
    } catch {}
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
  try {
    if ($line -eq 'S') {
      $answer = [NeonPress]::Skip()
    } elseif ($line.StartsWith('T ')) {
      $answer = [NeonPress]::Fill([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line.Substring(2))))
    } else {
      $parts = $line.Split(' ')
      $answer = [NeonPress]::At([double]$parts[0], [double]$parts[1])
    }
  } catch { $answer = 'none' }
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
      for (let i; (i = buffer.indexOf("\n")) >= 0;) {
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
    press(point, signal) {
      return ask(
        Math.round(point.x) + " " + Math.round(point.y),
        signal,
        "The background click did not answer.",
      );
    },
    // Resolves { how: "set", name } when the focused text box now holds the
    // text, null when it should be typed with the keyboard instead.
    fill(text, signal) {
      if (/[\r\n\t]/.test(text)) return Promise.resolve(null);
      return ask(
        "T " + Buffer.from(text, "utf8").toString("base64"),
        signal,
        "The background typing did not answer.",
      );
    },
    // Resolves { how: "skipped", name } after pressing YouTube's Skip button,
    // null when there is none. Looking through a big page can take a moment.
    skipAd(signal) {
      return ask("S", signal, "The ad check did not answer.", 5000);
    },
    close() {
      child?.kill();
      child = null;
      ready = false;
    },
  };
  async function ask(line, signal, silence, wait = timeout) {
    if (!child) start();
    if (!ready || signal?.aborted) return null;
    let timer;
    const answer = await Promise.race([
      new Promise((resolve) => {
        waiting.push(resolve);
        child.stdin.write(line + "\n");
      }),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(undefined), wait);
      }),
    ]);
    clearTimeout(timer);
    if (answer === undefined) {
      // The helper may still act. Start a fresh one for the next press.
      child?.kill();
      child = null;
      ready = false;
      throw Error(silence);
    }
    if (answer === "none") return null;
    const [how, name = ""] = answer.split("\t");
    return { how, name };
  }
}

module.exports = { createBackgroundClicker, press };
