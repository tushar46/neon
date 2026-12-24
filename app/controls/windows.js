const { spawn } = require("node:child_process");
const { win32: path } = require("node:path");
const { cleanName } = require("./map");

// Windows PowerShell ships with the .NET Framework UI Automation client. Keep
// it out of Electron's UI thread: a single provider call can block indefinitely.
// This entire command is constant. Only a PID, window token, point, the name
// someone asked for and (after verifying the response) a fixed acknowledgement
// ever travel over stdin.
const script = String.raw`
$ErrorActionPreference = 'Stop'
$writer = [IO.StreamWriter]::new([Console]::OpenStandardOutput(), [Text.UTF8Encoding]::new($false))
$writer.AutoFlush = $true
# Use the installed .NET Framework's WPF assemblies directly. A name-only
# Add-Type can spend the entire input deadline searching for a module.
$wpf = [IO.Path]::Combine([Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory(), 'WPF')
$references = foreach ($lib in 'WindowsBase', 'UIAutomationTypes', 'UIAutomationClient') {
  $file = [IO.Path]::Combine($wpf, $lib + '.dll')
  [void][Reflection.Assembly]::LoadFrom($file)
  $file
}
Import-Module -Name ([IO.Path]::Combine($PSHOME, 'Modules', 'Microsoft.PowerShell.Utility', 'Microsoft.PowerShell.Utility.psd1'))
Add-Type -ReferencedAssemblies $references -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Automation;

public sealed class ControlInfo {
  public string id, role, name;
  public bool? selected;
  public double x, y, width, height;

  public bool Same(ControlInfo other) {
    return other != null && selected == other.selected && id == other.id && role == other.role && name == other.name &&
      x == other.x && y == other.y && width == other.width && height == other.height;
  }
}

public sealed class BrowserTab {
  public string id, name;
  public bool selected;
  public int[] header, close;
}

public sealed class ActiveWindow {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr window, out int pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr window);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr window, int flags);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Pixel point);
  struct Pixel { public int x, y; }

  public string window;
  public List<ControlInfo> controls = new List<ControlInfo>();
  readonly IntPtr handle;
  readonly int owner, self;
  readonly AutomationElement root;
  readonly CacheRequest cache = new CacheRequest();
  readonly TreeWalker walker = TreeWalker.ControlViewWalker;
  readonly Stopwatch timer = Stopwatch.StartNew();
  int remaining = 512;
  AutomationElement target;

  static string Identity(AutomationElement element, string prefix) {
    int[] id = element.GetRuntimeId();
    if (id == null || id.Length == 0) throw new InvalidOperationException();
    using (var sha = SHA256.Create()) {
      var bytes = Encoding.UTF8.GetBytes(prefix + ":" + String.Join(".", id));
      return BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "").ToLowerInvariant();
    }
  }

  public ActiveWindow(int self) {
    this.self = self;
    // PER_MONITOR_AWARE_V2 keeps the native hit test in UIA physical pixels.
    if (SetThreadDpiAwarenessContext(new IntPtr(-4)) == IntPtr.Zero)
      throw new InvalidOperationException();
    handle = GetForegroundWindow();
    GetWindowThreadProcessId(handle, out owner);
    if (self <= 0 || owner == self || owner <= 0 || !Active()) throw new InvalidOperationException();
    root = AutomationElement.FromHandle(handle);
    if (root.Current.ProcessId == self || root.Current.IsPassword || root.Current.IsOffscreen)
      throw new InvalidOperationException();
    using (var app = Process.GetProcessById(owner))
      window = Identity(root, owner + ":" + app.StartTime.Ticks + ":" + handle);
    cache.Add(AutomationElement.ControlTypeProperty);
    cache.Add(AutomationElement.ProcessIdProperty);
    cache.Add(AutomationElement.IsPasswordProperty);
    cache.Add(AutomationElement.IsOffscreenProperty);
    cache.Add(AutomationElement.IsEnabledProperty);
    cache.Add(AutomationElement.BoundingRectangleProperty);
  }

  public bool Active() {
    int pid;
    return handle != IntPtr.Zero && GetForegroundWindow() == handle &&
      GetWindowThreadProcessId(handle, out pid) != 0 && pid == owner &&
      IsWindowVisible(handle) && IsWindowEnabled(handle) && !IsIconic(handle);
  }

  bool Allowed(AutomationElement element) {
    var info = element.Cached;
    var type = info.ControlType;
    return info.ProcessId > 0 && info.ProcessId != self && info.IsEnabled && !info.IsPassword && !info.IsOffscreen &&
      type != ControlType.Spinner && type != ControlType.Window;
  }

  // Text fields (a search box, an address bar) are listed by name only. Never
  // look inside them: their children can hold typed text or suggestions.
  static bool Field(ControlType type) {
    return type == ControlType.Edit || type == ControlType.ComboBox;
  }

  static string Role(ControlType type) {
    if (Field(type)) return "field";
    if (type == ControlType.Button) return "button";
    if (type == ControlType.Hyperlink) return "link";
    if (type == ControlType.CheckBox) return "checkbox";
    if (type == ControlType.TabItem) return "tab";
    if (type == ControlType.RadioButton) return "radio";
    if (type == ControlType.MenuItem) return "menuitem";
    return null;
  }

  // A desktop icon, a file, a folder. Web pages wrap ordinary links in list
  // items too, so a row only counts when its name was asked for.
  static bool Row(ControlType type) {
    return type == ControlType.ListItem || type == ControlType.TreeItem;
  }

  // The row that holds this element. A file's name can be a field in its row.
  AutomationElement RowOf(AutomationElement element) {
    for (int i = 0; i < 6 && element != null; i++) {
      if (Row(element.Current.ControlType)) return element;
      element = walker.GetParent(element);
    }
    return null;
  }

  AutomationElement Hit(int x, int y) {
    var hwnd = WindowFromPoint(new Pixel { x = x, y = y });
    if (hwnd == IntPtr.Zero || GetAncestor(hwnd, 2 /* GA_ROOT */) != handle) return null;
    var element = AutomationElement.FromPoint(new Point(x, y));
    // A button's caption or icon can be the deepest element at its center.
    for (int i = 0; i < 4 && element != null; i++) {
      var type = element.Current.ControlType;
      if (type != ControlType.Text && type != ControlType.Image) return element;
      element = walker.GetParent(element);
    }
    return null;
  }

  // Chrome often answers a hit test with a page container (a Group or the
  // Document) instead of the control under the point. Accept a container
  // only when it actually holds the element. Another control on top still
  // fails, and the click point is probed again just before input.
  bool Covers(AutomationElement hit, AutomationElement element) {
    if (Automation.Compare(element, hit)) return true;
    if (Role(hit.Current.ControlType) != null) return false;
    var e = element;
    for (int i = 0; i < 40 && e != null; i++) {
      e = walker.GetParent(e);
      if (e == null) return false;
      if (Automation.Compare(e, hit)) return true;
      if (Automation.Compare(e, root)) return false;
    }
    return false;
  }

  // Find the smallest listed control under the point inside a container that
  // a coarse hit test returned. Only branches containing the point are read.
  AutomationElement Under(AutomationElement container, int x, int y) {
    var point = new Point(x, y);
    var stack = new Stack<KeyValuePair<AutomationElement, int>>();
    stack.Push(new KeyValuePair<AutomationElement, int>(container.GetUpdatedCache(cache), 0));
    AutomationElement best = null;
    double area = Double.MaxValue;
    int budget = 600;
    while (stack.Count > 0 && budget > 0 && timer.ElapsedMilliseconds < 900) {
      var pair = stack.Pop();
      if (pair.Value >= 32) continue;
      for (var c = walker.GetFirstChild(pair.Key, cache); c != null && budget-- > 0;
           c = walker.GetNextSibling(c, cache)) {
        var info = c.Cached;
        var box = info.BoundingRectangle;
        if (box.IsEmpty || !box.Contains(point) || !Allowed(c)) continue;
        if (Role(info.ControlType) != null && box.Width * box.Height < area) {
          best = c;
          area = box.Width * box.Height;
        }
        if (!Field(info.ControlType))
          stack.Push(new KeyValuePair<AutomationElement, int>(c, pair.Value + 1));
      }
    }
    return best;
  }

  ControlInfo Read(AutomationElement element) {
    var info = element.Cached;
    bool row = Row(info.ControlType);
    string role = row ? "item" : Role(info.ControlType);
    var box = info.BoundingRectangle;
    if (role == null || box.IsEmpty || box.Width < 1 || box.Height < 1) return null;
    int x = checked((int)Math.Floor(box.X + box.Width / 2));
    int y = checked((int)Math.Floor(box.Y + box.Height / 2));
    var hit = Hit(x, y);
    if (row) hit = RowOf(hit);
    if (hit == null || !(row ? Automation.Compare(hit, element) : Covers(hit, element))) return null;
    if (role == "button" && (bool)element.GetCurrentPropertyValue(AutomationElement.IsTogglePatternAvailableProperty))
      role = "switch";
    // Never cache Name across the tree or inspect text/value patterns.
    string name = element.Current.Name;
    if (String.IsNullOrWhiteSpace(name) || name.Length > 96) return null;
    bool? state = null;
    if (role == "switch" || role == "checkbox") {
      object toggle = element.GetCurrentPropertyValue(TogglePattern.ToggleStateProperty, true);
      if (toggle is ToggleState && (ToggleState)toggle != ToggleState.Indeterminate)
        state = (ToggleState)toggle == ToggleState.On;
    } else if (role == "tab" || role == "radio") {
      object selected = element.GetCurrentPropertyValue(SelectionItemPattern.IsSelectedProperty, true);
      if (selected is bool) state = (bool)selected;
    }
    return new ControlInfo {
      selected = state,
      id = Identity(element, info.ProcessId.ToString()), role = role, name = name,
      x = box.X, y = box.Y, width = box.Width, height = box.Height
    };
  }

  bool Done() {
    return remaining <= 0 || timer.ElapsedMilliseconds >= 600 || controls.Count >= 96;
  }

  public void Walk() { Visit(root, 0); }

  void Add(ControlInfo row) {
    if (row != null && !controls.Exists(other => other.id == row.id)) controls.Add(row);
  }

  // "Send" for "Send (Ctrl-Enter)", "Save as" for "Save as...".
  static string Plain(string name) {
    return Regex.Replace(name, @"[\u200e\u200f\u202a-\u202c\u2066-\u2069]|\s+\(.*$|\u2026$|\.\.\.$", "").Trim();
  }

  // A page can hold thousands of controls, and the walk stops after a few
  // hundred. Ask the app itself for the ones that carry the spoken name. Only
  // those are read, and only here can a file or a list row be one of them.
  // True when one is called exactly that, so nothing else has to be listed.
  public bool Seek(string name) {
    var kinds = new List<Condition>();
    foreach (var type in new[] { ControlType.Button, ControlType.Hyperlink, ControlType.TabItem,
        ControlType.MenuItem, ControlType.CheckBox, ControlType.RadioButton, ControlType.Edit,
        ControlType.ComboBox, ControlType.ListItem, ControlType.TreeItem })
      kinds.Add(new PropertyCondition(AutomationElement.ControlTypeProperty, type));
    var shown = new AndCondition(
      new PropertyCondition(AutomationElement.IsOffscreenProperty, false),
      new PropertyCondition(AutomationElement.IsEnabledProperty, true),
      new OrCondition(kinds.ToArray()));
    var names = cache.Clone();
    names.Add(AutomationElement.NameProperty);
    var found = new List<AutomationElement>();
    using (names.Activate()) {
      foreach (AutomationElement el in root.FindAll(TreeScope.Descendants, shown))
        if (Allowed(el) && (el.Cached.Name ?? "").IndexOf(name, StringComparison.OrdinalIgnoreCase) >= 0)
          found.Add(el);
    }
    // The closest names first: "Send" before "Send feedback to Google".
    found.Sort((a, b) => a.Cached.Name.Length.CompareTo(b.Cached.Name.Length));
    for (int i = 0; i < found.Count && i < 24; i++) Add(Read(found[i]));
    timer.Restart();
    return controls.Exists(row => String.Equals(Plain(row.name), name, StringComparison.OrdinalIgnoreCase));
  }

  // Only the browser's own tab strip is eligible. Never descend into a
  // document, where a page could expose an identical-looking tab control.
  AutomationElement Strip(AutomationElement parent, int depth) {
    if (depth >= 24) return null;
    for (var c = walker.GetFirstChild(parent, cache); c != null; c = walker.GetNextSibling(c, cache)) {
      if (--remaining <= 0) throw new InvalidOperationException();
      var type = c.Cached.ControlType;
      if (!Allowed(c) || type == ControlType.Document || type == ControlType.ToolBar ||
          type == ControlType.Button || Field(type)) continue;
      if (type == ControlType.Tab) return c;
      var found = Strip(c, depth + 1);
      if (found != null) return found;
    }
    return null;
  }

  static int[] Center(AutomationElement el) {
    var r = el.Cached.BoundingRectangle;
    if (r.IsEmpty || r.Width < 3 || r.Height < 3) return null;
    return new int[] { (int)(r.X + r.Width/2), (int)(r.Y + r.Height/2) };
  }

  public List<BrowserTab> Tabs(string probe, bool header) {
    if (String.IsNullOrEmpty(probe)) probe = null;
    var tabs = new List<BrowserTab>();
    var strip = Strip(root, 0);
    if (strip == null) return tabs;
    cache.Add(SelectionItemPattern.IsSelectedProperty);
    cache.Add(AutomationElement.NameProperty);
    cache.TreeScope = TreeScope.Subtree;
    var items = strip.GetUpdatedCache(cache).CachedChildren;
    foreach (AutomationElement tab in items) {
      if (tab.Cached.ControlType != ControlType.TabItem) continue;
      var row = new BrowserTab {
        id = Identity(tab, window), name = tab.Cached.Name,
        selected = true.Equals(tab.GetCachedPropertyValue(SelectionItemPattern.IsSelectedProperty)),
        header = Allowed(tab) ? Center(tab) : null
      };
      tabs.Add(row);
      if (row.header == null || (probe != null && probe != row.id)) continue;
      if (header) {
        var p = row.header;
        var top = Hit(p[0], p[1]);
        if (top == null || !Automation.Compare(top, tab)) row.header = null;
        continue;
      }
      foreach (AutomationElement button in tab.CachedChildren) {
        if (button.Cached.ControlType != ControlType.Button || !Allowed(button)) continue;
        var name = button.Cached.Name.Trim().ToLowerInvariant();
        if (name != "close" && name != "close tab" && name != "बंद करें" && name != "टैब बंद करें") continue;
        var p = Center(button);
        if (p == null || !tab.Cached.BoundingRectangle.Contains(new Point(p[0],p[1]))) continue;
        if (probe != null) {
          var top = Hit(p[0],p[1]);
          if (top == null || !Automation.Compare(top, button)) continue;
        }
        row.close = p;
        break;
      }
    }
    return tabs;
  }
  // Whether the cursor blinks in a text box at this point. A click into a box
  // changes nothing else on screen. Its text is never read.
  public bool Editing(int x, int y) {
    var field = AutomationElement.FocusedElement;
    if (field == null) return false;
    var info = field.Current;
    return Field(info.ControlType) && info.IsEnabled && !info.IsPassword && !info.IsOffscreen &&
      info.BoundingRectangle.Contains(new Point(x, y));
  }
  // Validate the location field via its ancestry, never by reading its
  // contents. A fake address bar inside a webpage must not qualify.
  public string AddressFocus() {
    var field=AutomationElement.FocusedElement;
    if(field==null || field.Current.ProcessId!=owner || !Field(field.Current.ControlType)
       || field.Current.IsPassword || !field.Current.IsEnabled || field.Current.IsOffscreen) return null;
    string label=(field.Current.Name??"").ToLowerInvariant();
    string kind=(field.Current.ClassName??"").ToLowerInvariant();
    bool known=kind.Contains("omnibox") || label.Contains("address") ||
       label.Contains("पता") || label.Contains("खोज बार") || label.Contains("पता बार");
    if(!known)return null;
    var parent=field;
    for(int i=0;i<24;i++){
      parent=walker.GetParent(parent);
      if(parent==null || parent.Current.ControlType==ControlType.Document ||
         parent.Current.ProcessId!=owner)return null;
      if(Automation.Compare(root,parent))return Identity(field,window);
    }
    return null;
  }
  // Only use points hit-tested against this exact browser control, never
  // a webpage button. Try its inner edges if just the center is obscured.
  public int[] BrowserButton(bool reload) {
    var queue = new Queue<AutomationElement>();
    queue.Enqueue(root);
    while (queue.Count > 0 && remaining > 0) {
      var parent = queue.Dequeue();
      for (var el = walker.GetFirstChild(parent,cache); el != null; el = walker.GetNextSibling(el,cache)) {
        if (--remaining <= 0) return null;
        var type = el.Cached.ControlType;
        if (!Allowed(el) || type == ControlType.Document || type == ControlType.TabItem ||
            type == ControlType.Menu || type == ControlType.MenuItem || Field(type)) continue;
        if (type != ControlType.Button) { queue.Enqueue(el); continue; }
        var name = (el.Current.Name ?? "").Trim().ToLowerInvariant();
        if (reload) {
          if (name != "reload" && name != "reload this page" && name != "reload current page" &&
              name != "refresh" && name != "refresh (ctrl+r)" && name != "reload (ctrl+r)" &&
              name != "फिर से लोड करें" && name != "इस पेज को फिर से लोड करें") continue;
          var ancestor=parent;
          bool toolbar=false;
          for (int i=0; i<8 && ancestor!=null && !Automation.Compare(ancestor,root); i++) {
            if(ancestor.Current.ControlType==ControlType.ToolBar) {toolbar=true;break;}
            ancestor=walker.GetParent(ancestor);
          }
          if (!toolbar || el.Current.ProcessId!=owner) continue;
        } else if (name != "new tab" && name != "open a new tab" && name != "open new tab" &&
            name != "new tab (ctrl+t)" && name != "नया टैब" && name != "नया टैब खोलें") continue;
        var p = Center(el);
        if (p == null) continue;
        var top = Hit(p[0],p[1]);
        if (top != null && Automation.Compare(top, el)) return p;
        var box=el.Cached.BoundingRectangle;
        foreach(var dx in new [] {0.0,-0.27,0.27}){
          foreach(var dy in new [] {-0.27,0.0,0.27}){
            if(dx==0 && dy==0) continue;
            var x=p[0]+(int)(dx*box.Width);
            var y=p[1]+(int)(dy*box.Height);
            top=Hit(x,y);
            if(top!=null && Automation.Compare(top,el))return new int[]{x,y};
          }
        }
      }
    }
    return null;
  }

  void Visit(AutomationElement parent, int depth) {
    if (depth >= 32 || Done()) return;
    var node = walker.GetFirstChild(parent, cache);
    while (node != null && !Done()) {
      remaining--;
      if (Allowed(node)) {
        if (Role(node.Cached.ControlType) != null) Add(Read(node));
        if (!Field(node.Cached.ControlType)) Visit(node, depth + 1);
      }
      if (Done()) return;
      node = walker.GetNextSibling(node, cache);
    }
  }

  public void Probe(int x, int y, bool rows) {
    var hit = Hit(x, y);
    if (rows) hit = RowOf(hit);
    if (hit == null) return;
    if (!rows && Role(hit.Current.ControlType) == null) {
      hit = Under(hit, x, y);
      if (hit == null) return;
    }
    var node = hit.GetUpdatedCache(cache);
    var ancestor = node;
    for (int depth = 0; depth < 32 && ancestor != null; depth++) {
      if (!Allowed(ancestor)) return;
      ancestor = walker.GetParent(ancestor, cache);
      if (ancestor != null && Automation.Compare(ancestor, root)) {
        var row = Read(node);
        object pattern;
        if (row != null && (row.role != "button" ||
            node.TryGetCurrentPattern(InvokePattern.Pattern, out pattern))) {
          target = node;
          controls.Add(row);
        }
        return;
      }
    }
  }

  public bool Press() {
    object pattern;
    if (target == null || controls.Count != 1 || controls[0].role != "button" ||
        !target.TryGetCurrentPattern(InvokePattern.Pattern, out pattern)) return false;
    var current = target.GetUpdatedCache(cache);
    if (!Allowed(current) || !controls[0].Same(Read(current)) ||
        !current.Current.IsEnabled || !Active()) return false;
    ((InvokePattern)pattern).Invoke();
    return true;
  }
}
'@
$line = [Console]::ReadLine()
if ($null -eq $line) { exit 0 }
$request = ConvertFrom-Json -InputObject $line
if ($request.tabs -or $request.lookup) {
  while ($null -ne $request) {
    try {
      $view = [ActiveWindow]::new($request.self)
      if ($request.editing) {
        $inside = $view.Editing($request.x, $request.y)
        if (!$view.Active()) { throw 'changed' }
        $writer.WriteLine((ConvertTo-Json -InputObject @{editing=$inside} -Compress))
      } elseif ($request.lookup) {
        if ($request.window) {
          if ($request.window -cne $view.window) { throw 'changed' }
          $view.Probe($request.x, $request.y, $request.row -eq $true)
        } else {
          if (!$request.name -or !$view.Seek($request.name)) { $view.Walk() }
        }
        if (!$view.Active()) { throw 'changed' }
        $writer.WriteLine((ConvertTo-Json -InputObject $view -Depth 4 -Compress))
      } else {
        $newTab = $null
        if ($request.probe -eq "new-tab") { $newTab = $view.BrowserButton($false) }
        $reload = $null
        if ($request.probe -eq "reload") { $reload = $view.BrowserButton($true) }
        $address = $null
        if ($request.probe -eq "address") { $address = $view.AddressFocus() }
        $tabs = $view.Tabs($request.probe, $request.header)
        if (!$view.Active()) { throw 'changed' }
        $writer.WriteLine((ConvertTo-Json -InputObject @{window=$view.window; tabs=$tabs; newTab=$newTab; address=$address; reload=$reload} -Depth 5 -Compress))
      }
    } catch { $writer.WriteLine('null') }
    # Keep only the compiled helper warm. No control tree is reused between reads.
    $view = $null
    $tabs = $null
    $address = $null
    $line = [Console]::ReadLine()
    if ($null -eq $line) { exit 0 }
    $request = ConvertFrom-Json -InputObject $line
  }
}
$view = [ActiveWindow]::new($request.self)
if ($request.window) {
  if ($request.window -cne $view.window) { exit 1 }
  $view.Probe($request.x, $request.y, $request.row -eq $true)
} else {
  $view.Walk()
}
if (!$view.Active()) { exit 1 }
$writer.WriteLine((ConvertTo-Json -InputObject $view -Depth 4 -Compress))
if ($request.press -and [Console]::ReadLine() -ceq 'invoke') {
  $writer.WriteLine($view.Press().ToString().ToLowerInvariant())
}
`;

