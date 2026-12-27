import type { NodeId, ViewportDocument, ViewportNode } from "./model";
import type { NodePatch } from "./ops";
import { measureTextNode, type TextMeasurer } from "./text";

/**
 * Auto layout: a flexbox-like model on frames.
 * Two passes: measure (bottom-up, resolves "hug" sizes) then arrange
 * (top-down, resolves "fill" sizes and positions). The result is a set of
 * patches so layout changes join the same transaction and undo cleanly.
 */

type Size = { width: number; height: number };

function flowChildren(doc: ViewportDocument, frame: ViewportNode): ViewportNode[] {
  return frame.children.map((id) => doc.nodes[id]!).filter((c) => c.visible && c.positioning !== "absolute");
}

export class LayoutEngine {
  private patches = new Map<NodeId, NodePatch>();
  private doc: ViewportDocument;
  private measurer: TextMeasurer;

  constructor(doc: ViewportDocument, measurer: TextMeasurer) {
    this.doc = doc;
    this.measurer = measurer;
  }

  /** Current value of a node, including patches computed so far in this run. */
  private view(id: NodeId): ViewportNode {
    const n = this.doc.nodes[id]!;
    const p = this.patches.get(id);
    return p ? ({ ...n, ...p } as ViewportNode) : n;
  }

  private set(id: NodeId, patch: NodePatch) {
    const n = this.view(id);
    const changed: NodePatch = {};
    for (const [k, v] of Object.entries(patch)) {
      const cur = (n as unknown as Record<string, unknown>)[k];
      if (typeof v === "number" && typeof cur === "number" && Math.abs(v - cur) < 0.001) continue;
      (changed as Record<string, unknown>)[k] = v;
    }
    if (Object.keys(changed).length) this.patches.set(id, { ...this.patches.get(id), ...changed });
  }

  /** Intrinsic size of a node, resolving hug on auto layout frames and auto-resizing text. */
  measure(id: NodeId): Size {
    const n = this.view(id);
    if (n.type === "text") return measureTextNode(n, this.measurer);
    if (n.type !== "frame" || !n.layout) return { width: n.width, height: n.height };
    const l = n.layout;
    const kids = flowChildren(this.doc, n);
    const horizontal = l.direction === "horizontal";
    let primary = 0,
      counter = 0;
    const innerW = Math.max(0, n.width - l.padding.left - l.padding.right);
    for (const k of kids) {
      let s = this.measure(k.id);
      // Wrapping text that fills the width of a fixed-width column wraps at that width.
      if (!horizontal && k.horizontalSizing === "fill" && n.horizontalSizing !== "hug") s = this.atWidth(k.id, innerW, s);
      const kp = horizontal ? s.width : s.height;
      const kc = horizontal ? s.height : s.width;
      const fillsPrimary = (horizontal ? k.horizontalSizing : k.verticalSizing) === "fill";
      const fillsCounter = (horizontal ? k.verticalSizing : k.horizontalSizing) === "fill";
      primary += fillsPrimary ? 0 : kp;
      if (!fillsCounter) counter = Math.max(counter, kc);
    }
    primary += Math.max(0, kids.length - 1) * l.gap;
    const padP = horizontal ? l.padding.left + l.padding.right : l.padding.top + l.padding.bottom;
    const padC = horizontal ? l.padding.top + l.padding.bottom : l.padding.left + l.padding.right;
    const hugW = (horizontal ? primary + padP : counter + padC);
    const hugH = (horizontal ? counter + padC : primary + padP);
    return {
      width: n.horizontalSizing === "hug" ? hugW : n.width,
      height: n.verticalSizing === "hug" ? hugH : n.height,
    };
  }

  /** Height of a wrapping ("height" auto-resize) text node at a given width; other nodes keep `fallback`. */
  private atWidth(id: NodeId, width: number, fallback: Size): Size {
    const n = this.view(id);
    if (n.type !== "text" || n.textAutoResize !== "height") return fallback;
    return measureTextNode({ ...n, width }, this.measurer);
  }

