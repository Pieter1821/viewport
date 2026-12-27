import { describe, expect, test } from "vitest";
import {
  buildSampleDocument,
  createDocument,
  createNode,
  documentTree,
  DocumentStore,
  exportCssVariables,
  exportSvg,
  flattenTokens,
  generateDesignMd,
  hexToColor,
  hitTestPath,
  inspectNode,
  nodeCss,
  parseDocument,
  pickSelection,
  searchNodes,
  serializeDocument,
  summarizeDocument,
  ValidationError,
  worldBounds,
  type ViewportDocument,
} from "../src";

const byName = (doc: ViewportDocument, name: string) => Object.values(doc.nodes).find((n) => n.name === name)!;

describe("serialization", () => {
  test("save and reopen produces an identical document", () => {
    const doc = buildSampleDocument();
    const text = serializeDocument(doc);
    const back = parseDocument(text);
    expect(back).toEqual(doc);
    expect(serializeDocument(back)).toBe(text);
  });

  test("rejects corrupt, foreign and future files with clear errors", () => {
    expect(() => parseDocument("{not json")).toThrow(/not valid JSON/);
    expect(() => parseDocument(JSON.stringify({ hello: 1 }))).toThrow(/not a Viewport document/);
    const doc = buildSampleDocument();
    expect(() => parseDocument(JSON.stringify({ ...doc, schemaVersion: 99 }))).toThrow(/Update Viewport/);
    const broken = structuredClone(doc);
    const someId = Object.keys(broken.nodes).find((id) => broken.nodes[id]!.type === "rectangle" || broken.nodes[id]!.type === "ellipse")!;
    broken.nodes[someId]!.parentId = "ghost";
    try {
      parseDocument(JSON.stringify(broken));
      throw new Error("should fail");
    } catch (e) {
      expect(e).toBeInstanceOf(ValidationError);
      expect((e as ValidationError).issues.some((i) => i.message.includes("ghost"))).toBe(true);
    }
  });
});

describe("auto layout", () => {
  test("sample card hugs its content vertically and button fills width", () => {
    const doc = buildSampleDocument();
    const card = byName(doc, "Pricing card");
    const button = byName(doc, "Button");
    const title = byName(doc, "Plan name");
    expect(title.x).toBe(24);
    expect(title.y).toBe(24);
    expect(button.width).toBe(320 - 48);
    // Height = padding + children + gaps.
    const kids = card.children.map((id) => doc.nodes[id]!);
    const expected = 48 + kids.reduce((s, k) => s + k.height, 0) + 16 * (kids.length - 1);
    expect(card.height).toBeCloseTo(expected, 3);
  });

  test("editing a child re-flows the parent inside the same undo step", () => {
    const store = new DocumentStore(buildSampleDocument());
    const card = byName(store.doc as ViewportDocument, "Pricing card");
    const title = byName(store.doc as ViewportDocument, "Plan name");
    const h0 = card.height;
    store.transact("Bigger title", [{ op: "update", id: title.id, set: { characters: "Pro\nfor teams" } }]);
    const h1 = store.doc.nodes[card.id]!.height;
    expect(h1).toBeGreaterThan(h0);
    store.undo();
    expect(store.doc.nodes[card.id]!.height).toBe(h0);
  });

  test("horizontal space-between and centre alignment", () => {
    const store = new DocumentStore(createDocument());
    const page = store.doc.pageIds[0]!;
    const row = createNode("frame", {
      parentId: page,
      width: 300,
      height: 100,
      layout: { direction: "horizontal", gap: 0, padding: { top: 0, right: 0, bottom: 0, left: 0 }, primaryAlign: "space-between", counterAlign: "center" },
    });
    const a = createNode("rectangle", { parentId: row.id, width: 50, height: 20 });
    const b = createNode("rectangle", { parentId: row.id, width: 50, height: 40 });
    store.transact("Add", [{ op: "create", node: row }, { op: "create", node: a }, { op: "create", node: b }]);
    expect(store.doc.nodes[a.id]!.x).toBe(0);
    expect(store.doc.nodes[b.id]!.x).toBe(250);
    expect(store.doc.nodes[a.id]!.y).toBe(40);
    expect(store.doc.nodes[b.id]!.y).toBe(30);
    // Deleting a child re-flows the remaining one.
    store.transact("Delete", [{ op: "delete", id: a.id }]);
    expect(store.doc.nodes[b.id]!.x).toBe(0);
  });
});

describe("geometry and selection", () => {
  test("hit testing follows z-order, clipping and artboard selection", () => {
    const doc = buildSampleDocument();
    const page = doc.pageIds[0]!;
    const button = byName(doc, "Button");
    const b = worldBounds(doc, button.id);
    const path = hitTestPath(doc, page, { x: b.x + 2, y: b.y + 2 });
    expect(path.at(-1)).toBe(button.id);
    // Click selects the direct child of the top-level frame (the card), deep select gets the button.
    expect(pickSelection(doc, path)).toBe(byName(doc, "Pricing card").id);
    expect(pickSelection(doc, path, true)).toBe(button.id);
    expect(hitTestPath(doc, page, { x: -500, y: -500 })).toEqual([]);
  });

  test("rotation is applied to bounds", () => {
    const doc = createDocument();
    const store = new DocumentStore(doc);
    const r = createNode("rectangle", { parentId: doc.pageIds[0]!, x: 0, y: 0, width: 100, height: 0, rotation: 90 });
    store.transact("Add", [{ op: "create", node: r }]);
    const b = worldBounds(doc, r.id);
    expect(b.height).toBeCloseTo(100);
    expect(b.width).toBeCloseTo(0);
  });
});

