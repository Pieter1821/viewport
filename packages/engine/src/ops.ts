import { scalePath } from "./paths";
import { isContainer, type Asset, type NodeId, type TokenGroup, type ViewportDocument, type ViewportNode } from "./model";
import { validateNodeShape, type ValidationIssue } from "./validate";

/**
 * Ops are the only way a document changes. Each op applied returns the ops
 * that exactly undo it, which gives undo/redo, rollback of failed
 * transactions and agent previews from one mechanism.
 */
export type Op =
  | { op: "create"; node: ViewportNode; index?: number }
  | { op: "delete"; id: NodeId }
  | { op: "update"; id: NodeId; set: NodePatch }
  | { op: "move"; id: NodeId; parentId: NodeId; index?: number }
  | { op: "setTokens"; tokens: TokenGroup }
  | { op: "putAsset"; asset: Asset }
  | { op: "removeAsset"; id: string }
  | { op: "renameDocument"; name: string }
  | { op: "setDarkColours"; colours: Record<string, string> };

/** Fields an update may change. Structure (id, type, parent, children) changes only via create/move/delete. */
export type NodePatch = Partial<Omit<ViewportNode, "id" | "type" | "parentId" | "children">>;

const STRUCTURAL_KEYS = new Set(["id", "type", "parentId", "children"]);

export class OpError extends Error {
  readonly issues: ValidationIssue[];
  constructor(message: string, issues: ValidationIssue[] = []) {
    super(message);
    this.name = "OpError";
    this.issues = issues;
  }
}

function getNode(doc: ViewportDocument, id: NodeId): ViewportNode {
  const n = doc.nodes[id];
  if (!n) throw new OpError(`Node ${id} does not exist`);
  return n;
}

function isAncestor(doc: ViewportDocument, maybeAncestor: NodeId, id: NodeId): boolean {
  let cur = doc.nodes[id];
  while (cur && cur.parentId !== null) {
    if (cur.parentId === maybeAncestor) return true;
    cur = doc.nodes[cur.parentId];
  }
  return false;
}

function clampIndex(index: number | undefined, length: number): number {
  if (index === undefined || index < 0 || index > length) return length;
  return Math.floor(index);
}

/** Collect a subtree in parent-before-child order. */
export function subtreeIds(doc: ViewportDocument, id: NodeId): NodeId[] {
  const out: NodeId[] = [];
  const walk = (nid: NodeId) => {
    out.push(nid);
    for (const c of doc.nodes[nid]?.children ?? []) walk(c);
  };
  walk(id);
  return out;
}

/**
 * Apply one op in place. Returns its inverse ops (to be applied in order).
 * Throws OpError and leaves the document unchanged if the op is invalid.
 */
