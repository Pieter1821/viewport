import { describe, expect, it } from "vitest";
import {
  adapted,
  buildSite,
  buildTemplate,
  checkDesign,
  estimateMeasurer,
  isSafeIcon,
  parseDocument,
  publishDocument,
  serializeDocument,
  TEMPLATES,
  type ViewportDocument,
  type ViewportNode,
} from "../src";

const template = (key: string) => buildTemplate(key, estimateMeasurer);
const layer = (doc: ViewportDocument, name: string) => Object.values(doc.nodes).find((n) => n.name === name)!;
const opened = (doc: ViewportDocument) => () => parseDocument(JSON.stringify(doc));

describe("publishing each starting point", () => {
  it("builds what the document is for", () => {
    expect(publishDocument(template("website"))).toContain("<header");
    expect(publishDocument(template("experience"))).toContain('class="scene"');
    const slides = publishDocument(template("presentation"));
    expect(slides.match(/<section class="sheet"/g)).toHaveLength(3);
    expect(slides).toContain('id="next"');
    const proposal = publishDocument(template("document"));
    expect(proposal).toContain("@page{size:794px 1123px;margin:0}");
    expect(proposal).not.toContain('id="next"');
    expect(publishDocument(template("social"))).toContain('<section class="sheet"');
  });

  it("publishes and reopens every template", () => {
    for (const t of TEMPLATES) {
      const doc = parseDocument(serializeDocument(template(t.key)));
      expect(doc.purpose).toBe(t.purpose);
      expect(publishDocument(doc)).toContain('<meta name="generator" content="Viewport">');
    }
  });
});

describe("a file from a stranger", () => {
  const attack = "left}</style><script>alert(1)</script>";

  it("cannot put code into a published page through styles", () => {
    const changes: ((doc: ViewportDocument) => void)[] = [
      (d) => (layer(d, "Headline").textStyle!.textAlign = attack as never),
      (d) => (layer(d, "Headline").textStyle!.lineHeight = attack as never),
      (d) => (d.darkColours = { "ink:#ffffff": `#000" onload="alert(1)` }),
      (d) => (layer(d, "Headline").states = [{ name: "Hover", changes: { [layer(d, "Headline").id]: { textStyle: { ...layer(d, "Headline").textStyle!, textAlign: attack as never } } } }]),
    ];
    for (const change of changes) {
      const doc = template("social");
      change(doc);
      expect(opened(doc)).toThrow();
    }
  });

  it("is refused, not half loaded, when parts are missing", () => {
    const doc = template("website");
    delete (layer(doc, "Website").layout as { padding?: unknown }).padding;
    expect(opened(doc)).toThrow(/padding/);
    const other = template("social");
    layer(other, "Headline").states = [{ name: "Hover" } as never];
    expect(opened(other)).toThrow(/changes/);
  });

  it("only takes icons that draw", () => {
    expect(isSafeIcon('<g fill="none"><path d="M0 0"/><circle cx="1" cy="1" r="1"/></g>')).toBe(true);
    for (const body of ["<img/src=x/onerror=alert(1)>", "<script>x</script>", '<path onload="x"/>', "<path/onload=alert(1)>", '<use href="https://example.com/a.svg#x"/>', '<set attributeName="href" to="x"/>', "<iframe></iframe>"]) {
      expect(isSafeIcon(body), body).toBe(false);
    }
  });

  it("keeps a $ in the words as it was written", () => {
    const doc = template("website");
    doc.name = "Only $' today";
    expect(buildSite(doc)).toContain('<meta property="og:title" content="Only $\' today">');
  });
});

it("shrinks line height with the words on a phone", () => {
  const doc = template("social");
  const headline = layer(doc, "Headline");
  headline.textStyle = { ...headline.textStyle!, lineHeight: 180, letterSpacing: -3 };
  const phone = adapted(doc, layer(doc, "Social post").id, 390).nodes[headline.id] as ViewportNode;
  const k = phone.textStyle!.fontSize / 150;
  expect(phone.textStyle!.lineHeight).toBe(Math.round(180 * k));
  expect(phone.textStyle!.letterSpacing).toBeCloseTo(-3 * k);
});

it("leaves deleted pictures out of the file", () => {
  const doc = template("blank");
  doc.assets.gone = { id: "gone", name: "old.png", mime: "image/png", width: 1, height: 1, data: "AA==" };
  expect(parseDocument(serializeDocument(doc)).assets).toEqual({});
  expect(doc.assets.gone).toBeDefined(); // still there for undo
});

it("judges text on a gradient by its stops, not by white", () => {
  const doc = template("social");
  const navy = { r: 0, g: 0, b: 0.3, a: 1 };
  layer(doc, "Social post").fills = [{ type: "linear-gradient", angle: 90, stops: [{ offset: 0, color: navy }, { offset: 1, color: navy }] }];
  expect(checkDesign(doc).filter((f) => f.problem.startsWith("Low contrast"))).toEqual([]);
});
