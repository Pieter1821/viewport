import { newId } from "./factory";
import type { NodeId, ViewportDocument, ViewportNode } from "./model";
import { subtreeIds, type NodePatch, type Op } from "./ops";

/**
 * Your own reusable components.
 *
 * Any layer can be marked reusable: that one is the original. A copy is made of
 * ordinary layers, each remembering which layer of the original it mirrors, so
 * drawing, export and publishing need to know nothing about components. When
 * the original changes, copies follow, except for what was changed on the copy.
 */

type Doc = Readonly<ViewportDocument>;

/** Never copied from the original. */
const OWN = new Set(["id", "type", "parentId", "children", "source", "overrides", "reusable", "startScreen"]);
/** The copy's outer layer also keeps where it is and what it is called. */
const PLACEMENT = new Set(["x", "y", "positioning", "rotation", "name"]);

export const reusables = (doc: Doc): ViewportNode[] => Object.values(doc.nodes).filter((n) => n.reusable);

/** The outer layer of the copy that `id` belongs to, and the original it follows. */
export function copyOf(doc: Doc, id: NodeId): { root: ViewportNode; original: ViewportNode } | null {
  for (let n = doc.nodes[id]; n; n = n.parentId ? doc.nodes[n.parentId] : undefined!) {
    const original = n.source ? doc.nodes[n.source] : undefined;
    if (original?.reusable) return { root: n, original };
  }
  return null;
}

export const copiesOf = (doc: Doc, originalId: NodeId): ViewportNode[] => Object.values(doc.nodes).filter((n) => n.source === originalId && doc.nodes[originalId]?.reusable);

const inside = (doc: Doc, id: NodeId, ancestor: NodeId) => {
  for (let n = doc.nodes[id]; n; n = n.parentId ? doc.nodes[n.parentId] : undefined!) if (n.id === ancestor) return true;
  return false;
};

/** One layer of a copy, mirroring `from`. */
function mirror(from: ViewportNode, id: NodeId, parentId: NodeId): ViewportNode {
  const node: ViewportNode = { ...structuredClone(from), id, parentId, children: [], source: from.id };
  delete node.reusable;
  delete node.startScreen;
  delete node.overrides;
  return node;
}

/** Place a copy of an original. A component cannot be put inside itself. */
export function copyOps(doc: Doc, originalId: NodeId, parentId: NodeId, at: { x: number; y: number; index?: number }): { id: NodeId; ops: Op[] } | null {
  const original = doc.nodes[originalId];
  if (!original?.reusable || inside(doc, parentId, originalId)) return null;
  const ids = new Map<NodeId, NodeId>();
  const ops: Op[] = subtreeIds(doc as ViewportDocument, originalId).map((from) => {
    const id = newId("n_");
    ids.set(from, id);
    const node = mirror(doc.nodes[from]!, id, from === originalId ? parentId : ids.get(doc.nodes[from]!.parentId!)!);
    if (from !== originalId) return { op: "create", node };
    node.x = at.x;
    node.y = at.y;
    delete node.positioning;
    return { op: "create", node, index: at.index };
  });
  return { id: ids.get(originalId)!, ops };
}

/** Cut a copy loose so it no longer follows. */
export const detachOps = (doc: Doc, rootId: NodeId): Op[] =>
  subtreeIds(doc as ViewportDocument, rootId)
    .filter((id) => doc.nodes[id]!.source)
    .map((id) => ({ op: "update", id, set: { source: undefined, overrides: undefined } }));

/** Forget everything changed on a copy, so it matches the original again. */
export const resetOps = (doc: Doc, rootId: NodeId): Op[] =>
  subtreeIds(doc as ViewportDocument, rootId)
    .filter((id) => doc.nodes[id]!.overrides)
    .map((id) => ({ op: "update", id, set: { overrides: undefined } }));

/** Add to `ops` a note of which properties are being changed on copies, so syncing leaves them alone. */
export function withOverrides(doc: Doc, ops: Op[]): Op[] {
  const marks = new Map<NodeId, Set<string>>();
  for (const op of ops) {
    if (op.op !== "update") continue;
    const n = doc.nodes[op.id];
    if (!n?.source || "source" in op.set || "overrides" in op.set) continue;
    const keys = Object.keys(op.set).filter((k) => !OWN.has(k));
    const mine = marks.get(op.id) ?? new Set(n.overrides);
    for (const k of keys) mine.add(k);
    if (mine.size > (n.overrides?.length ?? 0)) marks.set(op.id, mine);
  }
  return marks.size ? [...ops, ...[...marks].map(([id, keys]): Op => ({ op: "update", id, set: { overrides: [...keys] } }))] : ops;
}

/** The ops that bring copies up to date after the layers in `changed` were edited. */
export function syncOps(doc: Doc, changed: Set<NodeId>): Op[] {
  const touched = new Set<NodeId>();
  for (const id of changed) {
    // A copy that was just reset or restored must be brought up to date too.
    const copy = copyOf(doc, id);
    if (copy && doc.nodes[id] && !doc.nodes[id]!.overrides) touched.add(copy.original.id);
    for (let n = doc.nodes[id]; n; n = n.parentId ? doc.nodes[n.parentId] : undefined!) if (n.reusable) touched.add(n.id);
  }
  return [...touched].flatMap((originalId) => copiesOf(doc, originalId).flatMap((root) => syncCopy(doc, doc.nodes[originalId]!, root)));
}

function syncCopy(doc: Doc, original: ViewportNode, root: ViewportNode): Op[] {
  const ops: Op[] = [];
  const existing = new Map<NodeId, ViewportNode>();
  for (const id of subtreeIds(doc as ViewportDocument, root.id)) {
    const n = doc.nodes[id]!;
    if (n.source) existing.set(n.source, n);
  }
  const wanted = new Set(subtreeIds(doc as ViewportDocument, original.id));

  // Layers removed from the original leave the copy too. Layers added by hand to the copy stay.
  const gone = new Set<NodeId>();
  for (const [source, n] of existing) {
    if (wanted.has(source) && doc.nodes[source]!.type === n.type) continue;
    if (n.id === root.id) continue;
    existing.delete(source);
    if (![...gone].some((g) => inside(doc, n.id, g))) {
      gone.add(n.id);
      ops.push({ op: "delete", id: n.id });
    }
  }

  const walk = (from: ViewportNode, copy: ViewportNode, isRoot: boolean, fresh: boolean) => {
    if (!fresh) {
      const set: Record<string, unknown> = {};
      const a = from as unknown as Record<string, unknown>;
      const b = copy as unknown as Record<string, unknown>;
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if (OWN.has(key) || (isRoot && PLACEMENT.has(key)) || copy.overrides?.includes(key)) continue;
        if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) set[key] = a[key];
      }
      if (Object.keys(set).length) ops.push({ op: "update", id: copy.id, set: set as NodePatch });
    }
    from.children.forEach((childId, index) => {
      const child = doc.nodes[childId]!;
      const found = existing.get(childId);
      if (found && !gone.has(found.id)) {
        if (found.parentId !== copy.id || copy.children.indexOf(found.id) !== index) ops.push({ op: "move", id: found.id, parentId: copy.id, index });
        walk(child, found, false, false);
      } else {
        const made = mirror(child, newId("n_"), copy.id);
        ops.push({ op: "create", node: made, index });
        walk(child, made, false, true);
      }
    });
  };
  walk(original, root, true, false);
  return ops;
}