export function applyOp(doc: ViewportDocument, op: Op): Op[] {
  switch (op.op) {
    case "create": {
      const node = structuredClone(op.node);
      if (doc.nodes[node.id]) throw new OpError(`Node ${node.id} already exists`);
      if (node.children.length) throw new OpError("Create nodes without children, then create the children");
      const issues = validateNodeShape(node);
      if (issues.length) throw new OpError(`Invalid node ${node.id}`, issues);
      if (node.type === "page") {
        if (node.parentId !== null) throw new OpError("Pages cannot have a parent");
        const idx = clampIndex(op.index, doc.pageIds.length);
        doc.nodes[node.id] = node;
        doc.pageIds.splice(idx, 0, node.id);
        return [{ op: "delete", id: node.id }];
      }
      const parent = getNode(doc, node.parentId!);
      if (!isContainer(parent)) throw new OpError(`${parent.type} ${parent.id} cannot contain children`);
      const idx = clampIndex(op.index, parent.children.length);
      doc.nodes[node.id] = node;
      parent.children.splice(idx, 0, node.id);
      return [{ op: "delete", id: node.id }];
    }

    case "delete": {
      const node = getNode(doc, op.id);
      if (node.type === "page" && doc.pageIds.length === 1) throw new OpError("A document needs at least one page");
      const ids = subtreeIds(doc, op.id);
      // Inverse recreates parent first, then children in their original order.
      const inverse: Op[] = ids.map((id) => {
        const n = doc.nodes[id]!;
        const siblings = n.parentId === null ? doc.pageIds : doc.nodes[n.parentId]!.children;
        return { op: "create", node: { ...structuredClone(n), children: [] }, index: siblings.indexOf(id) };
      });
      if (node.parentId === null) doc.pageIds.splice(doc.pageIds.indexOf(op.id), 1);
      else {
        const parent = doc.nodes[node.parentId]!;
        parent.children.splice(parent.children.indexOf(op.id), 1);
      }
      for (const id of ids) delete doc.nodes[id];
      return inverse;
    }

    case "update": {
      const node = getNode(doc, op.id);
      for (const k of Object.keys(op.set)) {
        if (STRUCTURAL_KEYS.has(k)) throw new OpError(`Use create/move/delete to change ${k}`);
      }
      // A drawn shape is stretched with its box.
      const set: NodePatch = node.type === "vector" && op.set.path === undefined && (op.set.width !== undefined || op.set.height !== undefined) ? { ...op.set, path: scalePath(node.path ?? "", (op.set.width ?? node.width) / node.width, (op.set.height ?? node.height) / node.height) } : op.set;
      const before: Record<string, unknown> = {};
      for (const k of Object.keys(set)) before[k] = structuredClone((node as unknown as Record<string, unknown>)[k]);
      const next = { ...node, ...structuredClone(set) } as ViewportNode;
      // Keys explicitly set to undefined are removed.
      for (const [k, v] of Object.entries(op.set)) if (v === undefined) delete (next as unknown as Record<string, unknown>)[k];
      const issues = validateNodeShape(next);
      if (issues.length) throw new OpError(`Invalid update to ${op.id}`, issues);
      doc.nodes[op.id] = next;
      return [{ op: "update", id: op.id, set: before as NodePatch }];
    }

    case "move": {
      const node = getNode(doc, op.id);
      if (node.type === "page") throw new OpError("Pages cannot be moved into other nodes");
      const target = getNode(doc, op.parentId);
      if (!isContainer(target)) throw new OpError(`${target.type} ${target.id} cannot contain children`);
      if (op.parentId === op.id || isAncestor(doc, op.id, op.parentId))
        throw new OpError("Cannot move a node into itself or its descendants");
      const oldParent = doc.nodes[node.parentId!]!;
      const oldIndex = oldParent.children.indexOf(op.id);
      oldParent.children.splice(oldIndex, 1);
      const idx = clampIndex(op.index, target.children.length);
      target.children.splice(idx, 0, op.id);
      doc.nodes[op.id] = { ...node, parentId: op.parentId };
      return [{ op: "move", id: op.id, parentId: oldParent.id, index: oldIndex }];
    }

    case "setTokens": {
      const before = structuredClone(doc.tokens);
      doc.tokens = structuredClone(op.tokens);
      return [{ op: "setTokens", tokens: before }];
    }

    case "putAsset": {
      const before = doc.assets[op.asset.id];
      doc.assets[op.asset.id] = structuredClone(op.asset);
      return before ? [{ op: "putAsset", asset: before }] : [{ op: "removeAsset", id: op.asset.id }];
    }

    case "removeAsset": {
      const before = doc.assets[op.id];
      if (!before) throw new OpError(`Asset ${op.id} does not exist`);
      const users = Object.values(doc.nodes).filter((n) => n.assetId === op.id || n.scene?.assetId === op.id);
      if (users.length) throw new OpError(`Asset ${op.id} is still used by ${users.length} node(s)`);
      delete doc.assets[op.id];
      return [{ op: "putAsset", asset: before }];
    }

    case "setDarkColours": {
      const before = { ...doc.darkColours };
      doc.darkColours = { ...op.colours };
      return [{ op: "setDarkColours", colours: before }];
    }

    case "renameDocument": {
      const before = doc.name;
      doc.name = op.name;
      return [{ op: "renameDocument", name: before }];
    }

    default:
      throw new OpError(`Unknown op ${(op as { op: string }).op}`);
  }
}

/**
 * Apply ops atomically: either all succeed or the document is restored.
 * Returns the combined inverse (apply in order to undo everything).
 */
export function applyOps(doc: ViewportDocument, ops: Op[]): Op[] {
  const inverses: Op[][] = [];
  try {
    for (const op of ops) inverses.push(applyOp(doc, op));
  } catch (err) {
    for (let i = inverses.length - 1; i >= 0; i--) for (const inv of inverses[i]!) applyOp(doc, inv);
    if (err instanceof OpError) throw err;
    throw new OpError(String(err));
  }
  return inverses.reverse().flat();
}

