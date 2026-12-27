import { describe, expect, it } from "vitest";
import { copyOf, copyOps, createDocument, createNode, detachOps, DocumentStore, resetOps, type NodeId } from "../src";

function setup() {
  const store = new DocumentStore(createDocument("t"));
  const page = store.doc.pageIds[0]!;
  const card = createNode("frame", { parentId: page, name: "Card", width: 300, height: 200, reusable: true });
  const title = createNode("rectangle", { parentId: card.id, name: "Title", x: 10, y: 10, width: 100, height: 20 });
  store.transact("Make", [{ op: "create", node: card }, { op: "create", node: title }]);
  const copy = copyOps(store.doc, card.id, page, { x: 400, y: 0 })!;
  store.transact("Place", copy.ops);
  const node = (id: NodeId) => store.doc.nodes[id]!;
  const copyTitle = () => node(node(copy.id).children[0]!);
  return { store, card: card.id, title: title.id, copy: copy.id, node, copyTitle };
}

describe("reusable components", () => {
  it("changes to the original reach the copy, and one undo takes both back", () => {
    const { store, title, copy, node, copyTitle } = setup();
    store.transact("Edit", [{ op: "update", id: title, set: { width: 250 } }]);
    expect(copyTitle().width).toBe(250);
    expect(node(copy).x).toBe(400);
    store.undo();
    expect([node(title).width, copyTitle().width]).toEqual([100, 100]);
    store.redo();
    expect(copyTitle().width).toBe(250);
  });

  it("what was changed on the copy stays, until reset", () => {
    const { store, title, copy, copyTitle } = setup();
    store.transact("Mine", [{ op: "update", id: copyTitle().id, set: { width: 40 } }]);
    store.transact("Edit", [{ op: "update", id: title, set: { width: 250, height: 30 } }]);
    expect([copyTitle().width, copyTitle().height]).toEqual([40, 30]);
    store.transact("Reset", resetOps(store.doc, copy));
    expect(copyTitle().width).toBe(250);
  });

  it("follows layers added to and removed from the original", () => {
    const { store, card, title, copy, node } = setup();
    const extra = createNode("ellipse", { parentId: card, name: "Dot", width: 10, height: 10 });
    store.transact("Add", [{ op: "create", node: extra }]);
    expect(node(copy).children.map((c) => node(c).name)).toEqual(["Title", "Dot"]);
    store.transact("Remove", [{ op: "delete", id: title }]);
    expect(node(copy).children.map((c) => node(c).name)).toEqual(["Dot"]);
  });

  it("stops following once detached, and cannot go inside itself", () => {
    const { store, card, title, copy, copyTitle } = setup();
    expect(copyOps(store.doc, card, card, { x: 0, y: 0 })).toBeNull();
    store.transact("Detach", detachOps(store.doc, copy));
    expect(copyOf(store.doc, copy)).toBeNull();
    store.transact("Edit", [{ op: "update", id: title, set: { width: 250 } }]);
    expect(copyTitle().width).toBe(100);
  });
});
