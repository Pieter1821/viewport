import { sceneStill, scenesReady, setSceneCallback } from "./scenes";
import {
  layoutText,
  underlineMetrics,
  lineHeightPx,
  localMatrix,
  multiply,
  cornersOf,
  boundsOfPoints,
  rectsIntersect,
  isTilted,
  project,
  invert,
  colorToCss,
  type Matrix,
  type NodeId,
  type Paint,
  type Pose,
  type Rect,
  type TextMeasurer,
  type ViewportDocument,
  type ViewportNode,
} from "@viewport/engine";

/**
 * Canvas 2D document renderer.
 *
 * Immediate mode: every frame walks the visible tree and draws it. Culling
 * skips any clipped frame or leaf whose page bounds miss the viewport, which
 * keeps large documents cheap. Behind this file is the renderer boundary:
 * a GPU backend can replace it without touching the engine or the UI.
 */

const imageCache = new Map<string, HTMLImageElement>();
let onImageLoad: (() => void) | null = null;
export function setImageLoadCallback(fn: () => void) {
  onImageLoad = fn;
  setSceneCallback(() => {
    frameCache.clear();
    fn();
  });
}

function imageFor(doc: ViewportDocument, assetId: string): HTMLImageElement | null {
  const asset = doc.assets[assetId];
  if (!asset) return null;
  let img = imageCache.get(assetId);
  if (!img) {
    img = new Image();
    img.onload = () => {
      frameCache.clear();
      onImageLoad?.();
    };
    img.src = `data:${asset.mime};base64,${asset.data}`;
    imageCache.set(assetId, img);
  }
  return img.complete && img.naturalWidth ? img : null;
}

export function fontString(n: ViewportNode): string {
  const s = n.textStyle!;
  const family = /\s/.test(s.fontFamily) ? `"${s.fontFamily}"` : s.fontFamily;
  return `${s.fontWeight} ${s.fontSize}px ${family}, "Segoe UI Variable", "Segoe UI", system-ui, sans-serif`;
}

/** Canvas-backed text measurer: real font metrics in the browser. */
export function createCanvasMeasurer(): TextMeasurer {
  const ctx = document.createElement("canvas").getContext("2d")!;
  return {
    measure(text, style) {
      const family = /\s/.test(style.fontFamily) ? `"${style.fontFamily}"` : style.fontFamily;
      ctx.font = `${style.fontWeight} ${style.fontSize}px ${family}, "Segoe UI Variable", "Segoe UI", system-ui, sans-serif`;
      return ctx.measureText(text).width + Math.max(0, text.length - 1) * style.letterSpacing;
    },
  };
}

function shapePath(ctx: CanvasRenderingContext2D, n: ViewportNode, inset = 0) {
  ctx.beginPath();
  const w = Math.max(0, n.width - inset * 2);
  const h = Math.max(0, n.height - inset * 2);
  if (n.type === "ellipse") {
    ctx.ellipse(n.width / 2, n.height / 2, Math.max(0, w / 2), Math.max(0, h / 2), 0, 0, Math.PI * 2);
    return;
  }
  if (n.type === "vector" && n.path) return; // handled with Path2D
  const r = n.cornerRadius;
  const radii = (Array.isArray(r) ? r : [r, r, r, r]).map((v) => Math.max(0, Math.min(v - inset, w / 2, h / 2)));
  if (radii.some((v) => v > 0)) ctx.roundRect(inset, inset, w, h, radii);
  else ctx.rect(inset, inset, w, h);
}

/** Reading a long path takes time, and a drawing has many of them that stay the same from one picture to the next. */
const paths = new Map<string, Path2D>();
function pathOf(d: string): Path2D {
  let path = paths.get(d);
  if (!path) {
    if (paths.size > 20_000) paths.clear();
    paths.set(d, (path = new Path2D(d)));
  }
  return path;
}

