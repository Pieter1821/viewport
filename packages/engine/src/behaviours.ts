import { INSERTABLES } from "./components";
import type { ElementState, Interaction, NodeId, StateChange, ViewportDocument } from "./model";
import type { Op } from "./ops";
import type { Spec } from "./spec";
import { STATE_KEYS } from "./states";
import { restyle } from "./styles";

/**
 * Ready-made parts that work as soon as they are dropped in.
 *
 * Each already knows how it looks switched on, open or on another tab, so those
 * looks are compared with the one it has and saved as ordinary states, which
 * can be edited or removed like any others.
 */

interface Behaviour {
  /** The other looks, as variant choices, by state name. */
  looks: (variant: Record<string, string>) => [state: string, variant: Record<string, string>][];
  /** What is clicked, as child positions from the part's outer layer, and what that does. */
  clicks: (variant: Record<string, string>) => { at: number[]; state: string; toggle?: boolean; keep?: boolean }[];
}

const flip = (a: string, b: string): Behaviour => ({
  looks: (v) => (v.State === a || v.State === b ? [[v.State === a ? b : a, { ...v, State: v.State === a ? b : a }]] : []),
  clicks: (v) => (v.State === a || v.State === b ? [{ at: [], state: v.State === a ? b : a, toggle: true, keep: true }] : []),
});

const QUESTIONS = [1, 2, 3];
const TABS = ["Overview", "Details", "Reviews"];

const BEHAVIOURS: Record<string, Behaviour> = {
  toggle: flip("Off", "On"),
  checkbox: flip("Unchecked", "Checked"),
  dropdown: {
    looks: (v) => [[v.State === "Open" ? "Closed" : "Open", { ...v, State: v.State === "Open" ? "Closed" : "Open" }]],
    clicks: (v) => [{ at: [0], state: v.State === "Open" ? "Closed" : "Open", toggle: true }],
  },
  accordion: {
    looks: (v) => [...(v.State === "First open" ? ([["Closed", { ...v, State: "All closed" }]] as [string, Record<string, string>][]) : []), ...QUESTIONS.slice(v.State === "First open" ? 1 : 0).map((i): [string, Record<string, string>] => [`Question ${i}`, { ...v, Open: String(i) }])],
    clicks: (v) => QUESTIONS.map((i) => ({ at: [i - 1, 0], state: v.State === "First open" && i === 1 ? "Closed" : `Question ${i}`, toggle: true, keep: true })),
  },
  tabs: {
    looks: (v) => TABS.slice(1).map((name, i) => [name, { ...v, Selected: String(i + 1) }]),
    clicks: () => TABS.map((name, i) => ({ at: [i], state: i ? name : "" })),
  },
};

/** The states and clicks for every such part at or inside `id`. */
export function behaviourOps(doc: Readonly<ViewportDocument>, id: NodeId): Op[] {
  const node = doc.nodes[id];
  if (!node) return [];
  const inside = node.children.flatMap((c) => behaviourOps(doc, c));
  const behaviour = node.component && BEHAVIOURS[node.component.key];
  if (!behaviour) return inside;
  const { key, style } = node.component!;
  const item = INSERTABLES.find((i) => i.key === key)!;
  const variant = { ...Object.fromEntries(item.properties.map((p) => [p.name, p.values[0]!])), ...node.component!.variant };
  const specFor = (v: Record<string, string>) => restyle(item.spec(v), style);
  const now = specFor(variant);

  const diff = (from: Spec, to: Spec, at: NodeId, changes: Record<NodeId, StateChange>) => {
    const layer = doc.nodes[at]!;
    const change: Record<string, unknown> = {};
    for (const k of STATE_KEYS) {
      const a = (from.props as Record<string, unknown>)[k];
      const b = (to.props as Record<string, unknown>)[k];
      if (JSON.stringify(a) !== JSON.stringify(b)) change[k] = b ?? (k === "visible" ? true : k === "opacity" ? 1 : k === "fills" || k === "strokes" || k === "effects" ? [] : undefined);
    }
    if (Object.keys(change).length) changes[at] = change as StateChange;
    from.kids.forEach((kid, i) => layer.children[i] && to.kids[i] && diff(kid, to.kids[i]!, layer.children[i]!, changes));
  };

  const states: ElementState[] = behaviour.looks(variant).map(([name, v]) => {
    const changes: Record<NodeId, StateChange> = {};
    diff(now, specFor(v), id, changes);
    return { name, changes };
  });
  const clicks = new Map<NodeId, Interaction[]>();
  for (const c of behaviour.clicks(variant)) {
    const at = c.at.reduce<NodeId | undefined>((from, i) => from && doc.nodes[from]!.children[i], id);
    if (at) clicks.set(at, [{ trigger: "click", target: id, state: c.state, ...(c.toggle ? { toggle: true } : {}), ...(c.keep ? { keep: true } : {}) }]);
  }
  const ops: Op[] = [{ op: "update", id, set: { states, interactions: clicks.get(id) ?? [] } }];
  for (const [at, interactions] of clicks) if (at !== id) ops.push({ op: "update", id: at, set: { interactions } });
  return [...inside, ...ops];
}
