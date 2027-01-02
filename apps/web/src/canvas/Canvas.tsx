import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { scalePath, usedFonts,
  apply,
  cornersOf,
  entranceEnd,
  poseAt,
  type Pose,
  hotspots,
  isTilted,
  project,
  hitTestPath,
  nodesInRect,
  pickSelection,
  snapRect,
  unionRects,
  worldBounds,
  worldMatrix,
  type Guide,
  type NodeId,
  type Rect,
  type TextMeasurer,
  type ViewportNode, darkened, hasDarkMode, type ViewportDocument } from "@viewport/engine";
import type { Editor } from "../editor/editor";
import { useEditorState } from "../editor/hooks";
import { loadFonts } from "../fonts";
import { brushDown, brushDrag, brushUp, drawBrush, type BrushGesture } from "./brush";
import { drawPen, penDown, penDrag, pointDoubleClick, pointDown, pointDrag, type PenGesture } from "./pen";
import { fontString, invalidateFrames, renderPage, setImageLoadCallback } from "./renderer";

type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const HANDLE_CURSOR: Record<Handle, string> = { nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize", n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize" };

const ACCENT = "#7C5CFF";
const DEV = "#3FC07A";
const GUIDE = "#FF3D8A";
/** How close, in screen pixels, before an edge snaps. */
const SNAP_PX = 6;

type Gesture =
  | PenGesture
  | BrushGesture
  | { kind: "pan"; lastX: number; lastY: number }
  | { kind: "marquee"; start: { x: number; y: number }; additive: NodeId[] }
  | { kind: "create"; tool: "frame" | "rectangle" | "ellipse" | "text"; start: { x: number; y: number }; current: { x: number; y: number } }
  | { kind: "move"; start: { x: number; y: number }; items: { id: NodeId; x: number; y: number }[]; bounds: Rect | null; key: string; moved: boolean; guides?: Guide[] }
  | { kind: "reorder"; id: NodeId; key: string }
  | { kind: "resize"; handle: Handle; start: { x: number; y: number }; bounds: Rect; items: { id: NodeId; page: Rect; origin: { x: number; y: number }; node: ViewportNode }[]; key: string; guides?: Guide[] }
  | { kind: "link"; from: NodeId; current: { x: number; y: number } };

let gestureSeq = 0;

function selectionRect(editor: Editor, ids: NodeId[]): Rect | null {
  return unionRects(ids.filter((id) => editor.doc.nodes[id]).map((id) => worldBounds(editor.doc, id)));
}

/** Frames at least this big are treated as screens and named on the canvas. */
const SCREEN = { width: 240, height: 160 };
const KNOB = 8;

/** The layer a tap should link: a word or icon inside a small control means the whole control. */
function linkable(editor: Editor, path: NodeId[]): NodeId | null {
  const id = path.at(-1);
  if (!id) return null;
  const n = editor.doc.nodes[id]!;
  const parent = n.parentId ? editor.doc.nodes[n.parentId] : undefined;
  const inControl = parent && path.length > 2 && parent.children.length <= 3 && n.type !== "frame";
  return inControl ? parent.id : id;
}

function centreOf(editor: Editor, id: NodeId) {
  const r = worldBounds(editor.doc, id);
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}

function drawArrow(ctx: CanvasRenderingContext2D, a: { x: number; y: number }, b: { x: number; y: number }) {
  const bend = Math.max(40, Math.abs(b.x - a.x) / 2) * (b.x >= a.x ? 1 : -1);
  ctx.strokeStyle = ACCENT;
  ctx.fillStyle = ACCENT;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.bezierCurveTo(a.x + bend, a.y, b.x - bend, b.y, b.x, b.y);
  ctx.stroke();
  const d = bend > 0 ? -9 : 9;
  ctx.beginPath();
  ctx.moveTo(b.x, b.y);
  ctx.lineTo(b.x + d, b.y - 5);
  ctx.lineTo(b.x + d, b.y + 5);
  ctx.fill();
}

function handlePoints(r: Rect): Record<Handle, { x: number; y: number }> {
  const { x, y, width: w, height: h } = r;
  return { nw: { x, y }, n: { x: x + w / 2, y }, ne: { x: x + w, y }, e: { x: x + w, y: y + h / 2 }, se: { x: x + w, y: y + h }, s: { x: x + w / 2, y: y + h }, sw: { x, y: y + h }, w: { x, y: y + h / 2 } };
}

