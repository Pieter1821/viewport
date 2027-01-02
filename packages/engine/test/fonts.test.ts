import { describe, expect, it } from "vitest";
import { applyOps, buildSampleDocument, copyLayers, forSharing, parseDocument, pasteOps, publishDocument, serializeDocument, createDocument, type Asset } from "../src";

const font = (family: string, over: Partial<Asset> = {}): Asset => ({ id: `font_${family}`, name: `${family}.woff2`, mime: "font/woff2", width: 0, height: 0, data: "AAAA", font: { family, weight: "400 900" }, ...over });
const sample = (...fonts: Asset[]) => {
  const doc = buildSampleDocument();
  const text = Object.values(doc.nodes).find((n) => n.type === "text")!;
  text.textStyle = { ...text.textStyle!, fontFamily: "Lora" };
  for (const f of fonts) doc.assets[f.id] = f;
  return { doc, text };
};

describe("fonts that travel with a design", () => {
  it("puts the fonts in use into the page, and allows nothing else to load", () => {
    const html = publishDocument(sample(font("Lora"), font("Unused")).doc);
    expect(html).toContain('@font-face{font-family:"Lora";font-weight:400 900;font-display:swap;src:url(data:font/woff2;base64,AAAA)}');
    expect(html).not.toContain('@font-face{font-family:"Unused"');
    expect(html).toContain("; font-src data:");
    expect(publishDocument(sample().doc)).not.toContain("font-src");
  });

  it("keeps them in the file, a shared link and a copied layer, and drops the ones not used", () => {
    const { doc, text } = sample(font("Lora"), font("Unused"));
    expect(Object.keys(parseDocument(serializeDocument(doc)).assets)).toContain("font_Lora");
    expect(Object.keys(parseDocument(serializeDocument(doc)).assets)).not.toContain("font_Unused");
    expect(Object.keys(forSharing(doc).assets)).toContain("font_Lora");
    const target = createDocument();
    applyOps(target, pasteOps(target, copyLayers(doc, [text.id]), target.pageIds[0]!).ops);
    expect(Object.keys(target.assets)).toEqual(["font_Lora"]);
  });

  it("refuses a font that could write its own style rules, and never publishes one", () => {
    for (const bad of [font("Lora", { font: { family: 'Lora"}</style><script>', weight: "400" } }), font("Lora", { font: { family: "Lora", weight: "400}body{display:none" } }), font("Lora", { data: "AA)}</style>" }), font("Lora", { mime: "text/html" }), font("Lora", { font: undefined })]) {
      const { doc } = sample(bad);
      expect(() => parseDocument(JSON.stringify(doc))).toThrow(/font/);
      expect(publishDocument(doc)).not.toContain("@font-face");
    }
  });
});