describe("developer inspect", () => {
  test("auto layout frame generates flexbox CSS with token variables", () => {
    const doc = buildSampleDocument();
    const css = nodeCss(doc, byName(doc, "Pricing card").id);
    expect(css.display).toBe("flex");
    expect(css["flex-direction"]).toBe("column");
    expect(css.gap).toBe("16px");
    expect(css.padding).toBe("24px");
    expect(css["background-color"]).toBe("var(--color-surface-default, #FFFFFF)");
    expect(css["border-radius"]).toBe("12px");
    expect(css["box-shadow"]).toBe("0px 8px 24px 0px rgba(0, 0, 0, 0.08)");
    expect(css.height).toBe("fit-content");
  });

  test("fill child uses flex and stretch; text gets typography", () => {
    const doc = buildSampleDocument();
    expect(nodeCss(doc, byName(doc, "Button").id)["align-self"]).toBe("stretch");
    const price = nodeCss(doc, byName(doc, "Price").id);
    expect(price["font-size"]).toBe("36px");
    expect(price["font-weight"]).toBe("700");
    expect(price["line-height"]).toBe("44px");
    expect(price["letter-spacing"]).toBe("-0.5px");
    expect(price.color).toBe("var(--color-text-default, #111827)");
  });

  test("inspection reports spacing to parent, tokens and annotation", () => {
    const doc = buildSampleDocument();
    const card = inspectNode(doc, byName(doc, "Pricing card").id);
    expect(card.path).toEqual(["Page 1", "Desktop", "Pricing card"]);
    expect(card.spacing.toParent?.left).toBe(480);
    expect(card.tokens).toContain("color.surface.default");
    expect(card.annotation).toMatch(/320px/);
    const title = inspectNode(doc, byName(doc, "Plan name").id);
    expect(title.typography?.fontSize).toBe(20);
  });
});

describe("export", () => {
  test("SVG export is well formed and contains the subtree", () => {
    const doc = buildSampleDocument();
    const svg = exportSvg(doc, byName(doc, "Pricing card").id);
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain("Upgrade");
    expect(svg).toContain('data-name="Button"');
    expect(svg).toContain("feDropShadow");
    expect(svg).toMatch(/width="320"/);
    const opens = (svg.match(/<g\b/g) ?? []).length;
    const closes = (svg.match(/<\/g>/g) ?? []).length;
    expect(opens).toBe(closes);
  });

  test("tokens flatten with inherited types and export CSS variables", () => {
    const doc = buildSampleDocument();
    const flat = flattenTokens(doc.tokens);
    expect(flat.find((t) => t.path === "color.brand.primary")?.type).toBe("color");
    const tokens = { ...doc.tokens, alias: { $type: "color", $value: "{color.brand.primary}" } };
    expect(flattenTokens(tokens).find((t) => t.path === "alias")?.resolved).toBe("#4F46E5");
    const css = exportCssVariables(tokens);
    expect(css).toContain("--color-brand-primary: #4F46E5;");
    expect(css).toContain("--spacing-md: 16px;");
    expect(css).toContain("--alias: var(--color-brand-primary);");
  });
});

describe("agent queries", () => {
  test("summary and bounded tree", () => {
    const doc = buildSampleDocument();
    const s = summarizeDocument(doc);
    expect(s.pages[0]!.topLevel.map((t) => t.name)).toEqual(["Desktop"]);
    expect(s.tokenCount).toBe(9);
    const { tree, truncated } = documentTree(doc, doc.pageIds[0]!, { depth: 1 });
    expect(tree.children?.[0]?.name).toBe("Desktop");
    expect(tree.children?.[0]?.omittedChildren).toBe(2);
    expect(truncated).toBe(true);
    const limited = documentTree(doc, doc.pageIds[0]!, { depth: 10, limit: 3 });
    expect(limited.returned).toBe(3);
  });

  test("search by name and text", () => {
    const doc = buildSampleDocument();
    expect(searchNodes(doc, "upgrade").results[0]?.match).toBe("text");
    expect(searchNodes(doc, "card").results[0]?.name).toBe("Pricing card");
    expect(searchNodes(doc, "zzz").total).toBe(0);
  });
});

describe("DESIGN.md", () => {
  test("uses tokens, follows section order and labels provenance", () => {
    const doc = buildSampleDocument();
    const r = generateDesignMd(doc);
    expect(r.markdown.startsWith("---\nversion: alpha\n")).toBe(true);
    expect(r.markdown).toContain('brand-primary: "#4F46E5"');
    expect(r.provenance["colors.brand-primary"]).toBe("token");
    expect(r.provenance["colors.primary"]).toBe("interpreted");
    expect(r.markdown).toContain('primary: "#4F46E5"');
    const order = ["## Overview", "## Colors", "## Typography", "## Layout", "## Shapes", "## Do's and Don'ts"].map((h) => r.markdown.indexOf(h));
    expect(order.every((v) => v >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  test("flags low-contrast text", () => {
    const store = new DocumentStore(createDocument("Contrast"));
    const page = store.doc.pageIds[0]!;
    const f = createNode("frame", { parentId: page, fills: [{ type: "solid", color: hexToColor("#FFFFFF") }] });
    const t = createNode("text", { parentId: f.id, characters: "Faint", fills: [{ type: "solid", color: hexToColor("#DDDDDD") }] });
    store.transact("Add", [{ op: "create", node: f }, { op: "create", node: t }]);
    const r = generateDesignMd(store.doc as ViewportDocument);
    expect(r.warnings.join(" ")).toMatch(/contrast/);
    expect(r.markdown).toContain("Faint");
  });
});
