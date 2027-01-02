import { addPoint, apply, invert, nearestOnPath, parsePath, toggleCorner, transformPath, worldMatrix, type Matrix, type NodeId, type PathPoint, type Point, type Subpath, type ViewportNode } from "@viewport/engine";
import type { Editor } from "../editor/editor";

/** Drawing with the pen, and moving the points of a shape that is there already. */

const ACCENT = "#0099FF";
/** How near, in screen pixels, counts as on a point. */
const REACH = 8;

export type PenGesture =
  | { kind: "pen"; start: Point; closing: boolean }
  | { kind: "point"; part: "point" | "in" | "out"; sub: number; index: number; start: Point; subs: Subpath[]; node: ViewportNode; toNode: Matrix; key: string };

let seq = 0;
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const mirrored = (p: Point, about: Point): Point => ({ x: 2 * about.x - p.x, y: 2 * about.y - p.y });

/** Held to the nearest eighth of a turn. */
function steady(from: Point, to: Point): Point {
  const turn = (Math.round(Math.atan2(to.y - from.y, to.x - from.x) / (Math.PI / 4)) * Math.PI) / 4;
  const length = far(from, to);
  return { x: from.x + Math.cos(turn) * length, y: from.y + Math.sin(turn) * length };
}

// ---------- the pen

export function penDown(editor: Editor, p: Point, shift: boolean): PenGesture {
  const pen = editor.state.pen ?? [];
  const first = pen[0];
  if (first && pen.length > 1 && far(first, p) * editor.state.camera.zoom <= REACH) return { kind: "pen", start: first, closing: true };
  const at = shift && pen.length ? steady(pen.at(-1)!, p) : p;
  const point = { x: Math.round(at.x * 2) / 2, y: Math.round(at.y * 2) / 2 };
  editor.set({ pen: [...pen, point], selection: [] });
  return { kind: "pen", start: point, closing: false };
}

/** Dragging after a click pulls out the handles that bend the line. */
export function penDrag(editor: Editor, g: Extract<PenGesture, { kind: "pen" }>, p: Point, shift: boolean) {
  const pen = editor.state.pen;
  if (!pen || far(g.start, p) * editor.state.camera.zoom < 3) return;
  const out = shift ? steady(g.start, p) : p;
  const bent: PathPoint = { ...g.start, out: g.closing ? pen[0]!.out : out, in: mirrored(out, g.start) };
  editor.set({ pen: g.closing ? [bent, ...pen.slice(1)] : [...pen.slice(0, -1), bent] });
}

// ---------- points

/** The points of the shape being edited, in page coordinates. */
function open(editor: Editor): { id: NodeId; node: ViewportNode; subs: Subpath[]; world: Matrix } | null {
  const id = editor.state.editingPath?.id;
  const node = id && editor.doc.nodes[id];
  return node ? { id: node.id, node, subs: parsePath(node.path ?? ""), world: worldMatrix(editor.doc, node.id) } : null;
}

/** Start moving what is under the pointer. Null leaves the shape. */
export function pointDown(editor: Editor, p: Point): PenGesture | null | "stay" {
  const shape = open(editor);
  if (!shape) return null;
  const { zoom } = editor.state.camera;
  const on = (q: Point) => far(apply(shape.world, q), p) * zoom <= REACH;
  const grab = (part: "point" | "in" | "out", sub: number, index: number): PenGesture => {
    editor.set({ editingPath: { id: shape.id, point: { sub, index } } });
    return { kind: "point", part, sub, index, start: p, subs: shape.subs, node: structuredClone(shape.node), toNode: invert(shape.world), key: `point-${++seq}` };
  };
  const chosen = editor.state.editingPath!.point;
  const point = chosen && shape.subs[chosen.sub]?.points[chosen.index];
  if (chosen && point) for (const part of ["in", "out"] as const) if (point[part] && on(point[part])) return grab(part, chosen.sub, chosen.index);
  for (const [s, sub] of shape.subs.entries()) for (const [i, q] of sub.points.entries()) if (on(q)) return grab("point", s, i);
  const local = apply(invert(shape.world), p);
  const line = nearestOnPath(shape.subs, local);
  if ((line && line.distance * zoom <= REACH) || (local.x >= 0 && local.y >= 0 && local.x <= shape.node.width && local.y <= shape.node.height)) return "stay";
  return null;
}

