/**
 * Drawing by hand. A stroke becomes the outline of what the brush leaves behind, stored like any other drawn
 * shape, so it can be recoloured, edited, erased, exported and published without the rest of Viewport knowing.
 */
import { writePath, type PathPoint, type Point, type Subpath } from "@viewport/engine";

export const BRUSHES = [
  { kind: "pencil", label: "Pencil", size: 5, opacity: 1 },
  { kind: "ink", label: "Ink", size: 16, opacity: 1 },
  { kind: "marker", label: "Marker", size: 36, opacity: 0.5 },
  { kind: "paint", label: "Paint", size: 56, opacity: 0.95 },
  { kind: "chalk", label: "Chalk", size: 34, opacity: 0.9 },
  { kind: "spray", label: "Spray", size: 110, opacity: 0.8 },
  { kind: "fill", label: "Fill shape", size: 2, opacity: 1 },
  { kind: "eraser", label: "Eraser", size: 40, opacity: 1 },
] as const;
export type BrushKind = (typeof BRUSHES)[number]["kind"];
/** How many times a stroke is repeated around the middle: once, left and right, or all the way round. */
export const MIRRORS = [1, 2, 4, 6, 8, 12] as const;

export interface BrushSettings {
  kind: BrushKind;
  color: string;
  /** Each brush remembers its own. */
  sizes: Record<BrushKind, number>;
  opacities: Record<BrushKind, number>;
  mirror: (typeof MIRRORS)[number];
}
/** A place the pointer has been. Pressure comes from a pen, or is guessed from the speed. */
export interface Sample extends Point {
  time: number;
  pressure?: number;
}
export interface Stroke {
  kind: BrushKind;
  size: number;
  samples: Sample[];
  seed: number;
  /** Screen pixels to a page point, which decides how fine the outline has to be. */
  zoom: number;
}

const KEY = "viewport.brush";
const each = (of: "size" | "opacity") => Object.fromEntries(BRUSHES.map((b) => [b.kind, b[of]])) as Record<BrushKind, number>;
export function loadBrush(): BrushSettings {
  const fresh: BrushSettings = { kind: "ink", color: "#1A1A1F", sizes: each("size"), opacities: each("opacity"), mirror: 1 };
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<BrushSettings>;
    return {
      kind: BRUSHES.some((b) => b.kind === kept.kind && b.kind !== "eraser") ? kept.kind! : fresh.kind,
      color: /^#[0-9a-f]{6}$/i.test(kept.color ?? "") ? kept.color! : fresh.color,
      sizes: { ...fresh.sizes, ...kept.sizes },
      opacities: { ...fresh.opacities, ...kept.opacities },
      mirror: 1,
    };
  } catch {
    return fresh;
  }
}
export function keepBrush(b: BrushSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(b));
  } catch {} // Storage may be blocked: the choice lasts for this visit.
}

/** The same numbers for the same stroke, so that what is previewed is what is kept. */
function dice(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A place on the middle of the stroke, and how wide the brush is there. */
interface Spot extends Point {
  w: number;
}
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Steadies the hand, and turns speed or pressure into width. */
function steady(s: Stroke): Spot[] {
  const out: Spot[] = [];
  const first = s.samples[0]!;
  let at: Point = first;
  let force = 0.5;
  let last = first;
  s.samples.forEach((p, i) => {
    at = i === s.samples.length - 1 ? p : { x: at.x + (p.x - at.x) * 0.55, y: at.y + (p.y - at.y) * 0.55 };
    const speed = (gap(p, last) * s.zoom) / Math.max(1, p.time - last.time);
    const press = p.pressure ?? Math.max(0.15, 1 - speed / 3.2);
    force += (press - force) * 0.22;
    last = p;
    const before = out.at(-1);
    if (!before || gap(before, at) * s.zoom > 1.2 || i === s.samples.length - 1) out.push({ ...at, w: force });
  });
  return out;
}

/** Leaves out the places that a curve through the others passes anyway. */
function simplify(spots: Spot[], off: number): Spot[] {
  if (spots.length < 3) return spots;
  const keep = new Uint8Array(spots.length);
  keep[0] = keep[spots.length - 1] = 1;
  const todo: [number, number][] = [[0, spots.length - 1]];
  while (todo.length) {
    const [from, to] = todo.pop()!;
    const [a, b] = [spots[from]!, spots[to]!];
    const length = gap(a, b);
    let far = 0;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const p = spots[i]!;
      const t = length ? Math.min(1, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (length * length))) : 0;
      const d = Math.max(Math.hypot(p.x - a.x - (b.x - a.x) * t, p.y - a.y - (b.y - a.y) * t), Math.abs(p.w - a.w - (b.w - a.w) * t) * 0.5);
      if (d > far) [far, at] = [d, i];
    }
    if (far > off) {
      keep[at] = 1;
      todo.push([from, at], [at, to]);
    }
  }
  return spots.filter((_, i) => keep[i]);
}

