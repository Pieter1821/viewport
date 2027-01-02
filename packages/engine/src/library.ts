import { createDocument, createNode, newId } from "./factory";
import type { NodeId, Purpose, ViewportDocument, ViewportNode } from "./model";
import type { Op } from "./ops";
import { INSERTABLES, websiteParts } from "./components";
import { box, circle, text, type Spec } from "./spec";
import { DocumentStore } from "./store";
import { estimateMeasurer, type TextMeasurer } from "./text";

/** Ready-made elements to drag onto the canvas, and templates to start from. */

export { INSERTABLES };
export { GROUPS, type Group, type Insertable, type Property, type Variant } from "./components";

/** Operations that create an element (and its children). The first one creates the element itself. */
export function buildOps(spec: Spec, parentId: NodeId, at: { x?: number; y?: number; index?: number; id?: NodeId } = {}): { id: NodeId; ops: Op[] } {
  const ops: Op[] = [];
  const add = (s: Spec, parent: NodeId, extra: Partial<ViewportNode>, index?: number) => {
    const node = createNode(s.type, { ...structuredClone(s.props), id: newId("n_"), ...extra, parentId: parent });
    ops.push({ op: "create", node, ...(index === undefined ? {} : { index }) });
    for (const k of s.kids) add(k, node.id, {});
    return node.id;
  };
  const { index, ...position } = at;
  return { id: add(spec, parentId, position, index), ops };
}

export interface Template {
  key: string;
  label: string;
  hint: string;
  purpose?: Purpose;
  frames: () => Spec[];
}

const slide = (name: string, x: number, fill: string, ink: string, title: string, line: string) =>
  box(name, { x, width: 1280, height: 720, stack: "vertical", gap: 24, pad: [200, 100], fill }, [text("Title", title, 80, ink, 700), text("Line", line, 26, ink)]);

export const TEMPLATES: readonly Template[] = [
  { key: "blank", label: "A blank page", hint: "Start from nothing", frames: () => [box("Page", { width: 1280, height: 800, fill: "#FFFFFF" })] },
  { key: "drawing", label: "A drawing", hint: "Brushes and an empty canvas", purpose: "drawing", frames: () => [box("Canvas", { width: 1600, height: 1200, fill: "#FFFFFF" })] },
  { key: "website", label: "A website", hint: "A complete page, from navbar to footer", frames: () => [box("Website", { width: 1440, stack: "vertical", fill: "#FFFFFF" }, [websiteParts.navbar(), websiteParts.hero(), websiteParts.features(), websiteParts.testimonial(), websiteParts.callToAction(), websiteParts.footer()])] },
  {
    key: "social",
    label: "A social post",
    hint: "Square, 1080 × 1080",
    purpose: "post",
    frames: () => [
      box("Social post", { width: 1080, height: 1080, fill: "#0A66FF" }, [
        circle("Circle", 620, "#22D3EE", 610, -160),
        circle("Small circle", 260, "#FFFFFF", 90, 110),
        text("Headline", "Big news.", 150, "#FFFFFF", 800, { x: 90, y: 640 }),
        text("Detail", "Tell people what and when.", 40, "#FFFFFF", 500, { x: 96, y: 840 }),
      ]),
    ],
  },
  {
    key: "presentation",
    label: "A presentation",
    hint: "Three slides",
    purpose: "slides",
    frames: () => [
      slide("Slide 1", 0, "#0B0D12", "#FFFFFF", "Your big idea", "The one thing to remember."),
      slide("Slide 2", 1360, "#FFFFFF", "#0B0D12", "The problem", "Who has it, and what it costs them."),
      slide("Slide 3", 2720, "#0A66FF", "#FFFFFF", "What's next", "The step you want them to take."),
    ],
  },
  {
    key: "document",
    label: "A client document",
    hint: "A4 proposal to share",
    purpose: "document",
    frames: () => [
      box("Proposal", { width: 794, height: 1123, stack: "vertical", gap: 20, pad: 72, fill: "#FFFFFF" }, [
        text("Title", "Proposal", 56, "#0B0D12", 700),
        text("For", "Prepared for your client", 18, "#4B5262"),
        text("Heading 1", "What we will do", 24, "#0B0D12", 600),
        text("Body 1", "Describe the work in plain words, and what they will have at the end.", 16, "#4B5262", 400, { textAutoResize: "height", horizontalSizing: "fill" }),
        text("Heading 2", "When and how much", 24, "#0B0D12", 600),
        text("Body 2", "Give the dates and the price.", 16, "#4B5262", 400, { textAutoResize: "height", horizontalSizing: "fill" }),
      ]),
    ],
  },
  {
    key: "experience",
    label: "A 3D scroll story",
    hint: "Layers that move in depth. Press Preview",
    purpose: "story",
    frames: () => [
      box("Story", { width: 1440, height: 900, fill: "#05060A" }, [
        circle("Far planet", 520, "#1E3A8A", 820, 80),
        circle("Planet", 340, "#0A66FF", 700, 330),
        circle("Moon", 120, "#22D3EE", 1180, 560),
        text("Headline", "Go deeper.", 140, "#FFFFFF", 800, { x: 110, y: 300 }),
        text("Line", "Scroll to move through the layers.", 24, "#B9BFCC", 400, { x: 116, y: 500 }),
      ]),
    ],
  },
];

export function buildTemplate(key: string, measurer: TextMeasurer = estimateMeasurer): ViewportDocument {
  const template = TEMPLATES.find((t) => t.key === key);
  if (!template) throw new Error(`Unknown template ${key}`);
  const doc = createDocument(template.key === "blank" ? "Untitled" : template.label.replace(/^An? /, "My "));
  if (template.purpose) doc.purpose = template.purpose;
  const store = new DocumentStore(doc, measurer);
  const ops = template.frames().flatMap((spec) => buildOps(spec, doc.pageIds[0]!).ops);
  store.transact("Start from template", ops);
  return doc;
}
