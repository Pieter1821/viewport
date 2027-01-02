import { FillRule, PathBoolean, PathBooleanOperation, pathFromPathData, pathToPathData } from "path-bool";
import type { Combination } from "./editor";

const HOW: Record<Combination, PathBooleanOperation> = {
  union: PathBooleanOperation.Union,
  subtract: PathBooleanOperation.Difference,
  intersect: PathBooleanOperation.Intersection,
  exclude: PathBooleanOperation.Exclusion,
};

/** Combine outlines, the lowest first. Loaded only when somebody does this. */
export function combinePaths(shapes: { path: string; evenOdd: boolean }[], how: Combination): string {
  const [first, ...rest] = shapes.map((s) => ({ path: pathFromPathData(s.path), fillRule: s.evenOdd ? FillRule.EvenOdd : FillRule.NonZero }));
  let result = first!;
  for (const next of rest) result = { path: new PathBoolean([result, next]).get(HOW[how]).flat(), fillRule: FillRule.EvenOdd };
  return pathToPathData(result.path);
}
