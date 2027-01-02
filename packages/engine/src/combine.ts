/** Adding shapes together and cutting them from one another. Kept apart from the rest, as it is large and seldom needed. */
import { FillRule, PathBoolean, PathBooleanOperation, pathFromPathData, pathToPathData } from "path-bool";
import { eraseOutline, type BrushStroke } from "./brush";
import { invert, worldBounds, worldMatrix } from "./geometry";
import { copyOf } from "./instances";
import type { NodeId, ViewportDocument } from "./model";
import { subtreeIds, type Op } from "./ops";
import { nearestOnPath, parsePath, pathBounds, pathPatch, transformPath, type Subpath } from "./paths";

const HOW = {
  union: PathBooleanOperation.Union,
  subtract: PathBooleanOperation.Difference,
  intersect: PathBooleanOperation.Intersection,
  exclude: PathBooleanOperation.Exclusion,
};
export type Combination = keyof typeof HOW;

/** Combine outlines, the lowest first. */
export function combinePaths(shapes: { path: string; evenOdd: boolean }[], how: Combination): string {
  const [first, ...rest] = shapes.map((s) => ({ path: pathFromPathData(s.path), fillRule: s.evenOdd ? FillRule.EvenOdd : FillRule.NonZero }));
  let result = first!;
  for (const next of rest) result = { path: new PathBoolean([result, next]).get(HOW[how]).flat(), fillRule: FillRule.EvenOdd };
  return pathToPathData(result.path);
}

/** Rub out the parts of drawn shapes inside `root` that the stroke passes over. `rubber` is its outline on the page. */
export function eraseOps(doc: Readonly<ViewportDocument>, root: NodeId, stroke: BrushStroke, rubber: Subpath[]): Op[] {
  const b = pathBounds(rubber);
  const ops: Op[] = [];
  const shut = (id: NodeId) => {
    for (let n = doc.nodes[id]; n?.parentId; n = doc.nodes[n.parentId]) if (!n.visible || n.locked) return true;
    return false;
  };
  for (const id of subtreeIds(doc as ViewportDocument, root)) {
    const n = doc.nodes[id]!;
    if (n.type !== "vector" || !n.path || copyOf(doc, id) || shut(id)) continue;
    const w = worldBounds(doc, id);
    if (w.x > b.x + b.width || w.x + w.width < b.x || w.y > b.y + b.height || w.y + w.height < b.y) continue;
    const subs = parsePath(n.path);
    // A line without a filling has nothing to cut a piece from: it goes as a whole when it is rubbed over.
    if (!n.fills.length) {
      const near = stroke.samples.some((p) => (nearestOnPath(transformPath(subs, worldMatrix(doc, id)), p)?.distance ?? Infinity) < stroke.size / 2);
      if (near) ops.push({ op: "delete", id });
      continue;
    }
    const left = eraseOutline(subs, !!n.evenOdd, transformPath(rubber, invert(worldMatrix(doc, id))), (shapes) => parsePath(combinePaths(shapes, "subtract")));
    if (left) ops.push(left.length ? { op: "update", id, set: { ...pathPatch(left, n), evenOdd: undefined } } : { op: "delete", id });
  }
  return ops;
}
