import { describe, expect, it } from "vitest";
import { buildOps, buildShowcase, buildTemplate, createDocument, DocumentStore, estimateMeasurer, INSERTABLES, validateDocument, worldBounds, type Insertable, type Variant } from "../src";

/** Every combination of a component's property values. */
const variants = (item: Insertable): Variant[] => item.properties.reduce<Variant[]>((all, p) => all.flatMap((v) => p.values.map((value) => ({ ...v, [p.name]: value }))), [{}]);

describe("ready-made components", () => {
  it.each(INSERTABLES.map((i) => [i.key, i] as const))("%s is sound in every variant, with nothing spilling out", (_, item) => {
    for (const variant of variants(item)) {
      const store = new DocumentStore(createDocument("t"), estimateMeasurer);
      const { id, ops } = buildOps(item.spec(variant), store.doc.pageIds[0]!);
      store.transact("add", ops);
      const where = `${item.key} ${JSON.stringify(variant)}`;
      expect(validateDocument(store.doc), where).toEqual([]);
      if (item.section) expect(worldBounds(store.doc, id).width, where).toBe(1440);
      // Auto layout children must fit their parent, or text and boxes get cut off.
      for (const n of Object.values(store.doc.nodes)) {
        const parent = store.doc.nodes[n.parentId ?? ""];
        // What is inside a hidden menu is not on screen either.
        if (!parent?.layout || !n.visible || !parent.visible) continue;
        expect(n.x + n.width, `${where}: ${parent.name} › ${n.name} width`).toBeLessThanOrEqual(parent.width + 1);
        expect(n.y + n.height, `${where}: ${parent.name} › ${n.name} height`).toBeLessThanOrEqual(parent.height + 1);
      }
    }
  });

  it("has unique keys and property names", () => {
    expect(new Set(INSERTABLES.map((i) => i.key)).size).toBe(INSERTABLES.length);
    for (const i of INSERTABLES) expect(new Set(i.properties.map((p) => p.name)).size, i.key).toBe(i.properties.length);
  });
});

describe("publishing a page with a navbar", () => {
  it("keeps the navbar on the first screen instead of giving it one", () => {
    const store = new DocumentStore(buildTemplate("website", estimateMeasurer), estimateMeasurer);
    const website = store.doc.nodes[store.doc.pageIds[0]!]!.children[0]!;
    store.transact("add", buildOps(INSERTABLES.find((i) => i.key === "navbar")!.spec(), website, { index: 0 }).ops);
    expect(buildShowcase(store.doc).match(/class="scene"/g)).toHaveLength(5);
  });
});

describe("fonts in exports", () => {
  it("fall back to a sans-serif where the chosen font is missing", () => {
    expect(buildShowcase(buildTemplate("website", estimateMeasurer))).toContain('font-family="Inter, system-ui,');
  });
});
