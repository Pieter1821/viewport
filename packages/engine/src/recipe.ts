/**
 * A drawing written down stroke by stroke, so that it can be drawn again the same way, by a person's editor or by an
 * agent. It holds no picture: only where each brush goes, how wide it is, and its colour.
 */
import { BRUSHES, strokeOutline, taperOutline, type BrushKind } from "./brush";
import { createNode } from "./factory";
import type { NodeId, Paint } from "./model";
import type { Op } from "./ops";
import { pathPatch, type Subpath } from "./paths";

/** Colour, strength, width, places as x, y, x, y, and the brush. Without one, a round brush that narrows at both ends. */
export type RecipeStroke = [color: string, opacity: number, size: number, points: number[], brush?: BrushKind];
export interface RecipeLayer {
  name: string;
  strokes: RecipeStroke[];
}
export interface Recipe {
  format: "viewport-recipe";
  version: 1;
  name: string;
  /** Who made the original, and why it may be used. */
  credit?: string;
  width: number;
  height: number;
  background: string;
  /** In the order they are drawn. The end of each is a place to come back to. */
  layers: RecipeLayer[];
}

export const RECIPE_LIMITS = { side: 8000, layers: 60, strokes: 20_000, points: 400 } as const;
const HEX = /^#[0-9a-f]{6}$/i;
const KINDS = new Set<string>(BRUSHES.map((b) => b.kind).filter((k) => k !== "eraser"));
const within = (v: unknown, from: number, to: number): v is number => typeof v === "number" && v >= from && v <= to;

/** A recipe may come from a file somebody else wrote, so everything in it is checked. */
export function parseRecipe(value: unknown): Recipe {
  const r = value as Recipe;
  const bad = (what: string): never => {
    throw new Error(`This drawing recipe cannot be used: ${what}.`);
  };
  if (!r || typeof r !== "object" || r.format !== "viewport-recipe" || r.version !== 1) bad("it is not a Viewport recipe, version 1");
  if (typeof r.name !== "string" || !r.name || r.name.length > 120) bad("it needs a name");
  if (r.credit !== undefined && (typeof r.credit !== "string" || r.credit.length > 400)) bad("its credit is not text");
  if (!within(r.width, 1, RECIPE_LIMITS.side) || !within(r.height, 1, RECIPE_LIMITS.side)) bad(`its width and height must be from 1 to ${RECIPE_LIMITS.side}`);
  if (!HEX.test(r.background)) bad("its background is not a colour like #1a2b3c");
  if (!Array.isArray(r.layers) || !r.layers.length || r.layers.length > RECIPE_LIMITS.layers) bad(`it must have from 1 to ${RECIPE_LIMITS.layers} layers`);
  let count = 0;
  for (const layer of r.layers) {
    if (!layer || typeof layer.name !== "string" || layer.name.length > 120 || !Array.isArray(layer.strokes)) bad("a layer needs a name and strokes");
    count += layer.strokes.length;
    if (count > RECIPE_LIMITS.strokes) bad(`it has more than ${RECIPE_LIMITS.strokes} strokes`);
    layer.strokes.forEach((s, i) => {
      const where = `stroke ${i + 1} of "${layer.name}"`;
      if (!Array.isArray(s) || !HEX.test(s[0])) bad(`${where} has no colour like #1a2b3c`);
      if (!within(s[1], 0, 1)) bad(`the strength of ${where} must be from 0 to 1`);
      if (!within(s[2], 0.1, 2000)) bad(`the width of ${where} must be from 0.1 to 2000`);
      if (!Array.isArray(s[3]) || s[3].length < 2 || s[3].length % 2 || s[3].length > RECIPE_LIMITS.points * 2 || !s[3].every((v) => within(v, -20_000, 20_000))) bad(`${where} needs from 1 to ${RECIPE_LIMITS.points} places, written x, y, x, y`);
      if (s[4] !== undefined && !KINDS.has(s[4])) bad(`${where} uses a brush that does not exist`);
    });
  }
  return r;
}

export const recipeStrokes = (r: Recipe) => r.layers.reduce((n, l) => n + l.strokes.length, 0);

export const solidPaint = (hex: string): Paint => {
  const n = Number.parseInt(hex.slice(1), 16);
  return { type: "solid", color: { r: (n >> 16) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255, a: 1 } };
};

/** The screen it is drawn on, with an empty layer for every stage. */
export function recipeStart(r: Recipe, parentId: NodeId, at = { x: 0, y: 0 }): { frameId: NodeId; layerIds: NodeId[]; ops: Op[] } {
  const frame = createNode("frame", { parentId, name: r.name, ...at, width: r.width, height: r.height, fills: [solidPaint(r.background)] });
  const layers = r.layers.map((l) => createNode("frame", { parentId: frame.id, name: l.name, width: r.width, height: r.height, fills: [], clipContent: false }));
  return { frameId: frame.id, layerIds: layers.map((l) => l.id), ops: [frame, ...layers].map((node) => ({ op: "create", node })) };
}

/** What one stroke leaves. The same stroke always leaves the same mark. */
export function recipeOutline([, , size, p, brush]: RecipeStroke, seed = 1): Subpath[] {
  const points = Array.from({ length: p.length / 2 }, (_, i) => ({ x: p[i * 2]!, y: p[i * 2 + 1]! }));
  if (!brush) return taperOutline(points, size);
  return strokeOutline({ kind: brush, size, seed, zoom: 1, samples: points.map((q, i) => ({ ...q, time: i * 16, pressure: 0.6 })) });
}

/** One stroke as a layer that can be changed like any other. */
export function recipeStrokeOps(stroke: RecipeStroke, parentId: NodeId, seed = 1): Op[] {
  const subs = recipeOutline(stroke, seed);
  if (!subs.length) return [];
  const name = stroke[4] ? BRUSHES.find((b) => b.kind === stroke[4])!.label : "Stroke";
  const node = createNode("vector", { parentId, name, fills: [solidPaint(stroke[0])], strokes: [], opacity: stroke[1] });
  Object.assign(node, pathPatch(subs, node));
  // A tenth of a pixel is finer than anybody sees, and thousands of strokes stay small to keep.
  node.path = node.path!.replace(/(\.\d)\d+/g, "$1");
  return [{ op: "create", node }];
}