/** The direction of the line at each spot. */
function headings(spots: Spot[]): Point[] {
  return spots.map((_, i) => {
    const [a, b] = [spots[Math.max(0, i - 1)]!, spots[Math.min(spots.length - 1, i + 1)]!];
    const d = gap(a, b);
    return d ? { x: (b.x - a.x) / d, y: (b.y - a.y) / d } : { x: 1, y: 0 };
  });
}

const ROUND = 0.5523;
/** The outline of a line that changes width, with round ends. */
function ribbon(spots: Spot[]): Subpath[] {
  if (spots.length === 1) return [dot(spots[0]!, spots[0]!.w / 2)];
  // Around a sharp corner the two sides would cross, so the line is laid in pieces whose round ends make the join.
  for (let i = 1; i < spots.length - 1; i++) {
    const [a, b, c] = [spots[i - 1]!, spots[i]!, spots[i + 1]!];
    const turn = ((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)) / (gap(a, b) * gap(b, c) || 1);
    if (turn < 0.35) return [...ribbon(spots.slice(0, i + 1)), ...ribbon(spots.slice(i))];
  }
  const way = headings(spots);
  const side = (sign: 1 | -1): PathPoint[] =>
    spots.map((p, i) => {
      const d = way[i]!;
      const at = { x: p.x + sign * d.y * (p.w / 2), y: p.y - sign * d.x * (p.w / 2) };
      const reach = (n: Spot | undefined) => (n ? gap(p, n) / 3 : 0);
      const [back, on] = [reach(spots[i - 1]), reach(spots[i + 1])];
      return { ...at, ...(back && { in: { x: at.x - d.x * back, y: at.y - d.y * back } }), ...(on && { out: { x: at.x + d.x * on, y: at.y + d.y * on } }) };
    });
  const there = side(1);
  const back = side(-1).reverse().map((p): PathPoint => ({ x: p.x, y: p.y, ...(p.out && { in: p.out }), ...(p.in && { out: p.in }) }));
  const cap = (p: Spot, d: Point, from: PathPoint, to: PathPoint): PathPoint => {
    const r = p.w / 2;
    const k = r * ROUND;
    from.out = { x: from.x + d.x * k, y: from.y + d.y * k };
    to.in = { x: to.x + d.x * k, y: to.y + d.y * k };
    const tip = { x: p.x + d.x * r, y: p.y + d.y * r };
    const across = { x: ((from.x - to.x) / (p.w || 1)) * k, y: ((from.y - to.y) / (p.w || 1)) * k };
    return { ...tip, in: { x: tip.x + across.x, y: tip.y + across.y }, out: { x: tip.x - across.x, y: tip.y - across.y } };
  };
  const end = cap(spots.at(-1)!, way.at(-1)!, there.at(-1)!, back[0]!);
  const start = cap(spots[0]!, { x: -way[0]!.x, y: -way[0]!.y }, back.at(-1)!, there[0]!);
  return [{ points: [...there, end, ...back, start], closed: true }];
}
function dot(p: Point, r: number): Subpath {
  const k = r * ROUND;
  const at = (x: number, y: number, hx: number, hy: number): PathPoint => ({ x: p.x + x, y: p.y + y, in: { x: p.x + x - hx, y: p.y + y - hy }, out: { x: p.x + x + hx, y: p.y + y + hy } });
  return { points: [at(0, -r, k, 0), at(r, 0, 0, k), at(0, r, -k, 0), at(-r, 0, 0, -k)], closed: true };
}
/** A crumb with straight sides: light to store, and rough to look at. */
function crumb(p: Point, r: number, roll: () => number): Subpath {
  const sides = 3 + Math.floor(roll() * 3);
  const from = roll() * 7;
  return { points: Array.from({ length: sides }, (_, i) => ({ x: p.x + Math.cos(from + (i * 6.2832) / sides) * r * (0.6 + roll() * 0.6), y: p.y + Math.sin(from + (i * 6.2832) / sides) * r * (0.6 + roll() * 0.6) })), closed: true };
}

