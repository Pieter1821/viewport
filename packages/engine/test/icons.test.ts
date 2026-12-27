import { describe, expect, it } from "vitest";
import { assetCredits, buildShowcase, createDocument, createNode, iconSvg, isSafeIcon } from "../src";

const art = { body: '<path fill="currentColor" d="M2 2h20v20H2z"/>', width: 24, height: 24 };

describe("icons", () => {
  it("paints the drawing in the chosen colour", () => {
    expect(iconSvg(art, "#ff0000")).toContain('fill="#ff0000"');
    expect(iconSvg(art, "#ff0000")).toContain('viewBox="0 0 24 24"');
  });

  it("refuses anything that is more than a drawing", () => {
    for (const body of ['<script>alert(1)</script>', '<path onload="x()"/>', '<use href="https://example.com/x.svg"/>', '<rect fill="url(https://example.com)"/>']) expect(isSafeIcon(body)).toBe(false);
    expect(isSafeIcon('<use href="#a"/><rect fill="url(#g)"/>')).toBe(true);
    expect(() => iconSvg(art, "red\"><script>")).toThrow();
  });

  it("carries the licence of every collection used into published pages", () => {
    const doc = createDocument("t");
    const page = doc.pageIds[0]!;
    doc.assets.a = { id: "a", name: "house", mime: "image/svg+xml", width: 256, height: 256, data: "PHN2Zy8+", credit: { source: "Lucide", name: "house", author: "Lucide Contributors", license: "ISC", licenseUrl: "https://example.com/LICENSE" } };
    const frame = createNode("frame", { parentId: page, width: 400, height: 400 });
    const icon = createNode("image", { parentId: frame.id, width: 48, height: 48, assetId: "a" });
    doc.nodes[frame.id] = frame;
    doc.nodes[icon.id] = icon;
    doc.nodes[page]!.children.push(frame.id);
    frame.children.push(icon.id);
    expect(assetCredits(doc)).toHaveLength(1);
    expect(buildShowcase(doc)).toContain("Lucide by Lucide Contributors, ISC: https://example.com/LICENSE");
  });
});
