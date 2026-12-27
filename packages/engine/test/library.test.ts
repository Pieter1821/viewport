import { describe, expect, it } from "vitest";
import { buildShowcase, buildTemplate, INSERTABLES, TEMPLATES, validateDocument, buildOps, createDocument, DocumentStore } from "../src";

describe("templates and elements", () => {
  it("builds every template as a valid document", () => {
    for (const t of TEMPLATES) expect(validateDocument(buildTemplate(t.key)), t.key).toEqual([]);
  });

  it("inserts every element in one undoable step", () => {
    for (const item of INSERTABLES) {
      const store = new DocumentStore(createDocument());
      const { ops, id } = buildOps(item.spec(), store.doc.pageIds[0]!, { x: 10, y: 20 });
      store.transact("Add", ops);
      expect(store.doc.nodes[id], item.key).toBeDefined();
      store.undo();
      expect(Object.keys(store.doc.nodes)).toHaveLength(1);
    }
  });

  it("publishes each section of a web page as its own screen", () => {
    expect(buildShowcase(buildTemplate("website")).match(/class="scene"/g)).toHaveLength(5);
  });
});
