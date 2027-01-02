/**
 * Drawn shapes as points a person can take hold of. A vector layer stores SVG
 * path data; here it becomes corners and curves, and goes back again.
 */
import { apply, localMatrix, type Matrix, type Point, type Rect } from "./geometry";
import type { NodePatch } from "./ops";
import type { ViewportNode } from "./model";

/** A point on the line. `in` and `out` are the handles that bend the line before and after it. */
export interface PathPoint extends Point {
  in?: Point;
  out?: Point;
}
export interface Subpath {
  points: PathPoint[];
  closed: boolean;
}

const num = (v: number) => String(+v.toFixed(3));
const same = (a: Point, b: Point) => Math.abs(a.x - b.x) < 1e-3 && Math.abs(a.y - b.y) < 1e-3;
const ARGUMENTS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

/** The commands of a path, one set of numbers each. Stops at the first thing that is not path data, as browsers do. */
function* commands(d: string): Generator<[string, number[]]> {
  const number = /[\s,]*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/y;
  const flag = /[\s,]*([01])/y;
  const letter = /[\s,]*([a-zA-Z])/y;
  let at = 0;
  const take = (re: RegExp) => {
    re.lastIndex = at;
    const m = re.exec(d);
    if (!m) return null;
    at = re.lastIndex;
    return m[1]!;
  };
  for (let c = take(letter); c; c = take(letter)) {
    const count = ARGUMENTS[c.toUpperCase()];
    if (count === undefined) return;
    if (!count) {
      yield [c, []];
      continue;
    }
    for (let first = true; ; first = false) {
      const args: number[] = [];
      for (let i = 0; i < count; i++) {
        // The two flags of an arc may be written without anything between them.
        const v = take(c.toUpperCase() === "A" && (i === 3 || i === 4) ? flag : number);
        if (v === null) break;
        args.push(Number(v));
      }
      if (args.length < count) {
        if (first || args.length) return;
        break;
      }
      // More pairs after a move are lines.
      yield [first ? c : c === "M" ? "L" : c === "m" ? "l" : c, args];
    }
  }
}

/** An arc as curves, each of a quarter turn at most. */
function arc(from: Point, rx: number, ry: number, turn: number, large: boolean, sweep: boolean, to: Point): [Point, Point, Point][] {
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (!rx || !ry) return [[from, to, to]];
  const phi = (turn * Math.PI) / 180;
  const cos = Math.cos(phi), sin = Math.sin(phi);
  const dx = (from.x - to.x) / 2, dy = (from.y - to.y) / 2;
  const x1 = cos * dx + sin * dy, y1 = -sin * dx + cos * dy;
  const grow = Math.sqrt(Math.max(1, (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)));
  rx *= grow;
  ry *= grow;
  const below = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - below) / (below || 1)));
  const cx1 = (k * rx * y1) / ry, cy1 = (-k * ry * x1) / rx;
  const cx = cos * cx1 - sin * cy1 + (from.x + to.x) / 2, cy = sin * cx1 + cos * cy1 + (from.y + to.y) / 2;
  const start = Math.atan2((y1 - cy1) / ry, (x1 - cx1) / rx);
  let sweepBy = Math.atan2((-y1 - cy1) / ry, (-x1 - cx1) / rx) - start;
  if (sweep && sweepBy < 0) sweepBy += Math.PI * 2;
  if (!sweep && sweepBy > 0) sweepBy -= Math.PI * 2;
  const parts = Math.max(1, Math.ceil(Math.abs(sweepBy) / (Math.PI / 2) - 1e-6));
  const step = sweepBy / parts;
  const reach = (4 / 3) * Math.tan(step / 4);
  const place = (x: number, y: number): Point => ({ x: cx + cos * rx * x - sin * ry * y, y: cy + sin * rx * x + cos * ry * y });
  return Array.from({ length: parts }, (_, i) => {
    const a = start + i * step, b = a + step;
    return [place(Math.cos(a) - reach * Math.sin(a), Math.sin(a) + reach * Math.cos(a)), place(Math.cos(b) + reach * Math.sin(b), Math.sin(b) - reach * Math.cos(b)), i === parts - 1 ? to : place(Math.cos(b), Math.sin(b))];
  });
}

