import { describe, expect, it } from "vitest";
import { buildOps, buildSite, buildTemplate, createDocument, DocumentStore, estimateMeasurer, INSERTABLES, validateDocument, worldBounds } from "../src";

describe("ready-made components", () => {
  it.each(INSERTABLES.map((i) => [i.key, i] as const))("%s builds a valid element with nothing spilling out", (_, item) => {
    const store = new DocumentStore(createDocument("t"), estimateMeasurer);
    const { id, ops } = buildOps(item.spec(), store.doc.pageIds[0]!);
    store.transact("add", ops);
    expect(validateDocument(store.doc)).toEqual([]);
    const outer = worldBounds(store.doc, id);
    if (item.section) expect(outer.width).toBe(1440);
    // Auto layout children must fit their parent, or text and boxes get cut off.
    for (const n of Object.values(store.doc.nodes)) {
      const parent = store.doc.nodes[n.parentId ?? ""];
      if (!parent?.layout) continue;
      expect(n.x + n.width, `${parent.name} › ${n.name} width`).toBeLessThanOrEqual(parent.width + 1);
      expect(n.y + n.height, `${parent.name} › ${n.name} height`).toBeLessThanOrEqual(parent.height + 1);
    }
  });

  it("has unique keys", () => {
    expect(new Set(INSERTABLES.map((i) => i.key)).size).toBe(INSERTABLES.length);
  });
});

describe("publishing a page with a navbar", () => {
  it("keeps the navbar on the first screen instead of giving it one", () => {
    const store = new DocumentStore(buildTemplate("website", estimateMeasurer), estimateMeasurer);
    const page = store.doc.pageIds[0]!;
    const website = store.doc.nodes[page]!.children[0]!;
    const navbar = INSERTABLES.find((i) => i.key === "navbar")!;
    store.transact("add", buildOps(navbar.spec(), website, { index: 0 }).ops);
    const html = buildSite(store.doc);
    expect(html.match(/class="scene"/g)).toHaveLength(3);
    expect(html).toContain("Get started");
  });
});

describe("fonts in exports", () => {
  it("fall back to a sans-serif where the chosen font is missing", () => {
    const html = buildSite(buildTemplate("website", estimateMeasurer));
    expect(html).toContain('font-family="Inter, system-ui,');
  });
});