export function Canvas({ editor, measurer, onStats }: { editor: Editor; measurer: TextMeasurer; onStats?: (s: { drawn: number; culled: number; ms: number }) => void }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const spaceDown = useRef(false);
  /** Where the pen would put its next point. */
  const penAt = useRef<{ x: number; y: number } | null>(null);
  const size = useRef({ w: 0, h: 0, dpr: 1 });
  const frameReq = useRef(0);
  const [cursor, setCursor] = useState("default");
  const state = useEditorState(editor);

  // ---------- drawing

  const drawnState = useRef("");
  const darkView = useRef<{ key: string; doc?: ViewportDocument }>({ key: "" });
  const draw = () => {
    // Switching state changes the drawing without changing the document.
    const dark = editor.state.dark && hasDarkMode(editor.doc);
    const shown = `${editor.state.editingState ? `${editor.state.editingState.id}|${editor.state.editingState.name}` : ""}|${dark}`;
    if (shown !== drawnState.current) {
      drawnState.current = shown;
      invalidateFrames(editor.doc, "all");
    }
    frameReq.current = 0;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const t0 = performance.now();
    const ctx = canvas.getContext("2d")!;
    const { w, h, dpr } = size.current;
    const st = editor.state;
    const cam = st.camera;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = getComputedStyle(canvas).getPropertyValue("--canvas-bg").trim() || "#08090a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const base = new DOMMatrix([dpr * cam.zoom, 0, 0, dpr * cam.zoom, -cam.x * dpr * cam.zoom, -cam.y * dpr * cam.zoom]);
    const viewport = { x: cam.x, y: cam.y, width: w / cam.zoom, height: h / cam.zoom };
    // While previewing, work out where every animated layer is right now.
    let poses: Map<NodeId, Pose> | undefined;
    if (st.playing) {
      const ms = performance.now() - st.playing.start;
      const live = st.playing.ids.filter((id) => editor.doc.nodes[id]?.animation);
      const going = live.some((id) => editor.doc.nodes[id]!.animation!.loop || ms < entranceEnd(editor.doc.nodes[id]!.animation!));
      if (going) {
        poses = new Map(live.map((id) => [id, poseAt(editor.doc.nodes[id]!.animation!, ms)]));
        requestDraw();
      }
    }
    // Only the drawing changes: selecting and editing still work on the design itself.
    if (dark && darkView.current.key !== `${shown}|${editor.store.version}`) darkView.current = { key: `${shown}|${editor.store.version}`, doc: darkened(editor.doc) };
    const stats = renderPage(ctx, dark ? darkView.current.doc! : editor.doc, st.pageId, base, { viewport, measurer, hiddenId: st.editingTextId, cache: !poses, poses });

    // ---------- overlays in screen space (crisp at any zoom)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const doc = editor.doc;
    const toScreen = (p: { x: number; y: number }) => editor.pageToScreen(p.x, p.y);
    const outlineNode = (id: NodeId, color: string, width: number) => {
      const n = doc.nodes[id];
      if (!n) return;
      const world = worldMatrix(doc, id);
      // Outline a tilted layer where it appears, not where it lies flat.
      const corners = isTilted(n) ? [[0, 0], [n.width, 0], [n.width, n.height], [0, n.height]].map(([x, y]) => apply(world, project(n.tilt!, n.width, n.height, { x: x!, y: y! }))) : cornersOf(n, world);
      const pts = corners.map(toScreen);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.stroke();
    };

    // Frame labels for top-level frames.
    ctx.font = '500 11px "Segoe UI Variable", "Segoe UI", system-ui, sans-serif';
    ctx.textBaseline = "bottom";
    // Names go on screens, not on loose small parts, and never across another layer.
    const top = (doc.nodes[st.pageId]?.children ?? []).map((id) => doc.nodes[id]!).filter((n) => n.visible);
    const boxes = top.map((n) => ({ id: n.id, a: toScreen({ x: n.x, y: n.y }), b: toScreen({ x: n.x + n.width, y: n.y + n.height }) }));
    for (const n of top) {
      const selected = st.selection.includes(n.id);
      if (n.type !== "frame" || (!selected && (n.width < SCREEN.width || n.height < SCREEN.height))) continue;
      const p = toScreen({ x: n.x, y: n.y });
      const width = ctx.measureText(n.name).width;
      let y = p.y - 4;
      // Climb above whatever the name would be printed over.
      for (let i = 0; i < boxes.length; i++) {
        const hit = boxes.find((o) => o.id !== n.id && p.x < o.b.x && p.x + width > o.a.x && y - 12 < o.b.y - 1 && y > o.a.y + 1);
        if (!hit) break;
        y = hit.a.y - 4;
      }
      if (p.x > w || y < -20 || y > h + 20) continue;
      ctx.fillStyle = selected ? ACCENT : document.documentElement.dataset.theme === "light" ? "#4b515c" : "rgba(170,175,185,0.9)";
      ctx.fillText(n.name, p.x, y);
    }

    if (st.hover && !st.selection.includes(st.hover)) outlineNode(st.hover, st.mode === "dev" ? DEV : ACCENT, 1.5);

    if (st.mode === "prototype") {
      // An arrow from each linked layer to the screen it opens.
      for (const spot of hotspots(doc, st.pageId)) {
        if (spot.to === "back") continue;
        const own = worldBounds(doc, spot.screen);
        const from = { x: own.x + spot.area.x, y: own.y + spot.area.y, width: spot.area.width, height: spot.area.height };
        const to = worldBounds(doc, spot.to);
        const forward = to.x + to.width / 2 >= from.x + from.width / 2;
        drawArrow(ctx, toScreen({ x: forward ? from.x + from.width : from.x, y: from.y + from.height / 2 }), toScreen({ x: forward ? to.x : to.x + to.width, y: to.y + Math.min(to.height / 2, 120) }));
      }
    }

    const sel = st.selection.filter((id) => doc.nodes[id]);
    for (const id of st.editingPath ? [] : sel) outlineNode(id, st.mode === "dev" ? DEV : ACCENT, 1);
    const sr = selectionRect(editor, sel);
    if (sr && !st.editingTextId && !st.editingPath) {
      const a = toScreen({ x: sr.x, y: sr.y });
      const b = toScreen({ x: sr.x + sr.width, y: sr.y + sr.height });
      if (sel.length > 1) {
        ctx.strokeStyle = ACCENT;
        ctx.lineWidth = 1;
        ctx.strokeRect(a.x + 0.5, a.y + 0.5, b.x - a.x, b.y - a.y);
      }
      // Flat resize handles would float away from a tilted layer; its size is set in the panel.
      if (st.mode === "design" && st.tool === "move" && !sel.some((id) => isTilted(doc.nodes[id]!))) {
        const hp = handlePoints({ x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y });
        for (const k of HANDLES) {
          const p = hp[k];
          ctx.fillStyle = "#fff";
          ctx.strokeStyle = ACCENT;
          ctx.lineWidth = 1;
          ctx.fillRect(p.x - 3.5, p.y - 3.5, 7, 7);
          ctx.strokeRect(p.x - 3.5, p.y - 3.5, 7, 7);
        }
      }
      // Size badge. Hidden while Dev mode is measuring, so it never covers a distance label.
      const measuring = st.mode === "dev" && !!st.hover && !sel.includes(st.hover);
      if (!measuring) {
      const label = `${+sr.width.toFixed(1)} × ${+sr.height.toFixed(1)}`;
      ctx.font = '500 11px "Segoe UI Variable", "Segoe UI", system-ui, sans-serif';
      const tw = ctx.measureText(label).width + 10;
      const cx = (a.x + b.x) / 2;
      ctx.fillStyle = st.mode === "dev" ? DEV : ACCENT;
      ctx.beginPath();
      ctx.roundRect(cx - tw / 2, b.y + 8, tw, 18, 4);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, cx, b.y + 17);
      ctx.textAlign = "left";
      }
    }

    // Dev mode redlines: distances from the selection to the hovered node.
    if (st.mode === "dev" && sr && st.hover && !sel.includes(st.hover) && doc.nodes[st.hover]) {
      drawRedlines(ctx, sr, worldBounds(doc, st.hover), toScreen);
    }

    // Auto layout padding/gap hints on the selected frame in dev mode.
    if (st.mode === "dev" && sel.length === 1) {
      const n = doc.nodes[sel[0]!]!;
      if (n.layout && !n.rotation) {
        const o = worldBounds(doc, n.id);
        const pad = n.layout.padding;
        ctx.fillStyle = "rgba(63,192,122,0.16)";
        const s = (x: number, y: number, ww: number, hh: number) => {
          const p = toScreen({ x, y });
          const q = toScreen({ x: x + ww, y: y + hh });
          ctx.fillRect(p.x, p.y, q.x - p.x, q.y - p.y);
        };
        s(o.x, o.y, o.width, pad.top);
        s(o.x, o.y + o.height - pad.bottom, o.width, pad.bottom);
        s(o.x, o.y + pad.top, pad.left, o.height - pad.top - pad.bottom);
        s(o.x + o.width - pad.right, o.y + pad.top, pad.right, o.height - pad.top - pad.bottom);
      }
    }

    if (st.mode === "prototype") {
      const knob = linkKnob();
      const drag = gesture.current?.kind === "link" ? gesture.current : null;
      if (knob && drag) drawArrow(ctx, knob, toScreen(drag.current));
      if (knob) {
        ctx.beginPath();
        ctx.arc(knob.x, knob.y, KNOB, 0, Math.PI * 2);
        ctx.fillStyle = ACCENT;
        ctx.fill();
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(knob.x - 3, knob.y);
        ctx.lineTo(knob.x + 3, knob.y);
        ctx.moveTo(knob.x, knob.y - 3);
        ctx.lineTo(knob.x, knob.y + 3);
        ctx.stroke();
      }
    }

    const g = gesture.current;
    if ((g?.kind === "move" || g?.kind === "resize") && g.guides) drawGuides(ctx, g.guides, toScreen);
    if (st.marquee) {
      const a = toScreen(st.marquee);
      const b = toScreen({ x: st.marquee.x + st.marquee.width, y: st.marquee.y + st.marquee.height });
      ctx.fillStyle = "rgba(76,141,255,0.08)";
      ctx.strokeStyle = ACCENT;
      ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
      ctx.strokeRect(a.x + 0.5, a.y + 0.5, b.x - a.x, b.y - a.y);
    }
    if (st.pen || st.editingPath) drawPen(ctx, editor, g?.kind === "pen" ? null : penAt.current);
    if (st.tool === "brush") drawBrush(ctx, editor, g?.kind === "brush" ? g : null, penAt.current);
    if (g?.kind === "create") {
      const r = normRect(g.start, g.current);
      const a = toScreen(r);
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 1;
      if (g.tool === "ellipse") {
        ctx.beginPath();
        ctx.ellipse(a.x + (r.width * st.camera.zoom) / 2, a.y + (r.height * st.camera.zoom) / 2, (r.width * st.camera.zoom) / 2, (r.height * st.camera.zoom) / 2, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else ctx.strokeRect(a.x + 0.5, a.y + 0.5, r.width * st.camera.zoom, r.height * st.camera.zoom);
    }
    onStats?.({ ...stats, ms: performance.now() - t0 });
  };

  // Callbacks that outlive a render (an image finishing, a font arriving) must draw what is open now.
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const requestDraw = () => {
    if (!frameReq.current) frameReq.current = requestAnimationFrame(() => drawRef.current());
  };

  useEffect(() => editor.subscribe(requestDraw), [editor]);
  useEffect(() => setImageLoadCallback(requestDraw), []);
  // Keep the frame bitmap cache in step with the document.
  useEffect(() => {
    invalidateFrames(editor.doc, "all");
    return editor.store.subscribe((e) => invalidateFrames(editor.doc, e.source === "replace" ? "all" : e.nodeIds, e.added));
  }, [editor]);
  useEffect(() => {
    // Fonts arriving late change text metrics: re-measure and redraw.
    const settle = () => {
      editor.store.relayoutAll();
      invalidateFrames(editor.doc, "all");
      requestDraw();
    };
    void document.fonts?.ready.then(settle);
    let known = "";
    const look = () => {
      const now = [...usedFonts(editor.doc)].sort().join("|");
      if (now === known) return;
      known = now;
      void loadFonts(editor.doc).then((changed) => changed && settle());
    };
    look();
    return editor.store.subscribe(look);
  }, [editor]);

  useLayoutEffect(() => {
    const wrap = wrapRef.current!;
    const canvas = canvasRef.current!;
    let fitted = false;
    const ro = new ResizeObserver(() => {
      const dpr = window.devicePixelRatio || 1;
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      size.current = { w, h, dpr };
      editor.canvasSize = { w, h };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      // First real size: frame the content.
      if (!fitted && w > 0 && h > 0) {
        fitted = true;
        // On a phone, open on the first screen at a readable size.
        const first = editor.doc.nodes[editor.state.pageId]!.children[0];
        editor.zoomToFit(w, h, w < 600 && first ? [first] : undefined);
      }
      draw();
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [editor]);

  // ---------- input helpers

  const local = (e: { clientX: number; clientY: number }) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const handleAt = (sx: number, sy: number): Handle | null => {
    const st = editor.state;
    if (st.mode !== "design" || st.tool !== "move") return null;
    const sr = selectionRect(editor, st.selection);
    if (!sr || st.selection.some((id) => editor.doc.nodes[id] && isTilted(editor.doc.nodes[id]!))) return null;
    const a = editor.pageToScreen(sr.x, sr.y);
    const b = editor.pageToScreen(sr.x + sr.width, sr.y + sr.height);
    const hp = handlePoints({ x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y });
    for (const k of HANDLES) if (Math.abs(hp[k].x - sx) <= 6 && Math.abs(hp[k].y - sy) <= 6) return k;
    return null;
  };

  /** The handle you drag to link the selected layer to a screen. */
  const linkKnob = () => {
    const st = editor.state;
    if (st.mode !== "prototype" || st.selection.length !== 1 || !editor.doc.nodes[st.selection[0]!]) return null;
    const r = worldBounds(editor.doc, st.selection[0]!);
    const p = editor.pageToScreen(r.x + r.width, r.y + r.height / 2);
    return { x: p.x + KNOB + 2, y: p.y };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    // A second finger or a resting palm does not disturb the stroke.
    if (gesture.current?.kind === "brush") return;
    const canvas = canvasRef.current!;
    canvas.focus({ preventScroll: true });
    if (editor.state.playing) editor.set({ playing: null });
    canvas.setPointerCapture(e.pointerId);
    const s = local(e);
    const p = editor.screenToPage(s.x, s.y);
    const st = editor.state;
    if (st.editingTextId) editor.set({ editingTextId: null });

    if (e.button === 1 || spaceDown.current || st.tool === "hand") {
      gesture.current = { kind: "pan", lastX: e.clientX, lastY: e.clientY };
      setCursor("grabbing");
      return;
    }
    if (e.button !== 0) return;

    if (st.tool === "pen") {
      // The second press of a double-click ends the line where it is.
      if (e.detail > 1 && st.pen && st.pen.length > 1) return editor.finishPen();
      gesture.current = penDown(editor, p, e.shiftKey);
      return;
    }
    if (st.tool === "brush") {
      penAt.current = p;
      gesture.current = brushDown(editor, e.nativeEvent, p);
      return requestDraw();
    }
    if (st.editingPath) {
      const g = pointDown(editor, p);
      if (g === "stay") return;
      if (g) {
        gesture.current = g;
        return;
      }
      editor.set({ editingPath: null });
    }

    if (st.tool === "frame" || st.tool === "rectangle" || st.tool === "ellipse" || st.tool === "text") {
      gesture.current = { kind: "create", tool: st.tool, start: p, current: p };
      return;
    }

    if (st.mode === "prototype") {
      const knob = linkKnob();
      if (knob && Math.hypot(knob.x - s.x, knob.y - s.y) <= KNOB + 4) {
        gesture.current = { kind: "link", from: st.selection[0]!, current: p };
        return;
      }
      // Tapping picks the thing under the pointer, ready to link. Nothing moves in this mode.
      const hit = linkable(editor, hitTestPath(editor.doc, st.pageId, p));
      editor.select(hit ? [hit] : []);
      return;
    }

    if (st.mode === "dev") {
      // Inspecting only: pick the layer, move nothing.
      const picked = pickSelection(editor.doc, hitTestPath(editor.doc, st.pageId, p), e.ctrlKey || e.metaKey);
      editor.select(picked ? [picked] : []);
      return;
    }

    const handle = handleAt(s.x, s.y);
    if (handle) {
      const ids = editor.topLevelSelection();
      const bounds = selectionRect(editor, ids)!;
      gesture.current = {
        kind: "resize",
        handle,
        start: p,
        bounds,
        key: `resize-${++gestureSeq}`,
        items: ids.map((id) => {
          const n = editor.doc.nodes[id]!;
          const parent = editor.doc.nodes[n.parentId!]!;
          const origin = parent.type === "page" ? { x: 0, y: 0 } : (() => { const b = worldMatrix(editor.doc, parent.id); return { x: b[4], y: b[5] }; })();
          return { id, page: worldBounds(editor.doc, id), origin, node: structuredClone(n) };
        }),
      };
      return;
    }

    const path = hitTestPath(editor.doc, st.pageId, p);
    const picked = pickSelection(editor.doc, path, e.ctrlKey || e.metaKey);
    if (!picked) {
      if (!e.shiftKey) editor.select([]);
      gesture.current = { kind: "marquee", start: p, additive: e.shiftKey ? st.selection : [] };
      return;
    }
    // If a selected ancestor-sibling path was clicked, keep the existing selection for dragging.
    let target = picked;
    const selectedInPath = path.find((id) => st.selection.includes(id));
    if (selectedInPath && !e.shiftKey && !(e.ctrlKey || e.metaKey)) target = selectedInPath;
    if (e.shiftKey) editor.toggleSelect(target);
    else if (!st.selection.includes(target)) editor.select([target]);

    const ids = editor.topLevelSelection();
    if (ids.length === 1) {
      const n = editor.doc.nodes[ids[0]!]!;
      const parent = editor.doc.nodes[n.parentId!]!;
      if (parent.layout && n.positioning !== "absolute") {
        gesture.current = { kind: "reorder", id: n.id, key: `reorder-${++gestureSeq}` };
        return;
      }
    }
    const free = ids.filter((id) => !n_locked(editor, id));
    gesture.current = { kind: "move", start: p, bounds: selectionRect(editor, free), key: `move-${++gestureSeq}`, moved: false, items: free.map((id) => ({ id, x: editor.doc.nodes[id]!.x, y: editor.doc.nodes[id]!.y })) };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const s = local(e);
    const p = editor.screenToPage(s.x, s.y);
    const g = gesture.current;
    const st = editor.state;
    if (!g) {
      if (spaceDown.current || st.tool === "hand") return setCursor("grab");
      if (st.tool === "brush") {
        penAt.current = p;
        setCursor("crosshair");
        return requestDraw();
      }
      if (st.tool === "pen") {
        penAt.current = p;
        setCursor("crosshair");
        if (st.pen) requestDraw();
        return;
      }
      if (st.editingPath) return setCursor("default");
      const h = handleAt(s.x, s.y);
      setCursor(h ? HANDLE_CURSOR[h] : st.tool === "move" ? "default" : "crosshair");
      const path = hitTestPath(editor.doc, st.pageId, p);
      const hov = st.mode === "prototype" ? linkable(editor, path) : st.mode === "dev" ? (path.at(-1) ?? null) : pickSelection(editor.doc, path, e.ctrlKey || e.metaKey);
      if (hov !== st.hover) editor.set({ hover: hov });
      return;
    }
    // Deleted or undone in the middle of a drag: there is nothing left to drag.
    const dragged = g.kind === "move" || g.kind === "resize" ? g.items.map((i) => i.id) : g.kind === "reorder" ? [g.id] : g.kind === "point" ? [g.node.id] : [];
    if (!dragged.every((id) => editor.doc.nodes[id])) {
      gesture.current = null;
      return;
    }
    switch (g.kind) {
      case "brush":
        if (e.pointerId !== g.pointer) break;
        penAt.current = p;
        brushDrag(g, e.nativeEvent, (one) => { const at = local(one); return editor.screenToPage(at.x, at.y); });
        requestDraw();
        break;
      case "pen":
        penDrag(editor, g, p, e.shiftKey);
        break;
      case "point":
        if (Math.hypot(p.x - g.start.x, p.y - g.start.y) * st.camera.zoom >= 2) pointDrag(editor, g, p, { shift: e.shiftKey, alt: e.altKey });
        break;
      case "link":
        g.current = p;
        requestDraw();
        break;
      case "pan":
        editor.panBy(e.clientX - g.lastX, e.clientY - g.lastY);
        g.lastX = e.clientX;
        g.lastY = e.clientY;
        break;
      case "marquee": {
        const r = normRect(g.start, p);
        const hits = nodesInRect(editor.doc, st.pageId, r);
        editor.set({ marquee: r, selection: [...new Set([...g.additive, ...hits])] });
        break;
      }
      case "create":
        g.current = e.shiftKey ? squareFrom(g.start, p) : p;
        requestDraw();
        break;
      case "move": {
        let dx = Math.round(p.x - g.start.x);
        let dy = Math.round(p.y - g.start.y);
        if (!g.moved && Math.abs(dx) + Math.abs(dy) < 2) return;
        g.moved = true;
        const lockAxis = e.shiftKey ? (Math.abs(dx) > Math.abs(dy) ? "y" : "x") : null;
        if (lockAxis === "x") dx = 0;
        if (lockAxis === "y") dy = 0;
        g.guides = undefined;
        // Holding Ctrl places it freely.
        if (g.bounds && !(e.ctrlKey || e.metaKey)) {
          const ids = g.items.map((i) => i.id);
          const into = editor.containerAt(p, ids);
          const snap = snapRect({ ...g.bounds, x: g.bounds.x + dx, y: g.bounds.y + dy }, ...snapContext(editor, into, ids));
          if (lockAxis !== "x") dx += snap.dx;
          if (lockAxis !== "y") dy += snap.dy;
          g.guides = snap.guides.filter((guide) => guide.axis !== lockAxis);
        }
        editor.updateNodes("Move", g.items.map((i) => i.id), (n) => {
          const it = g.items.find((i) => i.id === n.id)!;
          return { x: it.x + dx, y: it.y + dy };
        }, g.key);
        break;
      }
      case "reorder": {
        const n = editor.doc.nodes[g.id]!;
        const parent = editor.doc.nodes[n.parentId!]!;
        const horizontal = parent.layout!.direction === "horizontal";
        // The move op removes the node first, so the target index counts the other siblings before the pointer.
        const siblings = parent.children.filter((c) => c !== g.id);
        let target = 0;
        for (const c of siblings) {
          const b = worldBounds(editor.doc, c);
          const mid = horizontal ? b.x + b.width / 2 : b.y + b.height / 2;
          if ((horizontal ? p.x : p.y) > mid) target++;
        }
        if (target !== parent.children.indexOf(g.id)) editor.transact("Reorder", [{ op: "move", id: g.id, parentId: parent.id, index: target }], g.key);
        break;
      }
      case "resize": {
        g.guides = undefined;
        let to = p;
        // Shift keeps the proportions, which an edge snap would break.
        if (!e.shiftKey && !(e.ctrlKey || e.metaKey)) {
          const b = g.bounds;
          const edges = {
            x: g.handle.includes("w") ? ("start" as const) : g.handle.includes("e") ? ("end" as const) : undefined,
            y: g.handle.includes("n") ? ("start" as const) : g.handle.includes("s") ? ("end" as const) : undefined,
          };
          const dx = p.x - g.start.x;
          const dy = p.y - g.start.y;
          const dragged = {
            x: edges.x === "start" ? b.x + dx : b.x,
            y: edges.y === "start" ? b.y + dy : b.y,
            width: b.width + (edges.x === "end" ? dx : edges.x === "start" ? -dx : 0),
            height: b.height + (edges.y === "end" ? dy : edges.y === "start" ? -dy : 0),
          };
          const ids = g.items.map((i) => i.id);
          const [targets, options] = snapContext(editor, editor.doc.nodes[ids[0]!]!.parentId!, ids);
          const snap = snapRect(dragged, targets, { ...options, edges });
          to = { x: p.x + snap.dx, y: p.y + snap.dy };
          g.guides = snap.guides;
        }
        applyResize(editor, g, to, e.shiftKey);
        break;
      }
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (g?.kind === "brush" && e.pointerId !== g.pointer) return;
    gesture.current = null;
    if (g?.kind === "link") {
      const target = hitTestPath(editor.doc, editor.state.pageId, g.current)[0];
      const own = hitTestPath(editor.doc, editor.state.pageId, centreOf(editor, g.from))[0];
      if (target && target !== own && editor.doc.nodes[target]!.type === "frame") editor.setLink(g.from, { to: target, transition: editor.doc.nodes[g.from]!.link?.transition ?? "slide" });
      requestDraw();
    }
    canvasRef.current?.releasePointerCapture(e.pointerId);
    const st = editor.state;
    if (!g) return;
    if (g.kind === "pan") setCursor(spaceDown.current || st.tool === "hand" ? "grab" : "default");
    if (g.kind === "brush") {
      brushUp(editor, g, (error) => console.error(error));
      if (e.pointerType === "touch") penAt.current = null;
    }
    if (g.kind === "pen") {
      penAt.current = null;
      if (g.closing) editor.finishPen(true);
    }
    if (g.kind === "point") editor.store.breakMerge();
    if (g.kind === "marquee") editor.set({ marquee: null });
    if (g.kind === "create") {
      let r = normRect(g.start, g.current);
      const click = r.width < 3 && r.height < 3;
      if (g.tool === "text") {
        const id = editor.createShape("text", { x: g.start.x, y: g.start.y, width: click ? 10 : r.width, height: 20 }, { characters: "", textAutoResize: click ? "width-and-height" : "height" });
        editor.set({ tool: "move", selection: [id], editingTextId: id });
        return;
      }
      if (click) r = { x: g.start.x - (g.tool === "frame" ? 0 : 50), y: g.start.y - (g.tool === "frame" ? 0 : 50), width: g.tool === "frame" ? 375 : 100, height: g.tool === "frame" ? 812 : 100 };
      const id = editor.createShape(g.tool, r);
      editor.set({ tool: "move", selection: [id] });
    }
    if (g.kind === "move" && g.moved) {
      tryReparent(editor, g.items.map((i) => i.id), editor.screenToPage(local(e).x, local(e).y), g.key);
      editor.store.breakMerge();
    }
    if (g.kind === "resize" || g.kind === "reorder") editor.store.breakMerge();
    // Guides belong to the gesture that just ended.
    requestDraw();
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    const s = local(e);
    const p = editor.screenToPage(s.x, s.y);
    const st = editor.state;
    if (st.tool === "pen" || st.tool === "brush") return;
    if (st.editingPath) return pointDoubleClick(editor, p);
    const path = hitTestPath(editor.doc, st.pageId, p);
    if (!path.length) return;
    const sel = st.selection[0];
    const deepest = path.at(-1)!;
    if (editor.doc.nodes[deepest]!.type === "text" && (sel === deepest || path.indexOf(sel ?? "") >= 0 || !sel)) {
      editor.set({ selection: [deepest], editingTextId: deepest });
      return;
    }
    if (editor.doc.nodes[deepest]!.type === "vector" && st.mode === "design" && sel === deepest) return editor.editPath(deepest);
    // Step one level deeper than the current selection.
    const i = sel ? path.indexOf(sel) : -1;
    const next = path[Math.min(path.length - 1, i + 1)]!;
    editor.select([next]);
    if (editor.doc.nodes[next]!.type === "text") editor.set({ editingTextId: next });
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const s = local(e);
    if (e.ctrlKey || e.metaKey) {
      const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0025));
      editor.zoomAt(s.x, s.y, factor);
    } else {
      const k = e.deltaMode === 1 ? 16 : 1;
      editor.panBy(-(e.shiftKey ? e.deltaY : e.deltaX) * k, -(e.shiftKey ? 0 : e.deltaY) * k);
    }
  };

  useEffect(() => {
    const c = canvasRef.current!;
    c.addEventListener("wheel", onWheel, { passive: false });
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !isTyping(e)) {
        spaceDown.current = true;
        if (!gesture.current) setCursor("grab");
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        spaceDown.current = false;
        if (!gesture.current) setCursor("default");
      }
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      c.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [editor]);

  return (
    <div ref={wrapRef} className="canvas-wrap" data-testid="canvas">
      <canvas
        ref={canvasRef}
        style={{ cursor }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => { if (editor.state.tool === "brush" && !gesture.current) { penAt.current = null; requestDraw(); } editor.state.hover && !gesture.current && editor.set({ hover: null }); }}
        onDoubleClick={onDoubleClick}
        aria-label="Design canvas"
        role="application"
        tabIndex={0}
      />
      {state.editingTextId && editor.doc.nodes[state.editingTextId] && <TextEditor editor={editor} id={state.editingTextId} />}
    </div>
  );
}

function n_locked(editor: Editor, id: NodeId) {
  return editor.doc.nodes[id]?.locked;
}

export function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
}

function normRect(a: { x: number; y: number }, b: { x: number; y: number }): Rect {
  return { x: Math.round(Math.min(a.x, b.x)), y: Math.round(Math.min(a.y, b.y)), width: Math.round(Math.abs(b.x - a.x)), height: Math.round(Math.abs(b.y - a.y)) };
}
function squareFrom(a: { x: number; y: number }, b: { x: number; y: number }) {
  const d = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  return { x: a.x + Math.sign(b.x - a.x || 1) * d, y: a.y + Math.sign(b.y - a.y || 1) * d };
}

function applyResize(editor: Editor, g: Extract<Gesture, { kind: "resize" }>, p: { x: number; y: number }, keepRatio: boolean) {
  const b = g.bounds;
  let x1 = b.x,
    y1 = b.y,
    x2 = b.x + b.width,
    y2 = b.y + b.height;
  const dx = p.x - g.start.x,
    dy = p.y - g.start.y;
  if (g.handle.includes("w")) x1 += dx;
  if (g.handle.includes("e")) x2 += dx;
  if (g.handle.includes("n")) y1 += dy;
  if (g.handle.includes("s")) y2 += dy;
  let nb = { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.max(1, Math.abs(x2 - x1)), height: Math.max(1, Math.abs(y2 - y1)) };
  if (keepRatio && b.width && b.height) {
    const ratio = b.width / b.height;
    if (g.handle === "n" || g.handle === "s") nb.width = nb.height * ratio;
    else if (g.handle === "e" || g.handle === "w") nb.height = nb.width / ratio;
    else if (nb.width / nb.height > ratio) nb.height = nb.width / ratio;
    else nb.width = nb.height * ratio;
    if (g.handle.includes("w")) nb.x = b.x + b.width - nb.width;
    if (g.handle.includes("n")) nb.y = b.y + b.height - nb.height;
  }
  nb = { x: Math.round(nb.x), y: Math.round(nb.y), width: Math.round(nb.width), height: Math.round(nb.height) };
  const sx = nb.width / Math.max(1, b.width);
  const sy = nb.height / Math.max(1, b.height);
  editor.updateNodes("Resize", g.items.map((i) => i.id), (n) => {
    const it = g.items.find((i) => i.id === n.id)!;
    const px = nb.x + (it.page.x - b.x) * sx;
    const py = nb.y + (it.page.y - b.y) * sy;
    const patch: Partial<ViewportNode> = {
      x: Math.round(px - it.origin.x),
      y: Math.round(py - it.origin.y),
      width: Math.max(1, Math.round(it.node.width * sx)),
      height: Math.max(1, Math.round(it.node.height * sy)),
    };
    // From the shape as it was, so that squeezing it flat and back loses nothing.
    if (it.node.path) patch.path = scalePath(it.node.path, patch.width! / it.node.width, patch.height! / it.node.height);
    if (it.node.horizontalSizing === "hug" && sx !== 1) patch.horizontalSizing = "fixed";
    if (it.node.verticalSizing === "hug" && sy !== 1) patch.verticalSizing = "fixed";
    if (it.node.type === "text") {
      if (it.node.textAutoResize === "width-and-height" && sx !== 1) patch.textAutoResize = "height";
      if (sy !== 1 && sx === 1) patch.textAutoResize = "none";
    }
    return patch;
  }, g.key);
}

/** Drop a single moved node into the frame under the pointer, keeping its page position. */
function tryReparent(editor: Editor, ids: NodeId[], pointer: { x: number; y: number }, key: string) {
  if (ids.length !== 1) return;
  const id = ids[0]!;
  const n = editor.doc.nodes[id]!;
  let target = editor.containerAt(pointer);
  // Never into itself or its own descendants.
  let cur: string | null = target;
  while (cur) {
    if (cur === id) {
      target = n.parentId!;
      break;
    }
    cur = editor.doc.nodes[cur]?.parentId ?? null;
  }
  if (target === n.parentId || editor.doc.nodes[target]?.layout) return;
  const pb = worldBounds(editor.doc, id);
  const local = editor.toLocal(target, { x: pb.x, y: pb.y });
  editor.transact("Move into frame", [
    { op: "move", id, parentId: target },
    { op: "update", id, set: { x: Math.round(local.x), y: Math.round(local.y) } },
  ], key);
}

/** What a moved or resized selection can snap to inside a container. */
function snapContext(editor: Editor, containerId: NodeId, moving: NodeId[]) {
  const container = editor.doc.nodes[containerId]!;
  // Auto layout places its own children, so there is nothing to line up inside one.
  const targets = container.layout ? [] : container.children.filter((id) => !moving.includes(id) && editor.doc.nodes[id]!.visible).map((id) => worldBounds(editor.doc, id));
  const frame = container.type === "frame" && !container.layout ? worldBounds(editor.doc, containerId) : null;
  return [targets, { threshold: SNAP_PX / editor.state.camera.zoom, container: frame }] as const;
}

function drawGuides(ctx: CanvasRenderingContext2D, guides: Guide[], toScreen: (p: { x: number; y: number }) => { x: number; y: number }) {
  ctx.strokeStyle = GUIDE;
  ctx.lineWidth = 1;
  ctx.font = '600 11px "Segoe UI Variable", "Segoe UI", system-ui, sans-serif';
  for (const g of guides) {
    const at = (along: number, cross: number) => toScreen(g.axis === "x" ? { x: along, y: cross } : { x: cross, y: along });
    // A line guide runs across its axis; a gap runs along it.
    const a = g.kind === "line" ? at(g.at, g.from) : at(g.from, g.cross);
    const b = g.kind === "line" ? at(g.at, g.to) : at(g.to, g.cross);
    ctx.beginPath();
    ctx.moveTo(Math.round(a.x) + 0.5, Math.round(a.y) + 0.5);
    ctx.lineTo(Math.round(b.x) + 0.5, Math.round(b.y) + 0.5);
    if (g.kind === "gap") {
      const [tx, ty] = g.axis === "x" ? [0, 4] : [4, 0];
      for (const p of [a, b]) {
        ctx.moveTo(p.x - tx, p.y - ty);
        ctx.lineTo(p.x + tx, p.y + ty);
      }
    }
    ctx.stroke();
    if (g.kind !== "gap") continue;
    const text = String(Math.round(g.to - g.from));
    const w = ctx.measureText(text).width + 8;
    const x = (a.x + b.x) / 2 + (g.axis === "y" ? w / 2 + 6 : 0);
    const y = (a.y + b.y) / 2 + (g.axis === "x" ? 13 : 0);
    ctx.fillStyle = GUIDE;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - 8, w, 16, 4);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y);
    ctx.textAlign = "left";
  }
}

