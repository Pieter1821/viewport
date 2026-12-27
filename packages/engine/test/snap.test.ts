import { describe, expect, it } from "vitest";
import { snapRect, type Rect } from "../src";

const rect = (x: number, y: number, width = 100, height = 50): Rect => ({ x, y, width, height });
const gaps = (r: ReturnType<typeof snapRect>) => r.guides.filter((g) => g.kind === "gap");

describe("snapping", () => {
  it("lines up a near edge and draws a guide across both", () => {
    const r = snapRect(rect(203, 300), [rect(200, 0)], { threshold: 6 });
    expect([r.dx, r.dy]).toEqual([-3, 0]);
    expect(r.guides).toContainEqual({ kind: "line", axis: "x", at: 200, from: 0, to: 350 });
  });

  it("leaves it alone when nothing is close", () => {
    expect(snapRect(rect(420, 300), [rect(0, 0)], { threshold: 6 })).toEqual({ dx: 0, dy: 0, guides: [] });
  });

  it("centres inside the containing frame", () => {
    const r = snapRect(rect(148, 122), [], { threshold: 6, container: rect(0, 0, 400, 300) });
    expect([r.dx, r.dy]).toEqual([2, 3]);
  });

  it("centres between two neighbours and shows both gaps", () => {
    const r = snapRect(rect(152, 0), [rect(0, 0), rect(310, 0)], { threshold: 6 });
    expect(r.dx).toBe(3);
    expect(gaps(r).map((g) => g.kind === "gap" && g.to - g.from)).toEqual([55, 55]);
  });

  it("repeats a gap that is already there", () => {
    const r = snapRect(rect(243, 0), [rect(0, 0), rect(120, 0)], { threshold: 6 });
    expect(r.dx).toBe(-3); // 240 = 220 + the same 20px gap
    expect(gaps(r)).toHaveLength(2);
  });

  it("snaps only the dragged edge when resizing", () => {
    const r = snapRect(rect(0, 100, 197, 50), [rect(200, 0)], { threshold: 6, edges: { x: "end" } });
    expect([r.dx, r.dy]).toEqual([3, 0]);
    expect(r.guides).toHaveLength(1);
  });
});
