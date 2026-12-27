import { describe, expect, it } from "vitest";
import { createDocument, createNode, DocumentStore, estimateMeasurer, ungroupOps, worldBounds, type ViewportNode } from "../src";

function setup(frame: Partial<ViewportNode>) {
  const doc = createDocument("t");
  const store = new DocumentStore(doc, estimateMeasurer);
  const page = doc.pageIds[0]!;
  const parent = createNode("frame", { parentId: page, x: 100, y: 50, width: 300, height: 200, ...frame });
  const child = createNode("rectangle", { parentId: parent.id, x: 20, y: 30, width: 40, height: 40 });
  store.transact("add", [{ op: "create", node: parent }, { op: "create", node: child }]);
  return { store, page, parent: parent.id, child: child.id };
}

describe("ungroup", () => {
  it("keeps layers where they are and leaves a frame's look behind", () => {
    const s = setup({ cornerRadius: 12 });
    const before = worldBounds(s.store.doc, s.child);
    const out = ungroupOps(s.store.doc, s.parent)!;
    s.store.transact("Ungroup", out.ops);
    expect(out.freed).toEqual([s.child]);
    expect(worldBounds(s.store.doc, s.child)).toEqual(before);
    const [background, child] = s.store.doc.nodes[s.page]!.children.map((id) => s.store.doc.nodes[id]!);
    expect(background).toMatchObject({ type: "rectangle", x: 100, y: 50, width: 300, height: 200, cornerRadius: 12 });
    expect(background!.fills.length).toBeGreaterThan(0);
    expect(child!.id).toBe(s.child);
  });

  it("adds nothing for a plain container and carries rotation across", () => {
    const s = setup({ fills: [], rotation: 90 });
    const before = worldBounds(s.store.doc, s.child);
    s.store.transact("Ungroup", ungroupOps(s.store.doc, s.parent)!.ops);
    expect(s.store.doc.nodes[s.page]!.children).toEqual([s.child]);
    const after = worldBounds(s.store.doc, s.child);
    expect([after.x, after.y].map(Math.round)).toEqual([before.x, before.y].map(Math.round));
  });

  it("refuses when auto layout would rearrange the result", () => {
    const s = setup({});
    const outer = createNode("frame", { parentId: s.page, layout: { direction: "vertical", gap: 0, padding: { top: 0, right: 0, bottom: 0, left: 0 }, primaryAlign: "start", counterAlign: "start" } });
    s.store.transact("wrap", [{ op: "create", node: outer }, { op: "move", id: s.parent, parentId: outer.id }]);
    expect(ungroupOps(s.store.doc, s.parent)).toBeNull();
  });
});
