import { scalePath } from "./paths";
import { newId } from "./factory";
import { remapInteractive } from "./states";
import { glyph } from "./parts";
import { buildOps } from "./library";
import { box } from "./spec";
import { colorToHex, type NodeId, type ViewportDocument, type ViewportNode, type TextStyle } from "./model";
import { applyOps, subtreeIds, type NodePatch, type Op } from "./ops";
import { DocumentStore } from "./store";
import { estimateMeasurer, type TextMeasurer } from "./text";

/**
 * Making a design fit a narrower screen.
 *
 * The rules are the ones a designer would reach for first: rows that no longer
 * fit become columns, spacing tightens, big headings shrink, and a navbar's
 * links fold into a menu button. The result is ordinary layers that can be
 * adjusted by hand.
 */

export const BREAKPOINTS = {
  phone: { label: "Phone", width: 390, upTo: 600 },
  tablet: { label: "Tablet", width: 834, upTo: 1100 },
} as const;
export type Breakpoint = keyof typeof BREAKPOINTS;

type Doc = ViewportDocument;

/** Reshape the layer `id`, in place, to be no wider than `width`. */
export function reflow(doc: Doc, id: NodeId, width: number, measurer: TextMeasurer = estimateMeasurer): void {
  const root = doc.nodes[id]!;
  if (root.width <= width) return;
  const narrow = width <= BREAKPOINTS.phone.width + 60;
  fit(doc, root, width, narrow);
  // Fixing the root's width lets everything inside settle around it.
  root.width = width;
  if (root.layout) root.horizontalSizing = "fixed";
  new DocumentStore(doc, measurer).relayoutAll();
}

const flow = (doc: Doc, n: ViewportNode) => n.children.map((c) => doc.nodes[c]!).filter((c) => c.visible && c.positioning !== "absolute");

/** A text style at another size, with its spacing in proportion. */
function resized(s: TextStyle, fontSize: number): TextStyle {
  const k = fontSize / s.fontSize;
  return { ...s, fontSize, letterSpacing: s.letterSpacing * k, lineHeight: typeof s.lineHeight === "number" && s.lineHeight > 4 ? Math.round(s.lineHeight * k) : s.lineHeight };
}

function fitText(n: ViewportNode, avail: number, narrow: boolean) {
  const s = n.textStyle!;
  const limit = narrow ? 28 : 44;
  const big = s.fontSize > limit;
  if (!big && n.width <= avail) return;
  if (big) {
    const size = Math.min(narrow ? 40 : 64, Math.max(limit, Math.round(s.fontSize * (narrow ? 0.62 : 0.8))));
    n.textStyle = resized(s, size);
  }
  // A one-line heading that still fits stays as wide as its words, so it stays centred.
  const shrunk = Math.round(n.width * (n.textStyle!.fontSize / s.fontSize));
  if (n.textAutoResize === "width-and-height" && shrunk <= avail) {
    n.width = shrunk;
    return;
  }
  n.textAutoResize = "height";
  n.width = Math.min(n.width, avail);
  if (n.horizontalSizing === "hug") n.horizontalSizing = "fixed";
}

function fit(doc: Doc, n: ViewportNode, avail: number, narrow: boolean): void {
  if (!n.visible) return;
  if (n.type === "text") return fitText(n, avail, narrow);
  if (n.type === "frame" && n.layout) return fitStack(doc, n, avail, narrow);
  if (n.width <= avail) return;
  if (n.type === "frame" && stacks(doc, n)) return fitStack(doc, n, avail, narrow);
  const k = avail / n.width;
  if (n.type === "frame" || n.type === "group") {
    // Freely placed layers keep their arrangement, scaled down. Pictures stay tall enough to see.
    const height = Math.round(Math.max(n.height * k, Math.min(n.height, 200)));
    const dy = (height - n.height * k) / 2;
    for (const c of n.children) scale(doc, doc.nodes[c]!, k, dy);
    n.width = avail;
    n.height = height;
  } else {
    n.height = Math.max(1, Math.round(n.height * (n.type === "rectangle" && n.height < 8 ? 1 : k)));
    n.width = avail;
  }
}

