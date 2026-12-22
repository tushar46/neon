const fs = require("node:fs");

// A short plain-text log of what Neon did, so a task that went wrong can be
// explained afterwards. Each line is a time and an event: the task, each
// step's kind (never the text typed), and how it ended. It stays on this PC,
// keeps about the last 2,000 lines, and is never sent anywhere.
const LIMIT = 256 * 1024;
const secret = /sk-[\w-]{8,}|AIza[\w-]{20,}|bearer\s+\S+|djEw[\w+/=]{10,}/giu;
function createActivityLog(file) {
  return function log(text) {
    if (!file) return;
    const line =
      new Date().toISOString() +
      " " +
      String(text || "")
        .replace(secret, "<redacted>")
        .replace(/[\r\n]+/g, " ")
        .slice(0, 400) +
      "\n";
    try {
      if (fs.existsSync(file) && fs.statSync(file).size > LIMIT) {
        const kept = fs.readFileSync(file, "utf8").slice(-LIMIT / 2);
        fs.writeFileSync(file, kept.slice(kept.indexOf("\n") + 1));
      }
      fs.appendFileSync(file, line);
    } catch {}
  };
}
module.exports = { createActivityLog };
