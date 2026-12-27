import { createDocument, createNode } from "./factory";
import { hexToColor, type ViewportDocument } from "./model";
import { applyOps, type Op } from "./ops";
import { LayoutEngine } from "./layout";
import { estimateMeasurer, type TextMeasurer } from "./text";

const solid = (hex: string, token?: string) => ({ type: "solid" as const, color: hexToColor(hex), ...(token ? { token } : {}) });

/** A small, realistic document: a pricing card built with auto layout and tokens. */
export function buildSampleDocument(measurer: TextMeasurer = estimateMeasurer): ViewportDocument {
  const doc = createDocument("Sample: pricing card");
  const page = doc.pageIds[0]!;
  doc.tokens = {
    color: {
      $type: "color",
      brand: { primary: { $type: "color", $value: "#4F46E5" } },
      text: { default: { $type: "color", $value: "#111827" }, muted: { $type: "color", $value: "#6B7280" } },
      surface: { default: { $type: "color", $value: "#FFFFFF" }, canvas: { $type: "color", $value: "#F3F4F6" } },
    },
    spacing: { sm: { $type: "dimension", $value: { value: 8, unit: "px" } }, md: { $type: "dimension", $value: { value: 16, unit: "px" } }, lg: { $type: "dimension", $value: { value: 24, unit: "px" } } },
    radius: { md: { $type: "dimension", $value: { value: 12, unit: "px" } } },
  };
  const screen = createNode("frame", { parentId: page, name: "Desktop", x: 0, y: 0, width: 1280, height: 800, fills: [solid("#F3F4F6", "color.surface.canvas")] });
  const card = createNode("frame", {
    parentId: screen.id,
    name: "Pricing card",
    x: 480,
    y: 180,
    width: 320,
    height: 10,
    cornerRadius: 12,
    fills: [solid("#FFFFFF", "color.surface.default")],
    strokes: [{ paint: solid("#E5E7EB"), width: 1, align: "inside" }],
    effects: [{ type: "drop-shadow", color: { r: 0, g: 0, b: 0, a: 0.08 }, x: 0, y: 8, blur: 24, spread: 0 }],
    layout: { direction: "vertical", gap: 16, padding: { top: 24, right: 24, bottom: 24, left: 24 }, primaryAlign: "start", counterAlign: "start" },
    horizontalSizing: "fixed",
    verticalSizing: "hug",
    annotation: "Card stretches to its content. Keep at 320px on desktop, full width on mobile.",
  });
  const title = createNode("text", { parentId: card.id, name: "Plan name", characters: "Pro", textStyle: { fontFamily: "Inter", fontSize: 20, fontWeight: 600, lineHeight: 28, letterSpacing: 0, textAlign: "left" }, fills: [solid("#111827", "color.text.default")] });
  const price = createNode("text", { parentId: card.id, name: "Price", characters: "$12 / month", textStyle: { fontFamily: "Inter", fontSize: 36, fontWeight: 700, lineHeight: 44, letterSpacing: -0.5, textAlign: "left" }, fills: [solid("#111827", "color.text.default")] });
  const desc = createNode("text", {
    parentId: card.id,
    name: "Description",
    characters: "Everything in Free, plus unlimited projects and version history.",
    textAutoResize: "height",
    horizontalSizing: "fill",
    textStyle: { fontFamily: "Inter", fontSize: 14, fontWeight: 400, lineHeight: 20, letterSpacing: 0, textAlign: "left" },
    fills: [solid("#6B7280", "color.text.muted")],
  });
  const button = createNode("frame", {
    parentId: card.id,
    name: "Button",
    width: 10,
    height: 44,
    cornerRadius: 8,
    fills: [solid("#4F46E5", "color.brand.primary")],
    layout: { direction: "horizontal", gap: 8, padding: { top: 12, right: 16, bottom: 12, left: 16 }, primaryAlign: "center", counterAlign: "center" },
    horizontalSizing: "fill",
    verticalSizing: "hug",
  });
  const label = createNode("text", { parentId: button.id, name: "Label", characters: "Upgrade", textStyle: { fontFamily: "Inter", fontSize: 15, fontWeight: 600, lineHeight: 20, letterSpacing: 0, textAlign: "center" }, fills: [solid("#FFFFFF")] });
  const badge = createNode("ellipse", { parentId: screen.id, name: "Status dot", x: 772, y: 196, width: 12, height: 12, fills: [solid("#22C55E")] });

  const ops: Op[] = [screen, card, title, price, desc, button, label, badge].map((node) => ({ op: "create", node }));
  applyOps(doc, ops);
  const patches = new LayoutEngine(doc, measurer).run([card.id, label.id, desc.id]);
  applyOps(doc, [...patches].map(([id, set]) => ({ op: "update" as const, id, set })));
  return doc;
}

/** Synthetic stress document: `frames` frames each holding `perFrame` mixed shapes. */
export function buildStressDocument(frames: number, perFrame: number): ViewportDocument {
  const doc = createDocument(`Stress ${frames}x${perFrame}`);
  const page = doc.pageIds[0]!;
  const ops: Op[] = [];
  const cols = Math.ceil(Math.sqrt(frames));
  for (let f = 0; f < frames; f++) {
    const frame = createNode("frame", { parentId: page, name: `Frame ${f + 1}`, x: (f % cols) * 1500, y: Math.floor(f / cols) * 1000, width: 1440, height: 900 });
    ops.push({ op: "create", node: frame });
    for (let i = 0; i < perFrame; i++) {
      const kind = i % 3 === 0 ? "rectangle" : i % 3 === 1 ? "ellipse" : "text";
      const node = createNode(kind, {
        parentId: frame.id,
        x: (i * 37) % 1380,
        y: (i * 53) % 860,
        width: 40 + (i % 5) * 10,
        height: 24 + (i % 4) * 8,
        ...(kind === "text" ? { characters: `Label ${i}`, textAutoResize: "none" as const } : { fills: [solid(["#4F46E5", "#22C55E", "#F59E0B", "#EF4444"][i % 4]!)] }),
      });
      ops.push({ op: "create", node });
    }
  }
  applyOps(doc, ops);
  return doc;
}