/**
 * A freely placed frame holding full-width parts one above another is a page of
 * sections. It is given the stack it looks like, so each part reflows instead of
 * the whole being shrunk.
 */
function stacks(doc: Doc, n: ViewportNode): boolean {
  const kids = n.children.map((c) => doc.nodes[c]!).filter((c) => c.visible).sort((a, b) => a.y - b.y);
  if (!kids.some((c) => c.type === "frame" && c.layout && c.width >= n.width * 0.9)) return false;
  if (kids.some((c, i) => i > 0 && c.y < kids[i - 1]!.y + kids[i - 1]!.height - 1)) return false;
  const gaps = kids.slice(1).map((c, i) => c.y - kids[i]!.y - kids[i]!.height);
  const gap = gaps.length ? Math.max(0, Math.round(Math.min(...gaps))) : 0;
  n.children = [...kids.map((c) => c.id), ...n.children.filter((id) => !kids.some((c) => c.id === id))];
  n.layout = { direction: "vertical", gap, padding: { top: Math.max(0, kids[0]!.y), right: 0, bottom: 0, left: 0 }, primaryAlign: "start", counterAlign: "center" };
  n.verticalSizing = "hug";
  return true;
}

function scale(doc: Doc, n: ViewportNode, k: number, dy: number) {
  // A small drawn sign keeps its size, so only its middle moves. A drawing shrinks with everything else.
  const drawing = doc.nodes[n.parentId!]!.children.filter((c) => doc.nodes[c]!.type === "vector").length > 2;
  if (n.type === "vector" && !drawing && Math.max(n.width, n.height) <= 64) {
    n.x = Math.round((n.x + n.width / 2) * k - n.width / 2);
    n.y = Math.round((n.y + n.height / 2) * k - n.height / 2 + dy);
    return;
  }
  n.x = Math.round(n.x * k);
  n.y = Math.round(n.y * k + dy);
  if (n.path) n.path = scalePath(n.path, k, k);
  n.width = Math.max(1, n.path ? n.width * k : Math.round(n.width * k));
  n.height = Math.max(1, n.path ? n.height * k : Math.round(n.height * k));
  if (n.textStyle) n.textStyle = resized(n.textStyle, Math.max(11, Math.round(n.textStyle.fontSize * k)));
  for (const c of n.children) scale(doc, doc.nodes[c]!, k, 0);
}

