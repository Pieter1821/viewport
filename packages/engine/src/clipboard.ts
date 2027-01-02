import { fontAssets } from "./fonts";
import { newId } from "./factory";
import { remapInteractive } from "./states";
import { isContainer, type Asset, type NodeId, type ViewportDocument, type ViewportNode } from "./model";
import { subtreeIds, type Op } from "./ops";

/** Layers lifted out of a document, with the pictures they use, ready to paste here or elsewhere. */
export interface Clip {
  roots: NodeId[];
  nodes: Record<NodeId, ViewportNode>;
  assets: Asset[];
}

export function copyLayers(doc: Readonly<ViewportDocument>, ids: NodeId[]): Clip {
  const all = ids.flatMap((id) => subtreeIds(doc as ViewportDocument, id));
  const nodes = Object.fromEntries(all.map((id) => [id, structuredClone(doc.nodes[id]!)]));
  const used = new Set(all.flatMap((id) => [nodes[id]!.assetId, nodes[id]!.scene?.assetId]));
  for (const a of fontAssets(doc, all)) used.add(a.id);
  return { roots: [...ids], nodes, assets: Object.values(doc.assets).filter((a) => used.has(a.id)) };
}

/** Paste into `parentId`, moving each pasted layer by `dx`,`dy`. */
export function pasteOps(doc: Readonly<ViewportDocument>, clip: Clip, parentId: NodeId, dx = 0, dy = 0): { ids: NodeId[]; ops: Op[] } {
  const parent = doc.nodes[parentId];
  if (!parent || !isContainer(parent)) return { ids: [], ops: [] };
  const ops: Op[] = clip.assets.filter((a) => !doc.assets[a.id]).map((asset) => ({ op: "putAsset", asset }));
  const ids: NodeId[] = [];
  const renamed = new Map(Object.keys(clip.nodes).map((from) => [from, newId("n_")]));
  const walk = (from: NodeId, into: NodeId, root: boolean) => {
    const n = clip.nodes[from]!;
    const id = renamed.get(from)!;
    const node: ViewportNode = { ...structuredClone(n), id, parentId: into, children: [] };
    // A pasted original is a new thing, not a second original; a copy whose original is missing is on its own.
    delete node.reusable;
    delete node.startScreen;
    if (node.source && !doc.nodes[node.source]) delete node.source;
    if (root) {
      node.x += dx;
      node.y += dy;
      ids.push(id);
    }
    if (!node.source) remapInteractive(node, renamed);
    ops.push({ op: "create", node });
    for (const c of n.children) walk(c, id, false);
  };
  for (const r of clip.roots) walk(r, parentId, true);
  return { ids, ops };
}
