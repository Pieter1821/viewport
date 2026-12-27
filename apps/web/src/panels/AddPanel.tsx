import { useRef, useState } from "react";
import { buildOps, createDocument, DocumentStore, exportSvg, INSERTABLES, restyle, STYLES, type Group, type Insertable, type TextMeasurer } from "@viewport/engine";
import { Icon } from "./Icon";

/** MIME type used while an element is dragged from this panel to the canvas. */
export const DRAG_TYPE = "application/x-viewport-element";

const GROUPS: Group[] = ["Basics", "Navigation", "Sections", "Footers", "Widgets"];

const ICONS: Record<string, string> = {
  heading: "M3 3v10M10 3v10M3 8h7M13 9v4",
  text: "M3 4h10M8 4v9",
  button: "M4.500 5h7a3 3 0 0 1 0 6h-7a3 3 0 0 1 0-6zM6 8h4",
  box: "M3 3.500h10v9H3z",
  circle: "M8 2.500a5.500 5.500 0 1 0 0 11 5.500 5.500 0 0 0 0-11z",
  card: "M3 2.500h10v11H3zM5.500 5.500h5M5.500 8h5",
  image: "M2.500 3h11v10h-11zM2.500 11l3.500-3 3 2.500 2-1.500 2.500 2",
};

/** A small drawing of the component itself, so what you see is what you get. */
const previews = new Map<string, string>();
function preview(item: Insertable, style: string, measurer: TextMeasurer) {
  let url = previews.get(`${style}/${item.key}`);
  if (!url) {
    const store = new DocumentStore(createDocument("preview"), measurer);
    const { id, ops } = buildOps(restyle(item.spec(), style), store.doc.pageIds[0]!);
    store.transact("Preview", ops);
    url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(exportSvg(store.doc, id, { measurer }))}`;
    previews.set(`${style}/${item.key}`, url);
  }
  return url;
}

export function AddPanel({ measurer, onAdd, onImage }: { measurer: TextMeasurer; onAdd: (key: string, style: string) => void; onImage: (files: FileList) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const [group, setGroup] = useState<Group>("Basics");
  const [query, setQuery] = useState("");
  const [style, setStyle] = useState(() => localStorage.getItem("viewport.componentStyle") ?? "clean");
  const chooseStyle = (next: string) => {
    localStorage.setItem("viewport.componentStyle", next);
    setStyle(next);
  };
  const wanted = query.trim().toLowerCase();
  // A search looks everywhere; otherwise one group shows at a time.
  const items = INSERTABLES.filter((i) => (wanted ? `${i.label} ${i.group}`.toLowerCase().includes(wanted) : i.group === group));
  const basics = items.filter((i) => i.group === "Basics");
  const parts = items.filter((i) => i.group !== "Basics");
  const picture = wanted ? "picture image photo".includes(wanted) : group === "Basics";

  const draggable = (item: Insertable) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData(DRAG_TYPE, `${style}/${item.key}`);
      e.dataTransfer.effectAllowed = "copy" as const;
    },
    onClick: () => onAdd(item.key, style),
    "aria-label": `Add ${item.label.toLowerCase()}`,
    title: "Drag onto your design, or click to add",
  });

  return (
    <section className="add-panel">
      <div className="panel-title">
        <span>Drag onto your design</span>
      </div>
      <input className="add-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search navbar, pricing…" aria-label="Search components" />
      {!wanted && (
        <div className="add-groups" role="tablist" aria-label="Component groups">
          {GROUPS.map((g) => (
            <button key={g} role="tab" aria-selected={g === group} className={g === group ? "on" : ""} onClick={() => setGroup(g)}>
              {g}
            </button>
          ))}
        </div>
      )}
      <label className="add-style">
        Style
        <select value={style} onChange={(e) => chooseStyle(e.target.value)}>
          {STYLES.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <div className="add-scroll">
        {(basics.length > 0 || picture) && (
          <div className="add-grid">
            {basics.map((i) => (
              <button key={i.key} className="add-tile" {...draggable(i)}>
                <Icon d={ICONS[i.key]!} />
                {i.label}
              </button>
            ))}
            {picture && (
              <button className="add-tile" onClick={() => picker.current!.click()} title="Choose a picture, or drop one onto your design">
                <Icon d={ICONS.image!} />
                Picture
              </button>
            )}
          </div>
        )}
        {parts.map((i) => (
          <button key={i.key} className="add-part" {...draggable(i)}>
            <span className="add-preview">
              <img src={preview(i, style, measurer)} alt="" draggable={false} />
            </span>
            {i.label}
          </button>
        ))}
        {!items.length && !picture && <p className="add-none">Nothing called that yet.</p>}
      </div>
      <input ref={picker} type="file" accept="image/*" hidden onChange={(e) => (e.target.files?.length && onImage(e.target.files), (e.target.value = ""))} />
    </section>
  );
}
