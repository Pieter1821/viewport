import { describe, expect, it } from "vitest";
import { addPoint, applyOps, buildSite, createDocument, createNode, DocumentStore, nearestOnPath, outlineOf, parsePath, pathBounds, pathPatch, removePoint, scalePath, toggleCorner, worldBounds, writePath } from "../src";

const near = (r: { x: number; y: number; width: number; height: number }, x: number, y: number, width: number, height: number) => {
  expect(r.x).toBeCloseTo(x, 1);
  expect(r.y).toBeCloseTo(y, 1);
  expect(r.width).toBeCloseTo(width, 1);
  expect(r.height).toBeCloseTo(height, 1);
};
const withVector = (path: string, width: number, height: number, more = {}) => {
  const doc = createDocument();
  const frame = createNode("frame", { parentId: doc.pageIds[0]!, width: 1440, height: 900 });
  const shape = createNode("vector", { parentId: frame.id, path, width, height, x: 20, y: 30, ...more });
  applyOps(doc, [{ op: "create", node: frame }, { op: "create", node: shape }]);
  return { doc, id: shape.id };
};

describe("drawn shapes", () => {
  it("reads every kind of path command and writes the same shape", () => {
    near(pathBounds(parsePath("M10 10h20v20h-20z")), 10, 10, 20, 20);
    near(pathBounds(parsePath("m10,10 20,0 0,20 -20,0z m40 0 l5 5")), 10, 10, 45, 20);
    // A circle from arcs, with its flags written together as icon sets do.
    near(pathBounds(parsePath("M0 50a50 50 0 01100 0a50 50 0 01-100 0z")), 0, 0, 100, 100);
    near(pathBounds(parsePath("M0 0Q50 100 100 0T200 0")), 0, -50, 200, 100);
    near(pathBounds(parsePath("M0 0C0 -40 100 -40 100 0S200 40 200 0")), 0, -30, 200, 60);
    for (const d of ["M10 10H30V30H10Z", "M0 50A50 50 0 0 1 100 50A50 50 0 0 1 0 50Z", "M0 0C0-40 100-40 100 0"]) expect(writePath(parsePath(writePath(parsePath(d))))).toBe(writePath(parsePath(d)));
  });

  it("keeps what came before broken path data, and never hangs on it", () => {
    expect(parsePath("M0 0L10 10Lx")).toHaveLength(1);
    for (const d of ["", "hello", "M", "M0", "L", "Z", "M0 0", "<script>", "M0 0L1e999 5"]) expect(() => pathBounds(parsePath(d))).not.toThrow();
  });

  it("gives a rectangle and an ellipse an outline of the same size", () => {
    near(pathBounds(outlineOf(createNode("rectangle", { parentId: null, width: 80, height: 40, cornerRadius: [10, 0, 50, 4] }))), 0, 0, 80, 40);
    near(pathBounds(outlineOf(createNode("ellipse", { parentId: null, width: 80, height: 40 }))), 0, 0, 80, 40);
  });

  it("adds a point without changing the shape, takes it away, and rounds a corner", () => {
    const curve = parsePath("M0 0C0 -40 100 -40 100 0");
    const hit = nearestOnPath(curve, { x: 50, y: -31 })!;
    expect(hit.distance).toBeCloseTo(1, 1);
    const more = addPoint(curve, hit.sub, hit.index, hit.t);
    expect(more[0]!.points).toHaveLength(3);
    near(pathBounds(more), 0, -30, 100, 30);
    expect(removePoint(more, 0, 1)[0]!.points).toHaveLength(2);
    expect(removePoint(parsePath("M0 0L10 10"), 0, 1)).toEqual([]);
    const square = parsePath("M0 0H30V30H0Z");
    const round = toggleCorner(square, 0, 1);
    expect(round[0]!.points[1]!.in).toBeDefined();
    expect(toggleCorner(round, 0, 1)[0]!.points[1]!.in).toBeUndefined();
  });

  it("stretches with its box, and undo brings the exact shape back", () => {
    const { doc, id } = withVector("M0 0L10 0L10 20Z", 10, 20);
    const store = new DocumentStore(doc);
    store.transact("Resize", [{ op: "update", id, set: { width: 30 } }]);
    expect(store.doc.nodes[id]!.path).toBe("M0 0L30 0L30 20Z");
    store.undo();
    expect(store.doc.nodes[id]!.path).toBe("M0 0L10 0L10 20Z");
    expect(scalePath("M0 0L10 0", 2, Infinity)).toBe("M0 0L10 0");
  });

  it("keeps a turned shape in place when a point moves", () => {
    const { doc, id } = withVector("M0 0L100 0L100 100Z", 100, 100, { rotation: 30 });
    const before = worldBounds(doc, id);
    const subs = parsePath(doc.nodes[id]!.path!);
    subs[0]!.points[0] = { x: 50, y: 0 };
    applyOps(doc, [{ op: "update", id, set: pathPatch(subs, doc.nodes[id]!) }]);
    const after = worldBounds(doc, id);
    expect(after.x + after.width).toBeCloseTo(before.x + before.width, 1);
    expect(after.y + after.height).toBeCloseTo(before.y + before.height, 1);
  });

  it("publishes lines, holes and shapes without a fill", () => {
    const ink = { type: "solid" as const, color: { r: 1, g: 0, b: 0, a: 1 } };
    const { doc } = withVector("M0 0L10 10", 10, 10, { fills: [], evenOdd: true, strokes: [{ paint: ink, width: 3, align: "center", round: true }] });
    const html = buildSite(doc);
    expect(html).toContain("fill:none");
    expect(html).toMatch(/stroke:#FF0000;stroke-width:3;stroke-linecap:round/);
    expect(html).toContain('fill-rule="evenodd"');
  });
});