function fitStack(doc: Doc, n: ViewportNode, avail: number, narrow: boolean) {
  const l = { ...n.layout!, padding: { ...n.layout!.padding } };
  n.layout = l;
  const was = n.width;
  const width = Math.min(n.width, avail);
  const side = narrow ? 20 : 40;
  const end = narrow ? 48 : 72;
  if (was > avail) {
    for (const k of ["left", "right"] as const) l.padding[k] = Math.min(l.padding[k], side);
    for (const k of ["top", "bottom"] as const) l.padding[k] = Math.min(l.padding[k], end);
    l.gap = Math.min(l.gap, narrow ? 24 : 32);
    n.width = width;
    if (n.horizontalSizing === "hug") n.horizontalSizing = "fixed";
  }
  const inner = Math.max(40, width - l.padding.left - l.padding.right);
  let kids = flow(doc, n);
  // In a short line, such as one item of a list, the piece that fills what is left needs only enough room to be read.
  const line = n.height <= 96 && kids.some((c) => c.horizontalSizing !== "fill");
  const need = () => kids.reduce((sum, c) => sum + (line && c.horizontalSizing === "fill" ? Math.min(c.width, 120) : c.width), 0) + Math.max(0, kids.length - 1) * l.gap;

  // Many small equal pieces, such as the days of a week, mean nothing one above the other.
  if (l.direction === "horizontal" && kids.length >= 5 && need() > inner && kids.every((c) => c.type === "frame" && c.horizontalSizing === "fill" && c.height <= 64)) {
    const share = Math.floor((inner - (kids.length - 1) * l.gap) / kids.length);
    if (share >= 32) {
      for (const c of kids) {
        fit(doc, c, share, narrow);
        c.width = share;
      }
      return;
    }
  }

  if (l.direction === "horizontal" && need() > inner) {
    const links = kids.find((c) => c.type === "frame" && /^(links|menu|nav)$/i.test(c.name));
    if (links && n.height <= 140) {
      // A navbar folds its links away behind a menu button.
      links.visible = false;
      // The folded bar is one button tall, and the menu opens right under it.
      for (const k of ["top", "bottom"] as const) l.padding[k] = Math.min(l.padding[k], 12);
      n.height = Math.min(n.height, 64);
      addMenu(doc, n, links, width);
      kids = flow(doc, n);
      // With no room to breathe, the bar's button goes into the menu too.
      const button = kids.find((c) => c.name === "Button");
      const panel = n.children.map((c) => doc.nodes[c]!).find((c) => c.name === "Menu panel");
      if (button && panel && need() + (kids.length - 1) * Math.max(0, 12 - l.gap) > inner) {
        applyOps(doc, [{ op: "move", id: button.id, parentId: panel.id }]);
        panel.height += button.height + 20;
        kids = flow(doc, n);
      }
    }
    if (need() > inner) {
      const share = Math.floor((inner - (kids.length - 1) * l.gap) / kids.length);
      const cards = kids.length > 1 && kids.length <= 4 && share >= 220 && kids.every((c) => c.type === "frame");
      if (cards) {
        for (const c of kids) {
          fit(doc, c, share, narrow);
          c.width = share;
        }
        return;
      }
      // Only a row that was centred across the page stays centred; centring up and down is not that.
      l.counterAlign = l.primaryAlign === "center" ? "center" : "start";
      l.primaryAlign = "start";
      l.direction = "vertical";
      l.gap = Math.min(l.gap, 24);
      n.verticalSizing = "hug";
      for (const c of kids) {
        if (c.verticalSizing === "fill") c.verticalSizing = "fixed";
        // Cards and columns take the whole width once they are stacked.
        if (c.type === "frame" && c.layout && c.width >= 200) c.horizontalSizing = "fill";
      }
    }
  }

  if (l.direction === "vertical") {
    if (was > width && n.verticalSizing !== "hug" && n.height > 120 && kids.length) n.verticalSizing = "hug";
    for (const c of kids) {
      const wide = c.width > inner || c.horizontalSizing === "fill";
      const wrapped = c.type === "text" && c.width > inner;
      fit(doc, c, inner, narrow);
      if (wrapped && l.counterAlign === "center") c.textStyle = { ...c.textStyle!, textAlign: "center" };
      if (wide && c.type !== "text") c.width = inner;
    }
  } else {
    // Still a row: each piece may only be as wide as what the others leave it.
    for (const c of kids) fit(doc, c, Math.max(40, inner - (need() - c.width)), narrow);
  }
  for (const id of n.children) {
    const c = doc.nodes[id]!;
    if (c.positioning !== "absolute") continue;
    fit(doc, c, inner, narrow);
    c.x = Math.min(c.x, Math.max(0, width - c.width));
  }
}

