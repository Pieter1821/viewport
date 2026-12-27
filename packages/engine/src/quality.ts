import { findForms, isHint, isPassword } from "./forms";
import { worldBounds } from "./geometry";
import { colorToHex, hexToColor, type Color, type NodeId, type ViewportDocument, type ViewportNode } from "./model";
import { subtreeIds } from "./ops";
import { publishableFrames } from "./publish";
import { adapted, BREAKPOINTS } from "./responsive";

/** Faults a reviewer would point out, found in the design before anyone has to. */
export interface Finding {
  severity: "fix" | "consider";
  screen: string;
  nodeId: NodeId;
  problem: string;
}

/** Wording that ships with the ready-made parts and should not reach a real site. */
const PLACEHOLDER = /your brand|say what you do|customer's words|one clear sentence|something useful|card title|project name|customer name|their role|headline for this article|click me|say what happens|you@example|your big idea|prepared for your client|describe the work in plain words|give the dates and the price|tell people what and when|the one thing to remember|who has it, and what it costs|the step you want them/i;

const luminance = (c: Color) => {
  const f = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
};
const contrast = (a: Color, b: Color) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

/** The colours behind a layer, from the nearest ancestor that paints. None when it is a picture. */
function behind(doc: ViewportDocument, n: ViewportNode): Color[] {
  for (let id = n.parentId; id; id = doc.nodes[id]!.parentId) {
    const paint = doc.nodes[id]!.fills.find((p) => p.visible !== false);
    if (!paint || doc.nodes[id]!.type === "page") continue;
    if (paint.type === "image") return [];
    if (paint.type === "linear-gradient") return paint.stops.map((s) => s.color);
    if (paint.color.a > 0.5) return [paint.color];
  }
  return [hexToColor("#FFFFFF")!];
}

/** Shapes may bleed off an edge on purpose; words and buttons may not. */
const matters = (n: ViewportNode) => n.type === "text" || n.name === "Button";

const shown = (doc: ViewportDocument, screen: NodeId) =>
  subtreeIds(doc, screen)
    .map((id) => doc.nodes[id]!)
    .filter((n) => {
      for (let c: ViewportNode | undefined = n; c; c = c.parentId ? doc.nodes[c.parentId] : undefined) if (!c.visible) return false;
      return true;
    });

export function checkDesign(doc: ViewportDocument, pageId: NodeId = doc.pageIds[0]!): Finding[] {
  const screens = publishableFrames(doc, pageId).filter((s) => !s.breakpointOf);
  const out: Finding[] = [];
  for (const screen of screens) {
    const add = (severity: Finding["severity"], nodeId: NodeId, problem: string) => out.push({ severity, screen: screen.name, nodeId, problem });
    const layers = shown(doc, screen.id);
    for (const n of layers) {
      if (n.name === "Picture goes here") add("fix", n.id, "Empty picture slot: add a real image or remove it.");
      if (n.type !== "text") continue;
      const words = n.characters ?? "";
      if (PLACEHOLDER.test(words)) add("fix", n.id, `Placeholder wording: “${words.slice(0, 50)}”.`);
      const size = n.textStyle!.fontSize;
      if (size < 12) add("fix", n.id, `Text is ${size}px; use at least 12px.`);
      const ink = n.fills.find((p) => p.type === "solid" && p.visible !== false);
      const grounds = behind(doc, n);
      if (ink?.type === "solid" && grounds.length) {
        const ground = grounds.reduce((worst, c) => (contrast(ink.color, c) < contrast(ink.color, worst) ? c : worst));
        const need = size >= 24 || (size >= 18.66 && Number(n.textStyle!.fontWeight) >= 700) ? 3 : 4.5;
        const ratio = contrast(ink.color, ground);
        if (ratio < need) add("fix", n.id, `Low contrast ${ratio.toFixed(1)}:1 (needs ${need}:1): ${colorToHex(ink.color, false)} on ${colorToHex(ground, false)}.`);
      }
    }
    if (!doc.formsTo) for (const form of findForms(doc, screen.id)) add("fix", form.id, "This form has nowhere to send messages: set where forms go.");
    for (const n of layers) if (n.type === "text" && isHint(doc, n) && isPassword(doc, n)) add("consider", n.id, "Sign-in forms need a server of your own; nothing typed here is sent.");
    if (screen.width > 600) {
      if (!layers.some((n) => n.type === "text" && n.textStyle!.fontSize >= 28)) add("consider", screen.id, "No large heading; visitors cannot tell what the screen is about.");
      const phone = adapted(doc, screen.id, BREAKPOINTS.phone.width);
      const edge = worldBounds(phone, screen.id);
      for (const n of shown(phone, screen.id)) {
        const b = worldBounds(phone, n.id);
        if (b.x + b.width > edge.x + edge.width + 1) add(matters(n) ? "fix" : "consider", n.id, `“${n.name}” is wider than a phone screen.`);
        else if (n.name === "Button" && n.height < 44) add("consider", n.id, `Button is ${Math.round(n.height)}px tall on a phone; 44px is easier to tap.`);
      }
    }
    for (const n of layers) {
      const parent = n.parentId ? doc.nodes[n.parentId] : undefined;
      if (n.id !== screen.id && parent?.type === "frame" && !parent.layout && parent.clipContent !== false && (n.x < -1 || n.x + n.width > parent.width + 1)) add(matters(n) ? "fix" : "consider", n.id, `“${n.name}” is cut off at the side of “${parent.name}”.`);
    }
  }
  return out.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "fix" ? -1 : 1));
}
