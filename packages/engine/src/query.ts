import type { NodeId, NodeType, ViewportDocument, ViewportNode } from "./model";
import { flattenTokens } from "./tokens";

/**
 * Compact, bounded views of a document for agents and the CLI.
 * Defaults are small on purpose: callers ask for more detail explicitly.
 */

export interface DocumentSummary {
  id: string;
  name: string;
  schemaVersion: number;
  updatedAt: string;
  nodeCount: number;
  countsByType: Partial<Record<NodeType, number>>;
  tokenCount: number;
  assetCount: number;
  pages: {
    id: NodeId;
    name: string;
    nodeCount: number;
    topLevel: { id: NodeId; name: string; type: NodeType; width: number; height: number }[];
    topLevelTruncated: number;
  }[];
}

export function summarizeDocument(doc: ViewportDocument, maxTopLevel = 25): DocumentSummary {
  const countsByType: Partial<Record<NodeType, number>> = {};
  for (const n of Object.values(doc.nodes)) countsByType[n.type] = (countsByType[n.type] ?? 0) + 1;
  const countSubtree = (id: NodeId): number => 1 + (doc.nodes[id]?.children ?? []).reduce((s, c) => s + countSubtree(c), 0);
  return {
    id: doc.id,
    name: doc.name,
    schemaVersion: doc.schemaVersion,
    updatedAt: doc.updatedAt,
    nodeCount: Object.keys(doc.nodes).length,
    countsByType,
    tokenCount: flattenTokens(doc.tokens).length,
    assetCount: Object.keys(doc.assets).length,
    pages: doc.pageIds.map((pid) => {
      const p = doc.nodes[pid]!;
      return {
        id: pid,
        name: p.name,
        nodeCount: countSubtree(pid) - 1,
        topLevel: p.children.slice(0, maxTopLevel).map((c) => {
          const n = doc.nodes[c]!;
          return { id: n.id, name: n.name, type: n.type, width: round(n.width), height: round(n.height) };
        }),
        topLevelTruncated: Math.max(0, p.children.length - maxTopLevel),
      };
    }),
  };
}

export interface TreeNode {
  id: NodeId;
  type: NodeType;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  hidden?: true;
  layout?: string;
  text?: string;
  children?: TreeNode[];
  /** Children not shown because of depth or limit. */
  omittedChildren?: number;
}

export interface TreeOptions {
  depth?: number;
  /** Maximum nodes in the whole response. */
  limit?: number;
  includeHidden?: boolean;
}

const round = (v: number) => +v.toFixed(2);

/** Depth- and size-limited outline. Reports what was left out so agents can drill down. */
export function documentTree(doc: ViewportDocument, rootId: NodeId, opts: TreeOptions = {}): { tree: TreeNode; returned: number; truncated: boolean } {
  const depth = opts.depth ?? 2;
  const limit = opts.limit ?? 200;
  let count = 0;
  let truncated = false;
  const build = (id: NodeId, d: number): TreeNode => {
    const n = doc.nodes[id]!;
    count++;
    const t: TreeNode = { id, type: n.type, name: n.name, x: round(n.x), y: round(n.y), width: round(n.width), height: round(n.height) };
    if (!n.visible) t.hidden = true;
    if (n.layout) t.layout = `${n.layout.direction} gap ${n.layout.gap}`;
    if (n.type === "text") t.text = (n.characters ?? "").slice(0, 80);
    const kids = n.children.filter((c) => opts.includeHidden || doc.nodes[c]!.visible);
    if (kids.length) {
      if (d >= depth) {
        t.omittedChildren = kids.length;
        truncated = true;
      } else {
        t.children = [];
        for (const c of kids) {
          if (count >= limit) {
            t.omittedChildren = kids.length - t.children.length;
            truncated = true;
            break;
          }
          t.children.push(build(c, d + 1));
        }
      }
    }
    return t;
  };
  if (!doc.nodes[rootId]) throw new Error(`Node ${rootId} does not exist`);
  const tree = build(rootId, 0);
  return { tree, returned: count, truncated };
}

export interface SearchOptions {
  type?: NodeType;
  pageId?: NodeId;
  limit?: number;
}

/** Case-insensitive search on names and text content. */
export function searchNodes(doc: ViewportDocument, query: string, opts: SearchOptions = {}) {
  const q = query.toLowerCase();
  const limit = opts.limit ?? 50;
  const results: { id: NodeId; type: NodeType; name: string; pageId: NodeId; match: "name" | "text"; text?: string }[] = [];
  let total = 0;
  const pages = opts.pageId ? [opts.pageId] : doc.pageIds;
  for (const pid of pages) {
    const walk = (id: NodeId) => {
      const n = doc.nodes[id]!;
      if (id !== pid && (!opts.type || n.type === opts.type)) {
        const inName = n.name.toLowerCase().includes(q);
        const inText = n.type === "text" && (n.characters ?? "").toLowerCase().includes(q);
        if (inName || inText) {
          total++;
          if (results.length < limit)
            results.push({ id, type: n.type, name: n.name, pageId: pid, match: inName ? "name" : "text", ...(n.type === "text" ? { text: (n.characters ?? "").slice(0, 80) } : {}) });
        }
      }
      for (const c of n.children) walk(c);
    };
    walk(pid);
  }
  return { results, total, truncated: total > results.length };
}

/** Node with default-valued fields removed, for compact agent output. */
export function compactNode(n: ViewportNode): Partial<ViewportNode> {
  const out: Record<string, unknown> = {};
  const defaults: Record<string, unknown> = { rotation: 0, opacity: 1, visible: true, locked: false, cornerRadius: 0 };
  for (const [k, v] of Object.entries(n)) {
    if (v === undefined) continue;
    if (k in defaults && defaults[k] === v) continue;
    if (Array.isArray(v) && v.length === 0 && k !== "children") continue;
    out[k] = v;
  }
  return out as Partial<ViewportNode>;
}

export function pageOf(doc: ViewportDocument, id: NodeId): NodeId | null {
  let cur = doc.nodes[id];
  while (cur && cur.parentId !== null) cur = doc.nodes[cur.parentId];
  return cur?.id ?? null;
}
