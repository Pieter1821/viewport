import { writePath, type Point } from "@viewport/engine";
import type { Sample, Stroke } from "../editor/brush";
import type { Editor } from "../editor/editor";

/** A stroke being made on the canvas. */
export interface BrushGesture {
  kind: "brush";
  pointer: number;
  stroke: Stroke;
  /** What mirrored strokes go around. */
  middle: Point;
}

const sample = (e: PointerEvent, p: Point): Sample => ({ x: p.x, y: p.y, time: e.timeStamp, ...(e.pointerType === "pen" && e.pressure > 0 && { pressure: e.pressure }) });

export function brushDown(editor: Editor, e: PointerEvent, p: Point): BrushGesture {
  const { brush, camera } = editor.state;
  return { kind: "brush", pointer: e.pointerId, middle: editor.mirrorMiddle(p), stroke: { kind: brush.kind, size: brush.sizes[brush.kind], samples: [sample(e, p)], seed: Math.floor(Math.random() * 1e9), zoom: camera.zoom } };
}

/** `toPage` turns an event into a place on the page. A browser may gather several moves into one event. */
export function brushDrag(g: BrushGesture, e: PointerEvent, toPage: (e: PointerEvent) => Point) {
  const { samples } = g.stroke;
  if (e.shiftKey) {
    // A straight line from where it started.
    const [a, b] = [samples[0]!, toPage(e)];
    g.stroke.samples = Array.from({ length: 33 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / 32, y: a.y + ((b.y - a.y) * i) / 32, time: a.time + i * 16, pressure: 0.6 }));
    return;
  }
  const all = e.getCoalescedEvents?.() ?? [];
  for (const one of all.length ? all : [e]) samples.push(sample(one, toPage(one)));
}

export function brushUp(editor: Editor, g: BrushGesture, onError: (e: unknown) => void) {
  if (g.stroke.kind === "eraser") void editor.eraseStroke(g.stroke, g.middle).catch(onError);
  else editor.addStroke(g.stroke, g.middle);
}

/** The stroke so far, the lines it is mirrored in, and a ring the size of the brush. */
export function drawBrush(ctx: CanvasRenderingContext2D, editor: Editor, g: BrushGesture | null, at: Point | null) {
  const { brush, camera } = editor.state;
  ctx.save();
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);
  const middle = g?.middle ?? (at && brush.mirror > 1 ? editor.mirrorMiddle(at) : null);
  if (middle && brush.mirror > 1) {
    ctx.beginPath();
    for (let i = 0; i < brush.mirror; i++) {
      const turn = -Math.PI / 2 + (i * 2 * Math.PI) / brush.mirror;
      ctx.moveTo(middle.x, middle.y);
      ctx.lineTo(middle.x + Math.cos(turn) * 4000, middle.y + Math.sin(turn) * 4000);
    }
    ctx.strokeStyle = "rgba(255, 61, 138, 0.45)";
    ctx.lineWidth = 1 / camera.zoom;
    ctx.setLineDash([6 / camera.zoom, 6 / camera.zoom]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (g) {
    const erasing = g.stroke.kind === "eraser";
    ctx.globalAlpha = erasing ? 0.45 : brush.opacities[g.stroke.kind];
    ctx.fillStyle = erasing ? "#FF3D8A" : brush.color;
    ctx.fill(new Path2D(writePath(editor.strokeShape(g.stroke, g.middle))));
    ctx.globalAlpha = 1;
  }
  if (at && brush.kind !== "fill") {
    // Dark and light, so that it shows on any colour.
    for (const [color, extra] of [["rgba(0,0,0,0.6)", 0], ["rgba(255,255,255,0.9)", 1]] as const) {
      ctx.beginPath();
      ctx.arc(at.x, at.y, brush.sizes[brush.kind] / 2 + extra / camera.zoom, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1 / camera.zoom;
      ctx.stroke();
    }
  }
  ctx.restore();
}