const roles = new Set([
  "button",
  "link",
  "tab",
  "checkbox",
  "radio",
  "menuitem",
  "switch",
  "field",
  "item",
]);
const token = (value) =>
  typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

function item(value) {
  if (!value) return null;
  const { id, name, role, x, y, width, height } = value;
  if (
    !token(id) ||
    !roles.has(role) ||
    !cleanName(name) ||
    ![x, y, width, height].every(
      (n) => Number.isFinite(n) && Math.abs(n) <= 1_000_000,
    ) ||
    width < 1 ||
    height < 1
  )
    return null;
  const result = { id, name, role, x, y, width, height };
  if (typeof value.selected === "boolean") result.selected = value.selected;
  return result;
}

function snapshotData(value) {
  if (
    !token(value?.window) ||
    !Array.isArray(value.controls) ||
    value.controls.length > 96
  )
    return null;
  const controls = value.controls.map(item).filter(Boolean);
  if (new Set(controls.map((c) => c.id)).size !== controls.length) return null;
  return { window: value.window, controls };
}

function sameTarget(reply, window, expected) {
  if (
    reply?.window !== window ||
    !Array.isArray(reply.controls) ||
    reply.controls.length !== 1
  )
    return false;
  const current = item(reply.controls[0]);
  return (
    current &&
    Object.keys(expected).every((key) => current[key] === expected[key])
  );
}