/** Places along the line, a fixed distance apart, with the direction there. */
function along(spots: Spot[], step: number): (Spot & { d: Point; part: number })[] {
  const way = headings(spots);
  const length = spots.slice(1).reduce((n, p, i) => n + gap(p, spots[i]!), 0);
  const out: (Spot & { d: Point; part: number })[] = [{ ...spots[0]!, d: way[0]!, part: 0 }];
  let gone = 0;
  let next = step;
  for (let i = 1; i < spots.length; i++) {
    const [a, b] = [spots[i - 1]!, spots[i]!];
    const d = gap(a, b);
    for (; next <= gone + d && d; next += step) {
      const t = (next - gone) / d;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t, d: way[i]!, part: next / (length || 1) });
    }
    gone += d;
  }
  return out;
}
/** The most crumbs one stroke leaves, so that a long one stays quick to draw and small to store. */
const CRUMBS = 2400;

/** What a stroke leaves on the page. */
export function strokeOutline(s: Stroke): Subpath[] {
  if (!s.samples.length) return [];
  const roll = dice(s.seed);
  const fine = 0.35 / s.zoom;
  const raw = steady(s);
  const length = raw.slice(1).reduce((n, p, i) => n + gap(p, raw[i]!), 0);
  const line = (width: (p: Spot, i: number) => number) => simplify(raw.map((p, i) => ({ ...p, w: width(p, i) })), fine);

  switch (s.kind) {
    case "pencil":
      return ribbon(line((p) => s.size * (0.7 + p.w * 0.45)));
    case "marker":
    case "eraser":
      return ribbon(line(() => s.size));
    case "ink": {
      // Thin where it is fast, and drawn out to a point at both ends.
      let gone = 0;
      const ends = Math.min(length * 0.4, s.size * 3.5);
      return ribbon(line((p, i) => {
        if (i) gone += gap(p, raw[i - 1]!);
        const tip = ends > s.size / 2 ? Math.min(1, gone / ends + 0.08, (length - gone) / ends + 0.04) : 1;
        return s.size * (0.3 + p.w * 0.9) * Math.sqrt(tip);
      }));
    }
    case "fill": {
      const spots = simplify(raw.map((p) => ({ ...p, w: 0 })), fine);
      if (spots.length < 3) return [];
      // A curve through every place, all the way round.
      const points = spots.map((p, i): PathPoint => {
        const [a, b] = [spots[(i + spots.length - 1) % spots.length]!, spots[(i + 1) % spots.length]!];
        const d = gap(a, b) || 1;
        const turn = ((p.x - a.x) * (b.x - p.x) + (p.y - a.y) * (b.y - p.y)) / (gap(a, p) * gap(p, b) || 1);
        if (turn < 0.2) return { x: p.x, y: p.y };
        const [back, on] = [gap(a, p) / 3 / d, gap(p, b) / 3 / d];
        return { x: p.x, y: p.y, in: { x: p.x - (b.x - a.x) * back, y: p.y - (b.y - a.y) * back }, out: { x: p.x + (b.x - a.x) * on, y: p.y + (b.y - a.y) * on } };
      });
      return [{ points, closed: true }];
    }
    case "paint": {
      // Bristles side by side. Each starts, ends and runs dry in its own place.
      if (length < s.size * 0.2) return [dot(raw[0]!, s.size / 2)];
      const way = headings(raw);
      const hairs = Math.min(14, Math.max(6, Math.round(s.size / 5)));
      const out: Subpath[] = [];
      for (let h = 0; h < hairs; h++) {
        const off = ((h + 0.5) / hairs - 0.5) * s.size * 0.94;
        const edge = Math.abs(off) / (s.size / 2);
        const thick = (s.size / hairs) * (1.15 + roll() * 0.55);
        // In distances, not in parts of the stroke, so that what is drawn stays put while it grows.
        const [from, to] = [roll() * s.size * 0.25 * (1 + edge), length - Math.min(length * 0.3, roll() * s.size * (0.4 + edge))];
        const dry = edge > 0.5 && roll() < 0.6 ? s.size * (2 + roll() * 9) : Infinity;
        const [wave, turn] = [roll() * 6, 0.02 + roll() * 0.03];
        let gone = 0;
        let run: Spot[] = [];
        const lay = () => {
          if (run.length > 1) out.push(...ribbon(simplify(run, fine * 1.6)));
          run = [];
        };
        raw.forEach((p, i) => {
          if (i) gone += gap(p, raw[i - 1]!);
          if (gone < from || gone > to || (gone > dry && gone < dry + s.size * 0.5)) return lay();
          const d = way[i]!;
          const sway = Math.sin(gone * turn + wave) * thick * 0.22;
          const fade = Math.min(1, (gone - from) / (s.size * 0.25) + 0.25, (to - gone) / (s.size * 0.5) + 0.15);
          run.push({ x: p.x + d.y * (off + sway), y: p.y - d.x * (off + sway), w: thick * fade * (0.8 + p.w * 0.35) });
        });
        lay();
      }
      return out;
    }
    case "chalk": {
      const grain = Math.max(s.size * 0.045, 0.7);
      const spots = along(raw, Math.max(grain * 1.6, (length * 5) / CRUMBS));
      const each = spots.length > 1 ? 5 : 60;
      return spots.flatMap((p) => Array.from({ length: each }, () => {
        // Fuller in the middle, ragged at the sides.
        const off = (roll() + roll() * 0.7 - 0.85) * s.size * 0.62;
        const on = (roll() - 0.5) * (spots.length > 1 ? grain * 3 : s.size * 0.6);
        return crumb({ x: p.x + p.d.y * off + p.d.x * on, y: p.y - p.d.x * off + p.d.y * on + (roll() - 0.5) * grain * 2 }, grain * (0.7 + roll() * 1.1) * (0.75 + p.w * 0.5), roll);
      }));
    }
    case "spray": {
      const spots = along(raw, Math.max(s.size * 0.09, (length * 16) / CRUMBS));
      const each = 16;
      // The first puff is fuller, so that a single press leaves a mark.
      return spots.flatMap((p, i) => Array.from({ length: i ? each : each * 4 }, () => {
        const [round, far] = [roll() * 6.2832, (roll() * 0.6 + roll() * 0.4) ** 1.3 * (s.size / 2)];
        return crumb({ x: p.x + Math.cos(round) * far, y: p.y + Math.sin(round) * far }, s.size * (0.007 + roll() ** 3 * 0.022) + 0.35, roll);
      }));
    }
  }
}

