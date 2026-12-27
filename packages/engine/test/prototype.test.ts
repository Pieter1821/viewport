import { describe, expect, it } from "vitest";
import { buildPrototype, createDocument, createNode, hotspots, startScreen, validateDocument } from "../src";

function setup() {
  const doc = createDocument("t");
  const page = doc.pageIds[0]!;
  const screen = (name: string, x: number) => {
    const n = createNode("frame", { parentId: page, name, x, width: 400, height: 800 });
    doc.nodes[n.id] = n;
    doc.nodes[page]!.children.push(n.id);
    return n;
  };
  const home = screen("Home", 0);
  const about = screen("About", 500);
  const button = createNode("rectangle", { parentId: home.id, x: 100, y: 200, width: 200, height: 80, link: { to: about.id, transition: "slide" } });
  doc.nodes[button.id] = button;
  home.children.push(button.id);
  return { doc, home, about, button };
}

describe("prototype", () => {
  it("places a link relative to its own screen", () => {
    const { doc, home, about, button } = setup();
    expect(hotspots(doc)).toEqual([{ from: button.id, screen: home.id, to: about.id, transition: "slide", area: { x: 100, y: 200, width: 200, height: 80 } }]);
  });

  it("drops links to screens that no longer exist, and hidden ones", () => {
    const { doc, about, button } = setup();
    about.visible = false;
    expect(hotspots(doc)).toEqual([]);
    about.visible = true;
    button.visible = false;
    expect(hotspots(doc)).toEqual([]);
  });

  it("starts on the first screen unless another is marked", () => {
    const { doc, home, about } = setup();
    expect(startScreen(doc)!.id).toBe(home.id);
    about.startScreen = true;
    expect(startScreen(doc)!.id).toBe(about.id);
    expect(buildPrototype(doc)).toContain(`data-start="screen-${about.id}"`);
  });

  it("writes a self-contained page with a tappable area", () => {
    const html = buildPrototype(setup().doc);
    expect(html).toContain('style="left:25%;top:25%;width:50%;height:10%"');
    expect(html).toContain('aria-label="Go to About"');
    expect(html).not.toContain("http://www.w3.org/1999/xhtml");
  });

  it("rejects a malformed link", () => {
    const { doc, button } = setup();
    button.link = { to: 3 as unknown as string, transition: "slide" };
    expect(validateDocument(doc).map((i) => i.message)).toContain("needs a screen to go to and a known transition");
  });
});