function openHelper(start) {
  const { SystemRoot = "C:\\Windows", TEMP, TMP } = process.env;
  const dir = path.join(SystemRoot, "System32", "WindowsPowerShell", "v1.0");
  return start(
    path.join(dir, "powershell.exe"),
    ["-NoLogo", "-NoProfile", "-NonInteractive", "-Mta", "-Command", script],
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
        // PowerShell and the .NET compiler need their normal per-user cache
        // directories. Keep provider keys and third-party module paths out.
        USERPROFILE: process.env.USERPROFILE,
        APPDATA: process.env.APPDATA,
        LOCALAPPDATA: process.env.LOCALAPPDATA,
        ProgramData: process.env.ProgramData,
        ProgramFiles: process.env.ProgramFiles,
        ComSpec: path.join(SystemRoot, "System32", "cmd.exe"),
        PATH: [path.join(SystemRoot, "System32"), SystemRoot, dir].join(";"),
        PSModulePath: path.join(dir, "Modules"),
      },
    },
  );
}

function createAdapter(start = process.platform === "win32" && spawn, reader) {
  function run(method, options) {
    const { window, control, signal, check, point, name } = options ?? {};
    const reading = method === "snapshot",
      press = method === "press";
    const failure = reading ? null : false;
    if (!start || signal?.aborted) return Promise.resolve(failure);
    const request = { self: process.pid };
    let expected;
    if (reading) {
      if (cleanName(name)) request.name = cleanName(name);
    } else {
      expected = item(control);
      if (!token(window) || !expected || (press && expected.role !== "button"))
        return Promise.resolve(false);
      request.window = window;
      request.x = Math.floor(expected.x + expected.width / 2);
      request.y = Math.floor(expected.y + expected.height / 2);
      if (method === "matches" && point) {
        if (!Number.isInteger(point.x) || !Number.isInteger(point.y))
          return Promise.resolve(false);
        request.x = point.x;
        request.y = point.y;
      }
      request.press = press;
      if (expected.role === "item") request.row = true;
    }
    if (reader && !press) {
      return reader
        .query({ ...request, lookup: true }, signal, reading ? 4000 : 2400)
        .then((reply) =>
          signal?.aborted
            ? failure
            : reading
              ? snapshotData(reply)
              : sameTarget(reply, window, expected),
        );
    }

    return new Promise((resolve) => {
      let child,
        buffer = "",
        checking = false,
        confirmed = false,
        result,
        done = false;
      const finish = (value) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", cancel);
        if (child?.exitCode === null) child.kill();
        resolve(value);
      };
      const cancel = () => finish(failure);
      // PowerShell and the UIA compile take over a second on a cold start.
      // Reads may wait longer. An activation keeps its short deadline.
      const timeout = press ? 1850 : reading ? 4000 : 3000,
        deadline = performance.now() + timeout;
      const timer = setTimeout(cancel, timeout);
      try {
        child = openHelper(start);
        signal?.addEventListener("abort", cancel, { once: true });
        child.once("error", cancel);
        child.stdin.once("error", cancel);
        child.stdout.once("error", cancel);
        child.once("close", (code) =>
          finish(
            code === 0 && result !== undefined && !buffer && !signal?.aborted
              ? result
              : failure,
          ),
        );
        child.stdout.setEncoding("utf8").on("data", async (chunk) => {
          if (done) return;
          buffer += chunk;
          if (checking || buffer.length > 96 * 1024 || result !== undefined)
            return cancel();
          if (!buffer.includes("\n")) return;
          try {
            const reply = JSON.parse(buffer);
            buffer = "";
            if (reading) return (result = snapshotData(reply));
            if (confirmed) return (result = reply === true);
            if (signal?.aborted || !sameTarget(reply, window, expected))
              return cancel();
            if (!press) return (result = true);

            // A user may take over while PowerShell or a provider starts.
            if (check) {
              checking = true;
              if ((await check()) === false) return cancel();
              checking = false;
            }
            if (done || signal?.aborted || performance.now() >= deadline)
              return cancel();
            confirmed = true;
            child.stdin.end("invoke\n");
          } catch {
            cancel();
          }
        });
        const line = JSON.stringify(request) + "\n";
        if (press) child.stdin.write(line);
        else child.stdin.end(line);
      } catch {
        cancel();
      }
    });
  }
  // Whether a click at this point left the cursor in a text box.
  async function editing({ point, signal }) {
    if (!reader || ![point?.x, point?.y].every(Number.isInteger)) return false;
    const reply = await reader.query(
      { self: process.pid, lookup: true, editing: true, ...point },
      signal,
      1500,
    );
    return !signal?.aborted && reply?.editing === true;
  }
  return {
    editing,
    snapshot: (options) => run("snapshot", options),
    matches: (options) => run("matches", options),
    press: (options) => run("press", options),
  };
}

