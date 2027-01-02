/**
 * The drawing board at the end of the page: the editor's own brushes, and a vase that still needs its flowers.
 * Loaded only when somebody scrolls near it. What is drawn goes along to the editor as layers.
 */
import { brushMark, strokeOutline, writePath, type BrushKind, type BrushSample } from "@viewport/engine";
import { keepSketch, type SketchStroke } from "../editor/sketch";

/** The board is 600 units high. Its width follows the screen, counted from the middle. */
const HIGH = 600;
const WALL = "#ffd731";
const SIZES: Partial<Record<BrushKind, number>> = { ink: 15, paint: 38, chalk: 34, spray: 100, marker: 28 };

interface Mark extends SketchStroke {
  shape: Path2D;
  /** Marks with the same number are taken back together. */
  step: number;
}
type Spot = [number, number];

const random = (from: number, to: number) => from + Math.random() * (to - from);
const ring = (x: number, y: number, rx: number, ry = rx, n = 14): Spot[] => Array.from({ length: n + 1 }, (_, i) => [x + Math.cos((i / n) * 6.2832) * rx, y + Math.sin((i / n) * 6.2832) * ry]);
/** A smooth line through a few places, as a steady hand would draw it. */
function through(spots: Spot[]): BrushSample[] {
  const out: Spot[] = [];
  for (let i = 0; i < spots.length - 1; i++) {
    const [a, b, c, d] = [spots[Math.max(0, i - 1)]!, spots[i]!, spots[i + 1]!, spots[Math.min(spots.length - 1, i + 2)]!];
    for (let k = 0; k < 12; k++) {
      const t = k / 12;
      const at = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      out.push([at(0), at(1)]);
    }
  }
  out.push(spots.at(-1)!);
  return out.map(([x, y], i) => ({ x, y, time: i * 16, pressure: 0.55 }));
}
/** Where the stems end, waiting for a flower. */
const TIPS: Spot[] = [[-146, 168], [34, 112], [190, 196], [-226, 300], [236, 336]];

