// The desktop reviews guarded steps in its own window. Headless, the only
// channel the model and a pipe can't answer is the controlling terminal, so
// approval is read from /dev/tty and never from stdin. Each prompt shows a new
// code, so keys typed before it appeared, including by the model, don't count.
const fs = require("node:fs");
const tty = require("node:tty");
const { randomInt } = require("node:crypto");
const { createInterface } = require("node:readline");

function openTerminal(file = "/dev/tty") {
  let fd;
  try {
    fd = fs.openSync(file, "r+");
  } catch {
    return null;
  }
  if (!tty.isatty(fd)) {
    fs.closeSync(fd);
    return null;
  }
  return {
    input: new tty.ReadStream(fd),
    write: (text) => fs.writeSync(fd, text),
  };
}

// Escape control and format characters so model text can't move the cursor,
// clear a line or reorder what the terminal shows. Newlines and tabs stay.
const escapeCodeUnit = (u) =>
  "\\u" + u.charCodeAt(0).toString(16).padStart(4, "0");
const printable = (text) =>
  String(text).replace(/(?![\n\t])\p{C}/gu, (c) =>
    c.length === 1
      ? escapeCodeUnit(c)
      : escapeCodeUnit(c[0]) + escapeCodeUnit(c[1]),
  );
const quote = (text) => printable(JSON.stringify(text));
const pointer = (a) => a === "move" || a.includes("click") || a === "scroll";

// Only the fields the runner uses for this action, already validated.
function describe({ action, x, y, dy, text }) {
  return [
    action.replaceAll("_", " "),
    pointer(action) && x != null && `at ${x / 10}% across, ${y / 10}% down`,
    action === "scroll" && `by ${dy}`,
    ["type", "press", "open", "label"].includes(action) && quote(text),
  ]
    .filter(Boolean)
    .join(" ");
}

function answer(lines, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(Error("Cancelled"));
    if (signal?.aborted) return abort();
    signal?.addEventListener("abort", abort, { once: true });
    lines.once("line", resolve);
    lines.once("close", () => resolve(""));
  });
}

function terminalApprover({
  open = openTerminal,
  code = () => String(randomInt(1000, 10000)),
} = {}) {
  return async function approve(steps, signal) {
    // A cancelled batch must not show its prompt over the next request's.
    if (signal?.aborted) throw Error("Cancelled");
    const terminal = open();
    if (!terminal)
      throw Error(
        "Paused · Clicks and typing need approval in a terminal. Nothing was sent.",
      );
    const expected = code();
    const lines = createInterface({ input: terminal.input, terminal: false });
    try {
      terminal.write(
        "\nNeon wants to:\n" +
          steps.map((s) => "  " + describe(s) + "\n").join("") +
          `Type ${expected} and press Enter to allow, anything else to refuse: `,
      );
      if ((await answer(lines, signal)).trim() !== expected)
        throw Error("Action cancelled");
    } finally {
      lines.close();
      terminal.input.destroy();
    }
  };
}

// With no terminal (an MCP client starts Neon over pipes), Windows asks on the
// desktop instead: a topmost Yes/No box the model and the pipes can't answer.
// The steps reach PowerShell through an environment variable, never the
// command line, so no step text is ever parsed as script.
const dialogScript =
  "Add-Type -AssemblyName System.Windows.Forms;" +
  "$r=[System.Windows.Forms.MessageBox]::Show($env:NEON_APPROVAL,'Neon needs your approval'," +
  "'YesNo','Warning','Button2','DefaultDesktopOnly');" +
  "if($r -eq 'Yes'){exit 0}else{exit 1}";

function dialogApprover({ spawn = require("node:child_process").spawn } = {}) {
  return function approve(steps, signal) {
    if (signal?.aborted) return Promise.reject(Error("Cancelled"));
    const text =
      "Neon wants to:\n\n" +
      steps.map((s) => "• " + describe(s)).join("\n") +
      "\n\nAllow these steps?";
    return new Promise((resolve, reject) => {
      const child = spawn(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-Command", dialogScript],
        {
          windowsHide: true,
          stdio: "ignore",
          env: { ...process.env, NEON_APPROVAL: text },
        },
      );
      const abort = () => {
        child.kill();
        reject(Error("Cancelled"));
      };
      signal?.addEventListener("abort", abort, { once: true });
      child.once("error", () => reject(Error("Action cancelled")));
      child.once("exit", (code) => {
        signal?.removeEventListener("abort", abort);
        if (code === 0) resolve();
        else reject(Error("Action cancelled"));
      });
    });
  };
}

// The terminal when there is one, else the desktop dialog on Windows.
function desktopApprover({
  platform = process.platform,
  open = openTerminal,
  ...rest
} = {}) {
  const terminal = terminalApprover({ open, ...rest });
  const dialog = platform === "win32" ? dialogApprover(rest) : null;
  return (steps, signal) => (dialog ?? terminal)(steps, signal);
}

module.exports = {
  terminalApprover,
  dialogApprover,
  desktopApprover,
  openTerminal,
  describe,
  printable,
};