// PowerShell reads its input in the PC's old code page. A Hindi name has to
// arrive as plain ASCII.
const ascii = (request) =>
  JSON.stringify(request).replace(
    /[^\x00-\x7f]/g,
    (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
  );

// Compiling the helper takes two seconds, and longer on a busy PC. A read that
// is cancelled or takes too long only stops waiting: its late answer is thrown
// away and the helper goes on. Starting over would cost the next read the same
// wait, so on a slow PC no read would ever get an answer.
const STARTING = 20000;
const HUNG = 1500;
const IDLE = 10 * 60000;

// Start compilation on a partial utterance, without inspecting any window.
// Keep the reader warm for the next requests. It never issues input itself.
function tabReader(open = () => openHelper(spawn)) {
  let child, opened, warm, active, idle, hung;
  let queue = [];

  function settle(job, value) {
    if (!job) return;
    clearTimeout(job.timeout);
    job.signal?.removeEventListener("abort", job.cancel);
    job.resolve(value);
  }
  function close() {
    clearTimeout(idle);
    clearTimeout(hung);
    const running = child,
      job = active;
    child = active = null;
    running?.kill();
    settle(job, null);
  }
  function stop() {
    const jobs = queue;
    queue = [];
    close();
    for (const job of jobs) settle(job, null);
  }
  // Only what the helper was busy with is lost.
  function restart() {
    close();
    if (queue.length) prepare();
    pump();
  }
  function prepare() {
    clearTimeout(idle);
    if (!child) {
      const running = (child = open());
      opened = performance.now();
      warm = false;
      const failed = () => {
        if (running === child) restart();
      };
      running.on("error", failed).on("exit", failed);
      running.stdin.on("error", failed);
      require("node:readline")
        .createInterface({ input: running.stdout })
        .on("line", (line) => {
          if (running !== child) return;
          let value;
          try {
            value = JSON.parse(line);
          } catch {
            return failed();
          }
          clearTimeout(hung);
          warm = true;
          const job = active;
          active = null;
          settle(job, value);
          pump();
        });
    }
    idle = setTimeout(stop, IDLE);
    idle.unref();
  }
  // One request at a time. Its answer is the next line.
  function pump() {
    if (active || !child) return;
    active = queue.shift();
    if (active) child.stdin.write(ascii(active.request) + "\n");
  }
  function giveUp(job) {
    if (job.left) return;
    job.left = true;
    settle(job, null);
    if (job !== active) {
      queue = queue.filter((other) => other !== job);
      return;
    }
    // A single provider call can block for good. Only that is worth a restart.
    clearTimeout(hung);
    hung = setTimeout(
      restart,
      warm ? HUNG : Math.max(HUNG, opened + STARTING - performance.now()),
    );
    hung.unref();
  }
  function query(request, signal, limit = 3500) {
    if (signal?.aborted) return Promise.resolve(null);
    prepare();
    return new Promise((resolve) => {
      const job = { request, signal, resolve };
      job.cancel = () => giveUp(job);
      job.timeout = setTimeout(job.cancel, limit);
      signal?.addEventListener("abort", job.cancel, { once: true });
      queue.push(job);
      pump();
    });
  }
  function read(probe, header = false) {
    return query({ self: process.pid, tabs: true, probe, header });
  }
  // Nobody waits for an answer any more. The helper itself stays.
  function cancel() {
    for (const job of [active, ...queue]) if (job) giveUp(job);
  }
  // Whether it has answered since it started, so the next answer is quick.
  const ready = () => !!child && warm;
  return { prepare, ready, read, query, cancel, stop };
}
// Reuse only the read-only process within a command. A new ActiveWindow
// and hit test are required for every lookup. Invokes stay one-shot.
function controlReader(warmReader) {
  const reader = warmReader || tabReader();
  // A shared reader is owned by the voice session. Access.close still
  // aborts in-flight requests. Only idle helpers survive a turn boundary.
  return {
    ...createAdapter(spawn, reader),
    close: warmReader ? undefined : reader.stop,
  };
}
module.exports = {
  createAdapter,
  tabReader,
  controlReader,
  ...createAdapter(),
};
