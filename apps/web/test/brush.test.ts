import { describe, expect, it } from "vitest";
import { BRUSHES, eraseOutline as erase, mirrorOutline as mirrored, parsePath, pathBounds, strokeOutline, type BrushKind, type BrushSample as Sample, type Subpath } from "@viewport/engine";
import { combinePaths } from "@viewport/engine/combine";

const line = (n: number, step = 6): Sample[] => Array.from({ length: n }, (_, i) => ({ x: 100 + i * step, y: 200 + Math.sin(i / 6) * 20, time: i * 16 }));
const draw = (kind: BrushKind, samples: Sample[], size = 40) => strokeOutline({ kind, size, samples, seed: 3, zoom: 1 });
const area = (s: Subpath) => s.points.reduce((n, p, i) => n + p.x * s.points[(i + 1) % s.points.length]!.y - s.points[(i + 1) % s.points.length]!.x * p.y, 0) / 2;
const subtract = (shapes: { path: string; evenOdd: boolean }[]) => parsePath(combinePaths(shapes, "subtract"));

describe("drawing by hand", () => {
  it("leaves closed shapes around the line with every brush", () => {
    for (const { kind } of BRUSHES) {
      const subs = draw(kind, line(50));
      expect(subs.length, kind).toBeGreaterThan(0);
      expect(subs.every((s) => s.closed && s.points.every((p) => Number.isFinite(p.x + p.y))), kind).toBe(true);
      const b = pathBounds(subs);
      expect(b.x, kind).toBeGreaterThan(100 - 45);
      expect(b.x + b.width, kind).toBeLessThan(394 + 45);
      expect(b.width, kind).toBeGreaterThan(240);
    }
  });
  it("leaves a mark for a single press, except when filling", () => {
    for (const { kind } of BRUSHES) {
      const subs = draw(kind, [{ x: 50, y: 50, time: 0 }]);
      if (kind === "fill") expect(subs).toEqual([]);
      else expect(pathBounds(subs).height, kind).toBeGreaterThan(10);
    }
  });
  it("draws thicker with more pressure", () => {
    const pressed = (pressure: number) => Math.abs(area(draw("ink", line(40).map((p) => ({ ...p, pressure })))[0]!));
    expect(pressed(1)).toBeGreaterThan(pressed(0.2) * 1.5);
  });
  it("keeps the grains where they are while the stroke grows", () => {
    for (const kind of ["chalk", "spray"] as const) {
      const [some, more] = [draw(kind, line(30)), draw(kind, line(45))];
      expect(more.slice(0, 60), kind).toEqual(some.slice(0, 60));
    }
  });
  it("mirrors around the middle, with every copy the same way round", () => {
    const one = draw("fill", [{ x: 10, y: -50, time: 0 }, { x: 40, y: -50, time: 1 }, { x: 40, y: -90, time: 2 }, { x: 10, y: -90, time: 3 }]);
    const six = mirrored(one, 6, { x: 0, y: 0 });
    expect(six).toHaveLength(6);
    expect(new Set(six.map((s) => Math.sign(area(s)))).size).toBe(1);
    const b = pathBounds(six);
    expect(b.x + b.width / 2).toBeCloseTo(0, 1);
    expect(pathBounds(mirrored(one, 2, { x: 0, y: 0 })).x).toBeCloseTo(-pathBounds(one).x - pathBounds(one).width, 3);
  });
  it("rubs out only what it touches", () => {
    const square = parsePath("M0 0L100 0L100 100L0 100Z");
    const across = draw("eraser", [{ x: 50, y: -40, time: 0 }, { x: 50, y: 140, time: 1 }], 20);
    expect(erase(square, false, draw("eraser", [{ x: 300, y: 300, time: 0 }]), subtract)).toBeNull();
    const halves = erase(square, false, across, subtract)!;
    expect(halves).toHaveLength(2);
    expect(halves.reduce((n, s) => n + Math.abs(area(s)), 0)).toBeCloseTo(8000, -2);
    // A hole stays a hole, drawn either way round, and can be rubbed out a second time.
    const ring = parsePath("M0 0L100 0L100 100L0 100ZM20 20L80 20L80 80L20 80Z");
    const cut = erase(ring, true, across, subtract)!;
    expect(Math.abs(cut.reduce((n, s) => n + area(s), 0))).toBeCloseTo(10000 - 3600 - 2 * 20 * 20, -2);
    const again = erase(cut, false, draw("eraser", [{ x: -40, y: 50, time: 0 }, { x: 140, y: 50, time: 1 }], 20), subtract)!;
    expect(Math.abs(again.reduce((n, s) => n + area(s), 0))).toBeCloseTo(10000 - 3600 - 4 * 20 * 20, -2);
    expect(erase(square, false, parsePath("M-10 -10L110 -10L110 110L-10 110Z"), subtract)).toEqual([]);
  });
});
