const main = document.querySelector("main");
const svg = main.querySelector(".thread");
const guide = svg.querySelector(".guide");
const draw = svg.querySelector(".draw");
const tip = svg.querySelector("circle");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let stops = [],
  headings = [],
  total = 0,
  frame = 0,
  position,
  lastTime = 0;

function layout() {
  if (main.hidden) return;
  const bounds = main.getBoundingClientRect();
  const box = (el) => {
    const r = el.getBoundingClientRect();
    return {
      x: r.left - bounds.left,
      y: r.top - bounds.top,
      w: r.width,
      h: r.height,
      bottom: r.bottom - bounds.top,
      cx: r.left - bounds.left + r.width / 2,
      cy: r.top - bounds.top + r.height / 2,
    };
  };
  const rect = (selector) => box(main.querySelector(selector));
  const width = bounds.width,
    mid = width / 2;
  const left = Math.min(rect("#dates").x * 0.48, 100),
    right = width - left;
  const start = rect(".sky").bottom;
  const small = width <= 800;
  const k = Math.min(1, mid / 400);
  let path = "M " + mid + " " + (start - 62);
  const curve = (...coords) => {
    path += " C " + coords.join(" ");
  };
  stops = [];
  // Separate the connecting strokes from the slower, individually timed loops.
  function mark(y, loop = false) {
    guide.setAttribute("d", path);
    stops.push({
      y: Math.max(y, (stops.at(-1)?.y ?? 0) + 1),
      len: guide.getTotalLength(),
      loop,
    });
  }
  curve(mid, start + 8, mid * 0.48, start - 15, mid * 0.44, start - 32);
  path += " c " + [-40 * k, -35, 60 * k, -35, 9 * k, 0].join(" ");
  curve(mid * 0.33, start - 6, left, start - 65, left, start + 12);
  mark(start);
  headings = [...main.querySelectorAll("section h2")].map((el) => ({
    el: el.parentElement,
    y: box(el).cy,
  }));

  let side = left,
    previous = start + 12;
  function descend(y) {
    const bend =
      (side === left ? 1 : -1) *
      Math.min(left * 0.48, 36, Math.abs(y - previous) * 0.09);
    const gap = y - previous;
    curve(
      side + bend,
      previous + gap * 0.38,
      side - bend,
      y - gap * 0.35,
      side,
      y,
    );
    previous = y;
  }
  function cross(y) {
    const opposite = side === left ? right : left;
    const dir = side === left ? 1 : -1;
    curve(side, y + 45, mid - dir * width * 0.12, y + 68, mid, y + 31);
    curve(mid + dir * 45 * k, y - 9, mid - dir * 51 * k, y - 8, mid, y + 31);
    curve(mid + dir * width * 0.14, y + 78, opposite, y + 19, opposite, y + 76);
    side = opposite;
    previous = y + 76;
  }
  // Each loop enters and exits at the lower edge, away from the letters.
  function ring(r, dir) {
    const { cx: x, cy: y, rx, ry } = r;
    const a = rx * dir;
    curve(x + a * 0.66, y + ry * 0.96, x + a, y + ry * 0.45, x + a, y - 2);
    curve(x + a, y - ry * 0.77, x + a * 0.53, y - ry - 2, x, y - ry);
    curve(x - a * 0.68, y - ry + 1, x - a, y - ry * 0.51, x - a, y + 2);
    curve(x - a, y + ry * 0.77, x - a * 0.55, y + ry + 2, x + a * 0.16, y + ry);
  }
  function sweep(selector, award) {
    const rows = [];
    for (const el of main.querySelectorAll(selector)) {
      const r = box(el),
        cell = box(award ? el.parentElement : el.parentElement.parentElement);
      const rx = Math.min(r.w * 0.55 + (small ? 10 : 13), cell.w / 2 - 6);
      const ry = r.h * 0.56 + (r.h > 36 ? 13 : 8);
      const row = rows.at(-1);
      if (!row || Math.abs(row.y - cell.y) > 3)
        rows.push({ y: cell.y, targets: [] });
      rows.at(-1).targets.push({ ...r, rx, ry });
    }
    rows.forEach((row) => {
      const dir = side === left ? 1 : -1;
      const targets = dir === 1 ? row.targets : row.targets.reverse();
      const first = targets[0];
      const span =
        rows.length === 1
          ? award
            ? 212
            : 181
          : targets.length === 2
            ? 85
            : 56;
      const step = (2 * span) / (targets.length + 0.24);
      let beat = first.cy - span;
      descend(first.cy - 35);
      mark(first.cy - span);
      let px = side,
        py = previous;
      for (const r of targets) {
        const bottom = r.cy + r.ry;
        const gap = r.cx - px;
        if (px === side)
          curve(
            px,
            bottom + 24,
            px + gap * 0.46,
            bottom + 8,
            r.cx - dir * r.rx * 0.12,
            bottom,
          );
        else
          curve(
            px + gap * 0.39,
            py + 7,
            px + gap * 0.58,
            bottom + 15,
            r.cx - dir * r.rx * 0.12,
            bottom,
          );
        mark(beat + step * 0.24);
        ring(r, dir);
        mark(beat + step * 0.94, true);
        // Hold the completed circle for a short beat before moving on.
        mark(beat + step);
        beat += step;
        px = r.cx + dir * r.rx * 0.16;
        py = bottom;
      }
      side = side === left ? right : left;
      curve(px + (side - px) * 0.47, py - 1, side, py - 12, side, py + 24);
      previous = py + 24;
      mark(first.cy + span);
    });
  }
  sweep(".schedule strong", false);
  const cards = rect("#cards");
  descend(cards.bottom + 18);
  mark(cards.bottom - 70);
  cross(previous);
  mark(cards.bottom + 100);
  sweep(".awards strong", true);
  const rules = rect("#rules");
  descend(rules.y - 42);
  cross(previous);
  mark(rules.y + 58);
  const end = bounds.height - 52;
  descend(end);
  curve(side, end + 46, mid, end + 32, mid, end + 10);
  mark(bounds.height);
  total = stops.at(-1).len;
  draw.setAttribute("d", path);
  draw.style.strokeDasharray = String(total);
  resetMotion();
}

