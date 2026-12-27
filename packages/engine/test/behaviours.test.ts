import { describe, expect, it } from "vitest";
import { adapted, behaviourOps, buildOps, buildShowcase, buildTemplate, createDocument, DocumentStore, INSERTABLES, validateDocument, withState, type ViewportDocument } from "../src";

function place(key: string, variant: Record<string, string> = {}) {
  const store = new DocumentStore(createDocument("t"));
  const item = INSERTABLES.find((i) => i.key === key)!;
  const spec = item.spec(variant);
  spec.props.component = { key, variant, style: "clean" };
  const { id, ops } = buildOps(spec, store.doc.pageIds[0]!);
  store.transact("add", ops);
  store.transact("work", behaviourOps(store.doc, id));
  expect(validateDocument(store.doc as ViewportDocument)).toEqual([]);
  return { store, id, node: () => store.doc.nodes[id]! };
}

describe("ready-made parts", () => {
  it("moves a toggle's knob when switched", () => {
    const { store, id, node } = place("toggle", { State: "Off" });
    const knob = node().children[0]!;
    expect(node().interactions![0]).toMatchObject({ state: "On", keep: true });
    expect(withState(store.doc, id, "On").nodes[knob]!.x).toBeGreaterThan(store.doc.nodes[knob]!.x);
  });

  it("opens a dropdown that starts closed", () => {
    const { store, id, node } = place("dropdown");
    const menu = node().children[1]!;
    expect(store.doc.nodes[menu]!.visible).toBe(false);
    const open = withState(store.doc, id, "Open");
    expect(open.nodes[menu]!.visible).toBe(true);
    expect(open.nodes[id]!.height).toBeGreaterThan(node().height);
    expect(store.doc.nodes[node().children[0]!]!.interactions![0]).toMatchObject({ target: id, toggle: true });
  });

  it("opens one question at a time and pushes the next ones down", () => {
    const { store, id, node } = place("accordion");
    const third = node().children[2]!;
    expect(node().states!.map((s) => s.name)).toEqual(["Question 1", "Question 2", "Question 3"]);
    expect(withState(store.doc, id, "Question 1").nodes[third]!.y).toBeGreaterThan(store.doc.nodes[third]!.y);
  });

  it("moves the selected look between tabs", () => {
    const { store, id, node } = place("tabs");
    const [first, second] = node().children as [string, string];
    const shown = withState(store.doc, id, "Details");
    expect(shown.nodes[second]!.fills).toEqual(store.doc.nodes[first]!.fills);
    expect(shown.nodes[first]!.fills).toEqual(store.doc.nodes[second]!.fills);
  });

  it("gives the phone navbar a menu that lists the links", () => {
    const doc = buildTemplate("website");
    const screen = doc.nodes[doc.pageIds[0]!]!.children[0]!;
    const phone = adapted(doc, screen, 390);
    const bar = Object.values(phone.nodes).find((n) => n.states?.some((s) => s.name === "Open"))!;
    const panel = Object.values(phone.nodes).find((n) => n.name === "Menu panel")!;
    expect(panel.visible).toBe(false);
    expect(panel.children.length).toBeGreaterThan(2);
    expect(withState(phone, bar.id, "Open").nodes[panel.id]!.visible).toBe(true);
    expect(buildShowcase(doc)).toContain('data-state="Open"');
  });
});
