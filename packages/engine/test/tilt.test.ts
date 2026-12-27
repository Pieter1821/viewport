import { describe, expect, it } from "vitest";
import { buildReviewPage, buildShowcase, createDocument, createNode, inspectNode, project, validateDocument, type Tilt } from "../src";

const tilt = (x: number, y: number): Tilt => ({ x, y, perspective: 1000 });

function setup(t?: Tilt) {
  const doc = createDocument("t");
  const page = doc.pageIds[0]!;
  const frame = createNode("frame", { parentId: page, width: 800, height: 600 });
  const card = createNode("rectangle", { parentId: frame.id, x: 200, y: 150, width: 400, height: 300, tilt: t });
  doc.nodes[frame.id] = frame;
  doc.nodes[card.id] = card;
  doc.nodes[page]!.children.push(frame.id);
  frame.children.push(card.id);
  return { doc, card: card.id };
}

describe("3D tilt", () => {
  it("keeps the centre still and leaves a flat layer alone", () => {
    expect(project(tilt(30, -20), 400, 300, { x: 200, y: 150 })).toEqual({ x: 200, y: 150 });
    expect(project(tilt(0, 0), 400, 300, { x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
  });

  it("makes the near edge longer than the far one", () => {
    // A positive turn about the vertical axis brings the left edge forward, as in CSS.
    const height = (x: number) => project(tilt(0, 30), 400, 300, { x, y: 300 }).y - project(tilt(0, 30), 400, 300, { x, y: 0 }).y;
    expect(height(0)).toBeGreaterThan(300);
    expect(height(400)).toBeLessThan(300);
  });

  it("reaches developer CSS, published pages and client review", () => {
    const { doc, card } = setup(tilt(10, -25));
    expect(inspectNode(doc, card).css).toContain("transform: perspective(1000px) rotateX(10deg) rotateY(-25deg)");
    for (const html of [buildShowcase(doc), buildReviewPage(doc)]) expect(html).toMatch(/transform:perspective\([^;"]*cqw\) rotateX\(10deg\) rotateY\(-25deg\)/);
  });

  it("adds nothing when flat, and rejects values that are not numbers", () => {
    expect(buildShowcase(setup().doc)).not.toContain("rotateY(-");
    const { doc } = setup({ x: "0;}" as unknown as number, y: 0, perspective: 1000 });
    expect(validateDocument(doc).map((i) => i.message)).toContain("needs numbers for x, y and a positive perspective");
  });
});
