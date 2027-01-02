/** A drawing begun on the homepage, on its way to the editor in the same tab. */
import { createNode, parsePath, pathPatch, transformPath, type NodeId, type Op, type Paint } from "@viewport/engine";

export interface SketchStroke {
  name: string;
  color: string;
  path: string;
}
/** Places are counted from the middle of the top edge. */
export interface Sketch {
  width: number;
  height: number;
  color: string;
  strokes: SketchStroke[];
}

const KEY = "viewport.sketch";
/** False when it could not be kept: the browser may refuse, or the drawing may be too large. */
export function keepSketch(sketch: Sketch): boolean {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(sketch));
    return true;
  } catch {
    return false;
  }
}
/** Read once, so that a reload does not bring it back. */
export function takeSketch(): Sketch | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Sketch | null;
    sessionStorage.removeItem(KEY);
    return kept && kept.width > 0 && kept.height > 0 && Array.isArray(kept.strokes) ? kept : null;
  } catch {
    return null;
  }
}

const solid = (hex: string): Paint => {
  const full = hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join("")}` : hex;
  const n = Number.parseInt(full.slice(1), 16) || 0;
  return { type: "solid", color: { r: (n >> 16) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255, a: 1 } };
};
/** A screen with every stroke as a layer that can be changed. */
export function sketchOps({ width, height, color, strokes }: Sketch, pageId: NodeId): Op[] {
  const frame = createNode("frame", { parentId: pageId, name: "Drawing", x: 0, y: 0, width, height, fills: [solid(color)] });
  return [
    { op: "create", node: frame },
    ...strokes.flatMap((s): Op[] => {
      const subs = transformPath(parsePath(String(s.path)), [1, 0, 0, 1, width / 2, 0]);
      if (!subs.length) return [];
      const node = createNode("vector", { parentId: frame.id, name: s.name.charAt(0).toUpperCase() + s.name.slice(1), fills: [solid(s.color)], strokes: [] });
      return [{ op: "create", node: Object.assign(node, pathPatch(subs, node)) }];
    }),
  ];
}
