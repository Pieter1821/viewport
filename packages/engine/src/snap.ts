import type { Rect } from "./geometry";

/**
 * Snapping while something is moved or resized: edges and centres line up with
 * neighbours and with the frame around them, and gaps can be made equal.
 * Everything is in page space.
 */

export type Guide =
  /** A line at `at` on one axis, drawn from `from` to `to` on the other. */
  | { kind: "line"; axis: "x" | "y"; at: number; from: number; to: number }
  /** A gap of `to - from` along `axis`, shown at `cross` on the other axis. */
  | { kind: "gap"; axis: "x" | "y"; from: number; to: number; cross: number };

export interface SnapResult {
  dx: number;
  dy: number;
  guides: Guide[];
}

export interface SnapOptions {
  /** How close, in page units, before it snaps. */
  threshold: number;
  /** The containing frame: its edges and centre are targets, but it takes no part in spacing. */
  container?: Rect | null;
  /** When resizing, only the dragged edges snap. Omit to move the whole rectangle. */
  edges?: { x?: "start" | "end"; y?: "start" | "end" };
}

type Axis = "x" | "y";
const start = (r: Rect, a: Axis) => (a === "x" ? r.x : r.y);
const size = (r: Rect, a: Axis) => (a === "x" ? r.width : r.height);
const end = (r: Rect, a: Axis) => start(r, a) + size(r, a);
const other = (a: Axis): Axis => (a === "x" ? "y" : "x");
const overlaps = (a: Rect, b: Rect, axis: Axis) => start(a, axis) < end(b, axis) && start(b, axis) < end(a, axis);
const lines = (r: Rect, a: Axis) => [start(r, a), start(r, a) + size(r, a) / 2, end(r, a)];
const EPS = 0.01;

/** Neighbours in the same row (axis x) or column (axis y), in order. */
function rowOf(moving: Rect, targets: Rect[], axis: Axis) {
  return targets.filter((t) => overlaps(t, moving, other(axis))).sort((a, b) => start(a, axis) - start(b, axis));
}

/** Gaps between consecutive neighbours that do not overlap. */
function gapsIn(row: Rect[], axis: Axis) {
  const out: { a: Rect; b: Rect; size: number }[] = [];
  for (let i = 1; i < row.length; i++) {
    const gap = start(row[i]!, axis) - end(row[i - 1]!, axis);
    if (gap > 0) out.push({ a: row[i - 1]!, b: row[i]!, size: gap });
  }
  return out;
}

/** Positions that would make a gap equal: centred between two, or repeating a gap already there. */
function spacingStarts(moving: Rect, targets: Rect[], axis: Axis): number[] {
  const row = rowOf(moving, targets, axis);
  const length = size(moving, axis);
  const out: number[] = [];
  const sizes = new Set<number>();
  for (const g of gapsIn(row, axis)) {
    if (g.size > length) out.push(end(g.a, axis) + (g.size - length) / 2);
    sizes.add(g.size);
  }
  // Each distinct gap once: a long evenly spaced row stays cheap.
  for (const gap of sizes) for (const t of row) out.push(end(t, axis) + gap, start(t, axis) - gap - length);
  return out;
}

function best(moving: number[], targets: number[], threshold: number): number | null {
  let found: number | null = null;
  for (const m of moving)
    for (const t of targets) {
      const d = t - m;
      if (Math.abs(d) <= threshold && (found === null || Math.abs(d) < Math.abs(found))) found = d;
    }
  return found;
}

export function snapRect(rect: Rect, targets: Rect[], opts: SnapOptions): SnapResult {
  const all = opts.container ? [...targets, opts.container] : targets;
  const delta = { x: 0, y: 0 };
  for (const axis of ["x", "y"] as const) {
    const edge = opts.edges?.[axis];
    if (opts.edges && !edge) continue;
    const moving = edge ? [edge === "start" ? start(rect, axis) : end(rect, axis)] : lines(rect, axis);
    const align = best(moving, all.flatMap((t) => lines(t, axis)), opts.threshold);
    const space = opts.edges ? null : best([start(rect, axis)], spacingStarts(rect, targets, axis), opts.threshold);
    // Lining up wins over spacing when both are equally close.
    delta[axis] = align !== null && (space === null || Math.abs(align) <= Math.abs(space)) ? align : (space ?? 0);
  }

  const snapped = { ...rect };
  if (opts.edges?.x === "start") (snapped.x += delta.x), (snapped.width -= delta.x);
  else if (opts.edges?.x === "end") snapped.width += delta.x;
  else snapped.x += delta.x;
  if (opts.edges?.y === "start") (snapped.y += delta.y), (snapped.height -= delta.y);
  else if (opts.edges?.y === "end") snapped.height += delta.y;
  else snapped.y += delta.y;

  const guides: Guide[] = [];
  for (const axis of ["x", "y"] as const) {
    const edge = opts.edges?.[axis];
    if (opts.edges && !edge) continue;
    const cross = other(axis);
    const mine = edge ? [edge === "start" ? start(snapped, axis) : end(snapped, axis)] : lines(snapped, axis);
    for (const at of mine) {
      const hits = all.filter((t) => lines(t, axis).some((l) => Math.abs(l - at) < EPS));
      if (!hits.length) continue;
      const span = [snapped, ...hits];
      guides.push({ kind: "line", axis, at, from: Math.min(...span.map((r) => start(r, cross))), to: Math.max(...span.map((r) => end(r, cross))) });
    }
    if (opts.edges) continue;
    // Show every gap that matches one of the moved rectangle's own gaps.
    const gaps = gapsIn(rowOf(snapped, [...targets, snapped], axis), axis);
    const own = gaps.filter((g) => g.a === snapped || g.b === snapped);
    const equal = gaps.filter((g) => own.some((o) => Math.abs(o.size - g.size) < EPS));
    if (equal.length < 2) continue;
    for (const g of equal) {
      const mid = (Math.max(start(g.a, cross), start(g.b, cross)) + Math.min(end(g.a, cross), end(g.b, cross))) / 2;
      guides.push({ kind: "gap", axis, from: end(g.a, axis), to: start(g.b, axis), cross: mid });
    }
  }
  return { dx: delta.x, dy: delta.y, guides };
}