type Mirror = { kind: "C" | "Q"; p: Point } | null;

export function parsePath(d: string): Subpath[] {
  const out: Subpath[] = [];
  let sub: Subpath | null = null;
  let at: Point = { x: 0, y: 0 };
  let start = at;
  /** The last handle, which the short forms S and T mirror. */
  let mirror: Mirror = null;
  const begin = () => {
    if (!sub) out.push((sub = { points: [{ ...at }], closed: false }));
    return sub.points;
  };
  const line = (to: Point) => {
    begin().push({ ...to });
    at = to;
  };
  const curve = (a: Point, b: Point, to: Point) => {
    const points = begin();
    const last = points.at(-1)!;
    if (!same(a, last)) last.out = a;
    points.push(same(b, to) ? { ...to } : { ...to, in: b });
    at = to;
  };
  for (const [letter, v] of commands(d)) {
    const kind = letter.toUpperCase();
    const o = letter === kind ? { x: 0, y: 0 } : at;
    const p = (i: number): Point => ({ x: o.x + v[i]!, y: o.y + v[i + 1]! });
    const reflected = (k: "C" | "Q"): Point => (mirror && mirror.kind === k ? { x: 2 * at.x - mirror.p.x, y: 2 * at.y - mirror.p.y } : at);
    let next: Mirror = null;
    if (kind === "M") {
      at = start = p(0);
      sub = null;
      begin();
    } else if (kind === "L") line(p(0));
    else if (kind === "H") line({ x: o.x + v[0]!, y: at.y });
    else if (kind === "V") line({ x: at.x, y: o.y + v[0]! });
    else if (kind === "C") {
      next = { kind: "C", p: p(2) };
      curve(p(0), p(2), p(4));
    } else if (kind === "S") {
      next = { kind: "C", p: p(0) };
      curve(reflected("C"), p(0), p(2));
    } else if (kind === "Q" || kind === "T") {
      const via = kind === "Q" ? p(0) : reflected("Q");
      const to = kind === "Q" ? p(2) : p(0);
      next = { kind: "Q", p: via };
      const pull = (e: Point): Point => ({ x: e.x + ((via.x - e.x) * 2) / 3, y: e.y + ((via.y - e.y) * 2) / 3 });
      curve(pull(at), pull(to), to);
    } else if (kind === "A") {
      for (const [a, b, to] of arc(at, v[0]!, v[1]!, v[2]!, !!v[3], !!v[4], p(5))) curve(a, b, to);
    } else if (kind === "Z" && sub) {
      const { points } = sub as Subpath;
      (sub as Subpath).closed = true;
      // Drawn back to where it began: that is one point, not two.
      if (points.length > 1 && same(points[0]!, points.at(-1)!)) {
        const last = points.pop()!;
        if (last.in) points[0]!.in = last.in;
      }
      sub = null;
      at = start;
    }
    mirror = next;
  }
  return out.filter((s) => s.points.length > 1);
}

/** The stretches between points, as the start and the three points of a curve. */
function* segments(sub: Subpath): Generator<{ index: number; a: PathPoint; b: PathPoint; straight: boolean }> {
  const { points } = sub;
  const count = sub.closed ? points.length : points.length - 1;
  for (let i = 0; i < count; i++) {
    const a = points[i]!, b = points[(i + 1) % points.length]!;
    yield { index: i, a, b, straight: !a.out && !b.in };
  }
}

export function writePath(subs: Subpath[]): string {
  const at = (p: Point) => `${num(p.x)} ${num(p.y)}`;
  return subs
    .map((sub) => {
      let d = `M${at(sub.points[0]!)}`;
      for (const { index, a, b, straight } of segments(sub)) {
        if (!straight) d += `C${at(a.out ?? a)} ${at(b.in ?? b)} ${at(b)}`;
        // "Z" draws the last straight line itself.
        else if (index < sub.points.length - 1) d += `L${at(b)}`;
      }
      return sub.closed ? `${d}Z` : d;
    })
    .join("");
}

