// Corner shapes follow the system, as in Neon's other windows.
if (!/Mac/.test(navigator.platform))
  document.documentElement.classList.add("win");
const place = (el, left, top, width, height) =>
  Object.assign(el.style, {
    left: left + "px",
    top: top + "px",
    width: width + "px",
    height: height + "px",
  });
function add(action) {
  const el = document.createElement("div");
  el.className = "mark " + action;
  document.body.append(el);
  return el;
}
// A box stands a little outside its target, but never off the screen.
function drawBox(el, x, y, w, h) {
  const edge = 4;
  const left = Math.max(edge, x - 10);
  const top = Math.max(edge, y - 10);
  const right = Math.min(innerWidth - edge, x + w + 10);
  const bottom = Math.min(innerHeight - edge, y + h + 10);
  place(el, left, top, Math.max(0, right - left), Math.max(0, bottom - top));
}
function drawLine(el, x, y, w, h) {
  place(el, x, y, w, h);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", "100%");
  svg.setAttribute("height", "100%");
  svg.innerHTML = '<line x2="100%" y2="100%"/>';
  el.append(svg);
}
// Overlay colours people can pick in Settings. The label text stays readable.
const palette = {
  blue: ["#1763e6", "#ffffff"],
  cyan: ["#19d3e0", "#06121a"],
  pink: ["#e83fc4", "#ffffff"],
  green: ["#22c467", "#06140c"],
  amber: ["#f5a524", "#1a1204"],
};
function paint(color) {
  const [accent, text] = palette[color] || palette.blue;
  const root = document.documentElement.style;
  root.setProperty("--color-accent", accent);
  root.setProperty("--color-text", text);
}
sky.on("clear", () => document.body.replaceChildren());
sky.on("mark", (s) => {
  paint(s.color);
  if (s.action === "pointer") {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const tip = add("pointer");
    tip.innerHTML =
      '<svg viewBox="0 0 30 34" width="30" height="34"><path d="M3 2 26 17.5 15.5 19.5 10 30z" fill="#09080f" stroke="#5ffbf1" stroke-linejoin="round" stroke-width="2.4"/></svg>';
    if (s.name) {
      const name = document.createElement("b");
      name.textContent = s.name;
      tip.append(name);
      // Near the right edge the name stands on the other side.
      const end = s.path.at(-1);
      if (end && end.x > innerWidth - 270) tip.classList.add("left");
    }
    place(tip, -3, -2, 30, 34);
    tip.animate(
      s.path.map((p) => ({
        transform: "translate(" + p.x + "px," + p.y + "px)",
      })),
      { duration: s.duration, fill: "forwards" },
    );
    return;
  }
  if (s.action === "pulse") {
    // Show exactly where Neon clicked: a ring that lands, then an echo.
    const ring = add("pulse");
    place(ring, s.x - 32, s.y - 32, 64, 64);
    ring.animate(
      [
        { transform: "scale(.25)", opacity: 1 },
        { transform: "scale(1)", opacity: 0.95, offset: 0.45 },
        { transform: "scale(1.25)", opacity: 0 },
      ],
      { duration: 300, easing: "ease-out", fill: "forwards" },
    ).onfinish = () => ring.remove();
    const echo = add("pulse");
    echo.classList.add("echo");
    place(echo, s.x - 32, s.y - 32, 64, 64);
    echo.animate(
      [
        { transform: "scale(.6)", opacity: 0 },
        { transform: "scale(.8)", opacity: 0.9, offset: 0.3 },
        { transform: "scale(1.7)", opacity: 0 },
      ],
      { duration: 300, delay: 40, easing: "ease-out", fill: "forwards" },
    ).onfinish = () => echo.remove();
    return;
  }
  if (s.action === "numbers") {
    document.body.replaceChildren();
    for (const [i, { x, y }] of s.points.entries()) {
      const badge = add("number");
      badge.style.left = x + "px";
      badge.style.top = y + "px";
      badge.textContent = String(i + 1);
    }
    return;
  }
  const el = add(s.action);
  const x = (s.x * innerWidth) / 1000;
  const y = (s.y * innerHeight) / 1000;
  if (s.action === "label") {
    place(el, x, y, 0, 0);
    return placeLabel(el, s);
  }
  const w = ((s.w || 0) * innerWidth) / 1000;
  const h = ((s.h || 0) * innerHeight) / 1000;
  if (s.action === "line") drawLine(el, x, y, w, h);
  else {
    drawBox(el, x, y, w, h);
    // Guide mode circles what to use instead of boxing it.
    if (s.circle) el.style.borderRadius = "50%";
  }
  if (s.text) placeCaption(el, s.text);
});
