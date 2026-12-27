import type { Point } from "./geometry";
import type { Tilt, ViewportNode } from "./model";

/**
 * 3D tilt and perspective. The maths matches CSS
 * `perspective(d) rotateX(x) rotateY(y)` about the layer's centre, so the
 * canvas and a published page show the same thing.
 */

export const FLAT: Tilt = { x: 0, y: 0, perspective: 1200 };

export const isTilted = (n: ViewportNode) => !!n.tilt && (n.tilt.x !== 0 || n.tilt.y !== 0);

/** Where a point of a w × h layer appears once it is tilted, in the layer's own coordinates. */
export function project(tilt: Tilt, width: number, height: number, p: Point): Point {
  const a = (tilt.x * Math.PI) / 180;
  const b = (tilt.y * Math.PI) / 180;
  const x = p.x - width / 2;
  const y = p.y - height / 2;
  const turnedX = x * Math.cos(b);
  const turnedZ = -x * Math.sin(b);
  const tippedY = y * Math.cos(a) - turnedZ * Math.sin(a);
  const tippedZ = y * Math.sin(a) + turnedZ * Math.cos(a);
  // Nearer things look bigger; never let a point pass through the viewer.
  const f = tilt.perspective / Math.max(tilt.perspective * 0.1, tilt.perspective - tippedZ);
  return { x: width / 2 + turnedX * f, y: height / 2 + tippedY * f };
}

const round = (v: number) => Math.round(v * 100) / 100;
/** The CSS transform for a tilt. `depth` is the perspective as a CSS length. */
export const tiltTransform = (tilt: Tilt, depth = `${round(tilt.perspective)}px`) => `perspective(${depth}) rotateX(${round(tilt.x)}deg) rotateY(${round(tilt.y)}deg)`;