export const mapPath = (subs: Subpath[], fn: (p: Point) => Point): Subpath[] =>
  subs.map((s) => ({ ...s, points: s.points.map((p) => ({ ...fn(p), ...(p.in && { in: fn(p.in) }), ...(p.out && { out: fn(p.out) }) })) }));

const between = (a: number, b: number, c: number, d: number, t: number) => (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d;

/** The box around the line itself, not around its handles. */
export function pathBounds(subs: Subpath[]): Rect {
  const xs: number[] = [], ys: number[] = [];
  for (const sub of subs) {
    for (const p of sub.points) xs.push(p.x), ys.push(p.y);
    for (const { a, b, straight } of segments(sub)) {
      if (straight) continue;
      for (const [axis, into] of [["x", xs], ["y", ys]] as const) {
        const [p0, p1, p2, p3] = [a[axis], (a.out ?? a)[axis], (b.in ?? b)[axis], b[axis]];
        // Where the curve turns back.
        const qa = 3 * (-p0 + 3 * p1 - 3 * p2 + p3), qb = 6 * (p0 - 2 * p1 + p2), qc = 3 * (p1 - p0);
        const root = Math.sqrt(Math.max(0, qb * qb - 4 * qa * qc));
        for (const t of Math.abs(qa) < 1e-9 ? [-qc / qb] : [(-qb + root) / (2 * qa), (-qb - root) / (2 * qa)]) if (t > 0 && t < 1) into.push(between(p0, p1, p2, p3, t));
      }
    }
  }
  if (!xs.length) return { x: 0, y: 0, width: 0, height: 0 };
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Stretch path data. A side of no length stays as it is. */
export function scalePath(d: string, sx: number, sy: number): string {
  if (![sx, sy].every((k) => Number.isFinite(k) && k > 0) || (sx === 1 && sy === 1)) return d;
  return writePath(mapPath(parsePath(d), (p) => ({ x: p.x * sx, y: p.y * sy })));
}

const KAPPA = 0.5522847498;

/** The outline of a rectangle, ellipse or drawn shape, in the layer's own coordinates. */
export function outlineOf(n: ViewportNode): Subpath[] {
  if (n.type === "vector") return parsePath(n.path ?? "");
  const { width: w, height: h } = n;
  const r = n.type === "ellipse" ? null : n.cornerRadius;
  const radii = (r === null ? [] : Array.isArray(r) ? r : [r, r, r, r]).map((v) => Math.max(0, Math.min(v, w / 2, h / 2)));
  const corner = (x: number, y: number, rx: number, ry: number, from: Point, to: Point): PathPoint[] =>
    rx > 0 && ry > 0
      ? [
          { x: x + from.x * rx, y: y + from.y * ry, out: { x: x + from.x * rx * (1 - KAPPA), y: y + from.y * ry * (1 - KAPPA) } },
          { x: x + to.x * rx, y: y + to.y * ry, in: { x: x + to.x * rx * (1 - KAPPA), y: y + to.y * ry * (1 - KAPPA) } },
        ]
      : [{ x, y }];
  if (n.type === "ellipse") {
    const kx = (w / 2) * KAPPA, ky = (h / 2) * KAPPA;
    return [
      {
        closed: true,
        points: [
          { x: w / 2, y: 0, in: { x: w / 2 - kx, y: 0 }, out: { x: w / 2 + kx, y: 0 } },
          { x: w, y: h / 2, in: { x: w, y: h / 2 - ky }, out: { x: w, y: h / 2 + ky } },
          { x: w / 2, y: h, in: { x: w / 2 + kx, y: h }, out: { x: w / 2 - kx, y: h } },
          { x: 0, y: h / 2, in: { x: 0, y: h / 2 + ky }, out: { x: 0, y: h / 2 - ky } },
        ],
      },
    ];
  }
  const [tl, tr, br, bl] = radii as [number, number, number, number];
  const points = [
    ...corner(0, 0, tl, tl, { x: 0, y: 1 }, { x: 1, y: 0 }),
    ...corner(w, 0, tr, tr, { x: -1, y: 0 }, { x: 0, y: 1 }),
    ...corner(w, h, br, br, { x: 0, y: -1 }, { x: -1, y: 0 }),
    ...corner(0, h, bl, bl, { x: 1, y: 0 }, { x: 0, y: -1 }),
  ];
  return [{ closed: true, points }];
}

/**
 * What to store for a shape whose points changed: the layer's box follows the
 * line, and the line stays where it is on the page. `from` is the layer the
 * points were measured in.
 */
export function pathPatch(subs: Subpath[], from: Pick<ViewportNode, "x" | "y" | "rotation" | "type">): NodePatch {
  const b = pathBounds(subs);
  const corner = apply(localMatrix(from as ViewportNode), b);
  const round = (v: number) => +v.toFixed(2);
  return { x: round(corner.x), y: round(corner.y), width: Math.max(1, round(b.width)), height: Math.max(1, round(b.height)), path: writePath(mapPath(subs, (p) => ({ x: p.x - b.x, y: p.y - b.y }))) };
}

export const transformPath = (subs: Subpath[], m: Matrix) => mapPath(subs, (p) => apply(m, p));

const mix = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** The nearest place on the line: which stretch of it, how far along, and how far away. */
export function nearestOnPath(subs: Subpath[], p: Point): { sub: number; index: number; t: number; distance: number } | null {
  let best: ReturnType<typeof nearestOnPath> = null;
  subs.forEach((sub, s) => {
    for (const { index, a, b } of segments(sub)) {
      const c1 = a.out ?? a, c2 = b.in ?? b;
      const far = (t: number) => Math.hypot(between(a.x, c1.x, c2.x, b.x, t) - p.x, between(a.y, c1.y, c2.y, b.y, t) - p.y);
      let t = 0, distance = Infinity;
      for (let i = 0; i <= 24; i++) if (far(i / 24) < distance) (t = i / 24), (distance = far(t));
      for (let step = 1 / 48; step > 1e-4; step /= 2) for (const u of [t - step, t + step]) if (u >= 0 && u <= 1 && far(u) < distance) (t = u), (distance = far(u));
      if (!best || distance < best.distance) best = { sub: s, index, t, distance };
    }
  });
  return best;
}

/** Put a point on a stretch of the line without changing its shape. */
export function addPoint(subs: Subpath[], sub: number, index: number, t: number): Subpath[] {
  return subs.map((s, i) => {
    if (i !== sub) return s;
    const points = s.points.map((p) => ({ ...p }));
    const a = points[index]!, b = points[(index + 1) % points.length]!;
    if (!a.out && !b.in) points.splice(index + 1, 0, mix(a, b, t));
    else {
      const c1 = a.out ?? a, c2 = b.in ?? b;
      const ab = mix(a, c1, t), bc = mix(c1, c2, t), cd = mix(c2, b, t);
      const left = mix(ab, bc, t), right = mix(bc, cd, t);
      a.out = ab;
      b.in = cd;
      points.splice(index + 1, 0, { ...mix(left, right, t), in: left, out: right });
    }
    return { ...s, points };
  });
}

/** Take a point away. A line with one point left goes too. */
export const removePoint = (subs: Subpath[], sub: number, index: number): Subpath[] =>
  subs.map((s, i) => (i === sub ? { ...s, points: s.points.filter((_, j) => j !== index) } : s)).filter((s) => s.points.length > 1);

/** Make a corner round, or a round point a corner. */
export function toggleCorner(subs: Subpath[], sub: number, index: number): Subpath[] {
  return subs.map((s, i) => {
    if (i !== sub) return s;
    const points = [...s.points];
    const p = points[index]!;
    if (p.in || p.out) points[index] = { x: p.x, y: p.y };
    else {
      const count = points.length;
      const before = points[index - 1] ?? (s.closed ? points[count - 1]! : p), after = points[index + 1] ?? (s.closed ? points[0]! : p);
      // Along the line between its neighbours, a third of the way to each.
      const dx = after.x - before.x, dy = after.y - before.y, length = Math.hypot(dx, dy) || 1;
      const reach = (q: Point) => Math.hypot(q.x - p.x, q.y - p.y) / 3 / length;
      points[index] = { x: p.x, y: p.y, in: { x: p.x - dx * reach(before), y: p.y - dy * reach(before) }, out: { x: p.x + dx * reach(after), y: p.y + dy * reach(after) } };
    }
    return { ...s, points };
  });
}
