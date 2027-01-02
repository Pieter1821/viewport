import type { NodeId, ViewportDocument, ViewportNode } from "./model";

/** 2D affine matrix [a, b, c, d, e, f] mapping (x, y) to (a*x + c*y + e, b*x + d*y + f). */
export type Matrix = [number, number, number, number, number, number];

export interface Point {
  x: number;
  y: number;
}
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export function invert(m: Matrix): Matrix {
  const det = m[0] * m[3] - m[1] * m[2];
  if (Math.abs(det) < 1e-12) return [...IDENTITY];
  const id = 1 / det;
  return [m[3] * id, -m[1] * id, -m[2] * id, m[0] * id, (m[2] * m[5] - m[3] * m[4]) * id, (m[1] * m[4] - m[0] * m[5]) * id];
}

export function apply(m: Matrix, p: Point): Point {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] };
}

/** Node-local transform: translate to (x, y), then rotate around that top-left corner. */
export function localMatrix(n: ViewportNode): Matrix {
  if (n.type === "page") return [...IDENTITY];
  const r = (n.rotation * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return [cos, sin, -sin, cos, n.x, n.y];
}

/** Transform from node-local space to page space. */
export function worldMatrix(doc: ViewportDocument, id: NodeId): Matrix {
  const chain: ViewportNode[] = [];
  let cur = doc.nodes[id];
  while (cur) {
    chain.push(cur);
    cur = cur.parentId === null ? undefined : doc.nodes[cur.parentId];
  }
  let m: Matrix = [...IDENTITY];
  for (let i = chain.length - 1; i >= 0; i--) m = multiply(m, localMatrix(chain[i]!));
  return m;
}

export function cornersOf(n: ViewportNode, m: Matrix): Point[] {
  return [
    apply(m, { x: 0, y: 0 }),
    apply(m, { x: n.width, y: 0 }),
    apply(m, { x: n.width, y: n.height }),
    apply(m, { x: 0, y: n.height }),
  ];
}

export function boundsOfPoints(pts: Point[]): Rect {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, width: 0, height: 0 };
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Axis-aligned bounds in page space. */
export function worldBounds(doc: ViewportDocument, id: NodeId): Rect {
  const n = doc.nodes[id];
  if (!n) throw new Error(`Node ${id} does not exist`);
  return boundsOfPoints(cornersOf(n, worldMatrix(doc, id)));
}

export function unionRects(rects: Rect[]): Rect | null {
  if (!rects.length) return null;
  return boundsOfPoints(rects.flatMap((r) => [{ x: r.x, y: r.y }, { x: r.x + r.width, y: r.y + r.height }]));
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

export function rectContains(r: Rect, p: Point): boolean {
  return p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
}

/** True if the page-space point lies inside the node's own (possibly rotated) box. */
export function nodeContainsPoint(doc: ViewportDocument, id: NodeId, p: Point): boolean {
  const n = doc.nodes[id]!;
  const local = apply(invert(worldMatrix(doc, id)), p);
  if (n.type === "ellipse") {
    const rx = n.width / 2,
      ry = n.height / 2;
    if (rx <= 0 || ry <= 0) return false;
    const dx = (local.x - rx) / rx,
      dy = (local.y - ry) / ry;
    return dx * dx + dy * dy <= 1;
  }
  // A drawn line is thin: it can be picked up from a little beside it.
  const slack = (side: number) => (n.type === "vector" ? Math.max(0, 8 - side) / 2 : 0);
  const sx = slack(n.width), sy = slack(n.height);
  return local.x >= -sx && local.x <= n.width + sx && local.y >= -sy && local.y <= n.height + sy;
}

/**
 * Hit test a page. Returns the path from the page's child down to the deepest
 * visible, unlocked node under the point (topmost in z-order first).
 */
export function hitTestPath(doc: ViewportDocument, pageId: NodeId, p: Point): NodeId[] {
  const visit = (id: NodeId): NodeId[] | null => {
    const n = doc.nodes[id]!;
    if (!n.visible) return null;
    const inside = n.type === "page" || nodeContainsPoint(doc, id, p);
    // Groups have no box of their own: they are hit through their children.
    const clips = n.type === "frame" && n.clipContent !== false;
    if (n.children.length && (!clips || inside)) {
      for (let i = n.children.length - 1; i >= 0; i--) {
        const hit = visit(n.children[i]!);
        if (hit) return n.type === "page" ? hit : [id, ...hit];
      }
    }
    if (n.type === "page" || n.type === "group") return null;
    if (n.locked) return null;
    return inside ? [id] : null;
  };
  return visit(pageId) ?? [];
}

/**
 * Selection rule for a normal click: top-level frames behave like artboards,
 * so clicking inside one selects its direct child; groups are selected whole.
 * With deep = true, the deepest node is selected.
 */
export function pickSelection(doc: ViewportDocument, path: NodeId[], deep = false): NodeId | null {
  if (!path.length) return null;
  if (deep) return path[path.length - 1]!;
  const first = doc.nodes[path[0]!]!;
  if (first.type === "frame" && path.length > 1) return path[1]!;
  return path[0]!;
}

/** Nodes on a page whose bounds intersect a page-space rectangle (marquee select). */
export function nodesInRect(doc: ViewportDocument, pageId: NodeId, r: Rect): NodeId[] {
  const out: NodeId[] = [];
  const page = doc.nodes[pageId]!;
  for (const id of page.children) {
    const n = doc.nodes[id]!;
    if (!n.visible || n.locked) continue;
    if (n.type === "frame" && n.children.length) {
      const fb = worldBounds(doc, id);
      const fullyInside = r.x <= fb.x && r.y <= fb.y && r.x + r.width >= fb.x + fb.width && r.y + r.height >= fb.y + fb.height;
      if (fullyInside) {
        out.push(id);
        continue;
      }
      for (const c of n.children) {
        const cn = doc.nodes[c]!;
        if (cn.visible && !cn.locked && rectsIntersect(worldBounds(doc, c), r)) out.push(c);
      }
    } else if (rectsIntersect(worldBounds(doc, id), r)) out.push(id);
  }
  return out;
}
