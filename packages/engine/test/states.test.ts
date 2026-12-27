import { describe, expect, it } from "vitest";
import { buildPrototype, buildReviewPage, buildTemplate, copyLayers, DocumentStore, interactiveNodes, pasteOps, stateOps, validateDocument, withState, type ViewportDocument } from "../src";

function login() {
  const doc = buildTemplate("website");
  const store = new DocumentStore(doc);
  const button = Object.values(doc.nodes).find((n) => n.name === "Button")!;
  const label = button.children[0]!;
  store.transact("state", [{ op: "update", id: button.id, set: { states: [{ name: "Loading", changes: {} }], interactions: [{ trigger: "click", target: button.id, state: "Loading" }] } }]);
  store.transact("edit", stateOps(store.doc, button.id, "Loading", [{ op: "update", id: label, set: { characters: "Please wait" } }]));
  return { store, button: button.id, label };
}

describe("element states", () => {
  it("keeps the default and records only what the state changes", () => {
    const { store, button, label } = login();
    const before = store.doc.nodes[label]!.characters;
    expect(before).not.toBe("Please wait");
    expect(store.doc.nodes[button]!.states![0]!.changes).toEqual({ [label]: { characters: "Please wait" } });
    expect(withState(store.doc, button, "Loading").nodes[label]!.characters).toBe("Please wait");
    expect(store.doc.nodes[label]!.characters).toBe(before);

    // Setting the value back removes the change.
    store.transact("back", stateOps(store.doc, button, "Loading", [{ op: "update", id: label, set: { characters: before } }]));
    expect(store.doc.nodes[button]!.states![0]!.changes).toEqual({});
    expect(validateDocument(store.doc as ViewportDocument)).toEqual([]);
  });

  it("gives a pasted copy its own states and actions", () => {
    const { store, button } = login();
    const pasted = pasteOps(store.doc, copyLayers(store.doc, [button]), store.doc.nodes[button]!.parentId!);
    store.transact("paste", pasted.ops);
    const copy = store.doc.nodes[pasted.ids[0]!]!;
    expect(copy.interactions![0]!.target).toBe(copy.id);
    expect(Object.keys(copy.states![0]!.changes)).toEqual([copy.children[0]]);
    expect(interactiveNodes(store.doc, store.doc.pageIds[0]!)).toHaveLength(2);
  });

  it("works in the prototype, and shows only the default in a client review", () => {
    const { store } = login();
    const doc = store.doc as ViewportDocument;
    const page = buildPrototype(doc);
    expect(page).toContain('data-state="Loading"');
    expect(page).toContain("data-click");
    expect(buildReviewPage(doc)).toContain(".state.off{opacity:0;visibility:hidden");
  });
});
