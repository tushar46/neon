// Password fields never reach the AI. Before a screenshot leaves this computer,
// Neon asks Windows UI Automation for every password box in the foreground
// window and paints over it: UI Automation reports browser, WPF and UWP
// password inputs, and the ES_PASSWORD window style marks classic ones.
const { spawn: nodeSpawn } = require("node:child_process");
const { win32: path } = require("node:path");

// Loads UI Automation and finds password boxes. Shared by the desktop helper
// and the headless capture script. It defines $NeonSecrets, a function that
// returns the screen rectangles of the foreground window's password fields.
const finder = String.raw`
$wpf = [IO.Path]::Combine([Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory(), 'WPF')
foreach ($lib in 'WindowsBase', 'UIAutomationTypes', 'UIAutomationClient') {
  [void][Reflection.Assembly]::LoadFrom([IO.Path]::Combine($wpf, $lib + '.dll'))
}
# Classic Win32 and WinForms password boxes are found by their window style;
# managed UI Automation sees them only as plain panes.
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
namespace NeonMask {
  public static class Win {
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
    delegate bool EnumProc(IntPtr h, IntPtr p);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, EnumProc f, IntPtr p);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int l, t, r, b; }
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    public static List<int[]> Classic(IntPtr top) {
      var found = new List<int[]>();
      if (top == IntPtr.Zero) return found;
      EnumChildWindows(top, (h, p) => {
        if (found.Count >= 32) return false;
        var name = new StringBuilder(128);
        GetClassName(h, name, 128);
        // ES_PASSWORD on an edit control.
        if (name.ToString().ToUpperInvariant().Contains("EDIT") && IsWindowVisible(h) && (GetWindowLong(h, -16) & 0x20) != 0) {
          RECT r;
          if (GetWindowRect(h, out r) && r.r > r.l && r.b > r.t) found.Add(new int[] { r.l, r.t, r.r - r.l, r.b - r.t });
        }
        return true;
      }, IntPtr.Zero);
      return found;
    }
  }
}
'@
[void][NeonMask.Win]::SetProcessDPIAware()
# Some providers don't answer an IsPassword search, so fetch edit boxes and
# check each one.
$NeonEdit = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)
$NeonSecrets = {
  $found = @()
  try {
    $handle = [NeonMask.Win]::GetForegroundWindow()
    foreach ($r in [NeonMask.Win]::Classic($handle)) { $found += ,@($r[0], $r[1], $r[2], $r[3]) }
  } catch {}
  try {
    $handle = [NeonMask.Win]::GetForegroundWindow()
    if ($handle -ne [IntPtr]::Zero) {
      $root = [System.Windows.Automation.AutomationElement]::FromHandle($handle)
      $n = 0
      foreach ($e in $root.FindAll([System.Windows.Automation.TreeScope]::Subtree, $NeonEdit)) {
        if (++$n -gt 400 -or $found.Count -ge 32) { break }
        $c = $e.Current
        if (-not $c.IsPassword -or $c.IsOffscreen) { continue }
        $r = $c.BoundingRectangle
        if (-not $r.IsEmpty -and $r.Width -ge 1 -and $r.Height -ge 1) { $found += ,@([int]$r.X, [int]$r.Y, [int]$r.Width, [int]$r.Height) }
      }
    }
  } catch {}
  ,$found
}
`;

// The desktop helper stays running so each scan is fast. Only the fixed word
// "scan" ever travels over stdin.
const helper =
  "$ErrorActionPreference = 'Stop'\n" +
  finder +
  String.raw`
$writer = [IO.StreamWriter]::new([Console]::OpenStandardOutput(), [Text.UTF8Encoding]::new($false))
$writer.AutoFlush = $true
while ($true) {
  $line = [Console]::ReadLine()
  if ($null -eq $line) { exit 0 }
  $rects = & $NeonSecrets
  $w = [NeonMask.Win]::GetSystemMetrics(0)
  $h = [NeonMask.Win]::GetSystemMetrics(1)
  $writer.WriteLine((ConvertTo-Json -InputObject @{ w = $w; h = $h; r = @($rects) } -Depth 4 -Compress))
}
`;

