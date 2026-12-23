// Neon's line. One stroke that rests as the N, follows the voice, coils while
// Neon thinks, fills up step by step and ends as a tick. It draws only while
// something changes and stands still the rest of the time.
const SAMPLES = 320;
const lineShapes = {
  // The logo as one smooth line, with a rail on each side.
  idle: (t, s, { points }) => {
    const left = points[0][0];
    if (t < 0.25) return [left * (t / 0.25), 1];
    if (t > 0.75) return [1 - left + left * ((t - 0.75) / 0.25), 0];
    return points[Math.round(((t - 0.25) / 0.5) * (points.length - 1))];
  },
  listening: (t, s, { level }) => {
    const reach = Math.pow(Math.sin(Math.PI * t), 3) * (0.04 + level * 0.66);
    return [
      t,
      0.5 +
        reach *
          (0.6 * Math.sin(t * 44 - s * 9) + 0.4 * Math.sin(t * 71 + s * 6)),
    ];
  },
  thinking: (t, s) => {
    const reach = Math.exp(-Math.pow((t - 0.5) / 0.13, 2));
    const turn = t * 62 - s * 6;
    return [
      t + 0.028 * reach * Math.sin(turn),
      0.5 + 0.3 * reach * Math.cos(turn),
    ];
  },
  doing: (t) => [t, 0.5],
  done: (t) => {
    if (t < 0.32) return [0.43 * (t / 0.32), 0.52];
    if (t > 0.68) return [0.6 + 0.4 * ((t - 0.68) / 0.32), 0.1];
    const k = (t - 0.32) / 0.36;
    return k < 0.36
      ? [0.43 + 0.05 * (k / 0.36), 0.52 + 0.36 * (k / 0.36)]
      : [0.48 + 0.12 * ((k - 0.36) / 0.64), 0.88 - 0.78 * ((k - 0.36) / 0.64)];
  },
};
// The logo's rails, stems, arch and valley, in even steps along the line.
function markPoints(width, height) {
  const half = height * 0.47,
    arch = height * 0.17,
    foot = height * 0.13,
    middle = width / 2;
  const across = 2 * half - 2 * arch,
    down = height - 2 * arch;
  const lean =
    Math.atan2(down, across) + Math.asin((2 * arch) / Math.hypot(across, down));
  const raw = [];
  const bend = (x, y, r, from, to) => {
    for (let i = 0; i <= 40; i++) {
      const angle = from + ((to - from) * i) / 40;
      raw.push([x + r * Math.cos(angle), y + r * Math.sin(angle)]);
    }
  };
  const { PI } = Math;
  bend(middle - half - foot, height - foot, foot, PI / 2, 0);
  bend(middle - half + arch, arch, arch, PI, PI * 1.5 + lean);
  bend(middle + half - arch, height - arch, arch, PI / 2 + lean, 0);
  bend(middle + half + foot, foot, foot, PI, PI * 1.5);
  const far = [0];
  for (let i = 1; i < raw.length; i++)
    far.push(
      far[i - 1] +
        Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]),
    );
  const points = [];
  const count = SAMPLES / 2;
  for (let i = 0, at = 1; i <= count; i++) {
    const goal = (far.at(-1) * i) / count;
    while (at < far.length - 1 && far[at] < goal) at++;
    const k = (goal - far[at - 1]) / (far[at] - far[at - 1] || 1);
    points.push([
      (raw[at - 1][0] + (raw[at][0] - raw[at - 1][0]) * k) / width,
      (raw[at - 1][1] + (raw[at][1] - raw[at - 1][1]) * k) / height,
    ]);
  }
  return points;
}
class Line {
  constructor(canvas) {
    this.canvas = canvas;
    this.phase = "idle";
    this.weights = { idle: 1, listening: 0, thinking: 0, doing: 0, done: 0 };
    this.level = this.heard = 0;
    this.steps = { done: 0, total: 1 };
    this.lit = 0;
    this.effects = "auto";
    this.slow = 0;
    this.calm = matchMedia("(prefers-reduced-motion: reduce)");
    this.inkOf();
    new ResizeObserver(() => this.wake()).observe(canvas);
    matchMedia("(prefers-color-scheme: dark)").addEventListener(
      "change",
      () => {
        this.inkOf();
        this.wake();
      },
    );
    document.addEventListener("visibilitychange", () => this.wake());
  }
  inkOf() {
    const css = getComputedStyle(document.documentElement);
    const get = (name) => css.getPropertyValue(name).trim();
    this.ink = [get("--c1"), get("--c2"), get("--c3")];
    this.back = get("--bg");
    this.core = get("--core");
    this.dark = matchMedia("(prefers-color-scheme: dark)").matches;
  }
  show(phase, steps) {
    if (steps) this.steps = steps;
    if (phase === "doing" && this.phase !== "doing") this.lit = 0;
    if (phase !== this.phase || steps) {
      this.phase = phase;
      this.wake();
    }
  }
  // The microphone's level, 0 to 1. Silence draws nothing new.
  hear(level) {
    this.heard = level;
    if (level > 0.03 && this.phase === "listening") this.wake();
  }
  wake() {
    this.until = performance.now() + 700;
    if (!this.frame && !document.hidden)
      this.frame = requestAnimationFrame((now) => this.tick(now));
  }
  // What still moves after this frame.
  live() {
    if (this.phase === "listening") return this.level > 0.02;
    return this.phase === "thinking" || this.phase === "doing";
  }
  tick(now) {
    this.frame = null;
    if (document.hidden || !this.canvas.clientWidth) return;
    const still = this.calm.matches;
    // Behind on frames for a while: drop the glow and keep the motion.
    if (this.last && now - this.last < 400)
      this.slow += (now - this.last > 34 ? 1 : -1) * 0.5;
    this.slow = Math.max(0, Math.min(40, this.slow));
    this.last = now;
    let moving = 0;
    for (const name in this.weights) {
      const goal = name === this.phase ? 1 : 0;
      this.weights[name] += (goal - this.weights[name]) * (still ? 1 : 0.11);
      moving += Math.abs(goal - this.weights[name]);
    }
    this.level += (this.heard - this.level) * 0.25;
    const { done, total } = this.steps;
    const goal = this.phase === "doing" ? (done + 0.6) / total : 1;
    const before = this.lit;
    this.lit += (Math.min(1, goal) - this.lit) * (still ? 1 : 0.07);
    this.draw(still ? 1.2 : now / 1000);
    // A step that takes long keeps its light. Nothing has to move for that.
    const waits =
      this.phase === "doing" &&
      Math.abs(this.lit - before) < 0.0004 &&
      moving < 0.004;
    if (!still && !waits && (this.live() || moving > 0.004 || now < this.until))
      this.frame = requestAnimationFrame((next) => this.tick(next));
    else this.last = 0;
  }
  draw(seconds) {
    const { canvas, weights: w } = this;
    const width = canvas.clientWidth,
      height = canvas.clientHeight,
      ratio = Math.min(2, devicePixelRatio || 1),
      pad = 26,
      tall = height - pad * 2;
    if (canvas.width !== Math.round(width * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    if (this.size !== width + "x" + height) {
      this.size = width + "x" + height;
      this.points = markPoints(width, tall);
    }
    const g = canvas.getContext("2d");
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, width, height);
    const ink = g.createLinearGradient(width * 0.28, 0, width * 0.72, 0);
    this.ink.forEach((color, i) => ink.addColorStop(i / 2, color));
    const line = [];
    for (let i = 0; i <= SAMPLES; i++) {
      let x = 0,
        y = 0,
        sum = 0;
      for (const name in w) {
        if (w[name] < 0.002) continue;
        const at = lineShapes[name](i / SAMPLES, seconds, this);
        x += at[0] * w[name];
        y += at[1] * w[name];
        sum += w[name];
      }
      line.push([(x / sum) * width, pad + (y / sum) * tall]);
    }
    const trace = (to) => {
      g.beginPath();
      line.forEach(([x, y], i) => {
        if (i / SAMPLES > to) return;
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      });
    };
    // The N and the tick are bolder than the wire that leads to them.
    const swell = (t) => {
      const ease = (low, high) => {
        const x = (0.5 - Math.abs(t - 0.5) - low) / (high - low);
        const k = Math.max(0, Math.min(1, x));
        return k * k * (3 - 2 * k);
      };
      return (
        5 + 19 * w.idle * ease(0.16, 0.25) + 11 * w.done * ease(0.26, 0.33)
      );
    };
    const plain =
      this.effects === "light" || (this.effects === "auto" && this.slow > 12);
    const glow = plain
      ? []
      : this.dark
        ? [
            [46, 0.05],
            [34, 0.08],
          ]
        : [[34, 0.05]];
    g.lineJoin = g.lineCap = "round";
    g.strokeStyle = ink;
    const lay = (to, strength) => {
      for (const [size, alpha] of glow) {
        trace(to);
        g.lineWidth = size * (0.65 + 0.35 * w.idle);
        g.globalAlpha = alpha * strength;
        g.stroke();
      }
      g.globalAlpha = strength;
      trace(to);
      g.lineWidth = 5;
      g.stroke();
      if (strength < 1) return;
      if (w.idle + w.done > 0.02)
        for (let i = 1; i < line.length; i++) {
          const size = swell(i / SAMPLES);
          if (size < 5.2) continue;
          g.beginPath();
          g.moveTo(...line[i - 1]);
          g.lineTo(...line[i]);
          g.lineWidth = size;
          g.stroke();
        }
      if (this.dark && w.idle < 0.98) {
        trace(to);
        g.lineWidth = 1.6;
        g.globalAlpha = 0.85 * (1 - w.idle);
        g.strokeStyle = this.core;
        g.stroke();
        g.strokeStyle = ink;
      }
    };
    if (w.doing > 0.05) {
      const { done, total } = this.steps;
      lay(1, 0.22);
      lay(this.lit, 1);
      for (let i = 0; i < total; i++) {
        const x = width * ((i + 0.5) / total);
        const on = i < done || (i === done && this.lit > (i + 0.45) / total);
        g.beginPath();
        g.arc(x, height / 2, on ? 11 : 8, 0, 7);
        g.globalAlpha = w.doing;
        g.fillStyle = this.back;
        g.fill();
        g.lineWidth = 3;
        g.globalAlpha = w.doing * (on ? 1 : 0.35);
        g.stroke();
        if (!on) continue;
        g.beginPath();
        g.arc(x, height / 2, 4.5, 0, 7);
        g.fillStyle = this.dark ? this.core : this.ink[1];
        g.fill();
      }
    } else lay(1, 1);
    g.globalAlpha = 1;
  }
}
if (typeof module !== "undefined")
  module.exports = { Line, lineShapes, markPoints };