/** The node's outline as a Path2D (for compound clips). */
function outline(n: ViewportNode): Path2D {
  const p = new Path2D();
  if (n.type === "vector" && n.path) {
    p.addPath(new Path2D(n.path));
    return p;
  }
  if (n.type === "ellipse") {
    p.ellipse(n.width / 2, n.height / 2, n.width / 2, n.height / 2, 0, 0, Math.PI * 2);
    return p;
  }
  const r = n.cornerRadius;
  const radii = (Array.isArray(r) ? r : [r, r, r, r]).map((v) => Math.max(0, Math.min(v, n.width / 2, n.height / 2)));
  p.roundRect(0, 0, n.width, n.height, radii);
  return p;
}

function setPaint(ctx: CanvasRenderingContext2D, p: Paint, n: ViewportNode, doc: ViewportDocument, target: "fill" | "stroke"): boolean {
  if (p.visible === false) return false;
  let style: string | CanvasGradient | CanvasPattern | null = null;
  if (p.type === "solid") style = colorToCss(p.color);
  else if (p.type === "linear-gradient") {
    const rad = ((p.angle - 90) * Math.PI) / 180;
    const cx = n.width / 2,
      cy = n.height / 2;
    const len = Math.abs(n.width * Math.cos(rad)) / 2 + Math.abs(n.height * Math.sin(rad)) / 2;
    const g = ctx.createLinearGradient(cx - Math.cos(rad) * len, cy - Math.sin(rad) * len, cx + Math.cos(rad) * len, cy + Math.sin(rad) * len);
    for (const s of p.stops) g.addColorStop(Math.min(1, Math.max(0, s.offset)), colorToCss(s.color));
    style = g;
  } else if (p.type === "image") {
    const img = imageFor(doc, p.assetId);
    if (!img) return false;
    const pat = ctx.createPattern(img, "no-repeat");
    if (!pat) return false;
    const sx = n.width / img.naturalWidth,
      sy = n.height / img.naturalHeight;
    const s = p.fit === "fit" ? Math.min(sx, sy) : Math.max(sx, sy);
    pat.setTransform(new DOMMatrix([s, 0, 0, s, (n.width - img.naturalWidth * s) / 2, (n.height - img.naturalHeight * s) / 2]));
    style = pat;
  }
  if (!style) return false;
  if (target === "fill") ctx.fillStyle = style;
  else ctx.strokeStyle = style;
  return true;
}

export interface RenderOptions {
  /** Visible page-space rectangle, for culling. Omit to draw everything. */
  viewport?: Rect;
  measurer: TextMeasurer;
  /** Text node being edited: drawn by the DOM editor instead. */
  hiddenId?: NodeId | null;
  /** Where animated layers are right now, while previewing. */
  poses?: Map<NodeId, Pose>;
  /** A tilted node being drawn flat, on its way to being bent. */
  flat?: NodeId;
  /** Cache small top-level frames as bitmaps. Call invalidateFrames on every document change. */
  cache?: boolean;
}

export interface RenderStats {
  drawn: number;
  culled: number;
}

/** base x m, without allocating a DOMMatrix per node. */
function applyMatrix(ctx: CanvasRenderingContext2D, base: DOMMatrix, m: Matrix) {
  const [a, b, c, d, e, f] = m;
  ctx.setTransform(
    base.a * a + base.c * b,
    base.b * a + base.d * b,
    base.a * c + base.c * d,
    base.b * c + base.d * d,
    base.a * e + base.c * f + base.e,
    base.b * e + base.d * f + base.f,
  );
}

/** Text layout per node object. Nodes are replaced, never mutated, on edit, so identity is a safe key. */
type CachedText = { maxW: number | undefined; measurer: TextMeasurer; layout: ReturnType<typeof layoutText>; widths?: number[] };
const textLayoutCache = new WeakMap<ViewportNode, CachedText>();
function cachedText(n: ViewportNode, measurer: TextMeasurer, maxW: number | undefined): CachedText {
  const hit = textLayoutCache.get(n);
  if (hit && hit.maxW === maxW && hit.measurer === measurer) return hit;
  const entry: CachedText = { maxW, measurer, layout: layoutText(n.characters ?? "", n.textStyle!, measurer, maxW) };
  textLayoutCache.set(n, entry);
  return entry;
}

