import { describe, expect, it } from "vitest";
import { buildPrototype, buildReviewPage, buildShowcase, createDocument, createNode, poseAt, REST, validateDocument, type Animation } from "../src";

function setup(animation?: Animation) {
  const doc = createDocument("t");
  const page = doc.pageIds[0]!;
  const frame = createNode("frame", { parentId: page, width: 400, height: 800 });
  const card = createNode("rectangle", { parentId: frame.id, x: 100, y: 100, width: 200, height: 100, animation });
  doc.nodes[frame.id] = frame;
  doc.nodes[card.id] = card;
  doc.nodes[page]!.children.push(frame.id);
  frame.children.push(card.id);
  return { doc, card };
}
const pop: Animation = { enter: "pop", delay: 200, speed: 1 };

describe("animations", () => {
  it("starts hidden, overshoots like a spring and settles", () => {
    expect(poseAt(pop, 0)).toMatchObject({ scale: 0.4, opacity: 0 });
    const scales = Array.from({ length: 60 }, (_, i) => poseAt(pop, 200 + i * 10).scale);
    expect(Math.max(...scales)).toBeGreaterThan(1);
    expect(poseAt(pop, 2000)).toEqual(REST);
  });

  it("loops", () => {
    expect(poseAt({ loop: "float", delay: 0, speed: 1 }, 1500).y).toBeCloseTo(-12);
    expect(poseAt({ loop: "float", delay: 0, speed: 2 }, 750).y).toBeCloseTo(-12);
  });

  it("moves in prototypes and published pages, and stays still in client review", () => {
    const { doc } = setup({ enter: "rise", loop: "float", delay: 100, speed: 2 });
    for (const html of [buildPrototype(doc), buildShowcase(doc)]) {
      expect(html).toContain('class="enter enter-rise" style="animation-duration:0.35s;animation-delay:0.1s"');
      expect(html).toContain('class="loop loop-float"');
      expect(html).toContain("@keyframes vp-rise");
      expect(html).toContain("prefers-reduced-motion");
    }
    expect(buildReviewPage(doc)).not.toContain("@keyframes vp-");
  });

  it("rejects an unknown preset", () => {
    const { doc } = setup({ enter: "x\"><script>" as never, delay: 0, speed: 1 });
    expect(validateDocument(doc).map((i) => i.message)).toContain("needs a known preset, a delay and a speed");
  });
});
