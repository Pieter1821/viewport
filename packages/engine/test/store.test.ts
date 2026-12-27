import { describe, expect, test } from "vitest";
import { createDocument, createNode, DocumentStore, OpError, serializeDocument, validateDocument, type Op } from "../src";

function setup() {
  const doc = createDocument("Test");
  const store = new DocumentStore(doc);
  const page = doc.pageIds[0]!;
  return { store, page };
}

describe("transactions", () => {
  test("create, update, move, delete and full undo/redo", () => {
    const { store, page } = setup();
    const before = serializeDocument(store.doc as never);
    const frame = createNode("frame", { parentId: page, name: "F", x: 10, y: 10, width: 200, height: 200 });
    const rect = createNode("rectangle", { parentId: frame.id, name: "R", x: 5, y: 5 });
    store.transact("Add", [{ op: "create", node: frame }, { op: "create", node: rect }]);
    expect(store.doc.nodes[frame.id]!.children).toEqual([rect.id]);

    store.transact("Move rect", [{ op: "update", id: rect.id, set: { x: 50 } }]);
    store.transact("Reparent", [{ op: "move", id: rect.id, parentId: page }]);
    expect(store.doc.nodes[rect.id]!.parentId).toBe(page);
    store.transact("Delete frame", [{ op: "delete", id: frame.id }]);
    expect(store.doc.nodes[frame.id]).toBeUndefined();
    expect(validateDocument(store.doc as never)).toEqual([]);

    while (store.undo());
    expect(serializeDocument(store.doc as never).replace(/"updatedAt": "[^"]+"/, "")).toBe(before.replace(/"updatedAt": "[^"]+"/, ""));
    while (store.redo());
    expect(store.doc.nodes[frame.id]).toBeUndefined();
    expect(store.doc.nodes[rect.id]!.x).toBe(50);
  });

  test("deleting a subtree and undoing restores children in order", () => {
    const { store, page } = setup();
    const frame = createNode("frame", { parentId: page });
    const kids = [0, 1, 2].map((i) => createNode("rectangle", { parentId: frame.id, name: `K${i}` }));
    store.transact("Add", [{ op: "create", node: frame }, ...kids.map((node) => ({ op: "create" as const, node }))]);
    store.transact("Delete", [{ op: "delete", id: frame.id }]);
    store.undo();
    expect(store.doc.nodes[frame.id]!.children).toEqual(kids.map((k) => k.id));
    expect(validateDocument(store.doc as never)).toEqual([]);
  });

  test("a failing op rolls back the whole transaction", () => {
    const { store, page } = setup();
    const rect = createNode("rectangle", { parentId: page });
    const snapshot = serializeDocument(store.doc as never);
    const bad: Op[] = [
      { op: "create", node: rect },
      { op: "update", id: rect.id, set: { opacity: 3 } },
    ];
    expect(() => store.transact("Bad", bad)).toThrow(OpError);
    expect(serializeDocument(store.doc as never)).toBe(snapshot);
    expect(store.canUndo).toBe(false);
  });

  test("rejects structural edits through update and cycles through move", () => {
    const { store, page } = setup();
    const a = createNode("frame", { parentId: page });
    const b = createNode("frame", { parentId: a.id });
    store.transact("Add", [{ op: "create", node: a }, { op: "create", node: b }]);
    expect(() => store.transact("x", [{ op: "update", id: a.id, set: { parentId: b.id } as never }])).toThrow(/move/);
    expect(() => store.transact("x", [{ op: "move", id: a.id, parentId: b.id }])).toThrow(/itself or its descendants/);
    expect(() => store.transact("x", [{ op: "create", node: createNode("rectangle", { parentId: createNode("text", { parentId: page }).id }) }])).toThrow();
  });

  test("leaf nodes cannot receive children and the last page cannot be deleted", () => {
    const { store, page } = setup();
    const rect = createNode("rectangle", { parentId: page });
    store.transact("Add", [{ op: "create", node: rect }]);
    expect(() => store.transact("x", [{ op: "create", node: createNode("rectangle", { parentId: rect.id }) }])).toThrow(/cannot contain/);
    expect(() => store.transact("x", [{ op: "delete", id: page }])).toThrow(/at least one page/);
  });

  test("merge key turns a drag into one undo step", () => {
    const { store, page } = setup();
    const rect = createNode("rectangle", { parentId: page, x: 0 });
    store.transact("Add", [{ op: "create", node: rect }]);
    for (let x = 1; x <= 20; x++) store.transact("Move", [{ op: "update", id: rect.id, set: { x } }], { mergeKey: "drag-1" });
    expect(store.doc.nodes[rect.id]!.x).toBe(20);
    store.undo();
    expect(store.doc.nodes[rect.id]!.x).toBe(0);
    store.undo();
    expect(store.doc.nodes[rect.id]).toBeUndefined();
  });

  test("preview does not touch the live document", () => {
    const { store, page } = setup();
    const rect = createNode("rectangle", { parentId: page });
    const p = store.preview([{ op: "create", node: rect }]);
    expect(p.ok).toBe(true);
    expect(store.doc.nodes[rect.id]).toBeUndefined();
    const bad = store.preview([{ op: "delete", id: "missing" }]);
    expect(bad.ok).toBe(false);
  });

  test("subscribers are told what changed", () => {
    const { store, page } = setup();
    const seen: string[][] = [];
    store.subscribe((e) => seen.push([...e.nodeIds]));
    const rect = createNode("rectangle", { parentId: page });
    store.transact("Add", [{ op: "create", node: rect }]);
    expect(seen[0]).toContain(rect.id);
  });

  test("random edit sequences always undo back to the original", () => {
    let seed = 42;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let run = 0; run < 20; run++) {
      const { store, page } = setup();
      const original = serializeDocument(store.doc as never).replace(/"updatedAt": "[^"]+"/, "");
      const ids: string[] = [];
      for (let step = 0; step < 40; step++) {
        const r = rnd();
        try {
          if (r < 0.4 || ids.length === 0) {
            const containers = [page, ...ids.filter((id) => store.doc.nodes[id]?.type === "frame")];
            const parent = containers[Math.floor(rnd() * containers.length)]!;
            const node = createNode(rnd() < 0.5 ? "frame" : "rectangle", { parentId: parent, x: rnd() * 100 });
            store.transact("c", [{ op: "create", node }]);
            ids.push(node.id);
          } else {
            const live = ids.filter((id) => store.doc.nodes[id]);
            if (!live.length) continue;
            const id = live[Math.floor(rnd() * live.length)]!;
            if (r < 0.65) store.transact("u", [{ op: "update", id, set: { x: rnd() * 500, opacity: rnd() } }]);
            else if (r < 0.85) store.transact("m", [{ op: "move", id, parentId: page, index: 0 }]);
            else store.transact("d", [{ op: "delete", id }]);
          }
        } catch (e) {
          if (!(e instanceof OpError)) throw e;
        }
        expect(validateDocument(store.doc as never)).toEqual([]);
      }
      while (store.undo());
      expect(serializeDocument(store.doc as never).replace(/"updatedAt": "[^"]+"/, "")).toBe(original);
    }
  });
});