function resetMotion() {
  cancelAnimationFrame(frame);
  position = undefined;
  render(performance.now());
}

function render(now) {
  frame = 0;
  if (!stops.length || main.hidden) return;
  const bounds = main.getBoundingClientRect();
  const remaining = Math.max(
    0,
    document.documentElement.scrollHeight - innerHeight - scrollY,
  );
  const target = reduced.matches
    ? bounds.height
    : Math.max(
        innerHeight * 0.6 - bounds.top,
        bounds.height - remaining * 1.65,
      );
  // Smooth wheel steps independently of display refresh rate. Large jumps
  // catch up faster so the marker doesn't trail a section link or fast fling.
  const dt = Math.min(48, Math.max(0, now - lastTime));
  lastTime = now;
  if (position === undefined || reduced.matches) position = target;
  const delta = target - position;
  const distance = Math.abs(delta);
  const speed = 0.245 + Math.max(0, distance - 115) * 0.0045;
  if (distance < 0.25) position = target;
  else {
    position +=
      Math.sign(delta) *
      Math.min(speed * dt, distance * (1 - Math.exp(-dt / 92)));
    frame = requestAnimationFrame(render);
  }
  const cursor = position;
  for (const h of headings) h.el.classList.toggle("reached", cursor >= h.y);
  let visible = stops[0].len;
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1],
      b = stops[i];
    if (cursor <= a.y) break;
    const fraction = Math.min(1, (cursor - a.y) / (b.y - a.y));
    const progress = b.loop
      ? fraction * fraction * (3 - 2 * fraction)
      : fraction;
    visible = a.len + (b.len - a.len) * progress;
    if (fraction < 1) break;
  }
  draw.style.strokeDashoffset = String(total - visible);
  const p = guide.getPointAtLength(visible);
  tip.setAttribute("cx", p.x);
  tip.setAttribute("cy", p.y);
}
const observer = new ResizeObserver(layout);
observer.observe(main);
main
  .querySelectorAll(".schedule strong,.awards strong")
  .forEach((el) => observer.observe(el));
document.fonts.ready.then(layout);
reduced.addEventListener("change", resetMotion);
addEventListener(
  "scroll",
  () => {
    if (!frame && !reduced.matches) {
      lastTime = performance.now();
      frame = requestAnimationFrame(render);
    }
  },
  { passive: true },
);
