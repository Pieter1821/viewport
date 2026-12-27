import { describe, expect, it } from "vitest";
import { buildOps, colorToHex, createDocument, DocumentStore, estimateMeasurer, INSERTABLES, restyle, STYLES, validateDocument, type ViewportNode } from "../src";

const build = (key: string, style: string) => {
  const store = new DocumentStore(createDocument("t"), estimateMeasurer);
  store.transact("add", buildOps(restyle(INSERTABLES.find((i) => i.key === key)!.spec(), style), store.doc.pageIds[0]!).ops);
  return { doc: store.doc, nodes: Object.values(store.doc.nodes) as ViewportNode[] };
};
const fill = (n: ViewportNode) => (n.fills[0]?.type === "solid" ? colorToHex(n.fills[0].color, false).toUpperCase() : "");

describe("component styles", () => {
  it.each(STYLES.map((s) => s.key))("every part is still valid in %s", (style) => {
    for (const item of INSERTABLES) expect(validateDocument(build(item.key, style).doc), item.key).toEqual([]);
  });

  it("recolours and reshapes a button, keeping its words readable", () => {
    const { nodes } = build("button", "signal");
    const button = nodes.find((n) => n.name === "Button")!;
    expect([fill(button), button.cornerRadius]).toEqual(["#E4F222", 6]);
    expect(fill(nodes.find((n) => n.name === "Button label")!)).toBe("#0C0A08");
  });

  it("never puts white words on the yellow call to action", () => {
    const { nodes } = build("cta", "signal");
    expect(fill(nodes.find((n) => n.name === "Title")!)).toBe("#0C0A08");
  });

  it("leaves the original alone", () => {
    expect(fill(build("button", "clean").nodes.find((n) => n.name === "Button")!)).toBe("#0A5FEF");
  });
});
