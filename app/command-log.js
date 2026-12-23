// What one command went through: what was said, each step and how long every
// part took. It lives in memory only and ends with the app. The dashboard and
// the floating bar show it.
const waiting = new Set([
  "Starting voice…",
  "Connecting to ChatGPT",
  "Looking at your screen",
  "Thinking",
  "Checking the result",
  "Working",
]);
const hidden = /password|passcode|otp|\bpin\b|card|cvv|token|secret/i;
const tidy = (text, length) =>
  String(text || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, length);

class CommandLog {
  constructor(now = () => Date.now()) {
    this.now = now;
    this.id = 0;
    this.current = null;
    this.loudAt = 0;
  }
  // The microphone is loud: the person is still talking.
  sound() {
    this.loudAt = this.now();
  }
  open(text, spoken) {
    this.current = {
      id: ++this.id,
      text,
      spoken,
      at: this.now(),
      heardAt: this.now(),
      steps: [],
      state: "deciding",
    };
    return this.current;
  }
  // A new voice request. Words arrive while the person speaks.
  turn() {
    this.open("", true);
  }
  heard(text) {
    const said = tidy(text, 300);
    if (!said) return;
    const current = this.running() || this.open("", true);
    // A correction in the middle of a task belongs to the same command.
    if (current.steps.length) return;
    current.text = hidden.test(said) ? "A private request" : said;
    current.heardAt = this.now();
  }
  // A typed command, or one that Neon understood without an AI.
  begin(text) {
    const said = tidy(text, 300);
    this.open(hidden.test(said) ? "A private request" : said, false);
  }
  running() {
    return this.current && !this.current.endedAt ? this.current : null;
  }
  step(text, waits = false) {
    const current = this.running();
    const name = tidy(text, 120);
    if (!current || !name || waits || waiting.has(name)) return;
    const last = current.steps.at(-1);
    if (last && last.name === name) return;
    const at = this.now();
    if (last) last.ms = at - last.at;
    if (!current.steps.length) {
      current.actedAt = at;
      current.state = "doing";
    }
    // A long task keeps its newest steps.
    current.steps.push({ name, at });
    current.count = (current.count || 0) + 1;
    if (current.steps.length > 12) current.steps.shift();
  }
  // "done", "reply", "note", "notice", "paused", "missed", "stopped"
  end(kind, text) {
    const current = this.running();
    if (!current) return;
    // Voice that ended with nothing said and nothing done is not a command.
    if (!current.text && !current.steps.length) {
      this.current = null;
      return;
    }
    const at = this.now();
    const last = current.steps.at(-1);
    if (last) last.ms = at - last.at;
    Object.assign(current, {
      endedAt: at,
      state: kind,
      result: tidy(text, 240),
    });
  }
  snapshot() {
    const c = this.current;
    if (!c || (!c.text && !c.steps.length)) return null;
    const until = c.actedAt || c.endedAt || this.now();
    // The wait starts when the person stops talking. Music in the background
    // keeps the microphone loud; the last words are the better mark then.
    if (c.spoken && !c.spokeAt && (c.actedAt || c.endedAt))
      c.spokeAt =
        this.loudAt >= c.at - 30000 && until - this.loudAt > 300
          ? Math.min(this.loudAt, until)
          : c.heardAt;
    const from = c.spoken ? c.spokeAt || c.heardAt : c.at;
    const heard = c.spoken ? Math.min(until, Math.max(from, c.heardAt)) : from;
    return {
      id: c.id,
      text: c.text,
      at: c.at,
      from,
      state: c.state,
      done: !!c.endedAt,
      result: c.result || "",
      count: c.count || 0,
      steps: c.steps.map(({ name, at, ms }) => ({ name, at, ms })),
      hear: heard - from,
      decide: until - heard,
      act: c.actedAt ? (c.endedAt || this.now()) - c.actedAt : 0,
    };
  }
}
module.exports = { CommandLog };
