import { apply, localMatrix } from "./geometry";
import { createNode } from "./factory";
import type { NodeId, ViewportDocument } from "./model";
import type { Op } from "./ops";

export interface Ungrouped {
  ops: Op[];
  /** What to select afterwards: the freed layers. */
  freed: NodeId[];
}

/**
 * Take a group or frame apart without losing how it looks: its layers stay where
 * they are, and a frame's own fills, strokes and effects stay behind as a
 * background rectangle. Returns null when that cannot be done faithfully.
 */
export function ungroupOps(doc: ViewportDocument, id: NodeId): Ungrouped | null {
  const node = doc.nodes[id];
  if (!node || (node.type !== "group" && node.type !== "frame") || node.locked || !node.children.length) return null;
  const parent = doc.nodes[node.parentId!]!;
  const visible = (p: { visible?: boolean }) => p.visible !== false;
  const hasLook = node.fills.some(visible) || node.strokes.some((s) => visible(s.paint)) || node.effects.some(visible);
  // Auto layout would rearrange the freed layers and the background.
  if (parent.layout && (hasLook || node.layout)) return null;

  const index = parent.children.indexOf(id);
  const ops: Op[] = [];
  if (hasLook) {
    const background = createNode("rectangle", {
      parentId: parent.id,
      name: `${node.name} background`,
      x: node.x,
      y: node.y,
      width: node.width,
      height: node.height,
      rotation: node.rotation,
      opacity: node.opacity,
      visible: node.visible,
      fills: structuredClone(node.fills),
      strokes: structuredClone(node.strokes),
      effects: structuredClone(node.effects),
      cornerRadius: structuredClone(node.cornerRadius),
    });
    ops.push({ op: "create", node: background, index });
  }
  const matrix = localMatrix(node);
  node.children.forEach((childId, i) => {
    const child = doc.nodes[childId]!;
    const at = apply(matrix, { x: child.x, y: child.y });
    ops.push({ op: "move", id: childId, parentId: parent.id, index: index + (hasLook ? 1 : 0) + i });
    ops.push({
      op: "update",
      id: childId,
      set: {
        x: Math.round(at.x * 100) / 100,
        y: Math.round(at.y * 100) / 100,
        rotation: child.rotation + node.rotation,
        opacity: child.opacity * node.opacity,
        visible: child.visible && node.visible,
        // "Fill" only means something inside an auto layout parent.
        ...(!parent.layout && child.horizontalSizing === "fill" ? { horizontalSizing: "fixed" as const } : {}),
        ...(!parent.layout && child.verticalSizing === "fill" ? { verticalSizing: "fixed" as const } : {}),
      },
    });
  });
  ops.push({ op: "delete", id });
  return { ops, freed: [...node.children] };
}
