import { describe, expect, it } from "vitest";
import { buildReviewPage, buildSampleDocument, buildShowcase, createDocument, createNode, applyOps, publishableFrames } from "../src";

const named = (doc: ReturnType<typeof buildSampleDocument>, name: string) => Object.values(doc.nodes).find((n) => n.name === name)!;

describe("publishing", () => {
  it("splits a frame and its nested frames into separate 3D layers", () => {
    const html = buildShowcase(buildSampleDocument());
    expect(html.match(/class="scene"/g)).toHaveLength(1);
    // card, its title, price, description and button (the label stays on it), status dot
    expect(html.match(/class="layer"/g)).toHaveLength(6);
    expect(html).toContain("prefers-reduced-motion");
  });

  it("gives every inlined SVG its own ids", () => {
    const ids = [...buildShowcase(buildSampleDocument()).matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("leaves out hidden layers, designer notes and layer names", () => {
    const doc = buildSampleDocument();
    named(doc, "Price").visible = false;
    for (const html of [buildShowcase(doc), buildReviewPage(doc)]) {
      expect(html).not.toContain("$12");
      expect(html).not.toContain("Keep at 320px");
      expect(html).not.toContain("data-name");
    }
  });

  it("does not let document content become markup or script", () => {
    const doc = buildSampleDocument();
    doc.name = `</title><script>alert(1)</script>`;
    named(doc, "Plan name").characters = "<img src=x onerror=alert(2)>";
    doc.assets.a = { id: "a", name: "a", mime: `image/png"><script>alert(3)</script>`, width: 1, height: 1, data: "AAAA" };
    const image = createNode("image", { parentId: named(doc, "Desktop").id, assetId: "a", width: 10, height: 10 });
    applyOps(doc, [{ op: "create", node: image }]);
    for (const html of [buildShowcase(doc), buildReviewPage(doc)]) {
      expect(html).not.toContain("<script>alert");
      expect(html).not.toContain("<img src=x");
    }
  });

  it("only allows network requests when a feedback address is given", () => {
    const doc = buildSampleDocument();
    expect(buildReviewPage(doc)).not.toContain("connect-src");
    expect(buildReviewPage(doc, { feedbackUrl: "/s/abc/feedback" })).toContain("connect-src 'self'");
  });

  it("asks for a frame when there is nothing to publish", () => {
    const doc = createDocument("Empty");
    expect(publishableFrames(doc)).toEqual([]);
    expect(() => buildShowcase(doc)).toThrow(/frame/);
  });
});