export function pointDrag(editor: Editor, g: Extract<PenGesture, { kind: "point" }>, p: Point, keys: { shift: boolean; alt: boolean }) {
  const was = g.subs[g.sub]!.points[g.index]!;
  const a = apply(g.toNode, g.start);
  const b = apply(g.toNode, keys.shift ? steady(g.start, p) : p);
  const by = (q: Point): Point => ({ x: q.x + b.x - a.x, y: q.y + b.y - a.y });
  let now: PathPoint;
  if (g.part === "point") now = { ...by(was), ...(was.in && { in: by(was.in) }), ...(was.out && { out: by(was.out) }) };
  else {
    const other = g.part === "in" ? "out" : "in";
    const moved = by(was[g.part]!);
    now = { ...was, [g.part]: moved };
    // The other handle turns along, so that the line stays smooth. Alt bends one side alone.
    const opposite = was[other];
    if (opposite && !keys.alt) {
      const length = far(was, opposite), reach = far(was, moved) || 1;
      now[other] = { x: was.x - ((moved.x - was.x) / reach) * length, y: was.y - ((moved.y - was.y) / reach) * length };
    }
  }
  editor.setPoints(g.node.id, g.subs.map((s, i) => (i === g.sub ? { ...s, points: s.points.map((q, j) => (j === g.index ? now : q)) } : s)), g.node, g.key);
}

/** On a point: corner or curve. On the line: a new point. */
export function pointDoubleClick(editor: Editor, p: Point) {
  const shape = open(editor);
  if (!shape) return;
  const { zoom } = editor.state.camera;
  for (const [s, sub] of shape.subs.entries())
    for (const [i, q] of sub.points.entries())
      if (far(apply(shape.world, q), p) * zoom <= REACH) {
        editor.setPoints(shape.id, toggleCorner(shape.subs, s, i), shape.node);
        return editor.set({ editingPath: { id: shape.id, point: { sub: s, index: i } } });
      }
  const line = nearestOnPath(shape.subs, apply(invert(shape.world), p));
  if (!line || line.distance * zoom > REACH) return;
  editor.setPoints(shape.id, addPoint(shape.subs, line.sub, line.index, line.t), shape.node);
  editor.set({ editingPath: { id: shape.id, point: { sub: line.sub, index: line.index + 1 } } });
}

// ---------- drawing them

function trace(ctx: CanvasRenderingContext2D, subs: Subpath[]) {
  ctx.beginPath();
  for (const { points, closed } of subs) {
    ctx.moveTo(points[0]!.x, points[0]!.y);
    for (let i = 1; i < points.length + (closed ? 1 : 0); i++) {
      const a = points[i - 1]!, b = points[i % points.length]!;
      const c1 = a.out ?? a, c2 = b.in ?? b;
      ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, b.x, b.y);
    }
    if (closed) ctx.closePath();
  }
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function dot(ctx: CanvasRenderingContext2D, p: Point, round: boolean, filled: boolean) {
  ctx.beginPath();
  if (round) ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
  else ctx.rect(p.x - 3.5, p.y - 3.5, 7, 7);
  ctx.fillStyle = filled ? ACCENT : "#fff";
  ctx.fill();
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function handles(ctx: CanvasRenderingContext2D, p: PathPoint) {
  for (const h of [p.in, p.out]) {
    if (!h) continue;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(h.x, h.y);
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 1;
    ctx.stroke();
    dot(ctx, h, true, false);
  }
}

/** Everything over the design while drawing. `pointer` is where the next point would go. */
export function drawPen(ctx: CanvasRenderingContext2D, editor: Editor, pointer: Point | null) {
  const { x, y, zoom } = editor.state.camera;
  const view: Matrix = [zoom, 0, 0, zoom, -x * zoom, -y * zoom];
  const { pen, editingPath } = editor.state;
  if (pen?.length) {
    const [line] = transformPath([{ points: pen, closed: false }], view);
    const next = pointer && apply(view, pointer);
    trace(ctx, [{ closed: false, points: next ? [...line!.points, next] : line!.points }]);
    handles(ctx, line!.points.at(-1)!);
    const closing = next && pen.length > 1 && far(line!.points[0]!, next) <= REACH;
    line!.points.forEach((p, i) => dot(ctx, p, false, i === 0 ? !!closing : i === pen.length - 1));
  }
  const shape = editingPath && open(editor);
  if (!shape) return;
  const subs = transformPath(transformPath(shape.subs, shape.world), view);
  trace(ctx, subs);
  const chosen = editingPath.point;
  const point = chosen && subs[chosen.sub]?.points[chosen.index];
  if (point) handles(ctx, point);
  subs.forEach((s, i) => s.points.forEach((p, j) => dot(ctx, p, false, chosen?.sub === i && chosen.index === j)));
}
