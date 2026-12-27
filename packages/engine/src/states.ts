import type { ElementState, Interaction, NodeId, StateChange, ViewportDocument, ViewportNode } from "./model";
import { subtreeIds, type NodePatch, type Op } from "./ops";
import { DocumentStore } from "./store";
import { estimateMeasurer, type TextMeasurer } from "./text";

/**
 * One screen, many states.
 *
 * An element keeps its ordinary look as the default, and each other state lists
 * only what differs: a colour, a word, a layer that is shown or hidden.
 * Interactions say which click moves which element into which state, so menus,
 * tabs, steps and loading need no copies of the screen.
 */

/** What a state may change. Anything else belongs to every state. */
export const STATE_KEYS = ["fills", "strokes", "effects", "cornerRadius", "opacity", "visible", "characters", "textStyle", "x", "y", "width", "height", "rotation", "assetId"] as const;
export const DEFAULT_STATE = "";

/** The layer in `root` that `id` means: itself, or in a copy the layer that mirrors it. */
function within(doc: Readonly<ViewportDocument>, root: NodeId, id: NodeId): NodeId | null {
  const ids = subtreeIds(doc as ViewportDocument, root);
  return ids.includes(id) ? id : (ids.find((i) => doc.nodes[i]!.source === id) ?? null);
}

/** The element an interaction on `from` acts on, looked for on the same screen first. */
export function resolveTarget(doc: Readonly<ViewportDocument>, from: NodeId, target: NodeId): NodeId | null {
  let screen = from;
  while (doc.nodes[screen]!.parentId && doc.nodes[doc.nodes[screen]!.parentId!]!.type !== "page") screen = doc.nodes[screen]!.parentId!;
  return within(doc, screen, target) ?? (doc.nodes[target] ? target : null);
}

/** The document as it looks while element `id` is in state `name`. The original is left alone. */
export function withState(doc: Readonly<ViewportDocument>, id: NodeId, name: string, measurer: TextMeasurer = estimateMeasurer): ViewportDocument {
  const state = doc.nodes[id]?.states?.find((s) => s.name === name);
  if (!state) return doc as ViewportDocument;
  const view: ViewportDocument = { ...(doc as ViewportDocument), nodes: structuredClone(doc.nodes as ViewportDocument["nodes"]) };
  for (const [from, change] of Object.entries(state.changes)) {
    const to = within(view, id, from);
    if (to) Object.assign(view.nodes[to]!, structuredClone(change));
  }
  new DocumentStore(view, measurer).relayoutAll();
  return view;
}

/** Turn edits made while looking at a state into changes of that state only. */
export function stateOps(doc: Readonly<ViewportDocument>, id: NodeId, name: string, ops: Op[]): Op[] {
  const element = doc.nodes[id];
  if (!element?.states?.some((s) => s.name === name)) return ops;
  const inside = new Set(subtreeIds(doc as ViewportDocument, id));
  const states = structuredClone(element.states) as ElementState[];
  const changes = states.find((s) => s.name === name)!.changes;
  const rest: Op[] = [];
  let changed = false;
  for (const op of ops) {
    if (op.op !== "update" || !inside.has(op.id)) {
      rest.push(op);
      continue;
    }
    const base = doc.nodes[op.id] as unknown as Record<string, unknown>;
    const always: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(op.set)) {
      if (!(STATE_KEYS as readonly string[]).includes(key)) {
        always[key] = value;
        continue;
      }
      const change = (changes[op.id] ??= {}) as Record<string, unknown>;
      // Back to the default value means this state no longer changes it.
      if (JSON.stringify(value) === JSON.stringify(base[key])) delete change[key];
      else change[key] = value;
      if (!Object.keys(change).length) delete changes[op.id];
      changed = true;
    }
    if (Object.keys(always).length) rest.push({ op: "update", id: op.id, set: always as NodePatch });
  }
  return changed ? [...rest, { op: "update", id, set: { states } }] : rest;
}

/** Point a duplicated layer's states and interactions at the duplicates. */
export function remapInteractive(node: ViewportNode, ids: Map<NodeId, NodeId>): void {
  if (node.states)
    node.states = node.states.map((s) => ({ ...s, changes: Object.fromEntries(Object.entries(s.changes).map(([k, v]) => [ids.get(k) ?? k, v as StateChange])) }));
  if (node.interactions) node.interactions = node.interactions.map((i: Interaction) => ({ ...i, target: ids.get(i.target) ?? i.target }));
}

/** Buttons answer the pointer even when no state was designed for them. */
export const pressable = (n: ViewportNode) => n.type === "frame" && (n.name === "Button" || n.component?.key === "link");

export const isInteractive = (n: ViewportNode) => !!n.states?.length || !!n.interactions?.length || pressable(n);

/** Every element on a page that has states or does something, with the screen it is on. */
export function interactiveNodes(doc: Readonly<ViewportDocument>, pageId: NodeId): { screen: ViewportNode; node: ViewportNode }[] {
  return doc.nodes[pageId]!.children.flatMap((s) =>
    subtreeIds(doc as ViewportDocument, s)
      .map((i) => doc.nodes[i]!)
      .filter((n) => n.states?.length || n.interactions?.length)
      .map((node) => ({ screen: doc.nodes[s]!, node })),
  );
}