/** Device pixels per page unit for the current base transform. */
function scaleOf(base: DOMMatrix) {
  return Math.hypot(base.a, base.b);
}

function drawNode(ctx: CanvasRenderingContext2D, doc: ViewportDocument, id: NodeId, parentM: Matrix, base: DOMMatrix, opts: RenderOptions, stats: RenderStats) {
  const n = doc.nodes[id]!;
  if (!n.visible) return;
  const pose = opts.poses?.get(id);
  let m = multiply(parentM, localMatrix(n));
  if (pose) {
    // Move, and grow and turn about the layer's middle.
    const r = (pose.rotate * Math.PI) / 180;
    const cos = Math.cos(r) * pose.scale, sin = Math.sin(r) * pose.scale;
    const cx = n.width / 2, cy = n.height / 2;
    m = multiply(multiply(m, [cos, sin, -sin, cos, cx - cos * cx + sin * cy, cy - sin * cx - cos * cy]), [1, 0, 0, 1, pose.x, pose.y]);
  }
  const bounds = boundsOfPoints(cornersOf(n, m));
  const clips = n.type === "frame" && n.clipContent !== false;
  const isLeaf = n.children.length === 0;
  if (opts.viewport && (clips || isLeaf) && n.type !== "group") {
    // A tilted layer can reach past its flat box.
    const pad = 64 + (isTilted(n) ? Math.max(n.width, n.height) : 0) + n.effects.reduce((s, e) => s + ("blur" in e ? e.blur + Math.abs(e.x) + Math.abs(e.y) + e.spread : e.radius), 0);
    if (!rectsIntersect({ x: bounds.x - pad, y: bounds.y - pad, width: bounds.width + pad * 2, height: bounds.height + pad * 2 }, opts.viewport)) {
      stats.culled++;
      return;
    }
  }
  const scale = scaleOf(base);
  if (isLeaf && bounds.width * scale < 0.5 && bounds.height * scale < 0.5) {
    stats.culled++;
    return;
  }
  stats.drawn++;
  if (isTilted(n) && opts.flat !== id) return drawTilted(ctx, doc, n, m, base, opts);
  ctx.save();
  applyMatrix(ctx, base, m);
  if (n.opacity < 1) ctx.globalAlpha *= n.opacity;
  if (pose) ctx.globalAlpha *= pose.opacity;
  const blur = n.effects.find((e) => e.type === "layer-blur" && e.visible !== false);
  if (blur && blur.type === "layer-blur") ctx.filter = `blur(${blur.radius}px)`;

  if (n.type === "text") {
    if (id !== opts.hiddenId) drawText(ctx, n, doc, opts.measurer, scale);
  } else if (n.type === "image") {
    const img = n.assetId ? imageFor(doc, n.assetId) : null;
    if (img) {
      ctx.save();
      shapePath(ctx, n);
      ctx.clip();
      const s = Math.max(n.width / img.naturalWidth, n.height / img.naturalHeight);
      ctx.drawImage(img, (n.width - img.naturalWidth * s) / 2, (n.height - img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s);
      ctx.restore();
    } else {
      ctx.fillStyle = "#e5e7eb";
      ctx.fillRect(0, 0, n.width, n.height);
    }
  } else if (n.type !== "group") {
    drawShape(ctx, n, doc);
  }
  if (n.scene) {
    const still = sceneStill(doc, n);
    if (still) {
      ctx.save();
      shapePath(ctx, n);
      ctx.clip();
      ctx.drawImage(still, 0, 0, n.width, n.height);
      ctx.restore();
    }
  }

  if (n.children.length) {
    if (clips) {
      shapePath(ctx, n);
      ctx.clip();
    }
    ctx.filter = "none";
    for (const c of n.children) drawNode(ctx, doc, c, m, base, opts, stats);
  }
  ctx.restore();
}

/** Room around a tilted layer for its shadow and strokes, and how finely it is bent. */
const TILT_PAD = 40;
const TILT_GRID = 12;

/**
 * Canvas 2D has no perspective, so the layer is drawn flat to a bitmap and
 * laid back down as a mesh of small triangles bent into shape.
 */
function drawTilted(ctx: CanvasRenderingContext2D, doc: ViewportDocument, n: ViewportNode, m: Matrix, base: DOMMatrix, opts: RenderOptions) {
  const outerW = n.width + TILT_PAD * 2;
  const outerH = n.height + TILT_PAD * 2;
  const s = Math.min(scaleOf(base), 2048 / Math.max(outerW, outerH));
  const flat = new OffscreenCanvas(Math.max(1, Math.ceil(outerW * s)), Math.max(1, Math.ceil(outerH * s)));
  const fctx = flat.getContext("2d") as unknown as CanvasRenderingContext2D;
  // Draw the node at the bitmap's own origin by cancelling its place on the page.
  drawNode(fctx, doc, n.id, invert(localMatrix(n)), new DOMMatrix([s, 0, 0, s, TILT_PAD * s, TILT_PAD * s]), { measurer: opts.measurer, hiddenId: opts.hiddenId, flat: n.id }, { drawn: 0, culled: 0 });

  ctx.save();
  applyMatrix(ctx, base, m);
  ctx.imageSmoothingQuality = "high";
  const seam = 0.7 / scaleOf(base);
  const at = (i: number, j: number) => {
    const x = -TILT_PAD + (outerW * i) / TILT_GRID;
    const y = -TILT_PAD + (outerH * j) / TILT_GRID;
    return { from: { x: (x + TILT_PAD) * s, y: (y + TILT_PAD) * s }, to: project(n.tilt!, n.width, n.height, { x, y }) };
  };
  for (let i = 0; i < TILT_GRID; i++)
    for (let j = 0; j < TILT_GRID; j++) {
      const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)];
      for (const [p, q, r] of [[a, b, c], [b, d, c]] as const) {
        const ux = q.from.x - p.from.x, uy = q.from.y - p.from.y, vx = r.from.x - p.from.x, vy = r.from.y - p.from.y;
        const det = ux * vy - vx * uy;
        if (!det) continue;
        const map = (du: number, dv: number) => [(du * vy - dv * uy) / det, (dv * ux - du * vx) / det] as const;
        const [ma, mc] = map(q.to.x - p.to.x, r.to.x - p.to.x);
        const [mb, md] = map(q.to.y - p.to.y, r.to.y - p.to.y);
        const cx = (p.to.x + q.to.x + r.to.x) / 3, cy = (p.to.y + q.to.y + r.to.y) / 3;
        ctx.save();
        ctx.beginPath();
        for (const v of [p, q, r]) {
          // Grown a hair from the middle so no seams show between triangles.
          const dx = v.to.x - cx, dy = v.to.y - cy, len = Math.hypot(dx, dy) || 1;
          ctx.lineTo(v.to.x + (dx / len) * seam, v.to.y + (dy / len) * seam);
        }
        ctx.closePath();
        ctx.clip();
        ctx.transform(ma, mb, mc, md, p.to.x - ma * p.from.x - mc * p.from.y, p.to.y - mb * p.from.x - md * p.from.y);
        ctx.drawImage(flat, 0, 0);
        ctx.restore();
      }
    }
  ctx.restore();
}