function drawRedlines(ctx: CanvasRenderingContext2D, a: Rect, b: Rect, toScreen: (p: { x: number; y: number }) => { x: number; y: number }) {
  ctx.strokeStyle = DEV;
  ctx.fillStyle = DEV;
  ctx.lineWidth = 1;
  const label = (v: number, x: number, y: number) => {
    const t = String(Math.round(v * 100) / 100);
    ctx.font = '600 11px "Segoe UI Variable", "Segoe UI", system-ui, sans-serif';
    const w = ctx.measureText(t).width + 8;
    ctx.fillStyle = DEV;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - 9, w, 18, 4);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(t, x, y);
    ctx.textAlign = "left";
  };
  const line = (x1: number, y1: number, x2: number, y2: number, v: number) => {
    const p = toScreen({ x: x1, y: y1 });
    const q = toScreen({ x: x2, y: y2 });
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
    label(v, (p.x + q.x) / 2, (p.y + q.y) / 2);
  };
  const inside = b.x <= a.x && b.y <= a.y && b.x + b.width >= a.x + a.width && b.y + b.height >= a.y + a.height;
  const cy = a.y + a.height / 2;
  const cx = a.x + a.width / 2;
  if (inside) {
    // Selection inside hovered container: distances to each edge.
    line(b.x, cy, a.x, cy, a.x - b.x);
    line(a.x + a.width, cy, b.x + b.width, cy, b.x + b.width - a.x - a.width);
    line(cx, b.y, cx, a.y, a.y - b.y);
    line(cx, a.y + a.height, cx, b.y + b.height, b.y + b.height - a.y - a.height);
    return;
  }
  if (b.x >= a.x + a.width) line(a.x + a.width, cy, b.x, cy, b.x - a.x - a.width);
  else if (b.x + b.width <= a.x) line(b.x + b.width, cy, a.x, cy, a.x - b.x - b.width);
  if (b.y >= a.y + a.height) line(cx, a.y + a.height, cx, b.y, b.y - a.y - a.height);
  else if (b.y + b.height <= a.y) line(cx, b.y + b.height, cx, a.y, a.y - b.y - b.height);
}

