import { hotspots, publishableFrames, startScreen, type Link, type ViewportNode } from "@viewport/engine";
import type { Editor } from "../editor/editor";
import { useRevision } from "../editor/hooks";
import { Section, Select } from "./controls";
import { StateOverview } from "./States";

const TRANSITIONS = [
  { value: "slide", label: "Slide in" },
  { value: "fade", label: "Fade" },
  { value: "instant", label: "Instant" },
] as const;

/** Prototype mode: say where each tap goes, then play it. */
export function ProtoPanel({ editor, onPlay, onDownload }: { editor: Editor; onPlay: () => void; onDownload: () => void }) {
  useRevision(editor);
  const doc = editor.doc;
  const screens = publishableFrames(doc, editor.state.pageId);
  const start = startScreen(doc, editor.state.pageId);
  const selected = editor.selectedNodes();
  const node = selected.length === 1 ? selected[0]! : null;
  const count = hotspots(doc, editor.state.pageId).length;

  return (
    <div className="panel-scroll">
      <Section title="Prototype">
        <button className="primary-btn wide" onClick={onPlay} disabled={!screens.length}>
          Play
        </button>
        <button className="text-btn wide" onClick={onDownload} disabled={!screens.length} title="One web page you can send to anyone, to click through on a phone or computer">
          Download to share
        </button>
        <p className="hint">
          {screens.length} {screens.length === 1 ? "screen" : "screens"}, {count} {count === 1 ? "link" : "links"}.
        </p>
      </Section>

      {node ? <Interaction editor={editor} node={node} screens={screens} /> : <p className="hint pad">Click a button, picture or any layer, then drag its round handle onto another screen.</p>}

      <StateOverview editor={editor} />

      <Section title="Screens">
        {screens.length > 0 && <Select label="Starts on" value={start!.id} options={screens.map((s) => ({ value: s.id, label: s.name }))} onChange={(id) => editor.setStartScreen(id)} />}
        <button className="text-btn wide" onClick={() => editor.addScreen()}>
          Add a screen
        </button>
      </Section>
    </div>
  );
}

function Interaction({ editor, node, screens }: { editor: Editor; node: ViewportNode; screens: ViewportNode[] }) {
  // A link to the screen a layer is already on would do nothing, so it is not offered.
  let own: ViewportNode = node;
  while (own.parentId && editor.doc.nodes[own.parentId]!.type !== "page") own = editor.doc.nodes[own.parentId]!;
  const link = node.link && (node.link.to === "back" || screens.some((s) => s.id === node.link!.to)) ? node.link : null;
  const set = (to: string, transition: Link["transition"] = link?.transition ?? "slide") => editor.setLink(node.id, to ? { to, transition } : null);
  return (
    <Section title={`Tapping “${node.name}”`}>
      <Select label="Goes to" value={link?.to ?? ""} options={[{ value: "", label: "Nowhere" }, ...screens.filter((s) => s.id !== own.id).map((s) => ({ value: s.id, label: s.name })), { value: "back", label: "Back" }]} onChange={(to) => set(to)} />
      {link && <Select<Link["transition"]> label="Movement" value={link.transition} options={[...TRANSITIONS]} onChange={(t) => set(link.to, t)} />}
      {screens.length < 2 && <p className="hint">Add a second screen to have somewhere to go.</p>}
    </Section>
  );
}
