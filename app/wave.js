// The mountain skyline of the setup screens.
const hash = (n) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};
const noise = (x) => {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash(i) * (1 - u) + hash(i + 1) * u;
};
function ridge(x, seed) {
  let value = 0;
  let size = 0.56;
  let rate = 1;
  for (let octave = 0; octave < 6; octave++) {
    value +=
      size * (1 - Math.abs(2 * noise(x * rate + seed + octave * 17) - 1));
    size *= 0.46;
    rate *= 2.07;
  }
  return value;
}
// The voice: six bars that rise with the real microphone level.
const bars = [0.44, 0.7, 0.9, 0.62, 0.82, 0.38];
function drawWave(canvas, level, time) {
  const ratio = Math.min(2, devicePixelRatio) || 1;
  const { clientWidth: width, clientHeight: height } = canvas;
  if (!width) return;
  if (canvas.width !== Math.round(width * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const context = canvas.getContext("2d");
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);
  context.strokeStyle =
    getComputedStyle(canvas).getPropertyValue("--color-ice");
  context.lineCap = "round";
  const thick = Math.min(4, width / 14);
  context.lineWidth = thick;
  context.beginPath();
  bars.forEach((tall, i) => {
    const x = thick / 2 + ((width - thick) * i) / (bars.length - 1);
    const sway = 0.72 + 0.28 * Math.sin(time / (95 + i * 13) + i * 1.9);
    const half = Math.max(
      0.5,
      ((height - thick) / 2) * tall * Math.min(1, level * 1.5) * sway,
    );
    context.moveTo(x, height / 2 - half);
    context.lineTo(x, height / 2 + half);
  });
  context.stroke();
}
// Draws only while the canvas is on screen and somebody speaks. Levels arrive
// with the audio.
class Wave {
  constructor(canvas) {
    this.canvas = canvas;
    this.level = this.target = 0;
    this.on = false;
    this.still = matchMedia("(prefers-reduced-motion: reduce)");
  }
  set(level) {
    this.target = Math.max(0, Math.min(1, level));
    if (this.on && this.target > 0.04) this.run();
  }
  start() {
    if (this.on) return;
    this.on = true;
    this.run();
  }
  run() {
    if (this.frame) return;
    const step = (time) => {
      this.level += (this.target - this.level) * 0.22;
      const quiet = this.level < 0.04 && this.target < 0.04;
      drawWave(
        this.canvas,
        quiet ? 0 : this.level,
        this.still.matches ? 0 : time,
      );
      this.frame = quiet ? null : requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
  stop() {
    cancelAnimationFrame(this.frame);
    this.frame = null;
    this.on = false;
    this.level = this.target = 0;
  }
}
// Speech sits between about -50 and -15 dB. Map that range to the ridge.
function loudness(bytes) {
  const samples = ArrayBuffer.isView(bytes)
    ? new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2)
    : new Int16Array(bytes);
  let power = 0;
  for (const sample of samples) power += sample * sample;
  const db = 10 * Math.log10(power / samples.length / 2 ** 30 + 1e-9);
  return Math.max(0, Math.min(1, (db + 52) / 36));
}
if (typeof module !== "undefined") module.exports = { loudness, ridge };
