import { describe, expect, it } from "vitest";
import { applyOps, buildSampleDocument, buildSite, buildTemplate, createDocument, createNode, estimateMeasurer, publishFiles, TEMPLATES } from "../src";

const site = () => buildTemplate("website", estimateMeasurer);
const body = (html: string) => html.slice(html.indexOf("<body>"), html.indexOf("<script>"));
const count = (html: string, pattern: RegExp) => html.match(pattern)?.length ?? 0;

describe("the website as HTML", () => {
  it("is made of real elements, not drawings", () => {
    const html = body(buildSite(site()));
    expect(count(html, /<h1[ >]/g)).toBe(1);
    expect(html).toMatch(/<h2[ >]/);
    expect(html).toMatch(/<header[ >]/);
    expect(html).toMatch(/<nav[ >]/);
    expect(html).toMatch(/<button [^>]*type="button"/);
    expect(html).toContain("Say what you do.");
    expect(html).not.toContain("<text");
  });

  it("puts the header and footer outside the main content", () => {
    const html = body(buildSite(site()));
    expect(html.indexOf("<header")).toBeLessThan(html.indexOf("<main>"));
    expect(html.indexOf("<footer")).toBeGreaterThan(html.indexOf("</main>"));
    expect(count(html, /<main[ >]/g)).toBe(1);
  });

  it("writes the words once, however many layouts there are", () => {
    const html = buildSite(site());
    expect(count(body(html), />Say what you do\.</g)).toBe(1);
    expect(html).toContain("@media (max-width:600px)");
    expect(html).toContain("@media (min-width:601px) and (max-width:1100px)");
  });

  it("describes itself to search engines", () => {
    const html = buildSite(site());
    expect(html).toContain('<meta name="description"');
    expect(html).toContain('<meta name="generator" content="Viewport">');
    expect(html).toContain('lang="en"');
  });

  it("builds every template", () => {
    for (const t of TEMPLATES.filter((t) => t.key !== "blank")) expect(buildSite(buildTemplate(t.key, estimateMeasurer)), t.key).toMatch(/<main[ >]/);
  });

  it("leaves out hidden words, designer notes and layer names", () => {
    const doc = buildSampleDocument();
    Object.values(doc.nodes).find((n) => n.name === "Price")!.annotation = "secret note";
    const html = buildSite(doc);
    expect(html).not.toContain("secret note");
    expect(html).not.toContain("Keep at 320px");
    expect(html).not.toContain("Pricing card");
  });

  it("does not let document content become markup, style or script", () => {
    const doc = buildSampleDocument();
    doc.name = `</title><script>alert(1)</script>`;
    const text = Object.values(doc.nodes).find((n) => n.type === "text")!;
    text.characters = "<img src=x onerror=alert(2)>";
    text.textStyle = { ...text.textStyle!, fontFamily: `x"}</style><script>alert(3)</script>` };
    doc.assets.a = { id: "a", name: "a", mime: `image/png");}</style><script>alert(4)</script>`, width: 1, height: 1, data: "AAAA" };
    const image = createNode("image", { parentId: text.parentId!, assetId: "a", width: 10, height: 10, name: `"><script>alert(5)</script>` });
    applyOps(doc, [{ op: "create", node: image }]);
    const html = buildSite(doc);
    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain("<img src=x");
  });

  it("asks for a frame when there is nothing to publish", () => {
    expect(() => buildSite(createDocument("Empty"))).toThrow(/frame/);
  });
});

it("gives a see-through button no background of the browser's own", () => {
  const [page] = publishFiles(buildTemplate("website"));
  expect(page!.html).toMatch(/button\{[^}]*background:none/);
});

describe("sizes on a published page", () => {
  const stack = (direction: "vertical" | "horizontal") => ({ direction, gap: 0, padding: { top: 0, right: 0, bottom: 0, left: 0 }, primaryAlign: "start" as const, counterAlign: "start" as const });
  const page = (...layers: Parameters<typeof createNode>[]) => {
    const doc = createDocument("Sizes");
    const screen = createNode("frame", { parentId: doc.pageIds[0]!, name: "Home", width: 1440, height: 900, layout: stack("vertical") });
    applyOps(doc, [{ op: "create", node: screen }, ...layers.map(([type, props]) => ({ op: "create" as const, node: createNode(type, { ...props, parentId: screen.id }) }))]);
    return buildSite(doc);
  };
  /** The first rule for the only element of a kind. */
  const rule = (html: string, kind: string) => new RegExp(`\\.s1-${kind}-\\d+\\{[^}]*position:[^}]*\\}`, "g").exec(html.replace(/\.s1-box-1\{[^}]*\}/, ""))![0];

  it("keep their height when they fill the width", () => {
    expect(rule(page(["rectangle", { parentId: null, name: "Line", height: 1, horizontalSizing: "fill" }]), "rectangle")).toMatch(/[;{]height:1px/);
    expect(rule(page(["frame", { parentId: null, name: "Select", height: 50, horizontalSizing: "fill", verticalSizing: "fixed", layout: stack("horizontal") }]), "box")).toMatch(/min-height:50px/);
  });

  it("cover the page with a layer laid over it, however large the page turns out", () => {
    const css = rule(page(["frame", { parentId: null, name: "Overlay", width: 1440, height: 900, positioning: "absolute", horizontalSizing: "fill", verticalSizing: "fill" }]), "box");
    expect(css).toContain("position:absolute");
    expect(css).toMatch(/[;{]width:100%/);
    expect(css).toMatch(/[;{]height:100%/);
  });

  it("fall back to letters of the same kind", () => {
    const style = { fontFamily: "Georgia", fontSize: 20, fontWeight: 400, lineHeight: 28, letterSpacing: 0, textAlign: "left" as const };
    expect(page(["text", { parentId: null, characters: "Bread", textStyle: style }])).toMatch(/font-family:"Georgia",[^;]*serif;/);
  });

  it("name a button that is only a shape", () => {
    const html = page(["rectangle", { parentId: null, id: "n_more", name: "One more", interactions: [{ trigger: "click", target: "n_more", state: "" }] }]);
    expect(html).toContain('role="button" aria-label="One more"');
  });
});
