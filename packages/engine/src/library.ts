import { createDocument, createNode, newId } from "./factory";
import { hexToColor, type NodeId, type NodeType, type ViewportDocument, type ViewportNode } from "./model";
import type { Op } from "./ops";
import { DocumentStore } from "./store";
import { estimateMeasurer, type TextMeasurer } from "./text";

/** Ready-made elements to drag onto the canvas, and templates to start from. */

interface Spec {
  type: NodeType;
  props: Partial<ViewportNode>;
  kids: Spec[];
}

const solid = (hex: string) => ({ type: "solid" as const, color: hexToColor(hex) });

function text(name: string, characters: string, size: number, color: string, weight = 400, props: Partial<ViewportNode> = {}): Spec {
  return {
    type: "text",
    kids: [],
    props: {
      name,
      characters,
      fills: [solid(color)],
      textStyle: { fontFamily: "Inter", fontSize: size, fontWeight: weight, lineHeight: Math.round(size * (size > 32 ? 1.12 : 1.45)), letterSpacing: size > 32 ? -size * 0.025 : 0, textAlign: "left" },
      ...props,
    },
  };
}

interface Box {
  width?: number;
  height?: number;
  x?: number;
  y?: number;
  fill?: string;
  radius?: number;
  /** Stack the children with this gap and padding. */
  stack?: "vertical" | "horizontal";
  gap?: number;
  pad?: number | [number, number];
  align?: "start" | "center";
}

function box(name: string, o: Box, kids: Spec[] = []): Spec {
  const [py, px] = Array.isArray(o.pad) ? o.pad : [o.pad ?? 0, o.pad ?? 0];
  return {
    type: "frame",
    kids,
    props: {
      name,
      x: o.x ?? 0,
      y: o.y ?? 0,
      width: o.width ?? 100,
      height: o.height ?? 100,
      fills: o.fill ? [solid(o.fill)] : [],
      cornerRadius: o.radius ?? 0,
      ...(o.stack
        ? {
            layout: { direction: o.stack, gap: o.gap ?? 0, padding: { top: py, right: px, bottom: py, left: px }, primaryAlign: o.align ?? "start", counterAlign: o.align ?? "start" },
            horizontalSizing: o.width ? ("fixed" as const) : ("hug" as const),
            verticalSizing: o.height ? ("fixed" as const) : ("hug" as const),
          }
        : {}),
    },
  };
}

const circle = (name: string, size: number, color: string, x = 0, y = 0): Spec => ({ type: "ellipse", kids: [], props: { name, width: size, height: size, x, y, fills: [solid(color)] } });

const button = (label: string, fill = "#0A66FF", ink = "#FFFFFF") => box("Button", { stack: "horizontal", pad: [14, 26], radius: 999, fill, align: "center" }, [text("Button label", label, 16, ink, 600)]);

const card = (title: string, body: string) =>
  box("Card", { width: 360, stack: "vertical", gap: 12, pad: 32, radius: 20, fill: "#F2F4F7" }, [text("Card title", title, 24, "#0B0D12", 600), text("Card text", body, 16, "#4B5262", 400, { textAutoResize: "height", horizontalSizing: "fill" })]);

const hero = () =>
  box("Hero section", { width: 1440, stack: "vertical", gap: 28, pad: [140, 120], fill: "#0B0D12", align: "start" }, [
    text("Headline", "Say what you do.", 96, "#FFFFFF", 700),
    text("Supporting line", "One clear sentence about why it matters to your visitor.", 22, "#B9BFCC"),
    button("Get in touch"),
  ]);
const features = () =>
  box("Feature section", { width: 1440, stack: "horizontal", gap: 30, pad: [100, 150], fill: "#FFFFFF" }, [
    card("Made for you", "Describe the first thing people get from working with you."),
    card("Quick to start", "Explain how little it takes to begin."),
    card("Here to help", "Tell them who answers when they get stuck."),
  ]);
const footer = () =>
  box("Footer section", { width: 1440, stack: "vertical", gap: 16, pad: [96, 120], fill: "#0A66FF" }, [text("Closing line", "Let's make something.", 56, "#FFFFFF", 700), text("Contact", "hello@yourname.com", 20, "#FFFFFF")]);

export interface Insertable {
  key: string;
  label: string;
  /** Sections stack down a web page instead of landing where dropped. */
  section?: boolean;
  spec: () => Spec;
}

export const INSERTABLES: readonly Insertable[] = [
  { key: "heading", label: "Heading", spec: () => text("Heading", "Your heading", 48, "#0B0D12", 700) },
  { key: "text", label: "Text", spec: () => text("Text", "Double-click to edit this text", 18, "#0B0D12") },
  { key: "button", label: "Button", spec: () => button("Click me") },
  { key: "box", label: "Box", spec: () => ({ type: "rectangle", kids: [], props: { name: "Box", width: 200, height: 140, cornerRadius: 16, fills: [solid("#0A66FF")] } }) },
  { key: "circle", label: "Circle", spec: () => circle("Circle", 140, "#22D3EE") },
  { key: "card", label: "Card", spec: () => card("Card title", "Say something useful in a sentence or two.") },
  { key: "hero", label: "Big intro", section: true, spec: hero },
  { key: "features", label: "Three cards", section: true, spec: features },
  { key: "footer", label: "Footer", section: true, spec: footer },
];

/** Operations that create an element (and its children). The first one creates the element itself. */
export function buildOps(spec: Spec, parentId: NodeId, at: { x?: number; y?: number; index?: number } = {}): { id: NodeId; ops: Op[] } {
  const ops: Op[] = [];
  const add = (s: Spec, parent: NodeId, extra: Partial<ViewportNode>, index?: number) => {
    const node = createNode(s.type, { ...structuredClone(s.props), ...extra, id: newId("n_"), parentId: parent });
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
  frames: () => Spec[];
}

const slide = (name: string, x: number, fill: string, ink: string, title: string, line: string) =>
  box(name, { x, width: 1280, height: 720, stack: "vertical", gap: 24, pad: [200, 100], fill }, [text("Title", title, 80, ink, 700), text("Line", line, 26, ink)]);

export const TEMPLATES: readonly Template[] = [
  { key: "website", label: "A website", hint: "Intro, three cards and a footer", frames: () => [box("Website", { width: 1440, stack: "vertical", fill: "#FFFFFF" }, [hero(), features(), footer()])] },
  {
    key: "social",
    label: "A social post",
    hint: "Square, 1080 × 1080",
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
  { key: "blank", label: "A blank page", hint: "Start from nothing", frames: () => [box("Page", { width: 1280, height: 800, fill: "#FFFFFF" })] },
];

export function buildTemplate(key: string, measurer: TextMeasurer = estimateMeasurer): ViewportDocument {
  const template = TEMPLATES.find((t) => t.key === key);
  if (!template) throw new Error(`Unknown template ${key}`);
  const doc = createDocument(template.key === "blank" ? "Untitled" : template.label.replace(/^An? /, "My "));
  const store = new DocumentStore(doc, measurer);
  const ops = template.frames().flatMap((spec) => buildOps(spec, doc.pageIds[0]!).ops);
  store.transact("Start from template", ops);
  return doc;
}