function addMenu(doc: Doc, bar: ViewportNode, links: ViewportNode, width: number) {
  if (bar.children.some((c) => doc.nodes[c]!.name === "Menu icon")) return;
  // The name takes the spare room, so a button stays beside the menu however wide the bar is made.
  const shown = bar.children.map((c) => doc.nodes[c]!).filter((c) => c.visible && c.id !== links.id);
  if (bar.layout?.primaryAlign === "space-between" && shown.length > 1) shown[0]!.horizontalSizing = "fill";
  const items = links.children.map((c) => doc.nodes[c]!).filter((c) => c.type === "text");
  // The button is drawn in the colour of the words it stands in for, so it shows on a dark bar too.
  const ink = items[0]?.fills[0];
  const icon = box("Menu icon", { width: 40, height: 40 }, [glyph("Menu", 22, ink?.type === "solid" ? colorToHex(ink.color) : "#111827", 9, 9)]);
  const button = buildOps(icon, bar.id);
  applyOps(doc, button.ops);

  if (!items.length) return;
  const height = 40 + items.length * 20 + (items.length - 1) * 20;
  const spec = box("Menu panel", { width, height, stack: "vertical", gap: 20, pad: 20, fill: "#FFFFFF", line: "#E5E7EB" }, []);
  spec.props.visible = false;
  spec.props.positioning = "absolute";
  const panel = buildOps(spec, bar.id, { x: 0, y: Math.min(bar.height, 64) });
  applyOps(doc, panel.ops);
  applyOps(
    doc,
    items.map((item): Op => ({ op: "create", node: { ...structuredClone(item), id: newId("n_"), parentId: panel.id, children: [], visible: true } })),
  );
  // The links may have been light on a dark bar; the panel is white.
  for (const c of doc.nodes[panel.id]!.children) doc.nodes[c]!.fills = [{ type: "solid", color: { r: 0.07, g: 0.09, b: 0.15, a: 1 } }];
  bar.clipContent = false;
  bar.states = [...(bar.states ?? []), { name: "Open", changes: { [panel.id]: { visible: true } } }];
  doc.nodes[button.id]!.interactions = [{ trigger: "click", target: bar.id, state: "Open", toggle: true }];
}

/** A copy of the document with one screen reshaped for a narrower device. */
export function adapted(doc: Readonly<Doc>, screenId: NodeId, width: number, measurer?: TextMeasurer): Doc {
  const copy = structuredClone(doc) as Doc;
  reflow(copy, screenId, width, measurer);
  return copy;
}

/** The ops that reshape a placed layer so it fits `width`. */
export function fitOps(doc: Readonly<Doc>, id: NodeId, width: number, measurer?: TextMeasurer): Op[] {
  const next = adapted(doc, id, width, measurer);
  const ops: Op[] = [];
  for (const nid of subtreeIds(next, id)) {
    const before = doc.nodes[nid] as unknown as Record<string, unknown> | undefined;
    const after = next.nodes[nid]!;
    if (!before) {
      ops.push({ op: "create", node: { ...after, children: [] }, index: next.nodes[after.parentId!]!.children.indexOf(nid) });
      continue;
    }
    if (before.parentId !== after.parentId) ops.push({ op: "move", id: nid, parentId: after.parentId!, index: next.nodes[after.parentId!]!.children.indexOf(nid) });
    const set: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(after)) if (k !== "children" && k !== "parentId" && JSON.stringify(v) !== JSON.stringify(before[k])) set[k] = v;
    if (Object.keys(set).length) ops.push({ op: "update", id: nid, set: set as NodePatch });
  }
  return ops;
}

/** An editable phone or tablet version of a screen, placed where `x`,`y` say. */
export function versionOps(doc: Readonly<Doc>, screenId: NodeId, breakpoint: Breakpoint, at: { x: number; y: number }, measurer?: TextMeasurer): { id: NodeId; ops: Op[] } {
  const { width, label } = BREAKPOINTS[breakpoint];
  const next = adapted(doc, screenId, width, measurer);
  const ids = new Map<NodeId, NodeId>();
  for (const from of subtreeIds(next, screenId)) ids.set(from, newId("n_"));
  const ops: Op[] = subtreeIds(next, screenId).map((from) => {
    const n = next.nodes[from]!;
    const id = ids.get(from)!;
    const node: ViewportNode = { ...structuredClone(n), id, parentId: from === screenId ? n.parentId : ids.get(n.parentId!)!, children: [] };
    delete node.source;
    delete node.overrides;
    delete node.reusable;
    delete node.startScreen;
    remapInteractive(node, ids);
    if (from === screenId) Object.assign(node, { x: at.x, y: at.y, name: `${n.name} (${label.toLowerCase()})`, breakpointOf: screenId });
    return { op: "create", node };
  });
  return { id: ids.get(screenId)!, ops };
}
