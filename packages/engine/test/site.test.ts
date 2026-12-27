import { describe, expect, it } from "vitest";
import {
  applyOps,
  buildOps,
  buildSite,
  buildSiteFiles,
  buildTemplate,
  checkDesign,
  createNode,
  DocumentStore,
  estimateMeasurer,
  findForms,
  INSERTABLES,
  isFormDestination,
  parseDocument,
  publishFiles,
  serializeDocument,
  type ViewportDocument,
} from "../src";

/** The website template with more screens, each holding the ready-made parts named. */
function site(screens: Record<string, string[]> = {}) {
  const doc = buildTemplate("website", estimateMeasurer);
  const store = new DocumentStore(doc, estimateMeasurer);
  let x = 1600;
  for (const [name, parts] of Object.entries(screens)) {
    const frame = createNode("frame", { parentId: doc.pageIds[0]!, name, x: (x += 1600), width: 1440, height: 900, layout: { direction: "vertical", gap: 0, padding: { top: 0, right: 0, bottom: 0, left: 0 }, primaryAlign: "start", counterAlign: "center" } });
    store.transact("Add page", [{ op: "create", node: frame }]);
    for (const key of parts) store.transact("Add", buildOps(INSERTABLES.find((i) => i.key === key)!.spec({ State: "Empty" }), frame.id).ops);
  }
  return store.doc as ViewportDocument;
}
const screen = (doc: ViewportDocument, name: string) => Object.values(doc.nodes).find((n) => n.name === name && doc.nodes[n.parentId!]?.type === "page")!;
const send = (doc: ViewportDocument, to: string) => {
  applyOps(doc, [{ op: "setFormsTo", to }]);
  return doc;
};

describe("a website of several pages", () => {
  it("is one file for each screen, named after it", () => {
    const files = buildSiteFiles(site({ About: [], "Our Work!": [], about: [], Index: [], CON: [] }));
    expect(files.map((f) => f.name)).toEqual(["index.html", "about.html", "our-work.html", "about-2.html", "index-2.html", "page-con.html"]);
    expect(files[1]!.html).toMatch(/<title>About \| My website<\/title>/);
    expect(files[1]!.html).not.toContain("Say what you do.");
  });

  it("starts on the screen chosen as first", () => {
    const doc = site({ About: [] });
    screen(doc, "About").startScreen = true;
    expect(buildSiteFiles(doc).map((f) => f.name)).toEqual(["index.html", "website.html"]);
  });

  it("leads menu words and the brand to their pages", () => {
    const [home] = buildSiteFiles(site({ About: [], Contact: [] }));
    expect(home!.html).toMatch(/<a [^>]*href="about\.html"[^>]*>About<\/a>/);
    expect(home!.html).toMatch(/<a [^>]*href="contact\.html"[^>]*>Contact<\/a>/);
    expect(home!.html).toMatch(/<a [^>]*href="index\.html"/);
    expect(home!.html).not.toMatch(/href="pricing\.html"/);
  });

  it("previews as one file, a page at a time", () => {
    const html = buildSite(site({ About: [] }));
    expect(html).toContain('href="#screen-2"');
    expect(html).toContain("hashchange");
  });

  it("is still one file when there is one screen, or the document is not a website", () => {
    expect(publishFiles(site())).toHaveLength(1);
    expect(publishFiles(buildTemplate("presentation", estimateMeasurer))).toHaveLength(1);
  });
});

describe("forms", () => {
  const contact = () => site({ Contact: ["contact"] });
  const page = (doc: ViewportDocument) => buildSiteFiles(doc)[1]!.html;

  it("posts to the form service the designer named, and nowhere else", () => {
    const html = page(send(contact(), "https://forms.example.com/f/abc"));
    expect(html).toContain('action="https://forms.example.com/f/abc" method="post"');
    expect(html).toContain("form-action https://forms.example.com");
    expect(html).toMatch(/<input [^>]*name="Your name"/);
    expect(html).toMatch(/<input [^>]*type="email"[^>]*name="Email" required/);
    expect(html).toMatch(/<textarea [^>]*name="Message" required/);
    expect(html).toMatch(/<button [^>]*type="submit"/);
  });

  it("writes an email in the visitor's mail program", () => {
    const html = page(send(contact(), "hello@example.com"));
    expect(html).toContain('data-mail="hello@example.com"');
    expect(html).toContain("form-action mailto:");
  });

  it("does not pretend to send when there is nowhere to send to", () => {
    const doc = contact();
    const html = page(doc);
    expect(html).not.toContain("<form");
    expect(html).not.toContain('type="submit"');
    expect(checkDesign(doc).some((f) => f.problem.includes("nowhere to send"))).toBe(true);
    expect(checkDesign(send(doc, "hello@example.com")).some((f) => f.problem.includes("nowhere to send"))).toBe(false);
  });

  it("never sends a password", () => {
    const doc = send(site({ "Log in": ["sign-in"] }), "hello@example.com");
    expect(page(doc)).toContain('type="password"');
    expect(page(doc)).not.toContain("<form");
  });

  it("finds a newsletter box and a contact form as two forms", () => {
    const doc = site({ Contact: ["contact", "newsletter"] });
    expect(findForms(doc, screen(doc, "Contact").id)).toHaveLength(2);
  });

  it("only takes an email address or a secure web address, and remembers it", () => {
    for (const ok of ["a@b.co", "https://x.io/f/1", "http://localhost:3000/f"]) expect(isFormDestination(ok), ok).toBe(true);
    for (const bad of ["javascript:alert(1)", "http://example.com", "http://localhost.evil.com", 'https://x.io/"><script>', "nope"]) expect(isFormDestination(bad), bad).toBe(false);
    const doc = send(contact(), "a@b.co");
    expect(parseDocument(serializeDocument(doc)).formsTo).toBe("a@b.co");
    expect(() => parseDocument(JSON.stringify({ ...doc, formsTo: "javascript:x" }))).toThrow(/formsTo/);
  });
});
