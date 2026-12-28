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