export function startSketch(board: HTMLElement, form: HTMLFormElement, still: boolean) {
  const [base, top] = [...board.querySelectorAll("canvas")] as [HTMLCanvasElement, HTMLCanvasElement];
  const one = <T extends Element>(q: string) => form.querySelector<T>(q)!;
  const [undo, grow, open] = [one<HTMLButtonElement>(".undo"), one<HTMLButtonElement>(".grow"), one<HTMLButtonElement>(".open")];
  const brushes = [...form.querySelectorAll<HTMLButtonElement>("[data-brush]")];
  const inks = [...form.querySelectorAll<HTMLButtonElement>("[data-ink]")];

  let kind: BrushKind = "paint";
  let color = "#ff6fa8";
  let scale = 1;
  let wide = 960;
  let step = 0;
  let marks: Mark[] = [];
  let tips = [...TIPS];
  let waiting: (() => void)[] = [];

  const view = (canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(scale, 0, 0, scale, canvas.width / 2, 0);
    return ctx;
  };
  const fill = (ctx: CanvasRenderingContext2D, m: Pick<Mark, "shape" | "color">) => {
    ctx.fillStyle = m.color;
    ctx.fill(m.shape);
  };
  const clear = (canvas: HTMLCanvasElement) => canvas.getContext("2d")!.clearRect(0, 0, canvas.width, canvas.height);
  const wipe = (canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    clear(canvas);
  };
  const paint = () => {
    wipe(base);
    const ctx = view(base);
    for (const m of marks) fill(ctx, m);
  };
  const fit = () => {
    const box = board.getBoundingClientRect();
    const sharp = Math.min(2, devicePixelRatio || 1);
    for (const c of [base, top]) [c.width, c.height] = [Math.round(box.width * sharp), Math.round(box.height * sharp)];
    scale = base.height / HIGH;
    wide = base.width / scale;
    paint();
  };

  const outline = (k: BrushKind, size: number, samples: BrushSample[], seed: number) => writePath(strokeOutline({ kind: k, size, samples, seed, zoom: 1.4 }));
  const add = (k: BrushKind, ink: string, path: string) => {
    if (!path) return;
    const mark = { name: k, color: ink, path, shape: new Path2D(path), step };
    marks.push(mark);
    fill(view(base), mark);
  };
  const lay = (k: BrushKind, ink: string, size: number, spots: Spot[]) => add(k, ink, outline(k, size, through(spots), Math.floor(Math.random() * 1e9)));
  /** One after the other, so that it can be watched. */
  const later = (job: () => void) => {
    if (still) return job();
    waiting.push(job);
    if (waiting.length === 1) next();
  };
  const next = () =>
    setTimeout(() => {
      waiting.shift()?.();
      if (waiting.length) next();
    }, 34);

  const drawn = () => marks.some((m) => m.step > 0);
  const say = () => {
    undo.disabled = !drawn();
    board.classList.toggle("touched", drawn());
    open.textContent = drawn() ? "Keep drawing in the editor" : "Open an empty page";
  };

  // ---------- what is there already
  const stillLife = () => {
    for (const [y, c] of [[516, "#3fc788"], [560, "#55db9c"], [598, "#37b87b"]] as const) lay("paint", c, 70, [[-1100, y + 4], [-400, y - 4], [300, y + 5], [1100, y - 2]]);
    lay("ink", "#1f5e3a", 15, [[-10, 392], [-35, 300], [-100, 225], TIPS[0]!]);
    lay("ink", "#2b7a4b", 14, [[0, 392], [5, 270], [24, 170], TIPS[1]!]);
    lay("ink", "#1f5e3a", 14, [[15, 392], [60, 300], [132, 232], TIPS[2]!]);
    lay("ink", "#2b7a4b", 12, [[-6, 392], [-58, 326], [-160, 304], TIPS[3]!]);
    lay("ink", "#2b7a4b", 11, [[15, 392], [88, 334], [170, 324], TIPS[4]!]);
    const leaf = (x: number, y: number, turn: number, long: number, c: string) => {
      const r = (u: number, v: number): Spot => [x + (Math.cos(turn) * u - Math.sin(turn) * v) * long, y + (Math.sin(turn) * u + Math.cos(turn) * v) * long];
      lay("fill", c, 2, [r(0, 0), r(0.3, -0.2), r(0.7, -0.16), r(1, 0), r(0.7, 0.14), r(0.3, 0.17), r(0, 0)]);
      lay("pencil", "#eaffd9", 2.5, [r(0.08, 0), r(0.5, -0.02), r(0.88, 0)]);
    };
    leaf(-45, 285, -2.7, 92, "#1f7a3c");
    leaf(8, 255, -0.5, 96, "#1f5e3a");
    leaf(80, 285, 0.35, 90, "#1f7a3c");
    leaf(-110, 302, 2.5, 74, "#1f5e3a");
    lay("fill", "#fb4903", 2, [[-48, 388], [-38, 372], [0, 368], [40, 372], [50, 388], [42, 412], [68, 452], [76, 505], [46, 548], [0, 554], [-44, 548], [-74, 505], [-66, 452], [-40, 412], [-48, 388]]);
    lay("paint", "#c93400", 34, [[46, 424], [60, 470], [54, 520], [30, 540]]);
    lay("chalk", "#ffb08a", 18, [[-42, 440], [-54, 480], [-48, 518]]);
    lay("ink", "#fff", 13, [[-60, 470], [-35, 484], [-10, 468], [15, 484], [40, 468], [66, 482]]);
    lay("ink", "#000", 6, [[-46, 386], [0, 396], [48, 386]]);
  };

  // ---------- a flower of its own, for who would rather watch
  const COLOURS = [["#ff6fa8", "#f0457f"], ["#fff", "#f1ecff"], ["#e5322d", "#ff6b4a"], ["#8a3fd1", "#a968e6"]] as const;
  const flower = ([x, y]: Spot) => {
    const [a, b] = COLOURS[Math.floor(random(0, COLOURS.length))]!;
    const r = random(50, 76);
    if (Math.random() < 0.3) {
      for (const [part, c] of [[1, b], [0.76, a], [0.5, b]] as const) later(() => lay("fill", c, 2, ring(x, y, r * 0.82 * part, r * 0.76 * part, 9)));
      return later(() => lay("ink", "#000", 6, Array.from({ length: 18 }, (_, i): Spot => [x + Math.cos(i * 0.62) * (4 + i * 2), y + Math.sin(i * 0.62) * (4 + i * 1.8)])));
    }
    const petals = Math.round(random(8, 12));
    for (let i = 0; i < petals; i++) {
      const turn = (i / petals) * 6.2832 + 0.2;
      later(() => lay("paint", i % 2 ? a : b, r * 0.5, [0.25, 0.65, 1].map((d): Spot => [x + Math.cos(turn) * r * d, y + Math.sin(turn) * r * d])));
    }
    later(() => lay("fill", "#ffb300", 2, ring(x, y, r * 0.3)));
    later(() => lay("chalk", "#8a3b00", r * 0.28, ring(x, y, r * 0.16, r * 0.16, 8)));
  };
  grow.addEventListener("click", () => {
    if (waiting.length) return;
    step++;
    const tip = tips.shift();
    if (tip) flower(tip);
    else {
      // Every stem has one: the next grows from the table.
      const side = Math.random() < 0.5 ? -1 : 1;
      const x = side * random(Math.min(130, wide / 4), wide / 2 - 50);
      const y = random(200, 380);
      later(() => lay("ink", "#1f5e3a", 12, [[x + random(-20, 20), 560], [x - side * 14, (560 + y) / 2], [x, y]]));
      flower([x, y]);
    }
    later(say);
  });

  // ---------- drawing
  let stroke: { pointer: number; samples: BrushSample[]; seed: number } | null = null;
  const place = (e: PointerEvent): BrushSample => {
    const box = top.getBoundingClientRect();
    return { x: ((e.clientX - box.left) / box.width - 0.5) * wide, y: ((e.clientY - box.top) / box.height) * HIGH, time: e.timeStamp, ...(e.pointerType === "pen" && e.pressure > 0 && { pressure: e.pressure }) };
  };
  const path = () => outline(kind, SIZES[kind]!, stroke!.samples, stroke!.seed);
  let asked = false;
  const preview = () => {
    if (asked) return;
    asked = true;
    requestAnimationFrame(() => {
      asked = false;
      wipe(top);
      if (stroke) fill(view(top), { color, shape: new Path2D(path()) });
    });
  };
  top.addEventListener("pointerdown", (e) => {
    if (stroke || e.button !== 0) return;
    top.setPointerCapture(e.pointerId);
    stroke = { pointer: e.pointerId, samples: [place(e)], seed: Math.floor(Math.random() * 1e9) };
    preview();
  });
  top.addEventListener("pointermove", (e) => {
    if (e.pointerId !== stroke?.pointer) return;
    const all = e.getCoalescedEvents?.() ?? [];
    stroke.samples.push(...(all.length ? all : [e]).map(place));
    preview();
  });
  top.addEventListener("lostpointercapture", (e) => {
    if (e.pointerId !== stroke?.pointer) return;
    step++;
    // A stem that got its flower by hand does not need another.
    tips = tips.filter(([x, y]) => !stroke!.samples.some((p) => Math.hypot(p.x - x, p.y - y) < 60));
    add(kind, color, path());
    stroke = null;
    wipe(top);
    say();
  });

  const press = (list: HTMLButtonElement[], chosen: HTMLButtonElement) => list.forEach((b) => b.setAttribute("aria-pressed", String(b === chosen)));
  for (const b of brushes) b.querySelector("path")!.setAttribute("d", brushMark(b.dataset.brush as BrushKind));
  for (const b of brushes) b.addEventListener("click", () => ((kind = b.dataset.brush as BrushKind), press(brushes, b)));
  for (const b of inks) b.addEventListener("click", () => ((color = b.dataset.ink!), press(inks, b)));
  undo.addEventListener("click", () => {
    if (waiting.length || !drawn()) return;
    const last = marks.at(-1)!.step;
    marks = marks.filter((m) => m.step !== last);
    tips = TIPS.filter(([x, y]) => !marks.some((m) => m.step && base.getContext("2d")!.isPointInPath(m.shape, x, y)));
    paint();
    say();
  });
  form.addEventListener("submit", () => {
    const carry = one<HTMLInputElement>("[name=sketch]");
    // An empty page stays an empty page.
    carry.disabled = !drawn() || !keepSketch({ width: Math.round(wide), height: HIGH, color: WALL, strokes: marks.map(({ name, color, path }) => ({ name, color, path })) });
  });

  new ResizeObserver(fit).observe(board);
  fit();
  stillLife();
  say();
  board.classList.add("ready");
}
