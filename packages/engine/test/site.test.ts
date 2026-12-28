import { describe, expect, it } from "vitest";
import {
  adapted,
  applyOps,
  buildOps,
  buildSite,
  buildSiteFiles,
  buildTemplate,
  createNode,
  DocumentStore,
  estimateMeasurer,
  INSERTABLES,
  publishFiles,
  type ViewportDocument,
} from "../src";
import { box } from "../src/spec";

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

it("links menu words whatever the frame holding them is usually called", () => {
  const doc = site({ Work: [] });
  const home = screen(doc, "Website");
  const word = createNode("text", { parentId: "x", characters: "Work" });
  const menu = createNode("frame", { parentId: home.id, name: "Menu", width: 200, height: 30 });
  applyOps(doc, [{ op: "create", node: menu }, { op: "create", node: { ...word, parentId: menu.id } }]);
  expect(buildSiteFiles(doc)[0]!.html).toMatch(/<a [^>]*href="work\.html"[^>]*>Work<\/a>/);
});

it("folds a menu into a button on a phone, in the colour of its words", () => {
  const doc = buildTemplate("blank");
  const bar = box("Navbar", { width: 1280, height: 100, stack: "horizontal", primary: "space-between", pad: 40 }, [
    box("Name", { width: 200, height: 30 }, []),
    box("Menu", { width: 420, height: 30, stack: "horizontal", gap: 20 }, []),
  ]);
  applyOps(doc, buildOps(bar, doc.pageIds[0]!).ops);
  const id = doc.nodes[doc.pageIds[0]!]!.children.at(-1)!;
  const menu = doc.nodes[id]!.children[1]!;
  for (const w of ["Home", "Bread", "Visit"]) applyOps(doc, [{ op: "create", node: createNode("text", { parentId: menu, characters: w, width: 120, fills: [{ type: "solid", color: { r: 1, g: 1, b: 1, a: 1 } }] }) }]);
  const phone = adapted(doc, id, 390);
  const nodes = Object.values(phone.nodes);
  expect(phone.nodes[menu]!.visible).toBe(false);
  const icon = nodes.find((n) => n.name === "Menu icon")!;
  expect(JSON.stringify(phone.nodes[icon.children[0]!])).toContain('"r":1,"g":1,"b":1');
});

it("keeps the button beside the menu when a folded bar is made wider", () => {
  const doc = buildTemplate("blank");
  const bar = box("Navbar", { width: 1280, height: 80, stack: "horizontal", primary: "space-between", pad: 40 }, [
    box("Brand", { width: 140, height: 30 }, []),
    box("Menu", { width: 900, height: 30, stack: "horizontal" }, []),
    box("Button", { width: 120, height: 40 }, []),
  ]);
  applyOps(doc, buildOps(bar, doc.pageIds[0]!).ops);
  const id = doc.nodes[doc.pageIds[0]!]!.children.at(-1)!;
  applyOps(doc, [{ op: "create", node: createNode("text", { parentId: doc.nodes[id]!.children[1]!, characters: "Home", width: 80 }) }]);
  const store = new DocumentStore(adapted(doc, id, 390));
  store.transact("Widen", [{ op: "update", id, set: { width: 840 } }]);
  const part = (name: string) => Object.values(store.doc.nodes).find((n) => n.name === name && n.parentId === id)!;
  const button = part("Button");
  expect(part("Menu icon").x - (button.x + button.width)).toBeLessThan(40);
});

it("reflows a plain page of stacked parts on a phone instead of shrinking it", () => {
  const doc = buildTemplate("blank");
  const bar = box("Navbar", { width: 1280, height: 80, stack: "horizontal", primary: "space-between", pad: 40 }, [
    box("Brand", { width: 140, height: 30 }, []),
    box("Links", { width: 900, height: 30, stack: "horizontal" }, []),
  ]);
  const screen = createNode("frame", { parentId: doc.pageIds[0]!, width: 1280, height: 800 });
  applyOps(doc, [{ op: "create", node: screen }]);
  applyOps(doc, buildOps(bar, screen.id, { x: 0, y: 0 }).ops);
  const links = Object.values(doc.nodes).find((n) => n.name === "Links")!;
  applyOps(doc, [{ op: "create", node: createNode("text", { parentId: links.id, characters: "Home", width: 80 }) }]);
  const phone = adapted(doc, screen.id, 390);
  expect(Object.values(phone.nodes).some((n) => n.name === "Menu icon")).toBe(true);
  expect(phone.nodes[links.id]!.visible).toBe(false);
});

it("keeps a stacked header to the left on a phone when it was not centred", () => {
  const doc = buildTemplate("blank");
  const bar = box("Bar", { width: 1280, height: 120, stack: "horizontal", primary: "space-between", counter: "center", pad: 40 }, [
    box("Name", { width: 420, height: 30 }, []),
    box("Menu", { width: 900, height: 30 }, []),
  ]);
  applyOps(doc, buildOps(bar, doc.pageIds[0]!).ops);
  const id = doc.nodes[doc.pageIds[0]!]!.children.at(-1)!;
  const layout = adapted(doc, id, 390).nodes[id]!.layout!;
  expect(layout.direction).toBe("vertical");
  expect(layout.counterAlign).toBe("start");
});

it("draws fields and buttons without sending anything", () => {
  const html = buildSiteFiles(site({ Contact: ["contact"] }))[1]!.html;
  expect(html).toContain("<textarea");
  expect(html).not.toContain("<form");
  expect(html).not.toContain('type="submit"');
  expect(html).toContain("form-action 'none'");
});