  /** Arrange children of an auto layout frame whose own size is already final. */
  arrange(id: NodeId) {
    const n = this.view(id);
    if (n.type !== "frame" || !n.layout) {
      for (const c of n.children) if (this.view(c).layout) this.arrange(c);
      return;
    }
    const l = n.layout;
    const horizontal = l.direction === "horizontal";
    const kids = flowChildren(this.doc, n);
    const innerW = Math.max(0, n.width - l.padding.left - l.padding.right);
    const innerH = Math.max(0, n.height - l.padding.top - l.padding.bottom);
    const innerP = horizontal ? innerW : innerH;
    const innerC = horizontal ? innerH : innerW;

    const sizes = kids.map((k) => {
      const s = this.measure(k.id);
      return { k, p: horizontal ? s.width : s.height, c: horizontal ? s.height : s.width };
    });
    const isFillP = (k: ViewportNode) => (horizontal ? k.horizontalSizing : k.verticalSizing) === "fill";
    const isFillC = (k: ViewportNode) => (horizontal ? k.verticalSizing : k.horizontalSizing) === "fill";
    const fixedTotal = sizes.reduce((s, x) => s + (isFillP(x.k) ? 0 : x.p), 0);
    const gaps = Math.max(0, kids.length - 1) * l.gap;
    const fillCount = sizes.filter((x) => isFillP(x.k)).length;
    const fillSize = fillCount ? Math.max(0, (innerP - fixedTotal - gaps) / fillCount) : 0;
    for (const s of sizes) {
      if (isFillP(s.k)) s.p = fillSize;
      if (isFillC(s.k)) s.c = innerC;
      // Re-measure wrapping text at its final width.
      const w = horizontal ? s.p : s.c;
      const h = this.atWidth(s.k.id, w, { width: w, height: horizontal ? s.c : s.p }).height;
      if (horizontal) s.c = isFillC(s.k) ? s.c : h;
      else s.p = isFillP(s.k) ? s.p : h;
    }
    const used = sizes.reduce((s, x) => s + x.p, 0) + gaps;
    let gap = l.gap;
    let cursor = 0;
    if (l.primaryAlign === "center") cursor = (innerP - used) / 2;
    else if (l.primaryAlign === "end") cursor = innerP - used;
    else if (l.primaryAlign === "space-between" && kids.length > 1)
      gap = (innerP - (used - gaps)) / (kids.length - 1);

    const startP = horizontal ? l.padding.left : l.padding.top;
    const startC = horizontal ? l.padding.top : l.padding.left;
    for (const s of sizes) {
      let offC = 0;
      if (l.counterAlign === "center") offC = (innerC - s.c) / 2;
      else if (l.counterAlign === "end") offC = innerC - s.c;
      const p = startP + cursor;
      const c = startC + offC;
      this.set(s.k.id, horizontal ? { x: p, y: c, width: s.p, height: s.c } : { x: c, y: p, width: s.c, height: s.p });
      cursor += s.p + gap;
    }
    for (const c of n.children) {
      const cn = this.view(c);
      if (cn.type === "frame") this.arrange(c);
    }
  }

  /** Lay out the tree rooted at the outermost auto layout ancestor of each dirty node. */
  run(dirty: Iterable<NodeId>): Map<NodeId, NodePatch> {
    const roots = new Set<NodeId>();
    for (const id of dirty) {
      if (!this.doc.nodes[id]) continue;
      // Climb while the parent is an auto layout frame (its size or arrangement may depend on us).
      let top = id;
      let cur = this.doc.nodes[id];
      while (cur && cur.parentId !== null) {
        const parent = this.doc.nodes[cur.parentId]!;
        if (parent.type !== "frame" || !parent.layout) break;
        top = parent.id;
        cur = parent;
      }
      roots.add(top);
    }
    for (const r of roots) {
      const n = this.view(r);
      if (n.type === "text") {
        const s = measureTextNode(n, this.measurer);
        this.set(r, s);
        continue;
      }
      if (n.type === "frame" && n.layout) this.set(r, this.measure(r));
      this.arrange(r);
    }
    return this.patches;
  }
}
