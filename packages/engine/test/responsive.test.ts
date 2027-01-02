import { describe, expect, it } from "vitest";
import { adapted, buildShowcase, buildTemplate, copyLayers, createDocument, createNode, DocumentStore, pasteOps, validateDocument, versionOps, worldBounds, type ViewportDocument, type ViewportNode } from "../src";

const site = () => buildTemplate("website");
const screen = (doc: ViewportDocument) => doc.nodes[doc.nodes[doc.pageIds[0]!]!.children[0]!]!;
const visible = (doc: ViewportDocument, id: string): ViewportNode[] => {
  const n = doc.nodes[id]!;
  return n.visible ? [n, ...n.children.flatMap((c) => visible(doc, c))] : [];
};

describe("responsive layouts", () => {
  it("keeps headings modest on a phone", () => {
    const doc = site();
    const sizes = visible(adapted(doc, screen(doc).id, 390), screen(doc).id).map((n) => n.textStyle?.fontSize ?? 0);
    expect(Math.max(...sizes)).toBeGreaterThanOrEqual(28);
  });

  it("fits a whole website onto a phone: nothing sticks out of the screen", () => {
    const doc = site();
    const phone = adapted(doc, screen(doc).id, 390);
    const root = worldBounds(phone, screen(doc).id);
    expect(root.width).toBe(390);
    for (const n of visible(phone, screen(doc).id)) {
      const b = worldBounds(phone, n.id);
      expect(b.x + b.width, `${n.name} is too wide`).toBeLessThanOrEqual(root.x + 391);
    }
    expect(validateDocument(phone)).toEqual([]);
  });

  it("folds the navbar links into a menu and shrinks big headings", () => {
    const doc = site();
    const shown = visible(adapted(doc, screen(doc).id, 390), screen(doc).id);
    expect(shown.map((n) => n.name)).toContain("Menu icon");
    expect(shown.map((n) => n.name)).not.toContain("Links");
    expect(Math.max(...shown.map((n) => n.textStyle?.fontSize ?? 0))).toBeLessThanOrEqual(40);
    expect(screen(doc).width).toBeGreaterThan(1000);
  });

  it("gives published pages phone and tablet layouts, preferring a version you made", () => {
    const doc = site();
    const html = buildShowcase(doc);
    expect(html).toContain('class="flow bp-phone"');
    expect(html).toContain('class="flow bp-tablet"');
    expect(html).toContain("@media (max-width:600px)");

    const store = new DocumentStore(doc);
    const version = versionOps(store.doc, screen(doc).id, "phone", { x: 2000, y: 0 });
    store.transact("Phone version", version.ops);
    const node = store.doc.nodes[version.id]!;
    expect([node.width, node.breakpointOf, node.name]).toEqual([390, screen(doc).id, "Website (phone)"]);
    // The hand-editable version is not published as a second page.
    expect(buildShowcase(store.doc as ViewportDocument).match(/class="scene"/g)).toHaveLength(html.match(/class="scene"/g)!.length);
  });

  it("copies layers into another document", () => {
    const from = site();
    const clip = copyLayers(from, [screen(from).id]);
    const to = new DocumentStore(createDocument("other"));
    const pasted = pasteOps(to.doc, clip, to.doc.pageIds[0]!, 10, 20);
    to.transact("Paste", pasted.ops);
    expect(to.doc.nodes[pasted.ids[0]!]!.name).toBe(screen(from).name);
    expect(validateDocument(to.doc as ViewportDocument)).toEqual([]);
  });

  /** A row 640 wide on a screen that becomes 390. */
  const rowOn = (height: number, kids: Partial<ViewportNode>[]) => {
    const flat = { padding: { top: 0, right: 0, bottom: 0, left: 0 }, primaryAlign: "start" as const, counterAlign: "center" as const };
    const doc = createDocument("Row");
    const page = createNode("frame", { parentId: doc.pageIds[0]!, width: 640, height: 400, layout: { ...flat, direction: "vertical", gap: 0 } });
    const row = createNode("frame", { parentId: page.id, width: 640, height, layout: { ...flat, direction: "horizontal", gap: 0 } });
    const store = new DocumentStore(doc);
    store.transact("Row", [page, row, ...kids.map((k) => createNode("frame", { height: 44, ...k, parentId: row.id }))].map((node) => ({ op: "create", node })));
    const phone = adapted(store.doc, page.id, 390);
    return { row: phone.nodes[row.id]!, kids: phone.nodes[row.id]!.children.map((id) => phone.nodes[id]!) };
  };

  it("keeps the days of a week side by side", () => {
    const { row, kids } = rowOn(44, Array.from({ length: 7 }, () => ({ horizontalSizing: "fill" as const, width: 91 })));
    expect(row.layout!.direction).toBe("horizontal");
    expect(new Set(kids.map((k) => k.y)).size).toBe(1);
    expect(kids.at(-1)!.x + kids.at(-1)!.width).toBeLessThanOrEqual(390);
  });

  it("keeps one line of a list together, and still stacks columns", () => {
    const line = [{ width: 64 }, { width: 500, horizontalSizing: "fill" as const }, { width: 60 }];
    expect(rowOn(64, line).row.layout!.direction).toBe("horizontal");
    expect(rowOn(400, line.map((k) => ({ ...k, height: 400 }))).row.layout!.direction).toBe("vertical");
  });
});