function TextEditor({ editor, id }: { editor: Editor; id: NodeId }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const key = useRef(`text-${++gestureSeq}`);
  const n = editor.doc.nodes[id]!;
  const st = editor.state;
  const m = worldMatrix(editor.doc, id);
  const p = editor.pageToScreen(m[4], m[5]);
  const z = st.camera.zoom;
  const s = n.textStyle!;
  const fill = n.fills.find((f) => f.type === "solid");
  const color = fill && fill.type === "solid" ? `rgba(${fill.color.r * 255},${fill.color.g * 255},${fill.color.b * 255},${fill.color.a})` : "#000";

  useEffect(() => {
    const t = ref.current!;
    t.focus();
    t.select();
  }, [id]);

  return (
    <textarea
      ref={ref}
      className="text-editor"
      spellCheck={false}
      value={n.characters ?? ""}
      onChange={(e) => editor.updateNodes("Edit text", [id], { characters: e.target.value }, key.current)}
      onKeyDown={(e) => {
        if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
          e.preventDefault();
          editor.set({ editingTextId: null });
        }
        // Saving and opening still belong to the app.
        if (!((e.ctrlKey || e.metaKey) && /^[so]$/i.test(e.key))) e.stopPropagation();
      }}
      onBlur={() => editor.state.editingTextId === id && editor.set({ editingTextId: null })}
      style={{
        left: p.x,
        top: p.y,
        width: n.textAutoResize === "width-and-height" ? Math.max(20, n.width * z + 24) : n.width * z,
        height: Math.max(n.height, 20) * z,
        font: fontString(n).replace(`${s.fontSize}px`, `${s.fontSize * z}px`),
        lineHeight: `${(s.lineHeight === "auto" ? s.fontSize * 1.2 : s.lineHeight) * z}px`,
        letterSpacing: `${s.letterSpacing * z}px`,
        textAlign: s.textAlign,
        textDecoration: s.underline ? `underline ${s.underline}` : undefined,
        color,
        transform: n.rotation ? `rotate(${n.rotation}deg)` : undefined,
        transformOrigin: "top left",
      }}
    />
  );
}
