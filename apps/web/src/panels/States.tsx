import { interactiveNodes, subtreeIds, type Interaction, type ViewportDocument, type ViewportNode } from "@viewport/engine";
import type { Editor } from "../editor/editor";
import { Section, Select } from "./controls";

const SUGGESTED = ["Hover", "Pressed", "Open", "Loading", "Success", "Error"];

/** The states of one element, and what clicking it does. */
export function StatesSection({ editor, id }: { editor: Editor; id: string }) {
  const doc = editor.store.doc;
  const node = doc.nodes[id]!;
  const states = node.states ?? [];
  const current = editor.state.editingState?.id === id ? editor.state.editingState.name : "";
  const acts = node.interactions ?? [];
  const clicks = acts.filter((i) => i.trigger === "click");
  const later = acts.find((i) => i.trigger === "after" && i.from === current);

  // What a click can change: this element, or another with states on the same screen.
  let screen: ViewportNode = node;
  while (screen.parentId && doc.nodes[screen.parentId]!.type !== "page") screen = doc.nodes[screen.parentId]!;
  const targets = subtreeIds(doc as ViewportDocument, screen.id)
    .map((i) => doc.nodes[i]!)
    .filter((n) => n.states?.length);

  const change = (index: number, next: Interaction | null) => editor.setInteractions(id, acts.flatMap((a) => (a === clicks[index] ? (next ? [next] : []) : [a])));
  const add = () => {
    const target = states.length ? node : targets[0]!;
    editor.setInteractions(id, [...acts, { trigger: "click", target: target.id, state: target.states![0]!.name, toggle: true }]);
  };
  const newState = (value: string) => {
    const name = value === "custom" ? prompt("Name the state")?.trim() : value;
    if (name) editor.addState(id, name);
  };

  return (
    <Section title="States">
      <div className="state-list" role="listbox" aria-label="States">
        {["", ...states.map((s) => s.name)].map((name) => (
          <div key={name} className="state-row">
            <button role="option" aria-selected={current === name} className={current === name ? "on" : ""} onClick={() => editor.editState(id, name)}>
              {name || "Default"}
            </button>
            {name && (
              <button className="state-remove" onClick={() => editor.removeState(id, name)} aria-label={`Remove ${name} state`} title="Remove">
                ×
              </button>
            )}
          </div>
        ))}
      </div>
      <Select label="Add" value="" options={[{ value: "", label: "Choose a state…" }, ...SUGGESTED.filter((n) => !states.some((s) => s.name === n)).map((n) => ({ value: n, label: n })), { value: "custom", label: "Your own…" }]} onChange={newState} />

      {clicks.map((a, i) => {
        const target = targets.find((t) => t.id === a.target) ?? node;
        return (
          <div key={i} className="interaction">
            <p className="hint">On click</p>
            <Select label="Change" value={a.target} options={targets.map((t) => ({ value: t.id, label: t.id === id ? "This element" : t.name }))} onChange={(t) => change(i, { ...a, target: t, state: doc.nodes[t]!.states![0]!.name })} />
            <Select label="To" value={a.state} options={[{ value: "", label: "Default" }, ...(target.states ?? []).map((s) => ({ value: s.name, label: s.name }))]} onChange={(state) => change(i, { ...a, state })} />
            <label className="check">
              <input type="checkbox" checked={!!a.toggle} onChange={(e) => change(i, { ...a, toggle: e.target.checked })} />
              Click again to go back
            </label>
            <button className="text-btn" onClick={() => change(i, null)}>
              Remove action
            </button>
          </div>
        );
      })}
      {targets.length > 0 && (
        <button className="text-btn wide" onClick={add}>
          Add a click action
        </button>
      )}

      {current && (
        <Select
          label="Then"
          value={later ? later.state || "default" : ""}
          options={[{ value: "", label: "Stay here" }, { value: "default", label: "After 1.5 s, Default" }, ...states.filter((s) => s.name !== current).map((s) => ({ value: s.name, label: `After 1.5 s, ${s.name}` }))]}
          onChange={(to) => editor.setInteractions(id, [...acts.filter((a) => a !== later), ...(to ? [{ trigger: "after" as const, from: current, delay: 1500, target: id, state: to === "default" ? "" : to }] : [])])}
        />
      )}
      {states.length > 0 && (
        <Select label="Speed" value={String(node.transition ?? 200)} options={[{ value: "0", label: "Instant" }, { value: "200", label: "Quick" }, { value: "500", label: "Slow" }]} onChange={(ms) => editor.updateNodes("Transition speed", [id], { transition: Number(ms) })} />
      )}
    </Section>
  );
}

/** Every element on the page that changes or makes something change, in one list. */
export function StateOverview({ editor }: { editor: Editor }) {
  const found = interactiveNodes(editor.store.doc, editor.state.pageId);
  return (
    <Section title="States on this page">
      {found.length === 0 && <p className="hint">Select a layer in Design and add a state: a menu that opens, a button that loads, the next step of a form.</p>}
      {found.map(({ screen, node }) => (
        <button
          key={node.id}
          className="preset state-card"
          onClick={() => {
            editor.set({ mode: "design" });
            editor.select([node.id]);
          }}
        >
          {node.name}
          <span>
            {screen.name}: {(node.states?.length ?? 0) + 1} states, {node.interactions?.length ?? 0} actions
          </span>
        </button>
      ))}
    </Section>
  );
}
