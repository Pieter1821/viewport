import { describe, expect, it } from "vitest";
import { adapted, autoDark, buildOps, buildShowcase, buildTemplate, darkened, darkPalette, DocumentStore, hasDarkMode, INSERTABLES, validateDocument, type ViewportDocument } from "../src";

const light = (hex: string) => parseInt(hex.slice(1, 3), 16) + parseInt(hex.slice(3, 5), 16) + parseInt(hex.slice(5, 7), 16);

function site() {
  const store = new DocumentStore(buildTemplate("website"));
  const nav = Object.values(store.doc.nodes).find((n) => n.component?.key === "navbar" || n.name === "Navbar")!;
  const spec = INSERTABLES.find((i) => i.key === "theme-switch")!.spec();
  spec.props.component = { key: "theme-switch", variant: {}, style: "clean" };
  store.transact("add", buildOps(spec, nav.id).ops);
  return store;
}

describe("dark mode", () => {
  it("darkens backgrounds, lightens dark words and keeps brand colours", () => {
    expect(light(autoDark("#ffffff", "surface"))).toBeLessThan(150);
    expect(light(autoDark("#111318", "ink"))).toBeGreaterThan(550);
    expect(autoDark("#ffffff", "ink")).toBe("#ffffff");
    expect(autoDark("#0b5fee", "surface")).toBe("#0b5fee");
  });

  it("keeps off-white neutral and grey placeholders visible", () => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(autoDark("#f6f5f2", "surface").slice(i, i + 2), 16));
    expect(Math.max(r!, g!, b!) - Math.min(r!, g!, b!)).toBeLessThanOrEqual(3);
    expect(light(autoDark("#c5cad3", "surface"))).toBeGreaterThan(150);
  });

  it("moves the navbar button into the phone menu when the bar is full", () => {
    const doc = site().doc as ViewportDocument;
    const phone = adapted(doc, doc.nodes[doc.pageIds[0]!]!.children[0]!, 390);
    const panel = Object.values(phone.nodes).find((n) => n.name === "Menu panel")!;
    expect(panel.children.map((c) => phone.nodes[c]!.name)).toContain("Button");
    expect(validateDocument(phone)).toEqual([]);
  });

  it("only changes a site that has a switch", () => {
    const plain = buildTemplate("website");
    expect(hasDarkMode(plain)).toBe(false);
    expect(buildShowcase(plain)).not.toContain('style="--df:');
    const html = buildShowcase(site().doc as ViewportDocument);
    expect(html).toContain('style="--df:');
    expect(html).toContain('class="vp-switch"');
    expect(html).toContain("prefers-color-scheme: dark");
  });

  it("uses the colour you chose, everywhere it appears", () => {
    const store = site();
    const white = darkPalette(store.doc).find((c) => c.role === "surface" && c.light === "#ffffff")!;
    store.transact("choose", [{ op: "setDarkColours", colours: { [white.key]: "#102030" } }]);
    expect(buildShowcase(store.doc as ViewportDocument)).toContain("--df:#102030");
    const view = darkened(store.doc);
    expect(validateDocument(view)).toEqual([]);
    expect(darkPalette(store.doc).find((c) => c.key === white.key)!.changed).toBe(true);
    store.undo();
    expect(darkPalette(store.doc).find((c) => c.key === white.key)!.changed).toBe(false);
  });
});