/** The stroke again around the middle. An even number of places, every second one a mirror image. */
export function mirrored(subs: Subpath[], times: number, middle: Point): Subpath[] {
  if (times < 2) return subs;
  const place = (turn: number, flip: boolean) => (p: Point): Point => {
    const [x, y] = [(p.x - middle.x) * (flip ? -1 : 1), p.y - middle.y];
    return { x: middle.x + x * Math.cos(turn) - y * Math.sin(turn), y: middle.y + x * Math.sin(turn) + y * Math.cos(turn) };
  };
  const out: Subpath[] = [];
  for (let i = 0; i < times; i++) {
    const flip = i % 2 === 1;
    const at = place((Math.floor(i / 2) * Math.PI * 4) / times, flip);
    for (const s of subs) {
      const points = s.points.map((p): PathPoint => ({ ...at(p), ...(p.in && { in: at(p.in) }), ...(p.out && { out: at(p.out) }) }));
      // A mirror image runs the other way round. Overlapping shapes only add up when all run the same way.
      out.push({ closed: s.closed, points: flip ? points.reverse().map((p) => ({ x: p.x, y: p.y, ...(p.out && { in: p.out }), ...(p.in && { out: p.in }) })) : points });
    }
  }
  return out;
}

/** Twice the area inside a shape. The sign says which way round it runs. */
const area = (s: Subpath) => s.points.reduce((n, p, i) => n + p.x * s.points[(i + 1) % s.points.length]!.y - s.points[(i + 1) % s.points.length]!.x * p.y, 0);
const box = (s: Subpath[]) => {
  const all = s.flatMap((q) => q.points);
  return { l: Math.min(...all.map((p) => p.x)), r: Math.max(...all.map((p) => p.x)), t: Math.min(...all.map((p) => p.y)), b: Math.max(...all.map((p) => p.y)) };
};
const inside = (p: Point, s: Subpath) => {
  let odd = false;
  for (let i = 0, j = s.points.length - 1; i < s.points.length; j = i++) {
    const [a, b] = [s.points[i]!, s.points[j]!];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) odd = !odd;
  }
  return odd;
};
const reverse = (s: Subpath): Subpath => ({ closed: s.closed, points: s.points.toReversed().map((p) => ({ x: p.x, y: p.y, ...(p.out && { in: p.out }), ...(p.in && { out: p.in }) })) });
/** Outlines run one way round and the holes in them the other, as deep as they go. */
const arrange = (subs: Subpath[]) => subs.map((s, i) => {
  const deep = subs.filter((o, j) => j !== i && Math.abs(area(o)) > Math.abs(area(s)) && inside(s.points[0]!, o)).length;
  return area(s) > 0 === (deep % 2 === 0) ? s : reverse(s);
});

/**
 * Rub out. Each part of the drawing is cut on its own, so chalk and paint with hundreds of parts stay quick.
 * Null when nothing was touched.
 */
export function erase(subs: Subpath[], evenOdd: boolean, rubber: Subpath[], subtract: (shapes: { path: string; evenOdd: boolean }[]) => Subpath[]): Subpath[] | null {
  const ready = evenOdd ? arrange(subs) : area(subs[0]!) < 0 && subs.length === 1 ? [reverse(subs[0]!)] : subs;
  const solid = ready.filter((s) => area(s) >= 0);
  const holes = ready.filter((s) => area(s) < 0);
  const cuts = rubber.map((r) => ({ path: writePath([r]), evenOdd: false, box: box([r]) }));
  let touched = false;
  const out = solid.flatMap((s) => {
    const own = [s, ...holes.filter((h) => inside(h.points[0]!, s))];
    const b = box([s]);
    const near = cuts.filter((c) => c.box.l < b.r && c.box.r > b.l && c.box.t < b.b && c.box.b > b.t);
    if (!near.length) return own;
    touched = true;
    return arrange(subtract([{ path: writePath(own), evenOdd: false }, ...near]).filter((p) => p.points.length > 1));
  });
  return touched ? out : null;
}