function drawShape(ctx: CanvasRenderingContext2D, n: ViewportNode, doc: ViewportDocument) {
  const path = n.type === "vector" && n.path ? pathOf(n.path) : null;
  const rule = n.evenOdd ? "evenodd" : "nonzero";
  const fillPath = () => (path ? ctx.fill(path, rule) : (shapePath(ctx, n), ctx.fill()));
  const shadows = n.effects.filter((e) => e.type === "drop-shadow" && e.visible !== false);
  const fills = n.fills.filter((p) => p.visible !== false);

  // Drop shadows are drawn from the shape silhouette, under the fills.
  for (const e of shadows) {
    if (e.type !== "drop-shadow") continue;
    ctx.save();
    ctx.shadowColor = colorToCss(e.color);
    ctx.shadowBlur = e.blur;
    const t = ctx.getTransform();
    ctx.shadowOffsetX = e.x * Math.hypot(t.a, t.b);
    ctx.shadowOffsetY = e.y * Math.hypot(t.c, t.d);
    ctx.shadowBlur = e.blur * Math.hypot(t.a, t.b);
    ctx.fillStyle = colorToCss({ ...e.color, a: 1 });
    if (fills.length === 0) ctx.globalAlpha *= 0; // no silhouette without a fill
    fillPath();
    ctx.restore();
  }
  for (const p of fills) if (setPaint(ctx, p, n, doc, "fill")) fillPath();

  for (const e of n.effects) {
    if (e.type !== "inner-shadow" || e.visible === false) continue;
    ctx.save();
    if (path) ctx.clip(path, rule);
    else (shapePath(ctx, n), ctx.clip());
    const t = ctx.getTransform();
    const k = Math.hypot(t.a, t.b);
    ctx.shadowColor = colorToCss(e.color);
    ctx.shadowBlur = e.blur * k;
    ctx.shadowOffsetX = e.x * k;
    ctx.shadowOffsetY = e.y * k;
    const ring = new Path2D();
    ring.rect(-10000, -10000, 20000 + n.width, 20000 + n.height);
    ring.addPath(outline(n));
    ctx.fillStyle = "#000";
    ctx.fill(ring, "evenodd");
    ctx.restore();
  }

  for (const s of n.strokes) {
    if (!setPaint(ctx, s.paint, n, doc, "stroke") || s.width <= 0) continue;
    ctx.save();
    ctx.setLineDash(s.dash ?? []);
    if (path) {
      if (s.round) ctx.lineCap = ctx.lineJoin = "round";
      ctx.lineWidth = s.width;
      ctx.stroke(path);
    } else if (s.align === "center") {
      ctx.lineWidth = s.width;
      shapePath(ctx, n);
      ctx.stroke();
    } else if (s.align === "inside") {
      shapePath(ctx, n);
      ctx.clip();
      ctx.lineWidth = s.width * 2;
      shapePath(ctx, n);
      ctx.stroke();
    } else {
      // Outside: stroke twice as wide, clipped to the area outside the shape.
      const ring = new Path2D();
      ring.rect(-s.width * 2, -s.width * 2, n.width + s.width * 4, n.height + s.width * 4);
      ring.addPath(outline(n));
      ctx.clip(ring, "evenodd");
      ctx.lineWidth = s.width * 2;
      shapePath(ctx, n);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawText(ctx: CanvasRenderingContext2D, n: ViewportNode, doc: ViewportDocument, measurer: TextMeasurer, scale = 1) {
  const s = n.textStyle!;
  const maxW = n.textAutoResize === "width-and-height" ? undefined : n.width;
  const cached = cachedText(n, measurer, maxW);
  const t = cached.layout;
  // Too small to read on screen: draw each line as a soft bar (same footprint, far cheaper).
  if (s.fontSize * scale < 4) {
    const lh = lineHeightPx(s);
    const p = n.fills.find((f) => f.visible !== false);
    if (!p || !setPaint(ctx, p, n, doc, "fill")) return;
    ctx.globalAlpha *= 0.45;
    const widths = (cached.widths ??= t.lines.map((line) => measurer.measure(line, s)));
    t.lines.forEach((_, i) => {
      const w = Math.min(n.width || Infinity, widths[i]!);
      const x = s.textAlign === "center" ? (n.width - w) / 2 : s.textAlign === "right" ? n.width - w : 0;
      ctx.fillRect(x, i * lh + lh * 0.3, w, lh * 0.4);
    });
    return;
  }
  ctx.font = fontString(n);
  ctx.textBaseline = "middle";
  ctx.textAlign = s.textAlign;
  if ("letterSpacing" in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${s.letterSpacing}px`;
  const x = s.textAlign === "center" ? n.width / 2 : s.textAlign === "right" ? n.width : 0;
  const lh = lineHeightPx(s);
  const shadow = n.effects.find((e) => e.type === "drop-shadow" && e.visible !== false);
  if (shadow && shadow.type === "drop-shadow") {
    ctx.shadowColor = colorToCss(shadow.color);
    ctx.shadowBlur = shadow.blur;
    ctx.shadowOffsetX = shadow.x;
    ctx.shadowOffsetY = shadow.y;
  }
  for (const p of n.fills) {
    if (!setPaint(ctx, p, n, doc, "fill")) continue;
    t.lines.forEach((line, i) => ctx.fillText(line, x, i * lh + lh / 2));
    if (!s.underline) continue;
    const u = underlineMetrics(s);
    const widths = (cached.widths ??= t.lines.map((line) => measurer.measure(line, s)));
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = u.width;
    ctx.setLineDash(u.dash);
    ctx.beginPath();
    widths.forEach((w, i) => {
      if (!w) return;
      const from = s.textAlign === "center" ? (n.width - w) / 2 : s.textAlign === "right" ? n.width - w : 0;
      ctx.moveTo(from, i * lh + lh / 2 + u.offset);
      ctx.lineTo(from + w, i * lh + lh / 2 + u.offset);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/**
 * Frame bitmap cache. A top-level frame that is small on screen and has many
 * layers is drawn once into an offscreen bitmap at a power-of-two scale, then
 * blitted on later frames. Panning a zoomed-out board costs one drawImage per
 * frame instead of thousands of draw calls. Edits bump the version and redraw.
 */
type FrameBitmap = { bucket: number; canvas: OffscreenCanvas; x: number; y: number; w: number; h: number; layers: number; measurer: TextMeasurer };
const frameCache = new Map<NodeId, FrameBitmap>();
const MAX_CACHED_SIDE = 512; // device pixels
/** A drawing of this many layers is worth a large bitmap: drawing it anew takes longer than a frame. */
const MANY_LAYERS = 1200;
const MAX_LARGE_SIDE = 4096;
const MIN_CACHED_LAYERS = 24;
const MAX_CACHE_ENTRIES = 400;
/** Which cached top-level frame each node was last rasterised into. */
const ownerOf = new Map<NodeId, NodeId>();
/** How many layers each top-level frame holds, counted once after each change. */
const layerCount = new Map<NodeId, number>();

/** Record ownership while counting a frame's layers. */
function claimLayers(doc: ViewportDocument, id: NodeId, owner: NodeId): number {
  const n = doc.nodes[id];
  if (!n) return 0;
  ownerOf.set(id, owner);
  let c = 1;
  for (const k of n.children) c += claimLayers(doc, k, owner);
  return c;
}

/**
 * Drop cached bitmaps affected by a change: each id's previous owner (covers
 * moves out of a frame and deletes) and its current top-level ancestor.
 */
export function invalidateFrames(doc: ViewportDocument, ids: Iterable<NodeId> | "all", added?: NodeId[]) {
  layerCount.clear();
  if (added && paintOnTop(doc, added)) return;
  if (ids === "all") {
    frameCache.clear();
    ownerOf.clear();
    return;
  }
  for (const id of ids) {
    const prev = ownerOf.get(id);
    if (prev) frameCache.delete(prev);
    frameCache.delete(id);
    let cur = doc.nodes[id];
    while (cur?.parentId && doc.nodes[cur.parentId]?.type !== "page") cur = doc.nodes[cur.parentId];
    if (cur) frameCache.delete(cur.id);
  }
}

/** Nothing to see: an empty layer waiting to be drawn in. */
const unseen = (n: ViewportNode) => !n.visible || (n.type === "frame" && !n.children.length && !n.fills.length && !n.strokes.length && !n.effects.length && !n.scene);
/** A layer that leaves what is inside it as it is, apart from moving it. */
const plain = (n: ViewportNode) => n.visible && n.opacity === 1 && !n.effects.length && !isTilted(n) && (n.type === "group" || n.clipContent === false);

/**
 * New layers above everything else in a frame are painted onto its bitmap, so a drawing of thousands of strokes
 * stays quick while it grows. False when they are not on top, or there is no bitmap to paint on.
 */
function paintOnTop(doc: ViewportDocument, added: NodeId[]): boolean {
  const fresh = new Set(added);
  const todo: { id: NodeId; top: NodeId; m: Matrix }[] = [];
  const clear = new Map<NodeId, { top: NodeId; m: Matrix } | null>();
  /** The way from a parent up to its screen, when nothing already drawn lies above its newest layers. */
  const way = (parentId: NodeId): { top: NodeId; m: Matrix } | null => {
    let m: Matrix = [1, 0, 0, 1, 0, 0];
    for (let n = doc.nodes[parentId]; n?.parentId; ) {
      m = multiply(localMatrix(n), m);
      const parent: ViewportNode = doc.nodes[n.parentId]!;
      if (parent.type === "page") return n.opacity === 1 && !n.cornerRadius && n.visible && frameCache.has(n.id) ? { top: n.id, m } : null;
      if (!plain(n) || parent.children.slice(parent.children.indexOf(n.id) + 1).some((id) => !fresh.has(id) && !unseen(doc.nodes[id]!))) return null;
      n = parent;
    }
    return null;
  };
  for (const id of added) {
    const n = doc.nodes[id];
    if (!n?.parentId || n.children.length) return false;
    if (!clear.has(n.parentId)) {
      const siblings = doc.nodes[n.parentId]!.children;
      const first = siblings.findIndex((s) => fresh.has(s));
      clear.set(n.parentId, siblings.slice(first).every((s) => fresh.has(s)) ? way(n.parentId) : null);
    }
    const found = clear.get(n.parentId);
    if (!found) return false;
    todo.push({ id, ...found });
  }
  // Only one layer at a time can be the top one.
  if (clear.size !== 1) return false;
  const top = doc.nodes[todo[0]!.top]!;
  const hit = frameCache.get(top.id)!;
  const c = hit.canvas.getContext("2d")! as unknown as CanvasRenderingContext2D;
  const base = new DOMMatrix([hit.bucket, 0, 0, hit.bucket, -hit.x * hit.bucket, -hit.y * hit.bucket]);
  c.save();
  c.setTransform(base);
  c.beginPath();
  c.rect(top.x, top.y, top.width, top.height);
  c.clip();
  for (const { id, m } of todo) {
    drawNode(c, doc, id, m, base, { measurer: hit.measurer }, { drawn: 0, culled: 0 });
    ownerOf.set(id, top.id);
  }
  c.restore();
  hit.layers += todo.length;
  return true;
}

function cachedFrame(ctx: CanvasRenderingContext2D, doc: ViewportDocument, id: NodeId, base: DOMMatrix, opts: RenderOptions, stats: RenderStats): boolean {
  if (!opts.cache || typeof OffscreenCanvas === "undefined") return false;
  const n = doc.nodes[id]!;
  if (n.type !== "frame" || n.clipContent === false || !n.visible || n.rotation !== 0 || isTilted(n) || n.children.length === 0) return false;
  const scale = scaleOf(base);
  if (base.b !== 0 || base.c !== 0) return false;
  const pad = n.effects.reduce((s, e) => s + ("blur" in e ? e.blur + Math.abs(e.x) + Math.abs(e.y) + e.spread : e.radius), 0) + 2;
  const page = { x: n.x - pad, y: n.y - pad, width: n.width + pad * 2, height: n.height + pad * 2 };
  const side = Math.max(page.width, page.height) * scale;
  if (side > MAX_LARGE_SIDE) return false;
  const bucket = Math.pow(2, Math.ceil(Math.log2(Math.max(scale, 1 / 64))));
  if (side > MAX_CACHED_SIDE) {
    if (Math.max(page.width, page.height) * bucket > MAX_LARGE_SIDE) return false;
    if (!layerCount.has(id)) layerCount.set(id, claimLayers(doc, id, id));
    if (layerCount.get(id)! < MANY_LAYERS) return false;
  }
  if (opts.viewport && !rectsIntersect(page, opts.viewport)) {
    stats.culled++;
    return true;
  }
  if (opts.hiddenId && isInside(doc, opts.hiddenId, id)) return false;
  let hit = frameCache.get(id);
  if (!hit || hit.bucket !== bucket || hit.x !== page.x || hit.y !== page.y) {
    const layers = claimLayers(doc, id, id);
    if (layers < MIN_CACHED_LAYERS) return false;
    const w = Math.max(1, Math.ceil(page.width * bucket));
    const h = Math.max(1, Math.ceil(page.height * bucket));
    const canvas = hit && hit.canvas.width >= w && hit.canvas.height >= h && hit.canvas.width < w * 2 ? hit.canvas : new OffscreenCanvas(w, h);
    const c = canvas.getContext("2d")!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, canvas.width, canvas.height);
    const cbase = new DOMMatrix([bucket, 0, 0, bucket, -page.x * bucket, -page.y * bucket]);
    drawNode(c as unknown as CanvasRenderingContext2D, doc, id, [1, 0, 0, 1, 0, 0], cbase, { measurer: opts.measurer }, { drawn: 0, culled: 0 });
    hit = { bucket, canvas, x: page.x, y: page.y, w, h, layers, measurer: opts.measurer };
    frameCache.delete(id);
    frameCache.set(id, hit);
    if (frameCache.size > MAX_CACHE_ENTRIES) frameCache.delete(frameCache.keys().next().value!);
  }
  ctx.save();
  ctx.setTransform(base);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(hit.canvas, 0, 0, hit.w, hit.h, hit.x, hit.y, hit.w / bucket, hit.h / bucket);
  ctx.restore();
  stats.drawn += hit.layers;
  return true;
}

function isInside(doc: ViewportDocument, id: NodeId, ancestor: NodeId): boolean {
  for (let cur: NodeId | null | undefined = id; cur; cur = doc.nodes[cur]?.parentId) if (cur === ancestor) return true;
  return false;
}

/** Draw a page. `base` maps page space to device pixels. */
export function renderPage(ctx: CanvasRenderingContext2D, doc: ViewportDocument, pageId: NodeId, base: DOMMatrix, opts: RenderOptions): RenderStats {
  const stats: RenderStats = { drawn: 0, culled: 0 };
  const page = doc.nodes[pageId];
  if (!page) return stats;
  const identity: Matrix = [1, 0, 0, 1, 0, 0];
  for (const c of page.children) {
    if (!cachedFrame(ctx, doc, c, base, opts, stats)) drawNode(ctx, doc, c, identity, base, opts, stats);
  }
  return stats;
}

/** Render one node (with descendants) to a PNG blob at `scale`. */
export async function renderNodeToPng(doc: ViewportDocument, id: NodeId, measurer: TextMeasurer, worldRect: Rect, scale = 2): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(worldRect.width * scale));
  canvas.height = Math.max(1, Math.ceil(worldRect.height * scale));
  const ctx = canvas.getContext("2d")!;
  const base = new DOMMatrix([scale, 0, 0, scale, -worldRect.x * scale, -worldRect.y * scale]);
  const n = doc.nodes[id]!;
  await scenesReady(doc, id);
  // Draw with the parent's world transform so nested nodes land in place.
  let parentM: Matrix = [1, 0, 0, 1, 0, 0];
  const chain: ViewportNode[] = [];
  let cur = n.parentId ? doc.nodes[n.parentId] : undefined;
  while (cur && cur.type !== "page") {
    chain.unshift(cur);
    cur = cur.parentId ? doc.nodes[cur.parentId] : undefined;
  }
  for (const a of chain) parentM = multiply(parentM, localMatrix(a));
  drawNode(ctx, doc, id, parentM, base, { measurer }, { drawn: 0, culled: 0 });
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("PNG encoding failed"))), "image/png"));
}