// Screen rectangles in pixels -> the primary display in thousandths, padded
// so a caret, an eye icon or anti-aliased dots at the edge stay covered.
function normalize(reply, pad = 4) {
  const w = Number(reply?.w),
    h = Number(reply?.h);
  if (!(w > 0 && h > 0) || !Array.isArray(reply?.r)) return null;
  const out = [];
  for (const rect of reply.r.slice(0, 32)) {
    if (!Array.isArray(rect) || rect.length !== 4) continue;
    const [x, y, rw, rh] = rect.map(Number);
    if (![x, y, rw, rh].every(Number.isFinite) || rw < 1 || rh < 1) continue;
    const left = Math.max(0, x - pad),
      top = Math.max(0, y - pad),
      right = Math.min(w, x + rw + pad),
      bottom = Math.min(h, y + rh + pad);
    if (right <= left || bottom <= top) continue;
    out.push({
      x: (left * 1000) / w,
      y: (top * 1000) / h,
      w: ((right - left) * 1000) / w,
      h: ((bottom - top) * 1000) / h,
    });
  }
  return out;
}

// Where a display-space rectangle (thousandths) lands on a canvas that shows
// the region `view` (thousandths) of the display at `width` x `height` pixels.
function project(rect, view, width, height) {
  const x = ((rect.x - view.x) / view.w) * width,
    y = ((rect.y - view.y) / view.h) * height,
    right = ((rect.x + rect.w - view.x) / view.w) * width,
    bottom = ((rect.y + rect.h - view.y) / view.h) * height;
  const left = Math.max(0, Math.floor(x)),
    top = Math.max(0, Math.floor(y)),
    r = Math.min(width, Math.ceil(right)),
    b = Math.min(height, Math.ceil(bottom));
  return r > left && b > top
    ? { x: left, y: top, width: r - left, height: b - top }
    : null;
}

// The same rectangles, in thousandths of the region `view` that a frame or
// crop shows. Rectangles outside it are dropped.
function within(rects, view = { x: 0, y: 0, w: 1000, h: 1000 }) {
  return rects
    .map((rect) => project(rect, view, 1000, 1000))
    .filter(Boolean)
    .map(({ x, y, width, height }) => ({ x, y, w: width, h: height }));
}

function createPasswordScanner({
  spawn = nodeSpawn,
  timeout = 900,
  // The first answer waits for PowerShell to compile the finder.
  first = 8000,
  keep = 3000,
  now = Date.now,
} = {}) {
  let child = null,
    buffer = "",
    waiting = [],
    last = null;
  function start() {
    const { SystemRoot = "C:\\Windows", TEMP, TMP } = process.env;
    const dir = path.join(SystemRoot, "System32", "WindowsPowerShell", "v1.0");
    child = spawn(
      path.join(dir, "powershell.exe"),
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-Mta", "-Command", helper],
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
          USERPROFILE: process.env.USERPROFILE,
          APPDATA: process.env.APPDATA,
          LOCALAPPDATA: process.env.LOCALAPPDATA,
        },
      },
    );
    const current = child;
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (text) => {
      buffer += text;
      for (let i; (i = buffer.indexOf("\n")) >= 0;) {
        const line = buffer.slice(0, i).trim();
        buffer = buffer.slice(i + 1);
        let value = null;
        try {
          value = normalize(JSON.parse(line));
        } catch {}
        waiting.shift()?.(value);
      }
    });
    const gone = () => {
      if (child !== current) return;
      child = null;
      buffer = "";
      for (const done of waiting.splice(0)) done(null);
    };
    child.once("exit", gone);
    child.once("error", gone);
    child.stdin.on("error", () => {});
  }
  function ask() {
    if (!child) start();
    return new Promise((resolve) => {
      waiting.push(resolve);
      child.stdin.write("scan\n");
    });
  }
  return {
    // Rectangles to hide, in thousandths of the primary display. When Windows
    // is slow to answer, the last answer from the past few seconds is reused.
    async scan() {
      let timer;
      const late = new Promise((resolve) => {
        timer = setTimeout(() => resolve(undefined), last ? timeout : first);
      });
      const value = await Promise.race([ask(), late]);
      clearTimeout(timer);
      if (Array.isArray(value)) {
        last = { at: now(), value };
        return value;
      }
      return last && now() - last.at < keep ? last.value : [];
    },
    warm() {
      this.scan().catch(() => {});
    },
    close() {
      child?.kill();
      child = null;
    },
  };
}

module.exports = {
  finder,
  helper,
  normalize,
  project,
  within,
  createPasswordScanner,
};
