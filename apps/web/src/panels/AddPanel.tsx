import { useRef, useState } from "react";
import { buildOps, reusables, type ViewportDocument, createDocument, DocumentStore, exportSvg, GROUPS, INSERTABLES, restyle, STYLES, type Group, type Insertable, type TextMeasurer } from "@viewport/engine";
import { Icon } from "./Icon";
import { IconSearch } from "./IconSearch";

/** MIME type used while an element is dragged from this panel to the canvas. */
export const DRAG_TYPE = "application/x-viewport-element";

const ICONS: Record<string, string> = {
  container: "M2.500 3h11v10h-11zM5 6h6v4H5z",
  grid: "M2.500 2.500h4.500v4.500H2.500zM9 2.500h4.500v4.500H9zM2.500 9h4.500v4.500H2.500zM9 9h4.500v4.500H9z",
  flex: "M2 4h3.200v8H2zM6.400 4h3.200v8H6.400zM10.800 4H14v8h-3.200z",
  columns: "M2.500 3h4.500v10H2.500zM9 3h4.500v10H9z",
  spacer: "M3 2.500h10M3 13.500h10M8 5v6M6 7l2-2 2 2M6 9l2 2 2-2",
  divider: "M2 8h12",
  heading: "M3 3v10M10 3v10M3 8h7M13 9v4",
  text: "M3 4h10M3 7h10M3 10h10M3 13h6",
  "rich-text": "M3 4h6M3 8h10M3 11h10",
  video: "M2 3h12v10H2zM6.500 5.500 11 8l-4.500 2.500z",
  icon: "m8 2 1.800 3.800 4.200.5-3 2.900.7 4.100L8 11.300l-3.700 2 .7-4.100-3-2.900 4.200-.5z",
  button: "M4.500 5h7a3 3 0 0 1 0 6h-7a3 3 0 0 1 0-6zM6 8h4",
  link: "M7 9a3 3 0 0 0 4.500.3l2-2a3 3 0 0 0-4.200-4.200l-1 1M9 7a3 3 0 0 0-4.500-.3l-2 2a3 3 0 0 0 4.200 4.200l1-1",
  badge: "M2.500 5.500h11v5h-11zM5 8h6",
  avatar: "M8 2.500a5.500 5.500 0 1 0 0 11 5.500 5.500 0 0 0 0-11zM8 5.500a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 0 0 0-3.600zM4.500 12c.8-2 6.200-2 7 0",
  circle: "M2.500 6.500h7v7h-7zM10 2.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z",
  logo: "M8 2 14 5.500v5L8 14l-6-3.500v-5zM5.500 6.500 8 10l2.500-3.500",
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

/** A drawing of one of your own components as it looks now. */
function ownPreview(doc: Readonly<ViewportDocument>, id: string, measurer: TextMeasurer) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(exportSvg(doc as ViewportDocument, id, { measurer }))}`;
}

export function AddPanel({ onIcon, doc, onPlace, measurer, onAdd, onImage, onLogo }: { onIcon: (id: string) => void; doc: Readonly<ViewportDocument>; onPlace: (id: string) => void; onLogo: (file: File) => void; measurer: TextMeasurer; onAdd: (key: string, style: string) => void; onImage: (files: FileList) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const logoPicker = useRef<HTMLInputElement>(null);
  const [group, setGroup] = useState<Group | "Yours" | "Icons">("Basics");
  const mine = reusables(doc);
  const [query, setQuery] = useState("");
  const [style, setStyle] = useState(() => localStorage.getItem("viewport.componentStyle") ?? "clean");
  const chooseStyle = (next: string) => {
    localStorage.setItem("viewport.componentStyle", next);
    setStyle(next);
  };
  const icons = group === "Icons";
  const wanted = icons ? "" : query.trim().toLowerCase();
  // A search looks everywhere; otherwise one group shows at a time.
  const items = INSERTABLES.filter((i) => (wanted ? `${i.label} ${i.group}`.toLowerCase().includes(wanted) : i.group === group));
  const basics = items.filter((i) => i.group === "Basics");
  const parts = items.filter((i) => i.group !== "Basics");
  const own = mine.filter((n) => (wanted ? n.name.toLowerCase().includes(wanted) : group === "Yours"));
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
      <input className="add-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={icons ? "Search icons: home, cart…" : "Search navbar, pricing…"} aria-label={icons ? "Search icons" : "Search components"} />
      {!wanted && (
        <div className="add-groups" role="tablist" aria-label="Component groups">
          {([...GROUPS, "Icons", "Yours"] as const).map((g) => (
            <button key={g} role="tab" aria-selected={g === group} className={g === group ? "on" : ""} onClick={() => setGroup(g)}>
              {g}
            </button>
          ))}
        </div>
      )}
      {!icons && group !== "Yours" && (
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
      )}
      <div className="add-scroll">
        {icons && <IconSearch query={query} onAdd={onIcon} />}
        {(basics.length > 0 || picture) && (
          <div className="add-grid">
            {basics.map((i) => (
              <button key={i.key} className="add-tile" {...draggable(i)}>
                <Icon d={ICONS[i.key]!} />
                {i.label}
              </button>
            ))}
            {(wanted ? "your logo brand".includes(wanted) : group === "Basics") && (
              <button className="add-tile" onClick={() => logoPicker.current!.click()} title="Upload your logo. It goes on every navbar, sidebar and footer.">
                <Icon d={ICONS.logo!} />
                Your logo
              </button>
            )}
            {picture && (
              <button className="add-tile" onClick={() => picker.current!.click()} title="Choose a picture, or drop one onto your design">
                <Icon d={ICONS.image!} />
                Picture
              </button>
            )}
          </div>
        )}
        {own.map((n) => (
          <button
            key={n.id}
            className="add-part"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(DRAG_TYPE, `own/${n.id}`);
              e.dataTransfer.effectAllowed = "copy";
            }}
            onClick={() => onPlace(n.id)}
            aria-label={`Place ${n.name}`}
            title="Drag onto your design, or click to place a copy"
          >
            <span className="add-preview">
              <img src={ownPreview(doc, n.id, measurer)} alt="" draggable={false} />
            </span>
            {n.name}
          </button>
        ))}
        {group === "Yours" && !wanted && !own.length && <p className="add-none">Select something you made and press “Make reusable”. It will be listed here.</p>}
        {parts.map((i) => (
          <button key={i.key} className="add-part" {...draggable(i)}>
            <span className="add-preview">
              <img src={preview(i, style, measurer)} alt="" draggable={false} />
            </span>
            {i.label}
          </button>
        ))}
        {!icons && !items.length && !own.length && !picture && (wanted || group !== "Yours") && <p className="add-none">Nothing called that yet.</p>}
      </div>
      <input ref={logoPicker} type="file" accept="image/*" aria-label="Logo file" hidden onChange={(e) => (e.target.files?.[0] && onLogo(e.target.files[0]), (e.target.value = ""))} />
      <input ref={picker} type="file" accept="image/*" hidden onChange={(e) => (e.target.files?.length && onImage(e.target.files), (e.target.value = ""))} />
    </section>
  );
}
